/**
 * Gestão de Estoque de Bobinas · Melting — servidor (Supabase Edge Function "bobinas").
 *
 * Substitui o Firebase do pacote original: login por e-mail/senha + banco de documentos
 * (coleção/id/JSON) com sincronização incremental por "rev". Fica no mesmo projeto do NC,
 * em schema próprio (bob), sem tocar nas tabelas do NC.
 *
 * Regras de acesso:
 *   - Qualquer pessoa pode criar o próprio acesso, mas só vê e altera os dados depois que a
 *     Gerência definir um perfil para ela (aba Acessos). O primeiro usuário vira Gerência (dono).
 *   - config/acessos: só a Gerência (ou o dono) altera; o campo "dono" é sempre preservado.
 *   - Perfil "observador": só visualiza; qualquer gravação é recusada (code "readonly").
 */
import postgres from 'npm:postgres@3.4.5';

// deno-lint-ignore no-explicit-any
type Any = any;
type Db = Any;

const SESSION_DAYS = 30;
const MAX_BODY = 8 * 1024 * 1024;
const LOCK_ID = 7240002;
const COLS = new Set(['bobinas', 'sincro', 'retalhos', 'retalhos_log', 'config']);
const SITE_URL = (Deno.env.get('BOBINAS_SITE_URL') || 'https://bobinas.nc-melting.com.br').replace(/\/+$/, '');
const EMAIL_FROM = Deno.env.get('BOBINAS_EMAIL_FROM') || Deno.env.get('NC_EMAIL_FROM') || 'Melting Bobinas <nao-responda@nc-melting.com.br>';
const RESEND_URL = Deno.env.get('NC_RESEND_URL') || 'https://api.resend.com/emails';

const sql = postgres(Deno.env.get('SUPABASE_DB_URL') ?? '', {
  prepare: false, max: 3, idle_timeout: 20, connect_timeout: 15,
  types: { bigint: { to: 20, from: [20], serialize: (x: Any) => String(x), parse: (x: string) => Number(x) } },
});

class ApiError extends Error {
  constructor(public status: number, public msg: string, public code = '') { super(msg); }
}
const nowIso = () => new Date().toISOString();
const isObj = (x: Any) => x !== null && typeof x === 'object' && !Array.isArray(x);
const str = (v: Any) => (v === undefined || v === null ? '' : String(v));
const hex = (b: Uint8Array) => Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
const unhex = (h: string) => new Uint8Array((h.match(/../g) || []).map(x => parseInt(x, 16)));
const randBytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const tokenUrlsafe = (n: number) => btoa(String.fromCharCode(...randBytes(n))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

async function tx<T>(fn: (t: Db) => Promise<T>): Promise<T> {
  return await sql.begin(async (t: Db) => {
    await t`select pg_advisory_xact_lock(${LOCK_ID})`;
    return await fn(t);
  }) as T;
}

// ---------------------------------------------------------------- senhas (PBKDF2-SHA256, mesmo formato do NC)
async function pbkdf2(pw: string, salt: Uint8Array<ArrayBuffer>, it: number) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: it }, key, 256));
}
async function hashPw(pw: string) {
  const salt = randBytes(16), it = 240_000;
  return `pbkdf2$${it}$${hex(salt)}$${hex(await pbkdf2(pw, salt, it))}`;
}
async function checkPw(pw: string, stored: string) {
  try {
    const [, it, salt, h] = stored.split('$');
    const calc = hex(await pbkdf2(pw, unhex(salt), parseInt(it)));
    if (calc.length !== h.length) return false;
    let d = 0;
    for (let i = 0; i < calc.length; i++) d |= calc.charCodeAt(i) ^ h.charCodeAt(i);
    return d === 0;
  } catch { return false; }
}
function validatePw(pw: Any) {
  if (str(pw).length < 6) throw new ApiError(422, 'A senha precisa ter pelo menos 6 caracteres.', 'weak-password');
}

// ---------------------------------------------------------------- sessões e acessos
async function newSession(db: Db, userId: string) {
  const token = tokenUrlsafe(32), now = Date.now() / 1000;
  await db`insert into bob.sessions(token,user_id,expira) values(${token},${userId},${now + SESSION_DAYS * 86400})`;
  await db`delete from bob.sessions where expira < ${now}`;
  await db`update bob.users set ultimo_acesso=${nowIso()} where id=${userId}`;
  return token;
}

async function auth(token: string | null) {
  if (!token) return null;
  const now = Date.now() / 1000;
  const [u] = await sql`select u.* from bob.sessions s join bob.users u on u.id=s.user_id where s.token=${token} and s.expira>${now}`;
  return u || null;
}

async function acessos(db: Db) {
  const [r] = await db`select data from bob.docs where col='config' and id='acessos'`;
  return (r && r.data) || null;
}
const papelDe = (cfg: Any, uid: string) => (cfg && isObj(cfg.papeis) ? cfg.papeis[uid] : null) || null;
const liberado = (cfg: Any, uid: string) => !!(cfg && (cfg.dono === uid || papelDe(cfg, uid)));
const gerencia = (cfg: Any, uid: string) => !!(cfg && (papelDe(cfg, uid) === 'gerencia' || (cfg.dono === uid && papelDe(cfg, uid) !== 'observador')));
const observador = (cfg: Any, uid: string) => papelDe(cfg, uid) === 'observador';

async function nextRev(db: Db) {
  const [r] = await db`select nextval('bob.rev_seq') v`;
  return Number(r.v);
}

async function putDoc(db: Db, col: string, id: string, data: Any) {
  const rev = await nextRev(db);
  await db`insert into bob.docs(col,id,data,rev) values(${col},${id},${data === null ? null : db.json(data)},${rev})
    on conflict(col,id) do update set data=excluded.data, rev=excluded.rev`;
}

// ---------------------------------------------------------------- e-mail ("esqueci a senha")
async function enviarReset(nome: string, email: string, token: string) {
  const key = Deno.env.get('RESEND_API_KEY');
  if (!key) { console.error('RESEND_API_KEY ausente'); return; }
  const link = `${SITE_URL}/#nova-senha=${token}`;
  const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Any)[c]);
  const html = `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#eef3f9;font-family:Segoe UI,Roboto,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:28px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border-radius:14px;overflow:hidden">
<tr><td style="background:#0D63A5;padding:20px 26px;color:#fff;font-size:17px"><b>Melting</b> · Gestão de Estoque de Bobinas</td></tr>
<tr><td style="padding:26px">
<p style="margin:0 0 12px;font-size:15px;color:#33475f">Olá, <b>${esc(nome)}</b>!</p>
<p style="margin:0 0 18px;font-size:15px;color:#33475f;line-height:1.55">Recebemos um pedido para trocar a sua senha. Clique no botão abaixo para criar uma nova. O link vale por 1 hora.</p>
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:10px;background:#0D63A5">
<a href="${link}" style="display:inline-block;padding:12px 26px;color:#fff;font-weight:700;font-size:15px;text-decoration:none">Criar nova senha</a></td></tr></table>
<p style="margin:18px 0 0;font-size:13px;color:#5f7593">Se não foi você, ignore este e-mail: a senha atual continua valendo.</p>
</td></tr></table></td></tr></table></body></html>`;
  try {
    const r = await fetch(RESEND_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: EMAIL_FROM, to: [email], subject: 'Troca de senha — Gestão de Bobinas Melting', html,
        text: `Olá, ${nome}!\n\nPara criar uma nova senha, abra: ${link}\nO link vale por 1 hora.\n\nSe não foi você, ignore este e-mail.` }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) console.error('Resend', r.status, await r.text().catch(() => ''));
  } catch (e) { console.error('Resend', e); }
}

// ---------------------------------------------------------------- rotas
type Ctx = { user: Any; body: Any; q: URLSearchParams; token: string | null; ip: string };
type Handler = (c: Ctx) => Promise<Any>;
const ROUTES: Record<string, [Handler, boolean]> = {};
const route = (key: string, fn: Handler, isPublic = false) => { ROUTES[key] = [fn, isPublic]; };

const meOut = (u: Any, cfg: Any) => ({
  id: u.id, name: u.nome, email: u.email,
  isOwner: !!cfg && cfg.dono === u.id, papel: papelDe(cfg, u.id), liberado: liberado(cfg, u.id),
});

route('GET /status', async () => ({ ok: true, versao: '1.1-supabase' }), true);

route('POST /signup', async ({ body }) => {
  const nome = str(body.nome).trim().slice(0, 80), email = str(body.email).trim().toLowerCase().slice(0, 120), senha = str(body.senha);
  if (!nome) throw new ApiError(422, 'Informe seu nome.');
  if (!emailOk(email)) throw new ApiError(422, 'E-mail inválido.', 'invalid-email');
  validatePw(senha);
  const hash = await hashPw(senha);
  return await tx(async t => {
    const [ex] = await t`select id from bob.users where lower(email)=${email}`;
    if (ex) throw new ApiError(409, 'Este e-mail já tem acesso. Use Entrar.', 'email-already-in-use');
    const id = crypto.randomUUID();
    await t`insert into bob.users(id,nome,email,senha,criado_em) values(${id},${nome},${email},${hash},${nowIso()})`;
    // o primeiro usuário do sistema vira Gerência (dono)
    if (!(await acessos(t))) await putDoc(t, 'config', 'acessos', { papeis: { [id]: 'gerencia' }, dono: id });
    return { ok: true, token: await newSession(t, id) };
  });
}, true);

route('POST /login', async ({ body, ip }) => {
  const now = Date.now() / 1000;
  const [lf] = await sql`select fails, ate from bob.login_fails where ip=${ip}`;
  if (lf && lf.ate > now) throw new ApiError(429, 'Muitas tentativas. Aguarde alguns minutos.', 'too-many-requests');
  const email = str(body.email).trim().toLowerCase(), senha = str(body.senha);
  const [u] = await sql`select * from bob.users where lower(email)=${email}`;
  if (!u || !(await checkPw(senha, u.senha))) {
    const fails = (lf ? lf.fails : 0) + 1;
    const [f, a] = fails >= 5 ? [0, now + 120] : [fails, 0];
    await sql`insert into bob.login_fails(ip,fails,ate) values(${ip},${f},${a}) on conflict(ip) do update set fails=excluded.fails, ate=excluded.ate`;
    throw new ApiError(401, 'E-mail ou senha incorretos.', 'invalid-credential');
  }
  await sql`delete from bob.login_fails where ip=${ip}`;
  return { ok: true, token: await tx(t => newSession(t, u.id)) };
}, true);

route('POST /logout', async ({ token }) => {
  if (token) await sql`delete from bob.sessions where token=${token}`;
  return { ok: true };
}, true);

route('POST /reset/request', async ({ body, ip }) => {
  const email = str(body.email).trim().toLowerCase();
  const now = Date.now() / 1000;
  const [lf] = await sql`select fails, ate from bob.login_fails where ip=${'reset:' + ip}`;
  if (lf && lf.ate > now) throw new ApiError(429, 'Muitas tentativas. Aguarde alguns minutos.', 'too-many-requests');
  await sql`insert into bob.login_fails(ip,fails,ate) values(${'reset:' + ip},1,${now + 30}) on conflict(ip) do update set ate=excluded.ate`;
  const [u] = await sql`select id, nome, email from bob.users where lower(email)=${email}`;
  if (u) {
    const token = tokenUrlsafe(32);
    await sql`delete from bob.resets where user_id=${u.id} or expira < ${now}`;
    await sql`insert into bob.resets(token,user_id,expira) values(${token},${u.id},${now + 3600})`;
    await enviarReset(u.nome, u.email, token);
  }
  return { ok: true }; // mesma resposta exista ou não o e-mail
}, true);

route('POST /reset/confirm', async ({ body }) => {
  const token = str(body.token), senha = str(body.senha);
  validatePw(senha);
  const hash = await hashPw(senha);
  return await tx(async t => {
    const [r] = await t`select user_id from bob.resets where token=${token} and expira > ${Date.now() / 1000}`;
    if (!r) throw new ApiError(410, 'Este link expirou ou já foi usado. Peça um novo em "Esqueci a senha".');
    await t`update bob.users set senha=${hash} where id=${r.user_id}`;
    await t`delete from bob.resets where user_id=${r.user_id}`;
    await t`delete from bob.sessions where user_id=${r.user_id}`;
    return { ok: true, token: await newSession(t, r.user_id) };
  });
}, true);

route('GET /sync', async ({ user, q }) => {
  const since = Math.max(0, parseInt(q.get('since') || '0', 10) || 0);
  const cfg = await acessos(sql);
  const me = meOut(user, cfg);
  const [m] = await sql`select coalesce(max(rev),0) v from bob.docs`;
  const rev = Number(m.v);
  // quem ainda não foi liberado pela Gerência só recebe os próprios dados de acesso
  const rows = !me.liberado
    ? await sql`select col,id,data from bob.docs where col='config' and rev > ${since}`
    : since
      ? await sql`select col,id,data from bob.docs where rev > ${since}`
      : await sql`select col,id,data from bob.docs where data is not null`;
  const usuarios = gerencia(cfg, user.id) || me.liberado
    ? (await sql`select id, nome, email from bob.users order by lower(nome)`).map((r: Any) => ({ id: r.id, nome: r.nome, email: r.email }))
    : [];
  return { rev, full: !since, me, docs: rows.map((r: Any) => ({ col: r.col, id: r.id, data: r.data })), usuarios };
});

route('POST /doc', async ({ user, body }) => {
  const op = str(body.op), path = str(body.path);
  const [col, id, ...resto] = path.split('/');
  if (!COLS.has(col) || !id || resto.length || id.length > 120) throw new ApiError(400, 'Caminho inválido.', 'invalid_argument');
  if (!['set', 'update', 'delete'].includes(op)) throw new ApiError(400, 'Operação inválida.', 'invalid_argument');
  if (op !== 'delete' && !isObj(body.data)) throw new ApiError(400, 'Dados inválidos.', 'invalid_argument');
  if (JSON.stringify(body.data ?? null).length > 2_000_000) throw new ApiError(413, 'Registro muito grande.', 'quota_exceeded');
  return await tx(async t => {
    const cfg = await acessos(t);
    if (col === 'config') {
      if (id !== 'acessos' || op === 'delete' || !gerencia(cfg, user.id)) throw new ApiError(403, 'Somente a Gerência altera os acessos.', 'invalid_argument');
      const novo = op === 'update' ? { ...(cfg || {}), ...body.data } : { ...body.data };
      novo.papeis = isObj(novo.papeis) ? Object.fromEntries(Object.entries(novo.papeis)
        .filter(([, p]) => ['gerencia', 'suprimentos', 'pcp', 'observador'].includes(str(p)))) : {};
      if (cfg && cfg.dono) { novo.dono = cfg.dono; novo.papeis[cfg.dono] = novo.papeis[cfg.dono] || 'gerencia'; }
      await putDoc(t, 'config', 'acessos', novo);
      return { ok: true };
    }
    if (!liberado(cfg, user.id)) throw new ApiError(403, 'Seu acesso ainda não foi liberado pela Gerência.', 'invalid_argument');
    if (observador(cfg, user.id)) throw new ApiError(403, 'Perfil observador: somente visualização.', 'readonly');
    if (op === 'delete') {
      await putDoc(t, col, id, null);
    } else if (op === 'set') {
      await putDoc(t, col, id, body.data);
    } else {
      const [r] = await t`select data from bob.docs where col=${col} and id=${id} for update`;
      if (!r || r.data === null) throw new ApiError(404, 'Registro não encontrado.', 'not-found');
      await putDoc(t, col, id, { ...r.data, ...body.data });
    }
    return { ok: true };
  });
});

// ---------------------------------------------------------------- HTTP
function cors(): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': Deno.env.get('BOBINAS_ALLOWED_ORIGIN') || '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-BOB-Token, Authorization, apikey',
    'Access-Control-Max-Age': '86400',
  };
}
const json = (obj: Any, status = 200) => new Response(JSON.stringify(obj), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors() },
});

export async function handler(req: Request, info?: Any): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors() });
  const url = new URL(req.url);
  const i = url.pathname.indexOf('/bobinas');
  const path = (i >= 0 ? url.pathname.slice(i + '/bobinas'.length) : url.pathname) || '/';
  try {
    const r = ROUTES[`${req.method} ${path}`];
    if (!r) throw new ApiError(404, 'Rota não encontrada.');
    const [fn, isPublic] = r;
    const token = req.headers.get('X-BOB-Token');
    const user = isPublic ? null : await auth(token);
    if (!isPublic && !user) throw new ApiError(401, 'Faça login para continuar.', 'unauthenticated');
    let body: Any = {};
    if (req.method === 'POST') {
      const raw = await req.text();
      if (raw.length > MAX_BODY) throw new ApiError(413, 'Requisição muito grande.', 'quota_exceeded');
      try { body = raw ? JSON.parse(raw) : {}; } catch { throw new ApiError(400, 'JSON inválido.'); }
      if (!isObj(body)) body = {};
    }
    const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('x-real-ip') || info?.remoteAddr?.hostname || '?';
    return json(await fn({ user, body, q: url.searchParams, token, ip }));
  } catch (e) {
    if (e instanceof ApiError) return json({ erro: e.msg, code: e.code }, e.status);
    console.error(e);
    return json({ erro: 'Erro interno no servidor.' }, 500);
  }
}

Deno.serve(handler);

/* ==========================================================================
   Gestão de Estoque de Bobinas · Melting — camada de login e banco de dados
   Versão Supabase: conversa com a Edge Function "bobinas" (window.BOBINAS_API).
   Implementa a mesma API window.claude.use("db" | "user") que a interface usa.
   Sem BOBINAS_API configurado, roda em MODO DEMONSTRAÇÃO (dados só neste navegador).
   ========================================================================== */
(function () {
  const API = String(window.BOBINAS_API || "").replace(/\/+$/, "");
  const TOKEN_KEY = "bob-token";
  const POLL_MS = 4000;
  const $ = s => document.querySelector(s);
  const iniciais = n => (String(n || "?").trim().split(/\s+/).map(p => p[0]).slice(0, 2).join("") || "?").toUpperCase();
  const avatar = (nome) => {
    const cores = ["#0D63A5", "#00A6E8", "#6D5BF5", "#10B981", "#F59E0B", "#F0284A"];
    let h = 0; for (const ch of String(nome || "")) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const c = cores[h % cores.length];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" rx="32" fill="${c}"/><text x="32" y="41" font-family="Arial" font-size="26" font-weight="700" fill="#fff" text-anchor="middle">${iniciais(nome).replace(/[<&>]/g, "")}</text></svg>`;
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  };
  const escH = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

  let resolverPronto; const pronto = new Promise(r => (resolverPronto = r));
  let DB = null, USER = null;

  /* ---------------- Comunicação com o servidor ---------------- */
  const getToken = () => { try { return localStorage.getItem(TOKEN_KEY) || ""; } catch (e) { return ""; } };
  const setToken = t => { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch (e) {} };
  async function api(method, path, body) {
    let r;
    try {
      r = await fetch(API + path, {
        method, headers: { "Content-Type": "application/json", "X-BOB-Token": getToken() },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (e) { throw { code: "unavailable", message: "Sem conexão com o servidor." }; }
    let data = null; try { data = await r.json(); } catch (e) {}
    if (r.status === 401 && path !== "/login") { setToken(""); }
    if (!r.ok) throw { code: (data && data.code) || (r.status === 403 ? "invalid_argument" : "erro"), status: r.status, message: (data && data.erro) || "Erro " + r.status };
    return data;
  }

  /* ---------------- Modo demonstração (localStorage) ---------------- */
  function bancoLocal() {
    const KEY = "melting-bobinas-db";
    let dados = {}; try { dados = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) {}
    const ouvintes = new Set();
    const salvar = () => { try { localStorage.setItem(KEY, JSON.stringify(dados)); } catch (e) {} ouvintes.forEach(f => f()); };
    return criarBanco(() => dados, async (op, col, id, v) => {
      dados[col] = dados[col] || {};
      if (op === "delete") delete dados[col][id];
      else if (op === "set") dados[col][id] = clone(v);
      else { if (!dados[col][id]) throw { code: "not-found" }; dados[col][id] = { ...dados[col][id], ...clone(v) }; }
      salvar();
    }, ouvintes);
  }

  /* ---------------- Banco estilo Firestore sobre um "store" local sincronizado ---------------- */
  function criarBanco(store, gravar, ouvintes) {
    const snapDoc = (id, v) => ({ id, exists: v !== undefined, data: () => clone(v), metadata: { fromCache: false, hasPendingWrites: false } });
    const docsDe = col => Object.entries(store()[col] || {}).map(([id, v]) => snapDoc(id, v));
    const snapCol = col => { const docs = docsDe(col); return { docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false } }; };
    const docRef = path => {
      const [col, id] = String(path).split("/");
      const atual = () => (store()[col] || {})[id];
      return {
        id, path,
        get: async () => snapDoc(id, atual()),
        set: async v => gravar("set", col, id, v),
        update: async v => gravar("update", col, id, v),
        delete: async () => gravar("delete", col, id),
        onSnapshot: (next, onErr) => { const f = () => { try { next(snapDoc(id, atual())); } catch (e) { console.error(e); } }; ouvintes.add(f); setTimeout(f, 0); return () => ouvintes.delete(f); },
      };
    };
    const colRef = col => ({
      path: col,
      doc: id => docRef(col + "/" + id),
      get: async () => snapCol(col),
      onSnapshot: (next, onErr) => { const f = () => { try { next(snapCol(col)); } catch (e) { console.error(e); } }; ouvintes.add(f); setTimeout(f, 0); return () => ouvintes.delete(f); },
    });
    return { doc: docRef, collection: colRef };
  }

  /* ---------------- Usuário (perfil, busca) ---------------- */
  function montarUsuario(me, listaUsuarios) {
    const perfil = id => { const u = listaUsuarios()[id]; const nome = (u && u.nome) || ""; return { id, name: nome, avatarUrl: avatar(nome || "?"), color: "#0D63A5", email: (u && u.email) || null, isMe: id === me.id, guest: false }; };
    return {
      isOwner: async () => me.isOwner, canEdit: async () => me.isOwner, can: async () => true,
      me: async () => ({ ...me }), id: async () => me.id, name: async () => me.name, email: async () => me.email, avatarUrl: async () => me.avatarUrl,
      profiles: async ids => Object.fromEntries([].concat(ids).map(id => [id, perfil(id)])),
      search: async q => { q = String(q || "").toLowerCase(); return Object.keys(listaUsuarios()).map(perfil).filter(p => p.name && (!q || p.name.toLowerCase().includes(q) || (p.email || "").toLowerCase().includes(q))).slice(0, 8); },
    };
  }

  window.claude = { use: async nome => { await pronto; return nome === "db" ? DB : nome === "user" ? USER : null; } };
  window.sairDoSistema = async () => { try { if (API) await api("POST", "/logout", {}); } catch (e) {} setToken(""); location.hash = ""; location.reload(); };

  /* ---------------- Telas de acesso ---------------- */
  function cartao(conteudo) {
    const box = $("#loginGate"); box.hidden = false;
    box.innerHTML = `<div class="lg-card"><img src="${window.LOGO_MELTING || ""}" alt="Melting" class="lg-logo"><h1>Gestão de Estoque de Bobinas</h1>${conteudo}</div>`;
    return box;
  }

  function telaLogin(msgInicial = "") {
    let modo = "entrar", ultimoEmail = "";
    const desenhar = (msg = "", tipo = "") => {
      const box = $("#loginGate"); box.hidden = false;
      box.innerHTML = `<form class="lg-card" id="lgForm" novalidate>
        <img src="${window.LOGO_MELTING || ""}" alt="Melting" class="lg-logo">
        <h1>Gestão de Estoque de Bobinas</h1>
        <p class="lg-sub">${modo === "criar" ? "Crie seu acesso com o e-mail da empresa." : modo === "senha" ? "Informe seu e-mail para receber o link de nova senha." : "Entre com seu e-mail e senha."}</p>
        ${modo === "criar" ? `<label for="lgNome">Nome</label><input id="lgNome" autocomplete="name" required>` : ""}
        <label for="lgEmail">E-mail</label><input id="lgEmail" type="email" autocomplete="email" required value="${escH(ultimoEmail)}">
        ${modo !== "senha" ? `<label for="lgSenha">Senha</label><input id="lgSenha" type="password" autocomplete="${modo === "criar" ? "new-password" : "current-password"}" minlength="6" required>` : ""}
        ${msg ? `<div class="lg-msg ${tipo}">${escH(msg)}</div>` : ""}
        <button class="lg-btn" type="submit">${modo === "criar" ? "Criar acesso" : modo === "senha" ? "Enviar link" : "Entrar"}</button>
        <div class="lg-links">
          ${modo !== "entrar" ? `<button type="button" data-m="entrar">Voltar para o login</button>` : `<button type="button" data-m="criar">Criar acesso</button><button type="button" data-m="senha">Esqueci a senha</button>`}
        </div></form>`;
      box.querySelectorAll("[data-m]").forEach(b => b.onclick = () => { modo = b.dataset.m; desenhar(); });
      const f = $("#lgForm"); (f.querySelector("input:not([value]), input[value='']") || f.querySelector("input")).focus();
      f.onsubmit = async e => {
        e.preventDefault();
        const email = (ultimoEmail = $("#lgEmail").value.trim()), senha = $("#lgSenha") ? $("#lgSenha").value : "", nome = $("#lgNome") ? $("#lgNome").value.trim() : "";
        const btn = f.querySelector(".lg-btn"); btn.disabled = true;
        try {
          if (modo === "senha") { await api("POST", "/reset/request", { email }); modo = "entrar"; desenhar("Se este e-mail tiver acesso, enviamos um link para criar uma nova senha. Confira a caixa de entrada (e o spam).", "ok"); return; }
          if (modo === "criar") {
            if (!nome) { btn.disabled = false; return desenhar("Informe seu nome.", "err"); }
            const r = await api("POST", "/signup", { nome, email, senha }); setToken(r.token); location.reload(); return;
          }
          const r = await api("POST", "/login", { email, senha }); setToken(r.token); location.reload();
        } catch (err) { desenhar(err.message || "Não foi possível concluir. Tente de novo.", "err"); }
      };
    };
    desenhar(msgInicial, msgInicial ? "err" : "");
  }

  function telaNovaSenha(tokenReset) {
    const box = cartao(`<p class="lg-sub">Crie sua nova senha.</p>
      <form id="nsForm" novalidate style="display:grid;gap:8px">
        <label for="nsSenha">Nova senha</label><input id="nsSenha" type="password" autocomplete="new-password" minlength="6" required>
        <label for="nsSenha2">Confirme a nova senha</label><input id="nsSenha2" type="password" autocomplete="new-password" minlength="6" required>
        <div class="lg-msg err" id="nsMsg" hidden></div>
        <button class="lg-btn" type="submit">Salvar nova senha</button>
      </form>`);
    $("#nsSenha").focus();
    $("#nsForm").onsubmit = async e => {
      e.preventDefault();
      const m = $("#nsMsg"), s1 = $("#nsSenha").value, s2 = $("#nsSenha2").value;
      if (s1 !== s2) { m.hidden = false; m.textContent = "As senhas não conferem."; return; }
      try { const r = await api("POST", "/reset/confirm", { token: tokenReset, senha: s1 }); setToken(r.token); history.replaceState(null, "", location.pathname); location.reload(); }
      catch (err) { m.hidden = false; m.textContent = err.message || "Não foi possível salvar."; }
    };
    return box;
  }

  function telaAguardando(me) {
    cartao(`<p class="lg-sub">Olá, <b>${escH(me.name)}</b>! Seu acesso foi criado.</p>
      <div class="lg-msg ok">Agora a <b>Gerência</b> precisa liberar seu perfil (Gerência, Suprimentos ou PCP) na aba <b>Acessos</b>. Assim que liberar, esta tela abre o sistema sozinha.</div>
      <div class="lg-links"><button type="button" id="agSair">Sair</button><button type="button" id="agVer">Verificar agora</button></div>`);
    $("#agSair").onclick = () => window.sairDoSistema();
    $("#agVer").onclick = () => location.reload();
    setInterval(async () => { try { const r = await api("GET", "/sync?since=0"); if (r.me && r.me.liberado) location.reload(); } catch (e) {} }, 15000);
  }

  /* ---------------- Modo conectado ---------------- */
  async function iniciarConectado() {
    const hm = /^#nova-senha=([\w-]+)$/.exec(location.hash || "");
    if (hm) return telaNovaSenha(hm[1]);
    if (!getToken()) return telaLogin();
    let r;
    try { r = await api("GET", "/sync?since=0"); }
    catch (err) {
      if (err.status === 401) return telaLogin("Sua sessão expirou. Entre novamente.");
      cartao(`<div class="lg-msg err">${escH(err.message || "Sem conexão com o servidor.")}</div><button class="lg-btn" onclick="location.reload()">Tentar de novo</button>`);
      return;
    }
    if (!r.me.liberado) return telaAguardando(r.me);
    $("#loginGate").hidden = true;

    const dados = {}; let rev = 0; const ouvintes = new Set(); let usuarios = {};
    const aplicar = res => {
      if (res.full) for (const k of Object.keys(dados)) delete dados[k];
      for (const d of res.docs || []) {
        dados[d.col] = dados[d.col] || {};
        if (d.data === null || d.data === undefined) delete dados[d.col][d.id]; else dados[d.col][d.id] = d.data;
      }
      usuarios = Object.fromEntries((res.usuarios || []).map(u => [u.id, { nome: u.nome, email: u.email }]));
      rev = res.rev;
      return (res.docs || []).length > 0 || res.full;
    };
    aplicar(r);
    const avisar = () => ouvintes.forEach(f => f());
    let sincronizando = false;
    const sincronizar = async () => {
      if (sincronizando) return; sincronizando = true;
      try {
        const res = await api("GET", "/sync?since=" + rev);
        if (!res.me.liberado) { location.reload(); return; }
        if (aplicar(res)) avisar();
      } catch (err) { if (err.status === 401) location.reload(); }
      finally { sincronizando = false; }
    };
    const gravar = async (op, col, id, v) => {
      await api("POST", "/doc", { op, path: col + "/" + id, data: op === "delete" ? undefined : clone(v) });
      // reflete na hora para quem gravou (o servidor confirma na sincronização seguinte)
      dados[col] = dados[col] || {};
      if (op === "delete") delete dados[col][id];
      else if (op === "set") dados[col][id] = clone(v);
      else dados[col][id] = { ...(dados[col][id] || {}), ...clone(v) };
      avisar();
      sincronizar();
    };
    DB = criarBanco(() => dados, gravar, ouvintes);
    const me = { id: r.me.id, name: r.me.name, email: r.me.email, avatarUrl: avatar(r.me.name), isOwner: !!r.me.isOwner, canEdit: !!r.me.isOwner, color: "#0D63A5" };
    USER = montarUsuario(me, () => usuarios);
    const sair = $("#btnSair"); if (sair) sair.hidden = false;
    setInterval(() => { if (!document.hidden) sincronizar(); }, POLL_MS);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) sincronizar(); });
    resolverPronto();
  }

  /* ---------------- Inicialização ---------------- */
  async function iniciar() {
    if (!API) {
      const ouvintes = new Set();
      DB = bancoLocal();
      const me = { id: "local", name: "Usuário local", email: null, avatarUrl: avatar("Usuário local"), isOwner: true, canEdit: true, color: "#0D63A5" };
      USER = montarUsuario(me, () => ({ local: { nome: "Usuário local" } }));
      const aviso = $("#demoBanner"); if (aviso) aviso.hidden = false;
      resolverPronto(); return;
    }
    iniciarConectado();
  }
  // link de "nova senha" aberto numa aba que já estava no sistema: recarrega para mostrar o formulário
  window.addEventListener("hashchange", () => { if (/^#nova-senha=/.test(location.hash)) location.reload(); });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar); else iniciar();
})();

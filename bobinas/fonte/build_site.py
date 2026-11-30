"""
Gera a versão para site (site/index.html, autônoma, com Firebase) a partir de:
  - fonte/pagina.html  : a interface do sistema (mesma página usada no Claude)
  - fonte/shim-firebase.js : camada de login + banco (Firebase) / modo demonstração
Uso:  python3 build_site.py
"""
import re, json, glob, os, sys
BASE = os.path.dirname(os.path.abspath(__file__))
PAGE = os.environ.get('PAGE', os.path.join(BASE, 'pagina.html'))
BACKEND = os.environ.get('BACKEND', 'supabase')   # 'supabase' (padrão, Melting) ou 'firebase' (pacote original)
SHIM = os.environ.get('SHIM', os.path.join(BASE, 'shim-supabase.js' if BACKEND == 'supabase' else 'shim-firebase.js'))
BOBINAS_API = os.environ.get('BOBINAS_API', 'https://ijygptkydlhwpjmshxjh.supabase.co/functions/v1/bobinas')
OUT = os.environ.get('OUT', os.path.join(BASE, '..', 'site'))
BACKUP_DIR = os.environ.get('BACKUP_DIR', '')
os.makedirs(OUT, exist_ok=True)
s = open(PAGE).read()
shim = open(SHIM).read()
logo = 'data:image/png;base64,' + open(os.path.join(BASE, 'logo_b.b64')).read().strip()

def rep(a, b):
    global s
    assert s.count(a) == 1, (a[:70], s.count(a)); s = s.replace(a, b)

rep('$("#meName").textContent = me.isOwner ? "Rafael Rigobello" : (me.name || "Você");', '$("#meName").textContent = me.name || "Você";')
a = s.index('        <h3>Como funciona o login</h3>'); b = s.index('      </div>\n    </div>', a)
s = s[:a] + '''        <h3>Como funciona o login</h3>
        <div class="note" style="display:grid;gap:8px">
          <div>Cada pessoa cria o próprio acesso na tela de entrada (<b>Criar acesso</b>), com nome, e-mail e senha.</div>
          <div>Depois do primeiro acesso, a pessoa aparece na busca ao lado e a Gerência define o perfil: <b>Gerência</b>, <b>Suprimentos</b> ou <b>PCP</b>. ''' + ('<b>Enquanto não tiver perfil, a pessoa não vê nem altera os dados.</b> Com perfil, todos visualizam e editam tudo.' if BACKEND == 'supabase' else 'Todos visualizam e editam tudo.') + '''</div>
          <div><b>Somente a Gerência</b> vê esta aba e altera perfis. O primeiro usuário a entrar no sistema vira Gerência.</div>
        </div>
      </div>
      <div class="panel c12">
        <h3>Backup dos dados</h3>
        <p class="sub">Exporte todas as bobinas e retalhos para um arquivo, ou importe um backup (itens com o mesmo ID são substituídos).</p>
        <div class="actions"><button class="btn" id="bkExp">Exportar backup (.json)</button><label class="btn" style="cursor:pointer">Importar backup<input type="file" id="bkImp" accept=".json,application/json" hidden></label></div>
        <div id="bkMsg" class="note" style="margin-top:10px" hidden></div>
''' + s[b:]
rep('        <div class="me" id="me" hidden>', '        <button class="sairbtn" id="btnSair" hidden onclick="sairDoSistema()">Sair</button>\n        <div class="me" id="me" hidden>')
rep('<main class="wrap">', '<div id="demoBanner" class="demo" hidden><div class="wrap"><b>Modo demonstração:</b> os dados ficam salvos só neste navegador. ' + ('Configure o endereço do servidor (BOBINAS_API) no arquivo' if BACKEND == 'supabase' else 'Configure o Firebase no arquivo') + ' para usar com login e banco compartilhado.</div></div>\n<div id="loginGate" class="lgate" hidden></div>\n<main class="wrap">')

backup_js = '''
<script>
// Backup: exportar / importar (aba Acessos)
(function () {
  const COLS = ["bobinas", "sincro", "retalhos", "retalhos_log"];
  const msg = t => { const m = document.getElementById("bkMsg"); m.hidden = false; m.textContent = t; };
  document.getElementById("bkExp").addEventListener("click", async () => {
    const db = await claude.use("db"); if (!db) return;
    const out = { geradoEm: new Date().toISOString() };
    for (const col of COLS) { const s = await db.collection(col).get(); out[col] = {}; s.docs.forEach(d => (out[col][d.id] = d.data())); }
    const blob = new Blob([JSON.stringify(out, null, 2)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "backup-bobinas-" + new Date().toISOString().slice(0, 10) + ".json"; a.click();
    msg("Backup exportado.");
  });
  document.getElementById("bkImp").addEventListener("change", async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const dados = JSON.parse(await f.text()), db = await claude.use("db"); let n = 0;
      for (const col of COLS) for (const [id, v] of Object.entries(dados[col] || {})) { await db.doc(col + "/" + id).set(v); n++; msg("Importando… " + n); }
      msg(n + " itens importados.");
    } catch (err) { msg("Não foi possível importar: arquivo inválido."); }
    e.target.value = "";
  });
})();
</script>'''
bg = re.search(r'url\((data:image/jpeg;base64,[^)]+)\)', s).group(1)
extra_css = '''<style>
html,body{margin:0}body{font:14px system-ui,-apple-system,"Segoe UI",sans-serif}img{max-width:100%}[hidden]{display:none!important}
.sairbtn{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.18);color:#EAF4FF;border-radius:999px;padding:7px 14px;font-family:var(--f-display);font-weight:700;letter-spacing:.08em;text-transform:uppercase;font-size:12px;cursor:pointer}
.sairbtn:hover{background:rgba(255,255,255,.16)}
.demo{background:var(--warn-soft);color:var(--fg);border-bottom:1px solid var(--line);font-size:13px}.demo .wrap{padding-block:8px}
.lgate{position:fixed;inset:0;z-index:100;display:flex;align-items:center;justify-content:center;padding:16px;background:var(--band) url(__BG__) center/cover no-repeat}
.lgate::before{content:"";position:absolute;inset:0;background:rgba(4,10,20,.55)}
.lg-card{position:relative;width:min(420px,100%);background:var(--surface);color:var(--fg);border:1px solid var(--line);border-radius:18px;padding:28px;box-shadow:0 30px 80px rgba(0,0,0,.45);display:grid;gap:8px}
.lg-logo{height:34px;width:auto;margin:0 auto 6px}
.lg-card h1{font-family:var(--f-display);font-size:24px;margin:0;text-align:center}
.lg-sub{margin:0 0 8px;color:var(--muted);text-align:center;font-size:13.5px}
.lg-card label{font-family:var(--f-display);font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:var(--muted);font-weight:600;margin-top:4px}
.lg-card input{border:1px solid var(--line);background:var(--surface-2);border-radius:10px;padding:10px 12px;font:inherit;color:inherit}
.lg-btn{margin-top:10px;border:0;border-radius:10px;padding:11px;color:#fff;background:linear-gradient(135deg,var(--brand),var(--cyan));cursor:pointer;font:inherit;font-weight:700}
.lg-links{display:flex;justify-content:space-between;gap:8px;margin-top:4px}
.lg-links button{background:none;border:0;color:var(--cyan);cursor:pointer;font:inherit;font-size:13px;padding:4px 0}
.lg-msg{font-size:13px;padding:8px 10px;border-radius:8px}.lg-msg.err{background:var(--crit-soft);color:var(--crit)}.lg-msg.ok{background:var(--ok-soft);color:var(--ok)}
</style>'''.replace('__BG__', bg)
FIRE_HEAD = '''<script>
/* =====================================================================
   CONFIGURAÇÃO DO FIREBASE — cole aqui os dados do seu projeto
   (Console do Firebase > Configurações do projeto > Seus apps > Web)
   Enquanto ficar vazio, o sistema roda em MODO DEMONSTRAÇÃO (dados só
   neste navegador).
   ===================================================================== */
window.FIREBASE_CONFIG = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: ""
};
</script>
<script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js"></script>
<script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js"></script>
<script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js"></script>
'''
SUPA_HEAD = '''<script>\n/* Endereço do servidor (Supabase Edge Function "bobinas"). Vazio = modo demonstração. */\nwindow.BOBINAS_API = "''' + BOBINAS_API + '''";\n</script>\n'''
head_scripts = (SUPA_HEAD if BACKEND == 'supabase' else FIRE_HEAD) + '''<script>window.LOGO_MELTING = "''' + logo + '''";</script>
<script>
''' + shim + '''
</script>
'''
m = re.match(r'(<title>.*?</title>\n<meta name="claude:viewport-fit-sides"[^>]*>\n<link[^>]*>\n<link[^>]*>\n)', s, re.S)
headbits = m.group(1).replace('<meta name="claude:viewport-fit-sides" content="cover">\n', '')
body = s[m.end():]
i = body.index('<script>\n(() => {')
body = body[:i] + head_scripts + body[i:] + backup_js
out = ('<!doctype html>\n<html lang="pt-BR">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n'
       + headbits + extra_css + '\n</head>\n<body>\n' + body + '\n</body>\n</html>\n')
open(os.path.join(OUT, 'index.html'), 'w').write(out)

# backup dos dados atuais (exportados do artefato), quando houver pasta de exportação
if BACKUP_DIR and os.path.isdir(BACKUP_DIR):
    bk = {'geradoEm': __import__('datetime').date.today().isoformat()}
    for col in ['bobinas', 'sincro', 'retalhos', 'retalhos_log']:
        bk[col] = {}
        for f in glob.glob(os.path.join(BACKUP_DIR, col, '*.json')):
            bk[col][os.path.basename(f)[:-5]] = json.load(open(f))
    json.dump(bk, open(os.path.join(OUT, 'backup-dados-atuais.json'), 'w'), ensure_ascii=False, indent=2)
    print({k: len(v) for k, v in bk.items() if isinstance(v, dict)})
print('site gerado:', os.path.join(OUT, 'index.html'), len(out), 'bytes')

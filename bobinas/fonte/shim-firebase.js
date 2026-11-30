
/* ==========================================================================
   Gestão de Estoque de Bobinas · Melting — camada de login e banco de dados
   Usa Firebase (Authentication + Cloud Firestore). Sem configuração, roda em
   MODO DEMONSTRAÇÃO, salvando apenas neste navegador.
   ========================================================================== */
(function () {
  const CFG = window.FIREBASE_CONFIG || {};
  const temFirebase = !!(CFG.apiKey && CFG.projectId && window.firebase);
  const $ = s => document.querySelector(s);
  const iniciais = n => (String(n || "?").trim().split(/\s+/).map(p => p[0]).slice(0, 2).join("") || "?").toUpperCase();
  const avatar = (nome) => {
    const cores = ["#0D63A5", "#00A6E8", "#6D5BF5", "#10B981", "#F59E0B", "#F0284A"];
    let h = 0; for (const ch of String(nome || "")) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const c = cores[h % cores.length];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" rx="32" fill="${c}"/><text x="32" y="41" font-family="Arial" font-size="26" font-weight="700" fill="#fff" text-anchor="middle">${iniciais(nome).replace(/[<&>]/g, "")}</text></svg>`;
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  };

  let resolverPronto; const pronto = new Promise(r => (resolverPronto = r));
  let DB = null, USER = null;

  /* ---------------- Modo demonstração (localStorage) ---------------- */
  function bancoLocal() {
    const KEY = "melting-bobinas-db";
    let dados = {}; try { dados = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) {}
    const ouvintes = new Set();
    const salvar = () => { try { localStorage.setItem(KEY, JSON.stringify(dados)); } catch (e) {} ouvintes.forEach(f => f()); };
    const snapDoc = (id, v) => ({ id, exists: v !== undefined, data: () => (v === undefined ? undefined : JSON.parse(JSON.stringify(v))), metadata: { fromCache: false, hasPendingWrites: false } });
    const docRef = path => {
      const [col, id] = path.split("/");
      const get = () => (dados[col] || {})[id];
      return {
        id, path,
        get: async () => snapDoc(id, get()),
        set: async v => { (dados[col] = dados[col] || {})[id] = JSON.parse(JSON.stringify(v)); salvar(); },
        update: async v => { const cur = get(); if (!cur) throw { code: "invalid_argument" }; dados[col][id] = { ...cur, ...JSON.parse(JSON.stringify(v)) }; salvar(); },
        delete: async () => { if (dados[col]) delete dados[col][id]; salvar(); },
        onSnapshot: (next) => { const f = () => next(snapDoc(id, get())); ouvintes.add(f); setTimeout(f, 0); return () => ouvintes.delete(f); },
      };
    };
    const colRef = col => ({
      path: col,
      doc: id => docRef(col + "/" + id),
      get: async () => { const docs = Object.entries(dados[col] || {}).map(([id, v]) => snapDoc(id, v)); return { docs, size: docs.length, empty: !docs.length }; },
      onSnapshot: (next) => { const f = () => { const docs = Object.entries(dados[col] || {}).map(([id, v]) => snapDoc(id, v)); next({ docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false } }); }; ouvintes.add(f); setTimeout(f, 0); return () => ouvintes.delete(f); },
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
  window.sairDoSistema = async () => { if (temFirebase) await firebase.auth().signOut(); location.reload(); };

  /* ---------------- Tela de login ---------------- */
  function telaLogin(auth) {
    const box = $("#loginGate"); box.hidden = false;
    let modo = "entrar", ultimoEmail = "";
    const desenhar = (msg = "", tipo = "") => {
      box.innerHTML = `<form class="lg-card" id="lgForm" novalidate>
        <img src="${window.LOGO_MELTING || ""}" alt="Melting" class="lg-logo">
        <h1>Gestão de Estoque de Bobinas</h1>
        <p class="lg-sub">${modo === "criar" ? "Crie seu acesso com o e-mail da empresa." : modo === "senha" ? "Informe seu e-mail para receber o link de nova senha." : "Entre com seu e-mail e senha."}</p>
        ${modo === "criar" ? `<label for="lgNome">Nome</label><input id="lgNome" autocomplete="name" required>` : ""}
        <label for="lgEmail">E-mail</label><input id="lgEmail" type="email" autocomplete="email" required value="${ultimoEmail.replace(/"/g, "&quot;")}">
        ${modo !== "senha" ? `<label for="lgSenha">Senha</label><input id="lgSenha" type="password" autocomplete="${modo === "criar" ? "new-password" : "current-password"}" minlength="6" required>` : ""}
        ${msg ? `<div class="lg-msg ${tipo}">${msg}</div>` : ""}
        <button class="lg-btn" type="submit">${modo === "criar" ? "Criar acesso" : modo === "senha" ? "Enviar link" : "Entrar"}</button>
        <div class="lg-links">
          ${modo !== "entrar" ? `<button type="button" data-m="entrar">Voltar para o login</button>` : `<button type="button" data-m="criar">Criar acesso</button><button type="button" data-m="senha">Esqueci a senha</button>`}
        </div></form>`;
      box.querySelectorAll("[data-m]").forEach(b => b.onclick = () => { modo = b.dataset.m; desenhar(); });
      $("#lgForm").onsubmit = async e => {
        e.preventDefault();
        const email = (ultimoEmail = $("#lgEmail").value.trim()), senha = $("#lgSenha") ? $("#lgSenha").value : "", nome = $("#lgNome") ? $("#lgNome").value.trim() : "";
        const erro = c => ({ "auth/invalid-credential": "E-mail ou senha incorretos.", "auth/wrong-password": "E-mail ou senha incorretos.", "auth/user-not-found": "E-mail ou senha incorretos.", "auth/email-already-in-use": "Este e-mail já tem acesso. Use Entrar.", "auth/weak-password": "A senha precisa ter pelo menos 6 caracteres.", "auth/invalid-email": "E-mail inválido.", "auth/too-many-requests": "Muitas tentativas. Aguarde alguns minutos." }[c] || "Não foi possível concluir. Tente de novo.");
        try {
          if (modo === "senha") { await auth.sendPasswordResetEmail(email); desenhar("Link enviado. Confira seu e-mail.", "ok"); return; }
          if (modo === "criar") { if (!nome) return desenhar("Informe seu nome.", "err"); const cred = await auth.createUserWithEmailAndPassword(email, senha); await cred.user.updateProfile({ displayName: nome }); sessionStorage.setItem("lgNome", nome); location.reload(); return; }
          await auth.signInWithEmailAndPassword(email, senha);
        } catch (err) { desenhar(erro(err.code), "err"); }
      };
    };
    desenhar();
  }

  /* ---------------- Inicialização ---------------- */
  async function iniciar() {
    if (!temFirebase) {
      DB = bancoLocal();
      const me = { id: "local", name: "Usuário local", email: null, avatarUrl: avatar("Usuário local"), isOwner: true, canEdit: true, color: "#0D63A5" };
      USER = montarUsuario(me, () => ({ local: { nome: "Usuário local" } }));
      const aviso = $("#demoBanner"); if (aviso) aviso.hidden = false;
      resolverPronto(); return;
    }
    firebase.initializeApp(CFG);
    const fs = firebase.firestore();
    try { fs.settings({ ignoreUndefinedProperties: true, merge: true }); } catch (e) {}
    const auth = firebase.auth();
    auth.onAuthStateChanged(async u => {
      if (!u) return telaLogin(auth);
      $("#loginGate").hidden = true;
      const nome = u.displayName || sessionStorage.getItem("lgNome") || (u.email || "").split("@")[0];
      // perfil público para a aba Acessos
      try { await fs.doc("usuarios/" + u.uid).set({ nome, email: u.email || "", ultimoAcesso: new Date().toISOString() }, { merge: true }); } catch (e) {}
      // o primeiro usuário a entrar vira Gerência (dono do sistema)
      let cfg = null;
      try { const s = await fs.doc("config/acessos").get(); cfg = s.exists ? s.data() : null; } catch (e) {}
      if (!cfg) { cfg = { papeis: { [u.uid]: "gerencia" }, dono: u.uid }; try { await fs.doc("config/acessos").set(cfg); } catch (e) {} }
      const usuarios = {}; fs.collection("usuarios").onSnapshot(s => s.docs.forEach(d => (usuarios[d.id] = d.data())), () => {});
      const me = { id: u.uid, name: nome, email: u.email, avatarUrl: avatar(nome), isOwner: cfg.dono === u.uid, canEdit: cfg.dono === u.uid, color: "#0D63A5" };
      DB = { doc: p => fs.doc(p), collection: p => fs.collection(p) };
      USER = montarUsuario(me, () => usuarios);
      const sair = $("#btnSair"); if (sair) sair.hidden = false;
      resolverPronto();
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar); else iniciar();
})();


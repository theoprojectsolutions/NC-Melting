/* =========================================================
   RELATÓRIOS QUALIDADE — Parecer de Qualidade (modelo Melting)
   Lista arquivada + formulário. A folha de impressão/PDF fica em parecer.html.
   Usa as utilidades de app.js (S, api, $, esc, icon, toast, confirmBox, askText…).
   ========================================================= */
'use strict';
const PF = { lista: null, podeEditar: false, pdfServidor: true, d: null, f: { q: '', st: '', ano: '' } };
const PF_TIPOS = [['reclamacao', 'Reclamação', '#f5a524'], ['nao_conformidade', 'Não conformidade', '#f43f5e'], ['divergencia', 'Divergência', '#38bdf8'], ['anormalidade', 'Anormalidade', '#a78bfa']];
const PF_PROC = [['procedente', 'Procedente', '#f43f5e'], ['parcial', 'Parcialmente', '#f5a524'], ['improcedente', 'Improcedente', '#34d399']];
const PF_DISP = [['reparo', 'Reparo', '#38bdf8'], ['substituicao', 'Substituição', '#3aa8ff'], ['devolucao', 'Devolução', '#f5a524'], ['credito', 'Crédito / Bonif.', '#34d399']];
const PF_ST = { rascunho: { label: 'Rascunho', color: '#94a3b8' }, emitido: { label: 'Emitido', color: '#34d399' } };
const PF_OBRIG = { cliente: 'Cliente', produto: 'Produto', tipo: 'Tipo de ocorrência', descricao: 'Descrição da reclamação', analise: 'Análise técnica',
  procedencia: 'Procedência', conclusao: 'Conclusão', disposicao: 'Disposição', recomendacoes: 'Recomendações', responsavel: 'Responsável pela análise' };
const pfRot = (arr, k) => (arr.find(x => x[0] === k) || [])[1] || '—';
const pfPill = k => `<span class="pill" style="--c:${PF_ST[k]?.color || '#94a3b8'}"><i></i>${PF_ST[k]?.label || k}</span>`;
const pfVazio = () => ({ id: '', numero: '', status: 'rascunho', version: 0, dataEmissao: todayISO(), nfPedido: '', cliente: '', codCliente: '', contato: '', produto: '',
  quantidade: '', lote: '', emitente: S.me.nome, recebidoEm: '', tipo: '', descricao: '', analise: '', procedencia: '', conclusao: '', disposicao: '',
  recomendacoes: '', responsavel: S.me.nome, aprovacao: '', ncNumero: '', fotos: [], historico: [] });
const pfEdita = () => PF.podeEditar && PF.d && PF.d.status === 'rascunho';

async function pfCarregaLista() {
  const r = await api('GET', '/pareceres');
  PF.lista = r.pareceres; PF.podeEditar = r.podeEditar; PF.pdfServidor = r.pdfServidor;
}

/* ---------- Lista ---------- */
async function renderRelatorios() {
  setTitle('Relatórios Qualidade');
  const v = $('#view');
  v.innerHTML = '<div class="empty-mini">Carregando…</div>';
  try { await pfCarregaLista(); } catch (e) { v.innerHTML = `<div class="empty-mini">${esc(e.message)}</div>`; return; }
  drawRelatorios();
}
function drawRelatorios() {
  const v = $('#view'), L = PF.lista, f = PF.f;
  const anos = [...new Set(L.map(p => (p.dataEmissao || '').slice(0, 4)).filter(Boolean))].sort().reverse();
  const novo = PF.podeEditar ? `<a class="btn btn-primary" href="#/relatorio/novo">${icon('plus')}<span>Novo parecer</span></a>` : '';
  if (!L.length) {
    v.innerHTML = `<div class="card pf-vazio">${icon('clip')}<h2>Nenhum parecer arquivado ainda</h2>
      <p>Quando um cliente pedir um parecer técnico sobre uma reclamação, não conformidade, divergência ou anormalidade, a Qualidade preenche aqui. Ao emitir, o PDF fica guardado nesta lista.</p>${novo}</div>`;
    return;
  }
  v.innerHTML = `
    <div class="toolbar">
      <label class="search">${icon('search')}<input type="search" data-pff="q" value="${esc(f.q)}" placeholder="Buscar por número, cliente, produto, NF, lote…"></label>
      <select data-pff="st"><option value="">Todas as situações</option>${Object.entries(PF_ST).map(([k, s]) => `<option value="${k}" ${f.st === k ? 'selected' : ''}>${s.label}</option>`).join('')}</select>
      <select data-pff="ano"><option value="">Todos os anos</option>${anos.map(a => `<option ${f.ano === a ? 'selected' : ''}>${a}</option>`).join('')}</select>
      <span class="sp" style="flex:1"></span>${novo}
    </div>
    <div class="result-info" id="pf-info"></div>
    <div class="card table-wrap"><table class="tbl pf-tbl"><thead><tr><th>Nº</th><th class="hide-m">Emissão</th><th>Cliente / produto</th><th class="hide-m">Tipo</th><th class="hide-m">Procedência</th><th>Situação</th><th></th></tr></thead><tbody id="pf-body"></tbody></table></div>`;
  drawRelatoriosLinhas();
}
function drawRelatoriosLinhas() {
  const f = PF.f, q = norm(f.q);
  const rows = PF.lista.filter(p => (!f.st || p.status === f.st) && (!f.ano || (p.dataEmissao || '').startsWith(f.ano))
    && (!q || norm([p.numero, p.cliente, p.produto, p.nfPedido, p.lote, p.ncNumero, p.codCliente].join(' ')).includes(q)));
  $('#pf-info').innerHTML = `<span><b style="color:var(--text)">${rows.length}</b> de ${PF.lista.length} parecer${PF.lista.length === 1 ? '' : 'es'}</span>`;
  $('#pf-body').innerHTML = rows.map(p => `
    <tr data-pact="open" data-id="${p.id}">
      <td class="num">${esc(p.numero)}</td>
      <td class="hide-m nowrap">${fmtD(p.dataEmissao)}</td>
      <td class="tt">${esc(p.cliente || '—')}<small>${esc(p.produto || 'Produto não informado')}${p.nfPedido ? ` · NF/Pedido ${esc(p.nfPedido)}` : ''}</small></td>
      <td class="hide-m">${p.tipo ? `<span class="tag">${pfRot(PF_TIPOS, p.tipo)}</span>` : '—'}</td>
      <td class="hide-m">${p.procedencia ? pfRot(PF_PROC, p.procedencia) : '—'}</td>
      <td>${pfPill(p.status)}</td>
      <td class="pf-acts nowrap">
        <button class="icon-btn" data-pact="print" data-id="${p.id}" title="Imprimir" aria-label="Imprimir ${esc(p.numero)}">${icon('print')}</button>
        <button class="icon-btn" data-pact="pdf" data-id="${p.id}" title="Baixar PDF" aria-label="Baixar PDF de ${esc(p.numero)}">${icon('download')}</button>
      </td>
    </tr>`).join('') || '<tr><td colspan="7"><div class="empty-mini" style="margin:10px">Nenhum parecer com esses filtros.</div></td></tr>';
}

/* ---------- Formulário ---------- */
async function renderParecer(id) {
  setTitle(id === 'novo' ? 'Novo parecer' : 'Parecer de Qualidade');
  const v = $('#view');
  v.innerHTML = '<div class="empty-mini">Carregando…</div>';
  try {
    if (!PF.lista) await pfCarregaLista();
    if (id === 'novo') {
      if (!PF.podeEditar) { location.hash = '#/relatorios'; return; }
      PF.d = pfVazio();
    } else PF.d = (await api('GET', '/pareceres/' + encodeURIComponent(id))).parecer;
  } catch (e) { v.innerHTML = `<div class="empty-mini">${esc(e.message)}</div>`; return; }
  S.dirty = false;
  drawParecer();
}
function pfFld(label, k, { type = 'text', req, ph = '', cls = '', rows = 4, list, help } = {}) {
  const val = PF.d[k] ?? '';
  const el = type === 'textarea' ? `<textarea data-pf="${k}" rows="${rows}" placeholder="${esc(ph)}">${esc(val)}</textarea>`
    : `<input type="${type}" data-pf="${k}" value="${esc(val)}" placeholder="${esc(ph)}" ${list ? `list="${list}"` : ''}>`;
  return `<label class="fld ${cls}" data-pfld="${k}"><span>${label}${req ? ' <b>*</b>' : ''}</span>${el}${help ? `<small class="fld-help">${help}</small>` : ''}</label>`;
}
function pfSeg(label, k, itens, req) {
  return `<div class="fld" data-pfld="${k}"><span>${label}${req ? ' <b>*</b>' : ''}</span><div class="seg">${itens.map(([v, l, c]) =>
    `<label style="--c:${c}"><input type="radio" name="pf-${k}" data-pf="${k}" value="${v}" ${PF.d[k] === v ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></div>`;
}
const pfSec = (n, titulo, sub, corpo) => `<section class="card sec pf-sec"><header class="sec-h"><span class="sec-n">${n}</span><div><h3>${titulo}</h3><p>${sub}</p></div></header><div class="sec-b">${corpo}</div></section>`;
function pfFotosHTML() {
  const d = PF.d, ed = pfEdita();
  return `<div class="pf-fotos">
    ${d.fotos.map((f, i) => `<figure class="pf-foto">
      <div class="thumb" style="background-image:url('${apiURL('/parecer-fotos/' + encodeURIComponent(f.id))}')"></div>
      <figcaption><b>Figura ${i + 1}</b>${ed ? `<input data-pfoto="${f.id}" value="${esc(f.legenda)}" placeholder="Descrição da imagem" aria-label="Legenda da figura ${i + 1}">` : `<span>${esc(f.legenda || 'Sem legenda')}</span>`}</figcaption>
      ${ed ? `<button class="icon-btn danger" data-pact="del-foto" data-id="${f.id}" title="Remover foto" aria-label="Remover figura ${i + 1}">${icon('trash')}</button>` : ''}
    </figure>`).join('')}
    ${ed ? `<label class="drop pf-drop" id="pf-drop">${icon('upload')}<span><b>Adicionar fotos da evidência</b><br>clique ou arraste aqui</span><span style="font-size:11px;color:var(--dim)">Aparecem como Figura 1, 2… no parecer</span><input type="file" id="pf-file" multiple accept="image/*" hidden></label>`
      : (d.fotos.length ? '' : '<div class="empty-mini">Nenhuma foto anexada.</div>')}
  </div>`;
}
function drawParecer() {
  const d = PF.d, ed = pfEdita(), v = $('#view');
  setTitle(d.numero || 'Novo parecer');
  const ncs = [...S.ncs].sort((a, b) => (b.numero || '').localeCompare(a.numero || ''));
  let banner = '';
  if (d.status === 'emitido') banner = `<div class="banner ok">${icon('checkc')}<div>Parecer <b>emitido</b> em ${fmtDT(d.emitidoEm)} por ${esc(d.emitidoPor || '—')}. ${REMOTE ? 'Use <b>Baixar PDF</b> para salvar uma cópia.' : d.pdfEm ? 'O PDF está arquivado no sistema.' : 'O PDF é arquivado no primeiro download.'}${PF.podeEditar ? ' Para corrigir, use <b>Reabrir para correção</b>.' : ''}</div></div>`;
  else if (!PF.podeEditar) banner = `<div class="banner mute">${icon('lock')}<div>Você está <b>visualizando</b> este rascunho. Quem preenche os pareceres é a Qualidade.</div></div>`;
  v.innerHTML = `
    <div class="ed-head">
      <a class="icon-btn" href="#/relatorios" title="Voltar para os relatórios" aria-label="Voltar para os relatórios">${icon('back')}</a>
      <div class="ed-title">
        <div class="ed-num">Parecer de Qualidade ${d.id ? pfPill(d.status) : ''}</div>
        <h2>${esc(d.cliente) || 'Novo parecer'}</h2>
        <div class="ed-meta">${d.id ? `Criado em ${fmtDT(d.criadoEm)} por ${esc(d.criadoPor || '—')} · Atualizado ${fmtDT(d.updatedAt)}` : 'Preencha o que o cliente relatou e a análise da Qualidade. O número do relatório é gerado ao salvar.'}</div>
      </div>
    </div>
    ${banner}
    <fieldset class="lock pf-form" ${ed ? '' : 'disabled'}>
      <div class="pf-faixa">
        <div><small>Relatório nº</small><b>${esc(d.numero) || 'Gerado ao salvar'}</b></div>
        <label><small>Data de emissão</small><input type="date" data-pf="dataEmissao" value="${esc(d.dataEmissao)}"></label>
        <label><small>NF / Pedido nº</small><input data-pf="nfPedido" value="${esc(d.nfPedido)}" placeholder="Ex.: NF 12345"></label>
      </div>
      <section class="card sec pf-sec"><header class="sec-h"><span class="sec-n">${icon('building')}</span><div><h3>Identificação</h3><p>Cliente, produto e quem registrou a ocorrência.</p></div></header><div class="sec-b">
        <div class="grid">
          ${pfFld('Cliente', 'cliente', { req: true, cls: 'c2', ph: 'Razão social' })}
          ${pfFld('Cód. cliente', 'codCliente')}
          ${pfFld('Contato', 'contato', { ph: 'Nome e telefone ou e-mail' })}
          ${pfFld('Produto', 'produto', { req: true, cls: 'c2', ph: 'Descrição / código do item' })}
          ${pfFld('Quantidade', 'quantidade')}
          ${pfFld('Lote / série', 'lote')}
          ${pfFld('Emitente', 'emitente', { ph: 'Nome — Qualidade', list: 'pf-pessoas' })}
          ${pfFld('Recebido em', 'recebidoEm', { type: 'date' })}
          <label class="fld c2"><span>Não conformidade relacionada</span><select data-pf="ncNumero"><option value="">Nenhuma</option>${ncs.map(n => `<option value="${esc(n.numero)}" ${n.numero === d.ncNumero ? 'selected' : ''}>${esc(n.numero)} · ${esc((n.cliente || n.titulo || '').slice(0, 50))}</option>`).join('')}${d.ncNumero && !ncs.some(n => n.numero === d.ncNumero) ? `<option selected>${esc(d.ncNumero)}</option>` : ''}</select><small class="fld-help">Opcional. Ao escolher, cliente e descrição vazios são preenchidos com os dados da NC.</small></label>
          <div class="c4">${pfSeg('Tipo de ocorrência', 'tipo', PF_TIPOS, true)}</div>
        </div></div></section>
      ${pfSec('01', 'Descrição da reclamação', 'O que o cliente relatou.', pfFld('Descrição', 'descricao', { type: 'textarea', req: true, rows: 5, ph: 'O problema, o item afetado, quando ocorreu e a referência (NF/Pedido).' }))}
      ${pfSec('02', 'Análise técnica', 'A análise feita pela Qualidade e as fotos da evidência.',
        pfFld('Análise', 'analise', { type: 'textarea', req: true, rows: 6, ph: 'A análise realizada, as evidências encontradas e as possíveis causas. Cite as figuras no texto (Figura 1).' })
        + `<div class="pf-fotos-box"><span class="pf-lbl">Fotos da evidência</span><div id="pf-fotos">${pfFotosHTML()}</div></div>`)}
      ${pfSec('03', 'Conclusão', 'Se a reclamação procede e por quê.',
        pfSeg('Procedência', 'procedencia', PF_PROC, true) + '<div style="height:14px"></div>'
        + pfFld('Conclusão', 'conclusao', { type: 'textarea', req: true, rows: 4, ph: 'A causa provável da falha e a justificativa da procedência.' }))}
      ${pfSec('04', 'Disposição e recomendações', 'O que será feito e o que o cliente deve fazer para evitar reincidência.',
        pfSeg('Disposição', 'disposicao', PF_DISP, true) + '<div style="height:14px"></div>'
        + pfFld('Ação e recomendações', 'recomendacoes', { type: 'textarea', req: true, rows: 4, ph: 'Reparo, material utilizado, prazo de retorno e recomendações ao cliente.' }))}
      <section class="card sec pf-sec"><header class="sec-h"><span class="sec-n">${icon('edit')}</span><div><h3>Assinaturas</h3><p>Nomes que aparecem no rodapé do parecer.</p></div></header><div class="sec-b">
        <div class="grid">
          ${pfFld('Responsável pela análise', 'responsavel', { req: true, cls: 'c2', list: 'pf-pessoas', help: 'Setor da Qualidade – Melting' })}
          ${pfFld('Aprovação', 'aprovacao', { cls: 'c2', list: 'pf-pessoas', help: 'Gestão da Qualidade – Melting' })}
        </div></div></section>
    </fieldset>
    <datalist id="pf-pessoas">${(S.pessoas || []).map(p => `<option value="${esc(p.nome || p)}">`).join('')}</datalist>
    ${d.id ? `<section class="card sec pf-sec"><header class="sec-h"><span class="sec-n">${icon('clock')}</span><div><h3>Histórico</h3><p>Quem criou, alterou, emitiu ou reabriu este parecer.</p></div></header><div class="sec-b">
      <ol class="pf-hist">${[...(d.historico || [])].reverse().map(e => `<li><b>${esc(e.acao)}</b><span>${esc(e.usuario)} · ${fmtDT(e.data)}</span></li>`).join('') || '<li>Sem eventos.</li>'}</ol></div></section>` : ''}
    <div class="actionbar" id="pf-bar">${pfBarHTML()}</div>`;
  pfBindDrop();
}
function pfBarHTML() {
  const d = PF.d, ed = pfEdita();
  let b = `<span class="dirty ${S.dirty ? 'on' : ''}" id="pf-dirty">● Alterações não salvas</span><div class="sp"></div>`;
  if (isAdmin() && d.id) b += `<button class="icon-btn danger" data-pact="del" title="Excluir parecer" aria-label="Excluir parecer">${icon('trash')}</button>`;
  if (d.id || ed) b += `<button class="btn btn-ghost" data-pact="print-cur">${icon('print')}<span>Imprimir</span></button>
    <button class="btn btn-ghost" data-pact="pdf-cur">${icon('download')}<span>Baixar PDF</span></button>`;
  if (ed) return b + `<button class="btn btn-secondary" data-pact="salvar">${icon('save')}<span class="lg">Salvar rascunho</span><span class="sm">Salvar</span></button>
    <button class="btn btn-primary" data-pact="emitir">${icon('check')}<span class="lg">Emitir parecer</span><span class="sm">Emitir</span></button>`;
  if (d.status === 'emitido' && PF.podeEditar) b += `<button class="btn btn-secondary" data-pact="reabrir">${icon('rotate')}<span class="lg">Reabrir para correção</span><span class="sm">Reabrir</span></button>`;
  return b;
}
function pfSujo(on = true) { S.dirty = on; $('#pf-dirty')?.classList.toggle('on', on); }
function pfBindDrop() {
  const dz = $('#pf-drop'); if (!dz) return;
  dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('over'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('over'));
  dz.addEventListener('drop', e => { e.preventDefault(); dz.classList.remove('over'); pfAddFotos([...e.dataTransfer.files]); });
}
function pfFaltando() {
  return Object.keys(PF_OBRIG).filter(k => !String(PF.d[k] || '').trim());
}
async function pfSalvar({ silent } = {}) {
  const d = PF.d;
  const body = { ...d }; delete body.fotos; delete body.historico;
  try {
    const r = d.id ? await api('PUT', '/pareceres/' + d.id, body) : await api('POST', '/pareceres', body);
    const novo = !d.id;
    PF.d = r.parecer; PF.lista = null; pfSujo(false);
    if (novo) { S.skip = true; location.hash = '#/relatorio/' + PF.d.id; S.lastHash = location.hash; }
    if (!silent) { toast(novo ? `Parecer ${PF.d.numero} criado` : 'Rascunho salvo'); drawParecer(); }
    return true;
  } catch (e) { toast(e.message, 'err'); return false; }
}
async function pfAddFotos(files) {
  if (!pfEdita()) return;
  if (!PF.d.id && !(await pfSalvar({ silent: true }))) return;
  for (const f of files) {
    if (!f.type.startsWith('image/')) { toast(`${f.name}: use uma imagem`, 'err'); continue; }
    try {
      toast(`Enviando ${f.name}…`, 'info');
      const data = await compressImg(f);
      const r = await api('POST', `/pareceres/${PF.d.id}/fotos`, { data, legenda: '' });
      PF.d.fotos = r.fotos;
    } catch (e) { toast(`${f.name}: ${e.message}`, 'err'); }
  }
  drawParecer();
}
async function pfBaixarPDF(id, numero) {
  // versão online: não há navegador no servidor; a folha abre pronta e o PDF sai pela janela de impressão
  if (REMOTE) { pfImprimir(id); toast('Na janela de impressão, escolha “Salvar como PDF”.', 'info'); return; }
  toast('Gerando o PDF…', 'info');
  try {
    const r = await fetch(`/api/pareceres/${encodeURIComponent(id)}/pdf`, { credentials: 'same-origin' });
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.erro || `Erro ${r.status}`); }
    const blob = await r.blob();
    const cd = r.headers.get('Content-Disposition') || '';
    const m = cd.match(/filename\*=UTF-8''([^;]+)/);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = m ? decodeURIComponent(m[1]) : `Parecer ${String(numero || '').replace('/', '-')}.pdf`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('PDF baixado');
  } catch (e) {
    toast(e.message, 'err');
  }
}
const pfImprimir = id => window.open(`/parecer.html?id=${encodeURIComponent(id)}&print=1`, '_blank');

/* ---------- Eventos ---------- */
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.pff) { PF.f[t.dataset.pff] = t.value; drawRelatoriosLinhas(); return; }
  if (!t.dataset.pf || !PF.d || t.type === 'radio') return;
  PF.d[t.dataset.pf] = t.value;
  t.closest('.fld')?.classList.remove('invalid');
  if (t.dataset.pf === 'cliente') { const h = $('.ed-title h2'); if (h) h.textContent = t.value || 'Novo parecer'; }
  pfSujo();
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.pff) { PF.f[t.dataset.pff] = t.value; drawRelatoriosLinhas(); return; }
  if (t.id === 'pf-file') { pfAddFotos([...t.files]); t.value = ''; return; }
  if (t.dataset.pfoto) {
    try { PF.d.fotos = (await api('PUT', '/parecer-fotos/' + t.dataset.pfoto, { legenda: t.value })).fotos; toast('Legenda salva'); }
    catch (err) { toast(err.message, 'err'); }
    return;
  }
  if (!t.dataset.pf || !PF.d) return;
  PF.d[t.dataset.pf] = t.value;
  t.closest('.fld')?.classList.remove('invalid');
  if (t.dataset.pf === 'ncNumero' && t.value) {   // puxa cliente e descrição da NC, sem apagar o que já foi escrito
    const n = S.ncs.find(x => x.numero === t.value);
    if (n) {
      const set = (k, v) => { if (!String(PF.d[k] || '').trim() && v) { PF.d[k] = v; const el = $(`[data-pf="${k}"]`); if (el) el.value = v; } };
      set('cliente', (n.cliente || '').toUpperCase()); set('descricao', n.descricao || '');
      const h = $('.ed-title h2'); if (h) h.textContent = PF.d.cliente || 'Novo parecer';
    }
  }
  pfSujo();
});
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-pact]'); if (!t) return;
  const act = t.dataset.pact, d = PF.d;
  switch (act) {
    case 'open': location.hash = '#/relatorio/' + t.dataset.id; break;
    case 'print': e.stopPropagation(); pfImprimir(t.dataset.id); break;
    case 'pdf': { e.stopPropagation(); const p = PF.lista?.find(x => x.id === t.dataset.id); pfBaixarPDF(t.dataset.id, p?.numero); break; }
    case 'salvar': pfSalvar(); break;
    case 'print-cur':
      if ((S.dirty || !d.id) && pfEdita() && !(await pfSalvar({ silent: true }))) break;
      drawParecer(); pfImprimir(PF.d.id); break;
    case 'pdf-cur':
      if ((S.dirty || !d.id) && pfEdita() && !(await pfSalvar({ silent: true }))) break;
      drawParecer(); pfBaixarPDF(PF.d.id, PF.d.numero); break;
    case 'emitir': {
      const falta = pfFaltando();
      $$('[data-pfld]').forEach(el => el.classList.toggle('invalid', falta.includes(el.dataset.pfld)));
      if (falta.length) {
        toast('Preencha antes de emitir: ' + falta.map(k => PF_OBRIG[k]).join(', '), 'err');
        $(`[data-pfld="${falta[0]}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        break;
      }
      if (S.dirty || !d.id) { if (!(await pfSalvar({ silent: true }))) break; }
      if (!(await confirmBox('Emitir parecer', `Emitir o parecer <b>${esc(PF.d.numero)}</b> para <b>${esc(PF.d.cliente)}</b>?<br><br>Depois de emitido ele fica bloqueado para edição${REMOTE ? '' : ' e o PDF é arquivado no sistema'}. Para corrigir, será preciso reabrir.`, 'Emitir parecer'))) { drawParecer(); break; }
      toast(REMOTE ? 'Emitindo o parecer…' : 'Emitindo e arquivando o PDF…', 'info');
      try {
        const r = await api('POST', `/pareceres/${PF.d.id}/emitir`, {});
        PF.d = r.parecer; PF.lista = null; drawParecer();
        if (r.aviso) toast('Parecer emitido, mas o PDF não foi arquivado: ' + r.aviso, 'err'); else toast(`Parecer ${PF.d.numero} emitido${REMOTE ? '' : ' e arquivado'}`);
      } catch (err) { toast(err.message, 'err'); drawParecer(); }
      break;
    }
    case 'reabrir': {
      const motivo = await askText('Reabrir para correção', `O parecer <b>${esc(d.numero)}</b> volta a ser rascunho${REMOTE ? '' : ' e o PDF arquivado é descartado. Ao emitir de novo, um novo PDF é arquivado'}.`, 'O que precisa ser corrigido');
      if (motivo == null) break;
      try { PF.d = (await api('POST', `/pareceres/${d.id}/reabrir`, { motivo })).parecer; PF.lista = null; drawParecer(); toast('Parecer reaberto para correção'); }
      catch (err) { toast(err.message, 'err'); }
      break;
    }
    case 'del-foto': {
      e.preventDefault();
      if (!(await confirmBox('Remover foto', 'Remover esta foto do parecer?', 'Remover', true))) break;
      try { PF.d.fotos = (await api('DELETE', '/parecer-fotos/' + t.dataset.id)).fotos; $('#pf-fotos').innerHTML = pfFotosHTML(); pfBindDrop(); toast('Foto removida'); }
      catch (err) { toast(err.message, 'err'); }
      break;
    }
    case 'del':
      if (!(await confirmBox('Excluir parecer', `Excluir o parecer <b>${esc(d.numero)}</b>, as fotos${REMOTE ? '' : ' e o PDF arquivado'}?<br><br><b style="color:var(--err)">Esta ação não pode ser desfeita.</b>`, 'Excluir', true))) break;
      try { await api('DELETE', '/pareceres/' + d.id); S.dirty = false; PF.lista = null; toast(`Parecer ${d.numero} excluído`); location.hash = '#/relatorios'; }
      catch (err) { toast(err.message, 'err'); }
      break;
  }
});

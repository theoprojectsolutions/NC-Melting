/* =========================================================
   REMESSAS PARA CONSERTO
   Itens do cliente enviados para conserto e acompanhados até voltarem ao cliente.
   Quadro por etapa (como o Kanban das NCs), lista e formulário.
   Usa as utilidades de app.js (S, api, $, $$, esc, icon, toast, confirmBox, askText, compressImg, readFile…).
   ========================================================= */
'use strict';
const RM = { lista: null, podeEditar: false, d: null, pend: [], modo: 'quadro', f: { q: '' } };
const RM_FLOW = ['aguardando', 'enviada', 'conserto', 'retornada', 'concluida'];
const RM_ST = {
  aguardando: { label: 'Aguardando envio',      color: '#94a3b8' },
  enviada:    { label: 'Enviada para conserto', color: '#38bdf8' },
  conserto:   { label: 'Em conserto',           color: '#a78bfa' },
  retornada:  { label: 'Retornou do conserto',  color: '#f5a524' },
  concluida:  { label: 'Entregue ao cliente',   color: '#34d399' },
  cancelada:  { label: 'Cancelada',             color: '#7d8ea3' },
};
const RM_OBRIG = { pedido: 'Pedido nº', cliente: 'Cliente', produto: 'Produto / equipamento', defeito: 'Defeito relatado' };
const RM_ETAPA = {   // o que precisa estar preenchido para a remessa ficar em cada etapa (o servidor confere igual)
  enviada: { destino: 'Empresa do conserto', nfRemessa: 'NF de remessa', dataEnvio: 'Data de envio' },
  retornada: { nfRetorno: 'NF de retorno', dataRetorno: 'Data de retorno' },
  concluida: { dataEntrega: 'Data de entrega ao cliente' },
};
const RM_PROX = {   // botão principal de cada etapa
  aguardando: ['enviada', 'Marcar como enviada', 'Enviar'],
  enviada: ['conserto', 'Confirmar que está em conserto', 'Em conserto'],
  conserto: ['retornada', 'Registrar retorno', 'Retorno'],
  retornada: ['concluida', 'Entregar ao cliente', 'Entregar'],
};
const RM_GARANTIA = [['sim', 'Em garantia', '#34d399'], ['nao', 'Fora de garantia', '#f5a524'], ['verificar', 'A verificar', '#94a3b8']];
const RM_ORC = [['aguardando', 'Aguardando', '#94a3b8'], ['aprovado', 'Aprovado', '#34d399'], ['reprovado', 'Reprovado', '#f43f5e'], ['sem', 'Sem custo', '#38bdf8']];
const rmPill = k => `<span class="pill" style="--c:${RM_ST[k]?.color || '#94a3b8'}"><i></i>${RM_ST[k]?.label || k}</span>`;
const rmVazio = () => ({ id: '', numero: '', status: 'aguardando', version: 0, pedido: '', cliente: '', codCliente: '', contato: '', nfCliente: '',
  dataEntrada: todayISO(), produto: '', codigo: '', quantidade: '1', serie: '', garantia: '', defeito: '', servico: '', destino: '', destinoContato: '',
  nfRemessa: '', dataEnvio: '', transporte: '', previsao: '', orcamento: '', orcamentoStatus: '', nfRetorno: '', dataRetorno: '', laudo: '',
  dataEntrega: '', responsavel: S.me.nome, observacoes: '', ncNumero: '', anexos: [], historico: [] });
const rmFechada = d => d.status === 'concluida' || d.status === 'cancelada';
const rmEdita = () => RM.podeEditar && RM.d && (!rmFechada(RM.d) || isAdmin());
/** Campos que faltam para a remessa estar na etapa `st` (acumulativo, como no servidor). */
function rmFalta(d, st) {
  const f = Object.keys(RM_OBRIG).filter(k => !String(d[k] || '').trim());
  const i = RM_FLOW.indexOf(st);
  RM_FLOW.slice(1, i + 1).forEach(et => Object.keys(RM_ETAPA[et] || {}).forEach(k => { if (!String(d[k] || '').trim()) f.push(k); }));
  return f;
}
const rmRotulo = k => RM_OBRIG[k] || Object.values(RM_ETAPA).find(e => e[k])?.[k] || k;
/** Selo de retorno previsto (só enquanto está fora: enviada / em conserto). */
function rmPrazo(r) {
  if (!['enviada', 'conserto'].includes(r.status) || !r.previsao) return '';
  const dd = dayDiff(todayISO(), r.previsao);
  const cls = dd < 0 ? 'late' : dd <= 3 ? 'soon' : 'ok';
  const txt = dd < 0 ? `${-dd} dia${dd === -1 ? '' : 's'} atrasada` : dd === 0 ? 'Retorna hoje' : `Retorno em ${dd} dia${dd === 1 ? '' : 's'}`;
  return `<span class="kprazo ${cls}" title="Retorno previsto em ${fmtD(r.previsao)}">${icon('clock')}${txt}</span>`;
}

async function rmCarregaLista() {
  const r = await api('GET', '/remessas');
  RM.lista = r.remessas; RM.podeEditar = r.podeEditar;
}

/* ---------- Quadro e lista ---------- */
async function renderRemessas() {
  setTitle('Remessas para conserto');
  const v = $('#view');
  v.innerHTML = '<div class="empty-mini">Carregando…</div>';
  try { await rmCarregaLista(); } catch (e) { v.innerHTML = `<div class="empty-mini">${esc(e.message)}</div>`; return; }
  try { RM.modo = localStorage.getItem('nc-rm-modo') || 'quadro'; } catch { /* ignora */ }
  drawRemessas();
}
function drawRemessas() {
  const v = $('#view'), L = RM.lista;
  const novo = RM.podeEditar ? `<a class="btn btn-primary" href="#/remessa/nova">${icon('plus')}<span>Nova remessa</span></a>` : '';
  if (!L.length) {
    v.innerHTML = `<div class="card pf-vazio">${icon('truck')}<h2>Nenhuma remessa para conserto</h2>
      <p>Registre aqui cada item do cliente que vai para conserto: pedido, cliente, defeito e para onde foi. O quadro mostra em que etapa cada um está, do envio até a entrega ao cliente.</p>${novo}</div>`;
    return;
  }
  v.innerHTML = `
    <div class="toolbar">
      <label class="search">${icon('search')}<input type="search" data-rmf="q" value="${esc(RM.f.q)}" placeholder="Buscar por pedido, cliente, produto, NF, série…"></label>
      <div class="view-toggle" role="group" aria-label="Forma de exibição">
        <button class="${RM.modo === 'quadro' ? 'on' : ''}" data-ract="modo" data-m="quadro" aria-pressed="${RM.modo === 'quadro'}">${icon('kanban')}Quadro</button>
        <button class="${RM.modo === 'lista' ? 'on' : ''}" data-ract="modo" data-m="lista" aria-pressed="${RM.modo === 'lista'}">${icon('list')}Lista</button>
      </div>
      <span class="sp" style="flex:1"></span>${novo}
    </div>
    ${RM.modo === 'quadro' && RM.podeEditar ? '<p class="muted" style="margin:-4px 0 12px;font-size:13px">Arraste um cartão para mudar a remessa de etapa. O sistema pede o que faltar (NF, datas) antes de mover.</p>' : ''}
    <div id="rm-body"></div>`;
  drawRemessasCorpo();
}
function rmFiltradas() {
  const q = norm(RM.f.q);
  return RM.lista.filter(r => !q || norm([r.numero, r.pedido, r.cliente, r.produto, r.codigo, r.serie, r.destino, r.nfRemessa, r.nfRetorno, r.nfCliente].join(' ')).includes(q));
}
function drawRemessasCorpo() {
  const box = $('#rm-body'); if (!box) return;
  const rows = rmFiltradas();
  if (RM.modo === 'lista') {
    box.innerHTML = `<div class="result-info"><span><b style="color:var(--text)">${rows.length}</b> de ${RM.lista.length} remessa${RM.lista.length === 1 ? '' : 's'}</span></div>
      <div class="card table-wrap"><table class="tbl pf-tbl"><thead><tr><th>Nº</th><th>Pedido</th><th>Cliente / produto</th><th class="hide-m">Conserto em</th><th class="hide-m">Envio</th><th class="hide-m">Retorno previsto</th><th>Etapa</th></tr></thead><tbody>
      ${rows.map(r => `<tr data-ract="open" data-id="${r.id}">
        <td class="num">${esc(r.numero)}</td><td class="nowrap"><b>${esc(r.pedido)}</b></td>
        <td class="tt">${esc(r.cliente)}<small>${esc(r.produto)}${r.serie ? ` · série ${esc(r.serie)}` : ''}</small></td>
        <td class="hide-m">${esc(r.destino || '—')}</td><td class="hide-m nowrap">${fmtD(r.dataEnvio)}</td>
        <td class="hide-m nowrap">${r.previsao ? fmtD(r.previsao) : '—'} ${rmPrazo(r)}</td><td>${rmPill(r.status)}</td></tr>`).join('')
        || '<tr><td colspan="7"><div class="empty-mini" style="margin:10px">Nenhuma remessa com essa busca.</div></td></tr>'}
      </tbody></table></div>`;
    return;
  }
  const cols = [...RM_FLOW, 'cancelada'];
  box.innerHTML = `<div class="kanban rm-kanban">${cols.map(k => {
    const list = rows.filter(r => r.status === k).sort((a, b) => (a.previsao || '9').localeCompare(b.previsao || '9') || b.numero.localeCompare(a.numero));
    const shown = k === 'concluida' || k === 'cancelada' ? list.slice(0, 15) : list;
    return `<div class="kcol" data-col="${k}">
      <div class="kcol-h" style="--c:${RM_ST[k].color}">${RM_ST[k].label}<span>${list.length}</span></div>
      ${shown.map(r => `<div class="kcard rm-card" draggable="${RM.podeEditar && (!rmFechada(r) || isAdmin())}" data-ract="open" data-id="${r.id}" style="--sc:${RM_ST[r.status].color}">
        <div class="khead"><span class="num">${esc(r.numero)}</span>${rmPrazo(r)}</div>
        <div class="rm-ped">Pedido <b>${esc(r.pedido)}</b></div>
        <div class="kcli" title="Cliente">${icon('building')}<span>${esc((r.cliente || '').toUpperCase())}</span></div>
        <span class="tt">${esc(r.produto)}${r.quantidade && r.quantidade !== '1' ? ` <small>(${esc(r.quantidade)})</small>` : ''}</span>
        ${r.destino ? `<div class="rm-dest" title="Empresa do conserto">${icon('truck')}<span>${esc(r.destino)}</span></div>` : ''}
        ${k === 'cancelada' && r.motivoCancelamento ? `<div class="rm-motivo" title="Motivo do cancelamento">${esc(r.motivoCancelamento)}</div>` : ''}
        <div class="meta kfoot"><span class="kdata" title="Recebido do cliente em">${icon('calendar')}${fmtD(r.dataEntrada)}</span>${r.nAnexos ? `<span title="Anexos">${icon('file')}${r.nAnexos}</span>` : ''}${r.garantia === 'sim' ? '<span class="tag">Garantia</span>' : ''}</div>
      </div>`).join('')}
      ${!list.length ? '<div class="kempty">Nenhuma remessa nesta etapa.</div>' : ''}
      ${list.length > shown.length ? `<div class="kempty">Mostrando 15 de ${list.length}. Use a lista para ver todas.</div>` : ''}
    </div>`;
  }).join('')}</div>`;
  let dragId = null;
  $$('.rm-card[draggable=true]').forEach(c => {
    c.addEventListener('dragstart', e => { dragId = c.dataset.id; c.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; });
    c.addEventListener('dragend', () => { c.classList.remove('dragging'); $$('.rm-kanban .kcol').forEach(x => x.classList.remove('over')); });
  });
  $$('.rm-kanban .kcol').forEach(col => {
    col.addEventListener('dragover', e => { e.preventDefault(); col.classList.add('over'); });
    col.addEventListener('dragleave', () => col.classList.remove('over'));
    col.addEventListener('drop', async e => {
      e.preventDefault(); col.classList.remove('over');
      const r = RM.lista.find(x => x.id === dragId); if (!r || r.status === col.dataset.col) return;
      const novo = await rmMover(r, col.dataset.col);
      if (novo) { Object.assign(r, novo); drawRemessasCorpo(); }
    });
  });
}
/** Muda a etapa. Se faltar algo (NF, datas), abre o formulário com os campos marcados. Devolve a remessa atualizada. */
async function rmMover(r, novo) {
  let motivo = '';
  if (novo === 'cancelada') {
    motivo = await askText('Cancelar remessa', `Cancelar a remessa <b>${esc(r.numero)}</b> do pedido <b>${esc(r.pedido)}</b>? Ela vai para a coluna Cancelada com o motivo.`, 'Motivo do cancelamento');
    if (motivo == null) return null;
    if (!motivo.trim()) { toast('Informe o motivo do cancelamento', 'err'); return null; }
  } else {
    const falta = rmFalta(r, novo);
    if (falta.length) {
      toast(`Para mover para “${RM_ST[novo].label}”, preencha: ${falta.map(rmRotulo).join(', ')}`, 'err');
      if (location.hash !== '#/remessa/' + r.id) { RM.marcar = falta; location.hash = '#/remessa/' + r.id; }
      return null;
    }
    if (rmFechada(r) && !(await confirmBox('Reabrir remessa', `A remessa <b>${esc(r.numero)}</b> está <b>${RM_ST[r.status].label.toLowerCase()}</b>. Mover para <b>${RM_ST[novo].label}</b>?`, 'Mover'))) return null;
  }
  try {
    const x = (await api('POST', `/remessas/${r.id}/status`, { status: novo, motivo })).remessa;
    toast(`${x.numero}: ${RM_ST[novo].label}`);
    return x;
  } catch (e) {
    toast(e.message, 'err');
    if (e.data?.campos && location.hash !== '#/remessa/' + r.id) { RM.marcar = e.data.campos; location.hash = '#/remessa/' + r.id; }
    return null;
  }
}

/* ---------- Formulário ---------- */
async function renderRemessa(id) {
  setTitle(id === 'nova' ? 'Nova remessa' : 'Remessa para conserto');
  const v = $('#view');
  v.innerHTML = '<div class="empty-mini">Carregando…</div>';
  RM.pend = [];
  try {
    if (!RM.lista) await rmCarregaLista();
    if (id === 'nova') {
      if (!RM.podeEditar) { location.hash = '#/remessas'; return; }
      RM.d = rmVazio();
    } else RM.d = (await api('GET', '/remessas/' + encodeURIComponent(id))).remessa;
  } catch (e) { v.innerHTML = `<div class="empty-mini">${esc(e.message)}</div>`; return; }
  S.dirty = false;
  drawRemessa();
  if (RM.marcar) { rmMarca(RM.marcar); RM.marcar = null; }
}
function rmFld(label, k, { type = 'text', req, ph = '', cls = '', rows = 3, list, help, attrs = '' } = {}) {
  const val = RM.d[k] ?? '';
  const el = type === 'textarea' ? `<textarea data-rm="${k}" rows="${rows}" placeholder="${esc(ph)}">${esc(val)}</textarea>`
    : `<input type="${type}" data-rm="${k}" value="${esc(val)}" placeholder="${esc(ph)}" ${list ? `list="${list}"` : ''} ${attrs}>`;
  return `<label class="fld ${cls}" data-rmfld="${k}"><span>${label}${req ? ' <b>*</b>' : ''}</span>${el}${help ? `<small class="fld-help">${help}</small>` : ''}</label>`;
}
function rmSeg(label, k, itens) {
  return `<div class="fld" data-rmfld="${k}"><span>${label}</span><div class="seg">${itens.map(([v, l, c]) =>
    `<label style="--c:${c}"><input type="radio" name="rm-${k}" data-rm="${k}" value="${v}" ${RM.d[k] === v ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></div>`;
}
const rmSec = (ic, titulo, sub, corpo, extra = '') => `<section class="card sec pf-sec ${extra}"><header class="sec-h"><span class="sec-n">${icon(ic)}</span><div><h3>${titulo}</h3><p>${sub}</p></div></header><div class="sec-b">${corpo}</div></section>`;
function rmStepper(d) {
  if (d.status === 'cancelada') return '';
  const ci = RM_FLOW.indexOf(d.status), fin = d.status === 'concluida';
  return `<ol class="card stepper">${RM_FLOW.map((k, i) => `<li class="${i < ci || fin ? 'done' : i === ci ? 'current' : ''}"><span class="dot">${i < ci || fin ? icon('check') : i + 1}</span><span class="lbl">${RM_ST[k].label}</span></li>`).join('')}</ol>`;
}
function rmAnexosHTML() {
  const d = RM.d, ed = rmEdita();
  const itens = d.id
    ? d.anexos.map(a => `<div class="anexo" data-ract="ver-anexo" data-id="${a.id}" title="${esc(a.nome)} · ${esc(a.por)} ${fmtDT(a.criadoEm)}">
        <div class="thumb" ${a.tipo.startsWith('image/') ? `style="background-image:url('${apiURL('/remessa-anexos/' + encodeURIComponent(a.id))}')"` : ''}>${a.tipo.startsWith('image/') ? '' : icon('file')}</div>
        <div class="nm">${esc(a.nome)}<small>${fmtSize(a.tamanho)}</small></div>
        ${ed ? `<button class="icon-btn danger" data-ract="del-anexo" data-id="${a.id}" title="Remover anexo" aria-label="Remover ${esc(a.nome)}">${icon('trash')}</button>` : ''}</div>`).join('')
    : RM.pend.map((p, i) => `<div class="anexo" title="${esc(p.nome)}">
        <div class="thumb" ${p.tipo.startsWith('image/') ? `style="background-image:url('${p.data}')"` : ''}>${p.tipo.startsWith('image/') ? '' : icon('file')}</div>
        <div class="nm">${esc(p.nome)}<small>será enviado ao registrar</small></div>
        <button class="icon-btn danger" data-ract="del-pend" data-i="${i}" title="Remover" aria-label="Remover ${esc(p.nome)}">${icon('trash')}</button></div>`).join('');
  const drop = ed ? `<label class="drop" id="rm-drop">${icon('upload')}<span><b>Adicionar arquivos</b><br>clique ou arraste aqui</span><span style="font-size:11px;color:var(--dim)">NF, fotos do item, orçamento · imagens ou PDF</span><input type="file" id="rm-file" multiple accept="image/*,application/pdf" hidden></label>` : '';
  return `<div class="anexos">${itens}${drop}</div>${!itens && !ed ? '<div class="empty-mini">Nenhum anexo.</div>' : ''}`;
}
function drawRemessa() {
  const d = RM.d, ed = rmEdita(), nova = !d.id, v = $('#view');
  setTitle(d.numero || 'Nova remessa');
  const ncs = [...S.ncs].sort((a, b) => (b.numero || '').localeCompare(a.numero || ''));
  let banner = '';
  if (d.status === 'cancelada') banner = `<div class="banner mute">${icon('ban')}<div>Remessa <b>cancelada</b>. Motivo: ${esc(d.motivoCancelamento || '—')}${isAdmin() ? ' · O administrador pode reativá-la.' : ''}</div></div>`;
  else if (d.status === 'concluida') banner = `<div class="banner ok">${icon('checkc')}<div>Item <b>entregue ao cliente</b> em ${fmtD(d.dataEntrega)}. Remessa concluída.</div></div>`;
  else if (!RM.podeEditar) banner = `<div class="banner mute">${icon('lock')}<div>Você está <b>consultando</b> esta remessa.</div></div>`;
  const sec1 = rmSec('building', 'Cliente e pedido', 'De quem é o item e a qual pedido se refere.', `<div class="grid">
      ${rmFld('Pedido nº', 'pedido', { req: true, ph: 'Ex.: 34.521' })}
      ${rmFld('Cliente', 'cliente', { req: true, cls: 'c2', ph: 'Razão social' })}
      ${rmFld('Cód. cliente', 'codCliente')}
      ${rmFld('Contato', 'contato', { cls: 'c2', ph: 'Nome e telefone ou e-mail' })}
      ${rmFld('NF do cliente', 'nfCliente', { ph: 'NF com que o item chegou' })}
      ${rmFld('Recebido do cliente em', 'dataEntrada', { type: 'date' })}
      <label class="fld c2"><span>Não conformidade relacionada</span><select data-rm="ncNumero"><option value="">Nenhuma</option>${ncs.map(n => `<option value="${esc(n.numero)}" ${n.numero === d.ncNumero ? 'selected' : ''}>${esc(n.numero)} · ${esc((n.cliente || n.titulo || '').slice(0, 50))}</option>`).join('')}${d.ncNumero && !ncs.some(n => n.numero === d.ncNumero) ? `<option selected>${esc(d.ncNumero)}</option>` : ''}</select><small class="fld-help">Opcional, quando o conserto vem de uma NC.</small></label>
      ${rmFld('Responsável', 'responsavel', { cls: 'c2', list: 'rm-pessoas', help: 'Quem acompanha esta remessa.' })}
    </div>`);
  const sec2 = rmSec('cog', 'Item para conserto', 'O que vai para conserto e qual é o problema.', `<div class="grid">
      ${rmFld('Produto / equipamento', 'produto', { req: true, cls: 'c2', ph: 'Descrição do item' })}
      ${rmFld('Código', 'codigo')}
      ${rmFld('Quantidade', 'quantidade')}
      ${rmFld('Nº de série / lote', 'serie', { cls: 'c2' })}
      <div class="c2">${rmSeg('Garantia', 'garantia', RM_GARANTIA)}</div>
      ${rmFld('Defeito relatado', 'defeito', { type: 'textarea', req: true, cls: 'c4', ph: 'O que o cliente relatou: falha, quando ocorreu, condições de uso.' })}
      ${rmFld('Serviço solicitado', 'servico', { type: 'textarea', cls: 'c4', rows: 2, ph: 'Ex.: revisão completa, troca de vedações, teste de pressão.' })}
    </div>`);
  const sec3 = rmSec('truck', 'Envio para conserto', 'Para onde o item foi e quando deve voltar. Necessário para marcar como enviada.', `<div class="grid">
      ${rmFld('Empresa do conserto', 'destino', { cls: 'c2', ph: 'Assistência técnica / fornecedor' })}
      ${rmFld('Contato da empresa', 'destinoContato', { cls: 'c2' })}
      ${rmFld('NF de remessa', 'nfRemessa', { ph: 'NF de remessa para conserto' })}
      ${rmFld('Data de envio', 'dataEnvio', { type: 'date' })}
      ${rmFld('Transporte', 'transporte', { ph: 'Transportadora, retirada, motoboy…' })}
      ${rmFld('Retorno previsto', 'previsao', { type: 'date' })}
    </div>`);
  const sec4 = rmSec('money', 'Orçamento', 'Valor do conserto e se o cliente aprovou.', `<div class="grid">
      ${rmFld('Valor do orçamento (R$)', 'orcamento', { ph: '0,00', attrs: 'inputmode="decimal"' })}
      <div class="c3">${rmSeg('Situação do orçamento', 'orcamentoStatus', RM_ORC)}</div>
    </div>`);
  const sec5 = rmSec('checkc', 'Retorno e entrega', 'Quando o item voltou, o que foi feito e quando foi entregue ao cliente.', `<div class="grid">
      ${rmFld('NF de retorno', 'nfRetorno')}
      ${rmFld('Data de retorno', 'dataRetorno', { type: 'date' })}
      ${rmFld('Entregue ao cliente em', 'dataEntrega', { type: 'date' })}
      <span></span>
      ${rmFld('Serviço executado / laudo', 'laudo', { type: 'textarea', cls: 'c4', ph: 'O que a empresa do conserto fez, peças trocadas, testes, garantia do serviço.' })}
    </div>`);
  const secAnx = rmSec('upload', 'Anexos', 'NF de remessa e retorno, fotos do item, orçamento.', `<div id="rm-anexos">${rmAnexosHTML()}</div>`);
  const secObs = rmSec('edit', 'Observações', 'Qualquer informação útil para quem acompanha.', rmFld('Observações', 'observacoes', { type: 'textarea', rows: 3 }));
  v.innerHTML = `
    <div class="ed-head">
      <a class="icon-btn" href="#/remessas" title="Voltar para as remessas" aria-label="Voltar para as remessas">${icon('back')}</a>
      <div class="ed-title">
        <div class="ed-num">${d.numero ? esc(d.numero) : 'Remessa para conserto'} ${d.id ? rmPill(d.status) : ''}</div>
        <h2>${d.pedido ? 'Pedido ' + esc(d.pedido) : 'Nova remessa'}${d.cliente ? ` · ${esc(d.cliente)}` : ''}</h2>
        <div class="ed-meta">${d.id ? `Registrada em ${fmtDT(d.criadoEm)} por ${esc(d.criadoPor || '—')} · Atualizada ${fmtDT(d.updatedAt)}` : 'Preencha o cliente, o pedido e o item. Envio, orçamento e retorno são preenchidos depois, conforme a remessa anda.'}</div>
      </div>
    </div>
    ${d.id ? rmStepper(d) : ''}
    ${banner}
    <fieldset class="lock pf-form" ${ed ? '' : 'disabled'}>
      ${sec1}${sec2}${secAnx}
      ${nova ? `<div class="sec-prox card"><b>Depois de registrar</b><p>As etapas <b>Envio para conserto</b>, <b>Orçamento</b> e <b>Retorno e entrega</b> aparecem aqui para serem preenchidas conforme a remessa anda.</p></div>` : sec3 + sec4 + sec5 + secObs}
    </fieldset>
    <datalist id="rm-pessoas">${(S.pessoas || []).map(p => `<option value="${esc(p.nome || p)}">`).join('')}</datalist>
    ${d.id ? rmSec('clock', 'Histórico', 'Quem registrou, alterou e mudou a etapa.', `<ol class="pf-hist">${[...(d.historico || [])].reverse().map(e => `<li><b>${esc(e.acao)}</b><span>${esc(e.usuario)} · ${fmtDT(e.data)}</span></li>`).join('') || '<li>Sem eventos.</li>'}</ol>`) : ''}
    <div class="actionbar" id="rm-bar">${rmBarHTML()}</div>`;
  rmBindDrop();
}
function rmBarHTML() {
  const d = RM.d, ed = rmEdita();
  let b = `<span class="dirty ${S.dirty ? 'on' : ''}" id="rm-dirty">● Alterações não salvas</span><div class="sp"></div>`;
  if (!RM.podeEditar) return b;
  if (isAdmin() && d.id) b += `<button class="icon-btn danger" data-ract="del" title="Excluir remessa" aria-label="Excluir remessa">${icon('trash')}</button>`;
  if (!d.id) return b + `<button class="btn btn-primary" data-ract="salvar">${icon('save')}<span class="lg">Registrar remessa</span><span class="sm">Registrar</span></button>`;
  if (rmFechada(d)) return b + (isAdmin() ? `<button class="btn btn-secondary" data-ract="reativar">${icon('rotate')}<span class="lg">${d.status === 'cancelada' ? 'Reativar remessa' : 'Reabrir remessa'}</span><span class="sm">Reabrir</span></button>` + (ed ? `<button class="btn btn-secondary" data-ract="salvar">${icon('save')}<span>Salvar</span></button>` : '') : '');
  b += `<button class="btn btn-ghost" data-ract="cancelar">${icon('ban')}<span class="lg">Cancelar remessa</span><span class="sm">Cancelar</span></button>
    <button class="btn btn-secondary" data-ract="salvar">${icon('save')}<span>Salvar</span></button>`;
  const p = RM_PROX[d.status];
  if (p) b += `<button class="btn btn-primary" data-ract="avancar">${icon('arrow')}<span class="lg">${p[1]}</span><span class="sm">${p[2]}</span></button>`;
  return b;
}
function rmSujo(on = true) { S.dirty = on; $('#rm-dirty')?.classList.toggle('on', on); }
function rmMarca(campos) {
  $$('[data-rmfld]').forEach(el => el.classList.toggle('invalid', campos.includes(el.dataset.rmfld)));
  $(`[data-rmfld="${campos[0]}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
function rmBindDrop() {
  const dz = $('#rm-drop'); if (!dz) return;
  dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('over'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('over'));
  dz.addEventListener('drop', e => { e.preventDefault(); dz.classList.remove('over'); rmAddArquivos([...e.dataTransfer.files]); });
}
async function rmLeArquivo(f) {
  if (f.type.startsWith('image/')) return { nome: f.name, tipo: 'image/jpeg', data: await compressImg(f) };
  if (f.type === 'application/pdf') {
    if (f.size > 8 * 1024 * 1024) throw new Error('PDF maior que 8 MB');
    return { nome: f.name, tipo: f.type, data: await readFile(f) };
  }
  throw new Error('use imagem ou PDF');
}
async function rmAddArquivos(files) {
  if (!rmEdita()) return;
  for (const f of files) {
    try {
      const a = await rmLeArquivo(f);
      if (!RM.d.id) { RM.pend.push(a); rmSujo(); continue; }
      toast(`Enviando ${f.name}…`, 'info');
      const r = await api('POST', `/remessas/${RM.d.id}/anexos`, a);
      RM.d.anexos = r.remessa.anexos; RM.d.historico = r.remessa.historico; RM.d.version = r.remessa.version;
      toast(`${f.name} anexado`);
    } catch (e) { toast(`${f.name}: ${e.message}`, 'err'); }
  }
  $('#rm-anexos').innerHTML = rmAnexosHTML(); rmBindDrop();
}
async function rmSalvar({ silent } = {}) {
  const d = RM.d;
  const falta = rmFalta(d, d.id ? d.status : 'aguardando');
  if (falta.length) { rmMarca(falta); toast('Preencha: ' + falta.map(rmRotulo).join(', '), 'err'); return false; }
  const body = { ...d }; delete body.anexos; delete body.historico;
  try {
    const nova = !d.id;
    const r = nova ? await api('POST', '/remessas', body) : await api('PUT', '/remessas/' + d.id, body);
    RM.d = r.remessa; RM.lista = null;
    if (nova && RM.pend.length) {
      for (const p of RM.pend) {
        try { RM.d = (await api('POST', `/remessas/${RM.d.id}/anexos`, p)).remessa; }
        catch (e) { toast(`${p.nome}: ${e.message}`, 'err'); }
      }
      RM.pend = [];
    }
    rmSujo(false);
    if (nova) { S.skip = true; location.hash = '#/remessa/' + RM.d.id; S.lastHash = location.hash; }
    if (!silent) { toast(nova ? `Remessa ${RM.d.numero} registrada` : 'Remessa salva'); drawRemessa(); }
    return true;
  } catch (e) {
    toast(e.message, 'err');
    if (e.data?.campos) rmMarca(e.data.campos);
    return false;
  }
}

/* ---------- Eventos ---------- */
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.rmf) { RM.f[t.dataset.rmf] = t.value; drawRemessasCorpo(); return; }
  if (!t.dataset.rm || !RM.d || t.type === 'radio') return;
  RM.d[t.dataset.rm] = t.value;
  t.closest('.fld')?.classList.remove('invalid');
  rmSujo();
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'rm-file') { rmAddArquivos([...t.files]); t.value = ''; return; }
  if (!t.dataset.rm || !RM.d) return;
  RM.d[t.dataset.rm] = t.value;
  t.closest('.fld')?.classList.remove('invalid');
  if (t.dataset.rm === 'ncNumero' && t.value) {   // puxa o cliente da NC, sem apagar o que já foi escrito
    const n = S.ncs.find(x => x.numero === t.value);
    if (n && !String(RM.d.cliente || '').trim() && n.cliente) { RM.d.cliente = n.cliente.toUpperCase(); const el = $('[data-rm="cliente"]'); if (el) el.value = RM.d.cliente; }
  }
  rmSujo();
});
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-ract]'); if (!t) return;
  const act = t.dataset.ract, d = RM.d;
  switch (act) {
    case 'open': location.hash = '#/remessa/' + t.dataset.id; break;
    case 'modo':
      RM.modo = t.dataset.m; try { localStorage.setItem('nc-rm-modo', RM.modo); } catch { /* ignora */ }
      drawRemessas(); break;
    case 'salvar': rmSalvar(); break;
    case 'avancar': {
      const [novo] = RM_PROX[d.status];
      const falta = rmFalta(d, novo);
      if (falta.length) { rmMarca(falta); toast(`Para “${RM_ST[novo].label}”, preencha: ${falta.map(rmRotulo).join(', ')}`, 'err'); break; }
      if (S.dirty && !(await rmSalvar({ silent: true }))) break;
      const x = await rmMover(RM.d, novo);
      if (x) { RM.d = x; RM.lista = null; drawRemessa(); }
      break;
    }
    case 'cancelar': {
      if (S.dirty && !(await rmSalvar({ silent: true }))) break;
      const x = await rmMover(RM.d, 'cancelada');
      if (x) { RM.d = x; RM.lista = null; drawRemessa(); }
      break;
    }
    case 'reativar': {
      const alvo = d.status === 'cancelada' ? 'aguardando' : 'retornada';
      if (!(await confirmBox(d.status === 'cancelada' ? 'Reativar remessa' : 'Reabrir remessa', `A remessa <b>${esc(d.numero)}</b> volta para <b>${RM_ST[alvo].label}</b>.`, 'Confirmar'))) break;
      try { RM.d = (await api('POST', `/remessas/${d.id}/status`, { status: alvo })).remessa; RM.lista = null; drawRemessa(); toast(`${RM.d.numero}: ${RM_ST[alvo].label}`); }
      catch (err) { toast(err.message, 'err'); }
      break;
    }
    case 'ver-anexo': window.open(apiURL('/remessa-anexos/' + encodeURIComponent(t.dataset.id)), '_blank'); break;
    case 'del-anexo': {
      e.preventDefault(); e.stopPropagation();
      if (!(await confirmBox('Remover anexo', 'Remover este arquivo da remessa?', 'Remover', true))) break;
      try { const r = (await api('DELETE', '/remessa-anexos/' + t.dataset.id)).remessa; RM.d.anexos = r.anexos; RM.d.historico = r.historico; RM.d.version = r.version; $('#rm-anexos').innerHTML = rmAnexosHTML(); rmBindDrop(); toast('Anexo removido'); }
      catch (err) { toast(err.message, 'err'); }
      break;
    }
    case 'del-pend': e.preventDefault(); RM.pend.splice(+t.dataset.i, 1); $('#rm-anexos').innerHTML = rmAnexosHTML(); rmBindDrop(); break;
    case 'del':
      if (!(await confirmBox('Excluir remessa', `Excluir a remessa <b>${esc(d.numero)}</b> e os anexos?<br><br><b style="color:var(--err)">Esta ação não pode ser desfeita.</b> Para desistir de uma remessa, prefira <b>Cancelar remessa</b>.`, 'Excluir', true))) break;
      try { await api('DELETE', '/remessas/' + d.id); S.dirty = false; RM.lista = null; toast(`Remessa ${d.numero} excluída`); location.hash = '#/remessas'; }
      catch (err) { toast(err.message, 'err'); }
      break;
  }
});

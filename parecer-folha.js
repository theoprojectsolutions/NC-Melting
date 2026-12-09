/* Folha do Parecer de Qualidade: monta o documento a partir de /api/pareceres/:id/folha.
   ?id=…            parecer a mostrar (sessão do usuário)
   ?t=…             token curto usado pelo servidor ao gerar o PDF
   ?print=1         abre a janela de impressão quando terminar de carregar
   ?pdf=1           modo do gerador de PDF (sem barra) */
'use strict';
(() => {
  const q = new URLSearchParams(location.search);
  // Versão online (config.js define window.NC_API): a API fica no Supabase e a sessão vai em ?t= (mesmo token do sistema)
  const REMOTE = !!window.NC_API, API = REMOTE ? window.NC_API : '/api';
  let salvo = ''; try { salvo = REMOTE ? localStorage.getItem('nc-token') || '' : ''; } catch (e) {}
  const id = q.get('id') || '', tok = q.get('t') || salvo;
  const qs = tok ? `?t=${encodeURIComponent(tok)}` : '';
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtD = iso => { if (!iso) return '__/__/____'; const [y, m, d] = String(iso).slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
  const TIPOS = [['reclamacao', 'Reclamação'], ['nao_conformidade', 'Não conformidade'], ['divergencia', 'Divergência'], ['anormalidade', 'Anormalidade']];
  const PROC = [['procedente', 'Procedente'], ['parcial', 'Parcialmente'], ['improcedente', 'Improcedente']];
  const DISP = [['reparo', 'Reparo'], ['substituicao', 'Substituição'], ['devolucao', 'Devolução'], ['credito', 'Crédito / Bonif.']];

  if (q.get('pdf')) $('#barra').remove();
  else {
    $('#b-imprimir').onclick = () => window.print();
    $('#b-fechar').onclick = () => { window.close(); setTimeout(() => history.back(), 150); };
    if (REMOTE) { $('#b-pdf').textContent = 'Salvar em PDF'; $('#b-pdf').title = 'Na janela de impressão, escolha “Salvar como PDF”'; $('#b-pdf').onclick = e => { e.preventDefault(); window.print(); }; }
    else $('#b-pdf').href = `/api/pareceres/${encodeURIComponent(id)}/pdf`;
  }

  const opcoes = (rotulo, lista, valor) => `<div class="opcoes" style="grid-template-columns:34mm repeat(${lista.length},1fr)">
    <div class="r">${rotulo}</div>${lista.map(([k, l]) => `<div class="o${k === valor ? ' sel' : ''}"><span class="caixa-ck"></span>${esc(l)}</div>`).join('')}</div>`;
  const secao = (n, t) => `<div class="sec"><div class="n">${n}</div><h2>${t}</h2></div>`;
  const texto = (v, dica) => v ? `<div class="texto">${esc(v)}</div>` : `<div class="texto vazio">${esc(dica)}</div>`;

  function monta(p) {
    const ano = (p.dataEmissao || p.criadoEm || '').slice(0, 4) || new Date().getFullYear();
    const fotos = p.fotos || [];
    document.title = `Parecer ${p.numero}${p.cliente ? ' - ' + p.cliente : ''}`;
    $('#barra-num') && ($('#barra-num').textContent = `Parecer de Qualidade ${p.numero}${p.status === 'rascunho' ? ' (rascunho)' : ''}`);
    $('#folha').innerHTML = `
      <div class="fx-topo"><img class="logo" src="assets/parecer/logo-cor.png" alt="Melting"><img class="padrao" src="assets/parecer/padrao.png" alt=""></div>
      <img class="fx-rodape" src="assets/parecer/fundo-rodape.png" alt="Melting · +55 11 3385.2144 · contato@melting.com.br · Av. do Estado, 8475, Mooca, São Paulo">
      <div class="fx-ref"><b>PARECER DE QUALIDADE</b> &nbsp;|&nbsp; ${esc(p.numero)}</div>
      ${p.status === 'rascunho' ? '<div class="fx-marca">RASCUNHO</div>' : ''}
      <header class="capa">
        <div class="marca"><img class="logo" src="assets/parecer/logo-branco.png" alt="Melting"><span class="setor">Setor da Qualidade</span></div>
        <h1>PARECER DE QUALIDADE</h1>
        <p class="sub">Relatório técnico de reclamação, não conformidade e divergência</p>
        <dl class="dados">
          <div><dt>Relatório nº</dt><dd>${esc(p.numero)}</dd></div>
          <div><dt>Emissão</dt><dd>${fmtD(p.dataEmissao)}</dd></div>
          <div><dt>NF / Pedido</dt><dd>${esc(p.nfPedido) || '—'}</dd></div>
        </dl>
        <div class="faixa"><i></i><i></i><i></i></div>
      </header>
      <table class="paginas"><thead><tr><td></td></tr></thead><tfoot><tr><td></td></tr></tfoot><tbody><tr><td>
        <div class="inicio"></div>
        <table class="tab-id">
          <tr><th colspan="4">IDENTIFICAÇÃO</th></tr>
          <tr><td class="r">CLIENTE</td><td class="v" colspan="3">${esc(p.cliente)}</td></tr>
          <tr><td class="r">CÓD. CLIENTE</td><td class="v">${esc(p.codCliente)}</td><td class="r">CONTATO</td><td class="v">${esc(p.contato)}</td></tr>
          <tr><td class="r">PRODUTO</td><td class="v" colspan="3">${esc(p.produto)}</td></tr>
          <tr><td class="r">QUANTIDADE</td><td class="v">${esc(p.quantidade)}</td><td class="r">LOTE / SÉRIE</td><td class="v">${esc(p.lote)}</td></tr>
          <tr><td class="r">EMITENTE</td><td class="v">${esc(p.emitente)}</td><td class="r">RECEBIDO EM</td><td class="v">${fmtD(p.recebidoEm)}</td></tr>
        </table>
        ${opcoes('TIPO DE OCORRÊNCIA', TIPOS, p.tipo)}
        ${secao('01', 'DESCRIÇÃO DA RECLAMAÇÃO')}
        ${texto(p.descricao, 'Descreva o que o cliente relatou: o problema, o item afetado, quando ocorreu e a referência (NF/Pedido).')}
        ${secao('02', 'ANÁLISE TÉCNICA')}
        ${texto(p.analise, 'Descreva a análise realizada, as evidências encontradas e as possíveis causas.')}
        ${fotos.length ? `<div class="figuras${fotos.length > 1 ? ' duas' : ''}">${fotos.map((f, i) => `<figure>
            <div class="img"><img src="${API}/parecer-fotos/${encodeURIComponent(f.id)}${qs}" alt="Figura ${i + 1}"></div>
            <figcaption><b>Figura ${i + 1} –</b> ${esc(f.legenda || 'Evidência')}<small>Fonte: Setor da Qualidade – Melting (${ano}).</small></figcaption></figure>`).join('')}</div>` : ''}
        ${secao('03', 'CONCLUSÃO')}
        ${opcoes('PROCEDÊNCIA', PROC, p.procedencia)}
        ${texto(p.conclusao, 'Informe a causa provável da falha e a justificativa da procedência.')}
        ${secao('04', 'DISPOSIÇÃO E RECOMENDAÇÕES')}
        ${opcoes('DISPOSIÇÃO', DISP, p.disposicao)}
        ${texto(p.recomendacoes, 'Descreva a ação definida e as recomendações ao cliente para evitar reincidência.')}
        ${p.ncNumero ? `<p class="vinculo">Não conformidade relacionada: ${esc(p.ncNumero)}</p>` : ''}
        <div class="assin">
          <div><b>${esc(p.responsavel) || 'Nome'}</b><small>RESPONSÁVEL PELA ANÁLISE</small><span>Setor da Qualidade – Melting</span></div>
          <div><b>${esc(p.aprovacao) || 'Nome'}</b><small>APROVAÇÃO</small><span>Gestão da Qualidade – Melting</span></div>
        </div>
      </td></tr></tbody></table>`;
    $('#estado').remove();
    $('#folha').hidden = false;
    const imgs = [...document.images].map(i => i.complete ? Promise.resolve() : new Promise(r => { i.onload = i.onerror = r; }));
    Promise.all(imgs).then(() => {
      document.body.dataset.pronto = '1';
      if (q.get('print')) setTimeout(() => window.print(), 250);
    });
  }

  fetch(`${API}/pareceres/${encodeURIComponent(id)}/folha${qs}`, { credentials: REMOTE ? 'omit' : 'same-origin' })
    .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.erro || `Erro ${r.status}`); return j.parecer; })
    .then(monta)
    .catch(e => { $('#estado').textContent = `Não foi possível abrir o parecer: ${e.message}`; });
})();

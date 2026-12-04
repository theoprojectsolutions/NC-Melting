# Gestão de Estoque de Bobinas · Melting — pacote para o programador

Sistema web de página única (HTML + CSS + JavaScript puro, sem framework e sem etapa de build obrigatória) para controle do estoque de bobinas de correias do setor Nitta, com mapa de fracionamento das bobinas, pedidos de compra, retalhos com lote sequencial e etiquetas.

## Estrutura do pacote

```
gestao-bobinas-sistema/
├── LEIA-ME-PROGRAMADOR.md      ← este arquivo
├── site/                       ← O QUE VAI PARA O SERVIDOR
│   ├── index.html              ← sistema completo (interface + login + banco Firebase)
│   ├── firestore.rules         ← regras de segurança do Cloud Firestore
│   └── LEIA-ME-INSTALACAO.txt  ← passo a passo de configuração do Firebase (para quem publica)
├── fonte/                      ← CÓDIGO-FONTE PARA MANUTENÇÃO
│   ├── pagina.html             ← a interface inteira (CSS + HTML + JS). É aqui que se mexe.
│   ├── shim-firebase.js        ← camada de login e banco (Firebase) + modo demonstração
│   ├── build_site.py           ← junta pagina.html + shim-firebase.js e gera site/index.html
│   ├── logo_b.b64 / logo_w.b64 / bg.b64 ← imagens em base64 usadas pelo build
│   └── assets/                 ← as mesmas imagens em PNG/JPG (logo azul, logo branco, fundo)
└── dados/
    └── backup-dados-atuais.json ← todos os dados cadastrados até a data do pacote
```

## Como funciona (arquitetura)

A interface (`fonte/pagina.html`) foi escrita para rodar em cima de uma pequena API `window.claude.use(nome)`, que devolve:

| `claude.use("db")`   | banco de documentos no estilo Firestore: `doc(path)`, `collection(path)`, `get`, `set`, `update`, `delete`, `onSnapshot` |
| `claude.use("user")` | usuário logado: `me()`, `id()`, `isOwner()`, `can()`, `profiles(ids)`, `search(q)` |
| `claude.use("downloads")` | só existe dentro do Claude; no site devolve `null` |

O arquivo `fonte/shim-firebase.js` implementa essa API sobre o **Firebase** (Authentication por e-mail/senha + Cloud Firestore). Se `window.FIREBASE_CONFIG` estiver vazio, ele entra em **modo demonstração** e guarda tudo no `localStorage` do navegador, sem login.

Isso significa que **trocar o backend é trocar só o shim**: qualquer API REST, Supabase, SQL etc. pode ser plugada reimplementando as funções acima, sem mexer na interface.

### Gerar o site depois de alterar o código

```bash
cd fonte
OUT=../site python3 build_site.py
```

Depois, cole a configuração do Firebase no topo do `site/index.html` (bloco `window.FIREBASE_CONFIG`) e publique o arquivo em qualquer hospedagem estática (Firebase Hosting, Netlify, GitHub Pages, servidor próprio).

Só precisa de Python 3 para o build. Não há dependências npm.

### Bibliotecas externas (CDN)

- Firebase 10.12.2 (compat): `firebase-app`, `firebase-auth`, `firebase-firestore`
- qrcodejs 1.0.0 (cdnjs) — QR code da etiqueta de retalho. Se não carregar, a etiqueta sai sem QR.
- Google Fonts: Inter (opcional). A tipografia padrão do sistema é Arial/Helvetica, presente em qualquer computador; a Inter só entra se a Arial não existir.

## Modelo de dados (Firestore)

Todas as coleções são lidas/escritas por qualquer usuário logado; `config/acessos` só é alterado pela Gerência (ver `firestore.rules`).

### `bobinas/{codigo}` e `sincro/{codigo}`
Correias Transportadoras e Correias Sincronizadoras PU LL. Mesma estrutura; o id do documento é o ID da bobina.

```jsonc
{
  "codigo": "222242", "page": "02", "supplierCode": "2/13 M/P W U KE AS",
  "descricao": "M2PUF92PSF AE 1.3MM", "detalhe": "...", "dimensao": "3.300 x 150.000", "cor": "Branca",
  "estoqueMin": 75,                 // % de bobina
  "curva": "A",                     // A | B | C
  "nivelManual": "",                // "" (automático) | crit | warn | ok  — sobrepõe o nível calculado
  "sitManual": "",                  // "" (automática) | revisado | analise — sobrepõe a situação calculada
  "revisaoData": "",                // data da revisão (quando sitManual = revisado)
  "bobinas":  [100, 50, 0, 0],      // Estoque Melting: % restante das bobinas 1..4 (0/25/50/75/100)
  "multilog": [0, 0, 0, 0],         // Entreposto Multilog, mesma regra
  "supply":   [0, 0, 0, 0],         // Compras no exterior ("Compras" na tela)
  "pedidos": [ { "id": "p65432", "dataPC": "2025-08-21", "nPC": "65432", "etd": "", "eta": "2025-11-11",
                 "status": "aberto|recebido|cancelado", "obs": "..." } ],
  "mapas": [                         // mapa de fracionamento, um por bobina (4 posições)
    { "largura": 3300, "comprimento": 150000,
      "dentes": [ { "larg": 50, "comp": 20000, "qtd": 1, "pv": "212121", "pvId": "...",
                    "emp": false,   // remontar sobre o corte anterior
                    "fim": false,   // corte a partir do final da bobina
                    "lado": "esq|centro|dir",
                    "px": null, "py": null } ] }  // posição livre (arrastado no mapa), em mm
  ],
  "historico": "texto livre",
  "log": [ { "ts": "ISO", "uid": "id do usuário", "msg": "..." } ],   // registro de alterações (últimas 60)
  "atualizadoEm": "ISO", "atualizadoPor": "uid"
}
```

Regras de negócio calculadas na tela (função `calc` em `pagina.html`):
- saldo = soma de `bobinas`; **OK** se saldo ≥ `estoqueMin`; **Atenção** se abaixo do mínimo; **Crítico** se 50 pontos (meia bobina) ou mais abaixo do mínimo. `nivelManual` preenchido substitui esse cálculo.
- situação: *Aguardando análise de compras* (crítico/atenção sem pedido aberto), *Pedido em andamento*, *ETA vencida*, *Estoque OK*; `sitManual` = `revisado` mostra *Item revisado · data* (sai da fila de Suprimentos), `analise` força *Aguardando análise de compras*.
- Multilog e Compras **não** entram no cálculo do nível.
- `qtd` de um corte multiplica o **comprimento** (peças uma atrás da outra).

### `retalhos/{lote}`
Sobras cortadas. O id do documento é o lote (`L0001`, `L0002`…), gerado como `max(seq)+1`.

```jsonc
{ "lote": "L0005", "seq": 5, "item": "222238", "descricao": "CC 16DK",
  "largura": 90, "comprimento": 7200, "qtd": 1, "qtdOrig": 2, "area": 1296000,
  "loc": "NITTA", "motivo": "Retalho de Bobina|Devolução|Outros", "obs": "",
  "usado": false, "usadoEm": null, "usadoPor": null, "ultimaBaixa": "ISO",
  "data": "2026-10-30", "criadoEm": "ISO", "uid": "uid" }
```
A baixa diminui `qtd`; quando chega a 0, `usado = true` (Esgotado). Estorno soma 1 e volta `usado = false`.

Consulta "retalho mais próximo": entre os disponíveis que cabem (largura ≥ L e comprimento ≥ C), o de **menor sobra** (`(larg−L)·C + (comp−C)·L`). Se nenhum cabe, lista os mais próximos informando o que falta.

### `retalhos_log/{id}`
Um documento por evento: `{ "ts": "ISO", "uid": "uid", "msg": "cadastrou o lote L0005 (...)" }`.
(Existe um documento antigo `geral` com `itens:[...]`; a tela aceita os dois formatos.)

### `config/acessos`
`{ "papeis": { "<uid>": "gerencia|suprimentos|pcp|observador" }, "dono": "<uid>" }` — o primeiro usuário a entrar vira Gerência. Gerência, Suprimentos e PCP editam tudo; só a Gerência vê a aba Acessos. **Observador** só visualiza: a interface esconde os botões de gravação e o objeto `db` é embrulhado para recusar `set/update/delete` (erro `readonly`). Para bloquear também no servidor, ajuste `firestore.rules` (ver comentário no arquivo).

### `usuarios/{uid}`
`{ "nome": "...", "email": "...", "ultimoAcesso": "ISO" }` — perfil público para a busca de pessoas na aba Acessos (gravado pelo shim no login).

## Telas (abas)

1. **Dashboards** — KPIs, rosca por nível, barras saldo × mínimo, matriz Curva ABC × nível, chegadas previstas (ETA), termômetro das bobinas críticas, linha do tempo mensal dos pedidos de compra. Só Correias Transportadoras.
2. **Correias Transportadoras / Correias Sincronizadoras PU LL** — cadastro (tabela ordenável, busca, filtros, importação do Excel por colar) e **ficha da bobina**: campos, termômetros (Estoque Melting / Multilog / Compras), pedidos de compra (Data PC, nº PC, ETD, ETA, status, obs), histórico, **mapa da bobina** (fracionamentos com posição/lado, arraste com o mouse, baixa de pedido de venda, áreas "disponível para corte", área em mm²), registro de alterações. A ficha avisa ao fechar com alterações não salvas.
3. **Correias Transmissão** — reservada (em construção).
4. **Retalhos** — consulta do retalho mais próximo (com baixa direta e seleção manual), cadastro com lote sequencial (motivo obrigatório), lista com rolagem (5 linhas), baixa por quantidade, estorno, exclusão, etiqueta (PNG/impressão) e registro de alterações.
5. **Suprimentos** — fila "aguardando análise de compras" e pedidos em aberto.
6. **Acessos** (só Gerência) — perfis dos usuários, backup/restauração em JSON.

## Pontos de atenção

- Números de medida aceitam o padrão brasileiro ("100.000" = cem mil) — função `pnum`.
- O lote do retalho é calculado no cliente (`max(seq)+1`); com muitos usuários simultâneos pode colidir. Se isso virar problema, gerar o número no servidor (Cloud Function ou transação).
- A impressão direta (`window.print`) funciona no site, não dentro do Claude; por isso o botão principal da etiqueta é "Baixar PNG".
- **Impressão da ficha (A4 retrato)**: botão "Imprimir ficha" na ficha da bobina. A função `printDoc()` monta o documento (`#printDoc`): página 1 com todos os dados, estoque, pedidos e resumo dos mapas; depois **uma página por bobina** que tenha material ou cortes, com características, tabela de fracionamentos e o mapa (mesmo SVG da tela, via `mapSvg()` com cores resolvidas por `printColors()`). No site usa `window.print()` com `@page A4`; dentro do Claude gera PDF com html2canvas + jsPDF (cdnjs) e baixa.
- Tema claro/escuro por `data-theme` no `<html>`, salvo no `localStorage` (`nitta-tema`).
- `fonte/pagina.html` carrega sozinho dentro do Claude (artefato) usando o banco do próprio Claude; no site, o mesmo arquivo roda sobre o shim. Mantenha as duas coisas compatíveis: não chame nada que não exista na API `claude.use` descrita acima.

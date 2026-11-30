# Gestão de Estoque de Bobinas · Melting

Publicado em **https://bobinas.nc-melting.com.br** (subdomínio na mesma hospedagem do NC).

- `site/` — o que vai para o ar (`index.html` + `.htaccess`). Publicado sozinho: todo push na `main` que mexa em
  `bobinas/site/` atualiza o ramo `site` (pasta `bobinas/` dele), que a Hostinger implanta em `public_html/bobinas` —
  a pasta do subdomínio. É a mesma ligação GitHub → Hostinger do NC (a Hostinger só permite uma por site).
- `fonte/` — código-fonte. Mexa em `fonte/pagina.html` (interface) e gere o site com:
  `cd bobinas/fonte && OUT=../site python3 build_site.py`
- `fonte/shim-supabase.js` — login e banco (Supabase). O `shim-firebase.js` original continua disponível
  (`BACKEND=firebase python3 build_site.py`).
- `supabase/` — servidor (Edge Function `bobinas`) e tabelas (schema `bob`), no mesmo projeto Supabase do NC,
  sem misturar com as tabelas do NC.

## Acesso
- Cada pessoa clica em **Criar acesso**. O **primeiro** usuário vira Gerência.
- Quem ainda não tem perfil fica na tela "aguardando liberação" e **não vê os dados** até a Gerência definir o perfil
  (Gerência, Suprimentos ou PCP) na aba **Acessos**.
- "Esqueci a senha" envia o link por e-mail (Resend, remetente nao-responda@nc-melting.com.br).

## Dados
O backup dos dados antigos não fica no repositório (é público). Importe pela aba **Acessos → Backup dos dados**.

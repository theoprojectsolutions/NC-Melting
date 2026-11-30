-- Gestão de Estoque de Bobinas · Melting — banco no Supabase (mesmo projeto do NC, schema próprio "bob")
-- Acesso somente pela Edge Function "bobinas" (conexão direta). Nada exposto na API pública.
create schema if not exists bob;

create sequence if not exists bob.rev_seq;

-- usuários do sistema de bobinas (independentes dos usuários do NC)
create table if not exists bob.users (
  id            text primary key,
  nome          text not null,
  email         text not null,
  senha         text not null,
  criado_em     text not null,
  ultimo_acesso text
);
create unique index if not exists ux_bob_users_email on bob.users (lower(email));

create table if not exists bob.sessions (
  token   text primary key,
  user_id text not null references bob.users(id) on delete cascade,
  expira  double precision not null
);

-- links de "esqueci a senha" (uso único, validade 1 h)
create table if not exists bob.resets (
  token   text primary key,
  user_id text not null references bob.users(id) on delete cascade,
  expira  double precision not null
);

create table if not exists bob.login_fails (
  ip    text primary key,
  fails integer not null default 0,
  ate   double precision not null default 0
);

-- documentos no estilo Firestore: coleção + id + JSON. data = null marca exclusão (para a sincronização).
create table if not exists bob.docs (
  col  text not null,
  id   text not null,
  data jsonb,
  rev  bigint not null default nextval('bob.rev_seq'),
  primary key (col, id)
);
create index if not exists ix_bob_docs_rev on bob.docs (rev);

alter table bob.users       enable row level security;
alter table bob.sessions    enable row level security;
alter table bob.resets      enable row level security;
alter table bob.login_fails enable row level security;
alter table bob.docs        enable row level security;
revoke all on all tables in schema bob from anon, authenticated;
revoke all on all sequences in schema bob from anon, authenticated;
revoke usage on schema bob from anon, authenticated;

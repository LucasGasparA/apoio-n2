-- Quem pode entrar no painel e com qual nível.
-- 'admin' vê e altera a seção Acessos; 'usuario' usa o resto do painel.
CREATE TABLE acessos (
  email          TEXT PRIMARY KEY,               -- minúsculo
  papel          TEXT NOT NULL CHECK (papel IN ('admin', 'usuario')),
  adicionado_por TEXT NOT NULL DEFAULT '',
  adicionado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);

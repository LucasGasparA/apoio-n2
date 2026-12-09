-- Estrutura equivalente às abas da planilha do Apps Script.

-- Cadastros_N2
CREATE TABLE n2 (
  id            SERIAL PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,          -- chave de cada pessoa (minúsculo)
  nome          TEXT NOT NULL,
  time          TEXT NOT NULL DEFAULT '',
  data_cadastro TIMESTAMPTZ,
  ativo         BOOLEAN NOT NULL DEFAULT TRUE,
  capacidade    INTEGER,                       -- min/dia; NULL = capacidade padrão dos parâmetros
  apelido       TEXT NOT NULL DEFAULT ''       -- usado em "@APOIO APELIDO"; vazio = primeiro nome
);

-- Apoios_Freshchat
CREATE TABLE apoios (
  id                  BIGSERIAL PRIMARY KEY,
  url_conversa        TEXT NOT NULL DEFAULT '',
  conversation_id     TEXT NOT NULL DEFAULT '',
  id_interacao        TEXT NOT NULL DEFAULT '',
  mensagem            TEXT NOT NULL DEFAULT '',
  email_agente        TEXT NOT NULL DEFAULT '',
  nome_cliente        TEXT NOT NULL DEFAULT '',
  grupo               TEXT NOT NULL DEFAULT '',
  nome_agente         TEXT NOT NULL DEFAULT '',
  criado_em           TIMESTAMPTZ NOT NULL,
  n2_email            TEXT NOT NULL DEFAULT '',
  n2_nome             TEXT NOT NULL DEFAULT '',
  insatisfeito        TEXT NOT NULL DEFAULT '',   -- 'Sim' | 'Não' | ''
  status              TEXT NOT NULL,              -- 'Aguardando' | 'Respondido' | 'Sem registro'
  respondido_em       TIMESTAMPTZ,
  respondido_por      TEXT NOT NULL DEFAULT '',
  tempo_resposta_min  INTEGER,                    -- minutos corridos
  tempo_util_min      INTEGER,                    -- minutos dentro do expediente
  dentro_meta         TEXT NOT NULL DEFAULT ''    -- 'Sim' | 'Não' | ''
);
CREATE INDEX apoios_criado_em_idx ON apoios (criado_em);
CREATE INDEX apoios_id_interacao_idx ON apoios (id_interacao) WHERE id_interacao <> '';
CREATE INDEX apoios_conversa_aguardando_idx ON apoios (conversation_id) WHERE status = 'Aguardando';

-- Respostas_Freshchat
CREATE TABLE respostas (
  id                  BIGSERIAL PRIMARY KEY,
  url_conversa        TEXT NOT NULL DEFAULT '',
  conversation_id     TEXT NOT NULL DEFAULT '',
  id_interacao        TEXT NOT NULL DEFAULT '',
  mensagem            TEXT NOT NULL DEFAULT '',
  email_agente        TEXT NOT NULL DEFAULT '',
  nome_cliente        TEXT NOT NULL DEFAULT '',
  grupo               TEXT NOT NULL DEFAULT '',
  nome_agente         TEXT NOT NULL DEFAULT '',
  criado_em           TIMESTAMPTZ NOT NULL,
  apoio_criado_em     TIMESTAMPTZ,
  tempo_resposta_min  INTEGER,
  apoio_id            BIGINT REFERENCES apoios (id) ON DELETE SET NULL
);
CREATE INDEX respostas_id_interacao_idx ON respostas (id_interacao) WHERE id_interacao <> '';

-- Agenda_Automatica (blocos ocupados, já mesclados)
CREATE TABLE agenda_blocos (
  id            BIGSERIAL PRIMARY KEY,
  dia           DATE NOT NULL,
  n2_email      TEXT NOT NULL,
  n2_nome       TEXT NOT NULL DEFAULT '',
  inicio        TIMESTAMPTZ NOT NULL,
  fim           TIMESTAMPTZ NOT NULL,
  duracao_min   INTEGER NOT NULL,
  atualizado_em TIMESTAMPTZ
);
CREATE INDEX agenda_blocos_dia_idx ON agenda_blocos (dia);
CREATE INDEX agenda_blocos_inicio_idx ON agenda_blocos (inicio);

-- Lancamentos_Manuais
CREATE TABLE tarefas (
  id             TEXT PRIMARY KEY,
  data           DATE NOT NULL,
  inicio         TIMESTAMPTZ,
  n2_nome        TEXT NOT NULL DEFAULT '',
  n2_email       TEXT NOT NULL DEFAULT '',
  time           TEXT NOT NULL DEFAULT '',
  categoria      TEXT NOT NULL DEFAULT 'Outro',
  descricao      TEXT NOT NULL DEFAULT '',
  duracao_min    INTEGER NOT NULL,
  registrado_em  TIMESTAMPTZ,
  registrado_por TEXT NOT NULL DEFAULT ''
);
CREATE INDEX tarefas_data_idx ON tarefas (data);

-- Parametros
CREATE TABLE parametros (
  chave     TEXT PRIMARY KEY,
  valor     TEXT NOT NULL DEFAULT '',
  descricao TEXT NOT NULL DEFAULT ''
);

-- Equivalente às Script Properties (ex.: ULTIMA_SINC_AGENDA)
CREATE TABLE estado (
  chave TEXT PRIMARY KEY,
  valor JSONB NOT NULL
);

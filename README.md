# Carga N2

Painel de carga dos N2, migrado do Apps Script (projeto "N2") para código:
React + TypeScript no front, Express + TypeScript no back, Postgres, deploy no Railway.

Mesmo funcionamento da versão anterior:

| Apps Script | Aqui |
|---|---|
| Abas `Cadastros_N2`, `Apoios_Freshchat`, `Respostas_Freshchat`, `Agenda_Automatica`, `Lancamentos_Manuais`, `Parametros` | Tabelas `n2`, `apoios`, `respostas`, `agenda_blocos`, `tarefas`, `parametros` (`migrations/`) |
| `doPost` (webhook do Freshchat via Cloudflare Worker) | `POST /api/webhook/freshchat?tipo=apoio\|resposta` |
| Acionador `sincronizarAgendaHoje` de hora em hora | cron interno (`node-cron`), de hora em hora |
| `sincronizarUltimos30Dias` (rodado pelo editor) | botão em **Parâmetros** |
| `Index.html` (Dia / Período / Equipe) | `web/src` (mesmas telas, mesmo CSS) |
| Editar a aba Parametros | tela **Parâmetros** |
| `Session.getActiveUser()` | login com Google, restrito ao domínio |
| `LockService` | transações + `pg_advisory_xact_lock` |

A tela "Solicitar apoio" (apoio interno) ficou de fora por enquanto. O código antigo está em `legacy-appscript/` como referência.

## Rodar localmente

```bash
npm install
cp .env.example .env          # ajuste DATABASE_URL
docker compose up -d          # Postgres local na porta 5433 (ou use outro Postgres)
npm run dev                   # API em :3000 e painel em http://localhost:5173
```

Com `AUTH_DISABLED=true` o login é pulado (só funciona fora de produção).
As migrações rodam sozinhas quando o servidor sobe.

## Migrar os dados da planilha

1. Na planilha, em cada aba: **Arquivo > Fazer download > Valores separados por vírgula (.csv)**.
2. Salve numa pasta com o nome da aba: `Cadastros_N2.csv`, `Apoios_Freshchat.csv`, `Respostas_Freshchat.csv`,
   `Agenda_Automatica.csv`, `Lancamentos_Manuais.csv`, `Parametros.csv`.
3. Rode apontando para o banco de destino:

```bash
npm run importar -- ./planilha            # acrescenta
npm run importar -- ./planilha --limpar   # apaga os dados atuais antes
```

Para importar direto no banco do Railway, use a `DATABASE_URL` **pública** do Postgres (aba *Connect*) no `.env`.

## Deploy no Railway

1. Suba este repositório para o GitHub e crie um projeto no Railway a partir dele.
2. Adicione um banco **PostgreSQL** ao projeto.
3. No serviço da aplicação, defina as variáveis:

| Variável | Valor |
|---|---|
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| `NODE_ENV` | `production` |
| `TZ` | `America/Sao_Paulo` |
| `SESSION_SECRET` | string longa aleatória |
| `GOOGLE_CLIENT_ID` | ver "Login" abaixo |
| `AUTH_ALLOWED_DOMAINS` | `nextfit.com.br` |
| `AUTH_ADMINS` | administradores fixos, separados por vírgula |
| `WEBHOOK_TOKEN` | string aleatória (vai no Worker) |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | ver "Agenda" abaixo |
| `GOOGLE_CALENDAR_IMPERSONATE` | opcional, ver "Agenda" |

Build e start já estão em `railway.json` (`npm run build` / `npm start`, healthcheck em `/api/saude`).
Rode **uma única réplica** (o acionador da agenda roda dentro do processo).

### Login (Google)

No Google Cloud Console > APIs e serviços > Credenciais, crie um **ID do cliente OAuth** do tipo
*Aplicativo da Web* e adicione em *Origens JavaScript autorizadas* a URL do Railway
(ex.: `https://carga-n2.up.railway.app`) e `http://localhost:5173` para desenvolvimento.
Use o ID gerado em `GOOGLE_CLIENT_ID`. Só entram contas dos domínios de `AUTH_ALLOWED_DOMAINS` que estejam liberadas: os administradores de `AUTH_ADMINS` e quem um administrador incluir na seção **Acessos** (nível Administrador ou Usuário). Só administradores veem essa seção. Remover alguém corta o acesso na hora, mesmo com sessão aberta.

### Webhook do Freshchat

No Cloudflare Worker, troque a URL do Apps Script por:

```
https://<seu-app>.up.railway.app/api/webhook/freshchat?tipo=apoio&token=<WEBHOOK_TOKEN>
https://<seu-app>.up.railway.app/api/webhook/freshchat?tipo=resposta&token=<WEBHOOK_TOKEN>
```

O corpo continua o mesmo (`{ "dados": { url_conversa, id_conversa, id_interacao, mensagem, ... } }`)
e a resposta continua em texto (`Ok: ...` / `Erro: ...`). O token também pode ir no header `x-webhook-token`.

### Agenda (livre/ocupado)

O Apps Script lia a agenda como o dono do script. Aqui é usada uma **conta de serviço**:

1. Google Cloud Console: ative a **Google Calendar API**, crie uma conta de serviço e gere uma chave JSON.
2. Cole o JSON inteiro em `GOOGLE_SERVICE_ACCOUNT_JSON`.
3. Dê acesso às agendas de um destes jeitos:
   - **cada N2 compartilha** a agenda com o e-mail da conta de serviço ("Ver apenas livre/ocupado"); ou
   - **delegação em todo o domínio** (admin do Workspace autoriza o client ID da conta de serviço com o escopo
     `https://www.googleapis.com/auth/calendar.freebusy`) e `GOOGLE_CALENDAR_IMPERSONATE` com o e-mail de um
     usuário do domínio (ex.: o mesmo que era dono do Apps Script).

Agendas que falharem aparecem no card "Agenda" do menu lateral e na tela Equipe, como antes.

## Estrutura

```
server/            API (Express)
  servicos/        regras: apoios (webhook), agenda, equipe, tarefas, painel, parâmetros
  auth.ts          login Google + sessão
web/src/           painel (React)
  vistas/          Dia, Período, Equipe, Parâmetros
  componentes/     gavetas, modal, seleção, calendário…
shared/tipos.ts    contrato entre API e painel
migrations/        SQL aplicado no start
scripts/           importação da planilha
legacy-appscript/  código original, só para referência
```

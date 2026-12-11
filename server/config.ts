/**
 * Configuração vinda das variáveis de ambiente.
 * O fuso é definido aqui (primeiro import do servidor) para que todos os cálculos de
 * dia e expediente sigam o horário de Brasília, como o Apps Script fazia.
 */
process.env.TZ = process.env.TZ || 'America/Sao_Paulo';

function lista(v: string | undefined, padrao: string[]): string[] {
  if (!v) return padrao;
  return v.split(',').map(s => s.trim().toLowerCase().replace(/^@/, '')).filter(Boolean);
}

const producao = process.env.NODE_ENV === 'production';

export const config = {
  producao,
  porta: Number(process.env.PORT) || 3000,
  databaseUrl: process.env.DATABASE_URL || '',
  /** Segredo para assinar o cookie de sessão. */
  sessaoSegredo: process.env.SESSION_SECRET || (producao ? '' : 'dev-inseguro'),
  /** OAuth Client ID (tipo "Aplicativo da Web") usado no botão "Entrar com o Google". */
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  /** Segredo do mesmo OAuth Client: usado para conectar a agenda de um usuário (Acessos e permissões). */
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  /** Domínios de e-mail que podem entrar no painel. */
  dominiosPermitidos: lista(process.env.AUTH_ALLOWED_DOMAINS, ['nextfit.com.br']),
  /** Administradores fixos (e-mails separados por vírgula): entram sempre e liberam o acesso dos outros. */
  adminsFixos: lista(process.env.AUTH_ADMINS, []),
  /** Só para desenvolvimento local: pula o login e usa este e-mail. */
  authDesativada: process.env.AUTH_DISABLED === 'true',
  usuarioDev: process.env.DEV_USER_EMAIL || 'dev@nextfit.com.br',
  /** Token exigido no webhook do Freshchat (?token=... ou header x-webhook-token). */
  webhookToken: process.env.WEBHOOK_TOKEN || '',
  /** Conta de serviço do Google (JSON inteiro) para ler o livre/ocupado das agendas. */
  googleServiceAccount: process.env.GOOGLE_SERVICE_ACCOUNT_JSON || '',
  /** Com delegação em todo o domínio: e-mail do usuário que a conta de serviço representa. */
  googleImpersonar: process.env.GOOGLE_CALENDAR_IMPERSONATE || '',
  /** Liga o acionador de hora em hora da agenda. */
  agendaAutomatica: process.env.AGENDA_CRON !== 'false'
};

if (config.producao && config.authDesativada) {
  throw new Error('AUTH_DISABLED=true não é permitido em produção.');
}
if (config.producao && !config.sessaoSegredo) {
  throw new Error('Defina SESSION_SECRET em produção.');
}

/**
 * Lê o Livre/Ocupado do Google Agenda de cada N2 ativo e grava em agenda_blocos.
 * Duas formas de acesso, nesta ordem:
 *   1) agenda conectada por um administrador (Acessos e permissões): a leitura acontece como essa pessoa,
 *      que já vê o livre/ocupado dos colegas do domínio. Guarda só o refresh token, na tabela estado.
 *   2) conta de serviço (GOOGLE_SERVICE_ACCOUNT_JSON), com a agenda compartilhada com ela ou com
 *      delegação em todo o domínio + GOOGLE_CALENDAR_IMPERSONATE.
 *
 * A sincronização é idempotente: os blocos dos dias lidos são apagados e regravados.
 */
import { JWT, OAuth2Client } from 'google-auth-library';
import { config } from '../config';
import { gravarEstado, lerEstado, pool, transacao } from '../db';
import { chaveDia, paraData, ErroUsuario } from '../util';
import { listarN2 } from './equipe';
import type { ConexaoAgenda, SincAgenda } from '../../shared/tipos';

const ESCOPO = 'https://www.googleapis.com/auth/calendar.freebusy';
const CHAVE_CONEXAO = 'AGENDA_GOOGLE';
interface ConexaoSalva { email: string; refreshToken: string; quando: number; quebrada?: boolean }

let contaServico: JWT | null = null;

function clienteContaServico(): JWT {
  if (contaServico) return contaServico;
  if (!config.googleServiceAccount) {
    throw new ErroUsuario('Agenda não conectada: um administrador precisa conectar a agenda em Acessos e permissões.');
  }
  let cred: { client_email: string; private_key: string };
  try {
    cred = JSON.parse(config.googleServiceAccount);
  } catch {
    throw new ErroUsuario('GOOGLE_SERVICE_ACCOUNT_JSON não é um JSON válido.');
  }
  contaServico = new JWT({
    email: cred.client_email,
    key: cred.private_key,
    scopes: [ESCOPO],
    subject: config.googleImpersonar || undefined
  });
  return contaServico;
}

function clienteOAuth(redirectUri?: string): OAuth2Client {
  if (!config.googleClientId || !config.googleClientSecret) {
    throw new ErroUsuario('Para conectar a agenda, defina GOOGLE_CLIENT_SECRET no servidor.');
  }
  return new OAuth2Client({ clientId: config.googleClientId, clientSecret: config.googleClientSecret, redirectUri });
}

async function clienteGoogle(): Promise<OAuth2Client> {
  const conexao = await lerEstado<ConexaoSalva>(pool, CHAVE_CONEXAO);
  if (conexao?.refreshToken) {
    const c = clienteOAuth();
    c.setCredentials({ refresh_token: conexao.refreshToken });
    return c;
  }
  return clienteContaServico();
}

async function traduzirErroGoogle(e: unknown): Promise<never> {
  const motivo = String((e as { response?: { data?: { error?: string } } })?.response?.data?.error || (e as Error)?.message || '');
  if (motivo.includes('invalid_grant')) {
    // Marca a conexão como caída: o painel passa a pedir que um administrador reconecte.
    await pool.query(`UPDATE estado SET valor = valor || '{"quebrada": true}'::jsonb WHERE chave = $1`, [CHAVE_CONEXAO]);
    throw new ErroUsuario('A conexão da agenda caiu. Um administrador precisa reconectar pelo menu da foto, em “Reconectar agenda”.');
  }
  throw e;
}

export function agendaConfigurada(): boolean {
  return !!config.googleServiceAccount || !!config.googleClientSecret;
}

/** Endereço do Google onde o administrador autoriza a leitura do livre/ocupado. */
export function urlConectarAgenda(redirectUri: string, estado: string, email: string): string {
  return clienteOAuth(redirectUri).generateAuthUrl({
    access_type: 'offline', prompt: 'consent', include_granted_scopes: true,
    scope: [ESCOPO, 'openid', 'email'], state: estado, login_hint: email
  });
}

export async function concluirConexaoAgenda(code: string, redirectUri: string): Promise<string> {
  const c = clienteOAuth(redirectUri);
  const { tokens } = await c.getToken(code);
  if (!String(tokens.scope || '').split(' ').includes(ESCOPO)) {
    throw new ErroUsuario('A permissão de ver o livre/ocupado não foi concedida. Tente de novo e marque a opção da agenda.');
  }
  if (!tokens.refresh_token) throw new ErroUsuario('O Google não devolveu a autorização permanente. Tente conectar de novo.');
  const ticket = await c.verifyIdToken({ idToken: tokens.id_token!, audience: config.googleClientId });
  const email = (ticket.getPayload()?.email || '').toLowerCase();
  const conexao: ConexaoSalva = { email, refreshToken: tokens.refresh_token, quando: Date.now() };
  await gravarEstado(pool, CHAVE_CONEXAO, conexao);
  return email;
}

export async function statusConexaoAgenda(): Promise<ConexaoAgenda> {
  const c = await lerEstado<ConexaoSalva>(pool, CHAVE_CONEXAO);
  if (c?.refreshToken) return { conectada: !c.quebrada, quebrada: !!c.quebrada, email: c.email, quando: c.quando, podeConectar: true };
  return { conectada: false, podeConectar: !!config.googleClientSecret };
}

export async function desconectarAgenda(): Promise<string> {
  const c = await lerEstado<ConexaoSalva>(pool, CHAVE_CONEXAO);
  if (c?.refreshToken) await clienteOAuth().revokeToken(c.refreshToken).catch(() => {});
  await pool.query('DELETE FROM estado WHERE chave = $1', [CHAVE_CONEXAO]);
  return 'Agenda desconectada.';
}

interface RespostaFreebusy {
  calendars?: Record<string, { busy?: { start: string; end: string }[]; errors?: { reason: string }[] }>;
}

/** Acionador de hora em hora. */
export function sincronizarAgendaHoje() {
  const hoje = new Date();
  return sincronizarPeriodo(hoje, hoje);
}

/** Preenche o histórico do último mês. */
export function sincronizarUltimos30Dias() {
  const hoje = new Date();
  return sincronizarPeriodo(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 30), hoje);
}

export async function sincronizarPeriodo(inicio: Date, fim: Date) {
  const google = await clienteGoogle();
  const equipe = (await listarN2(pool)).filter(n => n.ativo && n.email);
  const agora = new Date();
  const novas: { dia: string; email: string; nome: string; ini: Date; fim: Date; dur: number }[] = [];
  const dias: string[] = [];
  const erros: Record<string, string> = {};

  const dia = paraData(inicio)!;
  const ultimo = paraData(fim)!;
  while (dia <= ultimo) {
    const d0 = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate());
    const d1 = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate() + 1);
    dias.push(chaveDia(d0));

    if (equipe.length) {
      const { data } = await google.request<RespostaFreebusy>({
        url: 'https://www.googleapis.com/calendar/v3/freeBusy',
        method: 'POST',
        data: {
          timeMin: d0.toISOString(),
          timeMax: d1.toISOString(),
          timeZone: process.env.TZ,
          items: equipe.map(n => ({ id: n.email }))
        }
      }).catch(traduzirErroGoogle);
      for (const n of equipe) {
        const cal = data.calendars?.[n.email];
        if (!cal) { erros[n.email] = 'sem resposta da agenda'; continue; }
        if (cal.errors?.length) { erros[n.email] = cal.errors.map(x => x.reason).join(', '); continue; }
        for (const b of mesclarBlocos((cal.busy || []).map(b => ({ ini: new Date(b.start), fim: new Date(b.end) })))) {
          const ini = b.ini < d0 ? d0 : b.ini;
          const fimB = b.fim > d1 ? d1 : b.fim;
          if (fimB <= ini) continue;
          novas.push({ dia: chaveDia(d0), email: n.email, nome: n.nome, ini, fim: fimB, dur: Math.round((fimB.getTime() - ini.getTime()) / 60000) });
        }
      }
    }
    dia.setDate(dia.getDate() + 1);
  }

  const sinc: SincAgenda = { quando: agora.getTime(), erros };
  await transacao(async c => {
    // Só regrava quem foi lido: uma agenda que falhou mantém os blocos que já tinha.
    const lidos = equipe.map(n => n.email).filter(e => !erros[e]);
    await c.query('DELETE FROM agenda_blocos WHERE dia = ANY($1::date[]) AND n2_email = ANY($2::text[])', [dias, lidos]);
    for (const b of novas) {
      await c.query(
        'INSERT INTO agenda_blocos (dia, n2_email, n2_nome, inicio, fim, duracao_min, atualizado_em) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [b.dia, b.email, b.nome, b.ini, b.fim, b.dur, agora]
      );
    }
    await gravarEstado(c, 'ULTIMA_SINC_AGENDA', sinc);
  });
  return { blocos: novas.length, erros };
}

function mesclarBlocos(blocos: { ini: Date; fim: Date }[]) {
  const saida: { ini: Date; fim: Date }[] = [];
  [...blocos].sort((a, b) => a.ini.getTime() - b.ini.getTime()).forEach(b => {
    const u = saida[saida.length - 1];
    if (u && b.ini <= u.fim) {
      if (b.fim > u.fim) u.fim = b.fim;
    } else {
      saida.push({ ini: b.ini, fim: b.fim });
    }
  });
  return saida;
}

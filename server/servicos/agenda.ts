/**
 * Lê o Livre/Ocupado do Google Agenda de cada N2 ativo e grava em agenda_blocos.
 * Usa uma conta de serviço do Google. Duas formas de dar acesso às agendas:
 *   a) cada N2 compartilha a agenda com o e-mail da conta de serviço ("ver apenas livre/ocupado"); ou
 *   b) delegação em todo o domínio + GOOGLE_CALENDAR_IMPERSONATE com um usuário do domínio
 *      (a leitura acontece como esse usuário, igual ao dono do Apps Script fazia).
 *
 * A sincronização é idempotente: os blocos dos dias lidos são apagados e regravados.
 */
import { JWT } from 'google-auth-library';
import { config } from '../config';
import { gravarEstado, pool, transacao } from '../db';
import { chaveDia, paraData, ErroUsuario } from '../util';
import { listarN2 } from './equipe';
import type { SincAgenda } from '../../shared/tipos';

let cliente: JWT | null = null;

function clienteGoogle(): JWT {
  if (cliente) return cliente;
  if (!config.googleServiceAccount) {
    throw new ErroUsuario('Leitura da agenda não configurada: defina GOOGLE_SERVICE_ACCOUNT_JSON no servidor.');
  }
  let cred: { client_email: string; private_key: string };
  try {
    cred = JSON.parse(config.googleServiceAccount);
  } catch {
    throw new ErroUsuario('GOOGLE_SERVICE_ACCOUNT_JSON não é um JSON válido.');
  }
  cliente = new JWT({
    email: cred.client_email,
    key: cred.private_key,
    scopes: ['https://www.googleapis.com/auth/calendar.freebusy'],
    subject: config.googleImpersonar || undefined
  });
  return cliente;
}

export function agendaConfigurada(): boolean {
  return !!config.googleServiceAccount;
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
  const google = clienteGoogle();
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
      });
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
    await c.query('DELETE FROM agenda_blocos WHERE dia = ANY($1::date[])', [dias]);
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

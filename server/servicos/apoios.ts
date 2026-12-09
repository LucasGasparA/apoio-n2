/**
 * Apoios do Freshchat (antes: WebhookFreshchat.gs e marcarApoioRespondido do WebApp.gs).
 *   POST /api/webhook/freshchat?tipo=apoio     -> novo pedido de apoio
 *   POST /api/webhook/freshchat?tipo=resposta  -> resposta na conversa (qualquer tipo diferente de "apoio")
 * Corpo: { "dados": { url_conversa, id_conversa, id_interacao, mensagem, email_agente, nome_cliente, grupo, nome_agente } }
 */
import type pg from 'pg';
import { transacao, TRAVAS } from '../db';
import { ErroUsuario, limparTexto, minutosUteis, normalizar, primeiroNome, texto } from '../util';
import { carregarParametros, type Parametros } from './parametros';
import { listarN2, type N2 } from './equipe';

export const STATUS_APOIO = {
  AGUARDANDO: 'Aguardando',
  RESPONDIDO: 'Respondido',
  HISTORICO: 'Sem registro' // apoios antigos, sem informação de resposta
} as const;

export interface DadosWebhook {
  url_conversa?: unknown; id_conversa?: unknown; id_interacao?: unknown; mensagem?: unknown;
  email_agente?: unknown; nome_cliente?: unknown; grupo?: unknown; nome_agente?: unknown;
}

export async function processarWebhook(tipo: string, corpo: unknown): Promise<string> {
  const c = (corpo && typeof corpo === 'object' ? corpo : {}) as { dados?: DadosWebhook } & DadosWebhook;
  const dados = c.dados || c;
  const agora = new Date();
  return transacao(db => String(tipo).trim().toLowerCase() === 'apoio'
    ? registrarApoio(db, dados, agora)
    : registrarResposta(db, dados, agora), TRAVAS.ESCRITA);
}

async function registrarApoio(db: pg.PoolClient, d: DadosWebhook, agora: Date): Promise<string> {
  const idInter = texto(d.id_interacao).trim();
  if (idInter) {
    const { rowCount } = await db.query('SELECT 1 FROM apoios WHERE id_interacao = $1 LIMIT 1', [idInter]);
    if (rowCount) return 'apoio repetido ignorado';
  }
  const p = await carregarParametros(db);
  const msg = limparTexto(d.mensagem);
  const n2 = identificarN2(msg, await listarN2(db, p.capacidade), p.dominio);
  await db.query(
    `INSERT INTO apoios (url_conversa, conversation_id, id_interacao, mensagem, email_agente, nome_cliente, grupo, nome_agente,
       criado_em, n2_email, n2_nome, insatisfeito, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [texto(d.url_conversa), texto(d.id_conversa).trim(), idInter, msg, texto(d.email_agente).trim().toLowerCase(),
      texto(d.nome_cliente), texto(d.grupo), texto(d.nome_agente), agora, n2.email, n2.nome, lerInsatisfeito(msg),
      STATUS_APOIO.AGUARDANDO]
  );
  return 'apoio registrado' + (n2.nome ? ' para ' + n2.nome : ' (N2 não identificado)');
}

async function registrarResposta(db: pg.PoolClient, d: DadosWebhook, agora: Date): Promise<string> {
  const idInter = texto(d.id_interacao).trim();
  if (idInter) {
    const { rowCount } = await db.query('SELECT 1 FROM respostas WHERE id_interacao = $1 LIMIT 1', [idInter]);
    if (rowCount) return 'resposta repetida ignorada';
  }
  const conv = texto(d.id_conversa).trim();
  const quem = texto(d.nome_agente || d.email_agente).trim();
  const vinculo = conv ? await fecharApoioDaConversa(db, conv, agora, quem) : null;

  await db.query(
    `INSERT INTO respostas (url_conversa, conversation_id, id_interacao, mensagem, email_agente, nome_cliente, grupo, nome_agente,
       criado_em, apoio_criado_em, tempo_resposta_min, apoio_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [texto(d.url_conversa), conv, idInter, limparTexto(d.mensagem), texto(d.email_agente).trim().toLowerCase(),
      texto(d.nome_cliente), texto(d.grupo), texto(d.nome_agente), agora,
      vinculo ? vinculo.criado : null, vinculo ? vinculo.corridos : null, vinculo ? vinculo.id : null]
  );
  return vinculo ? 'resposta vinculada ao apoio ' + vinculo.id : 'resposta sem apoio em aberto';
}

/** Fecha o apoio mais antigo ainda aguardando resposta nesta conversa. */
async function fecharApoioDaConversa(db: pg.PoolClient, conv: string, quando: Date, quem: string) {
  const { rows } = await db.query<{ id: number; criado_em: Date }>(
    `SELECT id, criado_em FROM apoios
      WHERE conversation_id = $1 AND status = $2 AND criado_em <= $3
      ORDER BY criado_em ASC LIMIT 1 FOR UPDATE`,
    [conv, STATUS_APOIO.AGUARDANDO, quando]
  );
  if (!rows.length) return null;
  return marcarRespondido(db, rows[0].id, rows[0].criado_em, quando, quem, await carregarParametros(db));
}

async function marcarRespondido(db: pg.PoolClient, id: number, criado: Date, quando: Date, quem: string, p: Parametros) {
  const corridos = Math.max(0, Math.round((quando.getTime() - criado.getTime()) / 60000));
  const uteis = minutosUteis(criado, quando, p);
  await db.query(
    `UPDATE apoios SET status = $2, respondido_em = $3, respondido_por = $4, tempo_resposta_min = $5,
       tempo_util_min = $6, dentro_meta = $7 WHERE id = $1`,
    [id, STATUS_APOIO.RESPONDIDO, quando, quem, corridos, uteis, uteis <= p.metaMin ? 'Sim' : 'Não']
  );
  return { id, criado, corridos, uteis };
}

/** Plano B para quando a resposta acontece fora do Freshchat (ex.: Discord). */
export async function marcarApoioRespondido(id: number, usuario: string): Promise<string> {
  return transacao(async db => {
    const { rows } = await db.query<{ id: number; status: string; criado_em: Date }>(
      'SELECT id, status, criado_em FROM apoios WHERE id = $1 FOR UPDATE', [id]
    );
    if (!rows.length) throw new ErroUsuario('Não encontrei este apoio. Atualize o painel e tente de novo.');
    if (rows[0].status === STATUS_APOIO.RESPONDIDO) return 'Este apoio já estava respondido.';
    await marcarRespondido(db, id, rows[0].criado_em, new Date(), (usuario || 'Painel') + ' (manual)', await carregarParametros(db));
    return 'Apoio marcado como respondido.';
  }, TRAVAS.ESCRITA);
}

/**
 * Descobre o N2 de destino do apoio. Ordem de tentativa:
 *   1. "Email: fulano@dominio" na mensagem
 *   2. qualquer e-mail cadastrado que apareça na mensagem
 *   3. a marcação "@APOIO NOME" comparada ao apelido ou primeiro nome do cadastro
 */
export function identificarN2(textoMsg: string, equipe: N2[], dominioParam: string): { email: string; nome: string } {
  const t = String(textoMsg || '');
  const porEmail = (email: string) => equipe.find(n => n.email === email);

  const rotulo = t.match(/e-?mail\s*:\s*([^\s<>&,;]+@[^\s<>&,;]+)/i);
  if (rotulo) {
    const n = porEmail(rotulo[1].toLowerCase());
    if (n) return { email: n.email, nome: n.nome };
  }

  const dominio = dominioParam.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const emails = (t.match(new RegExp('[a-z0-9._%+-]+@' + dominio, 'gi')) || []).map(e => e.toLowerCase());
  for (const e of emails) {
    const n = porEmail(e);
    if (n) return { email: n.email, nome: n.nome };
  }

  const marca = t.match(/@apoio\s+([^\s<>&@]+)/i);
  if (marca) {
    const tag = normalizar(marca[1]);
    const n = equipe.find(x => normalizar(x.apelido) === tag || normalizar(primeiroNome(x.nome)) === tag);
    if (n) return { email: n.email, nome: n.nome };
  }

  if (rotulo) return { email: rotulo[1].toLowerCase(), nome: '' };
  return { email: '', nome: '' };
}

export function lerInsatisfeito(t: string): string {
  const m = String(t || '').match(/insatisfeito\s*:\s*([a-zà-ú]+)/i);
  if (!m) return '';
  if (/^s/i.test(m[1])) return 'Sim';
  if (/^n/i.test(m[1])) return 'Não';
  return '';
}

/** Descrição completa do apoio, sem o cabeçalho padrão do formulário (mantém as quebras de linha). */
export function resumoApoio(msg: string): string {
  let t = limparTexto(msg);
  const i = t.search(/descri[cç][aã]o\s*:/i);
  if (i >= 0) t = t.slice(i).replace(/^descri[cç][aã]o\s*:\s*/i, '');
  return t.replace(/cliente\s+insatisfeito\s*:[\s\S]*$/i, '')
    .replace(/[ \t ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

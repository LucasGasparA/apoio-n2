/**
 * Dados do painel já preparados e os cálculos usados pelas vistas
 * (mesmas regras do Index.html do Apps Script).
 */
import type { ApoioPainel, BlocoAgenda, MembroEquipe, Painel, TarefaPainel } from '../../shared/tipos';
import { deISO, hhmm, fmtMin, iniciais, iso, mesclar, minutosUteis, normalizar, primeiroNome } from './util';

export const CORES = ['roxo', 'azul', 'rosa', 'ciano', 'indigo'] as const;
/** Times da equipe N2, com cor fixa. */
export const TIMES: [string, string][] = [['Fúria', 'roxo'], ['Eagles', 'azul'], ['Ghosters', 'rosa']];

export type Apoio = ApoioPainel & { chave: string; dia: string };
export type Tarefa = TarefaPainel & { chave: string };
export interface Carga { agenda: number; manual: number; apoio: number; qtdApoios: number; cap: number; total: number; }
export type ClasseApoio = 'ok' | 'atraso' | 'espera' | 'espera-atraso' | 'historico';

/** Zona de carga pela ocupação (% da capacidade): leve, ideal, limite, acima, excesso. */
export const ZONAS = ['Leve', 'Ideal', 'Limite', 'Acima', 'Excesso'] as const;
export function zonaDe(pct: number): 1 | 2 | 3 | 4 | 5 {
  if (pct < 50) return 1;
  if (pct < 85) return 2;
  if (pct <= 100) return 3;
  if (pct <= 120) return 4;
  return 5;
}

/** Tom de um valor frente à meta: verde, âmbar, laranja ou vermelho conforme a distância. */
export type Tom = 't-verde' | 't-ambar' | 't-laranja' | 't-alerta' | '';
export const corDoTom = (t: Tom) => ({ 't-verde': 'var(--z2)', 't-ambar': 'var(--z3)', 't-laranja': 'var(--z4)', 't-alerta': 'var(--z5)', '': 'var(--tinta-3)' })[t];
/** Tempo de resposta (min) frente à meta. */
export function tomTempo(v: number | null, meta: number): Tom {
  if (v == null) return '';
  if (v <= meta) return 't-verde';
  if (v <= meta * 1.5) return 't-ambar';
  if (v <= meta * 2) return 't-laranja';
  return 't-alerta';
}
/** Fração respondida dentro da meta. */
export function tomNaMeta(f: number | null): Tom {
  if (f == null) return '';
  if (f >= .8) return 't-verde';
  if (f >= .65) return 't-ambar';
  if (f >= .5) return 't-laranja';
  return 't-alerta';
}
/** Insatisfeitos sobre o total de apoios: até 5% é normal (sem cor). */
export function tomInsat(n: number, total: number): Tom {
  if (!n || !total) return '';
  const f = n / total;
  if (f <= .05) return '';
  if (f <= .1) return 't-ambar';
  return 't-alerta';
}

export const chaveCor = (time: string, email: string) => (time ? `t:${normalizar(time)}` : `e:${email}`);
export const apelidoDe = (n: Pick<MembroEquipe, 'apelido' | 'nome'>) => (n.apelido || primeiroNome(n.nome)).toUpperCase();

export class Dados {
  readonly bruto: Painel;
  readonly params: Painel['params'];
  readonly equipe: MembroEquipe[];
  readonly porEmail: Record<string, MembroEquipe> = {};
  readonly cores: Record<string, string> = {};
  readonly agendaIdx: Record<string, BlocoAgenda[]> = {};
  readonly apoios: Apoio[];
  readonly manuais: Tarefa[];

  constructor(d: Painel) {
    this.bruto = d;
    this.params = d.params;
    this.equipe = d.equipe;
    d.equipe.forEach(n => { this.porEmail[n.email] = n; });
    // cor fixa para os times definidos; os demais (ou pessoas sem time) recebem as cores restantes
    TIMES.forEach(([t, cor]) => { this.cores[chaveCor(t, '')] = cor; });
    const livres = CORES.filter(c => !TIMES.some(t => t[1] === c));
    let i = 0;
    d.equipe.forEach(n => {
      const k = chaveCor(n.time, n.email);
      if (!this.cores[k]) this.cores[k] = livres[i++ % livres.length];
    });
    d.agenda.forEach(b => {
      const k = `${b.n2}|${iso(new Date(b.ini))}`;
      (this.agendaIdx[k] = this.agendaIdx[k] || []).push(b);
    });
    this.manuais = d.manuais.map(t => ({ ...t, chave: t.n2 || `nome:${t.nome}` }));
    this.apoios = d.apoios.map(a => ({ ...a, chave: a.n2 || 'sem-n2', dia: iso(new Date(a.criado)) }));
  }

  get ativos() {
    return this.equipe.filter(n => n.ativo).sort((a, b) => a.nome.localeCompare(b.nome));
  }

  proximaCor() { return CORES[Object.keys(this.cores).length % CORES.length]; }

  nomeDe(chave: string) {
    const n = this.porEmail[chave];
    if (n) return n.nome;
    if (chave === 'sem-n2') return 'N2 não identificado';
    if (chave.startsWith('nome:')) return `${chave.slice(5)} (sem cadastro)`;
    return chave;
  }
  timeDe(chave: string) {
    const n = this.porEmail[chave];
    if (n) return n.time || 'Sem time';
    if (chave === 'sem-n2') return 'Apoios sem destinatário reconhecido';
    return 'Fora do cadastro';
  }
  corDe(chave: string) {
    const n = this.porEmail[chave];
    return n ? (this.cores[chaveCor(n.time, n.email)] || 'cinza') : 'cinza';
  }
  corTime(time: string) { return this.cores[chaveCor(time, '')] || 'cinza'; }
  avatarTxt(chave: string) {
    return chave === 'sem-n2' ? '?' : iniciais(chave.startsWith('nome:') ? chave.slice(5) : this.nomeDe(chave));
  }

  cargaDia(chave: string, dia: string): Carga {
    const p = this.params;
    const d = deISO(dia);
    const j0 = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, p.expInicio).getTime();
    const j1 = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, p.expFim).getTime();
    const blocos = mesclar((this.agendaIdx[`${chave}|${dia}`] || [])
      .map(b => [Math.max(b.ini, j0), Math.min(b.fim, j1)] as [number, number]).filter(b => b[1] > b[0]));
    const agenda = blocos.reduce((s, b) => s + (b[1] - b[0]) / 6e4, 0);
    const manual = this.manuais.filter(t => t.chave === chave && t.dia === dia).reduce((s, t) => s + t.duracao, 0);
    const qtdApoios = this.apoios.filter(a => a.chave === chave && a.dia === dia).length;
    const apoio = qtdApoios * p.minPorApoio;
    const n = this.porEmail[chave];
    const cap = p.diasUteis.includes(d.getDay()) && n ? n.capacidade : 0;
    return { agenda, manual, apoio, qtdApoios, cap, total: agenda + manual + apoio };
  }

  /** N2 ativos + quem aparece em apoios/tarefas do período sem estar ativo. */
  pessoas(ini: string, fim: string) {
    const chaves = this.ativos.map(n => n.email);
    const extras = new Set<string>();
    this.apoios.forEach(a => { if (a.dia >= ini && a.dia <= fim && !chaves.includes(a.chave)) extras.add(a.chave); });
    this.manuais.forEach(t => { if (t.dia >= ini && t.dia <= fim && !chaves.includes(t.chave)) extras.add(t.chave); });
    return chaves.concat([...extras].sort((a, b) => Number(a === 'sem-n2') - Number(b === 'sem-n2')));
  }

  estadoApoio(a: Apoio, agora: number): { classe: ClasseApoio; espera?: number } {
    const p = this.params;
    if (a.status === 'Aguardando') {
      const espera = minutosUteis(a.criado, agora, p);
      return { classe: espera > p.metaMin ? 'espera-atraso' : 'espera', espera };
    }
    if (a.status === 'Respondido') return { classe: a.util != null && a.util > p.metaMin ? 'atraso' : 'ok' };
    return { classe: 'historico' };
  }

  textoApoio(a: Apoio, est: { espera?: number }) {
    let t = `${a.cliente || 'Cliente sem nome'}. Pedido por ${a.solicitante || 'agente não informado'} às ${hhmm(a.criado)}. `;
    if (a.status === 'Respondido') t += `Respondido às ${hhmm(a.respondido!)}, ${fmtMin(a.util)} úteis depois.`;
    else if (a.status === 'Aguardando') t += `Aguardando há ${fmtMin(est.espera)} úteis.`;
    else t += 'Sem registro de resposta (anterior ao novo painel).';
    return t;
  }

  filaItens(email: string) {
    const p = this.params, agora = Date.now();
    return this.apoios.filter(a => a.status === 'Aguardando' && (!email || a.chave === email))
      .map(a => ({ a, espera: minutosUteis(a.criado, agora, p) }))
      .sort((x, y) => x.a.criado - y.a.criado);
  }
}

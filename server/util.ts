import crypto from 'node:crypto';

/** Erro com mensagem para mostrar ao usuário (vira HTTP 400). */
export class ErroUsuario extends Error {
  status: number;
  constructor(mensagem: string, status = 400) {
    super(mensagem);
    this.status = status;
  }
}

const pad = (n: number) => String(n).padStart(2, '0');

/** "08:00", "8h", "8h30" -> minutos desde 00:00. */
export function horaEmMin(v: unknown, padrao: number): number;
export function horaEmMin(v: unknown, padrao: null): number | null;
export function horaEmMin(v: unknown, padrao: number | null): number | null {
  const m = String(v ?? '').trim().match(/^(\d{1,2})(?:[:h](\d{2})?)?$/i);
  if (!m) return padrao;
  const h = Number(m[1]);
  const mi = Number(m[2] || 0);
  if (h > 23 || mi > 59) return padrao;
  return h * 60 + mi;
}

/** Date, "aaaa-mm-dd" ou "dd/mm/aaaa" -> Date à meia-noite local (ou null). */
export function paraData(v: unknown): Date | null {
  if (v instanceof Date) return isNaN(v.getTime()) ? null : new Date(v.getFullYear(), v.getMonth(), v.getDate());
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  return null;
}

/** Date -> 'aaaa-mm-dd' no fuso local. */
export function chaveDia(d: Date | null): string {
  return d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : '';
}

export interface Expediente { expInicio: number; expFim: number; diasUteis: number[]; }

/** Minutos dentro do expediente entre duas datas (desconta noites e fins de semana). */
export function minutosUteis(ini: Date, fim: Date, p: Expediente): number {
  if (!(fim > ini)) return 0;
  let total = 0;
  const dia = new Date(ini.getFullYear(), ini.getMonth(), ini.getDate());
  while (dia <= fim) {
    if (p.diasUteis.includes(dia.getDay())) {
      const a = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), 0, p.expInicio);
      const b = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), 0, p.expFim);
      const s = ini > a ? ini : a;
      const e = fim < b ? fim : b;
      if (e > s) total += (e.getTime() - s.getTime()) / 60000;
    }
    dia.setDate(dia.getDate() + 1);
  }
  return Math.round(total);
}

/** Converte o HTML que vem do Freshchat em texto simples. */
export function limparTexto(v: unknown): string {
  return String(v ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\r/g, '')
    .replace(/[ \t ]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function normalizar(s: unknown): string {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
}

export function primeiroNome(nome: unknown): string {
  return String(nome || '').trim().split(/\s+/)[0] || '';
}

/** Id curto, como o Utilities.getUuid().slice(0, 8) do Apps Script. */
export function idCurto(): string {
  return crypto.randomUUID().slice(0, 8);
}

export function texto(v: unknown): string {
  return v === null || v === undefined ? '' : String(v);
}

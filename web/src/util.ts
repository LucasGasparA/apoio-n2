import type { Params } from '../../shared/tipos';

export const pad = (n: number) => String(n).padStart(2, '0');
export const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const deISO = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const somaDias = (s: string, n: number) => { const d = deISO(s); d.setDate(d.getDate() + n); return iso(d); };
export const hojeISO = () => iso(new Date());
export const hhmm = (ms: number) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const ddmm = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
export const normalizar = (s: unknown) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
export const primeiroNome = (nome: unknown) => String(nome || '').trim().split(/\s+/)[0] || '';
export const pctFmt = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
export const dataBr = (d: string) => deISO(d).toLocaleDateString('pt-BR');
export const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

export function fmtMin(m: number | null | undefined) {
  const v = Math.round(m || 0);
  if (v < 60) return `${v} min`;
  const h = Math.floor(v / 60), r = v % 60;
  return r ? `${h}h${pad(r)}` : `${h}h`;
}
export function fmtFaixa(a: number, b: number) {
  return b < 60 ? `${Math.round(a)} a ${Math.round(b)} min` : `${fmtMin(a)} a ${fmtMin(b)}`;
}
export function listaDias(ini: string, fim: string) {
  const out: string[] = [];
  for (let d = ini; d <= fim; d = somaDias(d, 1)) out.push(d);
  return out;
}
export function percentil(valores: number[], q: number): number | null {
  if (!valores.length) return null;
  const s = [...valores].sort((a, b) => a - b);
  const pos = (s.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}
export function mesclar(blocos: [number, number][]) {
  const out: [number, number][] = [];
  [...blocos].sort((a, b) => a[0] - b[0]).forEach(b => {
    const u = out[out.length - 1];
    if (u && b[0] <= u[1]) u[1] = Math.max(u[1], b[1]); else out.push([b[0], b[1]]);
  });
  return out;
}
/** Minutos dentro do expediente entre dois instantes (mesma regra do servidor). */
export function minutosUteis(ini: number, fim: number, p: Pick<Params, 'diasUteis' | 'expInicio' | 'expFim'>) {
  if (!(fim > ini)) return 0;
  let total = 0;
  const d = new Date(ini); d.setHours(0, 0, 0, 0);
  while (d.getTime() <= fim) {
    if (p.diasUteis.includes(d.getDay())) {
      const a = Math.max(ini, new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, p.expInicio).getTime());
      const b = Math.min(fim, new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, p.expFim).getTime());
      if (b > a) total += (b - a) / 6e4;
    }
    d.setDate(d.getDate() + 1);
  }
  return Math.round(total);
}
export function tituloDia(s: string) {
  const d = deISO(s);
  const sem = SEMANA[d.getDay()];
  return `${sem.charAt(0).toUpperCase()}${sem.slice(1)}, ${d.getDate()} de ${MESES[d.getMonth()]}`;
}
export function tituloPeriodo(ini: string, fim: string) {
  const a = deISO(ini), b = deISO(fim);
  if (ini === fim) return `${ddmm(b)}/${b.getFullYear()}`;
  return a.getFullYear() === b.getFullYear()
    ? `${ddmm(a)} a ${ddmm(b)}/${b.getFullYear()}`
    : `${ddmm(a)}/${a.getFullYear()} a ${ddmm(b)}/${b.getFullYear()}`;
}
export function iniciais(nome: string) {
  const partes = String(nome || '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '?';
  return (partes[0][0] + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
}
export function mensagemErro(e: unknown) {
  const t = (e instanceof Error ? e.message : String(e || '')) || 'Algo deu errado.';
  return t.replace(/^Error:\s*/, '');
}

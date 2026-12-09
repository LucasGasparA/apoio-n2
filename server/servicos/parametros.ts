import type { Db } from '../db';
import { horaEmMin } from '../util';

export const PARAMETROS_PADRAO: [string, string, string][] = [
  ['Início do expediente', '08:00', 'Hora em que o expediente dos N2 começa (HH:mm).'],
  ['Fim do expediente', '18:00', 'Hora em que o expediente termina (HH:mm).'],
  ['Dias úteis', '1,2,3,4,5', 'Dias trabalhados: 0 = domingo, 1 = segunda, ..., 6 = sábado.'],
  ['Meta de resposta (min)', '30', 'Tempo útil máximo para responder um apoio.'],
  ['Minutos estimados por apoio', '10', 'Esforço médio de um apoio, usado no cálculo de ocupação.'],
  ['Capacidade padrão (min/dia)', '480', 'Minutos disponíveis por dia quando o cadastro do N2 não define outro valor.'],
  ['Categorias de tarefa', 'Contatos FBE, Contatos NPS, Outline, Desenvolvimento, Apadrinhamento, Treinamento, Reunião interna, Outro', 'Opções do formulário de tarefas, separadas por vírgula.'],
  ['Domínio de e-mail', 'nextfit.com.br', 'Usado para achar o e-mail do N2 dentro da mensagem de apoio.'],
  ['Restringir edição ao domínio', 'Não', 'Sim = só contas do domínio acima podem registrar tarefas, editar a equipe ou marcar apoios.']
];

export interface Parametros {
  expInicio: number;
  expFim: number;
  diasUteis: number[];
  metaMin: number;
  minPorApoio: number;
  capacidade: number;
  categorias: string[];
  dominio: string;
  restringir: boolean;
}

export async function carregarParametros(db: Db): Promise<Parametros> {
  const mapa: Record<string, string> = {};
  PARAMETROS_PADRAO.forEach(p => { mapa[p[0]] = p[1]; });
  const { rows } = await db.query<{ chave: string; valor: string }>('SELECT chave, valor FROM parametros');
  rows.forEach(r => {
    const chave = String(r.chave).trim();
    if (chave && r.valor !== '' && r.valor !== null) mapa[chave] = r.valor;
  });
  const p: Parametros = {
    expInicio: horaEmMin(mapa['Início do expediente'], 480),
    expFim: horaEmMin(mapa['Fim do expediente'], 1080),
    diasUteis: String(mapa['Dias úteis']).split(',').map(s => parseInt(s, 10)).filter(n => n >= 0 && n <= 6),
    metaMin: Number(mapa['Meta de resposta (min)']) || 30,
    minPorApoio: Number(mapa['Minutos estimados por apoio']) || 0,
    capacidade: Number(mapa['Capacidade padrão (min/dia)']) || 480,
    categorias: String(mapa['Categorias de tarefa']).split(',').map(s => s.trim()).filter(Boolean),
    dominio: String(mapa['Domínio de e-mail']).trim().toLowerCase().replace(/^@/, ''),
    restringir: /^s/i.test(String(mapa['Restringir edição ao domínio']).trim())
  };
  if (p.expFim <= p.expInicio) p.expFim = p.expInicio + 600;
  return p;
}

export async function listarParametros(db: Db) {
  const { rows } = await db.query<{ chave: string; valor: string; descricao: string }>(
    'SELECT chave, valor, descricao FROM parametros ORDER BY chave'
  );
  const ordem = PARAMETROS_PADRAO.map(p => p[0]);
  return rows.sort((a, b) => {
    const ia = ordem.indexOf(a.chave), ib = ordem.indexOf(b.chave);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.chave.localeCompare(b.chave);
  });
}

export async function salvarParametro(db: Db, chave: string, valor: string): Promise<void> {
  const r = await db.query('UPDATE parametros SET valor = $2 WHERE chave = $1', [chave, String(valor ?? '').trim()]);
  if (!r.rowCount) throw new Error('Parâmetro não encontrado.');
}

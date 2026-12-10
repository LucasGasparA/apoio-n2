/**
 * Dados que o painel consome (antes: getPainel do WebApp.gs).
 * O painel recebe os eventos "crus" do período e faz os cálculos no navegador,
 * o que permite trocar dia, período e filtro sem nova ida ao servidor.
 */
import { lerEstado, pool } from '../db';
import type { ApoioPainel, BlocoAgenda, Painel, SincAgenda, StatusApoio, TarefaPainel } from '../../shared/tipos';
import { chaveDia, paraData } from '../util';
import { carregarParametros } from './parametros';
import { listarEquipe } from './equipe';
import { resumoApoio, STATUS_APOIO } from './apoios';

export async function getPainel(inicioISO: unknown, fimISO: unknown, usuario: string): Promise<Painel> {
  const p = await carregarParametros(pool);
  const hoje = paraData(new Date())!;
  const ini = paraData(inicioISO) || new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 30);
  const ultimoDia = paraData(fimISO) || hoje;
  const fim = new Date(ultimoDia.getFullYear(), ultimoDia.getMonth(), ultimoDia.getDate() + 1);
  const inicioFila = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 30);
  const ms = (d: Date | null) => (d instanceof Date && !isNaN(d.getTime()) ? d.getTime() : null);

  const [apoiosR, agendaR, manuaisR, equipe, sinc] = await Promise.all([
    pool.query(
      `SELECT * FROM apoios
        WHERE (criado_em >= $1 AND criado_em < $2)
           OR (status = $3 AND criado_em >= $4)
        ORDER BY criado_em`,
      [ini, fim, STATUS_APOIO.AGUARDANDO, inicioFila]
    ),
    pool.query('SELECT n2_email, inicio, fim FROM agenda_blocos WHERE inicio >= $1 AND inicio < $2 ORDER BY inicio', [ini, fim]),
    pool.query('SELECT * FROM tarefas WHERE data >= $1::date AND data < $2::date ORDER BY data, registrado_em', [chaveDia(ini), chaveDia(fim)]),
    listarEquipe(pool, p.capacidade),
    lerEstado<SincAgenda>(pool, 'ULTIMA_SINC_AGENDA')
  ]);
  const demo = (await lerEstado<boolean>(pool, 'DEMO')) === true;

  const apoios: ApoioPainel[] = apoiosR.rows.map(r => ({
    linha: r.id,
    id: r.id_interacao,
    url: r.url_conversa,
    n2: String(r.n2_email).trim().toLowerCase(),
    n2Nome: r.n2_nome,
    cliente: r.nome_cliente,
    solicitante: r.nome_agente,
    grupo: r.grupo,
    criado: r.criado_em.getTime(),
    status: (String(r.status).trim() || STATUS_APOIO.HISTORICO) as StatusApoio,
    respondido: ms(r.respondido_em),
    por: r.respondido_por,
    corrido: r.tempo_resposta_min,
    util: r.tempo_util_min,
    insatisfeito: r.insatisfeito === 'Sim',
    resumo: resumoApoio(r.mensagem)
  }));

  const agenda: BlocoAgenda[] = agendaR.rows.map(r => ({
    n2: String(r.n2_email).trim().toLowerCase(), ini: r.inicio.getTime(), fim: r.fim.getTime()
  }));

  const manuais: TarefaPainel[] = manuaisR.rows.map(r => ({
    id: r.id,
    dia: r.data,
    inicio: ms(r.inicio),
    nome: r.n2_nome,
    n2: String(r.n2_email).trim().toLowerCase(),
    categoria: r.categoria || 'Outro',
    descricao: r.descricao,
    duracao: Number(r.duracao_min) || 0,
    por: r.registrado_por
  }));

  return {
    geradoEm: Date.now(),
    params: {
      expInicio: p.expInicio, expFim: p.expFim, diasUteis: p.diasUteis, metaMin: p.metaMin,
      minPorApoio: p.minPorApoio, capacidade: p.capacidade, categorias: p.categorias
    },
    equipe,
    apoios,
    agenda,
    manuais,
    agendaSinc: sinc,
    usuario,
    demo
  };
}

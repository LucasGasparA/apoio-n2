import { pool, transacao, TRAVAS } from '../db';
import type { DadosTarefa } from '../../shared/tipos';
import { ErroUsuario, chaveDia, horaEmMin, idCurto, paraData } from '../util';
import { listarN2 } from './equipe';

export async function registrarTarefa(d: Partial<DadosTarefa>, usuario: string) {
  const n2 = (await listarN2(pool)).find(n => n.email === String(d.email || '').toLowerCase());
  if (!n2) throw new ErroUsuario('Escolha um N2 da lista.');

  const data = paraData(d.data);
  if (!data) throw new ErroUsuario('Informe a data da tarefa.');

  const duracao = Math.round(Number(d.duracao));
  if (!(duracao > 0 && duracao <= 720)) throw new ErroUsuario('Informe a duração em minutos, entre 1 e 720.');

  let inicio: Date | null = null;
  if (d.inicio) {
    const min = horaEmMin(d.inicio, null);
    if (min === null) throw new ErroUsuario('Informe o horário de início no formato HH:mm, ou deixe em branco.');
    inicio = new Date(data.getFullYear(), data.getMonth(), data.getDate(), 0, min);
  }

  const categoria = String(d.categoria || '').trim() || 'Outro';
  const descricao = String(d.descricao || '').trim().slice(0, 500);
  const id = idCurto();

  await transacao(c => c.query(
    `INSERT INTO tarefas (id, data, inicio, n2_nome, n2_email, time, categoria, descricao, duracao_min, registrado_em, registrado_por)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,now(),$10)`,
    [id, chaveDia(data), inicio, n2.nome, n2.email, n2.time, categoria, descricao, duracao, usuario]
  ), TRAVAS.ESCRITA);
  return { id, mensagem: 'Tarefa registrada.' };
}

export async function excluirTarefa(id: string): Promise<string> {
  const r = await pool.query('DELETE FROM tarefas WHERE id = $1', [String(id || '')]);
  if (!r.rowCount) throw new ErroUsuario('Esta tarefa não existe mais. Atualize o painel.');
  return 'Tarefa excluída.';
}

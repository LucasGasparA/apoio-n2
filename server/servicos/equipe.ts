import type { Db } from '../db';
import { transacao, TRAVAS } from '../db';
import type { DadosN2, MembroEquipe } from '../../shared/tipos';
import { ErroUsuario, primeiroNome } from '../util';
import { carregarParametros } from './parametros';

export interface N2 {
  email: string;
  nome: string;
  time: string;
  ativo: boolean;
  desde: number | null;
  capacidade: number;
  capacidadeSalva: number | '';
  apelido: string;       // efetivo (salvo ou primeiro nome, maiúsculo)
  apelidoSalvo: string;
}

interface LinhaN2 {
  email: string; nome: string; time: string; data_cadastro: Date | null;
  ativo: boolean; capacidade: number | null; apelido: string;
}

export async function listarN2(db: Db, capacidadePadrao?: number): Promise<N2[]> {
  const cap = capacidadePadrao ?? (await carregarParametros(db)).capacidade;
  const { rows } = await db.query<LinhaN2>('SELECT * FROM n2 ORDER BY id');
  return rows.map(r => ({
    email: r.email,
    nome: r.nome,
    time: r.time,
    ativo: r.ativo,
    desde: r.data_cadastro ? r.data_cadastro.getTime() : null,
    capacidade: r.capacidade || cap,
    capacidadeSalva: r.capacidade ?? '',
    apelido: r.apelido || primeiroNome(r.nome).toUpperCase(),
    apelidoSalvo: r.apelido
  }));
}

/** Lista da equipe para o painel. */
export async function listarEquipe(db: Db, capacidadePadrao?: number): Promise<MembroEquipe[]> {
  return (await listarN2(db, capacidadePadrao)).map(n => ({
    email: n.email, nome: n.nome, time: n.time, ativo: n.ativo, desde: n.desde,
    capacidade: n.capacidade, capacidadeSalva: n.capacidadeSalva, apelido: n.apelidoSalvo
  }));
}

export async function salvarN2(d: Partial<DadosN2>): Promise<string> {
  const nome = String(d.nome || '').trim();
  const time = String(d.time || '').trim();
  const email = String(d.email || '').trim().toLowerCase();
  const original = String(d.emailOriginal || '').trim().toLowerCase();
  const apelido = String(d.apelido || '').trim().toUpperCase();
  let cap: number | null = null;
  if (d.capacidade !== '' && d.capacidade !== null && d.capacidade !== undefined) {
    cap = Math.round(Number(d.capacidade));
    if (!(cap > 0 && cap <= 1440)) throw new ErroUsuario('A capacidade diária deve ficar entre 1 e 1440 minutos.');
  }
  if (!nome) throw new ErroUsuario('Informe o nome do N2.');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new ErroUsuario('Informe um e-mail válido.');

  return transacao(async c => {
    const alvo = original || email;
    const { rows: existentes } = await c.query<{ id: number }>('SELECT id FROM n2 WHERE email = $1', [alvo]);
    const existente = existentes[0];
    const { rows: conflitos } = await c.query<{ id: number }>('SELECT id FROM n2 WHERE email = $1', [email]);
    if (conflitos[0] && (!existente || conflitos[0].id !== existente.id)) {
      throw new ErroUsuario('Já existe um N2 cadastrado com este e-mail.');
    }
    if (existente) {
      await c.query('UPDATE n2 SET nome = $2, time = $3, email = $4, capacidade = $5, apelido = $6 WHERE id = $1',
        [existente.id, nome, time, email, cap, apelido]);
      return 'Cadastro atualizado.';
    }
    await c.query('INSERT INTO n2 (nome, time, email, data_cadastro, ativo, capacidade, apelido) VALUES ($1, $2, $3, now(), TRUE, $4, $5)',
      [nome, time, email, cap, apelido]);
    return 'N2 cadastrado.';
  }, TRAVAS.ESCRITA);
}

export async function alterarStatusN2(db: Db, email: string, ativo: boolean): Promise<string> {
  const r = await db.query('UPDATE n2 SET ativo = $2 WHERE email = $1', [String(email || '').toLowerCase(), !!ativo]);
  if (!r.rowCount) throw new ErroUsuario('Não encontrei este N2. Atualize o painel e tente de novo.');
  return ativo ? 'N2 reativado.' : 'N2 inativado.';
}

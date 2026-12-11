/**
 * Quem pode entrar no painel. Dois níveis:
 *   admin   – usa o painel e gerencia a seção Acessos;
 *   usuario – usa o painel, sem ver Acessos.
 * Os e-mails de AUTH_ADMINS são administradores fixos: entram sempre e não podem ser
 * removidos pela tela (evita que o painel fique sem ninguém para liberar acesso).
 */
import { config } from '../config';
import { pool, type Db } from '../db';
import { ErroUsuario } from '../util';
import type { Acesso, Papel } from '../../shared/tipos';

const PAPEIS: Papel[] = ['admin', 'usuario'];

function eFixo(email: string) {
  return config.adminsFixos.includes(email.toLowerCase());
}

/** Papel do e-mail, ou null se ele não estiver liberado. */
export async function papelDe(email: string, db: Db = pool): Promise<Papel | null> {
  const e = email.toLowerCase();
  if (eFixo(e)) return 'admin';
  const { rows } = await db.query<{ papel: Papel }>('SELECT papel FROM acessos WHERE email = $1', [e]);
  return rows[0]?.papel ?? null;
}

export async function listarAcessos(): Promise<Acesso[]> {
  const { rows } = await pool.query<{ email: string; papel: Papel; adicionado_por: string; adicionado_em: Date }>(
    'SELECT email, papel, adicionado_por, adicionado_em FROM acessos'
  );
  const lista = new Map<string, Acesso>();
  for (const r of rows) {
    lista.set(r.email, { email: r.email, papel: r.papel, fixo: false, adicionadoPor: r.adicionado_por, adicionadoEm: r.adicionado_em.getTime() });
  }
  for (const e of config.adminsFixos) {
    const atual = lista.get(e);
    lista.set(e, { email: e, papel: 'admin', fixo: true, adicionadoPor: atual?.adicionadoPor || '', adicionadoEm: atual?.adicionadoEm ?? null });
  }
  return [...lista.values()].sort((a, b) =>
    (a.papel === b.papel ? 0 : a.papel === 'admin' ? -1 : 1) || a.email.localeCompare(b.email));
}

export async function salvarAcesso(dados: { email?: unknown; papel?: unknown }, por: string): Promise<string> {
  const email = String(dados.email || '').trim().toLowerCase();
  const papel = String(dados.papel || '') as Papel;
  if (!/^[^\s@]+@[^\s@]+$/.test(email)) throw new ErroUsuario('Informe um e-mail válido.');
  const dominio = email.split('@')[1];
  if (config.dominiosPermitidos.length && !config.dominiosPermitidos.includes(dominio)) {
    throw new ErroUsuario(`Só é possível liberar contas @${config.dominiosPermitidos.join(', @')}.`);
  }
  if (!PAPEIS.includes(papel)) throw new ErroUsuario('Nível de acesso inválido.');
  if (eFixo(email) && papel !== 'admin') throw new ErroUsuario('Este administrador é fixo e não pode mudar de nível.');
  const { rowCount } = await pool.query(
    `INSERT INTO acessos (email, papel, adicionado_por) VALUES ($1, $2, $3)
     ON CONFLICT (email) DO UPDATE SET papel = EXCLUDED.papel
     WHERE acessos.papel IS DISTINCT FROM EXCLUDED.papel`,
    [email, papel, por]
  );
  return rowCount ? `Acesso salvo para ${email}.` : `${email} já tinha esse nível.`;
}

export async function removerAcesso(email: string, por: string): Promise<string> {
  const e = email.trim().toLowerCase();
  if (eFixo(e)) throw new ErroUsuario('Este administrador é fixo e não pode ser removido pela tela.');
  if (e === por.toLowerCase()) throw new ErroUsuario('Você não pode remover o seu próprio acesso.');
  const { rowCount } = await pool.query('DELETE FROM acessos WHERE email = $1', [e]);
  if (!rowCount) throw new ErroUsuario('Esse e-mail não estava na lista.', 404);
  return `Acesso de ${e} removido.`;
}

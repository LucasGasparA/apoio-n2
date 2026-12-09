import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config';
import { PARAMETROS_PADRAO } from './servicos/parametros';

// DATE -> 'aaaa-mm-dd' (sem conversão de fuso)
pg.types.setTypeParser(1082, v => v);
// BIGINT -> number (ids e contagens cabem com folga)
pg.types.setTypeParser(20, v => Number(v));

const ssl = /localhost|127\.0\.0\.1|\.railway\.internal/.test(config.databaseUrl) || process.env.PGSSL === 'false'
  ? false
  : { rejectUnauthorized: false };

export const pool = new pg.Pool({ connectionString: config.databaseUrl, ssl, max: 10 });

export type Db = pg.Pool | pg.PoolClient;

/** Executa fn numa transação. Com `trava`, serializa com outras transações que usem a mesma trava
 *  (equivalente ao LockService do Apps Script). */
export async function transacao<T>(fn: (c: pg.PoolClient) => Promise<T>, trava?: number): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    if (trava !== undefined) await c.query('SELECT pg_advisory_xact_lock($1)', [trava]);
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

/** Travas usadas no lugar do LockService. */
export const TRAVAS = { ESCRITA: 4201 } as const;

/** Aplica as migrações pendentes da pasta /migrations e garante os parâmetros padrão. */
export async function migrar(): Promise<void> {
  const dir = path.resolve(process.cwd(), 'migrations');
  const arquivos = fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort();
  await transacao(async c => {
    await c.query('SELECT pg_advisory_xact_lock(4200)');
    await c.query('CREATE TABLE IF NOT EXISTS schema_migrations (nome TEXT PRIMARY KEY, aplicada_em TIMESTAMPTZ NOT NULL DEFAULT now())');
    const { rows } = await c.query<{ nome: string }>('SELECT nome FROM schema_migrations');
    const feitas = new Set(rows.map(r => r.nome));
    for (const f of arquivos) {
      if (feitas.has(f)) continue;
      await c.query(fs.readFileSync(path.join(dir, f), 'utf8'));
      await c.query('INSERT INTO schema_migrations (nome) VALUES ($1)', [f]);
      console.log(`Migração aplicada: ${f}`);
    }
    for (const [chave, valor, descricao] of PARAMETROS_PADRAO) {
      await c.query('INSERT INTO parametros (chave, valor, descricao) VALUES ($1, $2, $3) ON CONFLICT (chave) DO NOTHING', [chave, valor, descricao]);
    }
  });
}

export async function lerEstado<T>(db: Db, chave: string): Promise<T | null> {
  const { rows } = await db.query('SELECT valor FROM estado WHERE chave = $1', [chave]);
  return rows.length ? (rows[0].valor as T) : null;
}

export async function gravarEstado(db: Db, chave: string, valor: unknown): Promise<void> {
  await db.query(
    'INSERT INTO estado (chave, valor) VALUES ($1, $2) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor',
    [chave, JSON.stringify(valor)]
  );
}

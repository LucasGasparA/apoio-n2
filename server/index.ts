import { config } from './config';
import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import cron from 'node-cron';
import { migrar, pool } from './db';
import { entrarComGoogle, exigirAdmin, exigirLogin, exigirPermissao, lerUsuario, sair } from './auth';
import { listarAcessos, removerAcesso, salvarAcesso } from './servicos/acessos';
import { getPainel } from './servicos/painel';
import { marcarApoioRespondido, processarWebhook } from './servicos/apoios';
import { agendaConfigurada, concluirConexaoAgenda, desconectarAgenda, sincronizarAgendaHoje, sincronizarUltimos30Dias, statusConexaoAgenda, urlConectarAgenda } from './servicos/agenda';
import jwt from 'jsonwebtoken';
import { excluirTarefa, registrarTarefa } from './servicos/tarefas';
import { alterarStatusN2, salvarN2 } from './servicos/equipe';
import { listarParametros, salvarParametro } from './servicos/parametros';
import { ErroUsuario } from './util';
import type { ConfigPublica } from '../shared/tipos';

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(cookieParser());

app.get('/api/saude', async (_req, res) => {
  await pool.query('SELECT 1');
  res.json({ ok: true });
});

/* ---------------- Webhook do Freshchat (Cloudflare Worker) ---------------- */
function tokenConfere(recebido: string): boolean {
  if (!config.webhookToken) return true;
  const a = Buffer.from(recebido), b = Buffer.from(config.webhookToken);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

app.post('/api/webhook/freshchat', express.text({ type: '*/*', limit: '2mb' }), async (req, res) => {
  res.type('text/plain');
  const token = String(req.query.token || req.get('x-webhook-token') || '');
  if (!tokenConfere(token)) { res.status(401).send('Erro: token inválido.'); return; }
  try {
    const corpo = JSON.parse(typeof req.body === 'string' && req.body ? req.body : '{}');
    const resultado = await processarWebhook(String(req.query.tipo || ''), corpo);
    res.send('Ok: ' + resultado);
  } catch (erro) {
    console.error('Webhook Freshchat:', erro);
    res.status(500).send('Erro: ' + (erro instanceof Error ? erro.message : String(erro)));
  }
});

/* ---------------- Login ---------------- */
app.use('/api', express.json({ limit: '1mb' }));

app.get('/api/config', (_req, res) => {
  const c: ConfigPublica = { googleClientId: config.googleClientId || null, authDesativada: config.authDesativada };
  res.json(c);
});
app.post('/api/auth/google', async (req, res) => {
  res.json(await entrarComGoogle(String(req.body?.credential || ''), res));
});
app.post('/api/auth/sair', (_req, res) => { sair(res); res.json({ ok: true }); });
app.get('/api/auth/eu', async (req, res) => {
  const u = await lerUsuario(req);
  if (!u) { res.status(401).json({ erro: 'Não autenticado.' }); return; }
  res.json(u);
});

/* ---------------- Painel ---------------- */
const api = express.Router();
api.use(exigirLogin);

api.get('/painel', async (req, res) => {
  res.json(await getPainel(req.query.inicio, req.query.fim, req.usuario!.email));
});

api.post('/agenda/sincronizar', async (req, res) => {
  res.json(req.query.dias === '30' ? await sincronizarUltimos30Dias() : await sincronizarAgendaHoje());
});

api.post('/apoios/:id/responder', exigirPermissao, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) throw new ErroUsuario('Apoio inválido.');
  res.json({ mensagem: await marcarApoioRespondido(id, req.usuario!.email) });
});

api.post('/tarefas', exigirPermissao, async (req, res) => {
  res.json(await registrarTarefa(req.body || {}, req.usuario!.email));
});
api.delete('/tarefas/:id', exigirPermissao, async (req, res) => {
  res.json({ mensagem: await excluirTarefa(String(req.params.id)) });
});

api.post('/equipe', exigirPermissao, async (req, res) => {
  res.json({ mensagem: await salvarN2(req.body || {}) });
});
api.post('/equipe/status', exigirPermissao, async (req, res) => {
  res.json({ mensagem: await alterarStatusN2(pool, String(req.body?.email || ''), !!req.body?.ativo) });
});

api.get('/parametros', async (_req, res) => {
  res.json(await listarParametros(pool));
});
api.put('/parametros', exigirPermissao, async (req, res) => {
  await salvarParametro(pool, String(req.body?.chave || ''), String(req.body?.valor ?? ''));
  res.json({ mensagem: 'Parâmetro salvo.' });
});

api.get('/acessos', exigirAdmin, async (_req, res) => {
  res.json(await listarAcessos());
});
api.post('/acessos', exigirAdmin, async (req, res) => {
  res.json({ mensagem: await salvarAcesso(req.body || {}, req.usuario!.email) });
});
api.delete('/acessos/:email', exigirAdmin, async (req, res) => {
  res.json({ mensagem: await removerAcesso(String(req.params.email), req.usuario!.email) });
});

/* Agenda do Google conectada por um administrador */
const retornoAgenda = (req: Request) => `${req.protocol}://${req.get('host')}/api/agenda/google/retorno`;
api.get('/agenda/google', exigirAdmin, async (_req, res) => {
  res.json(await statusConexaoAgenda());
});
api.get('/agenda/google/conectar', exigirAdmin, (req, res) => {
  const nonce = crypto.randomBytes(16).toString('hex');
  const estado = jwt.sign({ e: req.usuario!.email, n: nonce }, config.sessaoSegredo, { expiresIn: '10m' });
  res.cookie('agenda_nonce', nonce, { httpOnly: true, sameSite: 'lax', secure: config.producao, maxAge: 10 * 60 * 1000, path: '/api/agenda/google' });
  res.redirect(urlConectarAgenda(retornoAgenda(req), estado, req.usuario!.email));
});
api.get('/agenda/google/retorno', exigirAdmin, async (req, res) => {
  const voltar = (q: string) => { res.clearCookie('agenda_nonce', { path: '/api/agenda/google' }); res.redirect('/?' + q + '#acessos'); };
  if (req.query.error) { voltar('agenda=cancelada'); return; }
  try {
    const e = jwt.verify(String(req.query.state || ''), config.sessaoSegredo) as { e: string; n: string };
    if (e.e !== req.usuario!.email || e.n !== req.cookies?.agenda_nonce) throw new ErroUsuario('Pedido de conexão inválido. Tente de novo.');
    await concluirConexaoAgenda(String(req.query.code || ''), retornoAgenda(req));
    voltar('agenda=ok');
  } catch (erro) {
    console.error('Conectar agenda:', erro);
    voltar('agenda=erro&msg=' + encodeURIComponent(erro instanceof ErroUsuario ? erro.message : 'Não foi possível conectar a agenda.'));
  }
});
api.post('/agenda/google/desconectar', exigirAdmin, async (_req, res) => {
  res.json({ mensagem: await desconectarAgenda() });
});

app.use('/api', api);
app.use('/api', (_req, res) => { res.status(404).json({ erro: 'Rota não encontrada.' }); });

/* ---------------- Front-end (build do Vite) ---------------- */
const web = path.resolve(process.cwd(), 'dist/web');
if (fs.existsSync(web)) {
  app.use(express.static(web, { index: false, maxAge: '1h' }));
  app.get(/^(?!\/api\/).*/, (_req, res) => { res.sendFile(path.join(web, 'index.html')); });
}

app.use((erro: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (erro instanceof ErroUsuario) { res.status(erro.status).json({ erro: erro.message }); return; }
  console.error(erro);
  res.status(500).json({ erro: erro instanceof Error ? erro.message : 'Algo deu errado.' });
});

/* ---------------- Início ---------------- */
async function iniciar() {
  if (!config.databaseUrl) throw new Error('Defina DATABASE_URL.');
  await migrar();
  app.listen(config.porta, () => console.log(`Carga N2 ouvindo na porta ${config.porta} (fuso ${process.env.TZ})`));

  if (config.agendaAutomatica && agendaConfigurada()) {
    cron.schedule('0 * * * *', async () => {
      try {
        const r = await sincronizarAgendaHoje();
        console.log(`Agenda sincronizada: ${r.blocos} blocos, ${Object.keys(r.erros).length} falhas.`);
      } catch (e) {
        console.error('Falha ao sincronizar agenda:', e);
      }
    }, { timezone: process.env.TZ });
    console.log('Leitura automática da agenda: de hora em hora.');
  }
}

iniciar().catch(e => { console.error(e); process.exit(1); });

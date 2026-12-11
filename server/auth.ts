/**
 * Login com a conta Google (substitui o Session.getActiveUser do Apps Script).
 * O navegador recebe um ID token do Google, o servidor confere e grava um cookie de sessão assinado.
 */
import type { NextFunction, Request, Response } from 'express';
import { OAuth2Client } from 'google-auth-library';
import jwt from 'jsonwebtoken';
import { config } from './config';
import { pool } from './db';
import { carregarParametros } from './servicos/parametros';
import { papelDe } from './servicos/acessos';
import { ErroUsuario } from './util';
import type { Usuario } from '../shared/tipos';

const COOKIE = 'carga_n2_sessao';
const DURACAO_DIAS = 7;
const google = new OAuth2Client();

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request { usuario?: Usuario; }
  }
}

function dominioPermitido(email: string): boolean {
  const dominio = email.split('@')[1] || '';
  return config.dominiosPermitidos.length === 0 || config.dominiosPermitidos.includes(dominio);
}

export async function entrarComGoogle(credential: string, res: Response): Promise<Usuario> {
  if (!config.googleClientId) throw new ErroUsuario('Login não configurado: defina GOOGLE_CLIENT_ID no servidor.', 500);
  let payload;
  try {
    const ticket = await google.verifyIdToken({ idToken: credential, audience: config.googleClientId });
    payload = ticket.getPayload();
  } catch {
    throw new ErroUsuario('Não foi possível confirmar o login com o Google. Tente de novo.', 401);
  }
  const email = String(payload?.email || '').toLowerCase();
  if (!email || !payload?.email_verified) throw new ErroUsuario('Conta Google sem e-mail verificado.', 401);
  if (!dominioPermitido(email)) {
    throw new ErroUsuario(`Acesso permitido apenas para contas @${config.dominiosPermitidos.join(', @')}.`, 403);
  }
  const papel = await papelDe(email);
  if (!papel) throw new ErroUsuario('Sua conta não está liberada para este painel. Peça acesso a um administrador.', 403);
  const usuario: Usuario = { email, nome: payload?.name || email, foto: payload?.picture };
  const token = jwt.sign(usuario, config.sessaoSegredo, { expiresIn: `${DURACAO_DIAS}d` });
  res.cookie(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: config.producao, maxAge: DURACAO_DIAS * 864e5, path: '/'
  });
  return { ...usuario, papel };
}

export function sair(res: Response) {
  res.clearCookie(COOKIE, { path: '/' });
}

/** Lê a sessão e confere o nível no banco a cada requisição: quem sai da lista perde o acesso na hora. */
export async function lerUsuario(req: Request): Promise<Usuario | null> {
  if (config.authDesativada) return { email: config.usuarioDev, nome: 'Desenvolvimento', papel: 'admin' };
  const token = req.cookies?.[COOKIE];
  if (!token) return null;
  let u: Usuario;
  try {
    u = jwt.verify(token, config.sessaoSegredo) as Usuario;
  } catch {
    return null;
  }
  const papel = await papelDe(u.email);
  if (!papel) return null;
  return { email: u.email, nome: u.nome, foto: u.foto, papel };
}

/** Toda rota da API (menos login e webhook) exige sessão. */
export async function exigirLogin(req: Request, res: Response, next: NextFunction) {
  const u = await lerUsuario(req);
  if (!u) { res.status(401).json({ erro: 'Sessão expirada ou acesso removido. Entre novamente.' }); return; }
  req.usuario = u;
  next();
}

/** Só administradores (seção Acessos). */
export function exigirAdmin(req: Request, _res: Response, next: NextFunction) {
  if (req.usuario?.papel !== 'admin') throw new ErroUsuario('Somente administradores podem gerenciar acessos.', 403);
  next();
}

/** Parâmetro "Restringir edição ao domínio": só contas do domínio alteram dados. */
export async function exigirPermissao(req: Request, _res: Response, next: NextFunction) {
  const p = await carregarParametros(pool);
  if (p.restringir) {
    const email = (req.usuario?.email || '').toLowerCase();
    if (!email || !email.endsWith('@' + p.dominio)) {
      throw new ErroUsuario('Somente contas @' + p.dominio + ' podem alterar dados neste painel.', 403);
    }
  }
  next();
}

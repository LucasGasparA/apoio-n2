import type { Acesso, Papel, ConfigPublica, DadosN2, DadosTarefa, Painel, Usuario, ConexaoAgenda } from '../../shared/tipos';

export class ErroApi extends Error {
  constructor(mensagem: string, public status: number) { super(mensagem); }
}

/** Chamado quando a sessão expira, para o App voltar à tela de login. */
export let aoExpirar: () => void = () => {};
export function definirAoExpirar(f: () => void) { aoExpirar = f; }

async function chamar<T>(metodo: string, url: string, corpo?: unknown): Promise<T> {
  const r = await fetch(url, {
    method: metodo,
    headers: corpo !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
    credentials: 'same-origin'
  });
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && !url.startsWith('/api/auth')) aoExpirar();
    throw new ErroApi(dados.erro || `Erro ${r.status}`, r.status);
  }
  return dados as T;
}

export const api = {
  config: () => chamar<ConfigPublica>('GET', '/api/config'),
  eu: () => chamar<Usuario>('GET', '/api/auth/eu'),
  entrar: (credential: string) => chamar<Usuario>('POST', '/api/auth/google', { credential }),
  sair: () => chamar<{ ok: true }>('POST', '/api/auth/sair'),

  painel: (inicio: string, fim: string) => chamar<Painel>('GET', `/api/painel?inicio=${inicio}&fim=${fim}`),
  sincronizarAgenda: (dias30 = false) => chamar<{ blocos: number; erros: Record<string, string> }>('POST', `/api/agenda/sincronizar${dias30 ? '?dias=30' : ''}`),
  responderApoio: (id: number) => chamar<{ mensagem: string }>('POST', `/api/apoios/${id}/responder`),
  registrarTarefa: (d: DadosTarefa) => chamar<{ id: string; mensagem: string }>('POST', '/api/tarefas', d),
  excluirTarefa: (id: string) => chamar<{ mensagem: string }>('DELETE', `/api/tarefas/${encodeURIComponent(id)}`),
  salvarN2: (d: DadosN2) => chamar<{ mensagem: string }>('POST', '/api/equipe', d),
  statusN2: (email: string, ativo: boolean) => chamar<{ mensagem: string }>('POST', '/api/equipe/status', { email, ativo }),
  parametros: () => chamar<{ chave: string; valor: string; descricao: string }[]>('GET', '/api/parametros'),
  salvarParametro: (chave: string, valor: string) => chamar<{ mensagem: string }>('PUT', '/api/parametros', { chave, valor }),
  acessos: () => chamar<Acesso[]>('GET', '/api/acessos'),
  conexaoAgenda: () => chamar<ConexaoAgenda>('GET', '/api/agenda/google'),
  desconectarAgenda: () => chamar<{ mensagem: string }>('POST', '/api/agenda/google/desconectar'),
  salvarAcesso: (email: string, papel: Papel) => chamar<{ mensagem: string }>('POST', '/api/acessos', { email, papel }),
  removerAcesso: (email: string) => chamar<{ mensagem: string }>('DELETE', `/api/acessos/${encodeURIComponent(email)}`)
};

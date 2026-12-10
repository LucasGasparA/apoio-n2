import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import type { Usuario } from '../../shared/tipos';
import { mensagemErro } from './util';

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (o: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: string }) => void;
          renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
        };
      };
    };
  }
}

function carregarGis(): Promise<void> {
  if (window.google?.accounts) return Promise.resolve();
  return new Promise((ok, falha) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => ok();
    s.onerror = () => falha(new Error('Não foi possível carregar o login do Google.'));
    document.head.appendChild(s);
  });
}

export function Login({ clientId, onEntrar, erroInicial }: { clientId: string | null; onEntrar: (u: Usuario) => void; erroInicial?: string }) {
  const botao = useRef<HTMLDivElement>(null);
  const [erro, setErro] = useState(erroInicial || '');

  useEffect(() => {
    if (!clientId) { setErro('Login não configurado: defina GOOGLE_CLIENT_ID no servidor.'); return; }
    carregarGis().then(() => {
      window.google!.accounts.id.initialize({
        client_id: clientId,
        callback: async ({ credential }) => {
          setErro('');
          try { onEntrar(await api.entrar(credential)); } catch (e) { setErro(mensagemErro(e)); }
        }
      });
      window.google!.accounts.id.renderButton(botao.current!, { theme: 'outline', size: 'large', shape: 'pill', text: 'signin_with', locale: 'pt-BR' });
    }).catch(e => setErro(mensagemErro(e)));
  }, [clientId]);

  return (
    <div className="login">
      <div className="login-card">
        <div className="marca">
          <span className="marca-lockup"><img className="marca-logo" src="/logo-marca.png" alt="" aria-hidden="true" /><img className="marca-next" src="/logo-next.png" alt="Next" /></span>
          <div className="marca-texto" style={{ textAlign: 'left' }}><strong>Carga N2</strong><span>Gestão de carga do suporte</span></div>
        </div>
        <p>Entre com a sua conta Google corporativa para acessar o painel.</p>
        <div ref={botao} />
        {erro && <p className="login-erro">{erro}</p>}
      </div>
    </div>
  );
}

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
      window.google!.accounts.id.renderButton(botao.current!, { theme: document.documentElement.dataset.tema === 'escuro' ? 'filled_black' : 'outline', size: 'large', shape: 'pill', text: 'signin_with', locale: 'pt-BR', width: 400 });
    }).catch(e => setErro(mensagemErro(e)));
  }, [clientId]);

  return (
    <div className="login">
      <div className="login-moldura">
        <span className="login-lockup" role="img" aria-label="Next Fit">
          <img src="/logo-marca.png" alt="" /><img src="/logo-next.png" alt="" />
        </span>
        <main className="login-card">
          <h1>Bem-vindo(a) de volta</h1>
          <p>Acesse o Carga N2 com a sua conta Google da Next Fit.</p>
          <div className="login-botao" ref={botao} />
          {erro && <p className="login-erro" role="alert">{erro}</p>}
        </main>
        <p className="login-ajuda">Sem acesso? Peça a um administrador do painel.</p>
        <p className="login-copy">© {new Date().getFullYear()} Next Fit · Carga N2</p>
      </div>
    </div>
  );
}

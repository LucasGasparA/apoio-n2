import { useEffect, useState } from 'react';
import { useCtx } from '../contexto';
import { api } from '../api';
import { Icone } from '../componentes/Icone';
import { Select } from '../componentes/Select';
import { mensagemErro } from '../util';
import type { Acesso, Papel } from '../../../shared/tipos';

const NIVEIS = [
  { value: 'usuario', label: 'Usuário' },
  { value: 'admin', label: 'Administrador' }
];

/** Quem pode entrar no painel. Só administradores veem esta seção. */
export function VistaAcessos({ ativa, eu }: { ativa: boolean; eu: string }) {
  const { avisar } = useCtx();
  const [lista, setLista] = useState<Acesso[] | null>(null);
  const [email, setEmail] = useState('');
  const [papel, setPapel] = useState<Papel>('usuario');
  const [ocupado, setOcupado] = useState('');

  const carregar = () => api.acessos().then(setLista).catch(e => avisar(mensagemErro(e), true));
  useEffect(() => { if (ativa) carregar(); }, [ativa]);

  // Volta do Google depois de conectar a agenda: /?agenda=ok#acessos
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const r = q.get('agenda');
    if (!r) return;
    if (r === 'ok') avisar('Agenda conectada. Clique em “Ler agenda agora” no topo para atualizar.');
    else if (r === 'cancelada') avisar('Conexão da agenda cancelada.', true);
    else avisar(q.get('msg') || 'Não foi possível conectar a agenda.', true);
    history.replaceState(null, '', location.pathname + location.hash);
  }, []);


  const executar = async (chave: string, f: () => Promise<{ mensagem: string }>) => {
    setOcupado(chave);
    try {
      avisar((await f()).mensagem);
      await carregar();
      return true;
    } catch (e) {
      avisar(mensagemErro(e), true);
      return false;
    } finally {
      setOcupado('');
    }
  };

  const adicionar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    let e = email.trim().toLowerCase();
    if (!e) return;
    if (!e.includes('@')) e += '@nextfit.com.br';
    if (await executar('novo', () => api.salvarAcesso(e, papel))) { setEmail(''); setPapel('usuario'); }
  };

  return (
    <section className={`vista${ativa ? ' ativa' : ''}`} aria-labelledby="ac-titulo">
      <header className="cab">
        <div>
          <h1 id="ac-titulo">Acessos e permissões</h1>
        </div>
      </header>


      <form className="painel acesso-novo" onSubmit={adicionar}>
        <label className="busca">
          <Icone nome="plus" />
          <input type="text" placeholder="nome.sobrenome ou e-mail completo" aria-label="E-mail para liberar" autoComplete="off"
            value={email} onChange={ev => setEmail(ev.target.value)} />
        </label>
        <Select value={papel} opcoes={NIVEIS} onChange={v => setPapel(v as Papel)} ariaLabel="Nível de acesso" compacto />
        <button className="btn primario" type="submit" disabled={!email.trim() || ocupado === 'novo'}>
          {ocupado === 'novo' ? 'Liberando…' : 'Liberar acesso'}
        </button>
      </form>

      <div className="painel tabela">
        <div className="tabela-rolagem">
          <table className="tab-param tab-acessos">
            <thead><tr><th>Pessoa</th><th>Nível</th><th></th></tr></thead>
            <tbody>
              {!lista ? <tr><td className="vazio" colSpan={3}>Carregando…</td></tr>
                : !lista.length ? <tr><td className="vazio" colSpan={3}>Ninguém liberado ainda.</td></tr>
                : lista.map(a => (
                  <tr key={a.email}>
                    <td>
                      {a.email}{a.email === eu && <span className="t-suave"> · você</span>}
                      {a.fixo && <span className="t-suave" data-tip="Definido na variável AUTH_ADMINS do servidor. Não sai pela tela."> · fixo</span>}
                    </td>
                    <td>
                      {a.fixo ? 'Administrador' : (
                        <Select value={a.papel} opcoes={NIVEIS} compacto ariaLabel={`Nível de ${a.email}`}
                          onChange={v => { if (v !== a.papel) executar(a.email, () => api.salvarAcesso(a.email, v as Papel)); }} />
                      )}
                    </td>
                    <td>
                      {!a.fixo && a.email !== eu && (
                        <button className="btn" type="button" disabled={ocupado === a.email}
                          onClick={() => executar(a.email, () => api.removerAcesso(a.email))}>Remover</button>
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

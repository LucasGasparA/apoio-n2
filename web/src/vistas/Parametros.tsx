import { useEffect, useState } from 'react';
import { useCtx } from '../contexto';
import { api } from '../api';
import { Icone } from '../componentes/Icone';
import { mensagemErro } from '../util';

interface Param { chave: string; valor: string; descricao: string; }

/** Substitui a aba "Parametros" da planilha. */
export function VistaParametros({ ativa }: { ativa: boolean }) {
  const { avisar, recarregar } = useCtx();
  const [lista, setLista] = useState<Param[] | null>(null);
  const [editados, setEditados] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState('');
  const [lendo, setLendo] = useState(false);

  useEffect(() => {
    if (!ativa) return;
    api.parametros().then(l => { setLista(l); setEditados({}); }).catch(e => avisar(mensagemErro(e), true));
  }, [ativa]);

  const salvar = async (p: Param) => {
    setSalvando(p.chave);
    try {
      const valor = editados[p.chave];
      avisar((await api.salvarParametro(p.chave, valor)).mensagem);
      setLista(l => l!.map(x => (x.chave === p.chave ? { ...x, valor: valor.trim() } : x)));
      setEditados(e => { const n = { ...e }; delete n[p.chave]; return n; });
      await recarregar();
    } catch (e) {
      avisar(mensagemErro(e), true);
    } finally {
      setSalvando('');
    }
  };

  const ler30 = async () => {
    setLendo(true);
    try {
      const r = await api.sincronizarAgenda(true);
      const falhas = Object.keys(r.erros || {}).length;
      await recarregar();
      avisar(falhas ? `Histórico lido, mas ${falhas === 1 ? '1 agenda falhou' : `${falhas} agendas falharam`}.` : `Histórico dos últimos 30 dias lido (${r.blocos} blocos).`, falhas > 0);
    } catch (e) {
      avisar(mensagemErro(e), true);
    } finally {
      setLendo(false);
    }
  };

  return (
    <section className={`vista${ativa ? ' ativa' : ''}`} aria-labelledby="par-titulo">
      <header className="cab">
        <div>
          <p className="sobre">Configuração</p>
          <h1 id="par-titulo">Parâmetros</h1>
          <p className="cab-sub">Expediente, meta de resposta e opções do painel.</p>
        </div>
        <button className="btn grande" type="button" disabled={lendo} onClick={ler30}>
          <Icone nome="refresh" />{lendo ? 'Lendo…' : 'Ler agenda dos últimos 30 dias'}
        </button>
      </header>
      <div className="painel tabela">
        <div className="tabela-rolagem">
          <table className="tab-param">
            <thead><tr><th>Parâmetro</th><th>Valor</th><th></th></tr></thead>
            <tbody>
              {!lista ? <tr><td className="vazio" colSpan={3}>Carregando…</td></tr> : lista.map(p => {
                const valor = editados[p.chave] ?? p.valor;
                const mudou = editados[p.chave] !== undefined && editados[p.chave] !== p.valor;
                return (
                  <tr key={p.chave}>
                    <td>{p.chave}</td>
                    <td>
                      <input value={valor} aria-label={p.chave}
                        onChange={ev => setEditados(e => ({ ...e, [p.chave]: ev.target.value }))}
                        onKeyDown={ev => { if (ev.key === 'Enter' && mudou) salvar(p); }} />
                      <small>{p.descricao}</small>
                    </td>
                    <td>
                      <button className="btn primario" type="button" disabled={!mudou || salvando === p.chave} onClick={() => salvar(p)}>
                        {salvando === p.chave ? 'Salvando…' : 'Salvar'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

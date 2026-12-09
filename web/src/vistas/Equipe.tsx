import { useEffect, useRef, useState } from 'react';
import { useCtx } from '../contexto';
import { apelidoDe } from '../dados';
import { Pessoa } from '../componentes/Comuns';
import { Icone } from '../componentes/Icone';
import { api } from '../api';
import { fmtMin, mensagemErro, normalizar } from '../util';

export function VistaEquipe({ ativa }: { ativa: boolean }) {
  const { dados: D, abrirN2, avisar, recarregar } = useCtx();
  const [aba, setAba] = useState<'ativos' | 'inativos'>('ativos');
  const [busca, setBusca] = useState('');
  const [menu, setMenu] = useState<{ email: string; top: number; left: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const ativos = D.equipe.filter(n => n.ativo), inativos = D.equipe.filter(n => !n.ativo);
  const capTotal = ativos.reduce((s, n) => s + n.capacidade, 0);
  const termo = normalizar(busca);
  const lista = (aba === 'ativos' ? ativos : inativos)
    .filter(n => !termo || normalizar([n.nome, n.time, n.email, apelidoDe(n)].join(' ')).includes(termo))
    .sort((a, b) => a.nome.localeCompare(b.nome));

  let vazio: React.ReactNode = null;
  if (!D.equipe.length) vazio = <>Ninguém cadastrado ainda.<br /><button className="btn" type="button" onClick={() => abrirN2('')}><Icone nome="plus" />Adicionar N2</button></>;
  else if (!lista.length) vazio = termo ? 'Nenhum N2 encontrado para esta busca.' : aba === 'ativos' ? 'Nenhum N2 ativo.' : 'Nenhum N2 inativo.';

  const erros = D.bruto.agendaSinc ? Object.entries(D.bruto.agendaSinc.erros || {}) : [];

  // menu de ações: fecha com clique fora, rolagem ou Esc
  useEffect(() => {
    if (!menu) return;
    menuRef.current?.querySelector('button')?.focus();
    const fechar = (ev: Event) => {
      const t = ev.target as Element;
      if (ev.type === 'mousedown' && (menuRef.current?.contains(t) || t.closest?.('[data-mais]'))) return;
      setMenu(null);
    };
    const tecla = (ev: KeyboardEvent) => { if (ev.key === 'Escape') setMenu(null); };
    document.addEventListener('mousedown', fechar);
    addEventListener('scroll', fechar, true);
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('mousedown', fechar);
      removeEventListener('scroll', fechar, true);
      document.removeEventListener('keydown', tecla);
    };
  }, [menu]);

  const abrirMenu = (email: string, botao: HTMLElement) => {
    if (menu?.email === email) { setMenu(null); return; }
    const r = botao.getBoundingClientRect();
    setMenu({ email, top: Math.min(innerHeight - 50, r.bottom + 6), left: Math.max(8, r.right - 170) });
  };

  const alterarStatus = async (email: string, ativo: boolean) => {
    setMenu(null);
    try {
      avisar((await api.statusN2(email, ativo)).mensagem);
      await recarregar();
    } catch (e) { avisar(mensagemErro(e), true); }
  };

  const nMenu = menu ? D.porEmail[menu.email] : null;

  return (
    <section className={`vista${ativa ? ' ativa' : ''}`} aria-labelledby="eq-titulo">
      <header className="cab">
        <div>
          <p className="sobre">Cadastro</p>
          <h1 id="eq-titulo">Equipe N2</h1>
          <p className="cab-sub">{ativos.length
            ? `${ativos.length} N2 ${ativos.length === 1 ? 'ativo' : 'ativos'} · capacidade total de ${fmtMin(capTotal)} por dia`
            : 'Nenhum N2 ativo'}</p>
        </div>
        <button className="btn claro grande" type="button" onClick={() => abrirN2('')}><Icone nome="plus" />Adicionar N2</button>
      </header>

      <div className="painel tabela">
        <div className="equipe-barra">
          <div className="seg" role="tablist" aria-label="Situação">
            <button type="button" role="tab" aria-selected={aba === 'ativos'} onClick={() => setAba('ativos')}>Ativos · {ativos.length}</button>
            <button type="button" role="tab" aria-selected={aba === 'inativos'} onClick={() => setAba('inativos')}>Inativos · {inativos.length}</button>
          </div>
          <label className="busca">
            <Icone nome="search" />
            <input type="search" placeholder="Buscar por nome, time ou e-mail" aria-label="Buscar N2" autoComplete="off"
              value={busca} onChange={ev => setBusca(ev.target.value)} />
          </label>
        </div>
        <div className="tabela-rolagem">
          <table className="tab-equipe">
            {vazio ? <tbody><tr><td className="vazio">{vazio}</td></tr></tbody> : (
              <>
                <thead><tr><th>N2</th><th>Time</th><th>Apelido nos apoios</th><th>Capacidade</th><th>Situação</th><th>Ações</th></tr></thead>
                <tbody>
                  {lista.map(n => (
                    <tr key={n.email}>
                      <td><Pessoa chave={n.email} sub={n.email} /></td>
                      <td>{n.time ? <span className={`tag-time cor-${D.corTime(n.time)}`}>{n.time}</span> : <span className="t-suave">—</span>}</td>
                      <td><span className="tag-apoio">@APOIO {apelidoDe(n)}</span></td>
                      <td className="cap-cel"><strong>{fmtMin(n.capacidade)}/dia</strong><small>{n.capacidadeSalva === '' ? 'padrão' : 'personalizada'}</small></td>
                      <td><span className={`situacao ${n.ativo ? '' : 'inativo'}`}>{n.ativo ? 'Ativo' : 'Inativo'}</span></td>
                      <td>
                        <span className="acoes-linha">
                          <button className="btn" type="button" onClick={() => abrirN2(n.email)}><Icone nome="pencil" />Editar</button>
                          <button className="btn icone" type="button" style={{ height: 36, width: 36 }} data-mais={n.email}
                            aria-haspopup="menu" aria-label={`Mais ações para ${n.nome}`}
                            onClick={ev => abrirMenu(n.email, ev.currentTarget)}><Icone nome="more" /></button>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </>
            )}
          </table>
        </div>
      </div>

      <div className="info-cards">
        <div className="painel info-card">
          <span className="info-icone"><Icone nome="at" /></span>
          <div>
            <h3>Como os apoios são reconhecidos</h3>
            <p>Cada apoio que menciona <code>@APOIO</code> seguido do apelido é atribuído ao N2. Sem apelido, vale o primeiro nome.</p>
          </div>
        </div>
        <div className="painel info-card">
          <span className="info-icone verde"><Icone nome="calendar" /></span>
          <div>
            <h3>Leitura da agenda</h3>
            <p>A agenda de cada N2 é lida pelo e-mail cadastrado, de hora em hora. O status fica sempre visível no rodapé do menu lateral.</p>
            {erros.length > 0 && (
              <ul>{erros.map(([e, r]) => <li key={e}>{D.nomeDe(e)}: {r}. Peça para compartilhar a agenda com a conta de serviço do painel, ao menos com “ver livre/ocupado”.</li>)}</ul>
            )}
          </div>
        </div>
      </div>

      {menu && nMenu && (
        <div className="menu" role="menu" ref={menuRef} style={{ top: menu.top, left: menu.left }}>
          <button type="button" role="menuitem" className={nMenu.ativo ? 'perigo' : ''} onClick={() => alterarStatus(nMenu.email, !nMenu.ativo)}>
            {nMenu.ativo ? 'Inativar N2' : 'Reativar N2'}
          </button>
        </div>
      )}
    </section>
  );
}

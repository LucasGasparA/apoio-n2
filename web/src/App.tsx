import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, definirAoExpirar } from './api';
import { Dados } from './dados';
import { Contexto, type Ctx, type Vista } from './contexto';
import { Login } from './Login';
import { Icone } from './componentes/Icone';
import { Dica } from './componentes/Dica';
import { GavetaN2 } from './componentes/GavetaN2';
import { GavetaTarefa } from './componentes/GavetaTarefa';
import { ModalApoio } from './componentes/ModalApoio';
import { VistaDia } from './vistas/Dia';
import { VistaPeriodo } from './vistas/Periodo';
import { VistaEquipe } from './vistas/Equipe';
import { VistaParametros } from './vistas/Parametros';
import type { ConfigPublica, Usuario } from '../../shared/tipos';
import { ddmm, hhmm, hojeISO, iniciais, mensagemErro, somaDias } from './util';

export function App() {
  const [cfg, setCfg] = useState<ConfigPublica | null>(null);
  const [usuario, setUsuario] = useState<Usuario | null | undefined>(undefined);
  const [erroLogin, setErroLogin] = useState('');

  useEffect(() => {
    api.config().then(setCfg).catch(() => setCfg({ googleClientId: null, authDesativada: false }));
    api.eu().then(setUsuario).catch(() => setUsuario(null));
    definirAoExpirar(() => { setErroLogin('Sua sessão expirou. Entre novamente.'); setUsuario(null); });
  }, []);

  if (usuario === undefined || !cfg) return <div className="progresso" />;
  if (!usuario) return <Login clientId={cfg.googleClientId} onEntrar={u => { setErroLogin(''); setUsuario(u); }} erroInicial={erroLogin} />;
  return <Painel usuario={usuario} podeSair={!cfg.authDesativada} onSair={() => setUsuario(null)} />;
}

function Painel({ usuario, podeSair, onSair }: { usuario: Usuario; podeSair: boolean; onSair: () => void }) {
  const [dados, setDados] = useState<Dados | null>(null);
  const [carregando, setCarregando] = useState(0);
  const [vista, setVista] = useState<Vista>('dia');
  const [dia, setDia] = useState(hojeISO());
  const [diaN2, setDiaN2] = useState('');
  const [apoioAberto, setApoioAberto] = useState<number | null>(null);
  const [tarefaAberta, setTarefaAberta] = useState(false);
  const [n2Editando, setN2Editando] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ texto: string; erro: boolean; visivel: boolean }>({ texto: '', erro: false, visivel: false });
  const [lendoAgenda, setLendoAgenda] = useState(false);
  const faixa = useRef<[string, string] | null>(null);
  const dadosRef = useRef<Dados | null>(null);
  const timerAviso = useRef<ReturnType<typeof setTimeout>>(undefined);

  const avisar = useCallback((texto: string, erro = false) => {
    setAviso({ texto, erro, visivel: true });
    clearTimeout(timerAviso.current);
    timerAviso.current = setTimeout(() => setAviso(a => ({ ...a, visivel: false })), erro ? 6000 : 3200);
  }, []);

  const carregar = useCallback(async (ini: string, fim: string, forcar = false): Promise<Dados> => {
    const hoje = hojeISO();
    const minimo = somaDias(hoje, -30);
    const f = faixa.current;
    if (!forcar && f && dadosRef.current && ini >= f[0] && fim <= f[1]) return dadosRef.current;
    const pedido: [string, string] = [ini < minimo ? ini : minimo, fim > hoje ? fim : hoje];
    if (f) {
      if (f[0] < pedido[0]) pedido[0] = f[0];
      if (forcar && f[1] > pedido[1]) pedido[1] = f[1];
    }
    setCarregando(c => c + 1);
    try {
      const d = new Dados(await api.painel(pedido[0], pedido[1]));
      dadosRef.current = d;
      faixa.current = pedido;
      setDados(d);
      return d;
    } catch (e) {
      avisar(mensagemErro(e), true);
      throw e;
    } finally {
      setCarregando(c => c - 1);
    }
  }, [avisar]);

  const recarregar = useCallback(async () => {
    const f = faixa.current || [somaDias(hojeISO(), -30), hojeISO()];
    await carregar(f[0], f[1], true).catch(() => {});
  }, [carregar]);

  useEffect(() => { carregar(somaDias(hojeISO(), -30), hojeISO()).catch(() => {}); }, [carregar]);

  // Atualiza sozinho a cada 2 minutos enquanto a aba estiver visível e nada estiver aberto
  useEffect(() => {
    const t = setInterval(() => {
      if (document.hidden || !faixa.current || document.querySelector('dialog[open], .menu, .flutuante')) return;
      recarregar();
    }, 120000);
    return () => clearInterval(t);
  }, [recarregar]);

  const trocarVista = useCallback((v: Vista) => { setVista(v); window.scrollTo(0, 0); }, []);

  const irParaDia = useCallback(async (d: string) => {
    const alvo = d > hojeISO() ? hojeISO() : d;
    try { await carregar(alvo, alvo); } catch { return; }
    setDia(alvo);
  }, [carregar]);

  const abrirTarefa = useCallback(() => {
    if (!dadosRef.current) return;
    if (!dadosRef.current.ativos.length) { avisar('Cadastre ao menos um N2 na Equipe.', true); trocarVista('equipe'); return; }
    setTarefaAberta(true);
  }, [avisar, trocarVista]);

  const abrirN2 = useCallback((email: string) => {
    if (vista !== 'equipe' && !email) trocarVista('equipe');
    setN2Editando(email);
  }, [vista, trocarVista]);

  const lerAgenda = async () => {
    setLendoAgenda(true);
    try {
      const r = await api.sincronizarAgenda();
      const falhas = Object.keys(r.erros || {}).length;
      await recarregar();
      avisar(falhas ? `Agenda lida, mas ${falhas === 1 ? '1 agenda falhou' : `${falhas} agendas falharam`}.` : 'Agenda lida agora.', falhas > 0);
    } catch (e) {
      avisar(mensagemErro(e), true);
    } finally {
      setLendoAgenda(false);
    }
  };

  const sair = async () => { await api.sair().catch(() => {}); onSair(); };

  const ctx: Ctx | null = useMemo(() => dados && {
    dados, vista, trocarVista, carregar, recarregar, avisar,
    abrirApoio: setApoioAberto, abrirTarefa, abrirN2
  }, [dados, vista, trocarVista, carregar, recarregar, avisar, abrirTarefa, abrirN2]);

  const ativos = dados ? dados.equipe.filter(n => n.ativo).length : 0;
  const s = dados?.bruto.agendaSinc;
  const erros = s ? Object.entries(s.erros || {}) : [];
  const quando = s ? `${ddmm(new Date(s.quando))} às ${hhmm(s.quando)}` : '';
  const sinc = !s
    ? { ponto: 'cinza', titulo: 'Agenda não lida', texto: 'A agenda ainda não foi lida. Use “Ler agora” para buscar a de hoje.', tip: undefined }
    : erros.length
      ? { ponto: 'ambar', titulo: 'Agenda com falhas', texto: `Última leitura ${quando}. Não foi possível ler ${erros.length === 1 ? '1 agenda' : `${erros.length} agendas`}. Veja em Equipe.`, tip: erros.map(([e, r]) => `${dados!.nomeDe(e)}: ${r}`).join(' · ') }
      : { ponto: '', titulo: 'Agenda sincronizada', texto: `Última leitura ${quando}. Leitura automática a cada hora.`, tip: undefined };

  const nav: [Vista, string, string][] = [['dia', 'calendar', 'Dia'], ['periodo', 'chart', 'Período'], ['equipe', 'users', 'Equipe'], ['parametros', 'settings', 'Parâmetros']];

  return (
    <>
      {carregando > 0 && <div className="progresso" />}
      <div className="app">
        <aside className="lateral">
          <div className="marca">
            <div className="marca-icone" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 18 18"><rect x="2" y="3" width="11" height="2.6" rx="1.3" fill="var(--roxo)" /><rect x="2" y="7.7" width="14" height="2.6" rx="1.3" fill="var(--verde)" /><rect x="2" y="12.4" width="7" height="2.6" rx="1.3" fill="var(--ambar)" /></svg>
            </div>
            <div className="marca-texto"><strong>Carga N2</strong><span>Gestão de carga do suporte</span></div>
          </div>
          <button className="btn primario grande btn-registrar" type="button" onClick={abrirTarefa}><Icone nome="plus" />Registrar tarefa</button>
          <nav className="nav" aria-label="Seções">
            <p className="nav-rot">Visão</p>
            <ul>
              {nav.map(([v, ic, rot]) => (
                <li key={v}>
                  <button type="button" aria-current={vista === v ? 'page' : undefined} onClick={() => trocarVista(v)}>
                    <Icone nome={ic} /><span className="txt">{rot}</span>
                    {v === 'equipe' && ativos > 0 && <span className="badge">{ativos}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          <div className="nav-rodape" style={{ marginTop: 'auto' }}>
            <div className="sinc-card" data-tip={sinc.tip} style={{ marginTop: 0 }}>
              <strong><span className={`ponto ${sinc.ponto}`} /><span>{dados ? sinc.titulo : 'Agenda'}</span></strong>
              <p>{dados ? sinc.texto : 'Carregando…'}</p>
              <button className="btn pequeno" type="button" disabled={lendoAgenda} onClick={lerAgenda}>
                <Icone nome="refresh" /><span>{lendoAgenda ? 'Lendo…' : 'Ler agora'}</span>
              </button>
            </div>
            <div className="usuario-card">
              {usuario.foto ? <img src={usuario.foto} alt="" referrerPolicy="no-referrer" /> : <span className="avatar mini cor-cinza">{iniciais(usuario.nome)}</span>}
              <span title={usuario.email}>{usuario.email}</span>
              {podeSair && <button className="fechar" type="button" aria-label="Sair" title="Sair" onClick={sair}><Icone nome="sair" /></button>}
            </div>
          </div>
        </aside>

        <main className="conteudo"><div className="conteudo-in">
          {ctx ? (
            <Contexto.Provider value={ctx}>
              <VistaDia ativa={vista === 'dia'} dia={dia} diaN2={diaN2} setDiaN2={setDiaN2} irParaDia={irParaDia} />
              <VistaPeriodo ativa={vista === 'periodo'} />
              <VistaEquipe ativa={vista === 'equipe'} />
              <VistaParametros ativa={vista === 'parametros'} />
              <GavetaN2 email={n2Editando} onFechar={() => setN2Editando(null)} />
              <GavetaTarefa aberto={tarefaAberta} onFechar={() => setTarefaAberta(false)}
                n2Inicial={vista === 'dia' ? diaN2 : ''} dataInicial={vista === 'dia' ? dia : hojeISO()} />
              <ModalApoio linha={apoioAberto} onFechar={() => setApoioAberto(null)} />
            </Contexto.Provider>
          ) : carregando === 0 ? (
            <div className="vazio">Não foi possível carregar o painel.<br /><button className="btn" type="button" onClick={recarregar}><Icone nome="refresh" />Tentar de novo</button></div>
          ) : null}
        </div></main>
      </div>
      <Dica />
      <div className={`aviso${aviso.visivel ? ' visivel' : ''}${aviso.erro ? ' erro' : ''}`} role="status" aria-live="polite">{aviso.texto}</div>
    </>
  );
}

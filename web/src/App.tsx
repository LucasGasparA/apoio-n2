import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, definirAoExpirar } from './api';
import { Dados } from './dados';
import { Contexto, type Ctx, type Vista } from './contexto';
import { Login } from './Login';
import { useTema } from './tema';
import { Icone } from './componentes/Icone';
import { Dica } from './componentes/Dica';
import { GavetaN2 } from './componentes/GavetaN2';
import { GavetaTarefa } from './componentes/GavetaTarefa';
import { ModalApoio } from './componentes/ModalApoio';
import { BotaoFechar, Dialogo } from './componentes/Dialogo';
import { VistaDia } from './vistas/Dia';
import { VistaPeriodo } from './vistas/Periodo';
import { VistaEquipe } from './vistas/Equipe';
import { VistaParametros } from './vistas/Parametros';
import { VistaAcessos } from './vistas/Acessos';
import type { ConexaoAgenda, ConfigPublica, Usuario } from '../../shared/tipos';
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
  const [vista, setVista] = useState<Vista>(() => {
    const h = location.hash.slice(1);
    const admin = usuario.papel === 'admin';
    return h === 'periodo' || h === 'equipe' || h === 'parametros' || (admin && h === 'acessos') ? h : 'dia';
  });
  const [dia, setDia] = useState(hojeISO());
  const [diaN2, setDiaN2] = useState('');
  const [apoioAberto, setApoioAberto] = useState<number | null>(null);
  const [tarefaAberta, setTarefaAberta] = useState(false);
  const [n2Editando, setN2Editando] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ texto: string; erro: boolean; visivel: boolean }>({ texto: '', erro: false, visivel: false });
  const [lendoAgenda, setLendoAgenda] = useState(false);
  const [tema, setTema] = useTema();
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

  const trocarVista = useCallback((v: Vista) => {
    setVista(v);
    history.replaceState(null, '', v === 'dia' ? location.pathname : `#${v}`);
    window.scrollTo(0, 0);
  }, []);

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
  const [agenda, setAgenda] = useState<ConexaoAgenda | null>(null);
  useEffect(() => { if (usuario.papel === 'admin') api.conexaoAgenda().then(setAgenda).catch(() => {}); }, []);
  const desconectarAgenda = async () => {
    try {
      avisar((await api.desconectarAgenda()).mensagem);
      sessionStorage.setItem('aviso-agenda-fechado', '1'); // não abre o pop-up logo depois de desconectar de propósito
      setAgenda(await api.conexaoAgenda());
    } catch (e) { avisar(mensagemErro(e), true); }
  };

  const ctx: Ctx | null = useMemo(() => dados && {
    dados, vista, trocarVista, carregar, recarregar, avisar,
    abrirApoio: setApoioAberto, abrirTarefa, abrirN2
  }, [dados, vista, trocarVista, carregar, recarregar, avisar, abrirTarefa, abrirN2]);

    const s = dados?.bruto.agendaSinc;
  const erros = s ? Object.entries(s.erros || {}) : [];
  const quando = s ? `${ddmm(new Date(s.quando))} às ${hhmm(s.quando)}` : '';
  const sinc = !s
    ? { ponto: 'cinza', tip: 'A agenda ainda não foi lida. Clique para ler a de hoje.' }
    : erros.length
      ? { ponto: 'erro', tip: `Última leitura ${quando}. Falhou: ${erros.map(([e, r]) => `${dados!.nomeDe(e)} (${r})`).join(', ')}. Clique para ler de novo.` }
      : { ponto: '', tip: `Agenda lida ${quando}. Leitura automática a cada hora. Clique para ler agora.` };
  const proximoTema = { claro: 'escuro', escuro: 'sistema', sistema: 'claro' } as const;
  const iconeTema = { claro: 'sol', escuro: 'lua', sistema: 'tela' } as const;
  const nomeTema = { claro: 'claro', escuro: 'escuro', sistema: 'automático' } as const;

  const admin = usuario.papel === 'admin';
  const nav: [Vista, string][] = [['dia', 'Dia'], ['periodo', 'Período'], ['equipe', 'Equipe'], ['parametros', 'Parâmetros']];

  return (
    <>
      {carregando > 0 && <div className="progresso" />}
      <div className="app">
        <header className="topo">
          <div className="marca">
            <strong className="marca-nome">Carga N2</strong>
            {dados?.bruto.demo && <span className="demo-selo" data-tip="Números fictícios gerados por npm run demo. Somem ao importar a planilha.">Demonstração</span>}
          </div>
          <nav className="abas" aria-label="Seções">
            {nav.map(([v, rot]) => (
              <button key={v} type="button" aria-current={vista === v ? 'page' : undefined} onClick={() => trocarVista(v)}>{rot}</button>
            ))}
          </nav>
          <div className="topo-acoes">
            <button className="icone-btn" type="button" data-tip={sinc.tip} aria-label="Ler agenda agora" disabled={lendoAgenda} onClick={lerAgenda}>
              <Icone nome="refresh" className={lendoAgenda ? 'girando' : ''} />
              {sinc.ponto && <span className={`ponto ${sinc.ponto}`} />}
            </button>
            <button className="icone-btn" type="button" data-tip={`Tema ${nomeTema[tema]}`} aria-label={`Tema ${nomeTema[tema]}; trocar`} onClick={() => setTema(proximoTema[tema])}>
              <Icone nome={iconeTema[tema]} />
            </button>
            <MenuUsuario usuario={usuario} admin={admin} agenda={agenda} podeSair={podeSair} onDesconectarAgenda={desconectarAgenda} onAcessos={() => trocarVista('acessos')} onSair={sair} />
          </div>
        </header>

        <main className="conteudo"><div className="conteudo-in">
          {ctx ? (
            <Contexto.Provider value={ctx}>
              <VistaDia ativa={vista === 'dia'} dia={dia} diaN2={diaN2} setDiaN2={setDiaN2} irParaDia={irParaDia} />
              <VistaPeriodo ativa={vista === 'periodo'} />
              <VistaEquipe ativa={vista === 'equipe'} />
              <VistaParametros ativa={vista === 'parametros'} />
              {admin && <VistaAcessos ativa={vista === 'acessos'} eu={usuario.email} />}
              <GavetaN2 email={n2Editando} onFechar={() => setN2Editando(null)} />
              <GavetaTarefa aberto={tarefaAberta} onFechar={() => setTarefaAberta(false)}
                n2Inicial={vista === 'dia' ? diaN2 : ''} dataInicial={vista === 'dia' ? dia : hojeISO()} />
              <ModalApoio linha={apoioAberto} onFechar={() => setApoioAberto(null)} />
              <AvisoAgenda agenda={agenda} />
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

function MenuUsuario({ usuario, admin, agenda, podeSair, onAcessos, onDesconectarAgenda, onSair }: { usuario: Usuario; admin: boolean; agenda: ConexaoAgenda | null; podeSair: boolean; onAcessos: () => void; onDesconectarAgenda: () => void; onSair: () => void }) {
  const [aberto, setAberto] = useState(false);
  const [opcoesAgenda, setOpcoesAgenda] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  useEffect(() => { if (!aberto) { setOpcoesAgenda(false); setConfirmar(false); } }, [aberto]);
  const caixa = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (!caixa.current?.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberto(false); };
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', esc); };
  }, [aberto]);
  const escolher = (f: () => void) => () => { setAberto(false); f(); };

  return (
    <div className="menu-usuario" ref={caixa}>
      <button className="icone-btn usuario" type="button" aria-label="Minha conta" aria-haspopup="menu" aria-expanded={aberto} onClick={() => setAberto(a => !a)}>
        {usuario.foto ? <img src={usuario.foto} alt="" referrerPolicy="no-referrer" /> : <span>{iniciais(usuario.nome || usuario.email)}</span>}
      </button>
      {aberto && (
        <div className="menu menu-conta" role="menu">
          <div className="menu-conta-quem">
            <strong>{usuario.nome}</strong>
            <span>{usuario.email}</span>
          </div>
          {admin && <button type="button" role="menuitem" onClick={escolher(onAcessos)}><Icone nome="users" />Acessos e permissões</button>}
          {admin && (agenda?.conectada
            ? <>
                <button type="button" role="menuitem" aria-expanded={opcoesAgenda} onClick={() => { setOpcoesAgenda(o => !o); setConfirmar(false); }}>
                  <Icone nome="calendar" /><span className="menu-duas">Agenda conectada<small>{agenda.email}</small></span>
                  <svg className="menu-seta" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true"><path d={opcoesAgenda ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'} /></svg>
                </button>
                {opcoesAgenda && (
                  <div className="menu-sub">
                    <a role="menuitem" href="/api/agenda/google/conectar">Trocar conta</a>
                    <button type="button" role="menuitem" className="perigo" onClick={() => confirmar ? escolher(onDesconectarAgenda)() : setConfirmar(true)}>
                      {confirmar ? 'Clique de novo para desconectar' : 'Desconectar agenda'}
                    </button>
                  </div>
                )}
              </>
            : <a role="menuitem" href="/api/agenda/google/conectar" className={agenda?.quebrada ? 'perigo' : ''}><Icone nome="calendar" />{agenda?.quebrada ? 'Reconectar agenda' : 'Conectar agenda'}</a>)}
          {podeSair && <button type="button" role="menuitem" className="perigo" onClick={escolher(onSair)}><Icone nome="sair" />Sair</button>}
        </div>
      )}
    </div>
  );
}

/** Logo do Google Agenda (para o botão de conectar). */
function LogoGoogleAgenda() {
  return (
    <svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
      <path fill="#fff" d="M37 11H11v26h26z" />
      <path fill="#EA4335" d="M37 48l11-11H37z" />
      <path fill="#FBBC04" d="M48 11H37v26h11z" />
      <path fill="#34A853" d="M37 37H11v11h26z" />
      <path fill="#188038" d="M0 37v7.3A3.7 3.7 0 0 0 3.7 48H11V37z" />
      <path fill="#1967D2" d="M48 11V3.7A3.7 3.7 0 0 0 44.3 0H37v11z" />
      <path fill="#4285F4" d="M37 0H3.7A3.7 3.7 0 0 0 0 3.7V37h11V11h26z" />
      <text x="24" y="31.5" textAnchor="middle" fontFamily="Arial, sans-serif" fontWeight="700" fontSize="15" fill="#4285F4">31</text>
    </svg>
  );
}

/** Pop-up ao entrar: pede a um administrador que conecte a agenda. Fechado, só volta na próxima visita. */
function AvisoAgenda({ agenda }: { agenda: ConexaoAgenda | null }) {
  const [fechado, setFechado] = useState(() => sessionStorage.getItem('aviso-agenda-fechado') === '1');
  const aberto = !!agenda && !agenda.conectada && agenda.podeConectar && !fechado && sessionStorage.getItem('aviso-agenda-fechado') !== '1';
  const fechar = () => { sessionStorage.setItem('aviso-agenda-fechado', '1'); setFechado(true); };
  return (
    <Dialogo aberto={aberto} onFechar={fechar} className="modal aviso-agenda" labelledBy="dlg-agenda-titulo">
      <div className="modal-cab"><span /><BotaoFechar onClick={fechar} /></div>
      <div className="modal-corpo">
        <span className="aviso-agenda-icone"><LogoGoogleAgenda /></span>
        <h2 id="dlg-agenda-titulo">Conecte a agenda</h2>
        <p>Conecte o Google Agenda para ter os resultados atualizados.</p>
        <div className="aviso-agenda-acoes">
          <a className="btn primario" href="/api/agenda/google/conectar">Conectar agenda</a>
          <button className="btn" type="button" onClick={fechar}>Agora não</button>
        </div>
      </div>
    </Dialogo>
  );
}

import { useRef, useState, type CSSProperties } from 'react';
import { useCtx } from '../contexto';
import { apelidoDe, tomTempo, ZONAS, zonaDe, type ClasseApoio, type Dados } from '../dados';
import { Avatar, BarraOcup, Kpi, Legenda, Pessoa, type KpiProps } from '../componentes/Comuns';
import { Calendario } from '../componentes/Calendario';
import { Icone } from '../componentes/Icone';
import { deISO, fmtMin, hhmm, hojeISO, pad, percentil, somaDias, tituloDia } from '../util';

interface Props {
  ativa: boolean;
  dia: string;
  diaN2: string;
  setDiaN2: (e: string) => void;
  irParaDia: (d: string) => void;
}

export function VistaDia({ ativa, dia, diaN2, setDiaN2, irParaDia }: Props) {
  const { dados: D, abrirN2, abrirTarefa } = useCtx();
  const [cal, setCal] = useState(false);
  const titulo = useRef<HTMLButtonElement>(null);
  const p = D.params, agora = Date.now(), hoje = hojeISO();
  const ativos = D.ativos;
  const sel = diaN2 && ativos.some(n => n.email === diaN2) ? D.porEmail[diaN2] : null;
  const chaves = sel ? [sel.email] : D.pessoas(dia, dia);

  // indicadores
  const doDia = D.apoios.filter(a => a.dia === dia && (!sel || a.chave === sel.email));
  const respondidos = doDia.filter(a => a.status === 'Respondido');
  const aguardando = doDia.filter(a => a.status === 'Aguardando').length;
  const med = percentil(respondidos.filter(a => a.util != null).map(a => a.util!), .5);
  const antigo = D.filaItens(sel ? sel.email : '')[0];
  const eq = { agenda: 0, manual: 0, apoio: 0, cap: 0 };
  chaves.forEach(k => { const c = D.cargaDia(k, dia); if (c.cap) { eq.agenda += c.agenda; eq.manual += c.manual; eq.apoio += c.apoio; eq.cap += c.cap; } });
  const carga = eq.agenda + eq.manual + eq.apoio, cap = eq.cap;
  const m = p.metaMin;

  let kAntigo: KpiProps;
  if (!antigo) kAntigo = { rot: 'Mais antigo aguardando', valor: '—', sub: 'Nenhum apoio aguardando' };
  else if (antigo.espera <= m) kAntigo = { rot: 'Mais antigo aguardando', valor: fmtMin(antigo.espera), cv: 't-ambar', sub: `Estoura a meta em ${fmtMin(m - antigo.espera)}` };
  else kAntigo = { rot: 'Mais antigo aguardando', valor: fmtMin(antigo.espera), cv: 't-alerta', sub: `Passou da meta há ${fmtMin(antigo.espera - m)}` };

  return (
    <section className={`vista${ativa ? ' ativa' : ''}`} aria-labelledby="dia-titulo">
      <header className="cab">
        <div>
          <div className="titulo-data">
            <h1>
              <button ref={titulo} type="button" className="titulo-botao" id="dia-titulo" title="Escolher outro dia"
                aria-haspopup="dialog" aria-expanded={cal} onClick={() => setCal(c => !c)}>
                <span>{tituloDia(dia)}</span><Icone nome="calendar" />
              </button>
            </h1>
            {cal && <Calendario ancora={titulo} onFechar={foco => { setCal(false); if (foco) titulo.current?.focus(); }}
              opcoes={{ valor: dia, max: hoje, aoEscolher: irParaDia }} />}
          </div>
        </div>
        <div className="dia-nav">
          <button className="btn icone" type="button" aria-label="Dia anterior" onClick={() => irParaDia(somaDias(dia, -1))}><Icone nome="chevron-left" /></button>
          <button className="btn" type="button" style={{ height: 38 }} onClick={() => irParaDia(hoje)}>Hoje</button>
          <button className="btn icone" type="button" aria-label="Próximo dia" disabled={dia >= hoje} onClick={() => irParaDia(somaDias(dia, 1))}><Icone nome="chevron-right" /></button>
        </div>
      </header>

      <div className="filtro-n2" role="group" aria-label="Ver informações de">
        <button type="button" className="chip sem-avatar" aria-pressed={!sel} onClick={() => setDiaN2('')}><Icone nome="users" />Equipe toda</button>
        {ativos.map(n => (
          <button key={n.email} type="button" className="chip" aria-pressed={sel === n} onClick={() => setDiaN2(n.email)}>
            {n.nome}
          </button>
        ))}
        <button className="btn primario btn-registrar" type="button" onClick={abrirTarefa}><Icone nome="plus" />Registrar tarefa</button>
      </div>

      <div className="kpis">
        <Kpi rot={dia === hoje ? 'Apoios hoje' : 'Apoios no dia'} valor={doDia.length}
          sub={`${respondidos.length} ${respondidos.length === 1 ? 'respondido' : 'respondidos'} · ${aguardando} aguardando`}
          />
        <Kpi rot="Mediana de resposta" valor={med == null ? '—' : fmtMin(med)}
          sub={med == null ? 'Sem respostas registradas' : med <= m ? `Dentro da meta de ${fmtMin(m)}` : `Acima da meta de ${fmtMin(m)}`}
          />
        <Kpi {...kAntigo} />
        <Kpi rot={sel ? 'Ocupação prevista' : 'Ocupação prevista da equipe'}
          valor={cap ? `${Math.round(carga / cap * 100)}%` : '—'}
          extra={cap ? <BarraOcup c={eq} compacta /> : null}
          sub={cap ? `Zona ${ZONAS[zonaDe(carga / cap * 100) - 1].toLowerCase()} · ${fmtMin(carga)} de ${fmtMin(cap)}` : 'Dia fora do expediente'} />
      </div>

      <div className="grade-dia">
        <div className="painel">
          <div className="painel-cab">
            <h2>Agenda do dia</h2>
            <Legenda />
          </div>
          <div className="lt-rolagem">
            {!chaves.length
              ? <div className="vazio">Nenhum N2 ativo ainda.<br /><button className="btn" type="button" onClick={() => abrirN2('')}><Icone nome="plus" />Adicionar N2</button></div>
              : <LinhaDoTempo D={D} chaves={chaves} dia={dia} agora={agora} />}
          </div>
        </div>
        <Fila email={sel ? sel.email : ''} />
      </div>
    </section>
  );
}

interface Item {
  tipo: 'agenda' | 'tarefa' | 'apoio';
  classe?: ClasseApoio;
  ini: number; fim: number; aberto?: boolean;
  titulo: string; hora: string; tip: string;
  linha?: number; faixa?: number;
}

function LinhaDoTempo({ D, chaves, dia, agora }: { D: Dados; chaves: string[]; dia: string; agora: number }) {
  const { abrirApoio } = useCtx();
  const p = D.params;
  const base = deISO(dia);
  const em = (min: number) => new Date(base.getFullYear(), base.getMonth(), base.getDate(), 0, min).getTime();
  const meiaNoite = em(0);
  const ehHoje = dia === hojeISO();

  const raias = chaves.map(chave => {
    const itens: Item[] = [];
    (D.agendaIdx[`${chave}|${dia}`] || []).forEach(b => itens.push({
      tipo: 'agenda', ini: b.ini, fim: b.fim, titulo: 'Ocupado', hora: `${hhmm(b.ini)}–${hhmm(b.fim)}`,
      tip: `Agenda ocupada das ${hhmm(b.ini)} às ${hhmm(b.fim)} (${fmtMin((b.fim - b.ini) / 6e4)})`
    }));
    const tarefas = D.manuais.filter(t => t.chave === chave && t.dia === dia);
    tarefas.filter(t => t.inicio).forEach(t => {
      const fim = t.inicio! + t.duracao * 6e4;
      itens.push({
        tipo: 'tarefa', ini: t.inicio!, fim, titulo: t.categoria, hora: hhmm(t.inicio!),
        tip: `${t.categoria}${t.descricao ? ': ' + t.descricao : ''}. Das ${hhmm(t.inicio!)} às ${hhmm(fim)} (${fmtMin(t.duracao)})`
      });
    });
    D.apoios.filter(a => a.chave === chave && a.dia === dia).forEach(a => {
      const est = D.estadoApoio(a, agora);
      let fim = a.respondido, aberto = false;
      if (a.status === 'Aguardando') { if (ehHoje) fim = agora; else aberto = true; }
      if (!fim || fim < a.criado) fim = a.criado;
      itens.push({ tipo: 'apoio', classe: est.classe, ini: a.criado, fim, aberto, titulo: 'Apoio', hora: hhmm(a.criado), tip: D.textoApoio(a, est), linha: a.linha });
    });
    return { chave, itens, carga: D.cargaDia(chave, dia), semHorario: tarefas.filter(t => !t.inicio).reduce((s, t) => s + t.duracao, 0) };
  });

  // faixa de horas: o expediente, ampliado se algo cair fora dele
  let minIni = p.expInicio, minFim = p.expFim;
  raias.forEach(r => r.itens.forEach(it => {
    minIni = Math.min(minIni, (it.ini - meiaNoite) / 6e4);
    if (!it.aberto) minFim = Math.max(minFim, (it.fim - meiaNoite) / 6e4);
  }));
  const h0 = Math.max(0, Math.floor(minIni / 60)), h1 = Math.min(24, Math.max(h0 + 1, Math.ceil(minFim / 60)));
  const t0 = em(h0 * 60), t1 = em(h1 * 60), span = t1 - t0;
  const X = (ms: number) => Math.min(100, Math.max(0, (ms - t0) / span * 100));
  const horas = h1 - h0;
  const passo = horas > 6 ? 2 : 1;
  const marcas: number[] = [];
  for (let h = h0; h <= h1; h += passo) marcas.push(h);

  const minVisivel = 14 * 6e4; // largura mínima de um bloco, em tempo, para não sobrepor

  return (
    <div className="lt" style={{ '--horas': horas } as CSSProperties}>
      <div className="lt-eixo">
        <div />
        <div className="lt-eixo-trilho">
          {marcas.map(h => (
            <span key={h} className={h === h0 ? 'ini' : h === h1 ? 'fim' : ''} style={{ left: `${(h - h0) / horas * 100}%` }}>{pad(h)}h</span>
          ))}
        </div>
      </div>
      {raias.map(r => {
        const c = r.carga;
        // distribui os blocos em faixas para que não se sobreponham
        const fins: number[] = [];
        const itens = [...r.itens].sort((a, b) => a.ini - b.ini || a.fim - b.fim).map(it => {
          const x = { ...it };
          if (x.aberto) x.fim = t1;
          const fimVis = Math.max(x.fim, x.ini + minVisivel);
          let faixa = fins.findIndex(f => f <= x.ini);
          if (faixa === -1) { faixa = fins.length; fins.push(fimVis); } else fins[faixa] = fimVis;
          x.faixa = faixa;
          return x;
        });
        const altura = 8 + Math.max(1, fins.length) * 32;
        return (
          <div className="lt-raia" key={r.chave}>
            <div className="lt-rotulo">
              <Pessoa chave={r.chave} semSub />
              {c.cap ? <BarraOcup c={c} extra={r.semHorario ? `Inclui ${fmtMin(r.semHorario)} em tarefas sem horário.` : ''} /> : null}
            </div>
            <div className="lt-trilho" style={{ height: altura }}>
              {itens.map((it, i) => {
                const estilo = { left: `${X(it.ini)}%`, width: `${Math.max(0, X(it.fim) - X(it.ini))}%`, top: 4 + it.faixa! * 32 };
                // texto só quando cabe; blocos curtos ficam só com a cor (detalhe na dica)
                const miolo = <><strong>{it.titulo}</strong><span>{hhmm(it.ini)}</span></>;
                return it.tipo === 'apoio'
                  ? <button key={i} type="button" className={`bloco b-apoio ${it.classe}`} style={estilo} data-tip={it.tip} aria-label={it.tip} onClick={() => abrirApoio(it.linha!)}>{miolo}</button>
                  : <div key={i} className={`bloco b-${it.tipo}`} tabIndex={0} style={estilo} data-tip={it.tip} aria-label={it.tip}>{miolo}</div>;
              })}
              {ehHoje && agora > t0 && agora < t1 && <i className="agora" style={{ left: `${X(agora)}%` }} title={`Agora · ${hhmm(agora)}`} />}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Fila({ email }: { email: string }) {
  const { dados: D, abrirApoio } = useCtx();
  const p = D.params;
  const itens = D.filaItens(email);
  const atrasados = itens.filter(i => i.espera > p.metaMin).length;
  return (
    <aside className="fila" aria-labelledby="fila-titulo">
      <div className="painel-cab">
        <h2 id="fila-titulo">Aguardando resposta</h2>
        <span className={`contador ${atrasados ? 'alto' : ''}`}>{itens.length}</span>
      </div>
      <ol className="fila-lista">
        {!itens.length ? <li className="vazio">Nenhum apoio aguardando resposta.</li> : itens.map(({ a, espera }) => {
          const fr = espera / p.metaMin;
          const n = D.porEmail[a.chave];
          const tip = [a.cliente && `Cliente: ${a.cliente}`, a.grupo, n ? `@APOIO ${apelidoDe(n)}` : 'N2 não identificado',
            a.insatisfeito && 'Cliente insatisfeito', a.dia !== hojeISO() && `Desde ${deISO(a.dia).toLocaleDateString('pt-BR')}`].filter(Boolean).join(' · ');
          return (
            <li key={a.linha}>
              <button type="button" className="fila-item" data-tip={tip} onClick={() => abrirApoio(a.linha)}>
                <span className="fi-nome">{a.insatisfeito && <i className="fi-insat" aria-label="Cliente insatisfeito" />}{a.solicitante || a.cliente || 'Agente não informado'}</span>
                <span className={`fi-tempo ${fr > 1 ? 't-alerta' : ''}`}>{fmtMin(espera)}</span>
                <span className="fi-barra" role="img" aria-label={`${Math.round(fr * 100)}% do prazo consumido`}>
                  <i className={fr > 1 ? 'estourou' : ''} style={{ width: `${Math.min(100, fr * 100)}%` }} />
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </aside>
  );
}

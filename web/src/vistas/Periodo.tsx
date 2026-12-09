import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useCtx } from '../contexto';
import { BarraOcup, Kpi, Legenda, Pessoa } from '../componentes/Comuns';
import { Calendario } from '../componentes/Calendario';
import { Icone } from '../componentes/Icone';
import { Select } from '../componentes/Select';
import { ddmm, deISO, fmtFaixa, fmtMin, hojeISO, listaDias, pctFmt, percentil, somaDias, tituloPeriodo } from '../util';

type TipoPeriodo = '7' | '30' | 'mes' | 'pers';

interface Linha {
  recebidos: number; aguardando: number; mediana: number | null; p90: number | null; naMeta: number | null;
  insat: number; agenda: number; manual: number; apoio: number; cap: number; resp: number[];
}

export function VistaPeriodo({ ativa }: { ativa: boolean }) {
  const { dados: D, carregar, abrirTarefa } = useCtx();
  const [periodo, setPeriodo] = useState<TipoPeriodo>('30');
  const [pers, setPers] = useState<[string, string] | null>(null);
  const [filtroN2, setFiltroN2] = useState('');
  const [expandir, setExpandir] = useState({ solic: false, grupo: false, cat: false });
  const [cal, setCal] = useState(false);
  const btnPers = useRef<HTMLButtonElement>(null);

  const hoje = hojeISO();
  const [ini, fim] = ((): [string, string] => {
    if (periodo === '30') return [somaDias(hoje, -29), hoje];
    if (periodo === 'mes') return [hoje.slice(0, 8) + '01', hoje];
    if (periodo === 'pers') {
      let a = pers?.[0] || somaDias(hoje, -6), b = pers?.[1] || hoje;
      if (b > hoje) b = hoje;
      if (a > b) [a, b] = [b, a];
      return [a, b];
    }
    return [somaDias(hoje, -6), hoje];
  })();

  useEffect(() => { if (ativa) carregar(ini, fim).catch(() => {}); }, [ativa, ini, fim]);

  const p = D.params, m = p.metaMin;
  const dias = listaDias(ini, fim).filter(d => d <= hoje);
  const todas = D.pessoas(ini, fim);
  const filtro = todas.includes(filtroN2) ? filtroN2 : '';
  const chaves = filtro ? [filtro] : todas;

  const apoiosPer = D.apoios.filter(a => a.dia >= ini && a.dia <= fim && chaves.includes(a.chave));
  const tarefasPer = D.manuais.filter(t => t.dia >= ini && t.dia <= fim && chaves.includes(t.chave));

  const linhas = chaves.map(k => {
    const ap = apoiosPer.filter(a => a.chave === k);
    const resp = ap.filter(a => a.status === 'Respondido' && a.util != null).map(a => a.util!);
    const soma = { agenda: 0, manual: 0, apoio: 0, cap: 0 };
    dias.forEach(d => { const c = D.cargaDia(k, d); soma.agenda += c.agenda; soma.manual += c.manual; soma.apoio += c.apoio; soma.cap += c.cap; });
    const l: Linha & { k: string } = {
      k, recebidos: ap.length, aguardando: ap.filter(a => a.status === 'Aguardando').length,
      mediana: percentil(resp, .5), p90: percentil(resp, .9),
      naMeta: resp.length ? resp.filter(v => v <= m).length / resp.length : null,
      insat: ap.filter(a => a.insatisfeito).length, ...soma, resp
    };
    return l;
  });
  const tot: Linha = linhas.reduce((t, l) => {
    t.recebidos += l.recebidos; t.aguardando += l.aguardando; t.insat += l.insat;
    t.agenda += l.agenda; t.manual += l.manual; t.apoio += l.apoio; t.cap += l.cap;
    t.resp.push(...l.resp);
    return t;
  }, { recebidos: 0, aguardando: 0, insat: 0, agenda: 0, manual: 0, apoio: 0, cap: 0, resp: [] as number[], mediana: null, p90: null, naMeta: null } as Linha);
  tot.mediana = percentil(tot.resp, .5); tot.p90 = percentil(tot.resp, .9);
  tot.naMeta = tot.resp.length ? tot.resp.filter(v => v <= m).length / tot.resp.length : null;
  const totalTrab = tot.agenda + tot.manual + tot.apoio;
  const naMetaRuim = tot.naMeta != null && tot.naMeta < .8;

  const celulas = (l: Linha) => {
    const total = l.agenda + l.manual + l.apoio;
    const pct = l.cap ? Math.round(total / l.cap * 100) : null;
    const nulo = (v: unknown) => (v == null ? 'nulo' : '');
    return (
      <>
        <td>{l.recebidos}{l.aguardando ? <span className="sub t-ambar">{l.aguardando} aguardando</span> : null}</td>
        <td className={nulo(l.mediana)}>{l.mediana == null ? '—' : fmtMin(l.mediana)}</td>
        <td className={`${nulo(l.p90)} ${l.p90 != null && l.p90 > m ? 'ruim' : ''}`}>{l.p90 == null ? '—' : fmtMin(l.p90)}</td>
        <td className={`${nulo(l.naMeta)} ${l.naMeta != null && l.naMeta < .8 ? 'ruim' : ''}`}>{l.naMeta == null ? '—' : Math.round(l.naMeta * 100) + '%'}</td>
        <td className={l.insat ? 'ruim' : ''}>{l.insat}</td>
        <td>{fmtMin(l.agenda)}</td><td>{fmtMin(l.manual)}</td><td>{fmtMin(l.apoio)}</td>
        <td>{pct == null ? <span className="t-suave">—</span>
          : <span className="ocup-cel"><BarraOcup c={l} /><strong className={pct > 100 ? 't-alerta' : ''}>{pct}%</strong></span>}</td>
      </>
    );
  };

  const contar = (campo: 'solicitante' | 'grupo') => {
    const c: Record<string, number> = {};
    apoiosPer.forEach(x => { const v = x[campo] || 'Não informado'; c[v] = (c[v] || 0) + 1; });
    return Object.entries(c).sort((a, b) => b[1] - a[1]);
  };
  const cats: Record<string, number> = {};
  tarefasPer.forEach(t => { cats[t.categoria] = (cats[t.categoria] || 0) + t.duracao; });

  const escolher = (v: TipoPeriodo) => setPeriodo(v);

  return (
    <section className={`vista${ativa ? ' ativa' : ''}`} aria-labelledby="per-titulo">
      <header className="cab">
        <div>
          <p className="sobre">Visão do período</p>
          <h1 id="per-titulo">{tituloPeriodo(ini, fim)}</h1>
        </div>
        <div className="cab-acoes">
          <div className="seg" role="group" aria-label="Período">
            {([['7', '7 dias'], ['30', '30 dias'], ['mes', 'Este mês']] as [TipoPeriodo, string][]).map(([v, r]) => (
              <button key={v} type="button" aria-pressed={periodo === v} onClick={() => escolher(v)}>{r}</button>
            ))}
          </div>
          <button ref={btnPers} className="btn" type="button" aria-pressed={periodo === 'pers'} aria-haspopup="dialog" aria-expanded={cal}
            onClick={() => setCal(c => !c)}><Icone nome="calendar" />Personalizar</button>
          {cal && <Calendario ancora={btnPers} onFechar={foco => { setCal(false); if (foco) btnPers.current?.focus(); }}
            opcoes={{ intervalo: true, ini, fim, max: hoje, aoAplicar: (a, b) => { setPers([a, b]); setPeriodo('pers'); } }} />}
          <Select compacto ariaLabel="Filtrar N2" value={filtro} onChange={setFiltroN2}
            opcoes={[{ value: '', label: 'Todos os N2', cor: 'verde' },
              ...todas.map(k => ({ value: k, label: D.nomeDe(k), avatar: D.avatarTxt(k), cor: D.corDe(k) }))]} />
        </div>
      </header>

      <div className="kpis seis">
        <Kpi rot="Apoios" valor={tot.recebidos} sub={tot.aguardando ? `${tot.aguardando} aguardando` : 'Nenhum aguardando'} cs={tot.aguardando ? 't-ambar' : ''} />
        <Kpi rot="Mediana de resposta" valor={tot.mediana == null ? '—' : fmtMin(tot.mediana)} sub={`Meta: ${fmtMin(m)}`}
          cs={tot.mediana == null ? '' : tot.mediana <= m ? 't-verde' : 't-alerta'} />
        <Kpi rot="90% respondidos em até" valor={tot.p90 == null ? '—' : fmtMin(tot.p90)} cv={tot.p90 != null && tot.p90 > m ? 't-alerta' : ''}
          sub={tot.p90 == null ? 'Sem respostas registradas' : tot.p90 > m ? `Acima da meta de ${fmtMin(m)}` : `Dentro da meta de ${fmtMin(m)}`} />
        <Kpi rot="Respondidos na meta" valor={tot.naMeta == null ? '—' : `${Math.round(tot.naMeta * 100)}%`}
          extra={tot.naMeta == null ? null : <span className="kpi-barra"><i style={{ width: `${tot.naMeta * 100}%`, background: `var(--${naMetaRuim ? 'alerta' : 'verde'})` }} /></span>} />
        <Kpi rot="Insatisfeitos" valor={tot.insat} cv={tot.insat ? 't-alerta' : ''}
          sub={tot.recebidos ? `${pctFmt(tot.insat / tot.recebidos * 100)}% dos apoios` : 'Sem apoios no período'} />
        <Kpi rot={filtro ? 'Ocupação' : 'Ocupação da equipe'} valor={tot.cap ? `${Math.round(totalTrab / tot.cap * 100)}%` : '—'}
          sub={`${Math.round(totalTrab / 60)}h de trabalho no período`} />
      </div>

      <div className="pilha">
        <div className="painel">
          <div className="painel-cab"><h2>Resumo por N2</h2><Legenda /></div>
          <div className="tabela-rolagem">
            <table className="tab-resumo">
              {!linhas.length ? <tbody><tr><td className="vazio">Nenhum N2 no período.</td></tr></tbody> : (
                <>
                  <thead><tr><th>N2</th><th>Apoios</th><th>Mediana</th><th>90% em até</th><th>Na meta</th><th>Insatisfeitos</th><th>Agenda</th><th>Tarefas</th><th>Apoios (estim.)</th><th>Ocupação</th></tr></thead>
                  <tbody>{linhas.map(l => <tr key={l.k}><td><Pessoa chave={l.k} /></td>{celulas(l)}</tr>)}</tbody>
                  {linhas.length > 1 && <tfoot><tr><td>Total da equipe</td>{celulas(tot)}</tr></tfoot>}
                </>
              )}
            </table>
          </div>
        </div>
        <div className="duas">
          <div className="painel">
            <div className="painel-cab" style={{ marginBottom: 12 }}>
              <div>
                <h2>Trabalho por dia</h2>
                <p className="painel-sub">Agenda, tarefas e apoios estimados frente à capacidade da equipe.</p>
              </div>
            </div>
            <Legenda capacidade style={{ marginBottom: 18 }} />
            <GraficoDias dias={dias} chaves={chaves} />
          </div>
          <div className="painel">
            <div className="painel-cab">
              <div>
                <h2>Tempo até a resposta</h2>
                <p className="painel-sub">{tot.resp.length
                  ? `${tot.resp.length} ${tot.resp.length === 1 ? 'apoio respondido' : 'apoios respondidos'} · meta de ${fmtMin(m)} no expediente`
                  : 'Ainda não há apoios com resposta registrada neste período.'}</p>
              </div>
            </div>
            <TempoResposta resp={tot.resp} m={m} />
          </div>
        </div>
        <div className="tres">
          <Ranking titulo="Quem mais pede apoio" itens={contar('solicitante')} cor="var(--verde)" todos="Ver todos"
            expandido={expandir.solic} alternar={() => setExpandir(e => ({ ...e, solic: !e.solic }))} vazio="Sem apoios no período." />
          <Ranking titulo="Apoios por grupo" itens={contar('grupo')} cor="var(--roxo)" todos="Ver todos"
            expandido={expandir.grupo} alternar={() => setExpandir(e => ({ ...e, grupo: !e.grupo }))} vazio="Sem apoios no período." />
          <Ranking titulo="Tarefas por categoria" itens={Object.entries(cats).sort((a, b) => b[1] - a[1])} cor="var(--ambar)" fmt={fmtMin} todos="Ver todas"
            expandido={expandir.cat} alternar={() => setExpandir(e => ({ ...e, cat: !e.cat }))}
            vazio={<>Nenhuma tarefa registrada.<br /><button className="btn" type="button" onClick={abrirTarefa}><Icone nome="plus" />Registrar tarefa</button></>} />
        </div>
      </div>
    </section>
  );
}

function GraficoDias({ dias, chaves }: { dias: string[]; chaves: string[] }) {
  const { dados: D } = useCtx();
  const capNominal = chaves.reduce((s, k) => s + (D.porEmail[k] ? D.porEmail[k].capacidade : 0), 0);
  const porDia = dias.map(d => {
    const s = { d, agenda: 0, manual: 0, apoio: 0, cap: 0, total: 0, pct: 0 };
    chaves.forEach(k => { const c = D.cargaDia(k, d); s.agenda += c.agenda; s.manual += c.manual; s.apoio += c.apoio; s.cap += c.cap; });
    s.total = s.agenda + s.manual + s.apoio;
    const base = s.cap || capNominal;
    s.pct = base ? s.total / base * 100 : 0;
    return s;
  }).filter(s => s.cap || s.total);
  if (!porDia.length) return <p className="vazio">Sem dias úteis no período.</p>;
  if (!capNominal) return <p className="vazio">Sem capacidade cadastrada para calcular a ocupação.</p>;

  const ymax = Math.max(100, Math.ceil(Math.max(...porDia.map(s => s.pct)) / 50) * 50);
  const marcas: number[] = [];
  for (let v = 0; v <= ymax; v += 50) marcas.push(v);
  const passo = Math.ceil(porDia.length / 8);
  return (
    <div className="grafico">
      <div className="g-y">{marcas.map(v => <span key={v} style={{ bottom: `${v / ymax * 100}%` }}>{v ? v + '%' : '0'}</span>)}</div>
      <div className="g-area">
        {marcas.filter(v => v && v !== 100).map(v => <span key={v} className="g-grade" style={{ bottom: `${v / ymax * 100}%` }} />)}
        <span className="g-cap" style={{ bottom: `${100 / ymax * 100}%` }} />
        <div className="g-barras">
          {porDia.map((s, i) => {
            const dt = deISO(s.d);
            const tip = `${dt.toLocaleDateString('pt-BR')}: ${Math.round(s.pct)}% da capacidade. Agenda ${fmtMin(s.agenda)}, apoios ${fmtMin(s.apoio)}, tarefas ${fmtMin(s.manual)}${s.cap ? `, capacidade ${fmtMin(s.cap)}` : ' (dia fora do expediente)'}`;
            return (
              <div key={s.d} className="g-col" tabIndex={0} data-tip={tip} aria-label={tip}>
                <div className="g-pilha" style={{ height: `${s.pct / ymax * 100}%` }}>
                  <i className="s-tarefa" style={{ flexGrow: s.manual }} /><i className="s-apoio" style={{ flexGrow: s.apoio }} /><i className="s-agenda" style={{ flexGrow: s.agenda }} />
                </div>
                {i % passo === 0 && <span className="g-rot">{ddmm(dt)}</span>}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function TempoResposta({ resp, m }: { resp: number[]; m: number }) {
  const total = resp.length;
  if (!total) return <p className="vazio">As respostas aparecem aqui quando chegam pelo Freshchat ou são marcadas na fila.</p>;
  const conta = (f: (v: number) => boolean) => resp.filter(f).length;
  const pct = (n: number) => Math.round(n / total * 100);
  const dentro: [string, number][] = [
    [`até ${fmtMin(m / 2)}`, conta(v => v <= m / 2)],
    [fmtFaixa(m / 2, m), conta(v => v > m / 2 && v <= m)]
  ];
  const fora: [string, number][] = [
    [fmtFaixa(m, m * 2), conta(v => v > m && v <= m * 2)],
    [fmtFaixa(m * 2, m * 4), conta(v => v > m * 2 && v <= m * 4)],
    [`mais de ${fmtMin(m * 4)}`, conta(v => v > m * 4)]
  ];
  const pDentro = pct(dentro.reduce((s, x) => s + x[1], 0));
  return (
    <>
      <div className="dist-grupo">
        <p className="dist-titulo t-verde">Dentro da meta · {pDentro}%</p>
        <ListaBarras itens={dentro} cor="var(--verde)" max={total} fmt={n => `${pct(n)}%`} />
      </div>
      <div className="dist-grupo">
        <p className="dist-titulo t-laranja">Fora da meta · {100 - pDentro}%</p>
        <ListaBarras itens={fora} cor="var(--laranja)" max={total} fmt={n => `${pct(n)}%`} />
      </div>
    </>
  );
}

interface RankingProps {
  titulo: string; itens: [string, number][]; cor: string; fmt?: (v: number) => string;
  todos: string; expandido: boolean; alternar: () => void; vazio: ReactNode;
}
function Ranking({ titulo, itens, cor, fmt = String, todos, expandido, alternar, vazio }: RankingProps) {
  const LIMITE = 5;
  const lista = expandido ? itens : itens.slice(0, LIMITE);
  return (
    <div className="painel">
      <div className="painel-cab">
        <h2>{titulo}</h2>
        {itens.length > LIMITE && <button className="link" type="button" onClick={alternar}>{expandido ? 'Ver menos' : todos}</button>}
      </div>
      {!itens.length ? <p className="vazio">{vazio}</p> : <ListaBarras itens={lista} cor={cor} max={itens[0][1]} fmt={fmt} />}
    </div>
  );
}

function ListaBarras({ itens, max, cor, fmt = String }: { itens: [string, number][]; max: number; cor: string; fmt?: (v: number) => string }) {
  return (
    <div className="lista-barras">
      {itens.map(([nome, v]) => (
        <div className="lb" key={nome}>
          <span className="lb-nome" title={nome}>{nome}</span>
          <span className="lb-valor">{fmt(v)}</span>
          <span className="lb-trilho"><i style={{ width: `${max ? v / max * 100 : 0}%`, background: cor }} /></span>
        </div>
      ))}
    </div>
  );
}

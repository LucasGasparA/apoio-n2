import type { ReactNode } from 'react';
import { useCtx } from '../contexto';
import { ZONAS, zonaDe, type Carga } from '../dados';
import { fmtMin } from '../util';

export function Avatar({ chave, classe = '' }: { chave: string; classe?: string }) {
  const { dados } = useCtx();
  return <span className={`avatar ${classe} cor-${dados.corDe(chave)}`} aria-hidden="true">{dados.avatarTxt(chave)}</span>;
}

export function Pessoa({ chave, sub, classeAvatar = '', semSub = false }: { chave: string; sub?: string; classeAvatar?: string; semSub?: boolean }) {
  const { dados } = useCtx();
  return (
    <div className="pessoa">
      <Avatar chave={chave} classe={classeAvatar} />
      <div className="pessoa-txt"><strong>{dados.nomeDe(chave)}</strong>{!semSub && <small>{sub ?? dados.timeDe(chave)}</small>}</div>
    </div>
  );
}

/** Assinatura do painel: a ocupação lida como zona de treino (5 faixas). */
export function BarraOcup({ c, compacta = false, extra = '' }: { c: Pick<Carga, 'agenda' | 'manual' | 'apoio' | 'cap'>; compacta?: boolean; extra?: string }) {
  const total = c.agenda + c.manual + c.apoio;
  const pct = c.cap ? Math.round(total / c.cap * 100) : 0;
  const z = zonaDe(pct);
  const tip = `Ocupação de ${pct}% (zona ${ZONAS[z - 1].toLowerCase()}): agenda ${fmtMin(c.agenda)}, apoios ${fmtMin(c.apoio)}, tarefas ${fmtMin(c.manual)}, capacidade ${fmtMin(c.cap)}.${extra ? ' ' + extra : ''}`;
  return (
    <span className="zona" data-tip={tip} role="img" aria-label={tip}>
      <span className="zona-barra">{[1, 2, 3, 4, 5].map(n => <i key={n} className={n <= z ? `z${n}` : ''} style={{ '--i': n } as React.CSSProperties} />)}</span>
      {!compacta && <span className={`zona-pct${z >= 4 ? ' t-alerta' : ''}`}>{pct}%</span>}
    </span>
  );
}

export interface KpiProps { rot: string; valor: ReactNode; sub?: string; cv?: string; cs?: string; extra?: ReactNode; }
export function Kpi({ rot, valor, sub = '', cv = '', cs = '', extra }: KpiProps) {
  return (
    <div className="kpi">
      <span className="kpi-rot">{rot}</span>
      <strong className={`kpi-valor ${cv}`}>{valor}</strong>
      {extra}
      {sub ? <span className={`kpi-sub ${cs}`}>{sub}</span> : null}
    </div>
  );
}

export function Legenda({ capacidade = false, style }: { capacidade?: boolean; style?: React.CSSProperties }) {
  return (
    <div className="legenda" aria-hidden="true" style={style}>
      <span><i className="s-agenda" />Agenda</span>
      <span><i className="s-apoio" />Apoios</span>
      <span><i className="s-tarefa" />Tarefas</span>
      {capacidade && <span><i className="tracejado" />Capacidade</span>}
    </div>
  );
}

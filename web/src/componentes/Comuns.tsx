import type { ReactNode } from 'react';
import { useCtx } from '../contexto';
import type { Carga } from '../dados';
import { fmtMin } from '../util';

export function Avatar({ chave, classe = '' }: { chave: string; classe?: string }) {
  const { dados } = useCtx();
  return <span className={`avatar ${classe} cor-${dados.corDe(chave)}`} aria-hidden="true">{dados.avatarTxt(chave)}</span>;
}

export function Pessoa({ chave, sub, classeAvatar = '' }: { chave: string; sub?: string; classeAvatar?: string }) {
  const { dados } = useCtx();
  return (
    <div className="pessoa">
      <Avatar chave={chave} classe={classeAvatar} />
      <div className="pessoa-txt"><strong>{dados.nomeDe(chave)}</strong><small>{sub ?? dados.timeDe(chave)}</small></div>
    </div>
  );
}

export function BarraOcup({ c }: { c: Pick<Carga, 'agenda' | 'manual' | 'apoio' | 'cap'> }) {
  const larg = (v: number) => (c.cap ? Math.min(100, v / c.cap * 100) : 0);
  const pct = c.cap ? Math.round((c.agenda + c.manual + c.apoio) / c.cap * 100) : 0;
  return (
    <span className="ocup" role="img" aria-label={`Ocupação de ${pct}%: agenda ${fmtMin(c.agenda)}, apoios ${fmtMin(c.apoio)}, tarefas ${fmtMin(c.manual)}`}>
      <i className="s-agenda" style={{ width: `${larg(c.agenda)}%` }} />
      <i className="s-apoio" style={{ width: `${larg(c.apoio)}%` }} />
      <i className="s-tarefa" style={{ width: `${larg(c.manual)}%` }} />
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

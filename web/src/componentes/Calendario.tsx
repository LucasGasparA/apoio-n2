/** Calendário (data única ou intervalo) na camada flutuante. */
import { useEffect, useRef, useState, type RefObject } from 'react';
import { Flutuante } from './Flutuante';
import { Icone } from './Icone';
import { dataBr, deISO, hojeISO, iso, MESES, somaDias } from '../util';

type Opcoes =
  | { intervalo?: false; valor: string; max?: string; aoEscolher: (d: string) => void }
  | { intervalo: true; ini: string; fim: string; max?: string; aoAplicar: (ini: string, fim: string) => void };

const primeiroDoMes = (d: string) => `${d.slice(0, 8)}01`;

export function Calendario({ ancora, onFechar, opcoes }: { ancora: RefObject<HTMLElement | null>; onFechar: (foco?: boolean) => void; opcoes: Opcoes }) {
  const [ini, setIni] = useState<string | null>(opcoes.intervalo ? opcoes.ini : null);
  const [fim, setFim] = useState<string | null>(opcoes.intervalo ? opcoes.fim : null);
  const [mes, setMes] = useState(() => primeiroDoMes((opcoes.intervalo ? opcoes.fim || opcoes.ini : opcoes.valor) || hojeISO()));
  const [foco, setFoco] = useState<string | null>(opcoes.intervalo ? opcoes.fim : opcoes.valor);
  const caixa = useRef<HTMLDivElement>(null);
  const max = opcoes.max;
  const hoje = hojeISO();

  useEffect(() => {
    const el = caixa.current;
    if (!el || !foco) return;
    const b = el.querySelector<HTMLElement>(`[data-d="${foco}"]:not([disabled])`)
      || el.querySelector<HTMLElement>('.cal-dia.selecionado, .cal-dia.ponta, .cal-dia.hoje')
      || el.querySelector<HTMLElement>('.cal-dia:not(.fora):not([disabled])');
    b?.focus();
  }, [foco, mes]);

  const d0 = deISO(mes);
  const ant = iso(new Date(d0.getFullYear(), d0.getMonth() - 1, 1));
  const prox = iso(new Date(d0.getFullYear(), d0.getMonth() + 1, 1));
  const inicio = somaDias(mes, -d0.getDay());

  const escolher = (d: string) => {
    if (!opcoes.intervalo) { onFechar(true); opcoes.aoEscolher(d); return; }
    if (!ini || fim) { setIni(d); setFim(null); }
    else if (d < ini) { setFim(ini); setIni(d); }
    else setFim(d);
    if (d.slice(0, 7) !== mes.slice(0, 7)) setMes(primeiroDoMes(d));
    setFoco(d);
  };

  const tecla = (ev: React.KeyboardEvent) => {
    const t = (ev.target as HTMLElement).closest<HTMLElement>('.cal-dia');
    const passo = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 } as Record<string, number>)[ev.key];
    if (!t || !passo) return;
    ev.preventDefault();
    const d = somaDias(t.dataset.d!, passo);
    if (max && d > max) return;
    if (d.slice(0, 7) !== mes.slice(0, 7)) setMes(primeiroDoMes(d));
    setFoco(d);
  };

  const dias = Array.from({ length: 42 }, (_, i) => somaDias(inicio, i));

  return (
    <Flutuante ancora={ancora} onFechar={onFechar} className="cal" role="dialog" ariaLabel="Escolher data">
      <div ref={caixa} onKeyDown={tecla}>
        <div className="cal-cab">
          <button type="button" className="cal-nav" aria-label="Mês anterior" onClick={() => setMes(ant)}><Icone nome="chevron-left" /></button>
          <strong>{MESES[d0.getMonth()].replace(/^./, c => c.toUpperCase())} de {d0.getFullYear()}</strong>
          <button type="button" className="cal-nav" aria-label="Próximo mês" disabled={!!max && prox > max} onClick={() => setMes(prox)}><Icone nome="chevron-right" /></button>
        </div>
        <div className="cal-semana" aria-hidden="true">{['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((s, i) => <span key={i}>{s}</span>)}</div>
        <div className="cal-dias">
          {dias.map(d => {
            const cls = ['cal-dia'];
            if (d.slice(0, 7) !== mes.slice(0, 7)) cls.push('fora');
            if (d === hoje) cls.push('hoje');
            if (opcoes.intervalo) {
              if (d === ini || d === fim) cls.push('ponta');
              else if (ini && fim && d > ini && d < fim) cls.push('no-intervalo');
            } else if (d === opcoes.valor) cls.push('selecionado');
            return (
              <button key={d} type="button" className={cls.join(' ')} data-d={d} disabled={!!max && d > max}
                aria-label={deISO(d).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                onClick={() => escolher(d)}>
                {deISO(d).getDate()}
              </button>
            );
          })}
        </div>
        <div className="cal-rodape">
          {opcoes.intervalo ? (
            <>
              <span>
                {!ini ? 'Escolha o primeiro dia'
                  : !fim ? <><strong>{dataBr(ini)}</strong> até…</>
                  : <><strong>{dataBr(ini)}</strong> até <strong>{dataBr(fim)}</strong></>}
              </span>
              <button type="button" className="btn primario pequeno" disabled={!(ini && fim)}
                onClick={() => { onFechar(true); opcoes.aoAplicar(ini!, fim!); }}>Aplicar</button>
            </>
          ) : (
            <>
              <span>{opcoes.valor ? <strong>{dataBr(opcoes.valor)}</strong> : null}</span>
              <button type="button" className="link" onClick={() => escolher(max && hoje > max ? max : hoje)}>Hoje</button>
            </>
          )}
        </div>
      </div>
    </Flutuante>
  );
}

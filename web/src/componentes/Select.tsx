/** Seleção no visual do painel (botão + lista flutuante), no lugar do <select> nativo. */
import { useEffect, useRef, useState } from 'react';
import { Flutuante } from './Flutuante';
import { Icone } from './Icone';

export interface Opcao { value: string; label: string; avatar?: string; cor?: string; }

interface Props {
  id?: string;
  value: string;
  opcoes: Opcao[];
  onChange: (v: string) => void;
  compacto?: boolean;
  vazio?: string;
  ariaLabel?: string;
}

function Conteudo({ o }: { o: Opcao }) {
  return (
    <>
      {o.avatar ? <span className={`avatar mini cor-${o.cor || 'cinza'}`} aria-hidden="true">{o.avatar}</span>
        : o.cor ? <i className={`bolinha cor-${o.cor}`} aria-hidden="true" /> : null}
      <span className="sel-txt">{o.label}</span>
    </>
  );
}

export function Select({ id, value, opcoes, onChange, compacto, vazio, ariaLabel }: Props) {
  const [aberto, setAberto] = useState(false);
  const gatilho = useRef<HTMLButtonElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const atual = opcoes.find(o => o.value === value) || (vazio ? undefined : opcoes[0]);
  const ehVazio = !atual || (atual.value === '' && !!vazio);

  useEffect(() => {
    if (!aberto) return;
    const alvo = lista.current?.querySelector<HTMLElement>('[aria-selected="true"]') || lista.current?.querySelector<HTMLElement>('.sel-opcao');
    alvo?.focus();
  }, [aberto]);

  const fechar = (foco?: boolean) => { setAberto(false); if (foco) gatilho.current?.focus(); };

  const teclaLista = (ev: React.KeyboardEvent) => {
    const bs = Array.from(lista.current?.querySelectorAll<HTMLElement>('.sel-opcao') || []);
    const i = bs.indexOf(document.activeElement as HTMLElement);
    const ir = (j: number) => { ev.preventDefault(); bs[(j + bs.length) % bs.length]?.focus(); };
    if (ev.key === 'ArrowDown') ir(i + 1);
    else if (ev.key === 'ArrowUp') ir(i - 1);
    else if (ev.key === 'Home') ir(0);
    else if (ev.key === 'End') ir(bs.length - 1);
    else if (ev.key === 'Tab') fechar();
  };

  return (
    <div className={`sel${compacto ? ' compacto' : ''}`}>
      <button
        ref={gatilho} id={id} type="button" className={`sel-gatilho${ehVazio ? ' vazio' : ''}`}
        aria-haspopup="listbox" aria-expanded={aberto} aria-label={ariaLabel}
        onClick={() => setAberto(a => !a)}
        onKeyDown={ev => { if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); setAberto(true); } }}
      >
        <span className="sel-valor">{ehVazio ? <span className="sel-txt">{vazio || 'Selecione'}</span> : <Conteudo o={atual!} />}</span>
        <Icone nome="chevron-down" className="gira" />
      </button>
      {aberto && (
        <Flutuante ancora={gatilho} onFechar={fechar} larguraDaAncora>
          <div className="sel-lista" role="listbox" ref={lista} onKeyDown={teclaLista}>
            {opcoes.map(o => (
              <button key={o.value} type="button" className="sel-opcao" role="option"
                aria-selected={o.value === value && !(o.value === '' && !!vazio)}
                onClick={() => { fechar(true); if (o.value !== value) onChange(o.value); }}>
                <Conteudo o={o} /><Icone nome="check" />
              </button>
            ))}
          </div>
        </Flutuante>
      )}
    </div>
  );
}

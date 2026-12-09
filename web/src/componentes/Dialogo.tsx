import { useEffect, useRef, type ReactNode } from 'react';
import { escFechouFlutuante } from './Flutuante';

interface Props {
  aberto: boolean;
  onFechar: () => void;
  className: string;
  labelledBy?: string;
  children: ReactNode;
}

/** <dialog> nativo em modo modal: Esc e clique no fundo fecham. */
export function Dialogo({ aberto, onFechar, className, labelledBy, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (aberto && !d.open) d.showModal();
    if (!aberto && d.open) d.close();
  }, [aberto]);
  return (
    <dialog
      ref={ref}
      className={className}
      aria-labelledby={labelledBy}
      onClose={() => { if (aberto) onFechar(); }}
      onCancel={ev => { if (escFechouFlutuante()) ev.preventDefault(); }}
      onClick={ev => { if (ev.target === ref.current) onFechar(); }}
    >
      {aberto ? children : null}
    </dialog>
  );
}

export function BotaoFechar({ onClick }: { onClick: () => void }) {
  return (
    <button className="fechar" type="button" aria-label="Fechar" onClick={onClick}>
      <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
    </button>
  );
}

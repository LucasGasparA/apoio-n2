/**
 * Camada flutuante (listas de seleção e calendário).
 * Fica dentro do diálogo aberto, quando houver, para aparecer acima dele.
 */
import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';

let flagEsc = false;
/** O Esc fechou uma lista/calendário? Então o diálogo por baixo não deve fechar junto. */
export const escFechouFlutuante = () => flagEsc;

interface Props {
  ancora: RefObject<HTMLElement | null>;
  onFechar: (devolverFoco?: boolean) => void;
  larguraDaAncora?: boolean;
  className?: string;
  role?: string;
  ariaLabel?: string;
  children: ReactNode;
}

export function Flutuante({ ancora, onFechar, larguraDaAncora, className = '', role, ariaLabel, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const fecharRef = useRef(onFechar);
  fecharRef.current = onFechar;

  const posicionar = () => {
    const el = ref.current, a = ancora.current;
    if (!el || !a) return;
    const r = a.getBoundingClientRect();
    el.style.width = larguraDaAncora ? `${Math.max(r.width, 180)}px` : '';
    el.style.left = '0px'; el.style.top = '0px';
    const m = el.getBoundingClientRect();
    const left = Math.min(r.left, innerWidth - m.width - 8);
    let top = r.bottom + 6;
    if (top + m.height > innerHeight - 8 && r.top - m.height - 6 > 8) top = r.top - m.height - 6;
    el.style.left = `${Math.max(8, left)}px`;
    el.style.top = `${Math.max(8, Math.min(top, innerHeight - m.height - 8))}px`;
  };

  useLayoutEffect(posicionar);

  useEffect(() => {
    const fora = (n: EventTarget | null) =>
      !(n instanceof Node) || !(ref.current?.contains(n) || ancora.current?.contains(n));
    const clique = (ev: MouseEvent) => { if (fora(ev.target)) fecharRef.current(); };
    const rolar = (ev: Event) => { if (fora(ev.target)) fecharRef.current(); };
    const tecla = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      ev.preventDefault();
      ev.stopPropagation();
      flagEsc = true;
      setTimeout(() => { flagEsc = false; }, 0);
      fecharRef.current(true);
    };
    document.addEventListener('mousedown', clique);
    document.addEventListener('keydown', tecla, true);
    addEventListener('scroll', rolar, true);
    addEventListener('resize', posicionar);
    return () => {
      document.removeEventListener('mousedown', clique);
      document.removeEventListener('keydown', tecla, true);
      removeEventListener('scroll', rolar, true);
      removeEventListener('resize', posicionar);
    };
  }, []);

  return <div ref={ref} className={`flutuante ${className}`} role={role} aria-label={ariaLabel}>{children}</div>;
}

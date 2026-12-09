/** Dica flutuante para qualquer elemento com data-tip (blocos da agenda, gráficos…). */
import { useEffect, useRef } from 'react';

export function Dica() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const dica = ref.current!;
    const mostrar = (alvo: Element, x: number, y: number) => {
      const t = alvo.getAttribute('data-tip');
      if (!t) { dica.hidden = true; return; }
      dica.textContent = t;
      dica.hidden = false;
      const r = dica.getBoundingClientRect();
      let left = x + 14, top = y + 16;
      if (left + r.width > innerWidth - 8) left = x - r.width - 14;
      if (top + r.height > innerHeight - 8) top = y - r.height - 12;
      dica.style.left = `${Math.max(8, left)}px`;
      dica.style.top = `${Math.max(8, top)}px`;
    };
    const mover = (ev: PointerEvent) => {
      const alvo = (ev.target as Element)?.closest?.('[data-tip]');
      if (alvo) mostrar(alvo, ev.clientX, ev.clientY); else dica.hidden = true;
    };
    const focar = (ev: FocusEvent) => {
      const alvo = (ev.target as Element)?.closest?.('[data-tip]');
      if (alvo && alvo.matches(':focus-visible')) { const r = alvo.getBoundingClientRect(); mostrar(alvo, r.left, r.bottom); }
    };
    const esconder = () => { dica.hidden = true; };
    document.addEventListener('pointermove', mover);
    document.addEventListener('focusin', focar);
    document.addEventListener('focusout', esconder);
    addEventListener('scroll', esconder, true);
    return () => {
      document.removeEventListener('pointermove', mover);
      document.removeEventListener('focusin', focar);
      document.removeEventListener('focusout', esconder);
      removeEventListener('scroll', esconder, true);
    };
  }, []);
  return <div className="dica" role="tooltip" ref={ref} hidden />;
}

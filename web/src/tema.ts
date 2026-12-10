import { useEffect, useState } from 'react';

export type PreferenciaTema = 'claro' | 'escuro' | 'sistema';
const CHAVE = 'carga-n2:tema';
const midia = () => window.matchMedia('(prefers-color-scheme: dark)');

function aplicar(p: PreferenciaTema) {
  const escuro = p === 'escuro' || (p === 'sistema' && midia().matches);
  document.documentElement.dataset.tema = escuro ? 'escuro' : 'claro';
}

/** Tema escolhido (claro, escuro ou o do sistema), lembrado neste navegador. */
export function useTema(): [PreferenciaTema, (p: PreferenciaTema) => void] {
  const [pref, setPref] = useState<PreferenciaTema>(() => {
    const v = localStorage.getItem(CHAVE);
    return v === 'claro' || v === 'escuro' ? v : 'sistema';
  });
  useEffect(() => {
    aplicar(pref);
    if (pref === 'sistema') localStorage.removeItem(CHAVE); else localStorage.setItem(CHAVE, pref);
    if (pref !== 'sistema') return;
    const m = midia();
    const ouvir = () => aplicar('sistema');
    m.addEventListener('change', ouvir);
    return () => m.removeEventListener('change', ouvir);
  }, [pref]);
  return [pref, setPref];
}

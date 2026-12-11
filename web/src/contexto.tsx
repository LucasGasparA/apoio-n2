import { createContext, useContext } from 'react';
import type { Dados } from './dados';

export type Vista = 'dia' | 'periodo' | 'equipe' | 'parametros' | 'acessos';

export interface Ctx {
  dados: Dados;
  vista: Vista;
  trocarVista: (v: Vista) => void;
  /** Garante que os dados cubram o intervalo (busca no servidor se preciso). */
  carregar: (ini: string, fim: string, forcar?: boolean) => Promise<Dados>;
  /** Busca de novo a faixa já carregada. */
  recarregar: () => Promise<void>;
  avisar: (texto: string, erro?: boolean) => void;
  abrirApoio: (linha: number) => void;
  abrirTarefa: () => void;
  abrirN2: (email: string) => void;
}

export const Contexto = createContext<Ctx | null>(null);

export function useCtx(): Ctx {
  const c = useContext(Contexto);
  if (!c) throw new Error('Contexto do painel ausente.');
  return c;
}

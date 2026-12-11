/** Contrato entre a API e o painel. Datas como timestamp em ms; dias como 'aaaa-mm-dd'. */

export type StatusApoio = 'Aguardando' | 'Respondido' | 'Sem registro';

export interface Params {
  expInicio: number;     // minutos desde 00:00
  expFim: number;
  diasUteis: number[];   // 0 = domingo
  metaMin: number;
  minPorApoio: number;
  capacidade: number;
  categorias: string[];
}

export interface MembroEquipe {
  email: string;
  nome: string;
  time: string;
  ativo: boolean;
  desde: number | null;
  capacidade: number;               // efetiva
  capacidadeSalva: number | '';     // '' = padrão
  apelido: string;                  // salvo ('' = primeiro nome)
}

export interface ApoioPainel {
  linha: number;        // id no banco
  id: string;           // id da interação
  url: string;
  n2: string;
  n2Nome: string;
  cliente: string;
  solicitante: string;
  grupo: string;
  criado: number;
  status: StatusApoio;
  respondido: number | null;
  por: string;
  corrido: number | null;
  util: number | null;
  insatisfeito: boolean;
  resumo: string;
}

export interface BlocoAgenda { n2: string; ini: number; fim: number; }

export interface TarefaPainel {
  id: string;
  dia: string;
  inicio: number | null;
  nome: string;
  n2: string;
  categoria: string;
  descricao: string;
  duracao: number;
  por: string;
}

export interface SincAgenda { quando: number; erros: Record<string, string>; }

export interface Painel {
  geradoEm: number;
  params: Params;
  equipe: MembroEquipe[];
  apoios: ApoioPainel[];
  agenda: BlocoAgenda[];
  manuais: TarefaPainel[];
  agendaSinc: SincAgenda | null;
  usuario: string;
  /** Banco preenchido pelo gerador de dados fictícios (npm run demo). */
  demo: boolean;
}

export type Papel = 'admin' | 'usuario';

export interface Usuario { email: string; nome: string; foto?: string; papel?: Papel; }

export interface Acesso {
  email: string;
  papel: Papel;
  /** Administrador definido em AUTH_ADMINS: não sai pela tela. */
  fixo: boolean;
  adicionadoPor: string;
  adicionadoEm: number | null;
}

export interface ConfigPublica {
  googleClientId: string | null;
  authDesativada: boolean;
}

export interface DadosN2 {
  emailOriginal?: string;
  nome: string;
  time: string;
  email: string;
  capacidade: number | '';
  apelido: string;
}

export interface DadosTarefa {
  email: string;
  data: string;
  inicio: string;
  categoria: string;
  descricao: string;
  duracao: number;
}

/** Agenda do Google conectada por um administrador (lê o livre/ocupado como essa pessoa). */
export interface ConexaoAgenda { conectada: boolean; quebrada?: boolean; email?: string; quando?: number; podeConectar: boolean; }

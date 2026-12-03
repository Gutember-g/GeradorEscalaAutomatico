export interface Intervalo {
  dataInicio: string;
  dataFim: string;
}

export type PerfilDisponibilidade =
  | 'SEM_RESTRICAO'
  | 'SOMENTE_DOMINGOS'
  | 'SOMENTE_DOMINGOS_HORARIOS'
  | 'FINS_DE_SEMANA'
  | 'SOMENTE_SEXTA_NOITE'
  | 'SEXTA_NOITE_FINS_DE_SEMANA'
  | 'EXCETO_SEXTA'
  | 'PERSONALIZADO';

export interface PerfilConfig {
  id: PerfilDisponibilidade;
  label: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
}

export const PERFIS_DISPONIBILIDADE: PerfilConfig[] = [
  {
    id: 'SEM_RESTRICAO',
    label: 'Sem restrição',
    badgeBg: 'bg-emerald-50',
    badgeText: 'text-emerald-700',
    badgeBorder: 'border-emerald-200'
  },
  {
    id: 'SOMENTE_DOMINGOS',
    label: 'Somente domingos',
    badgeBg: 'bg-indigo-50',
    badgeText: 'text-indigo-700',
    badgeBorder: 'border-indigo-200'
  },
  {
    id: 'SOMENTE_DOMINGOS_HORARIOS',
    label: 'Somente domingos em horários específicos',
    badgeBg: 'bg-purple-50',
    badgeText: 'text-purple-700',
    badgeBorder: 'border-purple-200'
  },
  {
    id: 'FINS_DE_SEMANA',
    label: 'Fins de semana',
    badgeBg: 'bg-amber-50',
    badgeText: 'text-amber-700',
    badgeBorder: 'border-amber-200'
  },
  {
    id: 'SOMENTE_SEXTA_NOITE',
    label: 'Somente sexta à noite',
    badgeBg: 'bg-blue-50',
    badgeText: 'text-blue-700',
    badgeBorder: 'border-blue-200'
  },
  {
    id: 'SEXTA_NOITE_FINS_DE_SEMANA',
    label: 'Sexta à noite + fins de semana',
    badgeBg: 'bg-cyan-50',
    badgeText: 'text-cyan-700',
    badgeBorder: 'border-cyan-200'
  },
  {
    id: 'EXCETO_SEXTA',
    label: 'Não pode às sextas-feiras',
    badgeBg: 'bg-rose-50',
    badgeText: 'text-rose-700',
    badgeBorder: 'border-rose-200'
  },
  {
    id: 'PERSONALIZADO',
    label: 'Personalizado',
    badgeBg: 'bg-slate-100',
    badgeText: 'text-slate-700',
    badgeBorder: 'border-slate-300'
  }
];

export interface Colaborador {
  id?: number;
  nome: string;
  telefone?: string;
  naoTrabalharCom?: number[];
  preferenciaTrabalharCom?: number[];
  perfilDisponibilidade?: PerfilDisponibilidade;
  horariosDomingo?: string[];
}

export interface Evento {
  id?: number;
  nome: string;
  data: string;
  horaInicio: string;
  vagasNecessarias: number;
  corLiturgica?: string;
}

export interface ImportarEventosLoteRequest {
  eventos: Evento[];
  atualizarExistentes?: boolean;
}

export interface ImportarEventosLoteResponse {
  criados: number;
  atualizados: number;
  ignorados: number;
  eventosSalvos: Evento[];
  erros: string[];
}

export interface Alocacao {
  id: number;
  eventoId: number;
  colaboradorId: number;
  colaboradorNome: string;
  colaboradorTelefone?: string;
}

export interface Escala {
  id: number;
  nome: string;
  dataInicio: string;
  dataFim: string;
  eventos: Evento[];
  alocacoes: Alocacao[];
  avisos?: string[];
}

export interface StatusEvento {
  eventoId?: number;
  nome: string;
  data: string;
  horaInicio: string;
  corLiturgica?: string;
  vagasNecessarias: number;
  vagasPreenchidas: number;
  status: 'TOTALMENTE_PREENCHIDO' | 'PARCIALMENTE_PREENCHIDO' | 'NAO_PREENCHIDO';
  motivo: string;
  ministros?: string[];
}

export interface RelatorioGeracao {
  escalaId: number;
  nomeEscala: string;
  totalVagas: number;
  vagasPreenchidas: number;
  vagasRestantes: number;
  statusEventos: StatusEvento[];
  avisos?: string[];
}

export interface Disponibilidade {
  eventoId: number;
  nomeEvento: string;
  data: string;
  horaInicio: string;
  indisponivel: boolean;
}

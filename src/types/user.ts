export interface Notificacao {
  id: string;
  titulo: string;
  texto: string;
  lida: boolean;
  data: string;
}

export interface MissaoDiaria {
  id: string;
  desc: string;
  meta: number;
  progresso: number;
  resgatada: boolean;
}

export interface MissoesDiarias {
  dataReset: string;
  lista: MissaoDiaria[];
}

export interface Estatisticas {
  diasSeguidos?: number;
  pacotesAbertos?: number;
  cartasRecicladas?: number;
  batalhasVencidas?: number;
  trocasFeitas?: number;
  moedasGastas?: number;
  totalCartas?: number;
}

export interface Inventario {
  pacoteGratis?: number;
  pacoteBasico?: number;
  pacotePremium?: number;
}

export interface Deck {
  nome: string;
  icone: string;
  cartas: string[];
}

export interface ConviteAmizade {
  uid: string;
  nome: string;
  foto?: string;
  nivel?: number;
}

export interface UserData {
  nome?: string;
  nomeDisplay?: string;
  moedas?: number;
  fragmentos?: number;
  nivel?: number;
  xp?: number;
  fotoPerfil?: string;
  colecao?: Record<string, number>;
  inventario?: Inventario;
  badges?: Record<string, boolean>;
  estatisticas?: Estatisticas;
  missoesDiarias?: MissoesDiarias;
  notificacoes?: Notificacao[];
  ultimoLogin?: string;
  ultimoResgateDiario?: string;
  boasVindasLida?: boolean;
  amigos?: string[];
  convitesAmizade?: ConviteAmizade[];
  decks?: Record<string, Deck>;
  deckPadrao?: string;
}

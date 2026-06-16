export interface BadgeInfo {
  nome: string;
  descricao: string;
  imagem: string;
}

export const INFO_BADGES: Record<string, BadgeInfo> = {
    "badge-001": {
        nome: "Starter Pack",
        descricao: "Completou as 52 primeiras cartas da coleção.",
        imagem: "badges/badge-001.png"
    },
    "badge-002": {
        nome: "Coleção SP",
        descricao: "Completou as cartas 020, 036 e 045.",
        imagem: "badges/badge-002.png"
    },
    "badge-003": {
        nome: "Viciado",
        descricao: "Fez login durante 20 dias seguidos.",
        imagem: "badges/badge-003.png"
    },
    "badge-004": {
        nome: "Troca Troca",
        descricao: "Fez 20 trocas ao todo.",
        imagem: "badges/badge-004.png"
    },
    "badge-005": {
        nome: "Guerreiro",
        descricao: "Ganhou 30 batalhas.",
        imagem: "badges/badge-005.png"
    },
    "badge-006": {
        nome: "Reciclador",
        descricao: "Reciclou 30 cartas.",
        imagem: "badges/badge-006.png"
    },
    "badge-007": {
        nome: "Consumidor",
        descricao: "Gastou 3000 moedas na loja.",
        imagem: "badges/badge-007.png"
    },
    "badge-008": {
        nome: "Pacotinhos!",
        descricao: "Abriu 30 pacotes.",
        imagem: "badges/badge-008.png"
    },
    "badge-009": {
        nome: "Coleção Natal",
        descricao: "Completou as cartas de natal 009 e 027.",
        imagem: "badges/badge-009.png"

     },
    "badge-010": {
        nome: "Campeão do 1° Torneio",
        descricao: "Ganhou o 1° Torneio de Supercards Eliminatórias Md3",
        imagem: "badges/badge-010.png"    
     },
    "badge-011": {
        nome: "Campeão Brasileirão Supercards 2026",
        descricao: "Ganhou o Brasileirão Supercards de 2026",
        imagem: "badges/badge-011.png" 
    }
};

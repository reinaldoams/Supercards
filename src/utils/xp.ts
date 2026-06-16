import type { Notificacao } from '../types/user';

export function calcularXPMaximo(nivel: number): number {
  if (nivel >= 1 && nivel <= 5) return 200;
  if (nivel >= 6 && nivel <= 15) return 750;
  if (nivel >= 16 && nivel <= 25) return 1600;
  return 3000;
}

export interface LevelUpResult {
  xp: number;
  nivel: number;
  bonusMoedas: number;
  subiuNivel: boolean;
  pacotesBasicos: number;
  pacotesPremium: number;
  notificacoesNovas: Notificacao[];
  msgLevelUpPopup: string;
}

export function processLevelUp(
  nivelInicial: number,
  xpInicial: number,
  xpGanho: number,
): LevelUpResult {
  let nivel = nivelInicial;
  let xp = xpInicial + xpGanho;
  let bonusMoedas = 0;
  let subiuNivel = false;
  let pacotesBasicos = 0;
  let pacotesPremium = 0;
  const notificacoesNovas: Notificacao[] = [];
  let msgLevelUpPopup = '';

  let xpMaximo = calcularXPMaximo(nivel);

  while (xp >= xpMaximo && nivel < 30) {
    xp -= xpMaximo;
    nivel++;
    subiuNivel = true;
    bonusMoedas += 30;
    pacotesBasicos++;

    let textoRecompensaNotif = '1 Pacote Básico e 30 Moedas';

    if (nivel === 10 || nivel === 20 || nivel === 30) {
      pacotesPremium++;
      msgLevelUpPopup = `🎉 LEVEL UP! Nível ${nivel} alcançado!<br><span class="text-xs">Recompensas: 1 Pacote Básico, 1 Pacote Premium e 30 <img src="/moedas.png" class="inline w-4 h-4 ml-0.5 align-text-bottom"></span>`;
      textoRecompensaNotif = '1 Pacote Básico, 1 Pacote Premium e 30 Moedas';
    } else {
      msgLevelUpPopup = `🎉 LEVEL UP! Nível ${nivel} alcançado!<br><span class="text-xs">Recompensas: 1 Pacote Básico e 30 <img src="/moedas.png" class="inline w-4 h-4 ml-0.5 align-text-bottom"></span>`;
    }

    notificacoesNovas.push({
      id: `notif_${Date.now()}_nivel${nivel}`,
      titulo: `🎉 Level Up: Nível ${nivel}`,
      texto: `Parabéns! Você alcançou o Nível ${nivel}.\nRecompensas recebidas: ${textoRecompensaNotif}.`,
      lida: false,
      data: new Date().toISOString(),
    });

    xpMaximo = calcularXPMaximo(nivel);
  }

  return {
    xp,
    nivel,
    bonusMoedas,
    subiuNivel,
    pacotesBasicos,
    pacotesPremium,
    notificacoesNovas,
    msgLevelUpPopup,
  };
}

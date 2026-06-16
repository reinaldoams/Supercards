import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  arrayUnion,
  doc,
  getDoc,
  increment,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import PageLayout from '../components/PageLayout';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { INFO_CARTAS, TABELA_FRAGMENTOS } from '../data/cartas';
import { db } from '../lib/firebase';
import type { Notificacao, UserData } from '../types/user';
import { obterGameDay } from '../utils/gameDay';
import { calcularXPMaximo, processLevelUp } from '../utils/xp';

const TOTAL_CARTAS = 52;

export default function CollectionPage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const { showToast } = useToast();

  const [dados, setDados] = useState<UserData | null>(null);
  const [colecaoJogador, setColecaoJogador] = useState<Record<string, number>>({});
  const [cartaAtivaNoModal, setCartaAtivaNoModal] = useState<string | null>(null);
  const [showModalCarta, setShowModalCarta] = useState(false);
  const [showModalReciclar, setShowModalReciclar] = useState(false);
  const [isReciclando, setIsReciclando] = useState(false);
  const tempoInativo = useRef(0);

  const nivel = dados?.nivel || 1;
  const xpAtual = dados?.xp || 0;
  const xpMaximo = calcularXPMaximo(nivel);
  const porcentagemXp = Math.min((xpAtual / xpMaximo) * 100, 100);

  const checarBadgesDeColecao = useCallback(
    async (dadosAtuais: UserData, colecao: Record<string, number>, userRef: ReturnType<typeof doc>) => {
      const badgesJogador = { ...(dadosAtuais.badges || {}) };
      let ganhouBadge = false;
      let qtdBadges = 0;
      const notificacoesNovas: Notificacao[] = [];

      if (!badgesJogador['badge-001']) {
        let temTodas = true;
        for (let i = 1; i <= 52; i++) {
          const id = String(i).padStart(3, '0');
          if (!colecao[id] || colecao[id] <= 0) {
            temTodas = false;
            break;
          }
        }
        if (temTodas) {
          badgesJogador['badge-001'] = true;
          ganhouBadge = true;
          qtdBadges++;
        }
      }

      if (!badgesJogador['badge-002']) {
        if ((colecao['020'] || 0) > 0 && (colecao['036'] || 0) > 0 && (colecao['045'] || 0) > 0) {
          badgesJogador['badge-002'] = true;
          ganhouBadge = true;
          qtdBadges++;
        }
      }

      if (!badgesJogador['badge-009']) {
        if ((colecao['009'] || 0) > 0 && (colecao['027'] || 0) > 0) {
          badgesJogador['badge-009'] = true;
          ganhouBadge = true;
          qtdBadges++;
        }
      }

      if (!ganhouBadge) return;

      const bonusXpBadge = 50 * qtdBadges;
      const bonusMoedasBadge = 50 * qtdBadges;

      notificacoesNovas.push({
        id: 'notif_' + Date.now() + '_badgescolecao',
        titulo: '🏆 Conquistas de Coleção',
        texto: `Você completou coleções e ganhou ${qtdBadges} badge(s)!\nRecompensas: ${bonusXpBadge} XP e ${bonusMoedasBadge} Moedas.`,
        lida: false,
        data: new Date().toISOString(),
      });

      const levelUp = processLevelUp(dadosAtuais.nivel || 1, dadosAtuais.xp || 0, bonusXpBadge);
      const bonusMoedas = bonusMoedasBadge + levelUp.bonusMoedas;
      notificacoesNovas.push(...levelUp.notificacoesNovas);

      const docAtualizacao: Record<string, unknown> = {
        badges: badgesJogador,
        xp: levelUp.xp,
        nivel: levelUp.nivel,
        moedas: increment(bonusMoedas),
      };

      if (levelUp.pacotesBasicos > 0 || levelUp.pacotesPremium > 0) {
        docAtualizacao.inventario = dadosAtuais.inventario || {};
        if (levelUp.pacotesBasicos > 0) {
          (docAtualizacao.inventario as Record<string, unknown>).pacoteBasico = increment(
            levelUp.pacotesBasicos,
          );
        }
        if (levelUp.pacotesPremium > 0) {
          (docAtualizacao.inventario as Record<string, unknown>).pacotePremium = increment(
            levelUp.pacotesPremium,
          );
        }
      }

      if (notificacoesNovas.length > 0) {
        docAtualizacao.notificacoes = arrayUnion(...notificacoesNovas);
      }

      await setDoc(userRef, docAtualizacao, { merge: true });

      setDados((prev) =>
        prev
          ? {
              ...prev,
              badges: badgesJogador,
              xp: levelUp.xp,
              nivel: levelUp.nivel,
              moedas: (prev.moedas || 0) + bonusMoedas,
            }
          : prev,
      );

      showToast(
        `🏆 NOVA(S) CONQUISTA(S)!<br><span class="text-xs font-normal">Você completou coleções e ganhou ${qtdBadges} badge(s).</span><br><span class="text-sm">Recompensa: +${bonusXpBadge} XP e +${bonusMoedasBadge} <img src="/moedas.png" class="inline w-4 h-4 align-text-bottom"></span>`,
      );
      if (levelUp.subiuNivel) {
        setTimeout(() => showToast(levelUp.msgLevelUpPopup), 600);
      }
    },
    [showToast],
  );

  useEffect(() => {
    if (loading) return;
    if (!user) {
      navigate('/', { replace: true });
      return;
    }

    const carregar = async () => {
      const userRef = doc(db, 'users', user.uid);
      const snap = await getDoc(userRef);

      if (snap.exists()) {
        const dadosUser = snap.data() as UserData;
        setDados(dadosUser);
        const colecao = dadosUser.colecao || {};
        setColecaoJogador(colecao);
        await checarBadgesDeColecao(dadosUser, colecao, userRef);
      }
    };

    void carregar();
  }, [user, loading, navigate, checarBadgesDeColecao]);

  useEffect(() => {
    const resetarTempo = () => {
      tempoInativo.current = 0;
    };
    window.addEventListener('mousemove', resetarTempo);
    window.addEventListener('touchstart', resetarTempo);
    window.addEventListener('keydown', resetarTempo);
    const interval = setInterval(() => {
      tempoInativo.current += 60000;
      if (tempoInativo.current >= 1800000) navigate('/menu');
    }, 60000);
    return () => {
      window.removeEventListener('mousemove', resetarTempo);
      window.removeEventListener('touchstart', resetarTempo);
      window.removeEventListener('keydown', resetarTempo);
      clearInterval(interval);
    };
  }, [navigate]);

  const abrirModal = (id: string, quantidade: number) => {
    if (quantidade <= 0) return;
    setCartaAtivaNoModal(id);
    setShowModalCarta(true);
  };

  const abrirConfirmacaoReciclar = () => {
    if (!cartaAtivaNoModal) return;
    const quantidade = colecaoJogador[cartaAtivaNoModal] || 0;
    if (quantidade <= 0) return;
    setShowModalReciclar(true);
  };

  const confirmarReciclar = async () => {
    if (!cartaAtivaNoModal || isReciclando || !user) return;

    const quantidadeAtual = colecaoJogador[cartaAtivaNoModal] || 0;
    if (quantidadeAtual <= 0) {
      setShowModalReciclar(false);
      return;
    }

    setIsReciclando(true);
    const info = INFO_CARTAS[cartaAtivaNoModal as keyof typeof INFO_CARTAS];
    const ganhoFragmentos = TABELA_FRAGMENTOS[info.raridade];

    try {
      const userRef = doc(db, 'users', user.uid);
      const snap = await getDoc(userRef);
      const dadosAtuais = snap.exists() ? (snap.data() as UserData) : {};

      let cartasRecicladas = (dadosAtuais.estatisticas?.cartasRecicladas || 0) + 1;
      const badgesJogador = { ...(dadosAtuais.badges || {}) };
      let ganhouBadgeReciclagem = false;
      const notificacoesNovas: Notificacao[] = [];

      if (cartasRecicladas >= 30 && !badgesJogador['badge-006']) {
        badgesJogador['badge-006'] = true;
        ganhouBadgeReciclagem = true;
        notificacoesNovas.push({
          id: 'notif_' + Date.now() + '_badge006',
          titulo: '🏆 Conquista: Reciclador',
          texto: 'Você reciclou 30 cartas!\nRecompensas: 50 XP e 50 Moedas.',
          lida: false,
          data: new Date().toISOString(),
        });
      }

      const pacoteMissoes = { ...(dadosAtuais.missoesDiarias || { dataReset: '', lista: [] }) };
      const hoje = obterGameDay();
      let atualizouMissao = false;
      let msgMissaoProgresso = '';

      if (pacoteMissoes.dataReset === hoje && pacoteMissoes.lista) {
        pacoteMissoes.lista.forEach((m) => {
          if (m.id === 'reciclar' && m.progresso < m.meta) {
            m.progresso++;
            atualizouMissao = true;
            msgMissaoProgresso = `🎯 Progresso: ${m.desc}`;
          }
        });
      }

      const docAtualizacao: Record<string, unknown> = {
        [`colecao.${cartaAtivaNoModal}`]: increment(-1),
        fragmentos: increment(ganhoFragmentos),
        'estatisticas.cartasRecicladas': increment(1),
        'estatisticas.totalCartas': increment(-1),
        badges: badgesJogador,
      };

      if (atualizouMissao) docAtualizacao.missoesDiarias = pacoteMissoes;

      let msgLevelUp = '';
      if (ganhouBadgeReciclagem) {
        const levelUp = processLevelUp(dadosAtuais.nivel || 1, dadosAtuais.xp || 0, 50);
        docAtualizacao.xp = levelUp.xp;
        docAtualizacao.nivel = levelUp.nivel;
        docAtualizacao.moedas = increment(50 + levelUp.bonusMoedas);
        if (levelUp.pacotesBasicos > 0) {
          docAtualizacao['inventario.pacoteBasico'] = increment(levelUp.pacotesBasicos);
        }
        if (levelUp.pacotesPremium > 0) {
          docAtualizacao['inventario.pacotePremium'] = increment(levelUp.pacotesPremium);
        }
        notificacoesNovas.push(...levelUp.notificacoesNovas);
        if (levelUp.subiuNivel) msgLevelUp = levelUp.msgLevelUpPopup;
      }

      if (notificacoesNovas.length > 0) {
        docAtualizacao.notificacoes = arrayUnion(...notificacoesNovas);
      }

      await updateDoc(userRef, docAtualizacao);

      const novaQtd = quantidadeAtual - 1;
      setColecaoJogador((prev) => ({ ...prev, [cartaAtivaNoModal]: novaQtd }));
      setShowModalReciclar(false);
      if (novaQtd === 0) setShowModalCarta(false);

      showToast(`Carta reciclada! Você ganhou ${ganhoFragmentos} fragmento(s).`);

      let atraso = 500;
      if (atualizouMissao) {
        setTimeout(() => showToast(msgMissaoProgresso), atraso);
        atraso += 500;
      }
      if (ganhouBadgeReciclagem) {
        setTimeout(
          () =>
            showToast(
              `🏆 NOVA CONQUISTA!<br><span class="text-xs font-normal">Badge: Reciclador (Reciclou 30 cartas).</span><br><span class="text-sm">Recompensa: +50 XP e +50 <img src="/moedas.png" class="inline w-4 h-4 align-text-bottom"></span>`,
            ),
          atraso,
        );
        atraso += 500;
      }
      if (msgLevelUp) setTimeout(() => showToast(msgLevelUp), atraso);
    } catch (error) {
      console.error('Erro ao reciclar:', error);
      showToast('Ocorreu um erro ao reciclar a carta.');
      setShowModalReciclar(false);
    } finally {
      setIsReciclando(false);
    }
  };

  const cartaModalInfo = cartaAtivaNoModal
    ? INFO_CARTAS[cartaAtivaNoModal as keyof typeof INFO_CARTAS]
    : null;

  return (
    <PageLayout className="relative gap-4">
      <header className="mb-4 mt-4 flex items-center gap-4">
        <div className="relative flex-shrink-0">
          <div className="relative flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border-2 border-[#bc7bd4] bg-[#dca3e8] text-xl font-black text-[#7a32a8] shadow-lg">
            {!dados?.fotoPerfil && <span>FOTO</span>}
            {dados?.fotoPerfil && (
              <img
                src={`/${dados.fotoPerfil}`}
                alt=""
                className="absolute inset-0 h-full w-full object-cover"
              />
            )}
          </div>
          <div className="absolute -bottom-2 left-1/2 z-30 flex h-8 w-8 -translate-x-1/2 items-center justify-center rounded-full border-2 border-[#dca3e8] bg-[#bc7bd4] shadow-md">
            <span className="text-sm font-black text-[#7a32a8]">{nivel}</span>
          </div>
        </div>

        <div className="flex flex-grow flex-col justify-center gap-2">
          <div className="flex w-full items-center gap-2">
            <div className="flex flex-grow items-center justify-center overflow-hidden rounded-full bg-[#dca3e8] px-3 py-2 shadow-md">
              <span className="max-w-[130px] truncate text-base font-black uppercase tracking-wide text-[#7a32a8]">
                {(user?.displayName || dados?.nomeDisplay || dados?.nome || 'JOGADOR').toUpperCase()}
              </span>
            </div>
            <div className="flex flex-shrink-0 items-center justify-center gap-1 rounded-full bg-[#dca3e8] px-3 py-2 shadow-md">
              <span className="text-sm font-black text-[#7a32a8]">{dados?.moedas || 0}</span>
              <img src="/moedas.png" alt="" className="h-4 w-4 object-contain" />
            </div>
          </div>
          <div className="mt-1 flex w-full flex-col items-center">
            <div className="h-3 w-full overflow-hidden rounded-full border border-[#dca3e8] bg-transparent shadow-inner">
              <div
                className="h-full bg-[#dca3e8] transition-all duration-500"
                style={{ width: `${porcentagemXp}%` }}
              />
            </div>
            <span className="mt-1 text-[10px] font-bold text-white">
              {xpAtual}/{xpMaximo} xp
            </span>
          </div>
        </div>
      </header>

      <main className="relative mb-2 flex flex-grow flex-col overflow-hidden rounded-[2rem] bg-[#dca3e8] p-4 shadow-xl">
        <h1 className="mb-4 text-center text-xl font-black text-[#7a32a8] drop-shadow-sm">COLEÇÃO</h1>
        <div className="no-scrollbar grid flex-grow grid-cols-4 gap-2 overflow-y-auto pb-10">
          {Array.from({ length: TOTAL_CARTAS }, (_, i) => {
            const idFormatado = String(i + 1).padStart(3, '0');
            const info = INFO_CARTAS[idFormatado as keyof typeof INFO_CARTAS];
            const quantidade = colecaoJogador[idFormatado] || 0;
            const possuiCarta = quantidade > 0;
            const imagemExibida = possuiCarta
              ? info.miniatura || info.imagem
              : 'fundo_carta.png';

            return (
              <div
                key={idFormatado}
                role={possuiCarta ? 'button' : undefined}
                tabIndex={possuiCarta ? 0 : undefined}
                onClick={() => possuiCarta && abrirModal(idFormatado, quantidade)}
                onKeyDown={(e) => {
                  if (possuiCarta && (e.key === 'Enter' || e.key === ' ')) {
                    abrirModal(idFormatado, quantidade);
                  }
                }}
                className={`flex transform flex-col items-center transition-transform hover:scale-105 ${
                  possuiCarta ? 'cursor-pointer' : 'carta-bloqueada pointer-events-none grayscale brightness-[0.4]'
                }`}
              >
                <span className="mb-0.5 text-[10px] font-black text-black">{idFormatado}</span>
                <div
                  className={`relative flex aspect-[2.5/3.5] w-full items-center justify-center overflow-hidden rounded-md border-2 border-transparent bg-gray-800 shadow-md ${
                    possuiCarta ? 'hover:border-[#8b3dff]' : ''
                  }`}
                >
                  <img src={`/${imagemExibida}`} alt="" className="h-full w-full object-cover" />
                  {possuiCarta && (
                    <div className="absolute bottom-1 right-1 rounded-full border border-white/40 bg-black/80 px-1.5 py-0.5 text-[9px] font-black text-white shadow-md">
                      x{quantidade}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </main>

      <footer className="pointer-events-none absolute bottom-4 left-0 z-10 mt-auto flex w-full justify-center pb-2">
        <button
          type="button"
          onClick={() => navigate('/menu')}
          className="pointer-events-auto rounded-full border-2 border-[#dca3e8] bg-[#7a32a8] px-8 py-2 font-black text-white shadow-lg transition-transform hover:-translate-y-1 hover:bg-purple-600"
        >
          VOLTAR
        </button>
      </footer>

      {showModalCarta && cartaModalInfo && cartaAtivaNoModal && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <h2 className="mb-4 px-4 text-center text-2xl font-black text-white drop-shadow-lg">
            {cartaModalInfo.nome.toUpperCase()}
          </h2>
          <img
            src={`/${cartaModalInfo.imagem}`}
            alt="Carta"
            className="mb-6 w-[80%] max-w-xs rounded-lg object-contain drop-shadow-2xl"
          />
          <div className="flex w-[80%] max-w-xs justify-center gap-2">
            <div className="flex items-center justify-center whitespace-nowrap rounded-full border-2 border-transparent bg-[#dca3e8] px-3 py-2 text-xs font-black text-black shadow-md">
              CÓPIAS: <span className="ml-1">{colecaoJogador[cartaAtivaNoModal] || 0}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowModalCarta(false);
                setCartaAtivaNoModal(null);
              }}
              className="whitespace-nowrap rounded-full border-2 border-transparent bg-[#dca3e8] px-4 py-2 text-xs font-black text-black shadow-md transition-colors hover:bg-[#bc7bd4]"
            >
              RETORNAR
            </button>
            <button
              type="button"
              onClick={abrirConfirmacaoReciclar}
              className="whitespace-nowrap rounded-full border-2 border-red-800 bg-red-600 px-4 py-2 text-xs font-black text-white shadow-md transition-transform hover:scale-105 hover:bg-red-700"
            >
              RECICLAR
            </button>
          </div>
        </div>
      )}

      {showModalReciclar && cartaModalInfo && (
        <div className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-black/90 p-4 backdrop-blur-md">
          <div className="flex w-full max-w-xs flex-col items-center gap-4 rounded-2xl border-4 border-red-600 bg-[#dca3e8] p-6 text-center shadow-2xl">
            <h2 className="mb-2 text-xl font-black uppercase tracking-wider text-red-600">Atenção!</h2>
            <p className="text-sm font-bold text-[#7a32a8]">
              Deseja mesmo reciclar a carta <br />
              <span className="text-base font-black uppercase text-black">{cartaModalInfo.nome}</span>?
            </p>
            <p className="mb-4 text-xs font-bold text-[#7a32a8]">
              Você receberá{' '}
              <span className="font-black text-black">
                {TABELA_FRAGMENTOS[cartaModalInfo.raridade]}
              </span>{' '}
              fragmentos. Esta ação não pode ser desfeita.
            </p>
            <div className="flex w-full gap-3">
              <button
                type="button"
                onClick={() => setShowModalReciclar(false)}
                className="flex-1 rounded-full bg-[#7a32a8] py-3 text-xs font-black uppercase text-white shadow-md transition-colors hover:bg-purple-600"
              >
                CANCELAR
              </button>
              <button
                type="button"
                onClick={() => void confirmarReciclar()}
                disabled={isReciclando}
                className="flex-1 rounded-full bg-red-600 py-3 text-xs font-black uppercase text-white shadow-md transition-transform hover:scale-105 hover:bg-red-700 disabled:opacity-60"
              >
                {isReciclando ? '⏳...' : 'CONFIRMAR'}
              </button>
            </div>
          </div>
        </div>
      )}
    </PageLayout>
  );
}

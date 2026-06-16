import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  deleteDoc,
  doc,
  getDoc,
  increment,
  onSnapshot,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { INFO_CARTAS } from '../data/cartas';
import { db } from '../lib/firebase';
import type { UserData } from '../types/user';
import { processLevelUp } from '../utils/xp';

type JogadorRole = 'jogador1' | 'jogador2';

interface JogadorPartida {
  uid: string;
  nome: string;
  foto?: string;
  deck: string[];
  mao?: string[];
  pilhaVitorias?: string[];
  cartaJogada?: string | null;
}

interface ClashData {
  id1: string;
  val1: number;
  id2: string;
  val2: number;
}

interface PartidaData {
  status: string;
  statusTurno: string;
  turnoAtual?: number;
  quemAtaca?: string;
  atributoTurno?: string | null;
  vencedorTurno?: string | null;
  nomeVencedorTurno?: string | null;
  chaveVencedor?: string | null;
  valorDesempate?: number | null;
  clashData?: ClashData | null;
  jogador1: JogadorPartida;
  jogador2: JogadorPartida;
}

type AtributoCarta = 'aura' | 'fofura' | 'diversao' | 'aleatoriedade';

const ATRIBUTOS: AtributoCarta[] = ['aura', 'fofura', 'diversao', 'aleatoriedade'];

function shuffle<T>(array: T[]): T[] {
  const arr = [...array];
  let currentIndex = arr.length;
  while (currentIndex > 0) {
    const randomIndex = Math.floor(Math.random() * currentIndex);
    currentIndex--;
    [arr[currentIndex], arr[randomIndex]] = [arr[randomIndex], arr[currentIndex]];
  }
  return arr;
}

function imgPath(path?: string): string {
  if (!path) return '/fundo_carta.png';
  return path.startsWith('/') ? path : `/${path}`;
}

export default function ArenaPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, loading } = useAuth();
  const { showToast } = useToast();

  const [dadosSala, setDadosSala] = useState<PartidaData | null>(null);
  const [salaId, setSalaId] = useState<string | null>(null);
  const [minhaRole, setMinhaRole] = useState<JogadorRole | null>(null);
  const [oppRole, setOppRole] = useState<JogadorRole | null>(null);
  const [isHost, setIsHost] = useState(false);

  const [isTorneio, setIsTorneio] = useState(false);
  const [torneioId, setTorneioId] = useState<string | null>(null);
  const [torneioOpp, setTorneioOpp] = useState<string | null>(null);

  const [cartaFocadaId, setCartaFocadaId] = useState<string | null>(null);
  const [showModalZoom, setShowModalZoom] = useState(false);
  const [showModalEmbate, setShowModalEmbate] = useState(false);
  const [showModalDesistir, setShowModalDesistir] = useState(false);
  const [showModalFimEtapa, setShowModalFimEtapa] = useState(false);
  const [showModalResultadoFinal, setShowModalResultadoFinal] = useState(false);
  const [showRecompensasFinal, setShowRecompensasFinal] = useState(false);
  const [textoVitoria, setTextoVitoria] = useState('');
  const [fimTitulo, setFimTitulo] = useState('CARTAS GANHAS POR');
  const [fimPontos, setFimPontos] = useState('0 PTS');
  const [fimGridCartas, setFimGridCartas] = useState<{ id: string; img: string }[]>([]);
  const [clashWinner, setClashWinner] = useState<'jogador1' | 'jogador2' | 'empate' | null>(null);
  const [forcarBotProcessing, setForcarBotProcessing] = useState(false);

  const ultimoEstadoToast = useRef<string | null>(null);
  const resolvendoHost = useRef(false);
  const clashAtivo = useRef(false);
  const etapaIniciada = useRef(false);
  const dadosSalvos = useRef(false);
  const etapaFim = useRef(0);
  const pointsJ1 = useRef(0);
  const pointsJ2 = useRef(0);
  const torneioSetupDone = useRef(false);
  const currentUserUid = useRef<string | null>(null);
  const dadosSalaRef = useRef<PartidaData | null>(null);
  const minhaRoleRef = useRef<JogadorRole | null>(null);
  const oppRoleRef = useRef<JogadorRole | null>(null);
  const isHostRef = useRef(false);
  const salaIdRef = useRef<string | null>(null);
  const isTorneioRef = useRef(false);
  const torneioIdRef = useRef<string | null>(null);

  useEffect(() => {
    dadosSalaRef.current = dadosSala;
  }, [dadosSala]);

  useEffect(() => {
    minhaRoleRef.current = minhaRole;
    oppRoleRef.current = oppRole;
    isHostRef.current = isHost;
    salaIdRef.current = salaId;
    isTorneioRef.current = isTorneio;
    torneioIdRef.current = torneioId;
  }, [minhaRole, oppRole, isHost, salaId, isTorneio, torneioId]);

  const exitRoute = useCallback(() => {
    navigate(isTorneioRef.current ? '/torneios' : '/batalha', { replace: true });
  }, [navigate]);

  const registrarResultadoTorneio = useCallback(
    async (vencedorUid: string | null, placar1: number, placar2: number) => {
      const tId = torneioIdRef.current;
      const sala = dadosSalaRef.current;
      if (!tId || !sala) return;

      try {
        const tRef = doc(db, 'torneios', tId);
        const tSnap = await getDoc(tRef);
        if (!tSnap.exists()) return;

        const dados = tSnap.data();
        const rodada = dados.rodadaAtual;
        let atualizou = false;

        const uidHost = sala.jogador1.uid;
        const uidAdv = sala.jogador2.uid;

        dados.rodadas[rodada].confrontos.forEach(
          (jogo: {
            status: string;
            jogador1: string;
            jogador2: string;
            vencedor?: string;
            placar1?: number;
            placar2?: number;
          }) => {
            if (
              jogo.status !== 'finalizado' &&
              ((jogo.jogador1 === uidHost && jogo.jogador2 === uidAdv) ||
                (jogo.jogador1 === uidAdv && jogo.jogador2 === uidHost))
            ) {
              jogo.status = 'finalizado';
              jogo.vencedor = vencedorUid ?? undefined;

              if (jogo.jogador1 === uidHost) {
                jogo.placar1 = placar1;
                jogo.placar2 = placar2;
              } else {
                jogo.placar1 = placar2;
                jogo.placar2 = placar1;
              }

              if (vencedorUid === jogo.jogador1) {
                dados.classificacao[jogo.jogador1].pontos += 3;
                dados.classificacao[jogo.jogador1].vitorias += 1;
                dados.classificacao[jogo.jogador2].derrotas += 1;
              } else if (vencedorUid === jogo.jogador2) {
                dados.classificacao[jogo.jogador2].pontos += 3;
                dados.classificacao[jogo.jogador2].vitorias += 1;
                dados.classificacao[jogo.jogador1].derrotas += 1;
              } else {
                dados.classificacao[jogo.jogador1].pontos += 1;
                dados.classificacao[jogo.jogador1].empates += 1;
                dados.classificacao[jogo.jogador2].pontos += 1;
                dados.classificacao[jogo.jogador2].empates += 1;
              }

              dados.classificacao[jogo.jogador1].saldoPontos += jogo.placar1!;
              dados.classificacao[jogo.jogador2].saldoPontos += jogo.placar2!;

              atualizou = true;
            }
          },
        );

        if (atualizou) {
          await updateDoc(tRef, { rodadas: dados.rodadas, classificacao: dados.classificacao });
        }
      } catch (e) {
        console.error('Erro ao registrar pontos no torneio:', e);
      }
    },
    [],
  );

  const concederRecompensasArena = useCallback(
    async (vitoria: boolean) => {
      if (dadosSalvos.current || !currentUserUid.current) return;
      dadosSalvos.current = true;

      try {
        const s = await getDoc(doc(db, 'users', currentUserUid.current));
        if (!s.exists()) return;

        const d = s.data() as UserData;
        const ups: Record<string, unknown> = {};
        const ms = d.missoesDiarias || { dataReset: '', lista: [] };
        let aM = false;

        (ms.lista || []).forEach((m) => {
          if (['batalhar', 'jogar_batalha', 'jogar'].includes(m.id) && m.progresso < m.meta) {
            m.progresso++;
            aM = true;
          }
          if (vitoria && ['ganhar_partida', 'vencer_batalha', 'vencer'].includes(m.id) && m.progresso < m.meta) {
            m.progresso++;
            aM = true;
          }
        });
        if (aM) ups.missoesDiarias = ms;

        if (vitoria) {
          ups['estatisticas.batalhasVencidas'] = increment(1);
          const va = (d.estatisticas?.batalhasVencidas || 0) + 1;
          let xpB = 20;
          let moB = 20;

          if (va >= 30 && (!d.badges || !d.badges['badge-005'])) {
            ups['badges.badge-005'] = true;
            xpB += 50;
            moB += 50;
            localStorage.setItem('novaBadge', 'Guerreiro');
          }

          const levelUp = processLevelUp(d.nivel || 1, d.xp || 0, xpB);
          moB += levelUp.bonusMoedas;

          ups.xp = levelUp.xp;
          ups.nivel = levelUp.nivel;
          ups.moedas = increment(moB);

          if (levelUp.pacotesBasicos > 0) {
            ups['inventario.pacoteBasico'] = increment(levelUp.pacotesBasicos);
          }
          if (levelUp.pacotesPremium > 0) {
            ups['inventario.pacotePremium'] = increment(levelUp.pacotesPremium);
          }
          if (levelUp.subiuNivel) {
            localStorage.setItem('novoLevel', String(levelUp.nivel));
          }
        }

        if (Object.keys(ups).length > 0) {
          await updateDoc(doc(db, 'users', currentUserUid.current), ups);
        }
      } catch (e) {
        console.error('Erro ao salvar recompensas:', e);
      }
    },
    [],
  );

  const montarGridFinal = useCallback((k: JogadorRole) => {
    const sala = dadosSalaRef.current;
    if (!sala) return 0;

    const cartas = (sala[k].pilhaVitorias || []).map((id) => {
      const info = INFO_CARTAS[id as keyof typeof INFO_CARTAS] || {
        pontos: 0,
        miniatura: 'fundo_carta.png',
        imagem: 'fundo_carta.png',
      };
      return {
        id,
        img: info.miniatura || info.imagem || 'fundo_carta.png',
        pontos: info.pontos || 0,
      };
    });

    const total = cartas.reduce((t, c) => t + c.pontos, 0);
    setFimGridCartas(cartas.map(({ id, img }) => ({ id, img })));
    setFimTitulo(`CARTAS GANHAS POR: ${sala[k].nome}`);
    setFimPontos(`${total} PTS`);
    return total;
  }, []);

  const iniciarCascataFinal = useCallback(() => {
    if (etapaIniciada.current) return;
    etapaIniciada.current = true;
    etapaFim.current = 1;
    pointsJ1.current = montarGridFinal('jogador1');
    setShowModalFimEtapa(true);
  }, [montarGridFinal]);

  const avancarEtapaFim = useCallback(async () => {
    etapaFim.current++;

    if (etapaFim.current === 2) {
      pointsJ2.current = montarGridFinal('jogador2');
    } else if (etapaFim.current === 3) {
      setShowModalFimEtapa(false);

      const role = minhaRoleRef.current;
      if (!role) return;

      const myP = role === 'jogador1' ? pointsJ1.current : pointsJ2.current;
      const oppP = role === 'jogador1' ? pointsJ2.current : pointsJ1.current;
      const vitoria = myP > oppP;
      const isEmpate = myP === oppP;

      setTextoVitoria(vitoria ? 'VITÓRIA!' : isEmpate ? 'EMPATE' : 'DERROTA');
      setShowRecompensasFinal(vitoria);
      setShowModalResultadoFinal(true);

      await concederRecompensasArena(vitoria);

      if (isTorneioRef.current && isHostRef.current) {
        let vencedorUid: string | null = null;
        const sala = dadosSalaRef.current;
        const opp = oppRoleRef.current;

        if (vitoria) vencedorUid = currentUserUid.current;
        else if (!isEmpate && sala && opp) vencedorUid = sala[opp].uid;
        else vencedorUid = 'empate';

        const p1Score = role === 'jogador1' ? myP : oppP;
        const p2Score = role === 'jogador2' ? myP : oppP;

        await registrarResultadoTorneio(vencedorUid, p1Score, p2Score);
      }
    }
  }, [montarGridFinal, concederRecompensasArena, registrarResultadoTorneio]);

  const exibirAnimacaoClash = useCallback(() => {
    const sala = dadosSalaRef.current;
    if (!sala?.clashData) return;
    setClashWinner(null);
    setShowModalEmbate(true);

    setTimeout(() => {
      const chave = sala.chaveVencedor;
      if (chave === 'jogador1') setClashWinner('jogador1');
      else if (chave === 'jogador2') setClashWinner('jogador2');
      else setClashWinner('empate');
    }, 1500);
  }, []);

  const resolverCombateHost = useCallback(async () => {
    if (resolvendoHost.current) return;
    resolvendoHost.current = true;

    const sala = dadosSalaRef.current;
    const idSala = salaIdRef.current;
    if (!sala || !idSala) {
      resolvendoHost.current = false;
      return;
    }

    const id1 = sala.jogador1.cartaJogada;
    const id2 = sala.jogador2.cartaJogada;
    if (!id1 || !id2) {
      resolvendoHost.current = false;
      return;
    }

    const attr = (sala.atributoTurno || 'aura').toLowerCase() as AtributoCarta;
    const info1 = INFO_CARTAS[id1 as keyof typeof INFO_CARTAS] || {};
    const info2 = INFO_CARTAS[id2 as keyof typeof INFO_CARTAS] || {};
    const val1 = info1[attr] ?? 0;
    const val2 = info2[attr] ?? 0;

    let vencK: string | null = null;
    let nomeV = '';
    let tipo = 'normal';
    let valD = 0;

    if (val1 > val2) {
      vencK = 'jogador1';
      nomeV = sala.jogador1.nome;
    } else if (val2 > val1) {
      vencK = 'jogador2';
      nomeV = sala.jogador2.nome;
    } else {
      tipo = 'desempate';
      const atrs = ATRIBUTOS.filter((a) => a !== attr);
      const m1 = Math.max(...atrs.map((a) => info1[a] ?? 0));
      const m2 = Math.max(...atrs.map((a) => info2[a] ?? 0));
      if (m1 > m2) {
        vencK = 'jogador1';
        nomeV = sala.jogador1.nome;
        valD = m1;
      } else if (m2 > m1) {
        vencK = 'jogador2';
        nomeV = sala.jogador2.nome;
        valD = m2;
      } else {
        vencK = 'nenhum';
        nomeV = 'Ninguém';
        tipo = 'anuladas';
      }
    }

    await updateDoc(doc(db, 'partidas', idSala), {
      statusTurno: 'exibindo_resultado',
      vencedorTurno: tipo,
      nomeVencedorTurno: nomeV,
      chaveVencedor: vencK,
      valorDesempate: valD,
      clashData: { id1, val1, id2, val2 },
    });

    setTimeout(async () => {
      const salaAtual = dadosSalaRef.current;
      if (!salaAtual || !idSala) {
        resolvendoHost.current = false;
        return;
      }

      let j1P = [...(salaAtual.jogador1.pilhaVitorias || [])];
      let j2P = [...(salaAtual.jogador2.pilhaVitorias || [])];
      if (vencK === 'jogador1') j1P.push(id1, id2);
      else if (vencK === 'jogador2') j2P.push(id1, id2);

      let j1D = [...salaAtual.jogador1.deck];
      let j1M = [...(salaAtual.jogador1.mao || [])];
      if (j1D.length) j1M.push(j1D.shift()!);

      let j2D = [...salaAtual.jogador2.deck];
      let j2M = [...(salaAtual.jogador2.mao || [])];
      if (j2D.length) j2M.push(j2D.shift()!);

      const ups: Record<string, unknown> = {
        'jogador1.pilhaVitorias': j1P,
        'jogador2.pilhaVitorias': j2P,
        'jogador1.deck': j1D,
        'jogador1.mao': j1M,
        'jogador2.deck': j2D,
        'jogador2.mao': j2M,
        'jogador1.cartaJogada': null,
        'jogador2.cartaJogada': null,
        atributoTurno: null,
        vencedorTurno: null,
        nomeVencedorTurno: null,
        chaveVencedor: null,
        clashData: null,
        valorDesempate: null,
      };

      if (!j1M.length && !j2M.length) {
        ups.status = 'finalizada';
        ups.statusTurno = 'finalizada';
      } else {
        ups.turnoAtual = (salaAtual.turnoAtual || 0) + 1;
        ups.statusTurno = 'aguardando_ataque';
        ups.quemAtaca =
          salaAtual.quemAtaca === salaAtual.jogador1.uid
            ? salaAtual.jogador2.uid
            : salaAtual.jogador1.uid;
      }

      await updateDoc(doc(db, 'partidas', idSala), ups);
      resolvendoHost.current = false;
    }, 5000);
  }, []);

  const dispararToastsDeTurno = useCallback(
    (sala: PartidaData) => {
      if (sala.status === 'finalizada') return;

      const estado = `${sala.turnoAtual}-${sala.statusTurno}`;
      if (ultimoEstadoToast.current === estado) return;
      ultimoEstadoToast.current = estado;

      const nAtacante =
        sala.quemAtaca === sala.jogador1.uid ? sala.jogador1.nome : sala.jogador2.nome;
      const nDefensor =
        sala.quemAtaca === sala.jogador1.uid ? sala.jogador2.nome : sala.jogador1.nome;

      if (sala.statusTurno === 'aguardando_ataque') {
        showToast(`Vez de ${nAtacante} escolher uma carta e atributo`);
      } else if (sala.statusTurno === 'aguardando_defesa') {
        showToast(`Vez de ${nDefensor} defender com ${(sala.atributoTurno || '').toUpperCase()}`);
      } else if (sala.statusTurno === 'exibindo_resultado') {
        if (sala.vencedorTurno === 'anuladas') {
          showToast('Empate absoluto! As cartas se ANULARAM.');
        } else if (sala.vencedorTurno === 'desempate') {
          showToast(
            `EMPATE!<br><span class="text-xs font-normal">${sala.nomeVencedorTurno} venceu no atributo extra (${sala.valorDesempate}).</span>`,
          );
        } else {
          showToast(`${sala.nomeVencedorTurno} ganhou o turno!`);
        }
      }
    },
    [showToast],
  );

  const abrirZoomCarta = useCallback(
    (id: string) => {
      const sala = dadosSalaRef.current;
      const role = minhaRoleRef.current;
      const uid = currentUserUid.current;
      if (!sala || !role || !uid) return;

      if (
        sala.statusTurno === 'resolvendo' ||
        sala.statusTurno === 'exibindo_resultado' ||
        sala.status === 'finalizada'
      ) {
        return;
      }
      if (sala[role].cartaJogada) return;

      const isMyTurn = sala.quemAtaca === uid;
      if (!isMyTurn && sala.statusTurno === 'aguardando_ataque') return;

      setCartaFocadaId(id);
      setShowModalZoom(true);
    },
    [],
  );

  const confirmarAcao = useCallback(
    async (attr: AtributoCarta | null) => {
      const sala = dadosSalaRef.current;
      const role = minhaRoleRef.current;
      const idSala = salaIdRef.current;
      const uid = currentUserUid.current;
      const idAlvo = cartaFocadaId;

      if (!sala || !role || !idSala || !uid || !idAlvo) return;

      setShowModalZoom(false);
      setCartaFocadaId(null);

      const newMao = [...(sala[role].mao || [])];
      newMao.splice(newMao.indexOf(idAlvo), 1);

      const updates: Record<string, unknown> = {
        [`${role}.cartaJogada`]: idAlvo,
        [`${role}.mao`]: newMao,
      };

      if (sala.quemAtaca === uid) {
        updates.atributoTurno = attr;
        updates.statusTurno = 'aguardando_defesa';
      } else {
        updates.statusTurno = 'resolvendo';
      }

      await updateDoc(doc(db, 'partidas', idSala), updates);
    },
    [cartaFocadaId],
  );

  const confirmarDesistencia = useCallback(async () => {
    const idSala = salaIdRef.current;
    if (idSala) {
      try {
        await deleteDoc(doc(db, 'partidas', idSala));
      } catch {
        /* ignore */
      }
    }
    exitRoute();
  }, [exitRoute]);

  const forcarVitoriaBot = useCallback(async () => {
    if (!window.confirm('FORÇAR VITÓRIA PARA TESTE: Pular a partida contra o bot e ir para o torneio?')) {
      return;
    }

    setForcarBotProcessing(true);

    const myScore = Math.floor(Math.random() * 10) + 20;
    const botScore = Math.floor(Math.random() * 10) + 5;

    await registrarResultadoTorneio(currentUserUid.current, myScore, botScore);
    await concederRecompensasArena(true);

    const idSala = salaIdRef.current;
    if (idSala) {
      try {
        await deleteDoc(doc(db, 'partidas', idSala));
      } catch {
        /* ignore */
      }
    }

    navigate('/torneios', { replace: true });
  }, [registrarResultadoTorneio, concederRecompensasArena, navigate]);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      navigate('/', { replace: true });
      return;
    }

    currentUserUid.current = user.uid;

    const setupArena = async () => {
      let resolvedSalaId = searchParams.get('sala');

      if (!torneioSetupDone.current) {
        torneioSetupDone.current = true;

        const tAdv = localStorage.getItem('torneioAdversario');
        const tId = localStorage.getItem('torneioId');

        if (tAdv && tId) {
        setIsTorneio(true);
        setTorneioId(tId);
        setTorneioOpp(tAdv);
        isTorneioRef.current = true;
        torneioIdRef.current = tId;

        localStorage.removeItem('torneioAdversario');
        localStorage.removeItem('torneioId');

        const ids = [user.uid, tAdv].sort();
        resolvedSalaId = `tourney_${tId}_${ids[0]}_${ids[1]}`;
        setSearchParams({ sala: resolvedSalaId }, { replace: true });

        try {
          const salaSnap = await getDoc(doc(db, 'partidas', resolvedSalaId));
          if (!salaSnap.exists()) {
            const p1Uid = user.uid;
            const p2Uid = tAdv;

            const mySnap = await getDoc(doc(db, 'users', p1Uid));
            const oppSnap = await getDoc(doc(db, 'users', p2Uid));

            const p1Data = (mySnap.data() || {}) as UserData;
            const p2Data = (oppSnap.data() || {}) as UserData;

            let j1Deck =
              p1Data.decks && p1Data.deckPadrao && p1Data.decks[p1Data.deckPadrao]
                ? [...p1Data.decks[p1Data.deckPadrao].cartas]
                : [];

            let j2Deck: string[] = [];
            if (p2Uid.startsWith('bot_')) {
              j2Deck = Object.keys(INFO_CARTAS).slice(0, 20);
            } else if (p2Data.decks && p2Data.deckPadrao && p2Data.decks[p2Data.deckPadrao]) {
              j2Deck = [...p2Data.decks[p2Data.deckPadrao].cartas];
            }

            if (j1Deck.length < 20) j1Deck = Object.keys(INFO_CARTAS).slice(0, 20);
            if (j2Deck.length < 20) j2Deck = Object.keys(INFO_CARTAS).slice(0, 20);

            await setDoc(doc(db, 'partidas', resolvedSalaId), {
              status: 'aguardando',
              jogador1: {
                uid: p1Uid,
                nome: p1Data.nomeDisplay || p1Data.nome || 'JOGADOR 1',
                foto: p1Data.fotoPerfil || 'fundo_carta.png',
                deck: j1Deck,
              },
              jogador2: {
                uid: p2Uid,
                nome: p2Data.nomeDisplay || p2Data.nome || 'JOGADOR 2',
                foto: p2Data.fotoPerfil || 'fundo_carta.png',
                deck: j2Deck,
              },
            });

            try {
              await updateDoc(doc(db, 'torneios', tId), {
                [`lobbies.${resolvedSalaId}`]: [],
              });
            } catch {
              /* ignore */
            }
          }
        } catch (e) {
          console.error('Erro ao montar sala torneio:', e);
        }
        }
      }

      if (!resolvedSalaId) {
        navigate('/batalha', { replace: true });
        return;
      }

      setSalaId(resolvedSalaId);
      salaIdRef.current = resolvedSalaId;
    };

    void setupArena();
  }, [user, loading, navigate, searchParams, setSearchParams]);

  useEffect(() => {
    if (!salaId || !user) return;

    const unsubscribe = onSnapshot(doc(db, 'partidas', salaId), (docSnap) => {
      if (!docSnap.exists()) {
        exitRoute();
        return;
      }

      const sala = docSnap.data() as PartidaData;
      setDadosSala(sala);
      dadosSalaRef.current = sala;

      if (sala.jogador1?.uid === sala.jogador2?.uid) {
        window.alert('ERRO!');
        exitRoute();
        return;
      }

      let role: JogadorRole | null = null;
      let opp: JogadorRole | null = null;
      let host = false;

      if (sala.jogador1?.uid === user.uid) {
        role = 'jogador1';
        opp = 'jogador2';
        host = true;
      } else if (sala.jogador2?.uid === user.uid) {
        role = 'jogador2';
        opp = 'jogador1';
        host = false;
      } else {
        exitRoute();
        return;
      }

      setMinhaRole(role);
      setOppRole(opp);
      setIsHost(host);
      minhaRoleRef.current = role;
      oppRoleRef.current = opp;
      isHostRef.current = host;

      if (!sala.jogador2) return;

      if (host && !sala.jogador1.mao) {
        const j1 = [...sala.jogador1.deck];
        const j2 = [...sala.jogador2.deck];
        shuffle(j1);
        shuffle(j2);
        void updateDoc(doc(db, 'partidas', salaId), {
          'jogador1.mao': j1.splice(0, 5),
          'jogador1.deck': j1,
          'jogador1.pilhaVitorias': [],
          'jogador2.mao': j2.splice(0, 5),
          'jogador2.deck': j2,
          'jogador2.pilhaVitorias': [],
          statusTurno: 'aguardando_ataque',
          quemAtaca: Math.random() < 0.5 ? sala.jogador1.uid : sala.jogador2.uid,
        });
        return;
      }

      if (!sala.jogador1.mao) return;

      dispararToastsDeTurno(sala);

      if (sala.statusTurno === 'exibindo_resultado') {
        if (!clashAtivo.current) {
          clashAtivo.current = true;
          exibirAnimacaoClash();
        }
      } else {
        clashAtivo.current = false;
        setShowModalEmbate(false);
        setClashWinner(null);
      }

      if (sala.statusTurno === 'resolvendo' && host) {
        void resolverCombateHost();
      } else if (sala.status === 'finalizada') {
        iniciarCascataFinal();
      }
    });

    return () => unsubscribe();
  }, [
    salaId,
    user,
    exitRoute,
    dispararToastsDeTurno,
    exibirAnimacaoClash,
    resolverCombateHost,
    iniciarCascataFinal,
  ]);

  const opp = dadosSala && oppRole ? dadosSala[oppRole] : null;
  const my = dadosSala && minhaRole ? dadosSala[minhaRole] : null;
  const isMyTurn = dadosSala?.quemAtaca === user?.uid;
  const zoomMode =
    dadosSala && isMyTurn && dadosSala.statusTurno === 'aguardando_ataque' ? 'ataque' : 'defesa';

  const showForcarBot =
    isTorneio && torneioOpp && torneioOpp.startsWith('bot_') && !forcarBotProcessing;

  return (
    <div
      className="fixed inset-0 h-screen w-screen overflow-hidden"
      style={{
        background: 'linear-gradient(180deg, #7a32a8 0%, #4ade80 100%)',
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundRepeat: 'no-repeat',
        backgroundAttachment: 'fixed',
        fontFamily: "'Segoe UI', Tahoma, Geneva, Verdana, sans-serif",
      }}
    >
      <style>{`
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
        @keyframes slideInFromLeft { from { transform: translateX(-100%); opacity: 0; } to { transform: translateX(0); opacity: 1; } }
        @keyframes slideInFromRight { from { transform: translateX(100%); opacity: 0; } to { transform: translateX(0); opacity: 1; } }
        @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes winnerPulse { 0%, 100% { transform: scale(1); box-shadow: 0 0 20px #4ade80; } 50% { transform: scale(1.05); box-shadow: 0 0 35px #4ade80; } }
        .clash-card-container { transition: filter 0.5s ease-in-out, transform 0.5s ease-in-out; }
        .is-loser { filter: brightness(0.4); transform: scale(0.95); }
        .is-winner { animation: winnerPulse 1.5s infinite; border-color: #4ade80 !important; }
        .hover-carta { transition: transform 0.2s ease, z-index 0s; }
        .hover-carta:hover { transform: translateY(-30px) scale(1.15); z-index: 50 !important; }
        .clash-animate-left { animation: slideInFromLeft 0.5s forwards; }
        .clash-animate-right { animation: slideInFromRight 0.5s forwards; }
        .clash-animate-vs { animation: fadeIn 1s 0.5s forwards; opacity: 0; }
      `}</style>

      <div className="relative mx-auto flex h-full w-full max-w-sm flex-col border-x-2 border-[#dca3e8]/30 shadow-2xl">
        <div className="absolute left-1/2 top-4 z-50 flex h-12 w-[95%] max-w-[360px] -translate-x-1/2 items-center justify-between rounded-full border-2 border-[#bc7bd4] bg-[#dca3e8] px-4 shadow-lg">
          <div className="flex flex-1 items-center justify-start overflow-hidden pr-6">
            <span className="truncate text-[11px] font-black uppercase tracking-wide text-[#7a32a8]">
              {opp?.nome || 'CARREGANDO...'}
            </span>
          </div>
          <div className="absolute -top-3 left-1/2 z-40 flex h-16 w-16 -translate-x-1/2 items-center justify-center overflow-hidden rounded-full border-2 border-[#bc7bd4] bg-[#dca3e8] shadow-md">
            {opp?.foto ? (
              <img src={imgPath(opp.foto)} alt="" className="h-full w-full object-cover" />
            ) : (
              <span className="text-[10px] font-black text-[#7a32a8]">FOTO</span>
            )}
          </div>
          <div className="flex flex-1 items-center justify-end pl-6">
            <button
              type="button"
              onClick={() => setShowModalDesistir(true)}
              className="rounded-full border-2 border-red-800 bg-red-600 px-3 py-1.5 text-[9px] font-black uppercase tracking-widest text-white shadow-md transition-transform active:scale-95 hover:bg-red-700"
            >
              DESISTIR
            </button>
          </div>
        </div>

        {showForcarBot && (
          <button
            type="button"
            onClick={() => void forcarVitoriaBot()}
            className="absolute left-1/2 top-32 z-[60] -translate-x-1/2 animate-pulse rounded-full border-2 border-white bg-red-600 px-6 py-2 text-xs font-black uppercase tracking-widest text-white shadow-[0_0_20px_rgba(220,38,38,0.8)] hover:bg-red-500"
          >
            FORÇAR VITÓRIA (BOT)
          </button>
        )}

        {forcarBotProcessing && (
          <div className="absolute left-1/2 top-32 z-[60] -translate-x-1/2 rounded-full border-2 border-white bg-red-600 px-6 py-2 text-xs font-black uppercase tracking-widest text-white">
            PROCESSANDO...
          </div>
        )}

        <div className="relative z-20 mt-16 h-[45%] w-full">
          <div className="pointer-events-none absolute left-1/2 top-4 z-10 flex w-full -translate-x-1/2 justify-center -space-x-4 px-2">
            {(opp?.mao || Array.from({ length: 5 })).map((_, i) => (
              <img
                key={`opp-${i}`}
                src="/fundo_carta.png"
                alt=""
                className="w-[18%] max-w-[65px] rounded-md border border-black/20 object-contain shadow-md"
                style={{ zIndex: i }}
              />
            ))}
          </div>
          <div className="absolute bottom-4 right-4 flex flex-col items-center">
            <img
              src="/fundo_carta.png"
              alt=""
              className="w-14 rounded-md border border-black object-contain brightness-50 drop-shadow-xl"
            />
            <span className="-mt-9 z-10 text-xl font-black text-white drop-shadow-[0_2px_4px_rgba(0,0,0,1)]">
              {opp?.deck?.length ?? 0}
            </span>
          </div>
        </div>

        <div className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center">
          <img
            src="/logo.png"
            alt=""
            className="w-[80%] max-w-[250px] object-contain opacity-20 grayscale drop-shadow-lg"
          />
        </div>

        <div className="relative z-20 h-[55%] w-full border-t-2 border-[#dca3e8]/20 bg-black/10 backdrop-blur-sm">
          <div className="absolute left-4 top-4 flex flex-col items-center">
            <img
              src="/fundo_carta.png"
              alt=""
              className="w-14 rounded-md border border-black object-contain drop-shadow-xl"
            />
            <span className="-mt-9 z-10 text-xl font-black text-white drop-shadow-[0_2px_4px_rgba(0,0,0,1)]">
              {my?.deck?.length ?? 0}
            </span>
          </div>

          <div className="absolute -top-16 left-1/2 z-40 flex hidden h-32 w-full -translate-x-1/2 items-center justify-center gap-4">
            <div className="aspect-[2.5/3.5] w-[85px] translate-y-10 transform rounded-lg border-2 border-white bg-gray-800 shadow-2xl transition-all duration-500" />
            <div className="aspect-[2.5/3.5] w-[85px] -translate-y-10 transform rounded-lg border-2 border-black bg-gray-800 shadow-2xl transition-all duration-500" />
          </div>

          <div className="absolute bottom-12 left-1/2 z-30 flex w-full -translate-x-1/2 justify-center -space-x-6 px-2">
            {(my?.mao || []).map((id, i) => {
              const info = INFO_CARTAS[id as keyof typeof INFO_CARTAS] || {
                miniatura: 'fundo_carta.png',
                imagem: 'fundo_carta.png',
              };
              return (
                <button
                  key={`${id}-${i}`}
                  type="button"
                  onClick={() => abrirZoomCarta(id)}
                  className="hover-carta relative aspect-[2.5/3.5] w-[26%] max-w-[100px] cursor-pointer overflow-hidden rounded-md border-2 border-black bg-gray-800 shadow-2xl hover:border-[#4ade80]"
                  style={{ zIndex: i }}
                >
                  <img
                    src={imgPath(info.miniatura || info.imagem)}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                </button>
              );
            })}
          </div>
        </div>

        {showModalZoom && cartaFocadaId && (
          <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/90 p-4 backdrop-blur-md">
            <button
              type="button"
              onClick={() => {
                setShowModalZoom(false);
                setCartaFocadaId(null);
              }}
              className="absolute right-6 top-4 z-50 text-2xl font-black text-white transition-colors hover:text-gray-300"
            >
              X
            </button>
            <h2 className="mb-4 text-center text-xl font-black uppercase tracking-wider text-white drop-shadow-md">
              AÇÃO DA CARTA
            </h2>
            <img
              src={imgPath(INFO_CARTAS[cartaFocadaId as keyof typeof INFO_CARTAS]?.imagem)}
              alt=""
              className="mb-6 aspect-[2.5/3.5] w-[65%] max-w-[240px] rounded-xl border-4 border-[#bc7bd4] object-cover drop-shadow-2xl"
            />

            {zoomMode === 'ataque' ? (
              <div className="grid w-full max-w-xs grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => void confirmarAcao('aura')}
                  className="rounded-lg border-2 border-blue-400 bg-blue-600 py-3 text-xs font-black uppercase tracking-widest text-white shadow-lg hover:bg-blue-500"
                >
                  AURA
                </button>
                <button
                  type="button"
                  onClick={() => void confirmarAcao('fofura')}
                  className="rounded-lg border-2 border-pink-300 bg-pink-500 py-3 text-xs font-black uppercase tracking-widest text-white shadow-lg hover:bg-pink-400"
                >
                  FOFURA
                </button>
                <button
                  type="button"
                  onClick={() => void confirmarAcao('diversao')}
                  className="rounded-lg border-2 border-yellow-300 bg-yellow-500 py-3 text-xs font-black uppercase tracking-widest text-black shadow-lg hover:bg-yellow-400"
                >
                  DIVERSÃO
                </button>
                <button
                  type="button"
                  onClick={() => void confirmarAcao('aleatoriedade')}
                  className="rounded-lg border-2 border-purple-400 bg-purple-600 py-3 text-xs font-black uppercase tracking-widest text-white shadow-lg hover:bg-purple-500"
                >
                  ALEATÓRIO
                </button>
              </div>
            ) : (
              <div className="w-full max-w-xs">
                <button
                  type="button"
                  onClick={() => void confirmarAcao(null)}
                  className="w-full rounded-lg border-2 border-red-400 bg-red-600 py-4 text-xs font-black uppercase tracking-widest text-white shadow-lg hover:bg-red-500"
                >
                  DEFENDER ({(dadosSala?.atributoTurno || '').toUpperCase()})
                </button>
              </div>
            )}
          </div>
        )}

        {showModalEmbate && dadosSala?.clashData && (
          <div className="fixed inset-0 z-[150] flex flex-col items-center justify-center bg-black/95 p-4 backdrop-blur-md">
            <h2 className="absolute top-10 mb-8 text-xl font-black uppercase tracking-widest text-[#dca3e8] drop-shadow-lg">
              ATRIBUTO: {(dadosSala.atributoTurno || '').toUpperCase()}
            </h2>
            <div className="flex w-full max-w-md flex-row items-center justify-around px-2">
              <div
                className={`clash-card-container clash-animate-left flex flex-col items-center gap-3 ${
                  clashWinner === 'jogador1' ? 'is-winner' : clashWinner ? 'is-loser' : ''
                }`}
              >
                <span className="w-24 truncate text-center text-[10px] font-black uppercase text-sky-400">
                  {dadosSala.jogador1.nome}
                </span>
                <div
                  className="aspect-[2.5/3.5] w-24 rounded-lg border-4 border-transparent bg-gray-800 bg-cover bg-center shadow-2xl"
                  style={{
                    backgroundImage: `url('${imgPath(INFO_CARTAS[dadosSala.clashData.id1 as keyof typeof INFO_CARTAS]?.imagem)}')`,
                  }}
                />
                <div className="rounded-md border border-white/20 bg-black/60 px-4 py-1">
                  <span className="text-2xl font-black text-white">{dadosSala.clashData.val1}</span>
                </div>
              </div>
              <span className="clash-animate-vs mx-2 text-3xl font-black text-white drop-shadow-lg">
                VS
              </span>
              <div
                className={`clash-card-container clash-animate-right flex flex-col items-center gap-3 ${
                  clashWinner === 'jogador2' ? 'is-winner' : clashWinner ? 'is-loser' : ''
                }`}
              >
                <span className="w-24 truncate text-center text-[10px] font-black uppercase text-fuchsia-400">
                  {dadosSala.jogador2.nome}
                </span>
                <div
                  className="aspect-[2.5/3.5] w-24 rounded-lg border-4 border-transparent bg-gray-800 bg-cover bg-center shadow-2xl"
                  style={{
                    backgroundImage: `url('${imgPath(INFO_CARTAS[dadosSala.clashData.id2 as keyof typeof INFO_CARTAS]?.imagem)}')`,
                  }}
                />
                <div className="rounded-md border border-white/20 bg-black/60 px-4 py-1">
                  <span className="text-2xl font-black text-white">{dadosSala.clashData.val2}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {showModalDesistir && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
            <div className="relative w-full max-w-xs rounded-2xl border-4 border-[#7a32a8] bg-[#dca3e8] p-6 text-center shadow-2xl">
              <h2 className="mb-2 text-lg font-black uppercase text-red-600">Desistir da Batalha?</h2>
              <div className="mt-6 flex justify-center gap-4">
                <button
                  type="button"
                  onClick={() => setShowModalDesistir(false)}
                  className="flex-1 rounded-full bg-gray-500 py-2 text-xs font-black uppercase text-white shadow-md"
                >
                  NÃO
                </button>
                <button
                  type="button"
                  onClick={() => void confirmarDesistencia()}
                  className="flex-1 rounded-full bg-red-600 py-2 text-xs font-black uppercase text-white shadow-md"
                >
                  SIM
                </button>
              </div>
            </div>
          </div>
        )}

        {showModalFimEtapa && (
          <div className="fixed inset-0 z-[250] flex flex-col items-center justify-start bg-black/95 p-4 pt-10 backdrop-blur-md">
            <h1 className="mb-1 text-center text-xl font-black uppercase tracking-widest text-[#dca3e8]">
              {fimTitulo}
            </h1>
            <h2 className="mb-6 text-4xl font-black text-[#4ade80] drop-shadow-md">{fimPontos}</h2>
            <div className="no-scrollbar grid max-w-sm flex-grow grid-cols-4 content-start gap-2 overflow-y-auto pb-10">
              {fimGridCartas.map((carta) => (
                <div
                  key={carta.id}
                  className="relative aspect-[2.5/3.5] rounded-md border border-black bg-gray-800 shadow-lg"
                >
                  <img src={imgPath(carta.img)} alt="" className="h-full w-full object-cover" />
                </div>
              ))}
            </div>
            <div className="mt-4 flex w-full max-w-sm flex-shrink-0 justify-center pb-8">
              <button
                type="button"
                onClick={() => void avancarEtapaFim()}
                className="rounded-full border-2 border-[#bc7bd4] bg-[#7a32a8] px-12 py-3 font-black uppercase tracking-widest text-white shadow-lg hover:bg-purple-600"
              >
                AVANÇAR
              </button>
            </div>
          </div>
        )}

        {showModalResultadoFinal && (
          <div className="fixed inset-0 z-[300] flex flex-col items-center justify-center bg-black/95 p-4">
            <h1 className="mb-6 text-center text-4xl font-black uppercase tracking-widest text-white drop-shadow-2xl">
              {textoVitoria}
            </h1>

            {showRecompensasFinal && (
              <div className="mb-8 flex w-full max-w-xs flex-col items-center gap-2 rounded-2xl border-4 border-[#7a32a8] bg-[#dca3e8] p-6 shadow-2xl">
                <span className="text-lg font-black uppercase tracking-widest text-[#7a32a8]">
                  Recompensas
                </span>
                <div className="mt-2 flex w-full justify-around">
                  <span className="text-base font-black text-black">+20 XP</span>
                  <span className="flex items-center gap-1 text-base font-black text-black">
                    +20 <img src="/moedas.png" alt="" className="h-5 w-5 object-contain" />
                  </span>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={exitRoute}
              className="rounded-full border-2 border-white bg-[#7a32a8] px-12 py-4 text-lg font-black tracking-widest text-white shadow-lg hover:bg-purple-600"
            >
              FINALIZAR
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

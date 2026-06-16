import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import PageLayout from '../components/PageLayout';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { auth, db } from '../lib/firebase';
import type { UserData } from '../types/user';
import { calcularXPMaximo } from '../utils/xp';

interface JogadorPartida {
  uid: string;
  nome: string;
  foto: string;
  deck: string[];
  pronto?: boolean;
}

interface PartidaData {
  tipo: string;
  status: string;
  participantes?: string[];
  convidadoUid?: string;
  convidadoNome?: string;
  jogador1: JogadorPartida;
  jogador2: JogadorPartida | null;
}

interface ConviteDesafio {
  id: string;
  jogador1: JogadorPartida;
}

interface RankingItem {
  nome: string;
  vitorias: number;
}

function validarDeckPadrao(dados: UserData): { valido: boolean; deck: string[] } {
  if (!dados.deckPadrao || !dados.decks || !dados.decks[dados.deckPadrao]) {
    return { valido: false, deck: [] };
  }

  const deck = dados.decks[dados.deckPadrao].cartas || [];
  const contagemDeck: Record<string, number> = {};
  const colecaoPlayer = dados.colecao || {};

  deck.forEach((id) => {
    contagemDeck[id] = (contagemDeck[id] || 0) + 1;
  });

  let deckEValido = true;
  for (const id in contagemDeck) {
    if ((colecaoPlayer[id] || 0) < contagemDeck[id]) {
      deckEValido = false;
    }
  }

  if (deck.length < 20 || !deckEValido) {
    return { valido: false, deck };
  }

  return { valido: true, deck };
}

export default function BattlePage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const { showToast } = useToast();

  const [currentUserDoc, setCurrentUserDoc] = useState<UserData | null>(null);
  const [ranking, setRanking] = useState<RankingItem[]>([]);
  const [carregandoRanking, setCarregandoRanking] = useState(true);
  const [pontoCarrossel, setPontoCarrossel] = useState(1);

  const [showModalBusca, setShowModalBusca] = useState(false);
  const [showModalDesafio, setShowModalDesafio] = useState(false);
  const [termoBuscaDesafio, setTermoBuscaDesafio] = useState('');
  const [resultadosDesafio, setResultadosDesafio] = useState<
    Array<{ uid: string; nome: string; nivel: number }>
  >([]);
  const [buscandoDesafio, setBuscandoDesafio] = useState(false);
  const [convitesDesafio, setConvitesDesafio] = useState<ConviteDesafio[]>([]);
  const [temPingDesafio, setTemPingDesafio] = useState(false);
  const [lobbyAtivo, setLobbyAtivo] = useState<(PartidaData & { id: string }) | null>(null);

  const partidaIdAtual = useRef<string | null>(null);
  const unsubscribePartida = useRef<Unsubscribe | null>(null);
  const carrosselRef = useRef<HTMLDivElement>(null);
  const tempoInativo = useRef(0);

  const nivel = currentUserDoc?.nivel || 1;
  const xpAtual = currentUserDoc?.xp || 0;
  const xpMaximo = calcularXPMaximo(nivel);
  const porcentagemXp = Math.min((xpAtual / xpMaximo) * 100, 100);
  const moedas = currentUserDoc?.moedas || 0;
  const nomeJogador = (
    user?.displayName ||
    currentUserDoc?.nomeDisplay ||
    currentUserDoc?.nome ||
    'JOGADOR'
  ).toUpperCase();

  const carregarRanking = useCallback(async () => {
    setCarregandoRanking(true);
    try {
      const q = query(
        collection(db, 'users'),
        orderBy('estatisticas.batalhasVencidas', 'desc'),
        limit(5),
      );
      const snap = await getDocs(q);
      const items: RankingItem[] = [];
      snap.forEach((d) => {
        const v = d.data().estatisticas?.batalhasVencidas || 0;
        const nome = (d.data().nomeDisplay || d.data().nome || 'JOGADOR').toUpperCase();
        items.push({ nome, vitorias: v });
      });
      setRanking(items);
    } catch (e) {
      console.error(e);
    } finally {
      setCarregandoRanking(false);
    }
  }, []);

  const cancelarBusca = useCallback(async () => {
    setShowModalBusca(false);
    if (partidaIdAtual.current) {
      if (unsubscribePartida.current) unsubscribePartida.current();
      try {
        await deleteDoc(doc(db, 'partidas', partidaIdAtual.current));
      } catch (e) {
        console.error(e);
      }
      partidaIdAtual.current = null;
    }
  }, []);

  const buscarPartida = useCallback(async () => {
    if (!currentUserDoc || !auth.currentUser) return;

    const { valido, deck } = validarDeckPadrao(currentUserDoc);
    if (!valido) {
      if (!currentUserDoc.deckPadrao || !currentUserDoc.decks?.[currentUserDoc.deckPadrao]) {
        showToast('Você precisa selecionar um Deck Padrão!');
      } else {
        showToast('Seu Deck Padrão possui cartas que você reciclou! Vá na aba Decks para corrigi-lo.');
      }
      return;
    }

    setShowModalBusca(true);

    try {
      const q = query(collection(db, 'partidas'), where('status', '==', 'aguardando'), limit(10));
      const snap = await getDocs(q);

      let salaAberta: string | null = null;
      snap.forEach((d) => {
        const dados = d.data() as PartidaData;
        if (dados.jogador1 && dados.jogador1.uid !== auth.currentUser!.uid && dados.tipo !== 'desafio') {
          if (!salaAberta) salaAberta = d.id;
        }
      });

      if (salaAberta) {
        await updateDoc(doc(db, 'partidas', salaAberta), {
          status: 'andamento',
          jogador2: {
            uid: auth.currentUser.uid,
            nome: currentUserDoc.nomeDisplay || 'JOGADOR 2',
            foto: currentUserDoc.fotoPerfil || '',
            deck,
          },
        });
        navigate(`/arena?sala=${salaAberta}`);
      } else {
        const docRef = await addDoc(collection(db, 'partidas'), {
          tipo: 'aleatoria',
          status: 'aguardando',
          criadoEm: serverTimestamp(),
          jogador1: {
            uid: auth.currentUser.uid,
            nome: currentUserDoc.nomeDisplay || 'JOGADOR 1',
            foto: currentUserDoc.fotoPerfil || '',
            deck,
          },
          jogador2: null,
          turnoAtual: 0,
          quemAtaca: null,
        });
        partidaIdAtual.current = docRef.id;
        unsubscribePartida.current = onSnapshot(docRef, (docSnap) => {
          if (docSnap.data()?.status === 'andamento') {
            navigate(`/arena?sala=${docRef.id}`);
          }
        });
      }
    } catch (error) {
      console.error('Erro na busca:', error);
      void cancelarBusca();
    }
  }, [currentUserDoc, showToast, navigate, cancelarBusca]);

  const enviarDesafio = useCallback(
    async (uidAlvo: string, nomeAlvo: string) => {
      if (!user || !currentUserDoc) return;

      const { valido, deck } = validarDeckPadrao(currentUserDoc);
      if (!valido) {
        if (!currentUserDoc.deckPadrao || !currentUserDoc.decks?.[currentUserDoc.deckPadrao]) {
          showToast('Selecione um Deck Padrão completo!');
        } else {
          showToast('Seu Deck Padrão possui cartas que você reciclou! Vá na aba Decks para corrigi-lo.');
        }
        return;
      }

      showToast('Enviando convite...');
      try {
        await addDoc(collection(db, 'partidas'), {
          tipo: 'desafio',
          status: 'convite',
          criadoEm: serverTimestamp(),
          participantes: [user.uid, uidAlvo],
          convidadoUid: uidAlvo,
          convidadoNome: nomeAlvo,
          jogador1: {
            uid: user.uid,
            nome: currentUserDoc.nomeDisplay || 'P1',
            foto: currentUserDoc.fotoPerfil || '',
            deck,
            pronto: false,
          },
          jogador2: null,
          turnoAtual: 0,
          quemAtaca: null,
        });
        setTermoBuscaDesafio('');
        setResultadosDesafio([]);
      } catch (e) {
        console.error(e);
      }
    },
    [user, currentUserDoc, showToast],
  );

  const aceitarDesafio = useCallback(
    async (id: string) => {
      if (!user || !currentUserDoc) return;

      const { valido, deck } = validarDeckPadrao(currentUserDoc);
      if (!valido) {
        if (!currentUserDoc.deckPadrao || !currentUserDoc.decks?.[currentUserDoc.deckPadrao]) {
          showToast('Selecione um Deck Padrão completo!');
        } else {
          showToast('Seu Deck Padrão possui cartas que você reciclou! Vá na aba Decks para corrigi-lo.');
        }
        return;
      }

      showToast('Entrando na sala...');
      try {
        await updateDoc(doc(db, 'partidas', id), {
          status: 'lobby',
          jogador2: {
            uid: user.uid,
            nome: currentUserDoc.nomeDisplay || 'P2',
            foto: currentUserDoc.fotoPerfil || '',
            deck,
            pronto: false,
          },
        });
      } catch (e) {
        console.error(e);
      }
    },
    [user, currentUserDoc, showToast],
  );

  const recusarDesafio = useCallback(
    async (id: string) => {
      try {
        await deleteDoc(doc(db, 'partidas', id));
        showToast('Convite recusado.');
      } catch (e) {
        console.error(e);
      }
    },
    [showToast],
  );

  const cancelarDesafio = useCallback(async () => {
    if (lobbyAtivo) {
      try {
        await deleteDoc(doc(db, 'partidas', lobbyAtivo.id));
        showToast('A sala foi cancelada.');
      } catch (e) {
        console.error(e);
      }
    }
  }, [lobbyAtivo, showToast]);

  const marcarProntoDesafio = useCallback(async () => {
    if (!lobbyAtivo || !user) return;
    const ehJ1 = lobbyAtivo.jogador1.uid === user.uid;
    const campo = ehJ1 ? 'jogador1.pronto' : 'jogador2.pronto';
    try {
      await updateDoc(doc(db, 'partidas', lobbyAtivo.id), { [campo]: true });
    } catch (e) {
      console.error(e);
    }
  }, [lobbyAtivo, user]);

  const fecharModalDesafio = useCallback(() => {
    if (
      lobbyAtivo &&
      user &&
      lobbyAtivo.jogador1.uid === user.uid &&
      !lobbyAtivo.jogador2
    ) {
      void cancelarDesafio();
    }
    setShowModalDesafio(false);
  }, [lobbyAtivo, user, cancelarDesafio]);

  const buscarJogadoresDesafio = useCallback(
    async (termo: string) => {
      if (!user) return;
      const termoBusca = termo.toLowerCase().trim();
      if (termoBusca === '') {
        setResultadosDesafio([]);
        return;
      }

      setBuscandoDesafio(true);
      try {
        const q = query(collection(db, 'users'), limit(50));
        const snap = await getDocs(q);
        const resultados: Array<{ uid: string; nome: string; nivel: number }> = [];

        snap.forEach((docSnap) => {
          if (docSnap.id !== user.uid) {
            const dados = docSnap.data() as UserData;
            const nomeDb = dados.nome || dados.nomeDisplay || 'JOGADOR';
            if (nomeDb.toLowerCase().includes(termoBusca)) {
              resultados.push({
                uid: docSnap.id,
                nome: nomeDb.toUpperCase(),
                nivel: dados.nivel || 1,
              });
            }
          }
        });

        setResultadosDesafio(resultados);
      } catch (e) {
        console.error(e);
      } finally {
        setBuscandoDesafio(false);
      }
    },
    [user],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void buscarJogadoresDesafio(termoBuscaDesafio);
    }, 300);
    return () => clearTimeout(timer);
  }, [termoBuscaDesafio, buscarJogadoresDesafio]);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      navigate('/', { replace: true });
      return;
    }

    const carregar = async () => {
      const snap = await getDoc(doc(db, 'users', user.uid));
      if (snap.exists()) {
        let dados = snap.data() as UserData;

        if (!dados.nomeDisplay && !dados.nome && user.displayName) {
          await updateDoc(doc(db, 'users', user.uid), { nomeDisplay: user.displayName });
          dados = { ...dados, nomeDisplay: user.displayName };
        }

        setCurrentUserDoc(dados);
        void carregarRanking();

        if (localStorage.getItem('novaBadge')) {
          setTimeout(
            () => showToast('🏆 CONQUISTA!<br>Recompensa: +50 XP / +50 Moedas'),
            500,
          );
          localStorage.removeItem('novaBadge');
        }
        if (localStorage.getItem('novoLevel')) {
          setTimeout(() => showToast('🎉 LEVEL UP!'), 2000);
          localStorage.removeItem('novoLevel');
        }
      }
    };

    void carregar();
  }, [user, loading, navigate, carregarRanking, showToast]);

  useEffect(() => {
    if (!user) return;

    const q = query(
      collection(db, 'partidas'),
      where('participantes', 'array-contains', user.uid),
    );

    const unsubscribe = onSnapshot(q, (snap) => {
      const convites: ConviteDesafio[] = [];
      let meuLobby: (PartidaData & { id: string }) | null = null;

      for (const d of snap.docs) {
        const data = d.data() as PartidaData;
        if (data.status === 'finalizada') continue;

        if (data.status === 'convite' && data.convidadoUid === user.uid) {
          convites.push({ id: d.id, jogador1: data.jogador1 });
        }

        if (
          data.status === 'lobby' ||
          (data.status === 'convite' && data.jogador1.uid === user.uid)
        ) {
          meuLobby = { id: d.id, ...data };
        }

        if (
          data.status === 'andamento' &&
          data.tipo === 'desafio' &&
          (data.jogador1.uid === user.uid || data.jogador2?.uid === user.uid)
        ) {
          navigate(`/arena?sala=${d.id}`);
        }
      }

      setLobbyAtivo(meuLobby);
      setConvitesDesafio(convites);
      setTemPingDesafio(convites.length > 0);

      if (
        meuLobby &&
        meuLobby.status === 'lobby' &&
        meuLobby.jogador1.uid === user.uid &&
        meuLobby.jogador1.pronto &&
        meuLobby.jogador2?.pronto
      ) {
        void updateDoc(doc(db, 'partidas', meuLobby.id), { status: 'andamento' });
      }
    });

    return () => unsubscribe();
  }, [user, navigate]);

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

  useEffect(() => {
    return () => {
      if (unsubscribePartida.current) unsubscribePartida.current();
    };
  }, []);

  const atualizarPontinhos = () => {
    if (!carrosselRef.current) return;
    setPontoCarrossel(carrosselRef.current.scrollLeft > 50 ? 2 : 1);
  };

  const ehJ1NoLobby = lobbyAtivo && user && lobbyAtivo.jogador1.uid === user.uid;
  const euNoLobby = lobbyAtivo
    ? ehJ1NoLobby
      ? lobbyAtivo.jogador1
      : lobbyAtivo.jogador2
    : null;

  let lobbyMensagem = 'Aguardando oponente aceitar...';
  let mostrarBtnPronto = false;

  if (lobbyAtivo?.jogador2) {
    if (euNoLobby?.pronto) {
      lobbyMensagem = 'Aguardando oponente ficar pronto...';
    } else {
      lobbyMensagem = 'Oponente na sala! Confirme quando estiver pronto.';
      mostrarBtnPronto = true;
    }
  } else if (lobbyAtivo) {
    lobbyMensagem = `Aguardando ${lobbyAtivo.convidadoNome} aceitar...`;
  }

  return (
    <PageLayout className="fixed inset-0 overflow-hidden">
      <header className="mb-6 mt-4 flex w-full flex-shrink-0 items-center gap-3">
        <div className="relative flex-shrink-0">
          <div className="relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border-2 border-[#bc7bd4] bg-[#dca3e8] text-xl font-black text-[#7a32a8] shadow-lg">
            {!currentUserDoc?.fotoPerfil && <span className="text-sm">FOTO</span>}
            {currentUserDoc?.fotoPerfil && (
              <img
                src={`/${currentUserDoc.fotoPerfil}`}
                alt=""
                className="absolute inset-0 h-full w-full object-cover"
              />
            )}
          </div>
          <div className="absolute -bottom-2 left-1/2 z-30 flex h-7 w-7 -translate-x-1/2 items-center justify-center rounded-full border-2 border-[#dca3e8] bg-[#bc7bd4] shadow-md">
            <span className="text-xs font-black text-[#7a32a8]">{nivel}</span>
          </div>
        </div>

        <div className="flex flex-grow flex-col justify-center gap-2.5 overflow-hidden">
          <div className="flex w-full items-center gap-1.5">
            <div className="flex flex-shrink-0 items-center justify-center gap-1 rounded-full bg-[#dca3e8] px-3 py-1.5 shadow-md">
              <span className="text-sm font-black text-[#7a32a8]">{moedas}</span>
              <img src="/moedas.png" alt="" className="h-4 w-4 object-contain" />
            </div>
            <nav className="flex flex-grow items-center justify-between rounded-full bg-[#dca3e8] px-2 py-1 shadow-md">
              <button
                type="button"
                onClick={() => navigate('/perfil')}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-[#7a32a8] shadow-sm transition-colors hover:bg-purple-600"
              >
                <img src="/perfil.png" alt="" className="h-3.5 w-3.5 object-contain" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/shop')}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-[#7a32a8] shadow-sm transition-colors hover:bg-purple-600"
              >
                <img src="/shop.png" alt="" className="h-3.5 w-3.5 object-contain" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/missoes')}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-[#7a32a8] shadow-sm transition-colors hover:bg-purple-600"
              >
                <img src="/missao.png" alt="" className="h-3.5 w-3.5 object-contain" />
              </button>
            </nav>
          </div>
          <div className="flex w-full items-center gap-1.5">
            <div className="flex h-7 w-1/2 flex-shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#dca3e8] px-2 py-1 shadow-md">
              <span className="w-full truncate text-center text-[10px] font-black uppercase text-[#7a32a8]">
                {nomeJogador}
              </span>
            </div>
            <div className="flex w-1/2 flex-grow flex-col items-center">
              <div className="h-2.5 w-full overflow-hidden rounded-full border border-[#dca3e8] bg-transparent shadow-inner">
                <div
                  className="h-full bg-[#dca3e8] transition-all duration-500"
                  style={{ width: `${porcentagemXp}%` }}
                />
              </div>
              <span className="mt-1 text-[9px] font-bold text-[#dca3e8]">
                {xpAtual}/{xpMaximo} xp
              </span>
            </div>
          </div>
        </div>
      </header>

      <main className="no-scrollbar flex w-full flex-grow flex-col items-center overflow-y-auto pb-32">
        <h1 className="mb-6 text-center text-2xl font-black uppercase tracking-wider text-[#dca3e8] drop-shadow-md">
          BATALHAS
        </h1>

        <div className="mb-6 flex w-full max-w-[280px] flex-shrink-0 flex-col items-center">
          <div
            ref={carrosselRef}
            onScroll={atualizarPontinhos}
            className="no-scrollbar mb-2 flex w-full snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth pb-2 pt-2"
          >
            <button
              type="button"
              onClick={() => void buscarPartida()}
              className="group flex w-[calc(50%-8px)] flex-shrink-0 cursor-pointer snap-start flex-col items-center"
            >
              <div className="flex aspect-square w-full items-center justify-center rounded-[24px] border-4 border-transparent bg-[#dca3e8] p-4 shadow-xl transition-transform hover:scale-105 hover:border-[#8b3dff]/50">
                <img src="/vs.png" alt="" className="h-full w-full object-contain drop-shadow-lg" />
              </div>
              <span className="mt-3 text-center text-sm font-black uppercase leading-tight tracking-wide text-[#dca3e8] drop-shadow-md">
                Buscar
                <br />
                Partida
              </span>
            </button>

            <button
              type="button"
              onClick={() => navigate('/decks')}
              className="group flex w-[calc(50%-8px)] flex-shrink-0 cursor-pointer snap-start flex-col items-center"
            >
              <div className="relative flex aspect-square w-full items-center justify-center rounded-[24px] border-4 border-transparent bg-[#dca3e8] p-4 shadow-xl transition-transform hover:scale-105 hover:border-[#8b3dff]/50">
                <img
                  src="/colecao.png"
                  alt=""
                  className="h-[80%] w-[80%] object-contain opacity-90 drop-shadow-lg"
                />
              </div>
              <span className="mt-3 text-center text-sm font-black uppercase leading-tight tracking-wide text-[#dca3e8] drop-shadow-md">
                Meus
                <br />
                Decks
              </span>
            </button>

            <button
              type="button"
              onClick={() => navigate('/torneios')}
              className="group flex w-[calc(50%-8px)] flex-shrink-0 cursor-pointer snap-start flex-col items-center"
            >
              <div className="relative flex aspect-square w-full items-center justify-center rounded-[24px] border-4 border-transparent bg-[#dca3e8] p-4 shadow-xl transition-transform hover:scale-105 hover:border-[#8b3dff]/50">
                <img
                  src="/logotorneio.png"
                  alt=""
                  className="h-[80%] w-[80%] object-contain opacity-90 drop-shadow-lg"
                />
              </div>
              <span className="mt-3 text-center text-sm font-black uppercase leading-tight tracking-wide text-[#dca3e8] drop-shadow-md">
                Torneios
                <br />
                &nbsp;
              </span>
            </button>
          </div>

          <div className="flex items-center gap-5 rounded-full border border-[#bc7bd4]/30 bg-black/20 px-4 py-1.5 shadow-inner">
            <button
              type="button"
              onClick={() =>
                carrosselRef.current?.scrollBy({ left: -150, behavior: 'smooth' })
              }
              className="text-[10px] text-[#dca3e8] transition-transform hover:text-white active:scale-90"
            >
              ◀
            </button>
            <div className="pointer-events-none flex gap-1.5">
              <div
                className={`h-1.5 w-1.5 rounded-full shadow-md transition-colors duration-300 ${
                  pontoCarrossel === 1 ? 'bg-[#dca3e8]' : 'bg-[#dca3e8]/30'
                }`}
              />
              <div
                className={`h-1.5 w-1.5 rounded-full shadow-md transition-colors duration-300 ${
                  pontoCarrossel === 2 ? 'bg-[#dca3e8]' : 'bg-[#dca3e8]/30'
                }`}
              />
            </div>
            <button
              type="button"
              onClick={() =>
                carrosselRef.current?.scrollBy({ left: 150, behavior: 'smooth' })
              }
              className="text-[10px] text-[#dca3e8] transition-transform hover:text-white active:scale-90"
            >
              ▶
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setTermoBuscaDesafio('');
            setResultadosDesafio([]);
            setShowModalDesafio(true);
          }}
          className="relative mb-8 flex w-full max-w-[280px] cursor-pointer items-center justify-center rounded-full border-2 border-[#bc7bd4] bg-[#7a32a8] py-3 shadow-lg transition-transform hover:scale-105 hover:bg-purple-600"
        >
          <span className="text-sm font-black uppercase tracking-widest text-white drop-shadow-md">
            Desafiar Jogador
          </span>
          {temPingDesafio && (
            <span className="absolute -right-1 -top-1 flex h-4 w-4">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
              <span className="relative inline-flex h-4 w-4 rounded-full border-2 border-white bg-red-600" />
            </span>
          )}
        </button>

        <div className="flex w-full max-w-[280px] flex-col rounded-[24px] border-4 border-[#bc7bd4] bg-[#dca3e8] p-5 shadow-2xl">
          <h2 className="mb-4 text-center text-base font-black uppercase tracking-widest text-[#7a32a8]">
            RANKING GLOBAL
          </h2>
          <div className="flex w-full flex-col gap-2">
            {carregandoRanking ? (
              <span className="animate-pulse text-center text-xs font-bold text-[#7a32a8]">
                Carregando heróis...
              </span>
            ) : ranking.length === 0 ? (
              <span className="text-center text-xs font-bold text-[#7a32a8]">
                Nenhum herói no ranking ainda.
              </span>
            ) : (
              ranking.map((item, idx) => (
                <div
                  key={idx}
                  className={`flex items-center justify-between rounded-full px-4 py-2 shadow-inner ${
                    idx === 0
                      ? 'border border-yellow-400 bg-[#7a32a8] text-white'
                      : 'bg-[#7a32a8] text-white'
                  }`}
                >
                  <span className="max-w-[120px] truncate text-[11px] font-black">
                    {idx + 1}. {item.nome}
                  </span>
                  <span className="text-[10px] font-bold opacity-90">{item.vitorias} VITÓRIAS</span>
                </div>
              ))
            )}
          </div>
        </div>
      </main>

      <footer className="pointer-events-none fixed bottom-8 left-1/2 z-[100] flex w-full -translate-x-1/2 justify-center">
        <button
          type="button"
          onClick={() => navigate('/menu')}
          className="pointer-events-auto rounded-full border-2 border-[#dca3e8] bg-[#7a32a8] px-12 py-2.5 text-sm font-black uppercase tracking-wider text-white shadow-2xl transition-transform hover:-translate-y-1 hover:bg-purple-600"
        >
          Retornar
        </button>
      </footer>

      {showModalBusca && (
        <div className="pointer-events-auto fixed inset-0 z-[200] flex h-screen w-screen flex-col items-center justify-center bg-black/90 p-4 backdrop-blur-md">
          <h2 className="mb-8 animate-pulse text-center text-2xl font-black uppercase tracking-wider text-[#dca3e8]">
            Procurando
            <br />
            Oponente...
          </h2>
          <div className="mb-8 h-16 w-16 animate-spin rounded-full border-4 border-[#7a32a8] border-t-[#dca3e8]" />
          <button
            type="button"
            onClick={() => void cancelarBusca()}
            className="rounded-full bg-red-600 px-10 py-2.5 text-sm font-black uppercase tracking-wide text-white shadow-xl hover:bg-red-700"
          >
            Cancelar
          </button>
        </div>
      )}

      {showModalDesafio && (
        <div className="pointer-events-auto fixed inset-0 z-[200] flex flex-col items-center justify-center bg-black/90 p-4 backdrop-blur-md">
          <div className="relative flex h-[85%] max-h-[600px] w-full max-w-sm flex-col rounded-2xl border-4 border-[#7a32a8] bg-[#dca3e8] p-5 shadow-2xl">
            <button
              type="button"
              onClick={fecharModalDesafio}
              className="absolute right-4 top-2 z-50 text-xl font-black text-[#7a32a8] transition-colors hover:text-purple-600"
            >
              X
            </button>

            {!lobbyAtivo ? (
              <div className="flex h-full w-full flex-col">
                <h2 className="mb-4 mt-2 text-center text-lg font-black uppercase tracking-wider text-[#7a32a8]">
                  Desafiar Jogador
                </h2>
                <input
                  type="text"
                  value={termoBuscaDesafio}
                  onChange={(e) => setTermoBuscaDesafio(e.target.value)}
                  placeholder="Buscar jogador..."
                  className="mb-3 w-full flex-shrink-0 rounded-full border-2 border-[#7a32a8]/30 bg-[#bc7bd4] px-4 py-2.5 text-center text-xs font-black uppercase text-[#7a32a8] placeholder-[#7a32a8]/70 shadow-inner outline-none transition-colors focus:border-[#7a32a8]"
                />

                <div className="no-scrollbar mb-3 flex min-h-[120px] flex-grow flex-col gap-2 overflow-y-auto rounded-xl border border-[#7a32a8]/20 bg-white/30 p-2">
                  {termoBuscaDesafio === '' ? (
                    <span className="mt-2 text-center text-[10px] font-bold text-[#7a32a8]">
                      Pesquise o nome do jogador.
                    </span>
                  ) : buscandoDesafio ? (
                    <span className="mt-2 animate-pulse text-center text-[10px] font-bold text-[#7a32a8]">
                      Buscando...
                    </span>
                  ) : resultadosDesafio.length === 0 ? (
                    <span className="mt-2 text-center text-[10px] font-bold text-[#7a32a8]">
                      Nenhum jogador encontrado.
                    </span>
                  ) : (
                    resultadosDesafio.map((jogador) => (
                      <div
                        key={jogador.uid}
                        className="flex items-center justify-between rounded-lg border border-[#7a32a8]/20 bg-white p-2 shadow-sm"
                      >
                        <div className="flex flex-col">
                          <span className="text-xs font-black uppercase text-[#7a32a8]">
                            {jogador.nome}
                          </span>
                          <span className="text-[9px] font-bold text-[#7a32a8]/70">
                            Nível {jogador.nivel}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void enviarDesafio(jogador.uid, jogador.nome)}
                          className="rounded-full bg-[#7a32a8] px-4 py-2 text-[9px] font-black uppercase tracking-wider text-white shadow-sm transition-transform hover:scale-105 hover:bg-purple-600"
                        >
                          CONVIDAR
                        </button>
                      </div>
                    ))
                  )}
                </div>

                <div className="mb-3 h-px w-full flex-shrink-0 bg-[#7a32a8]/30" />
                <h2 className="mb-2 flex-shrink-0 text-center text-sm font-black uppercase tracking-wider text-[#7a32a8]">
                  Convites Recebidos
                </h2>

                <div className="no-scrollbar mb-2 flex h-[30%] min-h-[100px] flex-col gap-2 overflow-y-auto rounded-xl border border-[#7a32a8]/20 bg-white/30 p-2">
                  {convitesDesafio.length === 0 ? (
                    <span className="mt-2 text-center text-[10px] font-bold text-[#7a32a8]">
                      Nenhum convite pendente.
                    </span>
                  ) : (
                    convitesDesafio.map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center justify-between gap-2 rounded-lg border-2 border-[#22c55e] bg-[#4ade80] p-3 shadow-sm"
                      >
                        <span className="truncate text-xs font-black uppercase text-[#7a32a8]">
                          Desafio de: {c.jogador1.nome}
                        </span>
                        <div className="flex flex-shrink-0 gap-1">
                          <button
                            type="button"
                            onClick={() => void recusarDesafio(c.id)}
                            className="rounded-md bg-red-500 px-3 py-1.5 text-[10px] font-black text-white shadow-sm hover:bg-red-600"
                          >
                            X
                          </button>
                          <button
                            type="button"
                            onClick={() => void aceitarDesafio(c.id)}
                            className="rounded-md bg-[#7a32a8] px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-white shadow-sm hover:bg-purple-600"
                          >
                            ACEITAR
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center">
                <h2 className="mb-8 text-center text-2xl font-black uppercase tracking-widest text-[#7a32a8] drop-shadow-sm">
                  Sala de Espera
                </h2>

                <div className="mb-8 flex w-full items-center justify-around rounded-xl border-2 border-[#7a32a8]/20 bg-white/30 p-5 shadow-inner">
                  <div className="flex w-1/2 flex-col items-center gap-3">
                    <span className="w-full max-w-[100px] truncate text-center text-sm font-black uppercase text-[#7a32a8]">
                      {lobbyAtivo.jogador1.nome}
                    </span>
                    <div
                      className={`h-6 w-6 rounded-full border-2 border-white shadow-md transition-colors ${
                        lobbyAtivo.jogador1.pronto ? 'bg-green-500' : 'bg-red-500'
                      }`}
                    />
                  </div>
                  <span className="text-3xl font-black text-[#7a32a8] opacity-50">VS</span>
                  <div className="flex w-1/2 flex-col items-center gap-3">
                    <span className="w-full max-w-[100px] truncate text-center text-sm font-black uppercase text-[#7a32a8]">
                      {lobbyAtivo.jogador2?.nome || lobbyAtivo.convidadoNome}
                    </span>
                    <div
                      className={`h-6 w-6 rounded-full border-2 border-white shadow-md transition-colors ${
                        !lobbyAtivo.jogador2
                          ? 'bg-gray-400'
                          : lobbyAtivo.jogador2.pronto
                            ? 'bg-green-500'
                            : 'bg-red-500'
                      }`}
                    />
                  </div>
                </div>

                <span className="mb-6 h-8 animate-pulse text-center text-xs font-black uppercase tracking-wide text-[#7a32a8]">
                  {lobbyMensagem}
                </span>

                {mostrarBtnPronto && (
                  <button
                    type="button"
                    onClick={() => void marcarProntoDesafio()}
                    className="mb-4 w-full rounded-full border-2 border-[#22c55e] bg-[#4ade80] py-4 text-base font-black uppercase tracking-widest text-[#7a32a8] shadow-lg transition-transform hover:scale-105 hover:bg-[#22c55e]"
                  >
                    ESTOU PRONTO!
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void cancelarDesafio()}
                  className="w-full rounded-full border border-red-700 bg-red-500 py-3 text-xs font-black uppercase tracking-wider text-white shadow-md transition-colors hover:bg-red-600"
                >
                  Cancelar e Sair
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </PageLayout>
  );
}

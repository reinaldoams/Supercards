import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  documentId,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { db } from '../lib/firebase';
import type { UserData } from '../types/user';

const ID_TORNEIO = 'brasileirao_01';

type AbaTorneio = 'regras' | 'premiacao' | 'inscritos' | 'classificacao' | 'rodada';

interface JogadorInfo {
  nome: string;
  foto: string;
  nivel: number;
}

interface ConfrontoTorneio {
  jogador1: string;
  jogador2: string;
  status: string;
  placar1?: number;
  placar2?: number;
  vencedor?: string;
}

interface ClassificacaoEntry {
  pontos: number;
  vitorias: number;
  empates: number;
  derrotas: number;
  saldoPontos: number;
}

interface TorneioDados {
  nome?: string;
  status: string;
  inscritos?: string[];
  maxInscritos?: number;
  rodadaAtual: number;
  classificacao: Record<string, ClassificacaoEntry>;
  rodadas: Record<string, { confrontos: ConfrontoTorneio[] }>;
  lobbies?: Record<string, string[]>;
}

function calcularCartasValidasDeck(cartas: string[], colecao: Record<string, number>): number {
  const contagemDeck: Record<string, number> = {};
  cartas.forEach((c) => {
    contagemDeck[c] = (contagemDeck[c] || 0) + 1;
  });

  let cartasValidas = 0;
  for (const cId in contagemDeck) {
    const qtdNecessaria = contagemDeck[cId];
    const qtdPossuida = colecao[cId] || 0;
    if (qtdPossuida >= qtdNecessaria) {
      cartasValidas += qtdNecessaria;
    } else {
      cartasValidas += qtdPossuida;
    }
  }
  return cartasValidas;
}

export default function TournamentsPage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();

  const [torneioDados, setTorneioDados] = useState<TorneioDados | null>(null);
  const [dictNomes, setDictNomes] = useState<Record<string, JogadorInfo>>({});
  const [rodadaExibida, setRodadaExibida] = useState(0);
  const [abaAtiva, setAbaAtiva] = useState<AbaTorneio>('regras');
  const [showModal, setShowModal] = useState(false);
  const [badgeStatus, setBadgeStatus] = useState('Carregando...');
  const [badgeClass, setBadgeClass] = useState(
    'absolute top-2 right-2 bg-green-500 text-black text-[10px] font-black px-2 py-1 rounded uppercase shadow-md z-20 animate-pulse',
  );
  const [btnInscricaoTexto, setBtnInscricaoTexto] = useState('CARREGANDO...');
  const [btnInscricaoDisabled, setBtnInscricaoDisabled] = useState(true);
  const [btnInscricaoClass, setBtnInscricaoClass] = useState(
    'w-full bg-gray-600 text-white font-black py-4 rounded-xl shadow-lg border-2 border-gray-500 uppercase tracking-widest transition-transform active:scale-95 text-lg',
  );
  const [areaBotaoVisivel, setAreaBotaoVisivel] = useState(true);
  const [tabsInscritosVisivel, setTabsInscritosVisivel] = useState(true);
  const [tabsClassificacaoVisivel, setTabsClassificacaoVisivel] = useState(false);
  const [tabsRodadaVisivel, setTabsRodadaVisivel] = useState(false);
  const [contadorInscritos, setContadorInscritos] = useState('0 / 8');
  const [redirecionarPara, setRedirecionarPara] = useState<string | null>(null);

  const redirecionandoArena = useRef(false);
  const inscreverHandler = useRef<(() => void) | null>(null);
  const abaAtivaRef = useRef<AbaTorneio>('regras');

  useEffect(() => {
    abaAtivaRef.current = abaAtiva;
  }, [abaAtiva]);

  useEffect(() => {
    if (!redirecionarPara || redirecionandoArena.current) return;
    redirecionandoArena.current = true;
    const timer = setTimeout(() => {
      localStorage.setItem('torneioAdversario', redirecionarPara);
      localStorage.setItem('torneioId', ID_TORNEIO);
      navigate('/arena');
    }, 1500);
    return () => clearTimeout(timer);
  }, [redirecionarPara, navigate]);

  useEffect(() => {
    const unsubscribe = onSnapshot(doc(db, 'sistema', 'configuracao'), (docSnap) => {
      if (docSnap.exists() && docSnap.data().emManutencao === true) {
        navigate('/manutencao', { replace: true });
      }
    });
    return () => unsubscribe();
  }, [navigate]);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      navigate('/', { replace: true });
      return;
    }

    redirecionandoArena.current = false;

    const initTorneio = async () => {
      const torneioRef = doc(db, 'torneios', ID_TORNEIO);
      const checkSnap = await getDoc(torneioRef);
      if (!checkSnap.exists()) {
        await setDoc(torneioRef, {
          nome: 'Brasileirão',
          status: 'aberto',
          inscritos: [],
          maxInscritos: 8,
        });
      }
    };

    void initTorneio();

    const torneioRef = doc(db, 'torneios', ID_TORNEIO);
    const unsubscribe = onSnapshot(torneioRef, async (docSnap) => {
      if (!docSnap.exists()) return;

      const dados = docSnap.data() as TorneioDados;
      setTorneioDados(dados);

      const totalInscritos = dados.inscritos ? dados.inscritos.length : 0;
      const max = dados.maxInscritos || 8;
      const jaInscrito = dados.inscritos?.includes(user.uid) ?? false;

      setContadorInscritos(`${totalInscritos} / ${max}`);

      if (dados.inscritos) {
        await preencherDictNomes(dados.inscritos);
      }

      if (dados.status === 'em_andamento' || dados.status === 'finalizado') {
        setBadgeStatus('Torneio em Andamento');
        setBadgeClass(
          'absolute top-2 right-2 bg-purple-600 text-white text-[10px] font-black px-2 py-1 rounded uppercase shadow-md z-20',
        );
        setTabsInscritosVisivel(false);
        setTabsClassificacaoVisivel(true);
        setTabsRodadaVisivel(true);
        setAreaBotaoVisivel(false);

        setRodadaExibida((prev) => (prev === 0 ? dados.rodadaAtual : prev));

        if (abaAtivaRef.current === 'inscritos') {
          setAbaAtiva('classificacao');
        }
      } else if (jaInscrito) {
        setBadgeStatus('Você está inscrito!');
        setBadgeClass(
          'absolute top-2 right-2 bg-blue-500 text-white text-[10px] font-black px-2 py-1 rounded uppercase shadow-md z-20',
        );
        setBtnInscricaoTexto('AGUARDANDO SORTEIO...');
        setBtnInscricaoDisabled(true);
        setBtnInscricaoClass(
          'w-full bg-blue-600 text-white font-black py-4 rounded-xl shadow-lg border-2 border-blue-400 uppercase tracking-widest text-lg opacity-80 cursor-not-allowed',
        );
        inscreverHandler.current = null;
      } else if (totalInscritos >= max) {
        setBadgeStatus('Torneio Lotado');
        setBadgeClass(
          'absolute top-2 right-2 bg-red-500 text-white text-[10px] font-black px-2 py-1 rounded uppercase shadow-md z-20',
        );
        setBtnInscricaoTexto('LOTADO');
        setBtnInscricaoDisabled(true);
        setBtnInscricaoClass(
          'w-full bg-red-600 text-white font-black py-4 rounded-xl shadow-lg border-2 border-red-400 uppercase tracking-widest text-lg opacity-80 cursor-not-allowed',
        );
        inscreverHandler.current = null;
      } else {
        setBadgeStatus('Inscrições Abertas');
        setBadgeClass(
          'absolute top-2 right-2 bg-green-500 text-black text-[10px] font-black px-2 py-1 rounded uppercase shadow-md z-20 animate-pulse',
        );
        setBtnInscricaoTexto('GARANTIR VAGA');
        setBtnInscricaoDisabled(false);
        setBtnInscricaoClass(
          'w-full bg-green-600 hover:bg-green-500 text-white font-black py-4 rounded-xl shadow-lg border-2 border-green-400 uppercase tracking-widest transition-transform active:scale-95 text-lg',
        );
        inscreverHandler.current = () => void handleInscricao(user.uid);
      }
    });

    return () => unsubscribe();
  }, [user, loading, navigate]);

  const preencherDictNomes = async (listaUids: string[]) => {
    if (!listaUids || listaUids.length === 0) return;

    let uidsFaltantes: string[] = [];
    setDictNomes((prev) => {
      uidsFaltantes = listaUids.filter((uid) => !prev[uid]);
      return prev;
    });
    if (uidsFaltantes.length === 0) return;

    try {
      const q = query(collection(db, 'users'), where(documentId(), 'in', uidsFaltantes));
      const snap = await getDocs(q);
      const novos: Record<string, JogadorInfo> = {};
      snap.forEach((userDoc) => {
        const dados = userDoc.data() as UserData;
        novos[userDoc.id] = {
          nome: dados.nomeDisplay || dados.nome || 'JOGADOR',
          foto: dados.fotoPerfil || 'fundo_carta.png',
          nivel: dados.nivel || 1,
        };
      });
      setDictNomes((prev) => ({ ...prev, ...novos }));
    } catch (error) {
      console.error('Erro ao buscar nomes:', error);
    }
  };

  const handleInscricao = async (uid: string) => {
    setBtnInscricaoTexto('VERIFICANDO DECK...');
    setBtnInscricaoDisabled(true);

    try {
      const snapJogador = await getDoc(doc(db, 'users', uid));
      const dadosJogador = snapJogador.data() as UserData;

      const deckId = dadosJogador.deckPadrao;
      if (!deckId || !dadosJogador.decks || !dadosJogador.decks[deckId]) {
        alert(
          '⚠️ ACESSO NEGADO: Você precisa ir na aba DECKS, criar um deck e defini-lo como Padrão antes de se inscrever!',
        );
        setBtnInscricaoTexto('GARANTIR VAGA');
        setBtnInscricaoDisabled(false);
        return;
      }

      const deckSelecionado = dadosJogador.decks[deckId].cartas || [];

      if (deckSelecionado.length !== 20) {
        alert(
          '⚠️ ACESSO NEGADO: O seu Deck Padrão está incompleto. Ele precisa ter exatamente 20 cartas para o Torneio!',
        );
        setBtnInscricaoTexto('GARANTIR VAGA');
        setBtnInscricaoDisabled(false);
        return;
      }

      const colecaoJogador = dadosJogador.colecao || {};
      const cartasValidas = calcularCartasValidasDeck(deckSelecionado, colecaoJogador);

      if (cartasValidas < 20) {
        alert(
          '⚠️ ACESSO NEGADO: Seu Deck Padrão possui cartas que foram trocadas ou vendidas. Vá até a aba DECKS e atualize-o!',
        );
        setBtnInscricaoTexto('GARANTIR VAGA');
        setBtnInscricaoDisabled(false);
        return;
      }

      setBtnInscricaoTexto('INSCREVENDO...');
      await updateDoc(doc(db, 'torneios', ID_TORNEIO), {
        inscritos: arrayUnion(uid),
      });
    } catch (error) {
      console.error(error);
      alert('Erro na inscrição! Verifique sua internet.');
      setBtnInscricaoTexto('GARANTIR VAGA');
      setBtnInscricaoDisabled(false);
    }
  };

  const marcarPronto = async (salaId: string) => {
    if (!user) return;
    try {
      await updateDoc(doc(db, 'torneios', ID_TORNEIO), {
        [`lobbies.${salaId}`]: arrayUnion(user.uid),
      });
    } catch (e) {
      console.error('Erro ao confirmar:', e);
    }
  };

  const cancelarPronto = async (salaId: string) => {
    if (!user) return;
    try {
      await updateDoc(doc(db, 'torneios', ID_TORNEIO), {
        [`lobbies.${salaId}`]: arrayRemove(user.uid),
      });
    } catch (e) {
      console.error('Erro ao cancelar:', e);
    }
  };

  const entrarNaArenaBot = (idAdversario: string) => {
    localStorage.setItem('torneioAdversario', idAdversario);
    localStorage.setItem('torneioId', ID_TORNEIO);
    navigate('/arena');
  };

  const mudarRodadaVisual = (direcao: number) => {
    if (!torneioDados) return;
    const maxRodadas = Object.keys(torneioDados.rodadas).length;
    setRodadaExibida((prev) => {
      let nova = prev + direcao;
      if (nova < 1) nova = 1;
      if (nova > maxRodadas) nova = maxRodadas;
      return nova;
    });
  };

  const renderListaInscritos = useCallback(() => {
    const listaUids = torneioDados?.inscritos || [];
    if (listaUids.length === 0) {
      return <div className="mt-4 text-center text-xs text-gray-400">Nenhum inscrito ainda.</div>;
    }

    return listaUids.map((uid) => {
      const info = dictNomes[uid] || { nome: 'DESCONHECIDO', foto: 'fundo_carta.png', nivel: 0 };
      return (
        <div
          key={uid}
          className="flex items-center gap-3 rounded-lg border border-[#bc7bd4]/30 bg-gray-900 p-2.5 shadow-sm"
        >
          <div className="h-10 w-10 flex-shrink-0 overflow-hidden rounded-full border-2 border-[#dca3e8] bg-black">
            <img src={`/${info.foto}`} alt="" className="h-full w-full object-cover" />
          </div>
          <div className="flex flex-grow flex-col">
            <span className="text-xs font-black uppercase text-white">{info.nome}</span>
            <span className="text-[10px] font-bold text-gray-400">Nível {info.nivel}</span>
          </div>
        </div>
      );
    });
  }, [torneioDados, dictNomes]);

  const renderTabela = useCallback(() => {
    if (!torneioDados) return null;

    const classArray = Object.keys(torneioDados.classificacao).map((uid) => ({
      uid,
      nome: (dictNomes[uid]?.nome || 'BOT').substring(0, 10),
      ...torneioDados.classificacao[uid],
    }));

    classArray.sort(
      (a, b) =>
        b.pontos - a.pontos ||
        b.vitorias - a.vitorias ||
        b.saldoPontos - a.saldoPontos ||
        a.derrotas - b.derrotas,
    );

    return (
      <table className="w-full overflow-hidden rounded-lg border border-gray-700 bg-gray-900 text-center text-xs text-gray-300">
        <thead>
          <tr className="border-b-2 border-purple-500 bg-gray-800 text-white">
            <th className="py-2 pl-2">#</th>
            <th className="text-left">JOGADOR</th>
            <th>PTS</th>
            <th>V</th>
            <th>E</th>
            <th>D</th>
            <th className="pr-2">SAL</th>
          </tr>
        </thead>
        <tbody>
          {classArray.map((p, i) => (
            <tr
              key={p.uid}
              className={`border-b border-gray-700/50 ${p.uid === user?.uid ? 'bg-purple-900/60 font-black text-white' : ''}`}
            >
              <td className="py-2 pl-2 font-black">{i + 1}</td>
              <td className="max-w-[70px] truncate text-left uppercase">{p.nome}</td>
              <td className="font-bold text-green-400">{p.pontos}</td>
              <td>{p.vitorias}</td>
              <td>{p.empates}</td>
              <td>{p.derrotas}</td>
              <td className="pr-2 text-yellow-400">{p.saldoPontos}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }, [torneioDados, dictNomes, user?.uid]);

  const renderRodada = useCallback(() => {
    if (!torneioDados || !user || rodadaExibida === 0) return null;

    const rodadaAtualReal = torneioDados.rodadaAtual;
    const rodadaData = torneioDados.rodadas[rodadaExibida];
    if (!rodadaData) return null;

    const jogos = rodadaData.confrontos;
    const maxRodadas = Object.keys(torneioDados.rodadas).length;

    return (
      <>
        <div className="mb-4 flex items-center justify-between rounded-xl border border-gray-700 bg-gray-900 py-1 shadow-md">
          {rodadaExibida > 1 ? (
            <button
              type="button"
              onClick={() => mudarRodadaVisual(-1)}
              className="px-3 text-2xl font-black text-purple-400 transition-all hover:text-white"
            >
              &lt;
            </button>
          ) : (
            <div className="w-10" />
          )}
          <div className="flex flex-col items-center">
            <h3 className="text-sm font-black uppercase tracking-widest text-[#dca3e8]">
              Rodada {rodadaExibida}
            </h3>
            {rodadaExibida === rodadaAtualReal ? (
              <span className="text-[8px] font-black uppercase tracking-widest text-green-400 animate-pulse">
                Rodada Ativa
              </span>
            ) : (
              <span className="text-[8px] font-black uppercase tracking-widest text-gray-500">
                Visualização
              </span>
            )}
          </div>
          {rodadaExibida < maxRodadas ? (
            <button
              type="button"
              onClick={() => mudarRodadaVisual(1)}
              className="px-3 text-2xl font-black text-purple-400 transition-all hover:text-white"
            >
              &gt;
            </button>
          ) : (
            <div className="w-10" />
          )}
        </div>

        {jogos.map((jogo, idx) => {
          const n1 = dictNomes[jogo.jogador1]?.nome || 'BOT';
          const n2 = dictNomes[jogo.jogador2]?.nome || 'BOT';
          const isP1 = jogo.jogador1 === user.uid;
          const isP2 = jogo.jogador2 === user.uid;
          const myMatch = isP1 || isP2;

          let corN1 = isP1 ? 'text-purple-400 text-sm' : 'text-gray-300';
          let corN2 = isP2 ? 'text-purple-400 text-sm' : 'text-gray-300';

          let statusText: React.ReactNode = (
            <span
              className={`font-bold text-yellow-500 ${rodadaExibida === rodadaAtualReal ? 'animate-pulse' : ''}`}
            >
              AGUARDANDO
            </span>
          );

          if (jogo.status === 'finalizado') {
            statusText = (
              <span className="rounded border border-gray-600 bg-gray-800 px-3 py-1 font-black text-white shadow-inner">
                {jogo.placar1 || 0}{' '}
                <span className="mx-1 text-[10px] text-gray-500">X</span> {jogo.placar2 || 0}
              </span>
            );

            if (jogo.vencedor === jogo.jogador1) {
              corN1 = 'text-green-400 drop-shadow-[0_0_5px_rgba(74,222,128,0.5)] text-sm';
              corN2 = 'text-gray-500 opacity-60';
            } else if (jogo.vencedor === jogo.jogador2) {
              corN2 = 'text-green-400 drop-shadow-[0_0_5px_rgba(74,222,128,0.5)] text-sm';
              corN1 = 'text-gray-500 opacity-60';
            } else {
              corN1 = 'text-yellow-400';
              corN2 = 'text-yellow-400';
            }
          }

          let actionBtn: React.ReactNode = null;

          if (myMatch && jogo.status !== 'finalizado' && rodadaExibida === rodadaAtualReal) {
            const idAdv = isP1 ? jogo.jogador2 : jogo.jogador1;
            const ehBot = idAdv.startsWith('bot_');

            if (ehBot) {
              actionBtn = (
                <button
                  type="button"
                  onClick={() => entrarNaArenaBot(idAdv)}
                  className="mt-3 w-full rounded-lg border-2 border-green-400 bg-green-600 py-3 text-xs font-black uppercase text-white shadow-lg hover:bg-green-500"
                >
                  ⚔️ JOGAR PARTIDA
                </button>
              );
            } else {
              const ids = [user.uid, idAdv].sort();
              const salaId = `tourney_${ID_TORNEIO}_${ids[0]}_${ids[1]}`;
              const prontos = (torneioDados.lobbies && torneioDados.lobbies[salaId]) || [];

              if (prontos.includes(user.uid) && prontos.includes(idAdv)) {
                actionBtn = (
                  <button
                    type="button"
                    disabled
                    className="mt-3 w-full animate-pulse rounded-lg border-2 border-blue-400 bg-blue-600 py-3 text-xs font-black uppercase text-white shadow-[0_0_20px_rgba(37,99,235,0.8)]"
                  >
                    🚀 INICIANDO PARTIDA...
                  </button>
                );
                setRedirecionarPara(idAdv);
              } else if (prontos.includes(user.uid)) {
                actionBtn = (
                  <button
                    type="button"
                    onClick={() => void cancelarPronto(salaId)}
                    className="mt-3 w-full animate-pulse rounded-lg border-2 border-yellow-400 bg-yellow-600 py-3 text-xs font-black uppercase text-white shadow-lg hover:bg-yellow-500"
                  >
                    ⏳ ESPERANDO ADVERSÁRIO (CANCELAR)
                  </button>
                );
              } else if (prontos.includes(idAdv)) {
                actionBtn = (
                  <button
                    type="button"
                    onClick={() => void marcarPronto(salaId)}
                    className="mt-3 w-full animate-bounce rounded-lg border-2 border-white bg-green-500 py-3 text-xs font-black uppercase text-white shadow-[0_0_15px_rgba(74,222,128,0.8)] hover:bg-green-400"
                  >
                    ⚔️ OPONENTE ESPERANDO! ENTRAR
                  </button>
                );
              } else {
                actionBtn = (
                  <button
                    type="button"
                    onClick={() => void marcarPronto(salaId)}
                    className="mt-3 w-full rounded-lg border-2 border-green-400 bg-green-600 py-3 text-xs font-black uppercase text-white shadow-lg hover:bg-green-500"
                  >
                    ⚔️ JOGAR PARTIDA
                  </button>
                );
              }
            }
          } else if (myMatch && jogo.status !== 'finalizado' && rodadaExibida > rodadaAtualReal) {
            actionBtn = (
              <div className="mt-3 w-full rounded-lg border border-gray-700 bg-gray-800 py-2 text-center text-[10px] font-bold uppercase text-gray-500">
                Partida Bloqueada
              </div>
            );
          }

          return (
            <div
              key={idx}
              className={`mb-3 flex flex-col rounded-xl border-2 bg-gray-900 p-4 shadow-md ${
                myMatch && jogo.status !== 'finalizado' && rodadaExibida === rodadaAtualReal
                  ? 'border-green-500/50'
                  : 'border-gray-700'
              }`}
            >
              <div className="flex w-full items-center justify-between text-xs font-black uppercase">
                <span className={`w-2/5 truncate text-right ${corN1}`}>{n1}</span>
                <span className="w-1/5 text-center font-bold text-gray-600">VS</span>
                <span className={`w-2/5 truncate text-left ${corN2}`}>{n2}</span>
              </div>
              <div className="mt-2 text-center text-[10px] uppercase">{statusText}</div>
              {actionBtn}
            </div>
          );
        })}
      </>
    );
  }, [torneioDados, dictNomes, user, rodadaExibida]);

  const abas: Array<{ id: AbaTorneio; label: string; hidden?: boolean }> = [
    { id: 'regras', label: 'Regras' },
    { id: 'premiacao', label: 'Prêmios' },
    { id: 'inscritos', label: 'Inscritos', hidden: !tabsInscritosVisivel },
    { id: 'classificacao', label: 'Tabela', hidden: !tabsClassificacaoVisivel },
    { id: 'rodada', label: 'Rodada', hidden: !tabsRodadaVisivel },
  ];

  return (
    <div className="relative mx-auto flex min-h-screen w-full max-w-sm flex-col overflow-x-hidden border-x-2 border-[#dca3e8]/30 bg-gray-900 p-4 text-white shadow-2xl">
      <header className="mb-8 mt-4 flex items-center justify-between">
        <button
          type="button"
          onClick={() => navigate('/menu')}
          className="rounded-full border-2 border-[#bc7bd4] bg-[#7a32a8] p-2 shadow-md transition-transform active:scale-95 hover:bg-purple-600"
        >
          <span className="px-2 font-black text-white">⬅ VOLTAR</span>
        </button>
        <h1 className="text-2xl font-black uppercase tracking-widest text-[#dca3e8] drop-shadow-md">
          Torneios
        </h1>
      </header>

      <main className="no-scrollbar flex flex-grow flex-col gap-6 overflow-y-auto pb-10">
        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border-4 border-[#bc7bd4] bg-gray-800 shadow-[0_0_20px_rgba(188,123,212,0.2)]"
        >
          <div className="relative flex h-32 items-center justify-center overflow-hidden border-b-2 border-gray-700 bg-gray-900">
            <img
              src="/logobrasileirao.png"
              alt="Brasileirão Supercards"
              className="z-10 h-[90%] object-contain drop-shadow-xl"
            />
            <div className="absolute inset-0 z-0 bg-gradient-to-t from-black/80 to-transparent" />
            <span className={badgeClass}>{badgeStatus}</span>
          </div>

          <div className="flex flex-col gap-2 p-4">
            <h2 className="text-lg font-black uppercase tracking-wide text-white">
              Brasileirão Supercards 2026
            </h2>
            <div className="mt-2 flex items-center justify-between">
              <div className="flex flex-col">
                <span className="text-[10px] font-bold uppercase text-gray-400">Data de Início</span>
                <span className="text-xs font-black uppercase text-[#dca3e8]">22/06/2026</span>
              </div>
              <div className="flex flex-col items-end">
                <span className="text-[10px] font-bold uppercase text-gray-400">Inscritos</span>
                <span className="text-sm font-black text-green-400">{contadorInscritos}</span>
              </div>
            </div>
            <span className="mt-3 w-full rounded-xl border border-[#bc7bd4] bg-[#7a32a8] py-3 text-xs font-black uppercase tracking-widest text-white shadow-lg">
              Ver Detalhes / Jogar
            </span>
          </div>
        </button>
      </main>

      {showModal && (
        <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/90 p-4 backdrop-blur-sm">
          <div className="relative flex max-h-[85vh] w-full max-w-sm flex-col rounded-2xl border-4 border-[#7a32a8] bg-gray-800 shadow-2xl">
            <button
              type="button"
              onClick={() => setShowModal(false)}
              className="absolute -right-2 -top-4 z-50 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-red-600 font-black text-white"
            >
              X
            </button>

            <div className="no-scrollbar flex-grow overflow-y-auto p-6">
              <h2 className="mb-4 text-center text-xl font-black uppercase tracking-widest text-[#dca3e8]">
                Brasileirão 2026
              </h2>

              <div className="no-scrollbar mb-4 flex justify-around overflow-x-auto border-b border-gray-600 pb-2">
                {abas
                  .filter((a) => !a.hidden)
                  .map((aba) => (
                    <button
                      key={aba.id}
                      type="button"
                      onClick={() => setAbaAtiva(aba.id)}
                      className={`mx-1 shrink-0 pb-1 text-[10px] font-black uppercase ${
                        abaAtiva === aba.id
                          ? 'border-b-2 border-[#bc7bd4] text-white'
                          : 'font-bold text-gray-500'
                      }`}
                    >
                      {aba.label}
                    </button>
                  ))}
              </div>

              {abaAtiva === 'regras' && (
                <div className="space-y-3 rounded-lg border border-gray-700 bg-gray-900 p-4 text-justify text-xs font-normal leading-relaxed text-gray-300">
                  <p>
                    Você enfrentará todos os outros 7 competidores duas vezes (total de 14 partidas
                    por jogador).
                  </p>
                  <p>
                    Uma nova rodada será liberada toda{' '}
                    <span className="font-bold text-white">Quarta e Domingo</span>, e quando todas as
                    partidas da rodada anterior forem concluídas.
                  </p>
                  <p>
                    O critério de desempate segue sendo os dados da tabela: primeiro{' '}
                    <span className="font-bold text-green-400">Vitórias</span>, seguido de{' '}
                    <span className="font-bold text-yellow-400">Saldo de Pontos</span>. As vitórias
                    rendem <span className="font-bold text-green-400">3 pontos</span> na tabela e os
                    empates rendem <span className="font-bold text-yellow-400">1 ponto</span>.
                  </p>
                  <p>
                    O saldo de pontos é a somatória dos pontos que você conseguiu fazer em cada
                    partida na Arena.
                  </p>
                  <p className="mt-2 border-t border-gray-700 pt-3 text-center font-black text-[#dca3e8]">
                    Ao final da 14ª rodada, declaramos o campeão!
                  </p>
                </div>
              )}

              {abaAtiva === 'premiacao' && (
                <div className="flex flex-col gap-3 text-sm font-bold">
                  <div className="flex items-center gap-3 rounded-lg border border-yellow-500/50 bg-gray-900 p-3 shadow-[0_0_10px_rgba(234,179,8,0.1)]">
                    <img
                      src="/badges/badge-011.png"
                      alt="Campeão"
                      className="h-10 w-10 object-contain drop-shadow-md"
                    />
                    <div className="flex flex-col">
                      <span className="text-xs font-black uppercase tracking-wide text-yellow-400">
                        1º Lugar (Campeão)
                      </span>
                      <span className="text-[10px] font-normal text-white">
                        600 Moedas + 400 Fragmentos + Badge Exclusiva
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 rounded-lg border border-gray-400/50 bg-gray-900 p-3">
                    <span className="text-2xl drop-shadow-md">🥈</span>
                    <div className="flex flex-col">
                      <span className="text-xs font-black uppercase tracking-wide text-gray-300">
                        2º Lugar
                      </span>
                      <span className="text-[10px] font-normal text-white">
                        300 Moedas + 200 Fragmentos
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 rounded-lg border border-orange-700/50 bg-gray-900 p-3">
                    <span className="text-2xl drop-shadow-md">🥉</span>
                    <div className="flex flex-col">
                      <span className="text-xs font-black uppercase tracking-wide text-orange-400">
                        3º Lugar
                      </span>
                      <span className="text-[10px] font-normal text-white">
                        100 Moedas + 100 Fragmentos
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {abaAtiva === 'inscritos' && (
                <div className="flex max-h-56 flex-col gap-2 overflow-y-auto">
                  {renderListaInscritos()}
                </div>
              )}

              {abaAtiva === 'classificacao' && (
                <div className="overflow-x-auto pb-2">{renderTabela()}</div>
              )}

              {abaAtiva === 'rodada' && (
                <div className="max-h-[350px] overflow-y-auto">{renderRodada()}</div>
              )}
            </div>

            {areaBotaoVisivel && (
              <div className="flex justify-center rounded-b-xl border-t-2 border-[#7a32a8] bg-gray-900 p-4">
                <button
                  type="button"
                  disabled={btnInscricaoDisabled}
                  onClick={() => inscreverHandler.current?.()}
                  className={btnInscricaoClass}
                >
                  {btnInscricaoTexto}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

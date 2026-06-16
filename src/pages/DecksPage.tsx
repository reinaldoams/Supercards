import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { deleteField, doc, getDoc, updateDoc } from 'firebase/firestore';
import PageLayout from '../components/PageLayout';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { db } from '../lib/firebase';
import type { UserData } from '../types/user';

interface DeckData {
  nome: string;
  icone: string;
  cartas: string[];
}

const ICONES_DECK = ['baralho01.png', 'baralho02.png', 'baralho03.png'];

function calcularCartasValidasDeck(cartas: string[], colecao: Record<string, number>): number {
  const contagemDeck: Record<string, number> = {};
  cartas.forEach((cartaId) => {
    contagemDeck[cartaId] = (contagemDeck[cartaId] || 0) + 1;
  });

  let cartasValidas = 0;
  for (const cartaId in contagemDeck) {
    const qtdNecessaria = contagemDeck[cartaId];
    const qtdPossuida = colecao[cartaId] || 0;
    if (qtdPossuida >= qtdNecessaria) {
      cartasValidas += qtdNecessaria;
    } else {
      cartasValidas += qtdPossuida;
    }
  }
  return cartasValidas;
}

export default function DecksPage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const { showToast } = useToast();

  const [meusDecks, setMeusDecks] = useState<Record<string, DeckData>>({});
  const [deckPadrao, setDeckPadrao] = useState('');
  const [colecao, setColecao] = useState<Record<string, number>>({});
  const [modoExclusao, setModoExclusao] = useState(false);
  const [modoEdicao, setModoEdicao] = useState(false);
  const [showModalCriar, setShowModalCriar] = useState(false);
  const [showModalExcluir, setShowModalExcluir] = useState(false);
  const [deckParaExcluir, setDeckParaExcluir] = useState<string | null>(null);
  const [nomeDeck, setNomeDeck] = useState('');
  const [iconeSelecionado, setIconeSelecionado] = useState<string | null>(null);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      navigate('/', { replace: true });
      return;
    }

    const carregarDecks = async () => {
      const snap = await getDoc(doc(db, 'users', user.uid));
      if (snap.exists()) {
        const dados = snap.data() as UserData;
        setMeusDecks(dados.decks || {});
        setDeckPadrao(dados.deckPadrao || '');
        setColecao(dados.colecao || {});
      }
    };

    void carregarDecks();
  }, [user, loading, navigate]);

  const abrirModalCriar = () => {
    setNomeDeck('');
    setIconeSelecionado(null);
    setShowModalCriar(true);
    if (modoExclusao) setModoExclusao(false);
    if (modoEdicao) setModoEdicao(false);
  };

  const toggleModoExclusao = () => {
    const novo = !modoExclusao;
    if (novo && modoEdicao) setModoEdicao(false);
    setModoExclusao(novo);
    if (novo) {
      showToast('Modo Exclusão: Clique em um deck para apagar.');
    }
  };

  const toggleModoEdicao = () => {
    const novo = !modoEdicao;
    if (novo && modoExclusao) setModoExclusao(false);
    setModoEdicao(novo);
    if (novo) {
      showToast('Modo Edição: Clique em um deck para alterá-lo.');
    }
  };

  const interagirComDeck = async (id: string) => {
    if (modoExclusao) {
      setDeckParaExcluir(id);
      setShowModalExcluir(true);
      return;
    }

    if (modoEdicao) {
      navigate(`/construtor?editar=${id}`);
      return;
    }

    const deckInfo = meusDecks[id];
    const cartasValidas = calcularCartasValidasDeck(deckInfo.cartas || [], colecao);
    const isInvalid = cartasValidas < 20;

    if (isInvalid) {
      showToast(
        'Este deck está incompleto! Faltam cartas na sua coleção. Edite-o primeiro.',
      );
      return;
    }

    if (deckPadrao === id || !user) return;

    try {
      await updateDoc(doc(db, 'users', user.uid), { deckPadrao: id });
      setDeckPadrao(id);
      showToast('Deck definido como padrão para Batalhas!');
    } catch {
      showToast('Erro ao definir deck padrão.');
    }
  };

  const confirmarExclusao = async () => {
    if (!deckParaExcluir || !user) return;

    try {
      const atualizacao: Record<string, unknown> = {
        [`decks.${deckParaExcluir}`]: deleteField(),
      };

      if (deckPadrao === deckParaExcluir) {
        atualizacao.deckPadrao = deleteField();
        setDeckPadrao('');
      }

      await updateDoc(doc(db, 'users', user.uid), atualizacao);

      const novosDecks = { ...meusDecks };
      delete novosDecks[deckParaExcluir];
      setMeusDecks(novosDecks);
      setShowModalExcluir(false);
      setDeckParaExcluir(null);
      showToast('Deck excluído!');

      if (Object.keys(novosDecks).length === 0) {
        setModoExclusao(false);
      }
    } catch {
      showToast('Erro ao excluir deck.');
    }
  };

  const avancarConstrutor = () => {
    const nome = nomeDeck.trim();
    if (!nome) {
      showToast('Dê um nome ao seu deck!');
      return;
    }
    if (!iconeSelecionado) {
      showToast('Escolha a cor da caixa!');
      return;
    }
    navigate(`/construtor?nome=${encodeURIComponent(nome)}&icone=${iconeSelecionado}`);
  };

  const renderDeckCard = useCallback(
    (id: string, deck: DeckData) => {
      const isPadrao = id === deckPadrao;
      const cartasValidas = calcularCartasValidasDeck(deck.cartas || [], colecao);
      const isInvalid = cartasValidas < 20;

      let classesCaixa =
        'bg-[#dca3e8] w-full aspect-square rounded-[20px] flex items-center justify-center p-3 shadow-lg border-4 transition-all relative';
      let textoIndicador: React.ReactNode = null;

      if (modoExclusao) {
        classesCaixa += ' shake-danger bg-red-200 cursor-pointer border-red-500';
      } else if (modoEdicao) {
        classesCaixa += ' animate-pulse bg-blue-200 cursor-pointer border-blue-500';
      } else if (isInvalid) {
        classesCaixa += ' border-red-500 bg-red-300 opacity-80 cursor-not-allowed';
        textoIndicador = (
          <div className="absolute -top-3 left-1/2 z-10 -translate-x-1/2 animate-pulse rounded-full border border-white bg-red-600 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-white shadow-sm">
            Incompleto
          </div>
        );
      } else if (isPadrao) {
        classesCaixa += ' border-[#8b3dff] cursor-pointer ring-4 ring-[#8b3dff]/30';
        textoIndicador = (
          <div className="absolute -top-3 left-1/2 z-10 -translate-x-1/2 rounded-full border border-white bg-[#8b3dff] px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-white shadow-sm">
            Padrão
          </div>
        );
      } else {
        classesCaixa += ' border-transparent hover:border-[#8b3dff]/50 cursor-pointer';
      }

      return (
        <div key={id} className="relative flex flex-col items-center">
          <button type="button" onClick={() => void interagirComDeck(id)} className={classesCaixa}>
            {textoIndicador}
            <img
              src={`/${deck.icone || 'baralho01.png'}`}
              alt=""
              className="h-[85%] w-[85%] object-contain drop-shadow-md"
            />
          </button>
          <span className="mt-2 w-full truncate px-1 text-center text-[10px] font-black uppercase text-[#dca3e8] drop-shadow-md">
            {deck.nome}
          </span>
        </div>
      );
    },
    [colecao, deckPadrao, modoEdicao, modoExclusao],
  );

  const ids = Object.keys(meusDecks);

  return (
    <PageLayout className="relative">
      <style>{`
        .shake-danger {
          animation: shake 0.5s infinite;
          border-color: #ef4444 !important;
        }
        @keyframes shake {
          0% { transform: translate(1px, 1px) rotate(0deg); }
          10% { transform: translate(-1px, -2px) rotate(-1deg); }
          20% { transform: translate(-3px, 0px) rotate(1deg); }
          30% { transform: translate(3px, 2px) rotate(0deg); }
          40% { transform: translate(1px, -1px) rotate(1deg); }
          50% { transform: translate(-1px, 2px) rotate(-1deg); }
          60% { transform: translate(-3px, 1px) rotate(0deg); }
          70% { transform: translate(3px, 1px) rotate(-1deg); }
          80% { transform: translate(-1px, -1px) rotate(1deg); }
          90% { transform: translate(1px, 2px) rotate(0deg); }
          100% { transform: translate(1px, -2px) rotate(-1deg); }
        }
      `}</style>

      <h1 className="mb-8 text-center text-2xl font-black uppercase tracking-wider text-[#dca3e8] drop-shadow-md">
        Decks
      </h1>

      <main className="no-scrollbar flex-grow overflow-y-auto pb-40">
        {ids.length === 0 ? (
          <div className="mt-10 text-center font-bold text-[#dca3e8]">
            Você ainda não possui nenhum deck.
          </div>
        ) : (
          <div className="grid w-full grid-cols-3 gap-x-4 gap-y-6 px-2 pt-4">
            {ids.map((id) => renderDeckCard(id, meusDecks[id]))}
          </div>
        )}
      </main>

      <div className="absolute bottom-28 left-0 z-40 flex w-full justify-center gap-2 px-2">
        <button
          type="button"
          onClick={abrirModalCriar}
          className="flex-1 rounded-full border-2 border-[#bc7bd4] bg-[#7a32a8] py-3 text-xs font-black uppercase tracking-wide text-white shadow-lg transition-transform hover:scale-105 hover:bg-purple-600"
        >
          Criar
        </button>
        <button
          type="button"
          onClick={toggleModoEdicao}
          className={`flex-1 rounded-full border-2 py-3 text-xs font-black uppercase tracking-wide text-white shadow-lg transition-transform hover:scale-105 ${
            modoEdicao
              ? 'border-blue-400 bg-blue-600'
              : 'border-[#bc7bd4] bg-[#7a32a8] hover:bg-purple-600'
          }`}
        >
          {modoEdicao ? 'CANCELAR' : 'EDITAR'}
        </button>
        <button
          type="button"
          onClick={toggleModoExclusao}
          className={`flex-1 rounded-full border-2 py-3 text-xs font-black uppercase tracking-wide text-white shadow-lg transition-transform hover:scale-105 ${
            modoExclusao
              ? 'border-gray-500 bg-gray-800'
              : 'border-red-400 bg-red-600 hover:bg-red-700'
          }`}
        >
          {modoExclusao ? 'CANCELAR' : 'EXCLUIR'}
        </button>
      </div>

      <footer
        className="pointer-events-none fixed bottom-8 left-1/2 z-[100] flex w-full -translate-x-1/2 justify-center"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <button
          type="button"
          onClick={() => navigate('/batalha')}
          className="pointer-events-auto rounded-full border-2 border-[#dca3e8] bg-[#7a32a8] px-12 py-2.5 text-sm font-black uppercase tracking-wider text-white shadow-2xl transition-transform hover:-translate-y-1 hover:bg-purple-600"
        >
          Retornar
        </button>
      </footer>

      {showModalCriar && (
        <div className="pointer-events-auto fixed inset-0 z-[200] flex flex-col items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="relative flex w-full max-w-sm flex-col items-center gap-5 rounded-2xl border-4 border-[#7a32a8] bg-[#dca3e8] p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => setShowModalCriar(false)}
              className="absolute right-4 top-2 text-xl font-black text-[#7a32a8] transition-colors hover:text-purple-600"
            >
              X
            </button>

            <h2 className="text-center text-lg font-black uppercase tracking-wider text-[#7a32a8]">
              Novo Deck
            </h2>

            <input
              type="text"
              value={nomeDeck}
              onChange={(e) => setNomeDeck(e.target.value)}
              placeholder="Nome do Baralho"
              maxLength={15}
              className="w-full rounded-xl border-2 border-transparent bg-white/80 px-4 py-3 text-center font-bold uppercase text-purple-900 placeholder-purple-400 focus:border-purple-500 focus:outline-none"
            />

            <div className="w-full text-center">
              <span className="mb-2 block text-xs font-bold uppercase tracking-widest text-[#7a32a8]">
                Escolha a cor
              </span>
              <div className="flex items-center justify-between gap-2">
                {ICONES_DECK.map((icone) => (
                  <button
                    key={icone}
                    type="button"
                    onClick={() => setIconeSelecionado(icone)}
                    className={`flex h-20 w-20 cursor-pointer items-center justify-center rounded-xl border-4 bg-black/20 p-2 transition-all hover:bg-black/30 ${
                      iconeSelecionado === icone
                        ? 'border-[#7a32a8] bg-black/40'
                        : 'border-transparent'
                    }`}
                  >
                    <img src={`/${icone}`} alt="" className="h-full w-full object-contain" />
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={avancarConstrutor}
              className="mt-2 w-full rounded-full bg-[#7a32a8] py-3 text-sm font-black uppercase tracking-wide text-white shadow-md transition-transform hover:scale-105 hover:bg-purple-600"
            >
              Avançar para Cartas
            </button>
          </div>
        </div>
      )}

      {showModalExcluir && (
        <div className="pointer-events-auto fixed inset-0 z-[200] flex flex-col items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="flex w-full max-w-xs flex-col items-center gap-4 rounded-2xl border-4 border-red-600 bg-[#dca3e8] p-6 shadow-2xl">
            <h2 className="mb-2 text-center text-lg font-black uppercase tracking-wider text-red-600">
              Excluir Deck?
            </h2>
            <p className="mb-2 text-center text-sm font-bold text-[#7a32a8]">
              Esta ação não pode ser desfeita.
            </p>
            <div className="mt-2 flex w-full gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowModalExcluir(false);
                  setDeckParaExcluir(null);
                }}
                className="flex-1 rounded-full bg-gray-500 py-3 text-xs font-black uppercase text-white shadow-md hover:bg-gray-600"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void confirmarExclusao()}
                className="flex-1 rounded-full bg-red-600 py-3 text-xs font-black uppercase text-white shadow-md hover:bg-red-700"
              >
                Excluir
              </button>
            </div>
          </div>
        </div>
      )}
    </PageLayout>
  );
}

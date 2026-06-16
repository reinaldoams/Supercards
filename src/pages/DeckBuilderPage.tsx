import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import PageLayout from '../components/PageLayout';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { INFO_CARTAS } from '../data/cartas';
import { db } from '../lib/firebase';
import type { UserData } from '../types/user';

interface MetaDeck {
  id: string | null;
  nome: string;
  icone: string;
}

const RARIDADE_BORDA: Record<string, string> = {
  Comum: 'border-gray-400',
  Rara: 'border-blue-400',
  Épica: 'border-purple-500',
  Lendária: 'border-yellow-400',
};

export default function DeckBuilderPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, loading } = useAuth();
  const { showToast } = useToast();

  const [colecaoJogador, setColecaoJogador] = useState<Record<string, number>>({});
  const [deckState, setDeckState] = useState<(string | null)[]>(Array(20).fill(null));
  const [slotSelecionado, setSlotSelecionado] = useState<number | null>(null);
  const [cartaEmZoomId, setCartaEmZoomId] = useState<string | null>(null);
  const [metaDeck, setMetaDeck] = useState<MetaDeck>({
    id: null,
    nome: 'MEU DECK',
    icone: 'baralho01.png',
  });
  const [showModalColecao, setShowModalColecao] = useState(false);
  const [showModalZoom, setShowModalZoom] = useState(false);
  const [showModalRegras, setShowModalRegras] = useState(false);
  const [showModalErro, setShowModalErro] = useState(false);
  const [textoErroDeck, setTextoErroDeck] = useState('');
  const [paramsCarregados, setParamsCarregados] = useState(false);

  const tempoInativo = useRef(0);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      navigate('/', { replace: true });
      return;
    }

    const editar = searchParams.get('editar');
    const nome = searchParams.get('nome');
    const icone = searchParams.get('icone');

    if (editar) {
      setMetaDeck((prev) => ({ ...prev, id: editar }));
    } else if (nome && icone) {
      setMetaDeck({
        id: `deck_${Date.now()}`,
        nome,
        icone,
      });
      setShowModalRegras(true);
    } else {
      navigate('/decks', { replace: true });
      return;
    }

    setParamsCarregados(true);
  }, [user, loading, navigate, searchParams]);

  useEffect(() => {
    if (!user || !paramsCarregados) return;

    const carregarDados = async () => {
      const snap = await getDoc(doc(db, 'users', user.uid));
      if (!snap.exists()) return;

      const dados = snap.data() as UserData;
      setColecaoJogador(dados.colecao || {});

      const editar = searchParams.get('editar');
      const nome = searchParams.get('nome');

      if (editar && dados.decks?.[editar] && !nome) {
        const deckSalvo = dados.decks[editar];
        setMetaDeck({
          id: editar,
          nome: deckSalvo.nome,
          icone: deckSalvo.icone,
        });

        if (deckSalvo.cartas && Array.isArray(deckSalvo.cartas)) {
          const novoState = Array(20).fill(null) as (string | null)[];
          for (let i = 0; i < deckSalvo.cartas.length && i < 20; i++) {
            novoState[i] = deckSalvo.cartas[i];
          }
          setDeckState(novoState);
        }
      }
    };

    void carregarDados();
  }, [user, paramsCarregados, searchParams]);

  useEffect(() => {
    const resetarTempo = () => {
      tempoInativo.current = 0;
    };

    window.addEventListener('mousemove', resetarTempo);
    window.addEventListener('touchstart', resetarTempo);
    window.addEventListener('keydown', resetarTempo);

    const interval = setInterval(() => {
      tempoInativo.current += 60000;
      if (tempoInativo.current >= 1800000) {
        navigate('/menu');
      }
    }, 60000);

    return () => {
      window.removeEventListener('mousemove', resetarTempo);
      window.removeEventListener('touchstart', resetarTempo);
      window.removeEventListener('keydown', resetarTempo);
      clearInterval(interval);
    };
  }, [navigate]);

  const removerCartaDoSlot = (index: number) => {
    setDeckState((prev) => {
      const next = [...prev];
      next[index] = null;
      return next;
    });
  };

  const abrirColecao = (slotIndex: number) => {
    setSlotSelecionado(slotIndex);
    setShowModalColecao(true);
  };

  const abrirZoomCarta = (idCarta: string) => {
    setCartaEmZoomId(idCarta);
    setShowModalZoom(true);
  };

  const confirmarAdicaoCarta = () => {
    if (cartaEmZoomId && slotSelecionado !== null) {
      setDeckState((prev) => {
        const next = [...prev];
        next[slotSelecionado] = cartaEmZoomId;
        return next;
      });
      setShowModalZoom(false);
      setShowModalColecao(false);
      setCartaEmZoomId(null);
      setSlotSelecionado(null);
    }
  };

  const salvarDeck = async () => {
    if (!user || !metaDeck.id) return;

    let contagemEpic = 0;
    let contagemLeg = 0;
    let contagemRare = 0;
    let espacosVazios = 0;
    const listaIDs: string[] = [];

    for (let i = 0; i < 20; i++) {
      const id = deckState[i];
      if (!id) {
        espacosVazios++;
      } else {
        listaIDs.push(id);
        const info = INFO_CARTAS[id];
        if (info) {
          if (info.raridade === 'Épica') contagemEpic++;
          if (info.raridade === 'Lendária') contagemLeg++;
          if (info.raridade === 'Rara') contagemRare++;
        }
      }
    }

    let msgErro: string | null = null;
    if (espacosVazios > 0) {
      msgErro = `Seu deck está incompleto. Faltam ${espacosVazios} carta(s).`;
    } else if (contagemEpic > 1) {
      msgErro = `LIMITE ESTOURADO!\nMáximo de 1 carta Épica. Você colocou ${contagemEpic}.`;
    } else if (contagemLeg > 2) {
      msgErro = `LIMITE ESTOURADO!\nMáximo de 2 cartas Lendárias. Você colocou ${contagemLeg}.`;
    } else if (contagemRare > 7) {
      msgErro = `LIMITE ESTOURADO!\nMáximo de 7 cartas Raras. Você colocou ${contagemRare}.`;
    }

    if (msgErro) {
      setTextoErroDeck(msgErro);
      setShowModalErro(true);
      return;
    }

    showToast('Salvando deck...');
    try {
      const atualizacao: Record<string, unknown> = {};
      atualizacao[`decks.${metaDeck.id}`] = {
        nome: metaDeck.nome,
        icone: metaDeck.icone,
        cartas: listaIDs,
      };

      await updateDoc(doc(db, 'users', user.uid), atualizacao);
      navigate('/decks');
    } catch (error) {
      console.error(error);
      showToast('Erro ao salvar o deck. Verifique a conexão.');
    }
  };

  const renderGrade = useCallback(() => {
    const copiasRenderizadas: Record<string, number> = {};
    let cartasPreenchidas = 0;

    return deckState.map((idCarta, i) => {
      if (idCarta && INFO_CARTAS[idCarta]) {
        cartasPreenchidas++;
        const info = INFO_CARTAS[idCarta];
        const imagemExibida = info.miniatura || info.imagem;
        copiasRenderizadas[idCarta] = (copiasRenderizadas[idCarta] || 0) + 1;
        const qtdPossuida = colecaoJogador[idCarta] || 0;
        const isFaltando = copiasRenderizadas[idCarta] > qtdPossuida;

        return (
          <button
            key={i}
            type="button"
            onClick={() => removerCartaDoSlot(i)}
            className="carta-slot relative flex items-center justify-center rounded-lg bg-black/20"
          >
            {isFaltando ? (
              <>
                <img
                  src={`/${imagemExibida}`}
                  alt=""
                  className="h-full w-full rounded-md border-2 border-red-500 object-cover opacity-50 grayscale shadow-md"
                />
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-md bg-red-900/30">
                  <span className="-rotate-12 rounded-sm border border-white bg-red-600 px-2 py-0.5 text-[10px] font-black tracking-widest text-white shadow-lg">
                    FALTA
                  </span>
                </div>
              </>
            ) : (
              <img
                src={`/${imagemExibida}`}
                alt=""
                className="h-full w-full rounded-md border-2 border-transparent object-cover shadow-md transition-colors hover:border-red-500"
              />
            )}
          </button>
        );
      }

      return (
        <button
          key={i}
          type="button"
          onClick={() => abrirColecao(i)}
          className="carta-slot flex items-center justify-center rounded-lg border-2 border-dashed border-white/20 bg-black/20"
        >
          <div className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-white/30">
            <span className="text-xs font-black text-white/30">+</span>
          </div>
        </button>
      );
    });
  }, [colecaoJogador, deckState]);

  const contagemDeck: Record<string, number> = {};
  deckState.forEach((id) => {
    if (id) contagemDeck[id] = (contagemDeck[id] || 0) + 1;
  });

  const cartasPreenchidas = deckState.filter(Boolean).length;
  const idsOrdenados = Object.keys(colecaoJogador).sort();
  const cartaZoomInfo = cartaEmZoomId ? INFO_CARTAS[cartaEmZoomId] : null;

  return (
    <PageLayout className="relative">
      <style>{`
        .carta-slot {
          aspect-ratio: 2.5 / 3.5;
          box-shadow: inset 0 4px 6px rgba(0,0,0,0.3);
          cursor: pointer;
          transition: transform 0.1s;
          overflow: hidden;
        }
        .carta-slot:active { transform: scale(0.95); }
      `}</style>

      <header className="mb-4 flex w-full flex-shrink-0 flex-col items-center">
        <h1 className="text-center text-2xl font-black uppercase tracking-wider text-[#dca3e8] drop-shadow-md">
          {metaDeck.nome}
        </h1>
        <span className="mt-2 rounded-full border border-[#bc7bd4] bg-[#7a32a8] px-4 py-1 text-xs font-bold text-white shadow-md">
          {cartasPreenchidas} / 20 CARTAS
        </span>
      </header>

      <main className="no-scrollbar flex-grow overflow-y-auto rounded-2xl border-2 border-[#bc7bd4] bg-[#dca3e8]/30 p-4 pb-32 shadow-xl backdrop-blur-sm">
        <div className="grid h-full w-full grid-cols-4 content-start gap-2">{renderGrade()}</div>
      </main>

      <footer
        className="pointer-events-none fixed bottom-8 left-1/2 z-[50] flex w-full -translate-x-1/2 justify-center"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="pointer-events-auto flex w-[90%] max-w-[280px] gap-4">
          <button
            type="button"
            onClick={() => navigate('/decks')}
            className="flex-1 rounded-full border-2 border-gray-400 bg-gray-500 py-3 text-xs font-black uppercase tracking-wider text-white shadow-2xl transition-transform hover:-translate-y-1 hover:bg-gray-600"
          >
            Retornar
          </button>
          <button
            type="button"
            onClick={() => void salvarDeck()}
            className="flex-1 rounded-full border-2 border-[#dca3e8] bg-[#7a32a8] py-3 text-xs font-black uppercase tracking-wider text-white shadow-2xl transition-transform hover:-translate-y-1 hover:bg-purple-600"
          >
            Salvar
          </button>
        </div>
      </footer>

      {showModalColecao && (
        <div className="pointer-events-auto fixed inset-0 z-[200] flex flex-col items-center justify-start bg-black/90 px-4 pb-20 pt-10 backdrop-blur-md">
          <button
            type="button"
            onClick={() => {
              setShowModalColecao(false);
              setSlotSelecionado(null);
            }}
            className="absolute right-6 top-4 z-50 text-2xl font-black text-[#dca3e8] transition-colors hover:text-white"
          >
            X
          </button>

          <h2 className="mb-6 text-center text-xl font-black uppercase tracking-wider text-[#dca3e8]">
            Sua Coleção
          </h2>

          <div className="no-scrollbar grid max-w-sm flex-grow grid-cols-4 content-start gap-2 overflow-y-auto pb-10">
            {idsOrdenados.filter((id) => colecaoJogador[id] > 0 && INFO_CARTAS[id]).length ===
            0 ? (
              <span className="col-span-4 mt-10 text-center text-sm font-bold text-white">
                Você não possui cartas disponíveis.
              </span>
            ) : (
              idsOrdenados.map((id) => {
                const quantidadePossuida = colecaoJogador[id];
                if (quantidadePossuida <= 0 || !INFO_CARTAS[id]) return null;

                const quantidadeNoDeck = contagemDeck[id] || 0;
                const copiasDisponiveis = quantidadePossuida - quantidadeNoDeck;
                const info = INFO_CARTAS[id];
                const imagemExibida = info.miniatura || info.imagem;
                const textoDisp = copiasDisponiveis < 0 ? 'FALTA!' : `${copiasDisponiveis} DISP.`;
                const corFundoDisp = copiasDisponiveis < 0 ? 'bg-red-600' : 'bg-black/80';

                return (
                  <div key={id} className="flex flex-col items-center">
                    <span className="mb-0.5 text-[10px] font-black text-[#dca3e8]">{id}</span>
                    <button
                      type="button"
                      disabled={copiasDisponiveis <= 0}
                      onClick={() => abrirZoomCarta(id)}
                      className={`relative aspect-[2.5/3.5] w-full overflow-hidden rounded-md border-2 border-transparent bg-gray-800 shadow-lg ${
                        copiasDisponiveis > 0
                          ? 'cursor-pointer transition-colors hover:scale-105 hover:border-[#dca3e8]'
                          : 'pointer-events-none opacity-40 grayscale'
                      }`}
                    >
                      <img src={`/${imagemExibida}`} alt="" className="h-full w-full object-cover" />
                      <div
                        className={`absolute bottom-0 left-0 flex w-full items-center justify-center py-1 ${corFundoDisp}`}
                      >
                        <span className="text-[9px] font-black tracking-widest text-white">
                          {textoDisp}
                        </span>
                      </div>
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {showModalZoom && cartaZoomInfo && (
        <div className="pointer-events-auto fixed inset-0 z-[250] flex flex-col items-center justify-center bg-black/95 p-4 backdrop-blur-md">
          <h2 className="mb-4 px-4 text-center text-2xl font-black uppercase tracking-widest text-white drop-shadow-lg">
            {cartaZoomInfo.nome}
          </h2>
          <img
            src={`/${cartaZoomInfo.imagem}`}
            alt="Carta"
            className={`mb-8 aspect-[2.5/3.5] w-[80%] max-w-[260px] rounded-xl border-4 object-cover drop-shadow-2xl transition-all ${RARIDADE_BORDA[cartaZoomInfo.raridade] || ''}`}
          />
          <div className="flex w-[80%] max-w-[260px] justify-center gap-4">
            <button
              type="button"
              onClick={() => {
                setShowModalZoom(false);
                setCartaEmZoomId(null);
              }}
              className="flex-1 rounded-full border-2 border-red-800 bg-red-600 py-3 text-xs font-black uppercase tracking-wider text-white shadow-lg hover:bg-red-700"
            >
              CANCELAR
            </button>
            <button
              type="button"
              onClick={confirmarAdicaoCarta}
              className="flex-1 rounded-full border-2 border-green-700 bg-[#4ade80] py-3 text-xs font-black uppercase tracking-wider text-black shadow-lg hover:bg-green-600"
            >
              ADICIONAR
            </button>
          </div>
        </div>
      )}

      {showModalRegras && (
        <div className="pointer-events-auto fixed inset-0 z-[300] flex flex-col items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="relative flex w-full max-w-sm flex-col items-center gap-4 rounded-2xl border-4 border-[#7a32a8] bg-[#dca3e8] p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => setShowModalRegras(false)}
              className="absolute right-4 top-2 text-xl font-black text-[#7a32a8] transition-colors hover:text-purple-600"
            >
              X
            </button>
            <h2 className="mb-2 text-center text-lg font-black uppercase tracking-wider text-[#7a32a8]">
              Regras do Deck
            </h2>
            <ul className="w-full space-y-2 px-2 text-sm font-bold text-[#7a32a8]">
              <li className="border-b border-[#7a32a8]/20 pb-1">- Exatamente 20 cartas.</li>
              <li className="border-b border-[#7a32a8]/20 pb-1">- Máximo de 1 carta Épica.</li>
              <li className="border-b border-[#7a32a8]/20 pb-1">- Máximo de 2 cartas Lendárias.</li>
              <li className="border-b border-[#7a32a8]/20 pb-1">- Máximo de 7 cartas Raras.</li>
              <li className="pt-1">- O restante (Comuns) sem limite.</li>
            </ul>
            <button
              type="button"
              onClick={() => setShowModalRegras(false)}
              className="mt-2 w-full rounded-full bg-[#7a32a8] py-3 text-sm font-black uppercase text-white shadow-md hover:bg-purple-600"
            >
              Entendido
            </button>
          </div>
        </div>
      )}

      {showModalErro && (
        <div className="pointer-events-auto fixed inset-0 z-[300] flex flex-col items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="relative flex w-full max-w-sm flex-col items-center gap-4 rounded-2xl border-4 border-red-600 bg-[#dca3e8] p-6 shadow-2xl">
            <h2 className="mb-2 text-center text-lg font-black uppercase tracking-wider text-red-600">
              Deck Inválido
            </h2>
            <p className="whitespace-pre-line px-2 text-center text-sm font-black text-[#7a32a8]">
              {textoErroDeck}
            </p>
            <button
              type="button"
              onClick={() => setShowModalErro(false)}
              className="mt-2 w-full rounded-full bg-red-600 py-3 text-sm font-black uppercase text-white shadow-md hover:bg-red-700"
            >
              Corrigir
            </button>
          </div>
        </div>
      )}
    </PageLayout>
  );
}

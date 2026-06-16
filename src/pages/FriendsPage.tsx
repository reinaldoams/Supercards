import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  arrayUnion,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  updateDoc,
} from 'firebase/firestore';
import PageLayout from '../components/PageLayout';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { INFO_BADGES } from '../data/badges';
import { db } from '../lib/firebase';
import type { ConviteAmizade, UserData } from '../types/user';
import { calcularXPMaximo } from '../utils/xp';

function contarCartasColecao(colecao?: Record<string, number>): number {
  if (!colecao) return 0;
  let total = 0;
  for (const idCarta in colecao) {
    if (colecao[idCarta] > 0) total += colecao[idCarta];
  }
  return total;
}

export default function FriendsPage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const { showToast } = useToast();

  const [currentUserData, setCurrentUserData] = useState<UserData | null>(null);
  const [amigosRenderizados, setAmigosRenderizados] = useState<
    Array<{ uid: string; nome: string; nivel: number; foto: string }>
  >([]);
  const [carregandoAmigos, setCarregandoAmigos] = useState(true);
  const [showModalBusca, setShowModalBusca] = useState(false);
  const [showModalPerfil, setShowModalPerfil] = useState(false);
  const [termoBusca, setTermoBusca] = useState('');
  const [resultadosBusca, setResultadosBusca] = useState<
    Array<{ uid: string; nome: string; nivel: number; jaAmigo: boolean }>
  >([]);
  const [buscando, setBuscando] = useState(false);
  const [perfilAmigo, setPerfilAmigo] = useState<UserData | null>(null);
  const [nomePerfilAmigo, setNomePerfilAmigo] = useState('');

  useEffect(() => {
    if (loading) return;
    if (!user) {
      navigate('/', { replace: true });
      return;
    }

    const carregarDados = async () => {
      const docRef = doc(db, 'users', user.uid);
      const snap = await getDoc(docRef);

      if (snap.exists()) {
        const dados = snap.data() as UserData;

        if (!dados.nomeDisplay && !dados.nome && user.displayName) {
          await updateDoc(docRef, { nomeDisplay: user.displayName });
          dados.nomeDisplay = user.displayName;
        }

        setCurrentUserData(dados);
      }
    };

    void carregarDados();
  }, [user, loading, navigate]);

  const carregarMeusAmigos = useCallback(async () => {
    if (!currentUserData) return;

    const listaUids = currentUserData.amigos || [];
    setCarregandoAmigos(true);

    if (listaUids.length === 0) {
      setAmigosRenderizados([]);
      setCarregandoAmigos(false);
      return;
    }

    const amigos: Array<{ uid: string; nome: string; nivel: number; foto: string }> = [];

    for (const uid of listaUids) {
      try {
        const snapAmigo = await getDoc(doc(db, 'users', uid));
        if (snapAmigo.exists()) {
          const dadosAmigo = snapAmigo.data() as UserData;
          amigos.push({
            uid,
            nome: (dadosAmigo.nomeDisplay || dadosAmigo.nome || 'JOGADOR').toUpperCase(),
            nivel: dadosAmigo.nivel || 1,
            foto: dadosAmigo.fotoPerfil || 'fundo_carta.png',
          });
        }
      } catch (e) {
        console.error('Erro ao carregar amigo:', e);
      }
    }

    setAmigosRenderizados(amigos);
    setCarregandoAmigos(false);
  }, [currentUserData]);

  useEffect(() => {
    void carregarMeusAmigos();
  }, [carregarMeusAmigos]);

  const buscarJogadores = useCallback(
    async (termo: string) => {
      if (!user || !currentUserData) return;

      const termoNormalizado = termo.toLowerCase().trim();
      if (termoNormalizado === '') {
        setResultadosBusca([]);
        return;
      }

      setBuscando(true);
      try {
        const usersRef = collection(db, 'users');
        const q = query(usersRef, limit(50));
        const snap = await getDocs(q);

        const resultados: Array<{ uid: string; nome: string; nivel: number; jaAmigo: boolean }> =
          [];

        snap.forEach((docSnap) => {
          if (docSnap.id !== user.uid) {
            const dados = docSnap.data() as UserData;
            const nomeDb = dados.nome || dados.nomeDisplay || 'JOGADOR';

            if (nomeDb.toLowerCase().includes(termoNormalizado)) {
              resultados.push({
                uid: docSnap.id,
                nome: nomeDb.toUpperCase(),
                nivel: dados.nivel || 1,
                jaAmigo: (currentUserData.amigos || []).includes(docSnap.id),
              });
            }
          }
        });

        setResultadosBusca(resultados);
      } catch (e) {
        console.error(e);
      } finally {
        setBuscando(false);
      }
    },
    [user, currentUserData],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void buscarJogadores(termoBusca);
    }, 300);
    return () => clearTimeout(timer);
  }, [termoBusca, buscarJogadores]);

  const enviarPedidoAmizade = async (alvoUid: string, alvoNome: string) => {
    if (!user || !currentUserData) return;

    showToast(`Enviando pedido para ${alvoNome}...`);
    try {
      const pedidoObj = {
        uid: user.uid,
        nome: currentUserData.nomeDisplay || user.displayName || 'JOGADOR',
        foto: currentUserData.fotoPerfil || '',
        nivel: currentUserData.nivel || 1,
      };

      await updateDoc(doc(db, 'users', alvoUid), {
        convitesAmizade: arrayUnion(pedidoObj),
        notificacoes: arrayUnion({
          id: `notif_amizade_${Date.now()}`,
          titulo: '👋 Novo Pedido de Amizade',
          texto: `${pedidoObj.nome} enviou um pedido de amizade para você!`,
          lida: false,
          data: new Date().toISOString(),
        }),
      });

      showToast(`✅ Pedido enviado para ${alvoNome}!`);
      setTermoBusca('');
      setResultadosBusca([]);
    } catch (e) {
      console.error('Erro ao adicionar:', e);
      showToast('Erro ao enviar pedido de amizade.');
    }
  };

  const responderConvite = async (remetenteUid: string, aceitou: boolean) => {
    if (!user || !currentUserData) return;

    try {
      const novaListaConvites = (currentUserData.convitesAmizade || []).filter(
        (c: ConviteAmizade) => c.uid !== remetenteUid,
      );

      const updates: Record<string, unknown> = { convitesAmizade: novaListaConvites };

      if (aceitou) {
        updates.amigos = arrayUnion(remetenteUid);
        await updateDoc(doc(db, 'users', remetenteUid), {
          amigos: arrayUnion(user.uid),
        });
        showToast('🎉 Amigo adicionado com sucesso!');
      } else {
        showToast('Convite recusado.');
      }

      await updateDoc(doc(db, 'users', user.uid), updates);

      const novosDados = { ...currentUserData, convitesAmizade: novaListaConvites };
      if (aceitou) {
        novosDados.amigos = [...(currentUserData.amigos || []), remetenteUid];
      }
      setCurrentUserData(novosDados);
    } catch (e) {
      console.error('Erro ao responder convite:', e);
    }
  };

  const abrirPerfilAmigo = async (uidAmigo: string) => {
    showToast('Carregando perfil... ⏳');
    try {
      const snap = await getDoc(doc(db, 'users', uidAmigo));
      if (snap.exists()) {
        const dados = snap.data() as UserData;
        setPerfilAmigo(dados);
        setNomePerfilAmigo((dados.nomeDisplay || dados.nome || 'JOGADOR').toUpperCase());
        setShowModalPerfil(true);
      }
    } catch (e) {
      console.error(e);
      showToast('Erro ao carregar perfil do amigo.');
    }
  };

  const abrirModalBusca = () => {
    setTermoBusca('');
    setResultadosBusca([]);
    setShowModalBusca(true);
  };

  const fecharModalBusca = () => {
    setShowModalBusca(false);
    void carregarMeusAmigos();
  };

  const nivelAtual = currentUserData?.nivel || 1;
  const xpAtual = currentUserData?.xp || 0;
  const maxXp = calcularXPMaximo(nivelAtual);
  const porcentagemXp = Math.min((xpAtual / maxXp) * 100, 100);
  const convites = (currentUserData?.convitesAmizade || []) as ConviteAmizade[];
  const temConvites = convites.length > 0;

  return (
    <PageLayout>
      <header className="mb-6 mt-4 flex items-center gap-4">
        <div className="relative flex-shrink-0">
          <div className="relative flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border-2 border-[#bc7bd4] bg-[#dca3e8] text-xl font-black text-[#7a32a8] shadow-lg">
            {!currentUserData?.fotoPerfil && <span>FOTO</span>}
            {currentUserData?.fotoPerfil && (
              <img
                src={`/${currentUserData.fotoPerfil}`}
                alt=""
                className="absolute inset-0 h-full w-full object-cover"
              />
            )}
          </div>
          <div className="absolute -bottom-2 left-1/2 z-30 flex h-8 w-8 -translate-x-1/2 items-center justify-center rounded-full border-2 border-[#dca3e8] bg-[#bc7bd4] shadow-md">
            <span className="text-sm font-black text-[#7a32a8]">{nivelAtual}</span>
          </div>
        </div>

        <div className="flex flex-grow flex-col justify-center gap-2">
          <div className="flex w-full items-center gap-2">
            <div className="flex flex-grow items-center justify-center overflow-hidden rounded-full bg-[#dca3e8] px-3 py-2 shadow-md">
              <span className="max-w-[130px] truncate text-base font-black uppercase tracking-wide text-[#7a32a8]">
                {user?.displayName?.toUpperCase() || 'JOGADOR'}
              </span>
            </div>
            <div className="flex flex-shrink-0 items-center justify-center gap-1 rounded-full bg-[#dca3e8] px-3 py-2 shadow-md">
              <span className="text-sm font-black text-[#7a32a8]">{currentUserData?.moedas || 0}</span>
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
              {xpAtual}/{maxXp} xp
            </span>
          </div>
        </div>
      </header>

      <div className="relative z-10 mb-4 flex w-full flex-col items-center">
        <h1 className="mb-3 text-2xl font-black uppercase tracking-wider text-[#dca3e8] drop-shadow-md">
          AMIGOS
        </h1>
        <button
          type="button"
          onClick={abrirModalBusca}
          className="flex items-center gap-2 rounded-full border-2 border-[#bc7bd4] bg-[#dca3e8] px-6 py-2.5 text-xs font-black uppercase tracking-wide text-[#7a32a8] shadow-md transition-transform hover:scale-105 hover:bg-[#bc7bd4]"
        >
          <span>🔍 Adicionar / Convites</span>
          {temConvites && (
            <span className="relative flex h-3 w-3">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
              <span className="relative inline-flex h-3 w-3 rounded-full border border-white bg-red-600" />
            </span>
          )}
        </button>
      </div>

      <main className="relative mb-16 flex flex-grow flex-col overflow-hidden rounded-[2rem] border-2 border-[#bc7bd4] bg-[#dca3e8] p-4 shadow-xl">
        <div className="no-scrollbar flex h-full flex-col gap-3 overflow-y-auto pb-10">
          {carregandoAmigos ? (
            <span className="mt-10 animate-pulse text-center text-xs font-bold text-[#7a32a8]">
              Carregando amigos...
            </span>
          ) : amigosRenderizados.length === 0 ? (
            <div className="mt-10 flex h-full flex-col items-center justify-center opacity-70">
              <span className="mb-2 text-4xl text-[#7a32a8]">👤</span>
              <p className="text-center text-sm font-black uppercase text-[#7a32a8]">
                Nenhum amigo
                <br />
                adicionado.
              </p>
            </div>
          ) : (
            amigosRenderizados.map((amigo) => (
              <button
                key={amigo.uid}
                type="button"
                onClick={() => void abrirPerfilAmigo(amigo.uid)}
                className="group cursor-pointer rounded-xl border-2 border-white/50 bg-white/40 p-3 shadow-sm transition-colors hover:bg-white/60"
              >
                <div className="flex items-center gap-4">
                  <div className="relative">
                    <img
                      src={`/${amigo.foto}`}
                      alt=""
                      className="h-14 w-14 rounded-full border-2 border-[#7a32a8] object-cover transition-transform group-hover:scale-105"
                    />
                    <div className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full border border-white bg-[#7a32a8]">
                      <span className="text-[10px] font-black text-white">{amigo.nivel}</span>
                    </div>
                  </div>
                  <span className="max-w-[200px] truncate text-base font-black uppercase text-[#7a32a8]">
                    {amigo.nome}
                  </span>
                </div>
              </button>
            ))
          )}
        </div>
      </main>

      <footer className="pointer-events-none absolute bottom-4 left-0 z-10 mt-auto flex w-full justify-center pb-2">
        <button
          type="button"
          onClick={() => navigate('/batalha')}
          className="pointer-events-auto rounded-full border-2 border-[#dca3e8] bg-[#7a32a8] px-10 py-2.5 text-sm font-black uppercase tracking-wider text-white shadow-lg transition-transform hover:-translate-y-1 hover:bg-purple-600"
        >
          VOLTAR
        </button>
      </footer>

      {showModalBusca && (
        <div className="pointer-events-auto fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/90 p-4 backdrop-blur-md">
          <div className="relative flex h-[80%] max-h-[600px] w-full max-w-sm flex-col rounded-2xl border-4 border-[#7a32a8] bg-[#dca3e8] p-5 shadow-2xl">
            <button
              type="button"
              onClick={fecharModalBusca}
              className="absolute right-4 top-2 text-xl font-black text-[#7a32a8] transition-colors hover:text-purple-600"
            >
              X
            </button>

            <h2 className="mb-4 text-center text-lg font-black uppercase tracking-wider text-[#7a32a8]">
              Adicionar Amigos
            </h2>

            <input
              type="text"
              value={termoBusca}
              onChange={(e) => setTermoBusca(e.target.value)}
              placeholder="Digite o nome do jogador..."
              className="mb-4 w-full flex-shrink-0 rounded-full border-2 border-[#7a32a8]/30 bg-[#bc7bd4] px-4 py-2 text-center text-xs font-black uppercase text-[#7a32a8] placeholder-[#7a32a8]/70 shadow-inner outline-none transition-colors focus:border-[#7a32a8]"
            />

            <div className="no-scrollbar mb-4 min-h-[120px] flex-grow overflow-y-auto rounded-xl border border-[#7a32a8]/20 bg-white/30 p-2">
              {termoBusca.trim() === '' ? (
                <span className="mt-2 block text-center text-[10px] font-bold text-[#7a32a8]">
                  Pesquise para adicionar...
                </span>
              ) : buscando ? (
                <span className="mt-2 block animate-pulse text-center text-[10px] font-bold text-[#7a32a8]">
                  Buscando...
                </span>
              ) : resultadosBusca.length === 0 ? (
                <span className="mt-2 block text-center text-[10px] font-bold text-[#7a32a8]">
                  Nenhum jogador encontrado.
                </span>
              ) : (
                <div className="flex flex-col gap-2">
                  {resultadosBusca.map((resultado) => (
                    <div
                      key={resultado.uid}
                      className="flex items-center justify-between rounded-lg border border-[#7a32a8]/20 bg-white p-2 shadow-sm"
                    >
                      <div className="flex flex-col">
                        <span className="text-xs font-black uppercase text-[#7a32a8]">
                          {resultado.nome}
                        </span>
                        <span className="text-[9px] font-bold text-[#7a32a8]/70">
                          Nível {resultado.nivel}
                        </span>
                      </div>
                      {resultado.jaAmigo ? (
                        <span className="text-[10px] font-black uppercase text-[#7a32a8]/50">
                          JÁ AMIGO
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void enviarPedidoAmizade(resultado.uid, resultado.nome)}
                          className="rounded-full bg-[#7a32a8] px-3 py-1.5 text-[9px] font-black uppercase text-white shadow-sm transition-transform hover:scale-105 hover:bg-purple-600"
                        >
                          ADICIONAR
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="mb-4 h-px w-full flex-shrink-0 bg-[#7a32a8]/20" />

            <h2 className="mb-2 text-center text-sm font-black uppercase tracking-wider text-[#7a32a8]">
              Convites Recebidos
            </h2>

            <div className="no-scrollbar h-[35%] min-h-[120px] overflow-y-auto rounded-xl border border-[#7a32a8]/20 bg-white/30 p-2">
              {convites.length === 0 ? (
                <span className="mt-2 block text-center text-[10px] font-bold text-[#7a32a8]">
                  Nenhum convite pendente.
                </span>
              ) : (
                <div className="flex flex-col gap-2">
                  {convites.map((convite) => (
                    <div
                      key={convite.uid}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#7a32a8]/20 bg-white p-2 shadow-sm"
                    >
                      <div className="flex items-center gap-2 overflow-hidden">
                        <img
                          src={`/${convite.foto || 'fundo_carta.png'}`}
                          alt=""
                          className="h-8 w-8 flex-shrink-0 rounded-full border border-[#7a32a8] object-cover"
                        />
                        <div className="flex flex-col overflow-hidden">
                          <span className="truncate text-xs font-black uppercase text-[#7a32a8]">
                            {convite.nome}
                          </span>
                          <span className="text-[9px] font-bold text-[#7a32a8]/70">
                            Nível {convite.nivel}
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-shrink-0 gap-1">
                        <button
                          type="button"
                          onClick={() => void responderConvite(convite.uid, false)}
                          className="rounded-md bg-red-500 px-2.5 py-1.5 text-[9px] font-black text-white shadow-sm hover:bg-red-600"
                        >
                          X
                        </button>
                        <button
                          type="button"
                          onClick={() => void responderConvite(convite.uid, true)}
                          className="rounded-md bg-[#22c55e] px-2.5 py-1.5 text-[9px] font-black uppercase text-white shadow-sm hover:bg-green-600"
                        >
                          ACEITAR
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {showModalPerfil && perfilAmigo && (
        <div className="pointer-events-auto fixed inset-0 z-[150] flex flex-col items-center justify-center bg-black/90 p-4 backdrop-blur-md">
          <div className="relative flex w-full max-w-sm flex-col items-center rounded-[2rem] border-4 border-[#7a32a8] bg-[#dca3e8] p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => setShowModalPerfil(false)}
              className="absolute right-5 top-4 z-50 text-2xl font-black text-[#7a32a8] transition-colors hover:text-purple-600"
            >
              X
            </button>

            <div className="relative mb-6 mt-2 flex flex-col items-center">
              <div className="mb-3 flex h-28 w-28 items-center justify-center overflow-hidden rounded-full border-4 border-[#7a32a8] bg-[#bc7bd4] shadow-lg">
                <img
                  src={`/${perfilAmigo.fotoPerfil || 'fundo_carta.png'}`}
                  alt=""
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="absolute bottom-[28px] flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#dca3e8] bg-[#7a32a8] shadow-md">
                <span className="text-sm font-black text-white">{perfilAmigo.nivel || 1}</span>
              </div>
              <h2 className="mt-1 text-center text-2xl font-black uppercase tracking-widest text-[#7a32a8] drop-shadow-sm">
                {nomePerfilAmigo}
              </h2>
            </div>

            <div className="mb-4 w-full rounded-2xl border border-[#7a32a8]/20 bg-[#bc7bd4]/30 p-4">
              <h3 className="mb-2 text-center text-sm font-black uppercase text-[#7a32a8]">
                Estatísticas
              </h3>
              <ul className="space-y-1.5 text-xs font-bold text-[#7a32a8]">
                <li className="flex justify-between border-b border-[#7a32a8]/10 pb-1">
                  <span>Batalhas Vencidas:</span>
                  <span>{perfilAmigo.estatisticas?.batalhasVencidas || 0}</span>
                </li>
                <li className="flex justify-between border-b border-[#7a32a8]/10 pb-1">
                  <span>Cartas na Coleção:</span>
                  <span>{contarCartasColecao(perfilAmigo.colecao)}</span>
                </li>
                <li className="flex justify-between">
                  <span>Trocas Realizadas:</span>
                  <span>{perfilAmigo.estatisticas?.trocasFeitas || 0}</span>
                </li>
              </ul>
            </div>

            <div className="w-full">
              <h3 className="mb-2 text-center text-sm font-black uppercase text-[#7a32a8]">
                Badges Conquistadas
              </h3>
              <div className="grid min-h-[80px] grid-cols-4 place-items-center gap-2 rounded-2xl border border-[#7a32a8]/20 bg-[#bc7bd4]/30 p-3">
                {Object.keys(perfilAmigo.badges || {}).length === 0 ? (
                  <span className="col-span-4 text-center text-[10px] font-bold text-[#7a32a8]/60">
                    Nenhuma badge ainda.
                  </span>
                ) : (
                  Object.keys(perfilAmigo.badges || {}).map((badgeId) => {
                    const info = INFO_BADGES[badgeId];
                    if (!info) return null;
                    return (
                      <div key={badgeId} className="flex flex-col items-center">
                        <img
                          src={`/${info.imagem}`}
                          alt=""
                          className="mb-0.5 h-10 w-10 object-contain drop-shadow-sm"
                        />
                        <span className="text-center text-[7px] font-black uppercase leading-tight text-[#7a32a8]">
                          {info.nome}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </PageLayout>
  );
}

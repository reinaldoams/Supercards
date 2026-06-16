import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  addDoc,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  limit,
  type Unsubscribe,
} from 'firebase/firestore';
import PageLayout from '../components/PageLayout';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { INFO_CARTAS } from '../data/cartas';
import { db } from '../lib/firebase';
import type { Notificacao, UserData } from '../types/user';
import { obterGameDay } from '../utils/gameDay';
import { calcularXPMaximo, processLevelUp } from '../utils/xp';

const CUSTOS_TROCA: Record<string, number> = {
  Comum: 10,
  Rara: 40,
  Lendária: 100,
  Épica: 200,
};

interface TrocaData {
  remetenteId: string;
  remetenteNome: string;
  destinatarioId: string;
  destinatarioNome: string;
  participantes: string[];
  status: string;
  cartaRemetente: string | null;
  cartaDestinatario: string | null;
  pagoRemetente: boolean;
  pagoDestinatario: boolean;
}

interface ConviteTroca {
  id: string;
  remetenteNome: string;
}

function calcularCusto(id1: string | null, id2: string | null): number | null {
  if (!id1 || !id2) return null;
  const r1 = INFO_CARTAS[id1 as keyof typeof INFO_CARTAS]?.raridade;
  const r2 = INFO_CARTAS[id2 as keyof typeof INFO_CARTAS]?.raridade;
  return Math.max(CUSTOS_TROCA[r1 || 'Comum'] || 10, CUSTOS_TROCA[r2 || 'Comum'] || 10);
}

export default function TradePage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const { showToast } = useToast();

  const [dados, setDados] = useState<UserData | null>(null);
  const [minhaColecao, setMinhaColecao] = useState<Record<string, number>>({});
  const [currentUserName, setCurrentUserName] = useState('JOGADOR');
  const [fragmentos, setFragmentos] = useState(0);

  const [showModalTrocas, setShowModalTrocas] = useState(false);
  const [showModalSelecao, setShowModalSelecao] = useState(false);
  const [termoBusca, setTermoBusca] = useState('');
  const [listaAmigos, setListaAmigos] = useState<Array<{ id: string; nome: string }>>([]);
  const [buscandoAmigos, setBuscandoAmigos] = useState(false);
  const [amigoSelecionado, setAmigoSelecionado] = useState<{ id: string; nome: string } | null>(null);
  const [convitesRecebidos, setConvitesRecebidos] = useState<ConviteTroca[]>([]);
  const [conviteSelecionadoId, setConviteSelecionadoId] = useState<string | null>(null);
  const [enviandoConvite, setEnviandoConvite] = useState(false);

  const [statusTroca, setStatusTroca] = useState('MESA LIVRE');
  const [minhaCarta, setMinhaCarta] = useState<string | null>(null);
  const [cartaAmigo, setCartaAmigo] = useState<string | null>(null);
  const [textoAguardando, setTextoAguardando] = useState('Aguardando...');
  const [custoTroca, setCustoTroca] = useState<number | null>(null);
  const [btnTrocaEstado, setBtnTrocaEstado] = useState<'inativo' | 'ativo' | 'aguardando' | 'processando'>('inativo');
  const [mesaAtiva, setMesaAtiva] = useState(false);

  const trocaAtivaId = useRef<string | null>(null);
  const souRemetente = useRef(false);
  const trocaProcessada = useRef(false);
  const escutadorTroca = useRef<Unsubscribe | null>(null);
  const tempoInativo = useRef(0);

  const nivel = dados?.nivel || 1;
  const xpAtual = dados?.xp || 0;
  const xpMaximo = calcularXPMaximo(nivel);
  const porcentagemXp = Math.min((xpAtual / xpMaximo) * 100, 100);

  const resetarMesa = useCallback(() => {
    trocaAtivaId.current = null;
    trocaProcessada.current = false;
    souRemetente.current = false;
    if (escutadorTroca.current) {
      escutadorTroca.current();
      escutadorTroca.current = null;
    }
    setStatusTroca('MESA LIVRE');
    setMinhaCarta(null);
    setCartaAmigo(null);
    setTextoAguardando('Aguardando...');
    setCustoTroca(null);
    setBtnTrocaEstado('inativo');
    setMesaAtiva(false);
  }, []);

  const finalizarTrocaLocal = useCallback(
    async (idTroca: string, cartaDada: string, cartaRecebida: string) => {
      if (!user) return;

      try {
        const userRef = doc(db, 'users', user.uid);
        const userSnap = await getDoc(userRef);
        const dadosUser = userSnap.exists() ? (userSnap.data() as UserData) : {};

        const badgesJogador = { ...(dadosUser.badges || {}) };
        const notificacoesNovas: Notificacao[] = [];
        let ganhouBadgeTroca = false;
        let ganhouBadgeColecao = false;
        let qtdBadgesColecao = 0;

        const colecao = { ...(dadosUser.colecao || {}) };
        colecao[cartaDada] = (colecao[cartaDada] || 0) - 1;
        colecao[cartaRecebida] = (colecao[cartaRecebida] || 0) + 1;
        const trocasFeitas = (dadosUser.estatisticas?.trocasFeitas || 0) + 1;

        if (trocasFeitas >= 20 && !badgesJogador['badge-004']) {
          badgesJogador['badge-004'] = true;
          ganhouBadgeTroca = true;
          notificacoesNovas.push({
            id: 'notif_' + Date.now() + '_badge004',
            titulo: '🏆 Conquista: Troca Troca',
            texto: 'Você fez 20 trocas ao todo!\nRecompensas: 50 XP e 50 Moedas.',
            lida: false,
            data: new Date().toISOString(),
          });
        }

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
            ganhouBadgeColecao = true;
            qtdBadgesColecao++;
          }
        }
        if (!badgesJogador['badge-002']) {
          if ((colecao['020'] || 0) > 0 && (colecao['036'] || 0) > 0 && (colecao['045'] || 0) > 0) {
            badgesJogador['badge-002'] = true;
            ganhouBadgeColecao = true;
            qtdBadgesColecao++;
          }
        }
        if (!badgesJogador['badge-009']) {
          if ((colecao['009'] || 0) > 0 && (colecao['027'] || 0) > 0) {
            badgesJogador['badge-009'] = true;
            ganhouBadgeColecao = true;
            qtdBadgesColecao++;
          }
        }

        if (ganhouBadgeColecao) {
          notificacoesNovas.push({
            id: 'notif_' + Date.now() + '_badgescolecao',
            titulo: '🏆 Conquistas de Coleção',
            texto: `Você completou coleções e ganhou ${qtdBadgesColecao} badge(s)!\nRecompensas: ${50 * qtdBadgesColecao} XP e ${50 * qtdBadgesColecao} Moedas.`,
            lida: false,
            data: new Date().toISOString(),
          });
        }

        const pacoteMissoes = { ...(dadosUser.missoesDiarias || { dataReset: '', lista: [] }) };
        const hoje = obterGameDay();
        let atualizouMissao = false;
        let msgMissaoProgresso = '';

        if (pacoteMissoes.dataReset === hoje && pacoteMissoes.lista) {
          pacoteMissoes.lista.forEach((m) => {
            if (m.id === 'troca' && m.progresso < m.meta) {
              m.progresso++;
              atualizouMissao = true;
              msgMissaoProgresso = `🎯 Progresso: ${m.desc}`;
            }
          });
        }

        const bonusXp =
          (ganhouBadgeTroca ? 50 : 0) + (ganhouBadgeColecao ? 50 * qtdBadgesColecao : 0);
        let bonusMoedas =
          (ganhouBadgeTroca ? 50 : 0) + (ganhouBadgeColecao ? 50 * qtdBadgesColecao : 0);

        const levelUp = processLevelUp(dadosUser.nivel || 1, dadosUser.xp || 0, bonusXp);
        bonusMoedas += levelUp.bonusMoedas;
        notificacoesNovas.push(...levelUp.notificacoesNovas);

        const updates: Record<string, unknown> = {
          [`colecao.${cartaDada}`]: increment(-1),
          [`colecao.${cartaRecebida}`]: increment(1),
          'estatisticas.trocasFeitas': increment(1),
          badges: badgesJogador,
          xp: levelUp.xp,
          nivel: levelUp.nivel,
          moedas: increment(bonusMoedas),
        };

        if (levelUp.pacotesBasicos > 0) {
          updates['inventario.pacoteBasico'] = increment(levelUp.pacotesBasicos);
        }
        if (levelUp.pacotesPremium > 0) {
          updates['inventario.pacotePremium'] = increment(levelUp.pacotesPremium);
        }
        if (atualizouMissao) updates.missoesDiarias = pacoteMissoes;
        if (notificacoesNovas.length > 0) updates.notificacoes = arrayUnion(...notificacoesNovas);

        await updateDoc(userRef, updates);

        setMinhaColecao((prev) => ({
          ...prev,
          [cartaDada]: (prev[cartaDada] || 0) - 1,
          [cartaRecebida]: (prev[cartaRecebida] || 0) + 1,
        }));
        setDados((prev) =>
          prev
            ? {
                ...prev,
                colecao: {
                  ...prev.colecao,
                  [cartaDada]: (prev.colecao?.[cartaDada] || 0) - 1,
                  [cartaRecebida]: (prev.colecao?.[cartaRecebida] || 0) + 1,
                },
                xp: levelUp.xp,
                nivel: levelUp.nivel,
                moedas: (prev.moedas || 0) + bonusMoedas,
              }
            : prev,
        );

        showToast(
          `✨ Troca concluída com sucesso!<br><span class="text-xs">Você recebeu a carta ${cartaRecebida}</span>`,
        );

        let delay = 1500;
        if (atualizouMissao) {
          setTimeout(() => showToast(msgMissaoProgresso), delay);
          delay += 1500;
        }
        if (ganhouBadgeTroca) {
          setTimeout(
            () =>
              showToast(
                `🏆 NOVA CONQUISTA!<br><span class="text-xs font-normal">Badge: Troca Troca (20 trocas).</span><br><span class="text-sm">Recompensa: +50 XP e +50 <img src="/moedas.png" class="inline w-4 h-4 align-text-bottom"></span>`,
              ),
            delay,
          );
          delay += 1500;
        }
        if (ganhouBadgeColecao) {
          setTimeout(
            () =>
              showToast(
                `🏆 NOVA CONQUISTA!<br><span class="text-xs font-normal">Você ganhou ${qtdBadgesColecao} badge(s) de coleção.</span><br><span class="text-sm">Recompensa: +${50 * qtdBadgesColecao} XP e +${50 * qtdBadgesColecao} <img src="/moedas.png" class="inline w-4 h-4 align-text-bottom"></span>`,
              ),
            delay,
          );
          delay += 1500;
        }
        if (levelUp.subiuNivel) {
          setTimeout(() => showToast(levelUp.msgLevelUpPopup), delay);
        }

        if (souRemetente.current) {
          setTimeout(async () => {
            await deleteDoc(doc(db, 'trocas', idTroca));
          }, 3000);
        }
      } catch (e) {
        console.error(e);
      }
    },
    [user, showToast],
  );

  const escutarMesaTroca = useCallback(
    (idDaTroca: string) => {
      if (escutadorTroca.current) escutadorTroca.current();

      setStatusTroca('ESCOLHENDO CARTAS...');
      setMesaAtiva(true);

      escutadorTroca.current = onSnapshot(doc(db, 'trocas', idDaTroca), async (docSnap) => {
        if (!docSnap.exists()) {
          showToast('⚠️ A troca atual foi cancelada ou finalizada.');
          resetarMesa();
          return;
        }

        const troca = docSnap.data() as TrocaData;
        const minhaCartaId = souRemetente.current ? troca.cartaRemetente : troca.cartaDestinatario;
        const cartaAmigoId = souRemetente.current ? troca.cartaDestinatario : troca.cartaRemetente;

        const jaPaguei = souRemetente.current ? troca.pagoRemetente : troca.pagoDestinatario;
        const amigoPagou = souRemetente.current ? troca.pagoDestinatario : troca.pagoRemetente;

        setMinhaCarta(minhaCartaId);
        setCartaAmigo(cartaAmigoId);

        if (!cartaAmigoId) {
          setTextoAguardando(
            `${souRemetente.current ? troca.destinatarioNome : troca.remetenteNome} escolhendo...`,
          );
        }

        if (minhaCartaId && cartaAmigoId) {
          const custo = calcularCusto(minhaCartaId, cartaAmigoId);
          setCustoTroca(custo);
          setStatusTroca('CARTAS SELECIONADAS!');

          if (!jaPaguei) {
            setBtnTrocaEstado('ativo');
          } else if (!amigoPagou) {
            setBtnTrocaEstado('aguardando');
          }

          if (jaPaguei && amigoPagou && !trocaProcessada.current) {
            trocaProcessada.current = true;
            setStatusTroca('TROCA CONCLUÍDA!');
            await finalizarTrocaLocal(idDaTroca, minhaCartaId, cartaAmigoId);
          }
        }
      });
    },
    [showToast, resetarMesa, finalizarTrocaLocal],
  );

  const carregarListaAmigos = useCallback(
    async (termo: string) => {
      if (!user) return;
      setBuscandoAmigos(true);

      try {
        const usersRef = collection(db, 'users');
        const q = query(usersRef, limit(50));
        const snap = await getDocs(q);
        const termoNormalizado = termo.toLowerCase().trim();
        const resultados: Array<{ id: string; nome: string }> = [];

        snap.forEach((docSnap) => {
          if (docSnap.id !== user.uid) {
            const dadosUser = docSnap.data() as UserData;
            const nomeDb = dadosUser.nome || dadosUser.nomeDisplay || 'JOGADOR';
            if (nomeDb.toLowerCase().includes(termoNormalizado) || termoNormalizado === '') {
              resultados.push({ id: docSnap.id, nome: nomeDb.toUpperCase() });
            }
          }
        });

        setListaAmigos(resultados);
      } catch (e) {
        console.error(e);
      } finally {
        setBuscandoAmigos(false);
      }
    },
    [user],
  );

  useEffect(() => {
    if (!showModalTrocas) return;
    void carregarListaAmigos(termoBusca);
  }, [termoBusca, showModalTrocas, carregarListaAmigos]);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      navigate('/', { replace: true });
      return;
    }

    const nome = user.displayName?.toUpperCase() || 'JOGADOR';
    setCurrentUserName(nome);

    const carregar = async () => {
      const snap = await getDoc(doc(db, 'users', user.uid));
      if (snap.exists()) {
        const dadosUser = snap.data() as UserData;
        setDados(dadosUser);
        setMinhaColecao(dadosUser.colecao || {});
        setFragmentos(dadosUser.fragmentos || 0);
      }

      const qTrocaAberta = query(
        collection(db, 'trocas'),
        where('participantes', 'array-contains', user.uid),
      );
      const snapAberta = await getDocs(qTrocaAberta);

      snapAberta.forEach((d) => {
        const status = d.data().status;
        if (status === 'escolhendo_cartas' || status === 'aguardando_pagamentos') {
          trocaAtivaId.current = d.id;
          souRemetente.current = d.data().remetenteId === user.uid;
          escutarMesaTroca(d.id);
        }
      });
    };

    void carregar();
  }, [user, loading, navigate, escutarMesaTroca]);

  useEffect(() => {
    if (!user) return;

    const q = query(
      collection(db, 'trocas'),
      where('destinatarioId', '==', user.uid),
      where('status', '==', 'convite_pendente'),
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const convites: ConviteTroca[] = [];
      snapshot.forEach((docSnap) => {
        convites.push({ id: docSnap.id, remetenteNome: docSnap.data().remetenteNome });
      });
      setConvitesRecebidos(convites);
      if (convites.length === 0) setConviteSelecionadoId(null);
    });

    return () => unsubscribe();
  }, [user]);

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
      if (escutadorTroca.current) escutadorTroca.current();
    };
  }, []);

  const enviarConvite = async () => {
    if (!user) return;
    if (trocaAtivaId.current) {
      setShowModalTrocas(false);
      showToast('❌ Você já possui uma troca ativa na mesa!');
      return;
    }
    if (!amigoSelecionado) {
      showToast('Selecione um amigo na lista primeiro!');
      return;
    }

    setEnviandoConvite(true);
    try {
      await addDoc(collection(db, 'trocas'), {
        remetenteId: user.uid,
        remetenteNome: currentUserName,
        destinatarioId: amigoSelecionado.id,
        destinatarioNome: amigoSelecionado.nome,
        participantes: [user.uid, amigoSelecionado.id],
        status: 'convite_pendente',
        cartaRemetente: null,
        cartaDestinatario: null,
        pagoRemetente: false,
        pagoDestinatario: false,
        dataCriacao: serverTimestamp(),
      });

      try {
        await updateDoc(doc(db, 'users', amigoSelecionado.id), {
          notificacoes: arrayUnion({
            id: 'notif_convite_troca_' + Date.now(),
            titulo: '🔄 Convite de Troca',
            texto: `${currentUserName} quer trocar cartas com você! Vá até a mesa de trocas para aceitar ou recusar.`,
            lida: false,
            data: new Date().toISOString(),
          }),
        });
      } catch (eNotif) {
        console.log('Notificação bloqueada pelo Firebase, mas a troca foi criada com sucesso.', eNotif);
      }

      showToast(`Convite enviado para ${amigoSelecionado.nome}!`);
      setAmigoSelecionado(null);
      setTermoBusca('');
      setShowModalTrocas(false);
    } catch (error) {
      console.error('Erro ao enviar:', error);
      showToast('Erro interno: ' + (error as Error).message);
    } finally {
      setEnviandoConvite(false);
    }
  };

  const recusarConvite = async () => {
    if (!conviteSelecionadoId) return;
    try {
      await deleteDoc(doc(db, 'trocas', conviteSelecionadoId));
      showToast('Convite recusado.');
      setConviteSelecionadoId(null);
    } catch (e) {
      console.error(e);
    }
  };

  const aceitarConvite = async () => {
    if (!user) return;
    if (trocaAtivaId.current) {
      setShowModalTrocas(false);
      showToast('❌ Você já possui uma troca ativa na mesa!');
      return;
    }
    if (!conviteSelecionadoId) return;

    const idDoConvite = conviteSelecionadoId;
    try {
      await updateDoc(doc(db, 'trocas', idDoConvite), { status: 'escolhendo_cartas' });

      trocaAtivaId.current = idDoConvite;
      souRemetente.current = false;
      trocaProcessada.current = false;
      escutarMesaTroca(idDoConvite);

      showToast('✅ Troca iniciada! Selecione sua carta na mesa.');
      setConviteSelecionadoId(null);
      setShowModalTrocas(false);
    } catch (e) {
      console.error(e);
    }
  };

  const efetivarTroca = async () => {
    if (!user || !trocaAtivaId.current || btnTrocaEstado !== 'ativo' || custoTroca === null) return;

    const userSnap = await getDoc(doc(db, 'users', user.uid));
    const fragAtual = (userSnap.data() as UserData)?.fragmentos || 0;

    if (fragAtual < custoTroca) {
      showToast('❌ Você não tem fragmentos suficientes!');
      return;
    }

    setBtnTrocaEstado('processando');

    try {
      await updateDoc(doc(db, 'users', user.uid), {
        fragmentos: increment(-custoTroca),
      });

      const campoPago = souRemetente.current ? 'pagoRemetente' : 'pagoDestinatario';
      await updateDoc(doc(db, 'trocas', trocaAtivaId.current), {
        [campoPago]: true,
      });

      showToast('Aguardando o amigo confirmar...');
      setFragmentos(fragAtual - custoTroca);
    } catch (e) {
      console.error(e);
      showToast('Erro ao processar pagamento.');
      setBtnTrocaEstado('ativo');
    }
  };

  const cancelarTroca = async () => {
    if (!trocaAtivaId.current) return;
    if (!confirm('Tem certeza que deseja cancelar e abandonar a mesa de troca?')) return;

    try {
      await deleteDoc(doc(db, 'trocas', trocaAtivaId.current));
    } catch (e) {
      console.error('Erro ao cancelar troca:', e);
      showToast('Erro ao cancelar a troca.');
    }
  };

  const selecionarCarta = async (id: string) => {
    if (!trocaAtivaId.current) return;
    const campoDb = souRemetente.current ? 'cartaRemetente' : 'cartaDestinatario';
    await updateDoc(doc(db, 'trocas', trocaAtivaId.current), { [campoDb]: id });
    setShowModalSelecao(false);
  };

  const abrirSelecaoCarta = () => {
    if (!trocaAtivaId.current) {
      showToast('⚠️ Você precisa enviar ou aceitar um convite primeiro!');
      return;
    }
    setShowModalSelecao(true);
  };

  const cartasRepetidas = Object.keys(minhaColecao).filter((id) => minhaColecao[id] > 1);
  const temConvitesPendentes = convitesRecebidos.length > 0;

  return (
    <PageLayout className="relative h-full overflow-hidden">
      <header className="mb-2 mt-4 flex items-center gap-4">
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
                {currentUserName}
              </span>
            </div>
            <div className="flex flex-shrink-0 items-center justify-center gap-1 rounded-full bg-[#dca3e8] px-3 py-2 shadow-md">
              <span className="text-sm font-black text-[#7a32a8]">{fragmentos}</span>
              <img src="/fragmento.png" alt="" className="h-4 w-4 object-contain" />
            </div>
          </div>
          <div className="mt-1 flex w-full flex-col items-center">
            <div className="h-3 w-full overflow-hidden rounded-full border border-[#dca3e8] bg-transparent shadow-inner">
              <div
                className="h-full bg-[#dca3e8] transition-all duration-500"
                style={{ width: `${porcentagemXp}%` }}
              />
            </div>
            <span className="mt-1 text-[10px] font-bold text-[#dca3e8]">
              {xpAtual}/{xpMaximo} xp
            </span>
          </div>
        </div>
      </header>

      <h1 className="mb-3 mt-2 flex items-center justify-center gap-2 text-center text-xl font-black uppercase text-[#dca3e8] drop-shadow-md">
        TROCAS
      </h1>

      <div className="relative z-10 mb-4 flex w-full justify-center">
        <button
          type="button"
          onClick={() => setShowModalTrocas(true)}
          className="flex items-center gap-2 rounded-full border-2 border-[#bc7bd4] bg-[#dca3e8] px-6 py-2.5 text-xs font-black uppercase tracking-wide text-[#7a32a8] shadow-md transition-transform hover:scale-105 hover:bg-[#bc7bd4]"
        >
          <span>🔍 Nova Troca / Convites</span>
          {temConvitesPendentes && (
            <span className="relative flex h-3 w-3">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
              <span className="relative inline-flex h-3 w-3 rounded-full border border-white bg-red-600" />
            </span>
          )}
        </button>
      </div>

      <main className="flex flex-grow flex-col gap-3 overflow-hidden pb-24">
        <div className="relative flex flex-grow flex-col items-center justify-center rounded-3xl border-2 border-[#bc7bd4] bg-[#dca3e8] p-5 shadow-xl">
          <span className="absolute top-5 w-full text-center text-xs font-black uppercase tracking-widest text-[#7a32a8]">
            {statusTroca}
          </span>

          <div className="mb-2 mt-8 flex w-full flex-grow items-center justify-around">
            <div className="flex flex-col items-center gap-3">
              <span className="text-[13px] font-black uppercase tracking-wider text-[#7a32a8]">
                ENVIAR:
              </span>
              <button
                type="button"
                onClick={abrirSelecaoCarta}
                className="relative flex h-28 w-20 cursor-pointer items-center justify-center overflow-hidden rounded-lg border-[3px] border-dashed border-[#7a32a8] bg-gray-800 shadow-inner transition-all hover:border-solid"
              >
                {!minhaCarta && <span className="text-4xl font-bold text-[#bc7bd4]">+</span>}
                {minhaCarta && (
                  <img
                    src={`/${INFO_CARTAS[minhaCarta as keyof typeof INFO_CARTAS]?.imagem}`}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                )}
              </button>
            </div>

            <div className="flex flex-col items-center gap-3">
              <span className="text-[13px] font-black uppercase tracking-wider text-[#7a32a8]">
                Receber:
              </span>
              <div className="relative flex h-28 w-20 items-center justify-center overflow-hidden rounded-lg border-[3px] border-[#bc7bd4] bg-gray-800 opacity-70 shadow-inner">
                {!cartaAmigo && (
                  <span className="px-1 text-center text-[10px] font-black text-[#bc7bd4]">
                    {textoAguardando}
                  </span>
                )}
                {cartaAmigo && (
                  <img
                    src={`/${INFO_CARTAS[cartaAmigo as keyof typeof INFO_CARTAS]?.imagem}`}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void efetivarTroca()}
            disabled={btnTrocaEstado === 'inativo' || btnTrocaEstado === 'aguardando' || btnTrocaEstado === 'processando'}
            className={`mt-4 flex items-center justify-center gap-2 rounded-full px-10 py-2 text-sm font-black uppercase tracking-widest shadow-md transition-all ${
              btnTrocaEstado === 'ativo'
                ? 'cursor-pointer border-2 border-[#22c55e] bg-[#4ade80] text-[#7a32a8] hover:scale-105'
                : 'cursor-not-allowed border border-[#7a32a8]/20 bg-[#bc7bd4] text-[#7a32a8] opacity-50'
            }`}
          >
            {btnTrocaEstado === 'processando' ? (
              'Processando... ⏳'
            ) : btnTrocaEstado === 'aguardando' ? (
              'Aguardando amigo...'
            ) : (
              <>
                TROCAR{' '}
                <span className="ml-1 flex items-center gap-0.5 text-xs font-normal">
                  {custoTroca ?? '--'}{' '}
                  <img src="/fragmento.png" alt="" className="h-4 w-4 object-contain" />
                </span>
              </>
            )}
          </button>

          {mesaAtiva && (
            <button
              type="button"
              onClick={() => void cancelarTroca()}
              className="mt-3 text-[10px] font-black uppercase tracking-wider text-red-500 underline transition-colors hover:text-red-700"
            >
              Cancelar Troca
            </button>
          )}
        </div>
      </main>

      <footer className="pointer-events-none absolute bottom-10 left-0 z-10 mt-auto flex w-full justify-center pb-2">
        <button
          type="button"
          onClick={() => navigate('/menu')}
          className="pointer-events-auto rounded-full border-2 border-[#dca3e8] bg-[#7a32a8] px-12 py-2.5 text-sm font-black uppercase tracking-widest text-white shadow-lg transition-transform hover:-translate-y-1 hover:bg-purple-600"
        >
          RETORNAR
        </button>
      </footer>

      {showModalTrocas && (
        <div className="pointer-events-auto fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/90 p-4 backdrop-blur-md">
          <div className="relative flex h-[85%] max-h-[600px] w-full max-w-sm flex-col rounded-2xl border-4 border-[#7a32a8] bg-[#dca3e8] p-5 shadow-2xl">
            <button
              type="button"
              onClick={() => setShowModalTrocas(false)}
              className="absolute right-4 top-2 text-xl font-black text-[#7a32a8] transition-colors hover:text-purple-600"
            >
              X
            </button>

            <h2 className="mb-4 mt-2 text-center text-lg font-black uppercase tracking-wider text-[#7a32a8]">
              Convidar para Troca
            </h2>

            <input
              type="text"
              value={termoBusca}
              onChange={(e) => setTermoBusca(e.target.value)}
              placeholder="Buscar jogador..."
              className="mb-3 w-full flex-shrink-0 rounded-full border-2 border-[#7a32a8]/30 bg-[#bc7bd4] px-4 py-2.5 text-center text-xs font-black uppercase text-[#7a32a8] placeholder-[#7a32a8]/70 shadow-inner outline-none transition-colors focus:border-[#7a32a8]"
            />

            <div className="no-scrollbar mb-3 flex min-h-[120px] flex-grow flex-col gap-2 overflow-y-auto rounded-xl border border-[#7a32a8]/20 bg-white/30 p-2">
              {buscandoAmigos ? (
                <span className="mt-2 animate-pulse text-center text-[10px] font-bold text-[#7a32a8]">
                  Buscando...
                </span>
              ) : listaAmigos.length === 0 ? (
                <span className="mt-2 text-center text-[10px] font-bold text-[#7a32a8]">
                  {termoBusca ? 'Nenhum jogador encontrado.' : 'Pesquise o nome do jogador.'}
                </span>
              ) : (
                listaAmigos.map((amigo) => (
                  <button
                    key={amigo.id}
                    type="button"
                    onClick={() => setAmigoSelecionado(amigo)}
                    className={`flex-shrink-0 cursor-pointer rounded-full border-2 py-2.5 px-3 text-center text-[10px] font-black tracking-wider shadow-sm transition-all ${
                      amigoSelecionado?.id === amigo.id
                        ? 'scale-[1.03] border-[#7a32a8] bg-[#22c55e] text-[#7a32a8]'
                        : 'border-[#22c55e] bg-[#4ade80] text-[#7a32a8]'
                    }`}
                  >
                    {amigo.nome}
                  </button>
                ))
              )}
            </div>

            <button
              type="button"
              onClick={() => void enviarConvite()}
              disabled={enviandoConvite}
              className={`mb-5 w-full flex-shrink-0 rounded-full border border-[#bc7bd4]/30 bg-[#7a32a8] py-3 text-[11px] font-black uppercase text-white shadow-md transition-all hover:-translate-y-0.5 hover:bg-purple-600 ${
                enviandoConvite ? 'cursor-not-allowed opacity-50' : ''
              }`}
            >
              {enviandoConvite ? 'ENVIANDO...' : 'ENVIAR CONVITE DE TROCA'}
            </button>

            <div className="mb-5 h-px w-full flex-shrink-0 bg-[#7a32a8]/30" />

            <h2 className="mb-2 text-center text-sm font-black uppercase tracking-wider text-[#7a32a8]">
              Convites Recebidos
            </h2>

            <div className="no-scrollbar mb-3 flex h-[25%] min-h-[100px] flex-col gap-2 overflow-y-auto rounded-xl border border-[#7a32a8]/20 bg-white/30 p-2">
              {convitesRecebidos.length === 0 ? (
                <span className="mt-2 text-center text-[10px] font-bold text-[#7a32a8]">
                  Nenhum convite pendente.
                </span>
              ) : (
                convitesRecebidos.map((convite) => (
                  <button
                    key={convite.id}
                    type="button"
                    onClick={() => setConviteSelecionadoId(convite.id)}
                    className={`flex-shrink-0 cursor-pointer rounded-full border-2 py-2.5 px-3 text-center text-[10px] font-black tracking-wider shadow-sm transition-all ${
                      conviteSelecionadoId === convite.id
                        ? 'scale-[1.03] border-[#7a32a8] bg-[#22c55e] text-[#7a32a8]'
                        : 'animate-pulse border-[#22c55e] bg-[#4ade80] text-[#7a32a8]'
                    }`}
                  >
                    Convite de: {convite.remetenteNome}
                  </button>
                ))
              )}
            </div>

            <div className="mt-auto flex w-full flex-shrink-0 gap-2">
              <button
                type="button"
                onClick={() => void recusarConvite()}
                disabled={!conviteSelecionadoId}
                className={`rounded-full border border-red-700/30 bg-red-500 px-4 py-2.5 text-xs font-black uppercase text-white shadow-md transition-all hover:bg-red-600 ${
                  !conviteSelecionadoId ? 'cursor-not-allowed opacity-50' : ''
                }`}
              >
                X
              </button>
              <button
                type="button"
                onClick={() => void aceitarConvite()}
                disabled={!conviteSelecionadoId}
                className={`flex-grow rounded-full border border-[#bc7bd4]/30 bg-[#7a32a8] py-2.5 text-xs font-black uppercase tracking-widest text-white shadow-md transition-all hover:bg-purple-600 ${
                  !conviteSelecionadoId ? 'cursor-not-allowed opacity-50' : ''
                }`}
              >
                ACEITAR E ABRIR MESA
              </button>
            </div>
          </div>
        </div>
      )}

      {showModalSelecao && (
        <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="flex h-[70%] w-full max-w-sm flex-col rounded-2xl border-4 border-[#7a32a8] bg-[#dca3e8] p-4 shadow-2xl">
            <h2 className="mb-0.5 text-center text-lg font-black uppercase text-[#7a32a8]">
              Escolha sua Carta
            </h2>
            <p className="mb-4 text-center text-[10px] font-bold text-[#7a32a8]">
              MOSTRANDO APENAS CARTAS REPETIDAS (+1 CÓPIA)
            </p>

            <div className="no-scrollbar grid flex-grow grid-cols-3 content-start gap-3 overflow-y-auto pb-2">
              {cartasRepetidas.length === 0 ? (
                <span className="col-span-3 mt-4 text-center text-xs font-black text-[#7a32a8]">
                  Você não tem nenhuma carta repetida!
                </span>
              ) : (
                cartasRepetidas.map((id) => {
                  const info = INFO_CARTAS[id as keyof typeof INFO_CARTAS];
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => void selecionarCarta(id)}
                      className="flex transform cursor-pointer flex-col items-center transition-all hover:scale-105"
                    >
                      <div className="aspect-[2.5/3.5] w-full overflow-hidden rounded-md border-2 border-transparent bg-gray-800 hover:border-[#7a32a8]">
                        <img src={`/${info.imagem}`} alt="" className="h-full w-full object-cover" />
                      </div>
                      <span className="-mt-2 z-10 rounded-full border border-[#dca3e8] bg-[#7a32a8] px-2 py-0.5 text-[9px] font-black text-white">
                        {minhaColecao[id]} CÓPIAS
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowModalSelecao(false)}
              className="mt-4 w-full rounded-full bg-red-500 py-3 text-xs font-black uppercase tracking-wider text-white shadow-md transition-transform hover:scale-105 hover:bg-red-600"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </PageLayout>
  );
}

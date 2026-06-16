import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { arrayUnion, doc, getDoc, increment, updateDoc } from 'firebase/firestore';
import PageLayout from '../components/PageLayout';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { auth, db } from '../lib/firebase';
import type { MissoesDiarias, Notificacao, UserData } from '../types/user';
import { obterGameDay } from '../utils/gameDay';
import { processLevelUp } from '../utils/xp';

type AlertType = 'erro' | 'sucesso' | 'aviso';
type BonusStatus = 'disponivel' | 'processando' | 'resgatado';
type PacoteTipo = 'basico' | 'premium';

export default function ShopPage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const { showToast } = useToast();

  const [saldoMoedas, setSaldoMoedas] = useState(0);
  const [bonusStatus, setBonusStatus] = useState<BonusStatus>('disponivel');
  const [alert, setAlert] = useState<{ text: string; type: AlertType } | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [modalText, setModalText] = useState('Confirmar compra?');

  const pacotePendente = useRef<PacoteTipo | null>(null);
  const precoPendente = useRef(0);
  const tempoInativo = useRef(0);

  useEffect(() => {
    if (!alert) return;
    const timer = setTimeout(() => setAlert(null), 4000);
    return () => clearTimeout(timer);
  }, [alert]);

  const mostrarMensagem = useCallback((texto: string, tipo: AlertType) => {
    setAlert({ text: texto, type: tipo });
  }, []);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      navigate('/', { replace: true });
      return;
    }

    const carregarDados = async () => {
      const ref = doc(db, 'users', user.uid);
      const snap = await getDoc(ref);

      if (snap.exists()) {
        const dados = snap.data() as UserData;
        setSaldoMoedas(dados.moedas || 0);

        const hoje = obterGameDay();
        if (dados.ultimoResgateDiario === hoje) {
          setBonusStatus('resgatado');
        }
      }
    };

    void carregarDados();
  }, [user, loading, navigate]);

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

  const resgatarBonus = async () => {
    if (bonusStatus === 'resgatado' || bonusStatus === 'processando') {
      mostrarMensagem('Você já pegou hoje ou a transação está em andamento!', 'aviso');
      return;
    }
    if (!auth.currentUser) return;

    setBonusStatus('processando');

    try {
      const uid = auth.currentUser.uid;
      const ref = doc(db, 'users', uid);
      const snap = await getDoc(ref);
      const dados = snap.exists() ? (snap.data() as UserData) : {};
      const hoje = obterGameDay();

      if (dados.ultimoResgateDiario === hoje) {
        mostrarMensagem('Você já pegou o bônus hoje!', 'aviso');
        setBonusStatus('resgatado');
        return;
      }

      await updateDoc(ref, {
        'inventario.pacoteGratis': increment(1),
        ultimoResgateDiario: hoje,
      });

      mostrarMensagem('🎁 PACOTE RESGATADO COM SUCESSO!', 'sucesso');
      setBonusStatus('resgatado');
    } catch (error) {
      console.error(error);
      mostrarMensagem('Falha na conexão.', 'erro');
      setBonusStatus('disponivel');
    }
  };

  const iniciarCompra = (tipo: PacoteTipo, preco: number) => {
    if (saldoMoedas < preco) {
      mostrarMensagem('Você não tem moedas suficientes!', 'erro');
      return;
    }
    pacotePendente.current = tipo;
    precoPendente.current = preco;
    setModalText(`Comprar por ${preco} moedas?`);
    setShowModal(true);
  };

  const cancelarCompra = () => {
    setShowModal(false);
    pacotePendente.current = null;
  };

  const confirmarCompra = async () => {
    setShowModal(false);
    if (!pacotePendente.current || !auth.currentUser) return;

    try {
      const ref = doc(db, 'users', auth.currentUser.uid);
      const pacoteCampo =
        pacotePendente.current === 'basico' ? 'pacoteBasico' : 'pacotePremium';
      const precoGasto = precoPendente.current;

      const snap = await getDoc(ref);
      const dados = snap.exists() ? (snap.data() as UserData) : {};

      let moedasGastas = (dados.estatisticas?.moedasGastas || 0) + precoGasto;
      const badgesJogador = { ...(dados.badges || {}) };

      let ganhouBadge = false;
      let bonusXp = 0;
      let bonusMoedas = 0;
      const notificacoesNovas: Notificacao[] = [];

      if (moedasGastas >= 3000 && !badgesJogador['badge-007']) {
        badgesJogador['badge-007'] = true;
        ganhouBadge = true;
        bonusXp += 50;
        bonusMoedas += 50;

        notificacoesNovas.push({
          id: 'notif_' + Date.now() + '_badge007',
          titulo: '🏆 Conquista: Consumidor compulsivo',
          texto: 'Você gastou 3000 moedas na loja!\nRecompensas: 50 XP e 50 Moedas.',
          lida: false,
          data: new Date().toISOString(),
        });
      }

      const pacoteMissoes: MissoesDiarias = dados.missoesDiarias || {
        dataReset: '',
        lista: [],
      };
      const hoje = obterGameDay();
      let atualizouMissao = false;
      let msgMissaoProgresso = '';

      if (pacoteMissoes.dataReset === hoje && pacoteMissoes.lista) {
        pacoteMissoes.lista.forEach((m) => {
          if (m.id === 'comprar' && m.progresso < m.meta) {
            m.progresso++;
            atualizouMissao = true;
            msgMissaoProgresso = `🎯 Progresso: ${m.desc}`;
          }
        });
      }

      const nivelAtual = dados.nivel || 1;
      const xpAtual = dados.xp || 0;
      const levelUpResult = processLevelUp(nivelAtual, xpAtual, bonusXp);
      bonusMoedas += levelUpResult.bonusMoedas;

      if (levelUpResult.notificacoesNovas.length > 0) {
        notificacoesNovas.push(...levelUpResult.notificacoesNovas);
      }

      let deltaBasico = pacoteCampo === 'pacoteBasico' ? 1 : 0;
      let deltaPremium = pacoteCampo === 'pacotePremium' ? 1 : 0;
      deltaBasico += levelUpResult.pacotesBasicos;
      deltaPremium += levelUpResult.pacotesPremium;

      const pacoteAtualizacao: Record<string, unknown> = {
        moedas: increment(-precoGasto + bonusMoedas),
        'estatisticas.moedasGastas': increment(precoGasto),
        badges: badgesJogador,
        xp: levelUpResult.xp,
        nivel: levelUpResult.nivel,
      };

      if (deltaBasico > 0) {
        pacoteAtualizacao['inventario.pacoteBasico'] = increment(deltaBasico);
      }
      if (deltaPremium > 0) {
        pacoteAtualizacao['inventario.pacotePremium'] = increment(deltaPremium);
      }

      if (atualizouMissao) {
        pacoteAtualizacao.missoesDiarias = pacoteMissoes;
      }

      if (notificacoesNovas.length > 0) {
        pacoteAtualizacao.notificacoes = arrayUnion(...notificacoesNovas);
      }

      await updateDoc(ref, pacoteAtualizacao);

      const novoSaldo = saldoMoedas - precoGasto + bonusMoedas;
      setSaldoMoedas(novoSaldo);
      mostrarMensagem('Compra realizada com sucesso!', 'sucesso');

      let tempoAtraso = 500;
      if (atualizouMissao) {
        setTimeout(() => showToast(msgMissaoProgresso), tempoAtraso);
        tempoAtraso += 500;
      }
      if (ganhouBadge) {
        setTimeout(
          () =>
            showToast(
              '🏆 NOVA CONQUISTA!<br><span class="text-xs font-normal">Badge: Consumidor compulsivo.</span><br><span class="text-sm">Recompensa: +50 XP e +50 <img src="/moedas.png" class="inline w-4 h-4 align-text-bottom"></span>',
            ),
          tempoAtraso,
        );
        tempoAtraso += 500;
      }
      if (levelUpResult.subiuNivel) {
        setTimeout(() => showToast(levelUpResult.msgLevelUpPopup), tempoAtraso);
      }
    } catch (e) {
      console.error(e);
      mostrarMensagem('Erro ao processar compra.', 'erro');
    }

    pacotePendente.current = null;
  };

  const bonusStatusClass =
    bonusStatus === 'disponivel'
      ? 'bg-[#22c55e]'
      : bonusStatus === 'processando'
        ? 'bg-yellow-500'
        : 'bg-gray-500';

  const bonusStatusText =
    bonusStatus === 'disponivel'
      ? 'PEGAR PACOTE'
      : bonusStatus === 'processando'
        ? 'PROCESSANDO...'
        : 'JÁ PEGOU HOJE';

  const alertClass =
    alert?.type === 'erro'
      ? 'bg-red-500 text-white'
      : alert?.type === 'sucesso'
        ? 'bg-green-500 text-white'
        : alert?.type === 'aviso'
          ? 'bg-yellow-500 text-black'
          : '';

  return (
    <PageLayout title="LOJA" backTo="/menu" showCoins coins={saldoMoedas}>
      {alert && (
        <div
          className={`relative z-[100] mb-4 w-full rounded-lg p-3 text-center text-sm font-bold shadow-lg ${alertClass}`}
        >
          {alert.text}
        </div>
      )}

      <main className="no-scrollbar flex flex-grow flex-col gap-4 overflow-y-auto pb-4">
        <div
          role="button"
          tabIndex={0}
          onClick={() => void resgatarBonus()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') void resgatarBonus();
          }}
          className="relative z-10 flex w-full transform cursor-pointer flex-col items-center overflow-hidden rounded-3xl border-2 border-[#dca3e8] bg-gradient-to-br from-[#bc7bd4] to-[#7a32a8] p-4 shadow-xl transition-transform active:scale-95"
        >
          <h2 className="pointer-events-none mb-1 text-xl font-black text-white drop-shadow-md">
            Bônus Diário
          </h2>
          <p className="pointer-events-none mb-2 rounded-full bg-[#dca3e8] px-3 py-0.5 text-xs font-black text-[#7a32a8] shadow-sm">
            1 Pacote Básico Grátis
          </p>
          <img
            src="/pacotegratis.png"
            alt="Pacote Diário"
            className="pointer-events-none mb-3 h-28 w-20 object-contain drop-shadow-2xl"
          />
          <div
            className={`pointer-events-none w-full rounded-full py-2 text-center text-sm font-black text-white shadow-md ${bonusStatusClass}`}
          >
            {bonusStatusText}
          </div>
        </div>

        <div className="flex items-center gap-4 rounded-3xl border border-[#dca3e8]/50 bg-[#dca3e8]/90 p-4 shadow-lg backdrop-blur-sm">
          <img
            src="/pacote1.png"
            alt=""
            className="pointer-events-none h-24 w-16 object-contain drop-shadow-lg"
          />
          <div className="flex flex-grow flex-col">
            <h2 className="pointer-events-none text-lg font-black leading-tight text-[#7a32a8]">
              Pacote Básico
            </h2>
            <p className="pointer-events-none mb-2 text-xs font-bold text-gray-700">
              5 Cartas Aleatórias
            </p>
            <button
              type="button"
              onClick={() => iniciarCompra('basico', 100)}
              className="relative z-50 flex transform cursor-pointer items-center justify-center gap-1 rounded-xl bg-gray-700 px-4 py-2 font-black text-white shadow-md active:scale-95 hover:bg-gray-600"
            >
              100 <img src="/moedas.png" alt="" className="pointer-events-none h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-4 rounded-3xl border border-[#ffd700] bg-gradient-to-r from-[#ffd700]/80 to-[#ffaa00]/80 p-4 shadow-lg backdrop-blur-sm">
          <img
            src="/pacote2.png"
            alt=""
            className="pointer-events-none h-24 w-16 object-contain drop-shadow-lg"
          />
          <div className="flex flex-grow flex-col">
            <h2 className="pointer-events-none text-lg font-black leading-tight text-[#996600]">
              Pacote Premium
            </h2>
            <p className="pointer-events-none mb-2 text-[10px] font-bold leading-tight text-[#805500]">
              Garante 1 Rara ou superior
            </p>
            <button
              type="button"
              onClick={() => iniciarCompra('premium', 300)}
              className="relative z-50 flex transform cursor-pointer items-center justify-center gap-1 rounded-xl bg-[#996600] px-4 py-2 font-black text-white shadow-md active:scale-95 hover:bg-[#805500]"
            >
              300 <img src="/moedas.png" alt="" className="pointer-events-none h-4 w-4" />
            </button>
          </div>
        </div>
      </main>

      {showModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xs rounded-2xl border-4 border-[#7a32a8] bg-[#dca3e8] p-6 text-center shadow-2xl">
            <h2 className="mb-4 text-xl font-black text-[#7a32a8]">{modalText}</h2>
            <div className="mt-6 flex justify-center gap-4">
              <button
                type="button"
                onClick={cancelarCompra}
                className="rounded-full bg-gray-500 px-6 py-2 font-bold text-white shadow-md hover:bg-gray-600"
              >
                NÃO
              </button>
              <button
                type="button"
                onClick={() => void confirmarCompra()}
                className="rounded-full bg-[#22c55e] px-6 py-2 font-black text-white shadow-md hover:bg-[#16a34a]"
              >
                SIM
              </button>
            </div>
          </div>
        </div>
      )}
    </PageLayout>
  );
}

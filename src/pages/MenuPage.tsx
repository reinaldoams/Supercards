import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { signOut } from 'firebase/auth';
import {
  arrayUnion,
  doc,
  getDoc,
  increment,
  onSnapshot,
  setDoc,
} from 'firebase/firestore';
import PageLayout from '../components/PageLayout';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { auth, db } from '../lib/firebase';
import type { MissaoDiaria, Notificacao, UserData } from '../types/user';
import { obterGameDay } from '../utils/gameDay';
import { calcularXPMaximo, processLevelUp } from '../utils/xp';

declare global {
  interface Window {
    OneSignalDeferred: Array<(OneSignal: OneSignalSDK) => void | Promise<void>>;
  }
}

interface OneSignalSDK {
  User: {
    PushSubscription: {
      optedIn: boolean;
      optIn: () => Promise<void>;
      optOut: () => Promise<void>;
      addEventListener: (
        event: 'change',
        callback: (event: { current: { optedIn: boolean } }) => void,
      ) => void;
    };
  };
  Slidedown: {
    promptPush: () => Promise<void>;
  };
}

const POOL_MISSOES = [
  { id: 'login', desc: 'Fazer login no jogo', meta: 1 },
  { id: 'troca', desc: 'Realizar uma troca', meta: 1 },
  { id: 'reciclar', desc: 'Reciclar uma carta', meta: 1 },
  { id: 'comprar', desc: 'Comprar algo na loja', meta: 1 },
  { id: 'abrir_colecao', desc: 'Abrir a coleção', meta: 1 },
  { id: 'batalhar', desc: 'Batalhar uma vez', meta: 1 },
  { id: 'ganhar_partida', desc: 'Ganhar uma partida', meta: 1 },
  { id: 'abrir_pacote', desc: 'Abrir um pacote de cartas', meta: 1 },
];

function sortearMissoesDiarias(): MissaoDiaria[] {
  const sorteadas = [...POOL_MISSOES].sort(() => 0.5 - Math.random()).slice(0, 5);
  return sorteadas.map((m) => ({
    id: m.id,
    desc: m.desc,
    meta: m.meta,
    progresso: m.id === 'login' ? 1 : 0,
    resgatada: false,
  }));
}

function imgPath(path?: string): string {
  if (!path) return '';
  return path.startsWith('/') ? path : `/${path}`;
}

export default function MenuPage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const { showToast } = useToast();

  const [dados, setDados] = useState<UserData | null>(null);
  const [moedas, setMoedas] = useState(0);
  const [nivel, setNivel] = useState(1);
  const [xpAtual, setXpAtual] = useState(0);
  const [temNotifNaoLida, setTemNotifNaoLida] = useState(false);
  const [showModalConfig, setShowModalConfig] = useState(false);
  const [showModalBoasVindas, setShowModalBoasVindas] = useState(false);
  const [btnNotifText, setBtnNotifText] = useState('ATIVAR NOTIFICAÇÕES');

  const dataAberturaMenu = useRef(obterGameDay());
  const tempoInativo = useRef(0);
  const oneSignalListenerSetup = useRef(false);

  const xpMaximo = calcularXPMaximo(nivel);
  const porcentagemXp = Math.min((xpAtual / xpMaximo) * 100, 100);
  const nomeDisplay = (user?.displayName || dados?.nomeDisplay || dados?.nome || 'JOGADOR').toUpperCase();

  const toggleNotificacoes = useCallback(() => {
    showToast('Processando... ');

    window.OneSignalDeferred = window.OneSignalDeferred || [];
    window.OneSignalDeferred.push(async (OneSignal) => {
      const inscrito = OneSignal.User.PushSubscription.optedIn;

      if (inscrito) {
        await OneSignal.User.PushSubscription.optOut();
      } else if (Notification.permission === 'granted') {
        await OneSignal.User.PushSubscription.optIn();
      } else {
        await OneSignal.Slidedown.promptPush();
      }
    });
  }, [showToast]);

  const acionarGatilhoMissao = useCallback(
    async (missaoId: string, redirectPath: string) => {
      let atrasoRedirect = 0;

      if (auth.currentUser) {
        try {
          const ref = doc(db, 'users', auth.currentUser.uid);
          const snap = await getDoc(ref);

          if (snap.exists()) {
            const dadosUser = snap.data() as UserData;
            const pacoteMissoes = { ...(dadosUser.missoesDiarias || { dataReset: '', lista: [] }) };
            const hoje = obterGameDay();

            if (pacoteMissoes.dataReset === hoje && pacoteMissoes.lista) {
              let atualizou = false;

              pacoteMissoes.lista.forEach((m) => {
                if (m.id === missaoId && m.progresso < m.meta) {
                  m.progresso++;
                  atualizou = true;
                  showToast(`🎯 Progresso: ${m.desc}`);
                  atrasoRedirect = 1200;
                }
              });

              if (atualizou) {
                await setDoc(ref, { missoesDiarias: pacoteMissoes }, { merge: true });
              }
            }
          }
        } catch (e) {
          console.error('Erro no gatilho da missão:', e);
        }
      }

      if (atrasoRedirect > 0) {
        setTimeout(() => navigate(redirectPath), atrasoRedirect);
      } else {
        navigate(redirectPath);
      }
    },
    [navigate, showToast],
  );

  useEffect(() => {
    if (oneSignalListenerSetup.current) return;
    oneSignalListenerSetup.current = true;

    window.OneSignalDeferred = window.OneSignalDeferred || [];
    window.OneSignalDeferred.push((OneSignal) => {
      OneSignal.User.PushSubscription.addEventListener('change', (event) => {
        if (event.current.optedIn) {
          setBtnNotifText('DESATIVAR NOTIFICAÇÕES');
          showToast('Notificações ativadas com sucesso!');
        } else {
          setBtnNotifText('ATIVAR NOTIFICAÇÕES');
          showToast('Notificações desativadas.');
        }
      });

      if (OneSignal.User.PushSubscription.optedIn) {
        setBtnNotifText('DESATIVAR NOTIFICAÇÕES');
      }
    });
  }, [showToast]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && obterGameDay() !== dataAberturaMenu.current) {
        window.location.reload();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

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

  useEffect(() => {
    if (loading) return;
    if (!user) {
      navigate('/', { replace: true });
      return;
    }

    const unsubscribeMaintenance = onSnapshot(
      doc(db, 'sistema', 'configuracao'),
      (docSnap) => {
        if (docSnap.exists() && docSnap.data().emManutencao === true) {
          navigate('/manutencao', { replace: true });
        }
      },
      (error) => {
        console.error('Erro no Guarda-Costas:', error);
      },
    );

    const carregarUsuario = async () => {
      const nomeParaSalvar = user.displayName || 'JOGADOR';
      const docRef = doc(db, 'users', user.uid);
      const docSnap = await getDoc(docRef);

      if (docSnap.exists()) {
        const dadosUser = docSnap.data() as UserData;
        const hoje = obterGameDay(0);
        const ontem = obterGameDay(-1);

        let ultimoLogin = dadosUser.ultimoLogin || '';
        let diasSeguidos = dadosUser.estatisticas?.diasSeguidos || 0;

        let atualizouLogin = false;
        const docAtualizacao: Record<string, unknown> = {};
        const notificacoesNovas: Notificacao[] = [];

        let temNotif = (dadosUser.notificacoes || []).some((n) => n.lida === false);

        let pacoteMissoes = dadosUser.missoesDiarias || { dataReset: '', lista: [] };

        if (pacoteMissoes.dataReset !== hoje || !pacoteMissoes.lista || pacoteMissoes.lista.length !== 5) {
          docAtualizacao.missoesDiarias = {
            dataReset: hoje,
            lista: sortearMissoesDiarias(),
          };
          atualizouLogin = true;
        }

        if (!dadosUser.nomeDisplay || !dadosUser.nome) {
          docAtualizacao.nomeDisplay = nomeParaSalvar;
          docAtualizacao.nome = nomeParaSalvar;
          atualizouLogin = true;
        }

        if (!dadosUser.boasVindasLida) {
          setShowModalBoasVindas(true);
          docAtualizacao.boasVindasLida = true;
          atualizouLogin = true;
        }

        if (ultimoLogin !== hoje) {
          atualizouLogin = true;
          if (ultimoLogin === ontem) {
            diasSeguidos += 1;
          } else {
            diasSeguidos = 1;
          }
          docAtualizacao.ultimoLogin = hoje;
          docAtualizacao.estatisticas = { diasSeguidos };
        }

        const badgesJogador = { ...(dadosUser.badges || {}) };
        let ganhouBadge = false;
        let bonusXp = 0;
        let bonusMoedas = 0;

        if (diasSeguidos >= 20 && !badgesJogador['badge-003']) {
          badgesJogador['badge-003'] = true;
          ganhouBadge = true;
          bonusXp += 50;
          bonusMoedas += 50;

          notificacoesNovas.push({
            id: 'notif_' + Date.now() + '_badge003',
            titulo: 'Conquista: Jogador Viciado',
            texto: 'Você logou 20 dias seguidos!\nRecompensas: 50 XP e 50 Moedas.',
            lida: false,
            data: new Date().toISOString(),
          });
        }

        let nivelAtual = dadosUser.nivel || 1;
        let xpUser = dadosUser.xp || 0;
        let subiuNivel = false;
        let msgLevelUpPopup = '';

        if (ganhouBadge) {
          const levelUp = processLevelUp(nivelAtual, xpUser, bonusXp);
          bonusMoedas += levelUp.bonusMoedas;
          nivelAtual = levelUp.nivel;
          xpUser = levelUp.xp;
          subiuNivel = levelUp.subiuNivel;
          msgLevelUpPopup = levelUp.msgLevelUpPopup;

          if (levelUp.notificacoesNovas.length > 0) {
            notificacoesNovas.push(...levelUp.notificacoesNovas);
          }

          docAtualizacao.badges = badgesJogador;
          docAtualizacao.xp = xpUser;
          docAtualizacao.nivel = nivelAtual;
          docAtualizacao.moedas = increment(bonusMoedas);

          const invUpdates: Record<string, ReturnType<typeof increment>> = {};
          if (levelUp.pacotesBasicos > 0) invUpdates.pacoteBasico = increment(levelUp.pacotesBasicos);
          if (levelUp.pacotesPremium > 0) invUpdates.pacotePremium = increment(levelUp.pacotesPremium);
          if (Object.keys(invUpdates).length > 0) docAtualizacao.inventario = invUpdates;
        }

        if (notificacoesNovas.length > 0) {
          docAtualizacao.notificacoes = arrayUnion(...notificacoesNovas);
          temNotif = true;
        }

        if (atualizouLogin || ganhouBadge) {
          await setDoc(docRef, docAtualizacao, { merge: true });
        }

        const moedasFinal = (dadosUser.moedas || 0) + bonusMoedas;
        const xpFinal = ganhouBadge ? xpUser : dadosUser.xp || 0;
        const nivelFinal = ganhouBadge ? nivelAtual : dadosUser.nivel || 1;

        setDados({ ...dadosUser, moedas: moedasFinal, xp: xpFinal, nivel: nivelFinal, badges: ganhouBadge ? badgesJogador : dadosUser.badges });
        setMoedas(moedasFinal);
        setNivel(nivelFinal);
        setXpAtual(xpFinal);
        setTemNotifNaoLida(temNotif);

        if (ganhouBadge) {
          setTimeout(
            () =>
              showToast(
                '🏆 NOVA CONQUISTA!<br><span class="text-xs font-normal">Badge: Jogador Viciado.</span><br><span class="text-sm">Recompensa: +50 XP e +50 <img src="/moedas.png" class="inline w-4 h-4 align-text-bottom"></span>',
              ),
            500,
          );
        }
        if (subiuNivel) {
          setTimeout(() => showToast(msgLevelUpPopup), 1000);
        }
      } else {
        const hoje = obterGameDay(0);

        await setDoc(
          docRef,
          {
            nomeDisplay: nomeParaSalvar,
            nome: nomeParaSalvar,
            ultimoLogin: hoje,
            estatisticas: { diasSeguidos: 1 },
            moedas: 0,
            nivel: 1,
            xp: 0,
            boasVindasLida: true,
          },
          { merge: true },
        );

        setShowModalBoasVindas(true);
        setMoedas(0);
        setNivel(1);
        setXpAtual(0);
      }
    };

    void carregarUsuario();

    return () => unsubscribeMaintenance();
  }, [user, loading, navigate, showToast]);

  const handleSignOut = () => {
    signOut(auth).catch((error) => console.error('Erro ao sair: ', error));
  };

  const menuItems = [
    {
      label: 'Coleção',
      img: '/colecao.png',
      onClick: () => void acionarGatilhoMissao('abrir_colecao', '/colecao'),
    },
    {
      label: 'Inventário',
      img: '/inventario.png',
      onClick: () => navigate('/inventario'),
    },
    {
      label: 'Trocas',
      img: '/troca.png',
      onClick: () => void acionarGatilhoMissao('abrir_trocas', '/troca'),
    },
    {
      label: 'Batalha',
      img: '/vs.png',
      onClick: () => navigate('/batalha'),
    },
  ];

  return (
    <PageLayout className="relative h-full overflow-hidden">
      <header className="mb-8 mt-4 flex w-full flex-shrink-0 items-center gap-3">
        <div className="relative flex-shrink-0">
          <div className="relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border-2 border-[#bc7bd4] bg-[#dca3e8] text-xl font-black text-[#7a32a8] shadow-lg">
            {!dados?.fotoPerfil && <span className="text-sm">FOTO</span>}
            {dados?.fotoPerfil && (
              <img
                src={imgPath(dados.fotoPerfil)}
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
                <img src="/perfil.png" alt="Perfil" className="h-3.5 w-3.5 object-contain" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/shop')}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-[#7a32a8] shadow-sm transition-colors hover:bg-purple-600"
              >
                <img src="/shop.png" alt="Shop" className="h-3.5 w-3.5 object-contain" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/missoes')}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-[#7a32a8] shadow-sm transition-colors hover:bg-purple-600"
              >
                <img src="/missao.png" alt="Missões" className="h-3.5 w-3.5 object-contain" />
              </button>
              <button
                type="button"
                onClick={() => setShowModalConfig(true)}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-[#7a32a8] shadow-sm transition-colors hover:bg-purple-600"
              >
                <img src="/config.png" alt="Configurações" className="h-3.5 w-3.5 object-contain" />
              </button>
            </nav>
          </div>

          <div className="flex w-full items-center gap-1.5">
            <div className="flex h-7 w-1/2 flex-shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#dca3e8] px-2 py-1 shadow-md">
              <span className="w-full truncate text-center text-[10px] font-black uppercase text-[#7a32a8]">
                {nomeDisplay}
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

      <main className="mb-32 grid flex-grow content-center grid-cols-2 gap-x-4 gap-y-8">
        {menuItems.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={item.onClick}
            className="group flex cursor-pointer flex-col items-center"
          >
            <span className="mb-1 text-lg font-black text-[#dca3e8] drop-shadow-md">{item.label}</span>
            <div className="flex aspect-square w-[80%] items-center justify-center rounded-[24px] border-4 border-transparent bg-[#dca3e8] p-4 shadow-lg transition-transform hover:scale-105 hover:border-[#8b3dff]/50">
              <img src={item.img} alt={item.label} className="h-full w-full object-contain drop-shadow-lg" />
            </div>
          </button>
        ))}
      </main>

      <footer
        className="pointer-events-none absolute bottom-16 left-0 z-[50] flex w-full justify-center"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="pointer-events-auto flex w-[90%] max-w-[280px] gap-2 rounded-full border-2 border-[#bc7bd4] bg-[#dca3e8] p-1.5 shadow-2xl">
          <button
            type="button"
            onClick={() => navigate('/notificacoes')}
            className="relative flex-1 rounded-full bg-[#7a32a8] py-2.5 text-xs font-bold text-white shadow-inner transition-colors hover:bg-purple-600"
          >
            Notificações
            {temNotifNaoLida && (
              <span className="absolute -right-1 -top-1 flex h-3 w-3">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
                <span className="relative inline-flex h-3 w-3 rounded-full border border-white bg-red-600" />
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => navigate('/amigos')}
            className="flex-1 rounded-full bg-[#7a32a8] py-2.5 text-xs font-bold text-white shadow-inner transition-colors hover:bg-purple-600"
          >
            Amigos
          </button>
        </div>
      </footer>

      {showModalConfig && (
        <div className="pointer-events-auto fixed inset-0 z-[200] flex flex-col items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="flex w-full max-w-xs flex-col items-center gap-4 rounded-2xl border-4 border-[#7a32a8] bg-[#dca3e8] p-6 shadow-2xl">
            <h2 className="mb-2 text-center text-xl font-black uppercase tracking-wider text-[#7a32a8]">
              Configurações
            </h2>

            <button
              type="button"
              onClick={toggleNotificacoes}
              className="w-full rounded-full bg-[#bc7bd4] py-3 text-sm font-black uppercase text-[#7a32a8] shadow-md transition-transform hover:scale-105 hover:bg-[#dca3e8]"
            >
              {btnNotifText}
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              className="w-full rounded-full bg-red-600 py-3 text-sm font-black uppercase text-white shadow-md transition-transform hover:scale-105 hover:bg-red-700"
            >
              SAIR DA CONTA
            </button>

            <button
              type="button"
              onClick={() => setShowModalConfig(false)}
              className="w-full rounded-full bg-[#7a32a8] py-3 text-sm font-black uppercase text-white shadow-md transition-transform hover:scale-105 hover:bg-purple-600"
            >
              FECHAR
            </button>
          </div>
        </div>
      )}

      {showModalBoasVindas && (
        <div className="pointer-events-auto fixed inset-0 z-[200] flex flex-col items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="relative flex w-full max-w-sm flex-col items-center gap-4 rounded-2xl border-4 border-[#7a32a8] bg-[#dca3e8] p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => setShowModalBoasVindas(false)}
              className="absolute right-4 top-2 text-xl font-black text-[#7a32a8] transition-colors hover:text-purple-600"
            >
              X
            </button>

            <h2 className="mb-2 text-center text-xl font-black uppercase leading-tight tracking-wider text-[#7a32a8]">
              Seja Bem-vindo
              <br />
              ao Supercards!
            </h2>

            <div className="space-y-4 text-center text-sm font-bold text-[#7a32a8]">
              <p>
                Abra pacotes e colecione cartas em sua coleção. Todos os dias, as 6:00 a.m, abra a loja e
                resgate seu pacote grátis diário.
              </p>
              <p>Troque suas cartas com amigos e complete sua coleção.</p>
              <p>Evolua de nível ao completar conquistas e missões diárias!</p>
              <p>Batalhe para subir seu ranking e ganhar prêmios ainda melhores.</p>
            </div>
          </div>
        </div>
      )}
    </PageLayout>
  );
}

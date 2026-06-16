import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { arrayUnion, doc, getDoc, increment, setDoc } from 'firebase/firestore';
import PageLayout from '../components/PageLayout';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { db } from '../lib/firebase';
import type { MissaoDiaria, MissoesDiarias, UserData } from '../types/user';
import { obterGameDay } from '../utils/gameDay';
import { processLevelUp } from '../utils/xp';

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
  const embaralhado = [...POOL_MISSOES].sort(() => 0.5 - Math.random());
  const sorteadas = embaralhado.slice(0, 5);

  return sorteadas.map((m) => ({
    id: m.id,
    desc: m.desc,
    meta: m.meta,
    progresso: m.id === 'login' ? 1 : 0,
    resgatada: false,
  }));
}

export default function MissionsPage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const { showToast } = useToast();

  const [dadosJogador, setDadosJogador] = useState<UserData | null>(null);
  const [dbUserRef, setDbUserRef] = useState<ReturnType<typeof doc> | null>(null);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      navigate('/', { replace: true });
      return;
    }

    const carregarDados = async () => {
      const userRef = doc(db, 'users', user.uid);
      const snap = await getDoc(userRef);

      if (snap.exists()) {
        let dados = snap.data() as UserData;
        setDbUserRef(userRef);

        const hoje = obterGameDay();
        let pacoteMissoes: MissoesDiarias = dados.missoesDiarias || {
          dataReset: '',
          lista: [],
        };

        if (
          pacoteMissoes.dataReset !== hoje ||
          !pacoteMissoes.lista ||
          pacoteMissoes.lista.length !== 5
        ) {
          pacoteMissoes = {
            dataReset: hoje,
            lista: sortearMissoesDiarias(),
          };

          await setDoc(userRef, { missoesDiarias: pacoteMissoes }, { merge: true });
          dados = { ...dados, missoesDiarias: pacoteMissoes };
        }

        setDadosJogador(dados);
      }
    };

    void carregarDados();
  }, [user, loading, navigate]);

  const resgatarMissao = async (index: number) => {
    if (!dadosJogador || !dbUserRef || !dadosJogador.missoesDiarias?.lista) return;

    const missao = dadosJogador.missoesDiarias.lista[index];
    if (missao.progresso < missao.meta || missao.resgatada) return;

    missao.resgatada = true;
    setDadosJogador({ ...dadosJogador });

    const nivelAtual = dadosJogador.nivel || 1;
    const xpAtual = dadosJogador.xp || 0;
    const bonusMoedasMissao = 10;

    const levelUpResult = processLevelUp(nivelAtual, xpAtual, 20);
    const bonusMoedasTotal = bonusMoedasMissao + levelUpResult.bonusMoedas;

    const docAtualizacao: Record<string, unknown> = {
      missoesDiarias: dadosJogador.missoesDiarias,
      xp: levelUpResult.xp,
      nivel: levelUpResult.nivel,
      moedas: increment(bonusMoedasTotal),
    };

    if (levelUpResult.subiuNivel) {
      const invUpdates: Record<string, ReturnType<typeof increment>> = {};
      if (levelUpResult.pacotesBasicos > 0) {
        invUpdates.pacoteBasico = increment(levelUpResult.pacotesBasicos);
      }
      if (levelUpResult.pacotesPremium > 0) {
        invUpdates.pacotePremium = increment(levelUpResult.pacotesPremium);
      }
      if (Object.keys(invUpdates).length > 0) {
        docAtualizacao.inventario = invUpdates;
      }

      if (levelUpResult.notificacoesNovas.length > 0) {
        docAtualizacao.notificacoes = arrayUnion(...levelUpResult.notificacoesNovas);
      }
    }

    try {
      await setDoc(dbUserRef, docAtualizacao, { merge: true });

      setDadosJogador({
        ...dadosJogador,
        xp: levelUpResult.xp,
        nivel: levelUpResult.nivel,
        moedas: (dadosJogador.moedas || 0) + bonusMoedasTotal,
      });

      showToast(
        'Missão Resgatada!<br><span class="text-xs">+20 XP e +10 <img src="/moedas.png" class="inline w-4 h-4 align-text-bottom"></span>',
      );

      if (levelUpResult.subiuNivel) {
        setTimeout(() => showToast(levelUpResult.msgLevelUpPopup), 1000);
      }
    } catch (error) {
      console.error('Erro ao resgatar missão:', error);
      missao.resgatada = false;
      setDadosJogador({ ...dadosJogador });
    }
  };

  return (
    <PageLayout
      title="MISSÕES"
      backTo="/menu"
      showCoins
      coins={dadosJogador?.moedas ?? 0}
    >
      <div className="rounded-full border-2 border-[#bc7bd4] bg-[#7a32a8] py-2 text-center text-xs font-bold text-white shadow-md">
        ⏳ Novas missões todos os dias às 06:00
      </div>

      <main className="mb-4 flex flex-grow flex-col overflow-hidden rounded-[2rem] border-2 border-[#bc7bd4] bg-[#dca3e8]/90 p-4 shadow-xl backdrop-blur-sm">
        <div className="no-scrollbar flex h-full flex-col gap-3 overflow-y-auto pb-2">
          {dadosJogador?.missoesDiarias?.lista?.map((missao, index) => {
            const concluida = missao.progresso >= missao.meta;

            return (
              <div
                key={`${missao.id}-${index}`}
                className="flex items-center justify-between gap-3 rounded-xl border-2 border-[#bc7bd4] bg-gray-800 p-3 shadow-sm"
              >
                <div className="flex flex-grow flex-col">
                  <span className="text-sm font-black text-white">{missao.desc}</span>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="text-xs font-bold text-[#bc7bd4]">
                      {missao.progresso}/{missao.meta}
                    </span>
                    <span className="rounded-full bg-gray-900 px-2 text-[10px] font-bold text-gray-400">
                      +20 XP | +10{' '}
                      <img src="/moedas.png" alt="" className="inline w-3 align-text-bottom" />
                    </span>
                  </div>
                </div>

                {missao.resgatada ? (
                  <button
                    type="button"
                    disabled
                    className="rounded-lg bg-[#7a32a8] px-3 py-2 text-xs font-black text-[#dca3e8] opacity-60"
                  >
                    CONCLUÍDO
                  </button>
                ) : concluida ? (
                  <button
                    type="button"
                    onClick={() => void resgatarMissao(index)}
                    className="animate-pulse rounded-lg bg-[#22c55e] px-3 py-2 text-xs font-black text-white shadow-md transition-transform hover:scale-105 hover:bg-[#16a34a]"
                  >
                    RESGATAR
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="rounded-lg bg-gray-600 px-3 py-2 text-xs font-black text-gray-400"
                  >
                    INCOMPLETA
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </main>
    </PageLayout>
  );
}

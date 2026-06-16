import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import PageLayout from '../components/PageLayout';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { INFO_BADGES } from '../data/badges';
import { db } from '../lib/firebase';
import type { UserData } from '../types/user';
import { calcularXPMaximo } from '../utils/xp';

const AVATARES = Array.from({ length: 20 }, (_, i) => `avatares/avatar${i + 1}.png`);

function contarCartasColecao(colecao?: Record<string, number>): number {
  if (!colecao) return 0;
  let total = 0;
  for (const idCarta in colecao) {
    if (colecao[idCarta] > 0) total += colecao[idCarta];
  }
  return total;
}

export default function ProfilePage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const { showToast } = useToast();

  const [dados, setDados] = useState<UserData | null>(null);
  const [showModalAvatares, setShowModalAvatares] = useState(false);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      navigate('/', { replace: true });
      return;
    }

    const carregarPerfil = async () => {
      const snap = await getDoc(doc(db, 'users', user.uid));
      if (snap.exists()) {
        setDados(snap.data() as UserData);
      }
    };

    void carregarPerfil();
  }, [user, loading, navigate]);

  const salvarAvatar = async (caminhoAvatar: string) => {
    if (!user) return;

    setShowModalAvatares(false);
    showToast('Salvando avatar... ⏳');

    try {
      await setDoc(doc(db, 'users', user.uid), { fotoPerfil: caminhoAvatar }, { merge: true });
      setDados((prev) => (prev ? { ...prev, fotoPerfil: caminhoAvatar } : prev));
      showToast('📸 Avatar atualizado com sucesso!');
    } catch (error) {
      console.error('Erro ao salvar avatar:', error);
      showToast('Erro ao salvar o avatar.');
    }
  };

  const nivel = dados?.nivel || 1;
  const xpAtual = dados?.xp || 0;
  const xpMaximo = calcularXPMaximo(nivel);
  const porcentagemXp = Math.min((xpAtual / xpMaximo) * 100, 100);
  const stats = dados?.estatisticas || {};
  const badgesConquistadas = dados?.badges || {};
  const chavesBadges = Object.keys(badgesConquistadas);
  const totalCartas = contarCartasColecao(dados?.colecao);

  return (
    <PageLayout className="gap-4">
      <header className="mt-4 flex items-center gap-4">
        <div className="relative flex-shrink-0">
          <button
            type="button"
            onClick={() => setShowModalAvatares(true)}
            className="group relative cursor-pointer"
          >
            <div className="relative flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border-2 border-[#bc7bd4] bg-[#dca3e8] text-xl font-black text-[#7a32a8] shadow-lg">
              {!dados?.fotoPerfil && <span>FOTO</span>}
              {dados?.fotoPerfil && (
                <img
                  src={`/${dados.fotoPerfil}`}
                  alt="Avatar"
                  className="absolute inset-0 h-full w-full object-cover"
                />
              )}
            </div>
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-full bg-black/50 opacity-0 transition-opacity group-hover:opacity-100">
              <span className="text-center text-[10px] font-black text-white drop-shadow-md">MUDAR</span>
            </div>
          </button>

          <div className="absolute -bottom-2 left-1/2 z-30 flex h-8 w-8 -translate-x-1/2 items-center justify-center rounded-full border-2 border-[#dca3e8] bg-[#bc7bd4] shadow-md">
            <span className="text-sm font-black text-[#7a32a8]">{nivel}</span>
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
              <span className="text-sm font-black text-[#7a32a8]">{dados?.moedas || 0}</span>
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
              {xpAtual}/{xpMaximo} xp
            </span>
          </div>
        </div>
      </header>

      <main className="no-scrollbar mt-2 flex flex-grow flex-col gap-4 overflow-y-auto pb-24">
        <div className="rounded-[2rem] bg-[#dca3e8] p-5 shadow-xl">
          <h2 className="mb-4 text-center text-xl font-black uppercase text-[#7a32a8] drop-shadow-sm">
            Badges
          </h2>

          {chavesBadges.length === 0 ? (
            <p className="text-center text-sm font-bold text-[#7a32a8]/70">
              Nenhuma badge conquistada ainda.
            </p>
          ) : (
            <div className="grid grid-cols-3 place-items-start gap-4">
              {chavesBadges.map((badgeId) => {
                const info = INFO_BADGES[badgeId];
                if (!info) return null;
                return (
                  <button
                    key={badgeId}
                    type="button"
                    onClick={() => alert(info.descricao)}
                    className="flex transform cursor-pointer flex-col items-center text-center transition-transform hover:scale-110"
                  >
                    <img
                      src={`/${info.imagem}`}
                      alt={info.nome}
                      className="mb-1 h-16 w-16 object-contain drop-shadow-md"
                    />
                    <span className="text-[9px] font-black leading-tight text-[#7a32a8]">{info.nome}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-[2rem] bg-[#dca3e8] p-5 shadow-xl">
          <h2 className="mb-3 text-center text-lg font-black uppercase text-[#7a32a8] drop-shadow-sm">
            Dados Estatísticos
          </h2>
          <ul className="space-y-2 text-xs font-bold text-black">
            <li className="flex justify-between border-b border-[#bc7bd4] pb-1">
              <span>Pacotes Abertos:</span> <span>{stats.pacotesAbertos || 0}</span>
            </li>
            <li className="flex justify-between border-b border-[#bc7bd4] pb-1">
              <span>Cartas na Coleção:</span> <span>{totalCartas}</span>
            </li>
            <li className="flex justify-between border-b border-[#bc7bd4] pb-1">
              <span>Cartas Recicladas:</span> <span>{stats.cartasRecicladas || 0}</span>
            </li>
            <li className="flex justify-between border-b border-[#bc7bd4] pb-1">
              <span>Batalhas Vencidas:</span> <span>{stats.batalhasVencidas || 0}</span>
            </li>
            <li className="flex justify-between">
              <span>Trocas Feitas:</span> <span>{stats.trocasFeitas || 0}</span>
            </li>
          </ul>
        </div>
      </main>

      <footer className="absolute bottom-8 left-0 z-10 flex w-full justify-center">
        <button
          type="button"
          onClick={() => navigate('/menu')}
          className="rounded-full border-2 border-[#dca3e8] bg-[#7a32a8] px-12 py-3 font-black text-white shadow-lg transition-transform hover:-translate-y-1 hover:bg-purple-600"
        >
          RETORNAR
        </button>
      </footer>

      {showModalAvatares && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="relative w-full max-w-xs rounded-2xl border-4 border-[#7a32a8] bg-[#dca3e8] p-6 shadow-2xl">
            <h2 className="mb-4 text-center text-lg font-black uppercase text-[#7a32a8]">
              Escolha seu Avatar
            </h2>

            <div className="no-scrollbar grid max-h-[50vh] grid-cols-4 gap-3 overflow-y-auto pb-2">
              {AVATARES.map((avatar) => (
                <button
                  key={avatar}
                  type="button"
                  onClick={() => void salvarAvatar(avatar)}
                  className="transition-transform hover:scale-110"
                >
                  <img
                    src={`/${avatar}`}
                    alt=""
                    className="aspect-square w-full rounded-full border-2 border-transparent object-cover shadow-md hover:border-[#7a32a8]"
                  />
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowModalAvatares(false)}
              className="mt-6 w-full rounded-full bg-[#7a32a8] py-3 font-black text-white shadow-md transition-colors hover:bg-purple-600"
            >
              FECHAR
            </button>
          </div>
        </div>
      )}
    </PageLayout>
  );
}

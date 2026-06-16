import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import PageLayout from '../components/PageLayout';
import { useAuth } from '../contexts/AuthContext';
import { db } from '../lib/firebase';
import type { Notificacao } from '../types/user';

function formatarData(dataString: string) {
  const d = new Date(dataString);
  return (
    d.toLocaleDateString('pt-BR') +
    ' às ' +
    d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  );
}

export default function NotificationsPage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [notificacoes, setNotificacoes] = useState<Notificacao[]>([]);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      navigate('/', { replace: true });
      return;
    }

    const carregarNotificacoes = async () => {
      const snap = await getDoc(doc(db, 'users', user.uid));
      if (snap.exists()) {
        const dados = snap.data();
        const lista = (dados.notificacoes || []) as Notificacao[];
        setNotificacoes(
          [...lista].sort((a, b) => new Date(b.data).getTime() - new Date(a.data).getTime()),
        );
      }
    };

    void carregarNotificacoes();
  }, [user, loading, navigate]);

  const limparNotificacoes = async () => {
    if (!user) return;

    if (notificacoes.length === 0) {
      alert('A sua caixa de entrada já está vazia!');
      return;
    }

    const confirmacao = confirm(
      'Tem certeza que deseja apagar TODAS as mensagens da sua caixa de entrada? Isso não pode ser desfeito.',
    );

    if (!confirmacao) return;

    try {
      await updateDoc(doc(db, 'users', user.uid), {
        notificacoes: [],
      });
      setNotificacoes([]);
    } catch (error) {
      console.error('Erro ao limpar a caixa de entrada:', error);
      alert('Ocorreu um erro ao tentar limpar as notificações.');
    }
  };

  return (
    <PageLayout
      title="CAIXA DE ENTRADA"
      backTo="/menu"
      headerRight={
        <button
          type="button"
          onClick={limparNotificacoes}
          title="Limpar Tudo"
          className="absolute right-0 z-50 flex h-10 w-10 items-center justify-center rounded-full bg-red-500 pb-1 text-lg font-black text-white shadow-md transition-colors hover:bg-red-600"
        >
          🗑️
        </button>
      }
    >
      <main className="mb-4 flex flex-grow flex-col overflow-hidden rounded-[2rem] border-2 border-[#bc7bd4] bg-[#dca3e8]/90 p-4 shadow-xl backdrop-blur-sm">
        {notificacoes.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center opacity-70">
            <span className="mb-2 text-4xl text-[#7a32a8]">📭</span>
            <p className="text-sm font-black uppercase text-[#7a32a8]">Caixa Vazia</p>
            <p className="mt-1 text-xs font-bold text-[#7a32a8]">Você não tem novas mensagens.</p>
          </div>
        ) : (
          <div className="no-scrollbar flex h-full flex-col gap-3 overflow-y-auto pb-2">
            {notificacoes.map((notif) => {
              const bgClass = notif.lida
                ? 'bg-white/50 border-[#bc7bd4]'
                : 'bg-[#7a32a8] border-[#7a32a8]';
              const titleClass = notif.lida ? 'text-[#7a32a8]' : 'text-white';
              const dateClass = notif.lida ? 'text-[#7a32a8]/70' : 'text-white/70';
              const icon = notif.lida ? '📩' : '📫';

              return (
                <div
                  key={notif.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => navigate(`/notificacoes/detalhe?id=${notif.id}`)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      navigate(`/notificacoes/detalhe?id=${notif.id}`);
                    }
                  }}
                  className={`${bgClass} flex transform cursor-pointer items-center gap-3 rounded-xl border-2 p-3 shadow-sm transition-transform active:scale-95`}
                >
                  <div className="text-2xl">{icon}</div>
                  <div className="flex flex-grow flex-col overflow-hidden">
                    <span className={`${titleClass} truncate text-sm font-black`}>{notif.titulo}</span>
                    <span className={`${dateClass} text-[10px] font-bold`}>
                      {formatarData(notif.data)}
                    </span>
                  </div>
                  {!notif.lida && (
                    <div className="mr-1 h-3 w-3 flex-shrink-0 rounded-full bg-[#ffd700] shadow-md" />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </main>
    </PageLayout>
  );
}

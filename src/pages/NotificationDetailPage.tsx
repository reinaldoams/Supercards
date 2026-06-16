import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { doc, getDoc, setDoc } from 'firebase/firestore';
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

export default function NotificationDetailPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const notifId = searchParams.get('id');
  const { user, loading } = useAuth();

  const [notificacao, setNotificacao] = useState<Notificacao | null>(null);
  const [notificacoesJogador, setNotificacoesJogador] = useState<Notificacao[]>([]);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!notifId) {
      navigate('/notificacoes', { replace: true });
    }
  }, [notifId, navigate]);

  useEffect(() => {
    if (loading || !notifId) return;
    if (!user) {
      navigate('/', { replace: true });
      return;
    }

    const carregarNotificacao = async () => {
      const dbUserRef = doc(db, 'users', user.uid);
      const snap = await getDoc(dbUserRef);

      if (!snap.exists()) {
        navigate('/notificacoes', { replace: true });
        return;
      }

      const dados = snap.data();
      const lista = (dados.notificacoes || []) as Notificacao[];
      const indexNotif = lista.findIndex((n) => n.id === notifId);

      if (indexNotif === -1) {
        navigate('/notificacoes', { replace: true });
        return;
      }

      const notifAtual = lista[indexNotif];
      setNotificacao(notifAtual);
      setNotificacoesJogador(lista);

      if (!notifAtual.lida) {
        const listaAtualizada = [...lista];
        listaAtualizada[indexNotif] = { ...notifAtual, lida: true };
        setNotificacoesJogador(listaAtualizada);

        try {
          await setDoc(dbUserRef, { notificacoes: listaAtualizada }, { merge: true });
        } catch (error) {
          console.error('Erro ao marcar como lida:', error);
        }
      }
    };

    void carregarNotificacao();
  }, [user, loading, notifId, navigate]);

  const handleDelete = async () => {
    if (!user || !notifId) return;

    setDeleting(true);
    const dbUserRef = doc(db, 'users', user.uid);
    const novaLista = notificacoesJogador.filter((n) => n.id !== notifId);

    try {
      await setDoc(dbUserRef, { notificacoes: novaLista }, { merge: true });
      navigate('/notificacoes');
    } catch (error) {
      console.error('Erro ao deletar:', error);
      setDeleting(false);
    }
  };

  return (
    <PageLayout title="MENSAGEM" backTo="/notificacoes">
      <main className="mb-4 flex flex-grow flex-col overflow-hidden rounded-[2rem] border-4 border-[#7a32a8] bg-[#dca3e8] p-6 shadow-2xl">
        <h2 className="mb-2 text-2xl font-black leading-tight text-[#7a32a8]">
          {notificacao?.titulo ?? 'Carregando...'}
        </h2>
        <span className="mb-4 border-b-2 border-[#bc7bd4] pb-3 text-xs font-bold text-gray-600">
          {notificacao ? formatarData(notificacao.data) : '--/--/----'}
        </span>

        <div className="no-scrollbar mb-6 flex-grow overflow-y-auto">
          <p
            className="whitespace-pre-wrap text-base font-bold leading-relaxed text-black"
            dangerouslySetInnerHTML={{
              __html: notificacao?.texto?.replace(/<img[^>]*>/g, (match) => match) ?? '',
            }}
          />
        </div>

        <div className="mt-auto flex gap-2">
          <button
            type="button"
            onClick={handleDelete}
            disabled={deleting}
            className="flex items-center justify-center rounded-full bg-red-600 px-6 py-4 font-black text-white shadow-md transition-transform hover:scale-105 hover:bg-red-700 disabled:opacity-60"
          >
            {deleting ? 'Apagando...' : '🗑️ APAGAR'}
          </button>
          <button
            type="button"
            onClick={() => navigate('/notificacoes')}
            className="flex-grow rounded-full bg-[#7a32a8] py-4 font-black text-white shadow-md transition-transform hover:scale-105 hover:bg-purple-600"
          >
            VOLTAR
          </button>
        </div>
      </main>
    </PageLayout>
  );
}

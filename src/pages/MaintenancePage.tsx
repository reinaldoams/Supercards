import { useNavigate } from 'react-router-dom';

export default function MaintenancePage() {
  const navigate = useNavigate();

  return (
    <div className="flex h-screen flex-col items-center justify-center bg-gray-900 p-6 text-center text-white">
      <div className="flex w-full max-w-sm flex-col items-center rounded-3xl border-4 border-[#bc7bd4] bg-gray-800 p-8 shadow-[0_0_40px_rgba(188,123,212,0.3)]">
        <span className="mb-6 animate-pulse text-7xl">🛠️</span>
        <h1 className="mb-4 text-2xl font-black uppercase tracking-widest text-[#dca3e8]">
          Manutenção
        </h1>

        <p className="mb-8 text-sm font-bold text-gray-300">
          Nossos servidores estão passando por uma atualização neste momento. Estamos preparando
          novidades ou corrigindo problemas!
          <br />
          <br />
          Tente entrar novamente daqui a pouco.
        </p>

        <button
          type="button"
          onClick={() => navigate('/')}
          className="w-full rounded-full border-2 border-[#bc7bd4] bg-[#7a32a8] py-4 font-black uppercase tracking-widest shadow-lg transition-colors hover:bg-purple-600"
        >
          Tentar Reconectar
        </button>
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';

const EMAIL_STORAGE_KEY = 'supercards_email_salvo';

type AlertType = 'erro' | 'sucesso';

export default function LoginPage() {
  const navigate = useNavigate();
  const [showRegister, setShowRegister] = useState(false);
  const [alert, setAlert] = useState<{ text: string; type: AlertType } | null>(null);
  const [loading, setLoading] = useState(false);

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [rememberEmail, setRememberEmail] = useState(false);

  const [registerName, setRegisterName] = useState('');
  const [registerEmail, setRegisterEmail] = useState('');
  const [registerPassword, setRegisterPassword] = useState('');

  useEffect(() => {
    const savedEmail = localStorage.getItem(EMAIL_STORAGE_KEY);
    if (savedEmail) {
      setLoginEmail(savedEmail);
      setRememberEmail(true);
    }
  }, []);

  useEffect(() => {
    const unsubscribeMaintenance = onSnapshot(doc(db, 'sistema', 'configuracao'), (docSnap) => {
      if (docSnap.exists() && docSnap.data().emManutencao === true) {
        navigate('/manutencao', { replace: true });
      }
    });

    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      if (user) {
        navigate('/menu', { replace: true });
      }
    });

    return () => {
      unsubscribeMaintenance();
      unsubscribeAuth();
    };
  }, [navigate]);

  useEffect(() => {
    if (!alert) return;
    const timer = setTimeout(() => setAlert(null), 5000);
    return () => clearTimeout(timer);
  }, [alert]);

  const showMessage = (text: string, type: AlertType) => {
    setAlert({ text, type });
  };

  const handleRegister = async () => {
    if (!registerName || !registerEmail || !registerPassword) {
      showMessage('Preencha todos os campos!', 'erro');
      return;
    }

    try {
      const userCredential = await createUserWithEmailAndPassword(
        auth,
        registerEmail,
        registerPassword,
      );
      const user = userCredential.user;

      await updateProfile(user, { displayName: registerName });

      await setDoc(doc(db, 'users', user.uid), {
        nomeDisplay: registerName,
        nome: registerName.toUpperCase(),
        moedas: 0,
        fragmentos: 0,
        nivel: 1,
        xp: 0,
      });

      localStorage.setItem(EMAIL_STORAGE_KEY, registerEmail);
      showMessage('Conta criada com sucesso! Redirecionando...', 'sucesso');
    } catch (error: unknown) {
      const errorCode = (error as { code?: string }).code;
      if (errorCode === 'auth/email-already-in-use') {
        showMessage('Esse e-mail já tem conta.', 'erro');
      } else if (errorCode === 'auth/weak-password') {
        showMessage('A senha deve ter pelo menos 6 letras.', 'erro');
      } else {
        showMessage(`Erro ao criar conta: ${(error as Error).message}`, 'erro');
      }
    }
  };

  const handleLogin = async () => {
    setLoading(true);
    if (!loginEmail || !loginPassword) {
      showMessage('Preencha e-mail e senha!', 'erro');
      return;
    }

    if (rememberEmail) {
      localStorage.setItem(EMAIL_STORAGE_KEY, loginEmail);
    } else {
      localStorage.removeItem(EMAIL_STORAGE_KEY);
    }

    try {
      await signInWithEmailAndPassword(auth, loginEmail, loginPassword);
      showMessage('Bem-vindo de volta! Redirecionando...', 'sucesso');
    } catch {
      showMessage('E-mail ou senha incorretos.', 'erro');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="flex min-h-screen items-center justify-center p-4"
      style={{
        backgroundImage: "url('/fundotela.png')",
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundRepeat: 'no-repeat',
        backgroundAttachment: 'fixed',
        fontFamily: "'Segoe UI', Tahoma, Geneva, Verdana, sans-serif",
      }}
    >
      <div className="flex w-full max-w-md flex-col items-center rounded-3xl border border-[#bd83d4]/50 bg-[#bd83d4]/20 p-6 shadow-2xl backdrop-blur-md md:p-8">
        <img
          src="/logo.png"
          alt="Supercards Logo"
          className="mb-4 w-56 drop-shadow-xl transition-transform hover:scale-105"
        />

        {alert && (
          <div
            className={`mb-4 w-full rounded-lg p-3 text-center text-sm font-bold text-white ${
              alert.type === 'erro' ? 'bg-red-500' : 'bg-green-500'
            }`}
          >
            {alert.text}
          </div>
        )}

        {!showRegister ? (
          <div className="flex w-full flex-col gap-3">
            <input
              type="email"
              autoComplete="username"
              placeholder="Seu E-mail"
              value={loginEmail}
              onChange={(e) => setLoginEmail(e.target.value)}
              className="w-full rounded-xl border-2 border-transparent bg-white/80 px-4 py-3 font-bold text-purple-900 placeholder-purple-400 focus:border-purple-500 focus:outline-none"
            />
            <input
              type="password"
              autoComplete="current-password"
              placeholder="Sua Senha"
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              className="w-full rounded-xl border-2 border-transparent bg-white/80 px-4 py-3 font-bold text-purple-900 placeholder-purple-400 focus:border-purple-500 focus:outline-none"
            />

            <div className="mt-1 flex items-center gap-2 pl-1">
              <input
                type="checkbox"
                id="lembrar-mim"
                checked={rememberEmail}
                onChange={(e) => setRememberEmail(e.target.checked)}
                className="h-4 w-4 cursor-pointer rounded border-transparent accent-purple-600"
              />
              <label htmlFor="lembrar-mim" className="cursor-pointer text-sm font-semibold text-white">
                Lembrar meu e-mail
              </label>
            </div>

            <button
              type="button"
              onClick={handleLogin}
              className="mt-1 w-full transform rounded-xl bg-gradient-to-r from-purple-600 to-green-500 py-3 text-lg font-black text-white shadow-lg transition-all hover:-translate-y-1 hover:from-purple-500 hover:to-green-400"
            >
              {loading ? 'ENTRANDO...' : 'ENTRAR'}
            </button>
            <p className="mt-2 text-center font-semibold text-white">
              Ainda não tem conta?{' '}
              <button
                type="button"
                onClick={() => setShowRegister(true)}
                className="text-green-300 underline hover:text-green-200"
              >
                Crie aqui
              </button>
            </p>
          </div>
        ) : (
          <div className="flex w-full flex-col gap-3">
            <input
              type="text"
              autoComplete="name"
              placeholder="Nome de Usuário"
              value={registerName}
              onChange={(e) => setRegisterName(e.target.value)}
              className="w-full rounded-xl border-2 border-transparent bg-white/80 px-4 py-3 font-bold text-purple-900 placeholder-purple-400 focus:border-green-500 focus:outline-none"
            />
            <input
              type="email"
              autoComplete="email"
              placeholder="E-mail"
              value={registerEmail}
              onChange={(e) => setRegisterEmail(e.target.value)}
              className="w-full rounded-xl border-2 border-transparent bg-white/80 px-4 py-3 font-bold text-purple-900 placeholder-purple-400 focus:border-green-500 focus:outline-none"
            />
            <input
              type="password"
              autoComplete="new-password"
              placeholder="Crie uma Senha (mín. 6 letras)"
              value={registerPassword}
              onChange={(e) => setRegisterPassword(e.target.value)}
              className="w-full rounded-xl border-2 border-transparent bg-white/80 px-4 py-3 font-bold text-purple-900 placeholder-purple-400 focus:border-green-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleRegister}
              className="mt-1 w-full transform rounded-xl bg-gradient-to-r from-green-600 to-purple-600 py-3 text-lg font-black text-white shadow-lg transition-all hover:-translate-y-1 hover:from-green-500 hover:to-purple-500"
            >
              CRIAR CONTA
            </button>
            <p className="mt-2 text-center font-semibold text-white">
              Já tem conta?{' '}
              <button
                type="button"
                onClick={() => setShowRegister(false)}
                className="text-purple-300 underline hover:text-purple-200"
              >
                Faça Login
              </button>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

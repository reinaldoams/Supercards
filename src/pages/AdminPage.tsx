import { useState } from 'react';
import { signInWithEmailAndPassword } from 'firebase/auth';
import {
  arrayUnion,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase';

interface ConfrontoTorneio {
  jogador1: string;
  jogador2: string;
  status: string;
  vencedor: string | null;
  placar1: number;
  placar2: number;
}

interface RodadaTorneio {
  finalizada: boolean;
  confrontos: ConfrontoTorneio[];
}

interface TorneioData {
  nome?: string;
  status: string;
  inscritos: string[];
  maxInscritos?: number;
  rodadaAtual?: number;
  rodadas?: Record<number, RodadaTorneio>;
  classificacao?: Record<
    string,
    { pontos: number; vitorias: number; empates: number; derrotas: number; saldoPontos: number }
  >;
}

export default function AdminPage() {
  const [logado, setLogado] = useState(false);
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [logando, setLogando] = useState(false);

  const [termoBusca, setTermoBusca] = useState('');
  const [buscando, setBuscando] = useState(false);
  const [jogadorVisivel, setJogadorVisivel] = useState(false);
  const [currentUserUid, setCurrentUserUid] = useState('');
  const [nomeJogador, setNomeJogador] = useState('NOME');
  const [editMoedas, setEditMoedas] = useState(0);
  const [editFrag, setEditFrag] = useState(0);
  const [editNivel, setEditNivel] = useState(1);
  const [editXp, setEditXp] = useState(0);
  const [jsonViewer, setJsonViewer] = useState('');

  const [gerandoTorneio, setGerandoTorneio] = useState(false);
  const [avancandoRodada, setAvancandoRodada] = useState(false);

  const fazerLogin = async () => {
    if (!email.trim() || !senha.trim()) return;
    setLogando(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), senha.trim());
      setLogado(true);
    } catch {
      alert('Acesso negado!');
    } finally {
      setLogando(false);
    }
  };

  const carregarJogador = async (uid: string) => {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return;
    const data = snap.data();
    setCurrentUserUid(uid);
    setNomeJogador((data.nomeDisplay || data.nome || 'Sem Nome') as string);
    setEditMoedas((data.moedas as number) || 0);
    setEditFrag((data.fragmentos as number) || 0);
    setEditNivel((data.nivel as number) || 1);
    setEditXp((data.xp as number) || 0);
    setJsonViewer(JSON.stringify(data, null, 4));
  };

  const buscarJogador = async () => {
    const buscaStr = termoBusca.trim().toLowerCase();
    if (!buscaStr) {
      alert('Digite um Nome ou UID!');
      return;
    }

    setBuscando(true);
    try {
      let userDoc: { id: string } | null = null;

      if (buscaStr.length < 20) {
        const querySnapshot = await getDocs(collection(db, 'users'));
        querySnapshot.forEach((d) => {
          const data = d.data();
          const nome = ((data.nome as string) || '').toLowerCase();
          const nomeDisplay = ((data.nomeDisplay as string) || '').toLowerCase();
          if (nome.includes(buscaStr) || nomeDisplay.includes(buscaStr)) {
            userDoc = d;
          }
        });
      } else {
        const snap = await getDoc(doc(db, 'users', buscaStr));
        if (snap.exists()) userDoc = snap;
      }

      if (userDoc) {
        await carregarJogador(userDoc.id);
        setJogadorVisivel(true);
      } else {
        alert('Jogador não encontrado!');
        setJogadorVisivel(false);
      }
    } catch {
      alert('Erro ao buscar no banco.');
    } finally {
      setBuscando(false);
    }
  };

  const salvarCampo = async (campo: 'moedas' | 'fragmentos' | 'nivel' | 'xp') => {
    if (!currentUserUid) return;
    const valor =
      campo === 'moedas'
        ? editMoedas
        : campo === 'fragmentos'
          ? editFrag
          : campo === 'nivel'
            ? editNivel
            : editXp;
    await updateDoc(doc(db, 'users', currentUserUid), { [campo]: Number(valor) });
    await carregarJogador(currentUserUid);
  };

  const alternarManutencao = async (status: boolean) => {
    if (status && !confirm('TEM CERTEZA?')) return;
    await setDoc(doc(db, 'sistema', 'configuracao'), { emManutencao: status }, { merge: true });
    alert(status ? '⛔ MANUTENÇÃO LIGADA!' : '✅ JOGO LIBERADO!');
  };

  const injetarBots = async () => {
    if (!confirm('Criar 6 Bots e inscrevê-los no Brasileirão agora?')) return;
    try {
      for (let i = 1; i <= 6; i++) {
        const botId = `bot_0${i}`;
        await setDoc(
          doc(db, 'users', botId),
          {
            nome: `BOT TESTADOR 0${i}`,
            nomeDisplay: `BOT 0${i}`,
            fotoPerfil: 'fundo_carta.png',
            nivel: 99,
            isBot: true,
          },
          { merge: true },
        );
        await updateDoc(doc(db, 'torneios', 'brasileirao_01'), {
          inscritos: arrayUnion(botId),
        });
      }
      alert('✅ 6 Bots Injetados com sucesso! Inscreva suas 2 contas e inicie o torneio.');
    } catch (e) {
      console.error(e);
      alert('Erro ao injetar bots.');
    }
  };

  const simularBots = async () => {
    try {
      const tDoc = await getDoc(doc(db, 'torneios', 'brasileirao_01'));
      const dados = tDoc.data() as TorneioData;
      const rodada = dados.rodadaAtual!;
      let atualizou = false;

      dados.rodadas![rodada].confrontos.forEach((jogo) => {
        if (
          jogo.status !== 'finalizado' &&
          jogo.jogador1.startsWith('bot_') &&
          jogo.jogador2.startsWith('bot_')
        ) {
          jogo.status = 'finalizado';
          const r = Math.random();
          let p1Score = 0;
          let p2Score = 0;

          if (r < 0.33) {
            jogo.vencedor = jogo.jogador1;
            p1Score = Math.floor(Math.random() * 10) + 20;
            p2Score = Math.floor(Math.random() * 10) + 5;
            dados.classificacao![jogo.jogador1].pontos += 3;
            dados.classificacao![jogo.jogador1].vitorias += 1;
            dados.classificacao![jogo.jogador2].derrotas += 1;
          } else if (r < 0.66) {
            jogo.vencedor = jogo.jogador2;
            p2Score = Math.floor(Math.random() * 10) + 20;
            p1Score = Math.floor(Math.random() * 10) + 5;
            dados.classificacao![jogo.jogador2].pontos += 3;
            dados.classificacao![jogo.jogador2].vitorias += 1;
            dados.classificacao![jogo.jogador1].derrotas += 1;
          } else {
            jogo.vencedor = 'empate';
            p1Score = Math.floor(Math.random() * 5) + 15;
            p2Score = p1Score;
            dados.classificacao![jogo.jogador1].pontos += 1;
            dados.classificacao![jogo.jogador1].empates += 1;
            dados.classificacao![jogo.jogador2].pontos += 1;
            dados.classificacao![jogo.jogador2].empates += 1;
          }

          jogo.placar1 = p1Score;
          jogo.placar2 = p2Score;
          dados.classificacao![jogo.jogador1].saldoPontos += p1Score;
          dados.classificacao![jogo.jogador2].saldoPontos += p2Score;
          atualizou = true;
        }
      });

      if (atualizou) {
        await updateDoc(doc(db, 'torneios', 'brasileirao_01'), {
          rodadas: dados.rodadas,
          classificacao: dados.classificacao,
        });
        alert(`✅ Resultados e Placares da Rodada ${rodada} gerados para os Bots!`);
      } else {
        alert('Nenhum jogo entre dois Bots pendente nesta rodada.');
      }
    } catch (e) {
      console.error(e);
    }
  };

  const resetarTorneio = async () => {
    if (!confirm('🚨 ATENÇÃO! Isso vai apagar a tabela e resetar o Brasileirão inteiro. Certeza?'))
      return;
    await setDoc(doc(db, 'torneios', 'brasileirao_01'), {
      nome: 'Brasileirão Supercards',
      status: 'aberto',
      inscritos: [],
      maxInscritos: 8,
    });
    alert('✅ Torneio Resetado!');
  };

  const gerarTabelaTorneio = async (idTorneio: string) => {
    setGerandoTorneio(true);
    try {
      const docTorneio = await getDoc(doc(db, 'torneios', idTorneio));
      if (!docTorneio.exists()) throw new Error('Torneio não encontrado');

      const dados = docTorneio.data() as TorneioData;
      const inscritos = dados.inscritos || [];

      if (inscritos.length !== 8) {
        alert(
          `O torneio precisa de exatamente 8 inscritos (Você + 7 Bots), mas atualmente tem ${inscritos.length}.`,
        );
        throw new Error('Número de jogadores inválido');
      }

      if (dados.status !== 'aberto') {
        alert('Este torneio já foi iniciado ou finalizado!');
        throw new Error('Status inválido');
      }

      const jogadores = [...inscritos].sort(() => Math.random() - 0.5);
      const rodadas: Record<number, RodadaTorneio> = {};
      const numJogadores = jogadores.length;
      const rodadasIda = numJogadores - 1;

      for (let r = 0; r < rodadasIda; r++) {
        const confrontosDaRodada: ConfrontoTorneio[] = [];
        for (let i = 0; i < numJogadores / 2; i++) {
          const p1 = jogadores[i];
          const p2 = jogadores[numJogadores - 1 - i];
          confrontosDaRodada.push({
            jogador1: p1,
            jogador2: p2,
            status: 'pendente',
            vencedor: null,
            placar1: 0,
            placar2: 0,
          });
        }
        rodadas[r + 1] = { finalizada: false, confrontos: confrontosDaRodada };
        jogadores.splice(1, 0, jogadores.pop()!);
      }

      for (let r = 1; r <= rodadasIda; r++) {
        const confrontosVolta = rodadas[r].confrontos.map((jogo) => ({
          jogador1: jogo.jogador2,
          jogador2: jogo.jogador1,
          status: 'pendente',
          vencedor: null,
          placar1: 0,
          placar2: 0,
        }));
        rodadas[r + rodadasIda] = { finalizada: false, confrontos: confrontosVolta };
      }

      const tabelaZerada: Record<
        string,
        { pontos: number; vitorias: number; empates: number; derrotas: number; saldoPontos: number }
      > = {};
      inscritos.forEach((uid) => {
        tabelaZerada[uid] = { pontos: 0, vitorias: 0, empates: 0, derrotas: 0, saldoPontos: 0 };
      });

      await updateDoc(doc(db, 'torneios', idTorneio), {
        status: 'em_andamento',
        rodadaAtual: 1,
        rodadas,
        classificacao: tabelaZerada,
        iniciadoEm: new Date().toISOString(),
      });

      alert('✅ SUCESSO! Tabela gerada, confrontos criados e torneio iniciado.');
    } catch (e) {
      console.error('Erro:', e);
    } finally {
      setGerandoTorneio(false);
    }
  };

  const liberarProximaRodada = async (idTorneio: string) => {
    setAvancandoRodada(true);
    try {
      const docTorneio = await getDoc(doc(db, 'torneios', idTorneio));
      const dados = docTorneio.data() as TorneioData;
      if (dados.status !== 'em_andamento') throw new Error('Status inválido');

      const rodadaAtual = dados.rodadaAtual!;
      const totalRodadas = Object.keys(dados.rodadas!).length;

      if (rodadaAtual >= totalRodadas) {
        alert('O torneio já está na última rodada!');
        return;
      }

      const jogosPendentes = dados.rodadas![rodadaAtual].confrontos.filter(
        (jogo) => jogo.status !== 'finalizado',
      );
      if (jogosPendentes.length > 0) {
        alert(
          `🚨 NÃO PERMITIDO! Faltam ${jogosPendentes.length} jogos para a Rodada ${rodadaAtual} acabar.`,
        );
        return;
      }

      await updateDoc(doc(db, 'torneios', idTorneio), { rodadaAtual: rodadaAtual + 1 });
      alert(`✅ A Rodada ${rodadaAtual + 1} foi liberada!`);
    } catch (e) {
      console.error(e);
    } finally {
      setAvancandoRodada(false);
    }
  };

  if (!logado) {
    return (
      <div className="flex min-h-screen flex-col items-center bg-gray-900 p-4 text-white">
        <div className="mt-20 w-full max-w-sm rounded-2xl border-2 border-purple-500 bg-gray-800 p-8 shadow-[0_0_30px_rgba(168,85,247,0.2)]">
          <h2 className="mb-6 text-center text-2xl font-black uppercase tracking-widest text-purple-400">
            Painel Admin
          </h2>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="E-mail"
            className="mb-4 w-full rounded-lg border border-gray-600 bg-gray-900 p-3 font-bold outline-none focus:border-purple-500"
          />
          <input
            type="password"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            placeholder="Senha"
            className="mb-6 w-full rounded-lg border border-gray-600 bg-gray-900 p-3 font-bold outline-none focus:border-purple-500"
          />
          <button
            type="button"
            onClick={() => void fazerLogin()}
            disabled={logando}
            className="w-full rounded-lg bg-purple-600 py-3 font-black uppercase tracking-widest transition-all hover:bg-purple-500"
          >
            {logando ? 'Verificando...' : 'Acessar Sistema'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center bg-gray-900 p-4 text-white">
      <div className="relative flex w-full max-w-5xl flex-col gap-8 rounded-2xl border-2 border-purple-500 bg-gray-800 p-6 shadow-2xl">
        <header className="flex items-center justify-between border-b border-gray-700 pb-4">
          <h1 className="text-3xl font-black uppercase tracking-widest text-purple-400">
            Controle Central
          </h1>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="text-sm font-bold uppercase text-gray-400 hover:text-red-500"
          >
            Desconectar
          </button>
        </header>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="flex items-center justify-between rounded-xl border-2 border-red-900 bg-gray-900 p-5">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-black text-red-400">
                🚨 Status do Servidor
              </h2>
              <p className="mt-1 text-xs text-gray-400">Ligar manutenção expulsa os jogadores.</p>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => void alternarManutencao(true)}
                className="rounded bg-red-600 px-4 py-2 text-[10px] font-black uppercase shadow-lg hover:bg-red-500"
              >
                Trancar Jogo
              </button>
              <button
                type="button"
                onClick={() => void alternarManutencao(false)}
                className="rounded bg-green-600 px-4 py-2 text-[10px] font-black uppercase shadow-lg hover:bg-green-500"
              >
                Liberar Jogo
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl border-2 border-yellow-700 bg-gray-900 p-5">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-black text-yellow-400">
                🏆 Gestão de Torneios
              </h2>
              <p className="mt-1 text-xs text-gray-400">
                Gera a tabela de 8 jogadores (Bots + Contas).
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => void gerarTabelaTorneio('brasileirao_01')}
                disabled={gerandoTorneio}
                className="rounded bg-yellow-600 px-4 py-2 text-[10px] font-black uppercase text-black shadow-lg transition-transform active:scale-95 hover:bg-yellow-500"
              >
                {gerandoTorneio ? 'PROCESSANDO...' : '1. Iniciar Brasileirão'}
              </button>
              <button
                type="button"
                onClick={() => void liberarProximaRodada('brasileirao_01')}
                disabled={avancandoRodada}
                className="rounded bg-blue-600 px-4 py-2 text-[10px] font-black uppercase text-white shadow-lg transition-transform active:scale-95 hover:bg-blue-500"
              >
                {avancandoRodada ? 'VERIFICANDO...' : '2. Liberar Próxima Rodada'}
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border-2 border-cyan-700 bg-gray-900 p-5">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-black text-cyan-400">
              🤖 Central de Testes (Bots)
            </h2>
            <p className="mt-1 text-xs text-gray-400">
              Cria fantasmas e simula os resultados das partidas entre eles.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void injetarBots()}
              className="rounded bg-cyan-600 px-4 py-2 text-xs font-black uppercase shadow-lg hover:bg-cyan-500"
            >
              Injetar 6 Bots
            </button>
            <button
              type="button"
              onClick={() => void simularBots()}
              className="rounded bg-indigo-600 px-4 py-2 text-xs font-black uppercase shadow-lg hover:bg-indigo-500"
            >
              Simular Jogos dos Bots
            </button>
            <button
              type="button"
              onClick={() => void resetarTorneio()}
              className="rounded bg-red-700 px-4 py-2 text-xs font-black uppercase shadow-lg hover:bg-red-600"
            >
              Resetar Torneio
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-6 rounded-xl border border-gray-700 bg-gray-900 p-5">
          <div className="flex flex-col gap-2 border-b border-gray-700 pb-6">
            <h2 className="flex items-center gap-2 text-lg font-black text-green-400">
              🎯 Localizar Jogador (Busca Inteligente)
            </h2>
            <div className="flex gap-3">
              <input
                type="text"
                value={termoBusca}
                onChange={(e) => setTermoBusca(e.target.value)}
                placeholder="Digite QUALQUER PARTE do nome ou o UID..."
                className="flex-1 rounded-lg border border-gray-600 bg-gray-800 p-4 text-lg font-bold outline-none focus:border-green-500"
              />
              <button
                type="button"
                onClick={() => void buscarJogador()}
                disabled={buscando}
                className="rounded-lg bg-green-600 px-8 text-lg font-black uppercase shadow-lg transition-all hover:bg-green-500"
              >
                {buscando ? 'Buscando...' : 'Buscar'}
              </button>
            </div>
          </div>

          {jogadorVisivel && (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <div className="flex flex-col gap-6">
                <div className="rounded-lg border border-purple-500/50 bg-gray-800 p-4">
                  <span className="text-xs font-bold uppercase text-gray-400">Editando:</span>
                  <h3 className="truncate text-3xl font-black uppercase text-purple-300">
                    {nomeJogador}
                  </h3>
                  <span className="font-mono text-[10px] text-gray-500">UID: {currentUserUid}</span>
                </div>

                <div className="grid grid-cols-2 gap-4 rounded-lg border border-gray-600 bg-gray-800 p-4">
                  <div>
                    <label className="text-xs font-bold uppercase text-gray-400">Moedas</label>
                    <div className="flex">
                      <input
                        type="number"
                        value={editMoedas}
                        onChange={(e) => setEditMoedas(Number(e.target.value))}
                        className="w-full rounded-l border border-gray-600 bg-gray-900 p-2 font-bold text-white"
                      />
                      <button
                        type="button"
                        onClick={() => void salvarCampo('moedas')}
                        className="rounded-r bg-yellow-600 px-3 font-bold hover:bg-yellow-500"
                      >
                        Salvar
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-bold uppercase text-gray-400">Fragmentos</label>
                    <div className="flex">
                      <input
                        type="number"
                        value={editFrag}
                        onChange={(e) => setEditFrag(Number(e.target.value))}
                        className="w-full rounded-l border border-gray-600 bg-gray-900 p-2 font-bold text-white"
                      />
                      <button
                        type="button"
                        onClick={() => void salvarCampo('fragmentos')}
                        className="rounded-r bg-fuchsia-600 px-3 font-bold hover:bg-fuchsia-500"
                      >
                        Salvar
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-bold uppercase text-gray-400">Nível</label>
                    <div className="flex">
                      <input
                        type="number"
                        value={editNivel}
                        onChange={(e) => setEditNivel(Number(e.target.value))}
                        className="w-full rounded-l border border-gray-600 bg-gray-900 p-2 font-bold text-white"
                      />
                      <button
                        type="button"
                        onClick={() => void salvarCampo('nivel')}
                        className="rounded-r bg-blue-600 px-3 font-bold hover:bg-blue-500"
                      >
                        Salvar
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-bold uppercase text-gray-400">XP Atual</label>
                    <div className="flex">
                      <input
                        type="number"
                        value={editXp}
                        onChange={(e) => setEditXp(Number(e.target.value))}
                        className="w-full rounded-l border border-gray-600 bg-gray-900 p-2 font-bold text-white"
                      />
                      <button
                        type="button"
                        onClick={() => void salvarCampo('xp')}
                        className="rounded-r bg-cyan-600 px-3 font-bold hover:bg-cyan-500"
                      >
                        Salvar
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex h-full flex-col">
                <h4 className="mb-2 flex justify-between text-sm font-black uppercase text-gray-300">
                  <span>💾 Raio-X do Banco de Dados</span>
                  <button
                    type="button"
                    onClick={() => void carregarJogador(currentUserUid)}
                    className="text-blue-400 hover:underline"
                  >
                    Atualizar Visão
                  </button>
                </h4>
                <pre className="max-h-[400px] flex-1 overflow-auto rounded-lg border border-gray-700 bg-black p-4 font-mono text-xs text-green-400 shadow-inner">
                  {jsonViewer}
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

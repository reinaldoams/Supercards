import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { arrayUnion, doc, getDoc, increment, updateDoc } from 'firebase/firestore';
import PageLayout from '../components/PageLayout';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { INFO_CARTAS } from '../data/cartas';
import { db } from '../lib/firebase';
import type { Notificacao, UserData } from '../types/user';
import { obterGameDay } from '../utils/gameDay';
import { calcularXPMaximo, processLevelUp } from '../utils/xp';

type TipoPacote = 'basico' | 'premium' | 'gratis';

const CORES_RARIDADE: Record<string, string> = {
  Comum: '#a1a1aa',
  Rara: '#3b82f6',
  Lendária: '#eab308',
  Épica: '#a855f7',
};

const bancoRaridades: Record<string, string[]> = { Comum: [], Rara: [], Épica: [], Lendária: [] };
for (const [id, carta] of Object.entries(INFO_CARTAS)) {
  if (bancoRaridades[carta.raridade]) {
    bancoRaridades[carta.raridade].push(id);
  }
}

function sortearCarta(tipoPacote: TipoPacote, isSlot1: boolean): string {
  const roll = Math.random() * 100;
  let raridade = 'Comum';

  if (tipoPacote === 'premium' && isSlot1) {
    if (roll <= 75) raridade = 'Rara';
    else if (roll <= 95) raridade = 'Lendária';
    else raridade = 'Épica';
  } else if (tipoPacote === 'premium' && !isSlot1) {
    if (roll <= 60) raridade = 'Comum';
    else if (roll <= 90) raridade = 'Rara';
    else if (roll <= 98) raridade = 'Lendária';
    else raridade = 'Épica';
  } else {
    if (roll <= 80) raridade = 'Comum';
    else if (roll <= 97) raridade = 'Rara';
    else if (roll <= 99.5) raridade = 'Lendária';
    else raridade = 'Épica';
  }

  let lista = bancoRaridades[raridade];
  if (!lista || lista.length === 0) lista = bancoRaridades['Comum'];
  return lista[Math.floor(Math.random() * lista.length)];
}

export default function InventoryPage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const { showToast } = useToast();

  const [dadosJogador, setDadosJogador] = useState<UserData | null>(null);
  const [abrindoPacote, setAbrindoPacote] = useState(false);
  const [showModalPacote, setShowModalPacote] = useState(false);
  const [cartasSorteadaTemp, setCartasSorteadaTemp] = useState<string[]>([]);
  const [tipoPacoteTemp, setTipoPacoteTemp] = useState<TipoPacote>('basico');
  const [indiceRevelacao, setIndiceRevelacao] = useState(0);
  const [revelacaoBloqueada, setRevelacaoBloqueada] = useState(false);
  const [showGridFinal, setShowGridFinal] = useState(false);
  const [showBtnGuardar, setShowBtnGuardar] = useState(false);
  const [showContainerRevelacao, setShowContainerRevelacao] = useState(true);
  const [imgRevelacao, setImgRevelacao] = useState('');
  const [borderRevelacao, setBorderRevelacao] = useState('#dca3e8');
  const [tituloPacote, setTituloPacote] = useState('Toque para revelar');
  const tempoInativo = useRef(0);

  const nivel = dadosJogador?.nivel || 1;
  const xpAtual = dadosJogador?.xp || 0;
  const xpMaximo = calcularXPMaximo(nivel);
  const porcentagemXp = Math.min((xpAtual / xpMaximo) * 100, 100);

  const carregarInventario = async () => {
    if (!user) return;
    const snap = await getDoc(doc(db, 'users', user.uid));
    if (snap.exists()) setDadosJogador(snap.data() as UserData);
  };

  useEffect(() => {
    if (loading) return;
    if (!user) {
      navigate('/', { replace: true });
      return;
    }
    void carregarInventario();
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
      if (tempoInativo.current >= 1800000) navigate('/menu');
    }, 60000);
    return () => {
      window.removeEventListener('mousemove', resetarTempo);
      window.removeEventListener('touchstart', resetarTempo);
      window.removeEventListener('keydown', resetarTempo);
      clearInterval(interval);
    };
  }, [navigate]);

  const abrirPacote = async (tipo: TipoPacote) => {
    if (abrindoPacote || !dadosJogador) return;
    setAbrindoPacote(true);

    const campo =
      tipo === 'basico' ? 'pacoteBasico' : tipo === 'premium' ? 'pacotePremium' : 'pacoteGratis';
    const qtd = dadosJogador.inventario?.[campo] || 0;

    if (qtd <= 0) {
      showToast('Pacote esgotado!');
      setAbrindoPacote(false);
      return;
    }

    const sorteadas: string[] = [];
    for (let i = 0; i < 5; i++) {
      const idSorteado = sortearCarta(tipo, i === 0);
      sorteadas.push(idSorteado);
      const imgPreload = new Image();
      imgPreload.src = `/${INFO_CARTAS[idSorteado as keyof typeof INFO_CARTAS].imagem}`;
    }

    setTipoPacoteTemp(tipo);
    setCartasSorteadaTemp(sorteadas);
    setIndiceRevelacao(0);
    setShowGridFinal(false);
    setShowBtnGuardar(false);
    setTituloPacote('Toque para revelar');
    setShowContainerRevelacao(true);
    setShowModalPacote(true);
    mostrarProximaCarta(true, sorteadas, 0);
  };

  const mostrarProximaCarta = (primeira = false, cartas = cartasSorteadaTemp, indice = indiceRevelacao) => {
    if (revelacaoBloqueada) return;
    setRevelacaoBloqueada(true);

    const tempoEspera = primeira ? 0 : 150;

    setTimeout(() => {
      if (indice < 5) {
        const id = cartas[indice];
        const info = INFO_CARTAS[id as keyof typeof INFO_CARTAS];
        const cor = CORES_RARIDADE[info.raridade] || '#dca3e8';
        setImgRevelacao(`/${info.imagem}`);
        setBorderRevelacao(cor);
        setShowContainerRevelacao(true);
        setIndiceRevelacao(indice + 1);
        setTimeout(() => setRevelacaoBloqueada(false), 300);
      } else {
        setShowContainerRevelacao(false);
        setTituloPacote('Novas Cartas!');
        setShowGridFinal(true);
        setShowBtnGuardar(true);
        setRevelacaoBloqueada(false);
      }
    }, tempoEspera);
  };

  const guardarNaColecao = async () => {
    if (!user || !dadosJogador) return;
    setShowBtnGuardar(false);
    showToast('Guardando na coleção... ⏳');

    try {
      const userRef = doc(db, 'users', user.uid);
      const campo =
        tipoPacoteTemp === 'basico'
          ? 'pacoteBasico'
          : tipoPacoteTemp === 'premium'
            ? 'pacotePremium'
            : 'pacoteGratis';

      const pacotesAbertosAtuais = (dadosJogador.estatisticas?.pacotesAbertos || 0) + 1;
      const badgesJogador = { ...(dadosJogador.badges || {}) };
      let ganhouBadge = false;
      const notificacoesNovas: Notificacao[] = [];

      if (pacotesAbertosAtuais >= 30 && !badgesJogador['badge-008']) {
        badgesJogador['badge-008'] = true;
        ganhouBadge = true;
        notificacoesNovas.push({
          id: 'notif_' + Date.now() + '_badge008',
          titulo: '🏆 Conquista: Pacotinhos!',
          texto: 'Você abriu 30 pacotes de cartas!\nRecompensas: 50 XP e 50 Moedas.',
          lida: false,
          data: new Date().toISOString(),
        });
      }

      const pacoteMissoes = { ...(dadosJogador.missoesDiarias || { dataReset: '', lista: [] }) };
      const hoje = obterGameDay();
      let atualizouMissao = false;
      let msgMissaoProgresso = '';

      if (pacoteMissoes.dataReset === hoje && pacoteMissoes.lista) {
        pacoteMissoes.lista.forEach((m) => {
          if (m.id === 'abrir_pacote' && m.progresso < m.meta) {
            m.progresso++;
            atualizouMissao = true;
            msgMissaoProgresso = `🎯 Progresso: ${m.desc}`;
          }
        });
      }

      const bonusXp = ganhouBadge ? 50 : 0;
      const levelUp = processLevelUp(dadosJogador.nivel || 1, dadosJogador.xp || 0, bonusXp);
      let bonusMoedas = ganhouBadge ? 50 : 0;
      bonusMoedas += levelUp.bonusMoedas;
      notificacoesNovas.push(...levelUp.notificacoesNovas);

      let deltaBasico = (campo === 'pacoteBasico' ? -1 : 0) + levelUp.pacotesBasicos;
      let deltaPremium = (campo === 'pacotePremium' ? -1 : 0) + levelUp.pacotesPremium;
      const deltaGratis = campo === 'pacoteGratis' ? -1 : 0;

      const updates: Record<string, unknown> = {
        'estatisticas.pacotesAbertos': increment(1),
        'estatisticas.totalCartas': increment(5),
        badges: badgesJogador,
        xp: levelUp.xp,
        nivel: levelUp.nivel,
        moedas: increment(bonusMoedas),
      };

      if (deltaBasico !== 0) updates['inventario.pacoteBasico'] = increment(deltaBasico);
      if (deltaPremium !== 0) updates['inventario.pacotePremium'] = increment(deltaPremium);
      if (deltaGratis !== 0) updates['inventario.pacoteGratis'] = increment(deltaGratis);

      const contagemCartas: Record<string, number> = {};
      cartasSorteadaTemp.forEach((id) => {
        contagemCartas[id] = (contagemCartas[id] || 0) + 1;
      });
      for (const id in contagemCartas) {
        updates[`colecao.${id}`] = increment(contagemCartas[id]);
      }

      if (atualizouMissao) updates.missoesDiarias = pacoteMissoes;
      if (notificacoesNovas.length > 0) updates.notificacoes = arrayUnion(...notificacoesNovas);

      await updateDoc(userRef, updates);
      setShowModalPacote(false);
      await carregarInventario();

      let delay = 500;
      if (atualizouMissao) {
        setTimeout(() => showToast(msgMissaoProgresso), delay);
        delay += 1000;
      }
      if (ganhouBadge) {
        setTimeout(
          () =>
            showToast(
              `🏆 NOVA CONQUISTA!<br><span class="text-xs font-normal">Badge: Pacotinhos! (Abriu 30 pacotes).</span><br><span class="text-sm">Recompensa: +50 XP e +50 <img src="/moedas.png" class="inline w-4 h-4 align-text-bottom"></span>`,
            ),
          delay,
        );
        delay += 1500;
      }
      if (levelUp.subiuNivel) {
        setTimeout(() => showToast(levelUp.msgLevelUpPopup), delay);
      }

      setAbrindoPacote(false);
    } catch (e) {
      console.error(e);
      showToast('Erro ao guardar as cartas no banco.');
      setShowBtnGuardar(true);
      setAbrindoPacote(false);
    }
  };

  const inventario = dadosJogador?.inventario || {};
  const qtdBasico = inventario.pacoteBasico || 0;
  const qtdPremium = inventario.pacotePremium || 0;
  const qtdGratis = inventario.pacoteGratis || 0;

  return (
    <PageLayout className="relative gap-4">
      <header className="mb-4 mt-4 flex w-full items-center gap-4">
        <div className="relative flex-shrink-0">
          <div className="relative flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border-2 border-[#bc7bd4] bg-[#dca3e8] text-xl font-black text-[#7a32a8] shadow-lg">
            {!dadosJogador?.fotoPerfil && <span>FOTO</span>}
            {dadosJogador?.fotoPerfil && (
              <img
                src={`/${dadosJogador.fotoPerfil}`}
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
                {(dadosJogador?.nomeDisplay || dadosJogador?.nome || 'JOGADOR').toUpperCase()}
              </span>
            </div>
            <div className="flex flex-shrink-0 items-center justify-center gap-1 rounded-full bg-[#dca3e8] px-3 py-2 shadow-md">
              <span className="text-sm font-black text-[#7a32a8]">{dadosJogador?.moedas || 0}</span>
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
            <span className="mt-1 text-[10px] font-bold text-[#dca3e8]">
              {xpAtual}/{xpMaximo} xp
            </span>
          </div>
        </div>
      </header>

      <main className="relative mb-16 flex flex-grow flex-col overflow-hidden rounded-[2rem] border-2 border-[#bc7bd4] bg-[#dca3e8] p-5 shadow-xl">
        <h1 className="mb-6 text-center text-xl font-black uppercase text-[#7a32a8] drop-shadow-sm">
          Meus Pacotes
        </h1>
        <div className="no-scrollbar flex flex-col gap-4 overflow-y-auto pb-4">
          {!dadosJogador ? (
            <span className="mt-10 animate-pulse text-center font-black text-[#7a32a8]">
              Carregando inventário...
            </span>
          ) : qtdBasico <= 0 && qtdPremium <= 0 && qtdGratis <= 0 ? (
            <span className="mt-10 text-center font-black text-[#7a32a8]">
              Você não possui pacotes.
            </span>
          ) : (
            <>
              {qtdGratis > 0 && (
                <PacoteCard
                  tipo="gratis"
                  nome="Pacote Diário"
                  desc="5 Cartas Aleatórias"
                  qtd={qtdGratis}
                  imagem="/pacotegratis.png"
                  onAbrir={() => void abrirPacote('gratis')}
                />
              )}
              {qtdBasico > 0 && (
                <PacoteCard
                  tipo="basico"
                  nome="Pacote Básico"
                  desc="5 Cartas Aleatórias"
                  qtd={qtdBasico}
                  imagem="/pacote1.png"
                  onAbrir={() => void abrirPacote('basico')}
                />
              )}
              {qtdPremium > 0 && (
                <PacoteCard
                  tipo="premium"
                  nome="Pacote Premium"
                  desc="Garante 1 Rara ou superior"
                  qtd={qtdPremium}
                  imagem="/pacote2.png"
                  onAbrir={() => void abrirPacote('premium')}
                />
              )}
            </>
          )}
        </div>
      </main>

      <footer className="pointer-events-none absolute bottom-6 left-0 z-10 mt-auto flex w-full justify-center pb-2">
        <button
          type="button"
          onClick={() => navigate('/menu')}
          className="pointer-events-auto rounded-full border-2 border-[#dca3e8] bg-[#7a32a8] px-10 py-2 text-sm font-black text-white shadow-lg transition-transform hover:-translate-y-1 hover:bg-purple-600"
        >
          retornar
        </button>
      </footer>

      {showModalPacote && (
        <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/95 p-4 backdrop-blur-md">
          <h2 className="mb-8 text-center text-2xl font-black uppercase text-[#4ade80] drop-shadow-lg">
            {tituloPacote}
          </h2>

          {showContainerRevelacao && (
            <div
              role="button"
              tabIndex={0}
              onClick={() => mostrarProximaCarta(false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') mostrarProximaCarta(false);
              }}
              className="anim-pop relative flex aspect-[2.5/3.5] w-56 cursor-pointer items-center justify-center overflow-hidden rounded-2xl border-4 bg-gray-800 shadow-2xl transition-all duration-150"
              style={{ borderColor: borderRevelacao, boxShadow: `0 0 35px ${borderRevelacao}` }}
            >
              {imgRevelacao && (
                <img src={imgRevelacao} alt="" className="h-full w-full object-cover" />
              )}
            </div>
          )}

          {showGridFinal && (
            <div className="mb-8 flex flex-wrap justify-center gap-3">
              {cartasSorteadaTemp.map((id) => {
                const info = INFO_CARTAS[id as keyof typeof INFO_CARTAS];
                const cor = CORES_RARIDADE[info.raridade] || '#dca3e8';
                return (
                  <div
                    key={id}
                    className="anim-pop aspect-[2.5/3.5] w-20 overflow-hidden rounded-lg border-2 bg-gray-800"
                    style={{ borderColor: cor, boxShadow: `0 0 10px ${cor}90` }}
                  >
                    <img src={`/${info.imagem}`} alt="" className="h-full w-full object-cover" />
                  </div>
                );
              })}
            </div>
          )}

          {showBtnGuardar && (
            <button
              type="button"
              onClick={() => void guardarNaColecao()}
              className="mt-8 rounded-full border-2 border-[#bc7bd4] bg-[#7a32a8] px-10 py-3 text-sm font-black uppercase text-white shadow-lg transition-transform hover:scale-105 hover:bg-purple-600"
            >
              Guardar na Coleção
            </button>
          )}
        </div>
      )}
    </PageLayout>
  );
}

function PacoteCard({
  tipo,
  nome,
  desc,
  qtd,
  imagem,
  onAbrir,
}: {
  tipo: TipoPacote;
  nome: string;
  desc: string;
  qtd: number;
  imagem: string;
  onAbrir: () => void;
}) {
  const isPremium = tipo === 'premium';
  const bgClass = isPremium
    ? 'bg-gradient-to-r from-[#ffd700]/80 to-[#ffaa00]/80 border-[#ffd700]'
    : 'bg-[#bc7bd4] border-[#7a32a8]/30';
  const titleClass = isPremium ? 'text-[#996600]' : 'text-[#7a32a8]';
  const descClass = isPremium ? 'text-[#805500]' : 'text-[#7a32a8]';

  return (
    <div className={`flex items-center gap-4 rounded-2xl border p-4 shadow-md ${bgClass}`}>
      <img
        src={imagem}
        alt={nome}
        className="pointer-events-none h-24 w-16 flex-shrink-0 object-contain drop-shadow-lg"
      />
      <div className="flex flex-grow flex-col">
        <span className={`text-sm font-black uppercase leading-tight ${titleClass}`}>{nome}</span>
        <span className={`mb-2 text-[10px] font-bold leading-tight ${descClass}`}>{desc}</span>
        <div className="mt-auto flex items-center justify-between">
          <span className="rounded-full bg-[#7a32a8] px-3 py-1 text-[10px] font-black text-white shadow-inner">
            QTD: {qtd}
          </span>
          <button
            type="button"
            onClick={onAbrir}
            className="rounded-full border border-[#22c55e] bg-[#4ade80] px-4 py-1.5 text-[10px] font-black uppercase text-[#7a32a8] shadow-md transition-transform hover:scale-105 hover:bg-[#22c55e]"
          >
            ABRIR
          </button>
        </div>
      </div>
    </div>
  );
}

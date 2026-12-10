import React, { useState, useEffect, useMemo } from "react"
import { useNavigate } from "react-router-dom"
import api from "../services/api"
import { Alert } from "../utils/alerts"
import RankingAvatar3D from "../components/RankingAvatar3D"
import { generateRankingShareCardDataUrl } from "../utils/rankingCardGenerator"
import {
  Trophy,
  Medal,
  Star,
  MessageSquare,
  ShieldCheck,
  Award,
  Loader2,
  ArrowLeft,
  Crown,
  BookOpen,
  Share2,
  Download,
  Sparkles,
  EyeOff,
  X,
  TrendingUp,
  School,
} from "lucide-react"

const TABS = [
  {
    id: "xp",
    label: "Mestres em XP",
    icon: Star,
    scoreKey: "pontos",
    formatScore: (v) => `${v} XP`,
    unitSingular: "XP",
    unitPlural: "XP",
    emptyHint: "Envie práticas, faça revisões e participe do fórum para acumular XP!",
  },
  {
    id: "autores",
    label: "Top Autores",
    icon: BookOpen,
    scoreKey: "total",
    formatScore: (v) => `${v} ${v === 1 ? "Prática" : "Práticas"}`,
    unitSingular: "prática aprovada",
    unitPlural: "práticas aprovadas",
    emptyHint: "Nenhuma prática aprovada registrada no ranking ainda.",
  },
  {
    id: "revisores",
    label: "Top Revisores",
    icon: ShieldCheck,
    scoreKey: "total",
    formatScore: (v) => `${v} ${v === 1 ? "Revisão" : "Revisões"}`,
    unitSingular: "revisão",
    unitPlural: "revisões",
    emptyHint: "Avalie práticas de colegas no Duplo-Cego para inaugurar este pódio!",
  },
  {
    id: "forum",
    label: "Vozes do Fórum",
    icon: MessageSquare,
    scoreKey: "total",
    formatScore: (v) => `${v} ${v === 1 ? "Contribuição" : "Contribuições"}`,
    unitSingular: "contribuição",
    unitPlural: "contribuições",
    emptyHint: "Crie tópicos ou ajude colegas no Fórum para aparecer aqui!",
  },
]

const CONFETTI_PIECES = [
  { left: "6%", delay: "0s", color: "bg-amber-300", size: "w-2.5 h-1.5" },
  { left: "14%", delay: "1.1s", color: "bg-sky-300", size: "w-2 h-2" },
  { left: "23%", delay: "0.4s", color: "bg-emerald-300", size: "w-3 h-1.5" },
  { left: "32%", delay: "2.2s", color: "bg-pink-300", size: "w-2 h-1.5" },
  { left: "41%", delay: "0.8s", color: "bg-yellow-300", size: "w-2.5 h-2" },
  { left: "50%", delay: "1.7s", color: "bg-indigo-300", size: "w-2 h-1.5" },
  { left: "59%", delay: "0.2s", color: "bg-amber-400", size: "w-3 h-1.5" },
  { left: "68%", delay: "2.5s", color: "bg-cyan-300", size: "w-2 h-2" },
  { left: "77%", delay: "0.9s", color: "bg-fuchsia-300", size: "w-2.5 h-1.5" },
  { left: "86%", delay: "1.5s", color: "bg-emerald-300", size: "w-2 h-1.5" },
  { left: "93%", delay: "0.6s", color: "bg-amber-300", size: "w-2.5 h-2" },
]

export default function Ranking() {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState("xp")

  const [rankingData, setRankingData] = useState({
    exibir_xp: false,
    top_xp: [],
    top_autores: [],
    top_revisores: [],
    top_forum: [],
    meu_perfil: null,
    minha_posicao: {},
  })

  // Modal do Card Compartilhável
  const [shareModalOpen, setShareModalOpen] = useState(false)
  const [shareImageUrl, setShareImageUrl] = useState(null)
  const [generatingCard, setGeneratingCard] = useState(false)

  useEffect(() => {
    const carregarRanking = async () => {
      try {
        const response = await api.get("api/ranking/")
        setRankingData({
          exibir_xp: Boolean(response.data.exibir_xp),
          top_xp: response.data.top_xp || [],
          top_autores: response.data.top_autores || [],
          top_revisores: response.data.top_revisores || [],
          top_forum: response.data.top_forum || [],
          meu_perfil: response.data.meu_perfil || null,
          minha_posicao: response.data.minha_posicao || {},
        })
      } catch (error) {
        console.error("Erro ao carregar ranking", error)
      } finally {
        setLoading(false)
      }
    }
    carregarRanking()
  }, [])

  const currentTabConfig = useMemo(
    () => TABS.find((t) => t.id === activeTab) || TABS[0],
    [activeTab],
  )

  const currentList = useMemo(() => {
    if (activeTab === "xp") return rankingData.top_xp
    if (activeTab === "autores") return rankingData.top_autores
    if (activeTab === "revisores") return rankingData.top_revisores
    if (activeTab === "forum") return rankingData.top_forum
    return []
  }, [activeTab, rankingData])

  const myStatus = rankingData.minha_posicao?.[activeTab] || null
  const meuPerfil = rankingData.meu_perfil
  const canSeeXp = Boolean(rankingData.exibir_xp)
  const hideScoreOnThisTab = activeTab === "xp" && !canSeeXp
  const podium = currentList.slice(0, 3)
  const restOfList = currentList.slice(3)
  const leaderScore =
    currentList.length > 0
      ? Math.max(1, currentList[0][currentTabConfig.scoreKey] || 1)
      : 1

  const handleOpenShareCard = async () => {
    if (!meuPerfil) return
    setGeneratingCard(true)
    setShareModalOpen(true)
    try {
      const scoreVal = myStatus?.pontuacao ?? meuPerfil.pontos ?? 0
      const pontuacaoLabel = hideScoreOnThisTab
        ? myStatus?.posicao
          ? `${myStatus.posicao}º Lugar • ${meuPerfil.nivel}`
          : meuPerfil.nivel
        : currentTabConfig.formatScore(scoreVal)
      const dataUrl = await generateRankingShareCardDataUrl({
        userId: meuPerfil.id,
        nome: meuPerfil.nome,
        disciplina: meuPerfil.disciplina,
        escola: meuPerfil.escola,
        nivel: meuPerfil.nivel,
        posicao: myStatus?.posicao || null,
        pontuacaoLabel,
        categoriaLabel: currentTabConfig.label,
      })
      setShareImageUrl(dataUrl)
    } catch {
      Alert.erro("Erro", "Não foi possível gerar o cartão compartilhável.")
      setShareModalOpen(false)
    } finally {
      setGeneratingCard(false)
    }
  }

  const handleDownloadCard = () => {
    if (!shareImageUrl) return
    const link = document.createElement("a")
    link.href = shareImageUrl
    link.download = `teia-ranking-${activeTab}-${(meuPerfil?.nome || "docente").toLowerCase().replace(/\s+/g, "-")}.png`
    document.body.appendChild(link)
    link.click()
    link.remove()
    Alert.toast("Card salvo! Pronto para compartilhar no WhatsApp ou Instagram.", "success")
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] flex justify-center items-center">
        <div className="animate-pulse text-[#546862] dark:text-[#B6C2BC] font-bold flex items-center gap-2.5">
          <Loader2 className="animate-spin text-[#762F3D]" size={24} />
          Preparando o palco do Hall da Fama...
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] transition-colors duration-200 pb-20">
      {/* ================================================================= */}
      {/* PALCO ESTILO KAHOOT + IDENTIDADE T.E.I.A / UnB                    */}
      {/* ================================================================= */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#0F172A] via-[#1E3A8A] to-[#312E81] text-white pt-6 pb-12 px-4 md:px-8 rounded-b-[32px] shadow-[0_18px_45px_rgba(15,23,42,0.32)]">
        {/* Holofotes decorativos */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[680px] h-[360px] rounded-full bg-sky-400/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 left-1/4 w-[360px] h-[220px] rounded-full bg-amber-400/15 blur-3xl"
        />

        {/* Confetes sutis */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          {CONFETTI_PIECES.map((c, idx) => (
            <span
              key={idx}
              style={{ left: c.left, animationDelay: c.delay }}
              className={`absolute top-0 rounded-sm opacity-0 animate-confetti ${c.color} ${c.size}`}
            />
          ))}
        </div>

        <div className="relative z-10 max-w-[1060px] mx-auto">
          {/* Topo: Voltar + Botão Compartilhar */}
          <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
            <button
              type="button"
              onClick={() => navigate("/dashboard")}
              className="inline-flex items-center gap-2 text-blue-100/90 hover:text-white font-bold text-sm transition-colors bg-white/10 hover:bg-white/20 px-3.5 py-2 rounded-xl border border-white/15 cursor-pointer"
            >
              <ArrowLeft size={16} /> Voltar ao Feed
            </button>

            {meuPerfil && !myStatus?.oculto_lgpd && (
              <button
                type="button"
                onClick={handleOpenShareCard}
                className="inline-flex items-center gap-2 bg-gradient-to-r from-amber-400 to-yellow-300 hover:from-amber-300 hover:to-yellow-200 text-slate-950 font-black text-xs md:text-sm px-4 py-2.5 rounded-xl shadow-lg shadow-amber-500/25 border-none cursor-pointer transition-transform hover:-translate-y-0.5"
              >
                <Share2 size={16} /> Baixar meu Card do Ranking
              </button>
            )}
          </div>

          {/* Título */}
          <div className="text-center mb-8">
            <div className="inline-flex items-center gap-2 bg-white/10 backdrop-blur-md border border-white/20 px-4 py-1.5 rounded-full text-xs font-extrabold tracking-widest uppercase text-amber-300 mb-3">
              <Sparkles size={14} /> Hall da Fama T.E.I.A • UnB
            </div>
            <h1 className="font-editorial text-3xl md:text-5xl font-black tracking-tight text-white mb-2">
              Docentes que Inspiram a Rede
            </h1>
            <p className="text-sm md:text-base text-blue-100/85 max-w-xl mx-auto m-0">
              Celebrando quem compartilha práticas com IA, fortalece a revisão por pares e movimenta nossa comunidade.
            </p>
          </div>

          {/* Abas das 4 categorias */}
          <div
            role="tablist"
            aria-label="Categorias do Ranking"
            className="flex flex-wrap justify-center gap-2.5 mb-10"
          >
            {TABS.map((tab) => {
              const Icon = tab.icon
              const isActive = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={isActive}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-2 px-4 md:px-5 py-2.5 rounded-full font-extrabold text-xs md:text-sm transition-all cursor-pointer border ${
                    isActive
                      ? "bg-white text-[#1E3A8A] border-white shadow-lg shadow-slate-950/30 scale-[1.03]"
                      : "bg-white/10 text-blue-100 border-white/15 hover:bg-white/20"
                  }`}
                >
                  <Icon size={16} /> {tab.label}
                </button>
              )
            })}
          </div>

          {/* PÓDIO TOP 3 — DEGRAUS REAIS ESTILO KAHOOT */}
          {currentList.length === 0 ? (
            <div className="text-center py-14 px-6 bg-white/10 backdrop-blur-md rounded-2xl border border-dashed border-white/25 max-w-lg mx-auto">
              <Award size={48} className="mx-auto text-amber-300 mb-3" />
              <h2 className="text-xl font-black text-white mb-2">
                O pódio está esperando os primeiros campeões!
              </h2>
              <p className="text-sm text-blue-100/85 m-0">
                {currentTabConfig.emptyHint}
              </p>
            </div>
          ) : (
            <div
              key={activeTab}
              className="grid grid-cols-1 md:grid-cols-3 gap-5 md:gap-6 items-end max-w-[920px] mx-auto pt-4"
            >
              {/* 2º LUGAR (Esquerda no desktop, 2º no mobile) */}
              {podium[1] ? (
                <PodiumSlot
                  place={2}
                  user={podium[1]}
                  scoreText={
                    hideScoreOnThisTab
                      ? null
                      : currentTabConfig.formatScore(podium[1][currentTabConfig.scoreKey])
                  }
                />
              ) : (
                <div className="hidden md:block md:order-1" />
              )}

              {/* 1º LUGAR (Centro no desktop, TOPO no mobile) */}
              {podium[0] && (
                <PodiumSlot
                  place={1}
                  user={podium[0]}
                  scoreText={
                    hideScoreOnThisTab
                      ? null
                      : currentTabConfig.formatScore(podium[0][currentTabConfig.scoreKey])
                  }
                />
              )}

              {/* 3º LUGAR (Direita no desktop, 3º no mobile) */}
              {podium[2] ? (
                <PodiumSlot
                  place={3}
                  user={podium[2]}
                  scoreText={
                    hideScoreOnThisTab
                      ? null
                      : currentTabConfig.formatScore(podium[2][currentTabConfig.scoreKey])
                  }
                />
              ) : (
                <div className="hidden md:block md:order-3" />
              )}
            </div>
          )}
        </div>
      </section>

      {/* ================================================================= */}
      {/* CORPO: CARD "SUA POSIÇÃO" + LISTA DO 4º AO 10º LUGAR               */}
      {/* ================================================================= */}
      <div className="max-w-[980px] mx-auto px-4 md:px-8 -mt-6 relative z-20 space-y-6">
        {/* Card "Sua Posição" */}
        {meuPerfil && myStatus && (
          <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 shadow-lg p-5 md:p-6">
            {myStatus.oculto_lgpd ? (
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-xl bg-[#EAE4D6] dark:bg-[#223530] flex items-center justify-center text-slate-500 shrink-0">
                    <EyeOff size={22} />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-[#263C36] dark:text-[#F3EFE5] m-0">
                      Seu perfil está oculto no Ranking (Privacidade LGPD)
                    </h2>
                    <p className="text-xs text-[#546862] dark:text-[#B6C2BC] mt-1 mb-0">
                      Você escolheu não aparecer no ranking público. Sua pontuação{canSeeXp && meuPerfil.pontos != null ? ` (${meuPerfil.pontos} XP)` : ""} continua sendo contabilizada normalmente no seu perfil.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => navigate("/dashboard/perfil?tab=privacidade")}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-[#EAE4D6] dark:bg-[#223530] text-[#3B514A] dark:text-[#EAE4D6] hover:bg-[#DFD7C5] dark:hover:bg-[#2A403A] border border-[#C49A65]/40 dark:border-[#C49A65]/25 cursor-pointer shrink-0"
                >
                  Gerenciar Privacidade
                </button>
              </div>
            ) : (
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                  <div className="relative shrink-0">
                    <RankingAvatar3D
                      seed={meuPerfil.id}
                      size={58}
                      className="ring-3 ring-[#762F3D]/30 dark:ring-blue-400/40 shadow-md"
                    />
                    {myStatus.posicao && (
                      <span className="absolute -bottom-1 -right-1 bg-[#762F3D] text-white text-[10px] font-black px-1.5 py-0.5 rounded-full shadow">
                        #{myStatus.posicao}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-0.5">
                      <span className="text-[10px] font-black uppercase tracking-widest text-[#762F3D] dark:text-[#D4AD7A] bg-[#F3EFE5] dark:bg-[#223530] px-2 py-0.5 rounded-full">
                        Sua Posição • {currentTabConfig.label}
                      </span>
                      <span className="text-xs font-bold text-[#546862] dark:text-[#B6C2BC]">
                        {meuPerfil.nivel}
                      </span>
                    </div>
                    <h2 className="text-lg font-black text-[#263C36] dark:text-[#F3EFE5] m-0 truncate">
                      {myStatus.posicao ? (
                        hideScoreOnThisTab ? (
                          <>
                            Você está em{" "}
                            <span className="text-[#762F3D] dark:text-[#D4AD7A]">
                              {myStatus.posicao}º lugar
                            </span>{" "}
                            no Hall da Fama!
                          </>
                        ) : (
                          <>
                            Você está em{" "}
                            <span className="text-[#762F3D] dark:text-[#D4AD7A]">
                              {myStatus.posicao}º lugar
                            </span>{" "}
                            com{" "}
                            {currentTabConfig.formatScore(myStatus.pontuacao)}!
                          </>
                        )
                      ) : (
                        "Você ainda não pontuou nesta categoria"
                      )}
                    </h2>
                    <p className="text-xs text-[#546862] dark:text-[#B6C2BC] mt-1 mb-0 flex items-center gap-1.5">
                      <TrendingUp size={13} className="text-emerald-500 shrink-0" />
                      {myStatus.posicao === 1
                        ? "Parabéns! Você está liderando esta categoria na rede T.E.I.A!"
                        : hideScoreOnThisTab
                          ? "Continue compartilhando práticas, revisando e participando do fórum para subir no pódio!"
                          : myStatus.falta_proximo
                            ? `Faltam ${myStatus.falta_proximo} ${
                                myStatus.falta_proximo === 1
                                  ? currentTabConfig.unitSingular
                                  : currentTabConfig.unitPlural
                              } para alcançar o ${myStatus.posicao - 1}º lugar.`
                            : myStatus.falta_top10
                              ? `Faltam ${myStatus.falta_top10} ${
                                  myStatus.falta_top10 === 1
                                    ? currentTabConfig.unitSingular
                                    : currentTabConfig.unitPlural
                                } para entrar no Top 10.`
                              : currentTabConfig.emptyHint}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleOpenShareCard}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#762F3D] hover:bg-[#5E232F] text-white text-xs font-bold border-none cursor-pointer shadow-md shadow-[#762F3D]/15 shrink-0"
                >
                  <Share2 size={15} /> Gerar Card PNG
                </button>
              </div>
            )}
          </div>
        )}

        {/* Lista do 4º ao 10º Lugar */}
        {restOfList.length > 0 && (
          <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-4 md:p-6 shadow-sm">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#C49A65]/25 dark:border-[#C49A65]/20">
              <h3 className="text-sm font-black uppercase tracking-wider text-[#485E57] dark:text-[#C9C4B6] m-0 flex items-center gap-2">
                <Trophy size={16} className="text-amber-500" />
                Top 4 ao 10 • {currentTabConfig.label}
              </h3>
              <span className="text-xs font-semibold text-slate-400">
                Personagens ilustrativos preservam sua privacidade
              </span>
            </div>

            <div className="flex flex-col gap-2.5">
              {restOfList.map((user, index) => {
                const pos = index + 4
                const rawScore = user[currentTabConfig.scoreKey] || 0
                const pct = Math.max(8, Math.round((rawScore / leaderScore) * 100))

                return (
                  <div
                    key={user.id}
                    className={`flex items-center gap-3.5 md:gap-4 p-3.5 md:p-4 rounded-xl border transition-all ${
                      user.is_me
                        ? "bg-blue-50/80 dark:bg-blue-900/25 border-[#762F3D]/50 dark:border-blue-500/50 shadow-sm"
                        : "bg-slate-50/50 dark:bg-slate-800/30 border-[#C49A65]/25 dark:border-[#C49A65]/20 hover:bg-[#F3EFE5] dark:hover:bg-[#223530]"
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center font-black text-sm shrink-0 ${
                        user.is_me
                          ? "bg-[#762F3D] text-white"
                          : "bg-white dark:bg-slate-800 text-[#485E57] dark:text-[#C9C4B6] border border-[#C49A65]/40 dark:border-[#C49A65]/25"
                      }`}
                    >
                      {pos}º
                    </div>

                    <RankingAvatar3D
                      seed={user.id}
                      size={46}
                      className="shrink-0 ring-2 ring-white dark:ring-slate-800 shadow-sm"
                    />

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="font-extrabold text-[#263C36] dark:text-[#F3EFE5] text-sm md:text-base leading-tight m-0 truncate">
                          {user.nome}
                        </h4>
                        {user.is_me && (
                          <span className="bg-[#762F3D] text-white text-[10px] font-black uppercase px-2 py-0.5 rounded-full">
                            VOCÊ
                          </span>
                        )}
                        {user.total_conquistas > 0 && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/30 px-2 py-0.5 rounded-full">
                            <Medal size={11} /> {user.total_conquistas}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-medium text-[#546862] dark:text-[#B6C2BC] mt-0.5">
                        <span>{user.disciplina}</span>
                        {user.escola && (
                          <span className="inline-flex items-center gap-1 truncate max-w-[220px]">
                            • <School size={11} /> {user.escola}
                          </span>
                        )}
                        {user.nivel && <span>• {user.nivel}</span>}
                      </div>

                      {/* Barra proporcional comparativa (oculta na aba XP para não-superusers) */}
                      {!hideScoreOnThisTab && (
                        <div className="w-full max-w-xs bg-slate-200/80 dark:bg-slate-800 h-1.5 rounded-full mt-2 overflow-hidden">
                          <div
                            className={`h-1.5 rounded-full ${
                              user.is_me
                                ? "bg-[#762F3D] dark:bg-blue-400"
                                : "bg-indigo-400 dark:bg-indigo-500"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      )}
                    </div>

                    {!hideScoreOnThisTab && (
                      <div className="bg-white dark:bg-slate-800 text-[#263C36] dark:text-[#F3EFE5] px-3.5 py-2 rounded-xl text-xs md:text-sm font-black border border-[#C49A65]/40 dark:border-[#C49A65]/25 whitespace-nowrap shadow-xs">
                        {currentTabConfig.formatScore(rawScore)}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {/* ================================================================= */}
      {/* MODAL DE PREVIEW E DOWNLOAD DO CARD COMPARTILHÁVEL                */}
      {/* ================================================================= */}
      {shareModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Baixar Card Compartilhável do Ranking"
          className="fixed inset-0 z-[1200] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4 animate-fade-in"
          onClick={() => setShareModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#C49A65]/35 dark:border-[#C49A65]/25">
              <div className="flex items-center gap-2 font-extrabold text-[#263C36] dark:text-[#F3EFE5] text-sm">
                <Sparkles size={18} className="text-amber-500" />
                Seu Card do Hall da Fama
              </div>
              <button
                type="button"
                aria-label="Fechar"
                onClick={() => setShareModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-[#EAE4D6] dark:hover:bg-[#223530] bg-transparent border-none cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 flex flex-col items-center">
              {generatingCard ? (
                <div className="py-20 flex flex-col items-center gap-3 text-[#546862] dark:text-[#B6C2BC]">
                  <Loader2 size={32} className="animate-spin text-[#762F3D]" />
                  <span className="text-xs font-bold">
                    Gerando imagem em alta resolução...
                  </span>
                </div>
              ) : (
                shareImageUrl && (
                  <img
                    src={shareImageUrl}
                    alt="Card compartilhável do Ranking T.E.I.A"
                    className="w-full max-h-[440px] object-contain rounded-xl shadow-lg border border-[#C49A65]/40 dark:border-[#C49A65]/25"
                  />
                )
              )}

              <p className="text-xs text-[#546862] dark:text-[#B6C2BC] text-center mt-4 mb-4">
                Formato 1080×1350 pronto para compartilhar no WhatsApp da escola, Instagram ou LinkedIn!
              </p>

              <div className="flex gap-2.5 w-full">
                <button
                  type="button"
                  onClick={() => setShareModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl text-xs font-bold bg-[#EAE4D6] dark:bg-[#223530] text-[#3B514A] dark:text-[#EAE4D6] border border-[#C49A65]/40 dark:border-[#C49A65]/25 cursor-pointer"
                >
                  Fechar
                </button>
                <button
                  type="button"
                  disabled={!shareImageUrl || generatingCard}
                  onClick={handleDownloadCard}
                  className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-extrabold bg-[#762F3D] hover:bg-[#5E232F] text-white border-none cursor-pointer shadow-md shadow-[#762F3D]/15 disabled:opacity-50"
                >
                  <Download size={16} /> Baixar PNG
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * Degrau individual do pódio estilo Kahoot (1º Ouro, 2º Prata, 3º Bronze).
 */
function PodiumSlot({ place, user, scoreText }) {
  const styles = {
    1: {
      orderClass: "order-1 md:order-2",
      animClass: "animate-podium-1",
      avatarSize: 98,
      ringClass: "ring-4 ring-amber-300 shadow-[0_0_32px_rgba(251,191,36,0.55)]",
      stepHeight: "md:min-h-[168px]",
      stepBg:
        "bg-gradient-to-b from-amber-300 via-amber-400 to-amber-600 text-slate-950 border-t-4 border-yellow-200",
      badgeBg: "bg-amber-300 text-slate-950",
      scorePill: "bg-slate-950/20 text-slate-950 border border-slate-950/15",
      label: "1º LUGAR",
    },
    2: {
      orderClass: "order-2 md:order-1",
      animClass: "animate-podium-2",
      avatarSize: 80,
      ringClass: "ring-4 ring-slate-200 shadow-[0_0_24px_rgba(226,232,240,0.4)]",
      stepHeight: "md:min-h-[126px]",
      stepBg:
        "bg-gradient-to-b from-slate-200 via-slate-300 to-slate-500 text-slate-900 border-t-4 border-white",
      badgeBg: "bg-slate-200 text-slate-900",
      scorePill: "bg-slate-950/15 text-slate-900 border border-slate-950/15",
      label: "2º LUGAR",
    },
    3: {
      orderClass: "order-3 md:order-3",
      animClass: "animate-podium-3",
      avatarSize: 74,
      ringClass: "ring-4 ring-orange-300 shadow-[0_0_22px_rgba(251,146,60,0.4)]",
      stepHeight: "md:min-h-[98px]",
      stepBg:
        "bg-gradient-to-b from-orange-300 via-amber-600 to-orange-800 text-white border-t-4 border-orange-200",
      badgeBg: "bg-orange-300 text-slate-950",
      scorePill: "bg-black/25 text-white border border-white/20",
      label: "3º LUGAR",
    },
  }[place]

  return (
    <div
      className={`flex flex-col items-center text-center ${styles.orderClass} ${styles.animClass}`}
    >
      {/* Personagem 3D + Coroa/Medalha */}
      <div className="relative flex flex-col items-center mb-3">
        {place === 1 ? (
          <div className="flex flex-col items-center mb-2">
            <div className="text-amber-300 drop-shadow-[0_4px_12px_rgba(251,191,36,0.85)] animate-crown-bob mb-1">
              <Crown size={38} className="fill-amber-300" />
            </div>
            <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-[11px] font-black tracking-widest uppercase bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-400 text-slate-950 shadow-lg shadow-amber-400/35 border border-yellow-100">
              <Trophy size={12} /> {styles.label}
            </div>
          </div>
        ) : (
          <div
            className={`mb-2 inline-flex items-center gap-1 px-3 py-1 rounded-full text-[10px] font-black tracking-wider shadow ${styles.badgeBg}`}
          >
            <Medal size={12} /> {styles.label}
          </div>
        )}

        <div className="relative">
          <RankingAvatar3D
            seed={user.id}
            size={styles.avatarSize}
            animated={place === 1}
            className={styles.ringClass}
          />
          {user.is_me && (
            <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 bg-emerald-400 text-slate-950 text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full shadow-md whitespace-nowrap border-2 border-slate-950">
              VOCÊ!
            </span>
          )}
        </div>
      </div>

      {/* Nome + Disciplina + Escola */}
      <div className="px-2 mb-3 w-full">
        <h3
          className={`font-black text-white leading-tight m-0 truncate ${
            place === 1 ? "text-xl md:text-2xl" : "text-lg"
          }`}
          title={user.nome}
        >
          {user.nome}
        </h3>
        <p className="text-xs font-bold text-blue-200/90 mt-1 mb-0 truncate">
          {user.disciplina}
          {user.escola ? ` • ${user.escola}` : ""}
        </p>
        {user.nivel && (
          <p className="text-[11px] font-semibold text-blue-100/70 mt-0.5 mb-0 truncate">
            {user.nivel}
          </p>
        )}
      </div>

      {/* Degrau 3D do Pódio */}
      <div
        className={`w-full rounded-t-2xl md:rounded-t-2xl rounded-b-xl md:rounded-b-none px-4 py-4 flex flex-col items-center justify-between shadow-2xl ${styles.stepBg} ${styles.stepHeight}`}
      >
        <div className="text-4xl md:text-5xl font-black leading-none opacity-90 drop-shadow-sm">
          {place}º
        </div>

        <div className="mt-2 flex flex-col items-center gap-1.5">
          {scoreText && (
            <span
              className={`px-4 py-1.5 rounded-full text-sm font-black tracking-wide ${styles.scorePill}`}
            >
              {scoreText}
            </span>
          )}
          {user.total_conquistas > 0 && (
            <span className="text-[11px] font-extrabold opacity-80 inline-flex items-center gap-1">
              <Award size={12} /> {user.total_conquistas}{" "}
              {user.total_conquistas === 1 ? "medalha" : "medalhas"}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

import React from "react"
import { Link, useNavigate } from "react-router-dom"
import { ArrowLeft, ShieldCheck } from "lucide-react"

/**
 * Ícone minimalista da teia com aranha redesenhado na paleta editorial T.E.I.A.
 * (Dourado Envelhecido #C49A65 + Vinho Profundo #762F3D).
 */
export function EditorialSpiderWebIcon({ size = 28, className = "" }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      {/* Raios da teia em Dourado Envelhecido */}
      <path d="M14 2.5V14" stroke="#C49A65" strokeWidth="1.25" strokeLinecap="round" />
      <path d="M2.5 14H25.5" stroke="#C49A65" strokeWidth="1.25" strokeLinecap="round" />
      <path d="M5.8 5.8L22.2 22.2" stroke="#C49A65" strokeWidth="1.15" strokeLinecap="round" />
      <path d="M22.2 5.8L5.8 22.2" stroke="#C49A65" strokeWidth="1.15" strokeLinecap="round" />

      {/* Anéis concêntricos finos da teia */}
      <path
        d="M14 8.2L18.1 9.9L19.8 14L18.1 18.1L14 19.8L9.9 18.1L8.2 14L9.9 9.9Z"
        stroke="#C49A65"
        strokeWidth="1.15"
        strokeLinejoin="round"
      />
      <path
        d="M14 3.8L21.2 6.8L24.2 14L21.2 21.2L14 24.2L6.8 21.2L3.8 14L6.8 6.8Z"
        stroke="#C49A65"
        strokeWidth="1.15"
        strokeOpacity="0.72"
        strokeLinejoin="round"
      />

      {/* Fio e pequena aranha em Vinho Profundo */}
      <path
        d="M14 14V21.5"
        stroke="#762F3D"
        strokeWidth="1.25"
        strokeDasharray="1.8 1.8"
        strokeLinecap="round"
      />
      <circle cx="14" cy="22.8" r="2" fill="#762F3D" />
      <path
        d="M11.6 21.7L12.7 22.5M16.4 21.7L15.3 22.5M11.5 23.8L12.6 23.1M16.5 23.8L15.4 23.1"
        stroke="#762F3D"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
    </svg>
  )
}

function PanelWovenThreads() {
  return (
    <svg
      viewBox="0 0 460 720"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover opacity-55"
      preserveAspectRatio="xMidYMid slice"
    >
      <path d="M-20 96 C 120 44, 280 76, 480 184" stroke="#C49A65" strokeWidth="0.95" strokeOpacity="0.45" />
      <path d="M-30 250 C 135 168, 305 186, 490 314" stroke="#C49A65" strokeWidth="0.85" strokeOpacity="0.34" />
      <path d="M-10 492 C 155 410, 320 426, 485 538" stroke="#C49A65" strokeWidth="0.95" strokeOpacity="0.42" />
      <path d="M24 662 C 180 590, 324 596, 470 676" stroke="#C49A65" strokeWidth="0.8" strokeOpacity="0.3" />
      <path d="M88 -10 C 138 220, 146 470, 92 735" stroke="#C49A65" strokeWidth="0.85" strokeOpacity="0.28" />
      <path d="M352 -10 C 304 225, 302 472, 366 735" stroke="#C49A65" strokeWidth="0.85" strokeOpacity="0.26" />
      <path
        d="M16 178 Q 228 338 444 128"
        stroke="#C49A65"
        strokeWidth="0.75"
        strokeDasharray="3 6"
        strokeOpacity="0.32"
      />
      <circle cx="114" cy="112" r="2.8" fill="#C49A65" fillOpacity="0.65" />
      <circle cx="332" cy="198" r="2.6" fill="#C49A65" fillOpacity="0.58" />
      <circle cx="122" cy="454" r="3" fill="#C49A65" fillOpacity="0.6" />
      <circle cx="336" cy="512" r="2.5" fill="#C49A65" fillOpacity="0.55" />
    </svg>
  )
}

export const AUTH_INPUT_CLASS =
  "w-full bg-[#FFFDF8] border border-[#C49A65]/45 rounded-xl pl-10 pr-4 py-3 text-sm text-[#263C36] placeholder-[#7C8D87] focus:border-[#762F3D] focus:ring-2 focus:ring-[#762F3D]/15 outline-none transition-all"

export const AUTH_LABEL_CLASS =
  "block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#3F544D] mb-2"

export default function AuthEditorialShell({
  backTo = "/",
  backLabel = "Voltar ao início",
  asideEyebrow = "Universidade de Brasília · Educação Pública",
  asideTitle,
  asideSubtitle,
  asideHighlight,
  maxWidthClass = "max-w-[440px]",
  children,
}) {
  const navigate = useNavigate()

  return (
    <div className="min-h-screen bg-[#F3EFE5] text-[#263C36] font-sans-clean antialiased flex flex-col lg:flex-row selection:bg-[#762F3D]/15 selection:text-[#762F3D]">
      {/* ==================== PAINEL INSTITUCIONAL ESQUERDO (VERDE FLORESTA) ==================== */}
      <aside className="relative lg:w-[42%] xl:w-[40%] bg-[#263C36] text-[#F3EFE5] overflow-hidden flex flex-col justify-between px-7 py-9 sm:px-12 lg:px-12 xl:px-14 lg:py-12 border-b lg:border-b-0 lg:border-r border-[#C49A65]/30 shrink-0">
        <PanelWovenThreads />

        {/* Marca combinada: Brasão UnB + Ícone minimalista Teia/Aranha */}
        <div className="relative z-10 flex items-center justify-between gap-4">
          <Link to="/" className="inline-flex items-center gap-3 group">
            <div className="flex items-center -space-x-2">
              <div className="w-11 h-11 rounded-full bg-[#FAF7F0] border border-[#C49A65]/70 p-1.5 flex items-center justify-center shadow-sm relative z-10">
                <img
                  src="/unb.png"
                  alt="Brasão da Universidade de Brasília"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="w-11 h-11 rounded-full bg-[#FAF7F0] border border-[#C49A65]/70 flex items-center justify-center shadow-sm">
                <EditorialSpiderWebIcon size={25} />
              </div>
            </div>

            <div className="leading-tight pl-1">
              <span className="block font-editorial text-xl font-semibold tracking-wide text-[#F3EFE5] group-hover:text-[#E7CFA9] transition-colors">
                T.E.I.A.
              </span>
              <span className="block text-[10.5px] tracking-[0.06em] text-[#D7D2C6]">
                Tecendo a Educação com Inteligência Artificial
              </span>
            </div>
          </Link>
        </div>

        {/* Mensagem Editorial Central */}
        <div className="relative z-10 my-8 lg:my-auto py-2 lg:py-10 space-y-5 max-w-md">
          <div className="inline-flex items-center gap-2.5 text-[11px] font-medium uppercase tracking-[0.16em] text-[#C49A65]">
            <span className="w-7 h-px bg-[#C49A65]" aria-hidden="true" />
            <span>{asideEyebrow}</span>
          </div>

          <h1 className="font-editorial text-2xl sm:text-3xl lg:text-[2.15rem] font-medium leading-[1.2] text-[#F3EFE5]">
            {asideTitle}
          </h1>

          {asideSubtitle && (
            <p className="text-sm sm:text-[15px] leading-relaxed text-[#D7D2C6]/90">
              {asideSubtitle}
            </p>
          )}

          {asideHighlight && (
            <div className="hidden lg:block pt-5 mt-5 border-t border-[#C49A65]/25">
              <p className="font-editorial italic text-sm text-[#E5DEC9] leading-relaxed">
                {asideHighlight}
              </p>
            </div>
          )}
        </div>

        {/* Rodapé institucional do painel */}
        <div className="relative z-10 hidden lg:flex items-center justify-between gap-4 pt-6 border-t border-[#C49A65]/25 text-[11px] text-[#C9C4B6]">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck size={14} className="text-[#C49A65]" />
            Acesso público · Conformidade LGPD
          </span>
          <span>UnB · Brasília, DF</span>
        </div>
      </aside>

      {/* ==================== ÁREA DO FORMULÁRIO (AREIA + PAPEL MARFIM) ==================== */}
      <main className="flex-1 flex flex-col justify-between px-5 py-8 sm:px-8 sm:py-12 lg:px-14">
        <div className={`w-full ${maxWidthClass} mx-auto my-auto`}>
          <button
            type="button"
            onClick={() => navigate(backTo)}
            className="inline-flex items-center gap-2 text-xs font-medium uppercase tracking-[0.14em] text-[#4C625B] hover:text-[#762F3D] mb-6 transition-colors bg-transparent border-none cursor-pointer"
          >
            <ArrowLeft size={15} /> {backLabel}
          </button>

          <div className="bg-[#FAF7F0] border border-[#C49A65]/45 rounded-2xl shadow-[0_18px_45px_-28px_rgba(38,60,54,0.28)] p-7 sm:p-9 md:p-10">
            {children}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[11px] text-[#5B6F69]">
            <Link to="/termos" className="hover:text-[#762F3D] transition-colors">
              Termos de Uso
            </Link>
            <span aria-hidden="true" className="text-[#C49A65]">·</span>
            <Link to="/privacidade" className="hover:text-[#762F3D] transition-colors">
              Privacidade
            </Link>
            <span aria-hidden="true" className="text-[#C49A65]">·</span>
            <Link to="/retencao" className="hover:text-[#762F3D] transition-colors">
              Retenção LGPD
            </Link>
          </div>
        </div>
      </main>
    </div>
  )
}

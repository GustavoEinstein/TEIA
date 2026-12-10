import React from "react"
import { Link, useNavigate } from "react-router-dom"
import { ArrowLeft } from "lucide-react"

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

function CenteredWovenBackdrop() {
  return (
    <svg
      viewBox="0 0 1200 800"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="pointer-events-none select-none fixed inset-0 w-full h-full opacity-75"
      preserveAspectRatio="xMidYMid slice"
    >
      <path d="M-40 120 C 310 40, 820 55, 1240 210" stroke="#C49A65" strokeWidth="0.95" strokeOpacity="0.4" />
      <path d="M-60 660 C 340 530, 860 555, 1260 695" stroke="#C49A65" strokeWidth="0.9" strokeOpacity="0.38" />
      <path d="M180 -30 C 230 260, 220 540, 150 840" stroke="#762F3D" strokeWidth="0.85" strokeOpacity="0.2" />
      <path d="M1020 -30 C 970 260, 980 540, 1050 840" stroke="#762F3D" strokeWidth="0.85" strokeOpacity="0.2" />
      <path
        d="M80 720 Q 600 410 1120 110"
        stroke="#C49A65"
        strokeWidth="0.8"
        strokeDasharray="3 6"
        strokeOpacity="0.35"
      />
      <circle cx="206" cy="112" r="3" fill="#C49A65" fillOpacity="0.6" />
      <circle cx="994" cy="176" r="2.8" fill="#762F3D" fillOpacity="0.45" />
      <circle cx="192" cy="602" r="2.8" fill="#762F3D" fillOpacity="0.45" />
      <circle cx="1012" cy="616" r="3.2" fill="#C49A65" fillOpacity="0.6" />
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
  maxWidthClass = "max-w-[440px]",
  children,
}) {
  const navigate = useNavigate()

  return (
    <div className="min-h-screen bg-[#F3EFE5] text-[#263C36] font-sans-clean antialiased relative overflow-hidden flex flex-col justify-center items-center px-5 py-10 sm:px-8 sm:py-14 selection:bg-[#762F3D]/15 selection:text-[#762F3D]">
      <CenteredWovenBackdrop />

      <div className={`relative z-10 w-full ${maxWidthClass}`}>
        <div className="flex items-center justify-between gap-4 mb-5">
          <button
            type="button"
            onClick={() => navigate(backTo)}
            className="inline-flex items-center gap-2 text-xs font-medium uppercase tracking-[0.14em] text-[#4C625B] hover:text-[#762F3D] transition-colors bg-transparent border-none cursor-pointer"
          >
            <ArrowLeft size={15} /> {backLabel}
          </button>
          <span className="text-[11px] font-medium tracking-[0.12em] uppercase text-[#6D7E78]">
            UnB · Educação Pública
          </span>
        </div>

        <div className="bg-[#FAF7F0] border border-[#C49A65]/50 rounded-2xl shadow-[0_20px_50px_-30px_rgba(38,60,54,0.3)] p-7 sm:p-9 md:p-10">
          {/* Cabeçalho da marca unificado: Brasão UnB + Ícone minimalista Teia/Aranha */}
          <div className="flex flex-col items-center text-center pb-6 mb-7 border-b border-[#C49A65]/30">
            <Link to="/" className="inline-flex items-center -space-x-2 mb-3 group" aria-label="Ir para a página inicial do T.E.I.A.">
              <div className="w-11 h-11 rounded-full bg-[#F3EFE5] border border-[#C49A65]/65 p-1.5 flex items-center justify-center shadow-xs relative z-10">
                <img
                  src="/unb.png"
                  alt="Brasão da Universidade de Brasília"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="w-11 h-11 rounded-full bg-[#F3EFE5] border border-[#C49A65]/65 flex items-center justify-center shadow-xs">
                <EditorialSpiderWebIcon size={25} />
              </div>
            </Link>
            <Link
              to="/"
              className="font-editorial text-2xl font-semibold tracking-wide text-[#263C36] hover:text-[#762F3D] transition-colors"
            >
              T.E.I.A.
            </Link>
            <p className="text-xs text-[#546862] mt-0.5">
              Tecendo a Educação com Inteligência Artificial
            </p>
          </div>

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
    </div>
  )
}

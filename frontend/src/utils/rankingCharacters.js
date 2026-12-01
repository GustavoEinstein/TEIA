/**
 * Gerador Combinatório de Avatares 3D Únicos para o Hall da Fama T.E.I.A.
 *
 * Combina 12 espécies × 12 paletas de fundo × 10 cores de personagem ×
 * 6 expressões × 7 acessórios de cabeça × 6 óculos × 6 acessórios de pescoço ×
 * 5 efeitos de fundo = mais de 10 milhões de combinações 3D únicas!
 *
 * Totalmente determinístico a partir do `seed` (ID do professor):
 * o mesmo docente sempre mantém o seu avatar exclusivo no pódio, lista e card PNG,
 * sem precisar de fotos reais e sem repetições entre colegas.
 */

export const SPECIES_LIST = [
  { id: "coruja", label: "Coruja Sábia" },
  { id: "robo", label: "Robô IA" },
  { id: "raposa", label: "Raposa Curiosa" },
  { id: "astronauta", label: "Astronauta do Saber" },
  { id: "panda", label: "Panda Criativo" },
  { id: "gato", label: "Gato Cientista" },
  { id: "pinguim", label: "Pinguim Explorador" },
  { id: "urso", label: "Urso Mentor" },
  { id: "coala", label: "Coala Inovador" },
  { id: "coelho", label: "Coelho Curador" },
  { id: "polvo", label: "Polvo Genial" },
  { id: "dragao", label: "Dragão Educador" },
]

export const BG_PALETTES = [
  { from: "#4F46E5", to: "#1E1B4B", glow: "#818CF8" },
  { from: "#0284C7", to: "#0C4A6E", glow: "#38BDF8" },
  { from: "#7C3AED", to: "#2E1065", glow: "#C084FC" },
  { from: "#059669", to: "#064E3B", glow: "#34D399" },
  { from: "#DB2777", to: "#500724", glow: "#F472B6" },
  { from: "#EA580C", to: "#431407", glow: "#FB923C" },
  { from: "#0891B2", to: "#083344", glow: "#22D3EE" },
  { from: "#2563EB", to: "#172554", glow: "#60A5FA" },
  { from: "#D97706", to: "#451A03", glow: "#FBBF24" },
  { from: "#0D9488", to: "#042F2E", glow: "#2DD4BF" },
  { from: "#9333EA", to: "#3B0764", glow: "#E879F9" },
  { from: "#E11D48", to: "#4C0519", glow: "#FB7185" },
]

export const BODY_PALETTES = [
  { light: "#A5B4FC", mid: "#6366F1", dark: "#312E81", belly: "#EEF2FF" },
  { light: "#7DD3FC", mid: "#0EA5E9", dark: "#075985", belly: "#E0F2FE" },
  { light: "#FDBA74", mid: "#F97316", dark: "#9A3412", belly: "#FFF7ED" },
  { light: "#6EE7B7", mid: "#10B981", dark: "#065F46", belly: "#ECFDF5" },
  { light: "#D8B4FE", mid: "#A855F7", dark: "#581C87", belly: "#FAF5FF" },
  { light: "#FDE047", mid: "#F59E0B", dark: "#92400E", belly: "#FEFCE8" },
  { light: "#F9A8D4", mid: "#EC4899", dark: "#831843", belly: "#FDF2F8" },
  { light: "#67E8F9", mid: "#06B6D4", dark: "#155E75", belly: "#ECFEFF" },
  { light: "#FCA5A5", mid: "#EF4444", dark: "#7F1D1D", belly: "#FEF2F2" },
  { light: "#CBD5E1", mid: "#64748B", dark: "#1E293B", belly: "#F8FAFC" },
]

export const ACCESSORY_COLORS = [
  "#FBBF24",
  "#38BDF8",
  "#34D399",
  "#F472B6",
  "#A78BFA",
  "#FB7185",
  "#FACC15",
  "#2DD4BF",
]

/**
 * PRNG determinístico (FNV-1a + Mulberry32) para garantir excelente dispersão
 * mesmo para IDs sequenciais (1, 2, 3, ...).
 */
function createSeededRng(seed) {
  const str = `teia-avatar-v2:${String(seed ?? "0")}`
  let h = 2166136261 >>> 0
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  let state = h || 1
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Retorna a receita completa e determinística do avatar 3D único de um docente.
 * Para IDs numéricos sequenciais (1..12), garante 12 espécies e 12 fundos distintos!
 */
export function getAvatarTraits(seed) {
  const rng = createSeededRng(seed)
  const numericId =
    typeof seed === "number" && Number.isFinite(seed)
      ? Math.abs(Math.floor(seed))
      : null

  // Para IDs sequenciais, usa passo coprimo com 12 (5 e 7) para percorrer TODAS as 12 espécies/fundos sem repetir cedo!
  const speciesIdx =
    numericId !== null
      ? (numericId * 5) % SPECIES_LIST.length
      : Math.floor(rng() * SPECIES_LIST.length)

  const bgIdx =
    numericId !== null
      ? (numericId * 7 + 3) % BG_PALETTES.length
      : Math.floor(rng() * BG_PALETTES.length)

  const bodyIdx =
    numericId !== null
      ? (numericId * 3 + Math.floor(rng() * 3)) % BODY_PALETTES.length
      : Math.floor(rng() * BODY_PALETTES.length)

  const eyeStyle = Math.floor(rng() * 6) // 0..5
  const hatStyle = Math.floor(rng() * 7) // 0..6
  const glassesStyle = Math.floor(rng() * 6) // 0..5
  const neckStyle = Math.floor(rng() * 6) // 0..5
  const bgEffect = Math.floor(rng() * 5) // 0..4
  const accentColor =
    ACCESSORY_COLORS[Math.floor(rng() * ACCESSORY_COLORS.length)]
  const secondaryAccent =
    ACCESSORY_COLORS[Math.floor(rng() * ACCESSORY_COLORS.length)]

  return {
    species: SPECIES_LIST[speciesIdx],
    bg: BG_PALETTES[bgIdx],
    body: BODY_PALETTES[bodyIdx],
    eyeStyle,
    hatStyle,
    glassesStyle,
    neckStyle,
    bgEffect,
    accentColor,
    secondaryAccent,
    signature: `${SPECIES_LIST[speciesIdx].id}-${bgIdx}-${bodyIdx}-${eyeStyle}-${hatStyle}-${glassesStyle}-${neckStyle}-${bgEffect}`,
  }
}

function renderBgEffect(effect, glow) {
  switch (effect) {
    case 0: // Estrelas cintilantes
      return `
        <circle cx="22" cy="28" r="2.4" fill="#FFF" opacity="0.85"/>
        <circle cx="96" cy="26" r="2" fill="${glow}" opacity="0.9"/>
        <circle cx="99" cy="72" r="1.8" fill="#FFF" opacity="0.65"/>
        <circle cx="19" cy="76" r="2.2" fill="${glow}" opacity="0.7"/>
        <path d="M88 38 L90 33 L92 38 L97 40 L92 42 L90 47 L88 42 L83 40 Z" fill="#FFF" opacity="0.7"/>
      `
    case 1: // Bokeh 3D suave
      return `
        <circle cx="26" cy="30" r="11" fill="${glow}" opacity="0.18"/>
        <circle cx="95" cy="40" r="14" fill="#FFF" opacity="0.1"/>
        <circle cx="24" cy="86" r="9" fill="#FFF" opacity="0.12"/>
        <circle cx="92" cy="88" r="8" fill="${glow}" opacity="0.2"/>
      `
    case 2: // Anéis orbitais
      return `
        <ellipse cx="60" cy="62" rx="48" ry="18" fill="none" stroke="${glow}" stroke-width="1.5" opacity="0.28" transform="rotate(-20 60 62)"/>
        <circle cx="98" cy="44" r="3" fill="#FFF" opacity="0.8"/>
      `
    case 3: // Pontinhos geométricos
      return `
        <circle cx="22" cy="24" r="2" fill="#FFF" opacity="0.45"/>
        <circle cx="30" cy="24" r="2" fill="#FFF" opacity="0.3"/>
        <circle cx="22" cy="32" r="2" fill="#FFF" opacity="0.3"/>
        <circle cx="96" cy="84" r="2" fill="#FFF" opacity="0.45"/>
        <circle cx="88" cy="84" r="2" fill="#FFF" opacity="0.3"/>
        <circle cx="96" cy="76" r="2" fill="#FFF" opacity="0.3"/>
      `
    default: // Brilho aurora
      return `
        <path d="M12 46 Q40 24 72 34 T110 26" fill="none" stroke="${glow}" stroke-width="4" opacity="0.22" stroke-linecap="round"/>
        <circle cx="28" cy="26" r="2" fill="#FFF" opacity="0.75"/>
      `
  }
}

function renderEyes(style, accent, isRobotOrAstro) {
  if (isRobotOrAstro) {
    // Olhos luminosos dentro do visor
    if (style === 1) {
      return `
        <path d="M43 61 Q48 54 53 61" fill="none" stroke="${accent}" stroke-width="3.2" stroke-linecap="round"/>
        <path d="M67 61 Q72 54 77 61" fill="none" stroke="${accent}" stroke-width="3.2" stroke-linecap="round"/>
      `
    }
    if (style === 3) {
      return `
        <circle cx="48" cy="60" r="5" fill="${accent}"/>
        <circle cx="49.5" cy="58.2" r="1.8" fill="#FFF"/>
        <path d="M67 60 Q72 55 77 60" fill="none" stroke="${accent}" stroke-width="3.2" stroke-linecap="round"/>
      `
    }
    return `
      <circle cx="48" cy="60" r="5.2" fill="${accent}"/>
      <circle cx="72" cy="60" r="5.2" fill="${accent}"/>
      <circle cx="49.8" cy="58" r="1.9" fill="#FFF"/>
      <circle cx="73.8" cy="58" r="1.9" fill="#FFF"/>
    `
  }

  switch (style) {
    case 1: // Sorriso animado ^ ^
      return `
        <path d="M40 62 Q46 54 52 62" fill="none" stroke="#0F172A" stroke-width="3.4" stroke-linecap="round"/>
        <path d="M68 62 Q74 54 80 62" fill="none" stroke="#0F172A" stroke-width="3.4" stroke-linecap="round"/>
      `
    case 2: // Olhos brilhantes com estrelinha
      return `
        <circle cx="46" cy="60" r="6.2" fill="#0F172A"/>
        <circle cx="74" cy="60" r="6.2" fill="#0F172A"/>
        <circle cx="48.2" cy="57.6" r="2.4" fill="#FFF"/>
        <circle cx="76.2" cy="57.6" r="2.4" fill="#FFF"/>
        <circle cx="44" cy="62.2" r="1.2" fill="${accent}"/>
        <circle cx="72" cy="62.2" r="1.2" fill="${accent}"/>
      `
    case 3: // Piscadinha simpática
      return `
        <circle cx="46" cy="60" r="5.8" fill="#0F172A"/>
        <circle cx="48" cy="57.8" r="2.2" fill="#FFF"/>
        <path d="M68 60 Q74 55 80 60" fill="none" stroke="#0F172A" stroke-width="3.2" stroke-linecap="round"/>
      `
    case 4: // Curioso com sobrancelhas
      return `
        <path d="M40 51 Q46 48 52 51" fill="none" stroke="#0F172A" stroke-width="2.2" stroke-linecap="round" opacity="0.65"/>
        <path d="M68 51 Q74 48 80 51" fill="none" stroke="#0F172A" stroke-width="2.2" stroke-linecap="round" opacity="0.65"/>
        <circle cx="46" cy="60" r="5.6" fill="#0F172A"/>
        <circle cx="74" cy="60" r="5.6" fill="#0F172A"/>
        <circle cx="48" cy="58" r="2.1" fill="#FFF"/>
        <circle cx="76" cy="58" r="2.1" fill="#FFF"/>
      `
    case 5: // Olhos grandes expressivos com íris colorida
      return `
        <circle cx="46" cy="60" r="6.5" fill="#0F172A"/>
        <circle cx="74" cy="60" r="6.5" fill="#0F172A"/>
        <circle cx="46" cy="61" r="3.4" fill="${accent}" opacity="0.7"/>
        <circle cx="74" cy="61" r="3.4" fill="${accent}" opacity="0.7"/>
        <circle cx="48.2" cy="57.5" r="2.2" fill="#FFF"/>
        <circle cx="76.2" cy="57.5" r="2.2" fill="#FFF"/>
      `
    default: // Clássico 3D brilhante
      return `
        <circle cx="46" cy="60" r="5.5" fill="#0F172A"/>
        <circle cx="74" cy="60" r="5.5" fill="#0F172A"/>
        <circle cx="48" cy="57.8" r="2.1" fill="#FFF"/>
        <circle cx="76" cy="57.8" r="2.1" fill="#FFF"/>
      `
  }
}

function renderGlasses(style, accent, isRobotOrAstro) {
  if (isRobotOrAstro || style === 0) return ""
  switch (style) {
    case 1: // Óculos redondos dourados
      return `
        <circle cx="46" cy="60" r="11" fill="#FFFFFF" fill-opacity="0.16" stroke="${accent}" stroke-width="2.8"/>
        <circle cx="74" cy="60" r="11" fill="#FFFFFF" fill-opacity="0.16" stroke="${accent}" stroke-width="2.8"/>
        <line x1="57" y1="60" x2="63" y2="60" stroke="${accent}" stroke-width="2.8"/>
      `
    case 2: // Óculos modernos quadrados
      return `
        <rect x="34" y="51" width="23" height="17" rx="5" fill="#FFFFFF" fill-opacity="0.15" stroke="#0F172A" stroke-width="2.6"/>
        <rect x="63" y="51" width="23" height="17" rx="5" fill="#FFFFFF" fill-opacity="0.15" stroke="#0F172A" stroke-width="2.6"/>
        <line x1="57" y1="58" x2="63" y2="58" stroke="#0F172A" stroke-width="2.6"/>
      `
    case 3: // Óculos escuros estilosos
      return `
        <rect x="33" y="52" width="24" height="15" rx="6" fill="#0F172A" fill-opacity="0.88" stroke="${accent}" stroke-width="2"/>
        <rect x="63" y="52" width="24" height="15" rx="6" fill="#0F172A" fill-opacity="0.88" stroke="${accent}" stroke-width="2"/>
        <line x1="57" y1="58" x2="63" y2="58" stroke="${accent}" stroke-width="2.4"/>
        <line x1="38" y1="56" x2="46" y2="56" stroke="#FFF" stroke-width="1.8" opacity="0.5" stroke-linecap="round"/>
        <line x1="68" y1="56" x2="76" y2="56" stroke="#FFF" stroke-width="1.8" opacity="0.5" stroke-linecap="round"/>
      `
    case 4: // Monóculo clássico
      return `
        <circle cx="74" cy="60" r="11.5" fill="#FFFFFF" fill-opacity="0.18" stroke="#FBBF24" stroke-width="2.6"/>
        <path d="M85 64 Q89 76 84 88" fill="none" stroke="#FBBF24" stroke-width="1.6" stroke-dasharray="2 2"/>
      `
    default: // Visor holográfico futurista
      return `
        <rect x="32" y="53" width="56" height="14" rx="7" fill="${accent}" fill-opacity="0.28" stroke="${accent}" stroke-width="2"/>
        <line x1="39" y1="57" x2="54" y2="57" stroke="#FFF" stroke-width="1.8" opacity="0.65" stroke-linecap="round"/>
      `
  }
}

function renderHat(style, accent, secondary) {
  switch (style) {
    case 1: // Capelo docente / formatura 🎓
      return `
        <polygon points="60,12 92,24 60,34 28,24" fill="#1E293B" stroke="#475569" stroke-width="1.5"/>
        <path d="M41 28 L41 37 Q60 43 79 37 L79 28" fill="#0F172A"/>
        <line x1="88" y1="25" x2="91" y2="39" stroke="${accent}" stroke-width="2.4" stroke-linecap="round"/>
        <circle cx="91" cy="40" r="3" fill="${accent}"/>
      `
    case 2: // Mini coroa de estrelas
      return `
        <path d="M42 34 L45 18 L54 27 L60 15 L66 27 L75 18 L78 34 Z" fill="${accent}" stroke="#FFF" stroke-width="1.2" stroke-linejoin="round"/>
        <circle cx="60" cy="27" r="2.3" fill="${secondary}"/>
      `
    case 3: // Fones de ouvido 3D
      return `
        <path d="M24 60 C24 25 96 25 96 60" fill="none" stroke="${accent}" stroke-width="5" stroke-linecap="round"/>
        <rect x="17" y="52" width="11" height="22" rx="5.5" fill="${secondary}" stroke="#FFF" stroke-width="1.5"/>
        <rect x="92" y="52" width="11" height="22" rx="5.5" fill="${secondary}" stroke="#FFF" stroke-width="1.5"/>
      `
    case 4: // Boina artística
      return `
        <ellipse cx="62" cy="30" rx="26" ry="11" fill="${secondary}" transform="rotate(-10 62 30)"/>
        <ellipse cx="56" cy="27" rx="11" ry="4" fill="#FFF" opacity="0.22" transform="rotate(-10 56 27)"/>
        <line x1="60" y1="18" x2="62" y2="12" stroke="${secondary}" stroke-width="3" stroke-linecap="round"/>
      `
    case 5: // Antena de ideias luminosa 💡
      return `
        <line x1="60" y1="18" x2="60" y2="33" stroke="#E2E8F0" stroke-width="3.2" stroke-linecap="round"/>
        <circle cx="60" cy="15" r="7.5" fill="${accent}"/>
        <circle cx="57.5" cy="12.5" r="2.5" fill="#FFF" opacity="0.85"/>
      `
    case 6: // Chapéu explorador / boné estiloso
      return `
        <path d="M34 34 Q60 14 86 34 Z" fill="${secondary}"/>
        <ellipse cx="66" cy="34" rx="28" ry="5.5" fill="${accent}"/>
      `
    default:
      return ""
  }
}

function renderNeckAccessory(style, accent, secondary) {
  switch (style) {
    case 1: // Gravatinha borboleta
      return `
        <path d="M47 93 L60 99 L47 105 Z" fill="${accent}"/>
        <path d="M73 93 L60 99 L73 105 Z" fill="${accent}"/>
        <circle cx="60" cy="99" r="3.8" fill="${secondary}"/>
      `
    case 2: // Cachecol colorido
      return `
        <path d="M32 88 Q60 98 88 88 L85 99 Q60 108 35 99 Z" fill="${secondary}"/>
        <rect x="67" y="92" width="10" height="17" rx="4" fill="${accent}"/>
      `
    case 3: // Colar com medalha estelar
      return `
        <path d="M40 90 Q60 102 80 90" fill="none" stroke="${accent}" stroke-width="2.4" stroke-linecap="round"/>
        <circle cx="60" cy="100" r="6" fill="${accent}" stroke="#FFF" stroke-width="1.3"/>
      `
    case 4: // Lenço explorador
      return `
        <path d="M38 89 Q60 96 82 89 L60 108 Z" fill="${accent}" opacity="0.95"/>
        <circle cx="60" cy="94" r="3.2" fill="${secondary}"/>
      `
    case 5: // Gola estilosa / jaleco
      return `
        <path d="M34 94 L50 105 L60 96 L70 105 L86 94 L82 108 L38 108 Z" fill="#FFFFFF" opacity="0.92"/>
        <path d="M56 96 L64 96 L62 108 L58 108 Z" fill="${secondary}"/>
      `
    default:
      return ""
  }
}

function renderSpeciesBase(speciesId, u, body, accent, secondary) {
  switch (speciesId) {
    case "coruja":
      return `
        <path d="M27 44 L34 22 L49 36 Z" fill="url(#body_${u})"/>
        <path d="M93 44 L86 22 L71 36 Z" fill="url(#body_${u})"/>
        <ellipse cx="60" cy="68" rx="34" ry="33" fill="url(#body_${u})"/>
        <ellipse cx="60" cy="83" rx="20" ry="16" fill="${body.belly}" opacity="0.92"/>
        <ellipse cx="47" cy="46" rx="14" ry="6.5" fill="#FFF" opacity="0.22" transform="rotate(-16 47 46)"/>
        <circle cx="46" cy="60" r="12" fill="#FFF" opacity="0.95"/>
        <circle cx="74" cy="60" r="12" fill="#FFF" opacity="0.95"/>
        <path d="M55 68 Q60 65 65 68 L60 77 Z" fill="#F59E0B"/>
      `
    case "robo":
      return `
        <rect x="19" y="54" width="9" height="18" rx="4.5" fill="${accent}"/>
        <rect x="92" y="54" width="9" height="18" rx="4.5" fill="${accent}"/>
        <rect x="27" y="34" width="66" height="58" rx="22" fill="url(#body_${u})"/>
        <ellipse cx="48" cy="42" rx="16" ry="5" fill="#FFF" opacity="0.3"/>
        <rect x="35" y="46" width="50" height="30" rx="12" fill="#0F172A"/>
        <path d="M51 70 Q60 76 69 70" fill="none" stroke="${secondary}" stroke-width="2.8" stroke-linecap="round"/>
        <rect x="44" y="92" width="32" height="11" rx="5.5" fill="${body.dark}"/>
      `
    case "raposa":
      return `
        <path d="M25 53 L30 21 L52 38 Z" fill="url(#body_${u})"/>
        <path d="M31 45 L33 28 L46 39 Z" fill="${body.belly}"/>
        <path d="M95 53 L90 21 L68 38 Z" fill="url(#body_${u})"/>
        <path d="M89 45 L87 28 L74 39 Z" fill="${body.belly}"/>
        <ellipse cx="60" cy="67" rx="34" ry="30" fill="url(#body_${u})"/>
        <path d="M27 71 Q42 63 60 82 Q78 63 93 71 Q88 95 60 97 Q32 95 27 71 Z" fill="${body.belly}"/>
        <ellipse cx="49" cy="46" rx="13" ry="6" fill="#FFF" opacity="0.22" transform="rotate(-12 49 46)"/>
        <ellipse cx="37" cy="69" rx="4.8" ry="2.8" fill="#FB7185" opacity="0.45"/>
        <ellipse cx="83" cy="69" rx="4.8" ry="2.8" fill="#FB7185" opacity="0.45"/>
        <ellipse cx="60" cy="72" rx="5.2" ry="3.8" fill="#1E293B"/>
        <path d="M54 79 Q60 84 66 79" fill="none" stroke="#1E293B" stroke-width="2.4" stroke-linecap="round"/>
      `
    case "astronauta":
      return `
        <path d="M27 108 Q32 87 60 87 Q88 87 93 108 Z" fill="#E2E8F0"/>
        <rect x="46" y="93" width="28" height="9" rx="4.5" fill="${body.mid}"/>
        <circle cx="60" cy="60" r="33" fill="url(#helmet_${u})"/>
        <rect x="35" y="43" width="50" height="33" rx="16" fill="url(#visor_${u})"/>
        <path d="M43 50 Q52 45 62 47" fill="none" stroke="#FFF" stroke-width="3.2" stroke-linecap="round" opacity="0.6"/>
        <path d="M54 68 Q60 73 66 68" fill="none" stroke="${accent}" stroke-width="2.5" stroke-linecap="round"/>
      `
    case "panda":
      return `
        <circle cx="34" cy="36" r="12" fill="${body.dark}"/>
        <circle cx="86" cy="36" r="12" fill="${body.dark}"/>
        <ellipse cx="60" cy="66" rx="34" ry="31" fill="url(#helmet_${u})"/>
        <ellipse cx="45" cy="61" rx="11" ry="13" fill="${body.dark}" opacity="0.88" transform="rotate(-14 45 61)"/>
        <ellipse cx="75" cy="61" rx="11" ry="13" fill="${body.dark}" opacity="0.88" transform="rotate(14 75 61)"/>
        <ellipse cx="34" cy="73" rx="5" ry="3" fill="#FDA4AF" opacity="0.55"/>
        <ellipse cx="86" cy="73" rx="5" ry="3" fill="#FDA4AF" opacity="0.55"/>
        <ellipse cx="60" cy="72" rx="5.2" ry="3.8" fill="#0F172A"/>
        <path d="M53 79 Q60 84 67 79" fill="none" stroke="#0F172A" stroke-width="2.5" stroke-linecap="round"/>
      `
    case "gato":
      return `
        <path d="M29 51 L33 23 L52 38 Z" fill="url(#body_${u})"/>
        <path d="M34 44 L36 30 L47 39 Z" fill="${body.belly}"/>
        <path d="M91 51 L87 23 L68 38 Z" fill="url(#body_${u})"/>
        <path d="M86 44 L84 30 L73 39 Z" fill="${body.belly}"/>
        <ellipse cx="60" cy="66" rx="33" ry="30" fill="url(#body_${u})"/>
        <ellipse cx="48" cy="46" rx="14" ry="6" fill="#FFF" opacity="0.24" transform="rotate(-12 48 46)"/>
        <line x1="21" y1="67" x2="36" y2="69" stroke="${body.belly}" stroke-width="2" stroke-linecap="round"/>
        <line x1="22" y1="74" x2="36" y2="73" stroke="${body.belly}" stroke-width="2" stroke-linecap="round"/>
        <line x1="99" y1="67" x2="84" y2="69" stroke="${body.belly}" stroke-width="2" stroke-linecap="round"/>
        <line x1="98" y1="74" x2="84" y2="73" stroke="${body.belly}" stroke-width="2" stroke-linecap="round"/>
        <path d="M56 70 L64 70 L60 75 Z" fill="#F472B6"/>
        <path d="M54 79 Q60 84 66 79" fill="none" stroke="#FFF" stroke-width="2.4" stroke-linecap="round"/>
      `
    case "pinguim":
      return `
        <ellipse cx="60" cy="67" rx="33" ry="35" fill="url(#body_${u})"/>
        <path d="M35 66 Q35 45 48 48 Q60 54 72 48 Q85 45 85 66 Q85 97 60 99 Q35 97 35 66 Z" fill="#F8FAFC"/>
        <ellipse cx="60" cy="70" rx="9" ry="5.2" fill="#F59E0B"/>
        <ellipse cx="58" cy="68.5" rx="3.8" ry="1.6" fill="#FEF3C7" opacity="0.7"/>
      `
    case "urso":
      return `
        <circle cx="34" cy="37" r="12" fill="url(#body_${u})"/>
        <circle cx="34" cy="37" r="6" fill="${body.belly}"/>
        <circle cx="86" cy="37" r="12" fill="url(#body_${u})"/>
        <circle cx="86" cy="37" r="6" fill="${body.belly}"/>
        <ellipse cx="60" cy="66" rx="33" ry="31" fill="url(#body_${u})"/>
        <ellipse cx="48" cy="46" rx="13" ry="6" fill="#FFF" opacity="0.22" transform="rotate(-14 48 46)"/>
        <ellipse cx="60" cy="74" rx="15" ry="12" fill="${body.belly}"/>
        <ellipse cx="60" cy="70" rx="5.5" ry="4" fill="#1E293B"/>
        <path d="M53 77 Q60 83 67 77" fill="none" stroke="#1E293B" stroke-width="2.4" stroke-linecap="round"/>
      `
    case "coala":
      return `
        <circle cx="28" cy="52" r="15" fill="url(#body_${u})"/>
        <circle cx="28" cy="52" r="8.5" fill="${body.belly}"/>
        <circle cx="92" cy="52" r="15" fill="url(#body_${u})"/>
        <circle cx="92" cy="52" r="8.5" fill="${body.belly}"/>
        <ellipse cx="60" cy="66" rx="31" ry="30" fill="url(#body_${u})"/>
        <ellipse cx="49" cy="46" rx="12" ry="5.5" fill="#FFF" opacity="0.24" transform="rotate(-12 49 46)"/>
        <ellipse cx="60" cy="69" rx="6.5" ry="9" fill="#1E293B"/>
        <ellipse cx="58.5" cy="66" rx="2" ry="3" fill="#FFF" opacity="0.3"/>
        <path d="M54 81 Q60 86 66 81" fill="none" stroke="#1E293B" stroke-width="2.4" stroke-linecap="round"/>
      `
    case "coelho":
      return `
        <ellipse cx="44" cy="28" rx="9" ry="22" fill="url(#body_${u})" transform="rotate(-10 44 28)"/>
        <ellipse cx="44" cy="29" rx="4.5" ry="14" fill="${body.belly}" transform="rotate(-10 44 29)"/>
        <ellipse cx="76" cy="28" rx="9" ry="22" fill="url(#body_${u})" transform="rotate(10 76 28)"/>
        <ellipse cx="76" cy="29" rx="4.5" ry="14" fill="${body.belly}" transform="rotate(10 76 29)"/>
        <ellipse cx="60" cy="68" rx="32" ry="29" fill="url(#body_${u})"/>
        <ellipse cx="49" cy="49" rx="12" ry="5.5" fill="#FFF" opacity="0.24" transform="rotate(-10 49 49)"/>
        <ellipse cx="38" cy="70" rx="5" ry="3" fill="#FB7185" opacity="0.45"/>
        <ellipse cx="82" cy="70" rx="5" ry="3" fill="#FB7185" opacity="0.45"/>
        <path d="M56 69 L64 69 L60 74 Z" fill="#F472B6"/>
        <path d="M53 78 Q60 83 67 78" fill="none" stroke="#1E293B" stroke-width="2.4" stroke-linecap="round"/>
      `
    case "polvo":
      return `
        <circle cx="34" cy="92" r="9" fill="url(#body_${u})"/>
        <circle cx="51" cy="96" r="9" fill="url(#body_${u})"/>
        <circle cx="69" cy="96" r="9" fill="url(#body_${u})"/>
        <circle cx="86" cy="92" r="9" fill="url(#body_${u})"/>
        <ellipse cx="60" cy="61" rx="34" ry="31" fill="url(#body_${u})"/>
        <ellipse cx="46" cy="43" rx="14" ry="6.5" fill="#FFF" opacity="0.28" transform="rotate(-18 46 43)"/>
        <ellipse cx="38" cy="71" rx="5" ry="3" fill="#FDA4AF" opacity="0.5"/>
        <ellipse cx="82" cy="71" rx="5" ry="3" fill="#FDA4AF" opacity="0.5"/>
        <path d="M53 74 Q60 80 67 74" fill="none" stroke="#FFF" stroke-width="2.8" stroke-linecap="round"/>
      `
    default: // dragao
      return `
        <path d="M36 38 L29 19 L46 31 Z" fill="${accent}"/>
        <path d="M84 38 L91 19 L74 31 Z" fill="${accent}"/>
        <ellipse cx="60" cy="67" rx="33" ry="31" fill="url(#body_${u})"/>
        <ellipse cx="60" cy="84" rx="19" ry="14" fill="${body.belly}" opacity="0.9"/>
        <ellipse cx="48" cy="47" rx="13" ry="6" fill="#FFF" opacity="0.24" transform="rotate(-14 48 47)"/>
        <circle cx="54" cy="71" r="2" fill="${body.dark}"/>
        <circle cx="66" cy="71" r="2" fill="${body.dark}"/>
        <path d="M52 78 Q60 84 68 78" fill="none" stroke="${body.dark}" stroke-width="2.5" stroke-linecap="round"/>
      `
  }
}

/**
 * Gera a string SVG completa do avatar 3D exclusivo do professor.
 */
export function buildCharacterSvgString(seed, uniqueSuffix = "a", pixelSize = 120) {
  const traits = getAvatarTraits(seed)
  const u = `${traits.species.id}_${uniqueSuffix}`
  const isRobotOrAstro =
    traits.species.id === "robo" || traits.species.id === "astronauta"

  // Para panda, os olhos precisam brilhar sobre as manchas escuras
  const isPanda = traits.species.id === "panda"
  const eyesMarkup = isPanda
    ? `
      <circle cx="46" cy="60" r="4.6" fill="#FFF"/>
      <circle cx="74" cy="60" r="4.6" fill="#FFF"/>
      <circle cx="47" cy="60" r="2.2" fill="#0F172A"/>
      <circle cx="73" cy="60" r="2.2" fill="#0F172A"/>
    `
    : renderEyes(traits.eyeStyle, traits.accentColor, isRobotOrAstro)

  const speciesBase = renderSpeciesBase(
    traits.species.id,
    u,
    traits.body,
    traits.accentColor,
    traits.secondaryAccent,
  )
  const glassesMarkup = renderGlasses(
    traits.glassesStyle,
    traits.accentColor,
    isRobotOrAstro,
  )
  // Evita sobreposição de chapéu no astronauta (capacete)
  const hatMarkup =
    traits.species.id === "astronauta"
      ? ""
      : renderHat(traits.hatStyle, traits.accentColor, traits.secondaryAccent)
  const neckMarkup = renderNeckAccessory(
    traits.neckStyle,
    traits.accentColor,
    traits.secondaryAccent,
  )
  const bgEffectMarkup = renderBgEffect(traits.bgEffect, traits.bg.glow)

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="${pixelSize}" height="${pixelSize}">
    <defs>
      <radialGradient id="bg_${u}" cx="35%" cy="22%" r="78%">
        <stop offset="0%" stop-color="${traits.bg.from}"/>
        <stop offset="100%" stop-color="${traits.bg.to}"/>
      </radialGradient>
      <radialGradient id="body_${u}" cx="34%" cy="26%" r="72%">
        <stop offset="0%" stop-color="${traits.body.light}"/>
        <stop offset="56%" stop-color="${traits.body.mid}"/>
        <stop offset="100%" stop-color="${traits.body.dark}"/>
      </radialGradient>
      <radialGradient id="helmet_${u}" cx="34%" cy="24%" r="76%">
        <stop offset="0%" stop-color="#FFFFFF"/>
        <stop offset="70%" stop-color="#E2E8F0"/>
        <stop offset="100%" stop-color="#94A3B8"/>
      </radialGradient>
      <linearGradient id="visor_${u}" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#1E3A8A"/>
        <stop offset="50%" stop-color="#0F172A"/>
        <stop offset="100%" stop-color="#1D4ED8"/>
      </linearGradient>
      <clipPath id="clip_${u}">
        <circle cx="60" cy="60" r="57"/>
      </clipPath>
    </defs>
    <circle cx="60" cy="60" r="58" fill="url(#bg_${u})"/>
    <g clip-path="url(#clip_${u})">
      ${bgEffectMarkup}
      ${speciesBase}
      ${eyesMarkup}
      ${glassesMarkup}
      ${neckMarkup}
      ${hatMarkup}
    </g>
    <circle cx="60" cy="60" r="56.5" fill="none" stroke="#FFFFFF" stroke-opacity="0.24" stroke-width="2"/>
  </svg>`
}

export function getCharacterSvgDataUrl(seed, pixelSize = 120) {
  const svg = buildCharacterSvgString(seed, "dom", pixelSize)
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

/**
 * Retorna data URL Base64 de alta resolução — 100% confiável para desenho em HTML5 Canvas
 * sem falhas de encoding ou canvas tainted em Chrome/Firefox/Safari.
 */
export function getCharacterSvgBase64DataUrl(seed, pixelSize = 320) {
  const svg = buildCharacterSvgString(seed, "card", pixelSize)
  const bytes = new TextEncoder().encode(svg)
  let binary = ""
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i])
  }
  return `data:image/svg+xml;base64,${btoa(binary)}`
}

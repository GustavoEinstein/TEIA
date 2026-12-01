/**
 * Biblioteca própria de Emblemas e Medalhas 3D em SVG para o T.E.I.A.
 *
 * Substitui os ícones planos antigos por medalhas vetoriais ricas (sem dependência
 * externa que possa quebrar), combinando:
 * - 18 símbolos pedagógicos e de gamificação
 * - 6 acabamentos metálicos/gema (Ouro, Safira UnB, Esmeralda, Ametista, Rubi, Prata)
 * - 3 formatos (Medalha Circular, Brasão Real, Hexágono Tech)
 *
 * Formato salvo no campo `Conquista.icone` (max 50 chars):
 *   "<simbolo>|<tema>|<formato>"  ex: "coruja|ouro|escudo"
 * Mantém compatibilidade total com valores legados (ex: "star", "award", "trophy").
 */

export const BADGE_THEMES = [
  {
    id: "ouro",
    label: "Ouro",
    outerLight: "#FEF08A",
    outerDark: "#B45309",
    innerLight: "#F59E0B",
    innerDark: "#78350F",
    symbolColor: "#FFFBEB",
    ring: "#FDE047",
  },
  {
    id: "safira",
    label: "Safira UnB",
    outerLight: "#93C5FD",
    outerDark: "#1E3A8A",
    innerLight: "#2563EB",
    innerDark: "#0F172A",
    symbolColor: "#EFF6FF",
    ring: "#60A5FA",
  },
  {
    id: "esmeralda",
    label: "Esmeralda",
    outerLight: "#6EE7B7",
    outerDark: "#065F46",
    innerLight: "#10B981",
    innerDark: "#022C22",
    symbolColor: "#ECFDF5",
    ring: "#34D399",
  },
  {
    id: "ametista",
    label: "Ametista",
    outerLight: "#D8B4FE",
    outerDark: "#581C87",
    innerLight: "#9333EA",
    innerDark: "#2E1065",
    symbolColor: "#FAF5FF",
    ring: "#C084FC",
  },
  {
    id: "rubi",
    label: "Rubi",
    outerLight: "#FDA4AF",
    outerDark: "#881337",
    innerLight: "#E11D48",
    innerDark: "#4C0519",
    symbolColor: "#FFF1F2",
    ring: "#FB7185",
  },
  {
    id: "prata",
    label: "Prata",
    outerLight: "#F8FAFC",
    outerDark: "#475569",
    innerLight: "#94A3B8",
    innerDark: "#1E293B",
    symbolColor: "#FFFFFF",
    ring: "#E2E8F0",
  },
]

export const BADGE_SHAPES = [
  { id: "circulo", label: "Medalha" },
  { id: "escudo", label: "Brasão" },
  { id: "hex", label: "Hexágono" },
]

export const BADGE_SYMBOLS = [
  { id: "trofeu", label: "Troféu" },
  { id: "coroa", label: "Coroa" },
  { id: "estrela", label: "Estrela" },
  { id: "coruja", label: "Coruja" },
  { id: "cerebro_ia", label: "Mente IA" },
  { id: "foguete", label: "Foguete" },
  { id: "livro", label: "Livro" },
  { id: "lampada", label: "Ideia" },
  { id: "escudo", label: "Guardião" },
  { id: "fogo", label: "Chama" },
  { id: "diamante", label: "Diamante" },
  { id: "alvo", label: "Precisão" },
  { id: "coracao", label: "Coração" },
  { id: "globo", label: "Rede" },
  { id: "atomo", label: "Ciência" },
  { id: "bandeira", label: "Marco" },
  { id: "medalha", label: "Laurel" },
  { id: "raio", label: "Energia" },
]

const LEGACY_SYMBOL_MAP = {
  award: "medalha",
  star: "estrela",
  zap: "raio",
  crown: "coroa",
  flame: "fogo",
  target: "alvo",
  book: "livro",
  lightbulb: "lampada",
  medal: "medalha",
  thumbsup: "coracao",
  heart: "coracao",
  rocket: "foguete",
  shield: "escudo",
  trophy: "trofeu",
}

export function encodeBadgeIcon(symbol, theme = "ouro", shape = "circulo") {
  return `${symbol}|${theme}|${shape}`
}

export function parseBadgeIcon(raw) {
  const clean = String(raw || "trofeu|ouro|circulo").trim().toLowerCase()
  if (clean.includes("|")) {
    const [sym, thm, shp] = clean.split("|")
    const validSym = BADGE_SYMBOLS.some((s) => s.id === sym) ? sym : "trofeu"
    const validThm = BADGE_THEMES.some((t) => t.id === thm) ? thm : "ouro"
    const validShp = BADGE_SHAPES.some((s) => s.id === shp) ? shp : "circulo"
    return { symbol: validSym, theme: validThm, shape: validShp }
  }
  const mapped = LEGACY_SYMBOL_MAP[clean] || (BADGE_SYMBOLS.some((s) => s.id === clean) ? clean : "trofeu")
  return { symbol: mapped, theme: "ouro", shape: "circulo" }
}

function renderSymbolPaths(symbol, color) {
  switch (symbol) {
    case "coroa":
      return `
        <path d="M28 66 L32 41 L46 53 L56 34 L66 53 L80 41 L84 66 Z" fill="${color}" stroke="#0F172A" stroke-opacity="0.18" stroke-width="2" stroke-linejoin="round"/>
        <rect x="28" y="68" width="56" height="8" rx="4" fill="${color}"/>
        <circle cx="56" cy="57" r="4" fill="#F59E0B"/>
      `
    case "estrela":
      return `
        <path d="M56 27 L64.5 45 L84 47.5 L69.5 61 L73 80.5 L56 71 L39 80.5 L42.5 61 L28 47.5 L47.5 45 Z" fill="${color}" stroke="#0F172A" stroke-opacity="0.15" stroke-width="2" stroke-linejoin="round"/>
      `
    case "coruja":
      return `
        <path d="M35 45 L39 30 L49 39 Z" fill="${color}"/>
        <path d="M77 45 L73 30 L63 39 Z" fill="${color}"/>
        <ellipse cx="56" cy="59" rx="22" ry="22" fill="${color}"/>
        <circle cx="47" cy="54" r="7.5" fill="#0F172A" fill-opacity="0.2"/>
        <circle cx="65" cy="54" r="7.5" fill="#0F172A" fill-opacity="0.2"/>
        <circle cx="47" cy="54" r="4" fill="#0F172A"/>
        <circle cx="65" cy="54" r="4" fill="#0F172A"/>
        <circle cx="48.5" cy="52.5" r="1.4" fill="#FFF"/>
        <circle cx="66.5" cy="52.5" r="1.4" fill="#FFF"/>
        <path d="M52 62 L60 62 L56 69 Z" fill="#F59E0B"/>
      `
    case "cerebro_ia":
      return `
        <rect x="34" y="34" width="44" height="44" rx="12" fill="none" stroke="${color}" stroke-width="4.5"/>
        <circle cx="48" cy="50" r="4.5" fill="${color}"/>
        <circle cx="64" cy="50" r="4.5" fill="${color}"/>
        <circle cx="56" cy="64" r="4.5" fill="${color}"/>
        <line x1="48" y1="50" x2="64" y2="50" stroke="${color}" stroke-width="2.5"/>
        <line x1="48" y1="50" x2="56" y2="64" stroke="${color}" stroke-width="2.5"/>
        <line x1="64" y1="50" x2="56" y2="64" stroke="${color}" stroke-width="2.5"/>
        <line x1="45" y1="25" x2="45" y2="34" stroke="${color}" stroke-width="3.5" stroke-linecap="round"/>
        <line x1="67" y1="25" x2="67" y2="34" stroke="${color}" stroke-width="3.5" stroke-linecap="round"/>
        <line x1="45" y1="78" x2="45" y2="87" stroke="${color}" stroke-width="3.5" stroke-linecap="round"/>
        <line x1="67" y1="78" x2="67" y2="87" stroke="${color}" stroke-width="3.5" stroke-linecap="round"/>
      `
    case "foguete":
      return `
        <path d="M56 26 C67 36 70 50 67 66 L45 66 C42 50 45 36 56 26 Z" fill="${color}"/>
        <path d="M45 55 L34 68 L45 66 Z" fill="${color}" opacity="0.85"/>
        <path d="M67 55 L78 68 L67 66 Z" fill="${color}" opacity="0.85"/>
        <circle cx="56" cy="48" r="6" fill="#0F172A" fill-opacity="0.35"/>
        <circle cx="56" cy="48" r="3.5" fill="#38BDF8"/>
        <path d="M49 70 L56 84 L63 70 Z" fill="#FBBF24"/>
      `
    case "livro":
      return `
        <path d="M29 39 Q43 34 55 41 L55 75 Q43 69 29 73 Z" fill="${color}"/>
        <path d="M83 39 Q69 34 57 41 L57 75 Q69 69 83 73 Z" fill="${color}" opacity="0.88"/>
        <line x1="56" y1="40" x2="56" y2="76" stroke="#0F172A" stroke-opacity="0.25" stroke-width="2.5"/>
      `
    case "lampada":
      return `
        <path d="M56 27 C43 27 35 36 35 47 C35 55 40 60 44 65 L45 71 L67 71 L68 65 C72 60 77 55 77 47 C77 36 69 27 56 27 Z" fill="${color}"/>
        <rect x="46" y="74" width="20" height="5" rx="2.5" fill="${color}" opacity="0.85"/>
        <rect x="49" y="81" width="14" height="4" rx="2" fill="${color}" opacity="0.7"/>
      `
    case "escudo":
      return `
        <path d="M56 28 L79 37 V56 C79 70 69 79 56 84 C43 79 33 70 33 56 V37 Z" fill="${color}"/>
        <path d="M47 56 L53.5 62.5 L66 49" fill="none" stroke="#0F172A" stroke-opacity="0.45" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
      `
    case "fogo":
      return `
        <path d="M58 26 C64 38 77 45 77 61 C77 74 68 83 56 83 C43 83 35 73 35 61 C35 51 41 44 45 38 C45 45 49 48 52 46 C51 38 54 31 58 26 Z" fill="${color}"/>
        <path d="M56 56 C61 61 64 66 64 71 C64 76 60 80 56 80 C51 80 48 76 48 71 C48 66 52 62 56 56 Z" fill="#F59E0B"/>
      `
    case "diamante":
      return `
        <polygon points="41,34 71,34 83,50 56,82 29,50" fill="${color}"/>
        <polyline points="29,50 83,50" fill="none" stroke="#0F172A" stroke-opacity="0.2" stroke-width="2.5"/>
        <polyline points="41,34 49,50 56,82 63,50 71,34" fill="none" stroke="#0F172A" stroke-opacity="0.18" stroke-width="2"/>
      `
    case "alvo":
      return `
        <circle cx="56" cy="56" r="25" fill="none" stroke="${color}" stroke-width="5"/>
        <circle cx="56" cy="56" r="15" fill="none" stroke="${color}" stroke-width="4.5"/>
        <circle cx="56" cy="56" r="6" fill="${color}"/>
      `
    case "coracao":
      return `
        <path d="M56 80 C34 66 28 54 28 44 C28 35 35 29 43 29 C49 29 53.5 32.5 56 37 C58.5 32.5 63 29 69 29 C77 29 84 35 84 44 C84 54 78 66 56 80 Z" fill="${color}"/>
      `
    case "globo":
      return `
        <circle cx="56" cy="56" r="24" fill="none" stroke="${color}" stroke-width="4.5"/>
        <ellipse cx="56" cy="56" rx="11" ry="24" fill="none" stroke="${color}" stroke-width="3.2"/>
        <line x1="32" y1="56" x2="80" y2="56" stroke="${color}" stroke-width="3.2"/>
        <path d="M36 44 Q56 50 76 44" fill="none" stroke="${color}" stroke-width="2.5"/>
        <path d="M36 68 Q56 62 76 68" fill="none" stroke="${color}" stroke-width="2.5"/>
      `
    case "atomo":
      return `
        <ellipse cx="56" cy="56" rx="26" ry="10" fill="none" stroke="${color}" stroke-width="3.5" transform="rotate(30 56 56)"/>
        <ellipse cx="56" cy="56" rx="26" ry="10" fill="none" stroke="${color}" stroke-width="3.5" transform="rotate(-30 56 56)"/>
        <ellipse cx="56" cy="56" rx="26" ry="10" fill="none" stroke="${color}" stroke-width="3.5" transform="rotate(90 56 56)"/>
        <circle cx="56" cy="56" r="5.5" fill="${color}"/>
      `
    case "bandeira":
      return `
        <line x1="38" y1="30" x2="38" y2="83" stroke="${color}" stroke-width="5" stroke-linecap="round"/>
        <path d="M40 32 L78 42 L40 56 Z" fill="${color}"/>
      `
    case "medalha":
      return `
        <polygon points="41,28 50,28 56,44 47,44" fill="${color}" opacity="0.8"/>
        <polygon points="71,28 62,28 56,44 65,44" fill="${color}" opacity="0.95"/>
        <circle cx="56" cy="62" r="20" fill="${color}"/>
        <path d="M56 50 L59.5 57.5 L67.5 58.5 L61.5 64 L63 72 L56 68 L49 72 L50.5 64 L44.5 58.5 L52.5 57.5 Z" fill="#0F172A" fill-opacity="0.32"/>
      `
    case "raio":
      return `
        <polygon points="62,24 34,60 53,60 48,88 78,50 58,50" fill="${color}"/>
      `
    default: // trofeu
      return `
        <path d="M37 32 H75 V49 C75 60 66.5 68 56 68 C45.5 68 37 60 37 49 Z" fill="${color}"/>
        <path d="M37 38 H28 C28 50 32 56 39 56" fill="none" stroke="${color}" stroke-width="4.5" stroke-linecap="round"/>
        <path d="M75 38 H84 C84 50 80 56 73 56" fill="none" stroke="${color}" stroke-width="4.5" stroke-linecap="round"/>
        <rect x="52" y="67" width="8" height="10" fill="${color}"/>
        <rect x="41" y="76" width="30" height="7" rx="3.5" fill="${color}"/>
      `
  }
}

export function buildBadgeSvgString(rawIcon, pixelSize = 64) {
  const { symbol, theme: themeId, shape } = parseBadgeIcon(rawIcon)
  const theme = BADGE_THEMES.find((t) => t.id === themeId) || BADGE_THEMES[0]
  const u = `${symbol}_${themeId}_${shape}`

  let outerShape = ""
  let innerShape = ""
  let glossShape = ""

  if (shape === "escudo") {
    outerShape = `<path d="M56 6 L100 22 V56 C100 82 81 99 56 107 C31 99 12 82 12 56 V22 Z" fill="url(#outer_${u})"/>`
    innerShape = `<path d="M56 14 L92 27 V55 C92 77 76 92 56 99 C36 92 20 77 20 55 V27 Z" fill="url(#inner_${u})" stroke="${theme.ring}" stroke-width="2" stroke-opacity="0.7"/>`
    glossShape = `<path d="M22 28 L56 16 L90 28 V42 Q56 54 22 42 Z" fill="#FFFFFF" opacity="0.16"/>`
  } else if (shape === "hex") {
    outerShape = `<polygon points="56,6 99,31 99,81 56,106 13,81 13,31" fill="url(#outer_${u})"/>`
    innerShape = `<polygon points="56,14 91,35 91,77 56,98 21,77 21,35" fill="url(#inner_${u})" stroke="${theme.ring}" stroke-width="2" stroke-opacity="0.7"/>`
    glossShape = `<polygon points="56,15 90,35 90,48 22,48 22,35" fill="#FFFFFF" opacity="0.16"/>`
  } else {
    outerShape = `<circle cx="56" cy="56" r="50" fill="url(#outer_${u})"/>`
    innerShape = `<circle cx="56" cy="56" r="42" fill="url(#inner_${u})" stroke="${theme.ring}" stroke-width="2.2" stroke-opacity="0.75"/>`
    glossShape = `<ellipse cx="56" cy="31" rx="28" ry="13" fill="#FFFFFF" opacity="0.18"/>`
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 112 112" width="${pixelSize}" height="${pixelSize}">
    <defs>
      <linearGradient id="outer_${u}" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${theme.outerLight}"/>
        <stop offset="100%" stop-color="${theme.outerDark}"/>
      </linearGradient>
      <radialGradient id="inner_${u}" cx="35%" cy="25%" r="75%">
        <stop offset="0%" stop-color="${theme.innerLight}"/>
        <stop offset="100%" stop-color="${theme.innerDark}"/>
      </radialGradient>
    </defs>
    ${outerShape}
    ${innerShape}
    ${glossShape}
    ${renderSymbolPaths(symbol, theme.symbolColor)}
  </svg>`
}

export function getBadgeSvgDataUrl(rawIcon, pixelSize = 64) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(buildBadgeSvgString(rawIcon, pixelSize))}`
}

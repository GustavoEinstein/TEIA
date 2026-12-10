import {
  getCharacterSvgBase64DataUrl,
  getCharacterSvgDataUrl,
} from "./rankingCharacters"

/**
 * Desenha retângulo arredondado compatível com todos os navegadores.
 */
function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + w - radius, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius)
  ctx.lineTo(x + w, y + h - radius)
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h)
  ctx.lineTo(x + radius, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius)
  ctx.lineTo(x, y + radius)
  ctx.quadraticCurveTo(x, y, x + radius, y)
  ctx.closePath()
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = "sync"
    img.onload = () => resolve(img)
    img.onerror = (err) => reject(err)
    img.src = src
  })
}

/**
 * Remove emojis que quebram renderização no Canvas 2D entre diferentes sistemas operacionais.
 */
function stripEmojis(text) {
  return String(text || "")
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/\uFE0F/g, "")
    .replace(/\s+/g, " ")
    .trim()
}

/**
 * Desenha uma coroa vetorial estilizada (sem depender de fonte de emoji).
 */
function drawVectorCrown(ctx, cx, cy, size, color) {
  ctx.save()
  ctx.translate(cx, cy)
  const w = size
  const h = size * 0.72
  ctx.beginPath()
  ctx.moveTo(-w * 0.5, h * 0.45)
  ctx.lineTo(-w * 0.5, -h * 0.25)
  ctx.lineTo(-w * 0.22, h * 0.05)
  ctx.lineTo(0, -h * 0.5)
  ctx.lineTo(w * 0.22, h * 0.05)
  ctx.lineTo(w * 0.5, -h * 0.25)
  ctx.lineTo(w * 0.5, h * 0.45)
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
  ctx.restore()
}

function drawFittedSingleLine(ctx, text, x, y, maxWidth, startSize, minSize, weight = "800") {
  let size = startSize
  while (size > minSize) {
    ctx.font = `${weight} ${size}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`
    if (ctx.measureText(text).width <= maxWidth) break
    size -= 2
  }
  ctx.fillText(text, x, y)
}

function drawWrappedText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 2) {
  const words = String(text || "").split(" ")
  const lines = []
  let current = ""

  for (const word of words) {
    const test = current ? `${current} ${word}` : word
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current)
      current = word
      if (lines.length >= maxLines) break
    } else {
      current = test
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current)
  }

  lines.forEach((line, idx) => {
    ctx.fillText(line, x, y + idx * lineHeight)
  })
  return lines.length * lineHeight
}

/**
 * Gera um cartão PNG em alta resolução (1080x1350) pronto para compartilhar
 * no WhatsApp / Instagram Stories / LinkedIn, com personagem 3D nítido e selo T.E.I.A • UnB.
 */
export async function generateRankingShareCardDataUrl({
  userId,
  nome,
  disciplina,
  escola,
  nivel,
  posicao,
  pontuacaoLabel,
  categoriaLabel,
}) {
  const width = 1080
  const height = 1350
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext("2d")

  // 1. Fundo editorial profundo T.E.I.A. (Verde Floresta -> Vinho Profundo)
  const bg = ctx.createLinearGradient(0, 0, width, height)
  bg.addColorStop(0, "#141F1C")
  bg.addColorStop(0.55, "#263C36")
  bg.addColorStop(1, "#4A202B")
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, width, height)

  // 2. Holofotes suaves dourados
  const spot1 = ctx.createRadialGradient(540, 290, 20, 540, 290, 540)
  spot1.addColorStop(0, "rgba(196, 154, 101, 0.28)")
  spot1.addColorStop(1, "rgba(196, 154, 101, 0)")
  ctx.fillStyle = spot1
  ctx.fillRect(0, 0, width, height)

  const spot2 = ctx.createRadialGradient(540, 960, 20, 540, 960, 520)
  spot2.addColorStop(0, "rgba(118, 47, 61, 0.26)")
  spot2.addColorStop(1, "rgba(118, 47, 61, 0)")
  ctx.fillStyle = spot2
  ctx.fillRect(0, 0, width, height)

  // 3. Confetes decorativos sutis na paleta
  const confettiColors = ["#C49A65", "#E2C290", "#F3EFE5", "#A64B5D", "#6CA38E"]
  for (let i = 0; i < 36; i += 1) {
    const cx = ((i * 197 + 67) % (width - 100)) + 50
    const cy = ((i * 311 + 83) % (height - 160)) + 60
    const size = 8 + (i % 4) * 4
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate((i * 37 * Math.PI) / 180)
    ctx.fillStyle = confettiColors[i % confettiColors.length]
    ctx.globalAlpha = 0.28
    ctx.fillRect(-size / 2, -size / 4, size, size / 2)
    ctx.restore()
  }
  ctx.globalAlpha = 1

  // 4. Cabeçalho institucional
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  roundRectPath(ctx, 290, 68, 500, 56, 28)
  ctx.fillStyle = "rgba(243, 239, 229, 0.12)"
  ctx.fill()
  ctx.strokeStyle = "rgba(196, 154, 101, 0.55)"
  ctx.lineWidth = 2
  ctx.stroke()

  ctx.fillStyle = "#F3EFE5"
  ctx.font = '800 23px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
  ctx.fillText("HALL DA FAMA  •  T.E.I.A. / UnB", width / 2, 97)

  // 5. Cartão central com sombra suave
  const borderColor =
    posicao === 1
      ? "#FBBF24"
      : posicao === 2
        ? "#E2E8F0"
        : posicao === 3
          ? "#FB923C"
          : "#C49A65"

  ctx.save()
  ctx.shadowColor = "rgba(0, 0, 0, 0.45)"
  ctx.shadowBlur = 40
  ctx.shadowOffsetY = 18
  roundRectPath(ctx, 84, 168, 912, 1000, 44)
  ctx.fillStyle = "rgba(20, 31, 28, 0.72)"
  ctx.fill()
  ctx.restore()

  roundRectPath(ctx, 84, 168, 912, 1000, 44)
  ctx.strokeStyle = borderColor
  ctx.lineWidth = 4
  ctx.stroke()

  // 6. Badge metálico 3D de Posição com largura automática (nunca estoura a borda!)
  const posText = posicao
    ? `${posicao}º LUGAR NO RANKING`
    : "DOCENTE EM DESTAQUE"

  ctx.font = '900 32px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
  const textWidth = ctx.measureText(posText).width
  const iconSpace = 44
  const pillW = Math.min(780, Math.max(460, textWidth + iconSpace + 92))
  const pillH = 78
  const pillX = (width - pillW) / 2
  const pillY = 216

  const medalGradient = ctx.createLinearGradient(pillX, pillY, pillX + pillW, pillY + pillH)
  if (posicao === 1) {
    medalGradient.addColorStop(0, "#F59E0B")
    medalGradient.addColorStop(0.5, "#FDE047")
    medalGradient.addColorStop(1, "#D97706")
  } else if (posicao === 2) {
    medalGradient.addColorStop(0, "#94A3B8")
    medalGradient.addColorStop(0.5, "#F8FAFC")
    medalGradient.addColorStop(1, "#CBD5E1")
  } else if (posicao === 3) {
    medalGradient.addColorStop(0, "#C2410C")
    medalGradient.addColorStop(0.5, "#FDBA74")
    medalGradient.addColorStop(1, "#EA580C")
  } else {
    medalGradient.addColorStop(0, "#1D4ED8")
    medalGradient.addColorStop(1, "#38BDF8")
  }

  ctx.save()
  ctx.shadowColor =
    posicao === 1
      ? "rgba(251, 191, 36, 0.55)"
      : "rgba(15, 23, 42, 0.45)"
  ctx.shadowBlur = 24
  roundRectPath(ctx, pillX, pillY, pillW, pillH, 39)
  ctx.fillStyle = medalGradient
  ctx.fill()
  ctx.restore()

  // Reflexo glossy superior no badge
  roundRectPath(ctx, pillX + 4, pillY + 4, pillW - 8, pillH / 2 - 4, 34)
  ctx.fillStyle = "rgba(255,255,255,0.22)"
  ctx.fill()

  roundRectPath(ctx, pillX, pillY, pillW, pillH, 39)
  ctx.strokeStyle = "rgba(255,255,255,0.55)"
  ctx.lineWidth = 2.5
  ctx.stroke()

  const badgeTextColor = posicao && posicao <= 3 ? "#0F172A" : "#FFFFFF"
  const groupStartX = width / 2 - (textWidth + iconSpace) / 2
  drawVectorCrown(ctx, groupStartX + 16, pillY + pillH / 2, 30, badgeTextColor)

  ctx.fillStyle = badgeTextColor
  ctx.textAlign = "left"
  ctx.font = '900 32px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
  ctx.fillText(posText, groupStartX + iconSpace, pillY + pillH / 2 + 2)
  ctx.textAlign = "center"

  // 7. Avatar 3D exclusivo em alta resolução (Base64 SVG confiável)
  const avatarX = width / 2
  const avatarY = 486
  const avatarR = 136

  // Halo luminoso atrás do avatar
  const halo = ctx.createRadialGradient(
    avatarX,
    avatarY,
    avatarR * 0.7,
    avatarX,
    avatarY,
    avatarR + 36,
  )
  halo.addColorStop(
    0,
    posicao === 1
      ? "rgba(251, 191, 36, 0.5)"
      : posicao === 2
        ? "rgba(226, 232, 240, 0.42)"
        : posicao === 3
          ? "rgba(251, 146, 60, 0.45)"
          : "rgba(56, 189, 248, 0.42)",
  )
  halo.addColorStop(1, "rgba(0, 0, 0, 0)")
  ctx.fillStyle = halo
  ctx.beginPath()
  ctx.arc(avatarX, avatarY, avatarR + 36, 0, Math.PI * 2)
  ctx.fill()

  // Carrega o SVG do personagem 3D (tenta Base64 primeiro, depois UTF-8)
  let avatarImg = null
  const seed = userId ?? nome ?? 1
  try {
    avatarImg = await loadImage(getCharacterSvgBase64DataUrl(seed, 340))
  } catch {
    try {
      avatarImg = await loadImage(getCharacterSvgDataUrl(seed, 340))
    } catch {
      avatarImg = null
    }
  }

  ctx.save()
  ctx.beginPath()
  ctx.arc(avatarX, avatarY, avatarR, 0, Math.PI * 2)
  ctx.clip()
  if (avatarImg) {
    ctx.drawImage(
      avatarImg,
      avatarX - avatarR,
      avatarY - avatarR,
      avatarR * 2,
      avatarR * 2,
    )
  } else {
    ctx.fillStyle = "#1E3A8A"
    ctx.fillRect(avatarX - avatarR, avatarY - avatarR, avatarR * 2, avatarR * 2)
  }
  ctx.restore()

  // Borda metálica ao redor do avatar
  ctx.beginPath()
  ctx.arc(avatarX, avatarY, avatarR, 0, Math.PI * 2)
  ctx.strokeStyle = borderColor
  ctx.lineWidth = 9
  ctx.stroke()

  // 8. Nome do docente
  ctx.textBaseline = "alphabetic"
  ctx.fillStyle = "#FFFFFF"
  ctx.font = '900 54px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
  const cleanName = stripEmojis(nome) || "Professor(a)"
  const nameHeight = drawWrappedText(ctx, cleanName, width / 2, 704, 790, 62, 2)

  // 9. Disciplina e Escola
  ctx.fillStyle = "#93C5FD"
  ctx.font = '700 28px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
  const subInfo =
    [stripEmojis(disciplina), stripEmojis(escola)].filter(Boolean).join("  •  ") ||
    "Educação Básica com IA"
  drawWrappedText(ctx, subInfo, width / 2, 704 + nameHeight + 8, 790, 36, 2)

  // 10. Caixa de Destaque: Pontuação + Categoria + Nível (auto-fit sem vazar!)
  roundRectPath(ctx, 150, 862, 780, 168, 30)
  ctx.fillStyle = "rgba(255,255,255,0.08)"
  ctx.fill()
  ctx.strokeStyle = "rgba(255,255,255,0.18)"
  ctx.lineWidth = 2
  ctx.stroke()

  ctx.fillStyle = "#FDE047"
  drawFittedSingleLine(
    ctx,
    stripEmojis(pontuacaoLabel) || "0 XP",
    width / 2,
    938,
    720,
    58,
    36,
    "900",
  )

  ctx.fillStyle = "#E2E8F0"
  const cleanNivel = stripEmojis(nivel) || "Prof. Conectado(a)"
  const metaLine = `${stripEmojis(categoriaLabel) || "Mestres em XP"}  •  ${cleanNivel}`
  drawFittedSingleLine(ctx, metaLine, width / 2, 994, 730, 26, 18, "700")

  // 11. Frase inspiradora
  ctx.fillStyle = "#CBD5E1"
  ctx.font = '600 25px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
  ctx.fillText(
    "Inovando na Educação Básica com Inteligência Artificial",
    width / 2,
    1104,
  )

  // 12. Rodapé institucional
  ctx.fillStyle = "rgba(226, 232, 240, 0.78)"
  ctx.font = '700 23px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
  ctx.fillText(
    "Tecendo a Educação com Inteligência Artificial  •  teia.cic.unb.br",
    width / 2,
    1262,
  )

  return canvas.toDataURL("image/png")
}

import React, { useEffect, useRef } from "react"

/**
 * Onda sonora fluida inspirada na Siri / Google Assistente com a paleta leve do T.E.I.A
 * (#762F3D azul principal, #2196F3 azul céu e #00897B verde institucional suave).
 * Reage em tempo real à energia da voz do professor com suavização orgânica.
 */
const TeiaVoiceWave = ({ mode = "idle", energyRef }) => {
  const canvasRef = useRef(null)
  const smoothEnergyRef = useRef(0.08)
  const phaseRef = useRef(0)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    let animId = null
    let disposed = false

    const resize = () => {
      const parent = canvas.parentElement
      if (!parent) return
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const width = Math.max(260, parent.clientWidth)
      const height = 96
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    resize()
    window.addEventListener("resize", resize)

    const layers = [
      { color: "rgba(21, 101, 192, 0.85)", fill: "rgba(21, 101, 192, 0.08)", freq: 1.8, speed: 0.055, ampScale: 1.0, width: 2.6, offset: 0 },
      { color: "rgba(33, 150, 243, 0.65)", fill: "rgba(33, 150, 243, 0.06)", freq: 2.35, speed: 0.042, ampScale: 0.82, width: 2.1, offset: 1.3 },
      { color: "rgba(0, 137, 123, 0.52)", fill: "rgba(0, 137, 123, 0.05)", freq: 2.9, speed: 0.068, ampScale: 0.65, width: 1.8, offset: 2.6 },
      { color: "rgba(66, 165, 245, 0.35)", fill: null, freq: 3.6, speed: 0.032, ampScale: 0.48, width: 1.4, offset: 4.1 },
    ]

    const draw = () => {
      if (disposed) return

      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const width = canvas.width / dpr
      const height = canvas.height / dpr
      const midY = height / 2

      // Alvo de amplitude conforme o modo
      let targetEnergy = 0.07
      if (mode === "listening") {
        const liveVal = energyRef?.current ?? 0
        targetEnergy = Math.max(0.14, Math.min(1.0, liveVal))
      } else if (mode === "processing") {
        targetEnergy = 0.34 + 0.12 * Math.sin(phaseRef.current * 0.9)
      }

      // Suavização orgânica (sobe rápido na voz, desce suavemente)
      const ease = targetEnergy > smoothEnergyRef.current ? 0.24 : 0.1
      smoothEnergyRef.current += (targetEnergy - smoothEnergyRef.current) * ease

      const energy = smoothEnergyRef.current
      const speedMult = mode === "listening" ? 1.15 + energy * 1.1 : mode === "processing" ? 1.05 : 0.45
      phaseRef.current += 0.04 * speedMult

      ctx.clearRect(0, 0, width, height)

      // Linha base sutil
      ctx.beginPath()
      ctx.moveTo(0, midY)
      ctx.lineTo(width, midY)
      ctx.strokeStyle = "rgba(21, 101, 192, 0.10)"
      ctx.lineWidth = 1
      ctx.stroke()

      const maxAmp = height * 0.42

      layers.forEach((layer) => {
        ctx.beginPath()
        const steps = Math.max(80, Math.floor(width / 4))
        for (let i = 0; i <= steps; i += 1) {
          const t = i / steps // 0..1
          const x = t * width
          // Envelope gaussiano/senoidal suave que zera nas bordas (efeito Siri clássico)
          const envelope = Math.pow(Math.sin(t * Math.PI), 2.1)
          const wave1 = Math.sin(t * Math.PI * 2 * layer.freq + phaseRef.current * (1 + layer.speed * 10) + layer.offset)
          const wave2 = 0.35 * Math.sin(t * Math.PI * 2 * (layer.freq * 1.65) - phaseRef.current * 1.4 + layer.offset)
          const y = midY + (wave1 + wave2) * envelope * maxAmp * layer.ampScale * energy

          if (i === 0) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        }

        ctx.strokeStyle = layer.color
        ctx.lineWidth = layer.width
        ctx.lineCap = "round"
        ctx.stroke()

        if (layer.fill) {
          ctx.lineTo(width, midY)
          ctx.lineTo(0, midY)
          ctx.closePath()
          ctx.fillStyle = layer.fill
          ctx.fill()
        }
      })

      animId = requestAnimationFrame(draw)
    }

    animId = requestAnimationFrame(draw)

    return () => {
      disposed = true
      window.removeEventListener("resize", resize)
      if (animId) cancelAnimationFrame(animId)
    }
  }, [mode, energyRef])

  return (
    <div className="w-full max-w-xl mx-auto overflow-hidden" aria-hidden="true">
      <canvas ref={canvasRef} className="block w-full h-[96px]" />
    </div>
  )
}

export default TeiaVoiceWave

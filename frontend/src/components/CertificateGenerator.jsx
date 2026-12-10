import React, { useState, useCallback } from "react"
import { PDFDocument, rgb, StandardFonts } from "pdf-lib"
import {
  X,
  Download,
  Loader2,
  User,
  AlertCircle,
  CheckCircle,
} from "lucide-react"

/**
 * Componente para gerar certificados de conclusão T.E.I.A
 * - Usa template JPG: /certificados/certificado_TEIA.jpg
 * - Embute JPG como background no PDF via pdf-lib
 * - Desenha nome do professor centralizado e data na base
 * - Download automático
 */
const CertificateGenerator = ({ isOpen, onClose, onSuccess }) => {
  const [professorName, setProfessorName] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState(false)
  const [generatedPdfBlob, setGeneratedPdfBlob] = useState(null)

  const generateCertificate = useCallback(async () => {
    const name = professorName.trim()
    if (!name) {
      setError("Digite o nome do professor.")
      return
    }
    if (name.length < 3) {
      setError("Nome muito curto.")
      return
    }

    setLoading(true)
    setError("")
    setSuccess(false)

    try {
      // 1. Carregar template JPG
      let jpgArrayBuffer
      try {
        const response = await fetch("/certificados/certificado_TEIA.jpg")
        if (!response.ok) throw new Error("Template não encontrado")
        jpgArrayBuffer = await response.arrayBuffer()
      } catch (e) {
        console.error("Erro ao carregar template JPG:", e)
        setError("Erro ao carregar template do certificado.")
        setLoading(false)
        return
      }

      // 2. Criar PDF com pdf-lib mantendo as dimensões do A4 Landscape
      const pdfDoc = await PDFDocument.create()
      const pageWidth = 1123
      const pageHeight = 794
      const page = pdfDoc.addPage([pageWidth, pageHeight])

      const jpgImage = await pdfDoc.embedJpg(jpgArrayBuffer)
      page.drawImage(jpgImage, {
        x: 0,
        y: 0,
        width: pageWidth,
        height: pageHeight,
      })

      // 3. Embutir fontes (Times combina com o título serifado do certificado)
      const fontName = await pdfDoc.embedFont(StandardFonts.TimesRomanBold)
      const fontDate = await pdfDoc.embedFont(StandardFonts.TimesRomanItalic)

      const darkBlue = rgb(0.05, 0.16, 0.24)
      const darkGray = rgb(0.25, 0.25, 0.25)

      // 4. Calcular largura exata e centralizar o NOME DO PROFESSOR
      const upperName = name.toUpperCase()
      let nameFontSize = 32
      const maxTextWidth = 680 // Limite seguro acima da linha divisória

      let nameWidth = fontName.widthOfTextAtSize(upperName, nameFontSize)
      while (nameWidth > maxTextWidth && nameFontSize > 16) {
        nameFontSize -= 1
        nameWidth = fontName.widthOfTextAtSize(upperName, nameFontSize)
      }

      const nameX = (pageWidth - nameWidth) / 2
      const nameY = 382 // Logo acima da linha divisória central

      page.drawText(upperName, {
        x: nameX,
        y: nameY,
        size: nameFontSize,
        font: fontName,
        color: darkBlue,
      })

      // 5. Calcular largura exata e centralizar a DATA ATUAL na base
      const now = new Date()
      const months = [
        "janeiro",
        "fevereiro",
        "março",
        "abril",
        "maio",
        "junho",
        "julho",
        "agosto",
        "setembro",
        "outubro",
        "novembro",
        "dezembro",
      ]
      const dateStr = `Brasília, ${now.getDate()} de ${months[now.getMonth()]} de ${now.getFullYear()}`
      const dateFontSize = 14
      const dateWidth = fontDate.widthOfTextAtSize(dateStr, dateFontSize)

      const dateX = (pageWidth - dateWidth) / 2
      const dateY = 115 // No topo da "montanha" central (mude para 65 se quiser dentro do desenho)

      page.drawText(dateStr, {
        x: dateX,
        y: dateY,
        size: dateFontSize,
        font: fontDate,
        color: darkGray,
      })

      // 6. Gerar bytes do PDF e disparar download
      const pdfBytes = await pdfDoc.save()
      const blob = new Blob([pdfBytes], { type: "application/pdf" })
      setGeneratedPdfBlob(blob)

      const url = URL.createObjectURL(blob)
      const link = document.createElement("a")
      const fileName = `certificado_${name
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, "_")}.pdf`
      link.href = url
      link.download = fileName
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)

      setSuccess(true)
      setLoading(false)
      onSuccess?.(name)
    } catch (err) {
      console.error("Erro ao gerar certificado:", err)
      setError("Erro ao gerar certificado. Tente novamente.")
      setLoading(false)
    }
  }, [professorName, onSuccess])

  const handleDownload = () => {
    if (generatedPdfBlob) {
      const url = URL.createObjectURL(generatedPdfBlob)
      const link = document.createElement("a")
      const name = professorName.trim()
      const fileName = `certificado_${name
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, "_")}.pdf`
      link.href = url
      link.download = fileName
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)
    }
  }

  const reset = () => {
    setProfessorName("")
    setError("")
    setSuccess(false)
    setGeneratedPdfBlob(null)
  }

  if (!isOpen) return null

  return (
    <div
      className="fixed inset-0 bg-[#141F1C]/70 backdrop-blur-sm z-[100] flex items-center justify-center p-4"
      onClick={() => {
        reset()
        onClose()
      }}
    >
      <div
        className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/50 w-full max-w-md rounded-2xl shadow-2xl p-6 relative text-[#263C36] dark:text-[#F3EFE5]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={() => {
            reset()
            onClose()
          }}
          className="absolute top-4 right-4 p-2 text-[#546862] hover:bg-[#EAE4D6] dark:hover:bg-[#263C36] rounded-full transition-colors bg-transparent border-none cursor-pointer"
          aria-label="Fechar"
        >
          <X size={20} />
        </button>

        {!success ? (
          <>
            <div className="text-center mb-6">
              <div className="w-16 h-16 bg-[#F3EFE5] dark:bg-[#263C36] border border-[#C49A65]/60 rounded-full flex items-center justify-center mx-auto mb-4">
                <User size={28} className="text-[#762F3D] dark:text-[#D4AD7A]" />
              </div>
              <h2 className="font-editorial text-2xl font-medium text-[#263C36] dark:text-[#F3EFE5] mb-2">
                Gerar Certificado
              </h2>
              <p className="text-sm text-[#546862] dark:text-[#B6C2BC]">
                Digite o nome do professor para emitir o certificado de
                conclusão da formação T.E.I.A.
              </p>
            </div>

            {error && (
              <div className="mb-4 p-3 bg-[#762F3D]/10 border border-[#762F3D]/30 rounded-xl flex items-center gap-2 text-[#762F3D] dark:text-[#F2A6B3] text-sm">
                <AlertCircle size={18} className="shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="mb-6">
              <label className="block text-[11px] font-semibold text-[#3F544D] dark:text-[#D7D2C6] mb-2 uppercase tracking-[0.14em]">
                Nome do Professor
              </label>
              <div className="relative">
                <User
                  size={17}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7C8D87]"
                />
                <input
                  type="text"
                  value={professorName}
                  onChange={(e) => setProfessorName(e.target.value)}
                  onKeyDown={(e) =>
                    e.key === "Enter" && !loading && generateCertificate()
                  }
                  placeholder="Ex: Maria da Silva"
                  disabled={loading}
                  className="w-full bg-[#FFFDF8] dark:bg-[#141F1C] border border-[#C49A65]/45 rounded-xl pl-10 pr-4 py-3 text-sm focus:border-[#762F3D] dark:focus:border-[#D4AD7A] focus:ring-2 focus:ring-[#762F3D]/15 outline-none transition-all text-[#263C36] dark:text-[#F3EFE5] placeholder-[#7C8D87] disabled:opacity-50"
                  autoFocus
                />
              </div>
              <p className="text-xs text-[#6D7E78] dark:text-[#9AA8A2] mt-1 text-right">
                Será impresso em maiúsculas no certificado
              </p>
            </div>

            <button
              onClick={generateCertificate}
              disabled={loading || !professorName.trim()}
              className="w-full flex items-center justify-center gap-2 bg-[#762F3D] hover:bg-[#5E232F] text-[#F3EFE5] font-medium py-3 px-4 rounded-full transition-colors disabled:opacity-50 disabled:cursor-not-allowed border-none cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  Gerando PDF...
                </>
              ) : (
                <>
                  <Download size={18} />
                  Gerar e Baixar Certificado
                </>
              )}
            </button>

            <p className="text-xs text-[#6D7E78] dark:text-[#9AA8A2] text-center mt-4">
              O certificado será baixado automaticamente como{" "}
              <code className="bg-[#F3EFE5] dark:bg-[#263C36] px-1.5 py-0.5 rounded text-[10px]">
                certificado_NomeDoProfessor.pdf
              </code>
            </p>
          </>
        ) : (
          <div className="text-center py-4">
            <div className="bg-[#263C36] p-3 rounded-full w-20 h-20 mx-auto mb-4 flex items-center justify-center border border-[#C49A65]/60">
              <CheckCircle
                size={36}
                className="text-[#C49A65]"
              />
            </div>
            <h3 className="font-editorial font-medium text-[#263C36] dark:text-[#F3EFE5] text-xl mb-2">
              Certificado gerado com sucesso!
            </h3>
            <p className="text-sm text-[#4C625B] dark:text-[#C9C4B6] mb-6">
              O PDF de{" "}
              <strong className="text-[#263C36] dark:text-white">
                {professorName}
              </strong>{" "}
              foi baixado.
            </p>
            <div className="flex gap-3">
              <button
                onClick={handleDownload}
                className="flex-1 flex items-center justify-center gap-2 bg-[#762F3D] hover:bg-[#5E232F] text-[#F3EFE5] font-medium py-2.5 px-4 rounded-full transition-colors border-none cursor-pointer"
              >
                <Download size={16} /> Baixar novamente
              </button>
              <button
                onClick={() => {
                  reset()
                  onClose()
                }}
                className="flex-1 flex items-center justify-center gap-2 bg-[#F3EFE5] dark:bg-[#263C36] border border-[#C49A65]/50 hover:bg-[#EAE4D6] dark:hover:bg-[#2F4A42] text-[#263C36] dark:text-[#F3EFE5] font-medium py-2.5 px-4 rounded-full transition-colors cursor-pointer"
              >
                <X size={16} /> Fechar
              </button>
            </div>
            <p className="text-xs text-[#6D7E78] dark:text-[#9AA8A2] mt-4">
              Entregue o arquivo via WhatsApp ou e-mail ao professor.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}

export default CertificateGenerator

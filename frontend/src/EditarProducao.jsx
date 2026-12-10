import React, { useState, useEffect } from "react"
import api from "./services/api"
import { useParams, useNavigate } from "react-router-dom"
import Swal from "sweetalert2"
import {
  ArrowLeft,
  Save,
  UploadCloud,
  Lock,
  BookOpen,
  Wrench,
  Clock,
  Package,
  Lightbulb,
  Target,
  FileText,
  CheckCircle2,
  Layers,
  Plus,
  X,
  Loader2,
  Send,
  Link as LinkIcon,
  UserCheck,
  EyeOff,
  Sparkles,
  GitMerge,
  ExternalLink,
  AlertCircle,
  Trash2,
  Cpu,
} from "lucide-react"

const EditarProducao = () => {
  const { id } = useParams()
  const navigate = useNavigate()

  const [loading, setLoading] = useState(true)
  const [submittingMode, setSubmittingMode] = useState(null)
  const submitting = submittingMode !== null
  const [customResource, setCustomResource] = useState("")

  const RECURSOS_COMUNS = [
    "Projetor",
    "Internet / Wi-Fi",
    "Celulares (BYOD)",
    "Laboratório de Informática",
    "Tablets",
    "Quadro Branco",
    "IA Generativa",
    "Jogos",
    "Livro Didático",
  ]

  const [formData, setFormData] = useState({
    titulo: "",
    disciplina: "",
    nivel: "",
    modelo_ia: "",
    prompts_ia: "",
    categoria: "",
    bncc: "",
    bncc_computacao: "",
    metodologia: "",
    duracao: "",
    recursos: [],
    experiencia: "",
    resultados: "",
    arquivo: null,
    link_material: "",
    anonimo: true,
  })

  const [existingFile, setExistingFile] = useState(null)
  const [removeExistingFile, setRemoveExistingFile] = useState(false)
  const [mostrarCampoComp, setMostrarCampoComp] = useState(false)
  const [statusProducao, setStatusProducao] = useState("Rascunho")
  const [feedbackRevisor, setFeedbackRevisor] = useState(null)
  const [producaoBase, setProducaoBase] = useState(null)

  const isDraftStatus = statusProducao === "Rascunho"
  const isCorrectionStatus = statusProducao === "Correção solicitada"
  const isProfessorComputacao =
    (formData.disciplina || "").toLowerCase() === "computação"

  useEffect(() => {
    const loadData = async () => {
      try {
        const response = await api.get(`api/production/${id}/`)
        const d = response.data
        let recursosArray = []
        if (d.recursos && typeof d.recursos === "string") {
          recursosArray = d.recursos
            .split(",")
            .map((r) => r.trim())
            .filter((r) => r !== "")
        } else if (Array.isArray(d.recursos)) {
          recursosArray = d.recursos
        }

        setStatusProducao(d.status || "Rascunho")
        setFeedbackRevisor(d.feedback_texto || null)
        setProducaoBase(d.producao_base || null)

        const discAtual = d.disciplina || ""
        const bnccCompAtual = d.bncc_computacao || ""
        setMostrarCampoComp(
          discAtual.toLowerCase() === "computação" || Boolean(bnccCompAtual),
        )

        setFormData({
          titulo: d.titulo || "",
          disciplina: discAtual,
          nivel: d.nivel || "",
          modelo_ia: d.modelo_ia || "",
          prompts_ia: d.prompts_ia || "",
          categoria: d.categoria || "",
          bncc: d.bncc || "",
          bncc_computacao: bnccCompAtual,
          metodologia: d.metodologia || "",
          duracao: d.duracao || "",
          recursos: recursosArray,
          experiencia: d.experiencia || "",
          resultados: d.resultados || "",
          arquivo: null,
          link_material: d.link_material || "",
          anonimo: d.anonimo !== false,
        })

        if (d.arquivo) setExistingFile(d.arquivo)
        setRemoveExistingFile(false)
      } catch {
        Swal.fire("Erro", "Erro ao carregar dados da produção.", "error")
        navigate("/dashboard/minhas-producoes")
      } finally {
        setLoading(false)
      }
    }
    loadData()
  }, [id, navigate])

  const handleChange = (e) =>
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }))
  const handleFileChange = (e) => {
    const file = e.target.files?.[0] || null
    if (file) {
      setRemoveExistingFile(false)
      setFormData((prev) => ({ ...prev, arquivo: file }))
    }
  }

  const handleToggleComp = () => {
    if (!isProfessorComputacao) {
      const next = !mostrarCampoComp
      setMostrarCampoComp(next)
      if (!next) setFormData((prev) => ({ ...prev, bncc_computacao: "" }))
    }
  }

  const toggleRecurso = (recurso) => {
    setFormData((prev) => {
      const exists = prev.recursos.includes(recurso)
      return exists
        ? { ...prev, recursos: prev.recursos.filter((r) => r !== recurso) }
        : { ...prev, recursos: [...prev.recursos, recurso] }
    })
  }

  const addCustomResource = (e) => {
    if ((e.key === "Enter" || e.type === "click") && customResource.trim()) {
      e.preventDefault()
      if (!formData.recursos.includes(customResource.trim())) {
        setFormData((prev) => ({
          ...prev,
          recursos: [...prev.recursos, customResource.trim()],
        }))
      }
      setCustomResource("")
    }
  }

  const handleToggleAutoria = () => {
    setFormData((prev) => ({ ...prev, anonimo: !prev.anonimo }))
  }

  const handleUpdate = async (isDraft) => {
    if (
      !isDraft &&
      (!formData.titulo ||
        !formData.nivel ||
        !formData.categoria ||
        !formData.experiencia)
    ) {
      Swal.fire(
        "Campos Incompletos",
        "Preencha os campos obrigatórios para enviar para revisão.",
        "warning",
      )
      return
    }

    setSubmittingMode(isDraft ? "draft" : "submit")
    const dataToSend = new FormData()
    dataToSend.append("is_draft", String(isDraft))
    dataToSend.append("anonimo", String(formData.anonimo))
    if (removeExistingFile && !formData.arquivo) {
      dataToSend.append("remover_arquivo", "true")
    }

    // Envia todos os campos editáveis (mesmo vazios) para permitir limpar valores salvos no rascunho
    dataToSend.append("titulo", formData.titulo || "")
    dataToSend.append("disciplina", formData.disciplina || "")
    dataToSend.append("nivel_ensino", formData.nivel || "")
    dataToSend.append("modelo_ia", formData.modelo_ia || "")
    dataToSend.append("prompts_ia", formData.prompts_ia || "")
    dataToSend.append("categoria", formData.categoria || "")
    dataToSend.append("bncc", formData.bncc || "")
    dataToSend.append("bncc_computacao", formData.bncc_computacao || "")
    dataToSend.append("metodologia", formData.metodologia || "")
    dataToSend.append("duracao", formData.duracao || "")
    dataToSend.append("experiencia", formData.experiencia || "")
    dataToSend.append("resultados", formData.resultados || "")
    dataToSend.append("link_material", formData.link_material || "")

    if (formData.recursos.length > 0) {
      formData.recursos.forEach((r) => dataToSend.append("recursos", r))
    } else {
      dataToSend.append("recursos", "")
    }

    if (formData.arquivo) {
      dataToSend.append("arquivo", formData.arquivo)
    }

    try {
      await api.put(`api/production/${id}/update/`, dataToSend)
      await Swal.fire({
        icon: "success",
        title: isDraft
          ? isDraftStatus
            ? "Rascunho Salvo!"
            : "Alterações Salvas!"
          : isDraftStatus
            ? "Prática Enviada para Revisão!"
            : "Prática Reenviada!",
        confirmButtonColor: "#762F3D",
      })
      navigate("/dashboard/minhas-producoes")
    } catch (err) {
      Swal.fire(
        "Erro",
        err.response?.data?.erro || "Erro ao atualizar produção.",
        "error",
      )
    } finally {
      setSubmittingMode(null)
    }
  }

  const inputClass =
    "w-full bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-xl px-4 py-3 text-sm focus:border-[#762F3D] dark:focus:border-[#D4AD7A] outline-none transition-all dark:text-white placeholder-slate-400"
  const labelClass =
    "block text-xs font-bold text-[#3B514A] dark:text-[#D7D2C6] mb-2 uppercase tracking-wide flex items-center gap-1.5"

  if (loading)
    return (
      <div className="min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] flex justify-center items-center">
        <div className="animate-pulse text-slate-400 font-bold flex items-center gap-2">
          <Loader2 className="animate-spin" size={24} /> Carregando
          formulário...
        </div>
      </div>
    )

  return (
    <div className="min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] transition-colors duration-200 p-4 md:p-8 pb-20">
      <div className="max-w-[1300px] mx-auto">
        {/* Cabeçalho */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
          <button
            onClick={() => navigate(-1)}
            className="flex items-center gap-2 text-[#546862] dark:text-[#B6C2BC] hover:text-[#762F3D] dark:hover:text-[#D4AD7A] font-bold text-sm transition-colors"
          >
            <ArrowLeft size={18} /> Voltar
          </button>
          <div className="text-left sm:text-right">
            <h1 className="font-editorial text-2xl font-extrabold text-[#263C36] dark:text-[#F3EFE5] tracking-tight">
              {isDraftStatus ? "Continuar Editando Rascunho" : "Corrigir Prática"}
            </h1>
            <p className="text-sm text-[#546862] dark:text-[#B6C2BC]">
              {isDraftStatus
                ? "Termine de preencher seu rascunho e envie quando estiver pronto."
                : "Faça as correções solicitadas pelos revisores e reenvie."}
            </p>
          </div>
        </div>

        {/* Formulário */}
        <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl shadow-sm border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-6 md:p-10">
          {/* Banner Feedback da Revisão (Correção solicitada) */}
          {isCorrectionStatus && feedbackRevisor && (
            <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800/50 p-5 rounded-xl mb-8 flex items-start gap-4">
              <div className="bg-white dark:bg-slate-800 p-2.5 rounded-full shrink-0 shadow-sm border border-red-100 dark:border-red-800/60">
                <AlertCircle size={22} className="text-red-600 dark:text-red-400" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-black text-red-600 dark:text-red-400 uppercase tracking-wider mb-1">
                  Feedback dos Revisores
                </p>
                <p className="text-sm text-red-900 dark:text-red-200 whitespace-pre-wrap leading-relaxed m-0">
                  {feedbackRevisor}
                </p>
              </div>
            </div>
          )}
          {/* Banner Prática Inspirada / Adaptação */}
          {producaoBase && (
            <div className="bg-[#F3EFE5] dark:bg-[#223530] border border-[#C49A65]/45 dark:border-[#C49A65]/30 p-5 rounded-xl mb-8 flex flex-col sm:flex-row items-start sm:items-center gap-4">
              <div className="bg-white dark:bg-slate-800 p-3 rounded-full shrink-0 shadow-sm border border-blue-100 dark:border-blue-800/60">
                <GitMerge
                  size={22}
                  className="text-[#762F3D] dark:text-[#D4AD7A]"
                />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-black text-[#762F3D] dark:text-[#D4AD7A] uppercase tracking-wider mb-1">
                  Prática Inspirada (Adaptação / Releitura)
                </p>
                <p className="text-sm text-[#3B514A] dark:text-[#D7D2C6] m-0 leading-relaxed">
                  Esta produção está sendo feita com inspiração na prática{" "}
                  <a
                    href={`/dashboard/producao/${producaoBase.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-extrabold text-[#762F3D] dark:text-[#D4AD7A] hover:underline inline-flex items-center gap-1"
                  >
                    "{producaoBase.titulo}" <ExternalLink size={13} />
                  </a>
                  {producaoBase.autor ? (
                    <span className="text-[#546862] dark:text-[#B6C2BC]">
                      {" "}(por {producaoBase.autor})
                    </span>
                  ) : null}
                  .
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
            {/* Esquerda (Ficha Técnica) */}
            <div className="lg:col-span-4 flex flex-col gap-6">
              <h3 className="text-base font-extrabold text-[#263C36] dark:text-[#F3EFE5] uppercase tracking-wider flex items-center gap-2 mb-2 pb-3 border-b border-[#C49A65]/25 dark:border-[#C49A65]/20">
                <FileText size={20} className="text-[#762F3D]" /> Ficha Técnica
              </h3>

              <div>
                <label className={labelClass}>
                  Título <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  name="titulo"
                  value={formData.titulo}
                  onChange={handleChange}
                  className={inputClass}
                  placeholder="Ex: Dilemas Éticos com IA"
                />
              </div>

              <div>
                <label className={labelClass}>Disciplina</label>
                <div className="relative flex items-center">
                  <Lock size={16} className="absolute left-4 text-slate-400" />
                  <input
                    type="text"
                    value={formData.disciplina}
                    readOnly
                    className={`${inputClass} pl-10 bg-[#EAE4D6] dark:bg-[#223530]/50 cursor-not-allowed text-slate-500`}
                    title="Não editável"
                  />
                </div>
              </div>

              <div>
                <label className={labelClass}>
                  Nível <span className="text-red-500">*</span>
                </label>
                <select
                  name="nivel"
                  value={formData.nivel}
                  onChange={handleChange}
                  className={`${inputClass} appearance-none cursor-pointer`}
                >
                  <option value="">Selecione...</option>
                  <option value="Fundamental 1">Fundamental 1</option>
                  <option value="Fundamental 2">Fundamental 2</option>
                  <option value="Ensino Médio">Ensino Médio</option>
                  <option value="Ensino Superior">Ensino Superior</option>
                </select>
              </div>

              <div>
                <label className={labelClass}>
                  <Layers size={14} /> Categoria{" "}
                  <span className="text-red-500">*</span>
                </label>
                <select
                  name="categoria"
                  value={formData.categoria}
                  onChange={handleChange}
                  className={`${inputClass} appearance-none cursor-pointer`}
                >
                  <option value="">O que foi criado?</option>
                  <optgroup label="Planejamento">
                    <option value="Plano de Aula">
                      Plano de Aula / Roteiro
                    </option>
                    <option value="Sequência Didática">
                      Sequência Didática
                    </option>
                    <option value="Rubrica de Avaliação">
                      Rubrica de Avaliação
                    </option>
                  </optgroup>
                  <optgroup label="Recursos Didáticos">
                    <option value="Texto de Apoio">
                      Texto de Apoio / Artigo
                    </option>
                    <option value="Slide / Apresentação">
                      Slide / Apresentação
                    </option>
                    <option value="Lista de Exercícios">
                      Lista de Exercícios
                    </option>
                    <option value="Quiz / Questões">
                      Quiz / Banco de Questões
                    </option>
                    <option value="Imagens / Vídeos">Imagens / Vídeos</option>
                  </optgroup>
                  <optgroup label="Atividades Práticas">
                    <option value="Estudo de Caso">Estudo de Caso</option>
                    <option value="Simulação / Roleplay">
                      Simulação / Roleplay
                    </option>
                    <option value="Prompt para Alunos">
                      Prompt para Alunos
                    </option>
                  </optgroup>
                </select>
              </div>

              <div>
                <label className={labelClass}>Modelo de IA</label>
                <input
                  type="text"
                  name="modelo_ia"
                  value={formData.modelo_ia}
                  onChange={handleChange}
                  className={inputClass}
                  placeholder="Ex: ChatGPT-4, Gemini..."
                />
              </div>

              <div>
                <label className={labelClass}>Prompts Utilizados</label>
                <textarea
                  name="prompts_ia"
                  value={formData.prompts_ia}
                  onChange={handleChange}
                  rows="4"
                  className={inputClass}
                  placeholder="Ex: 'Atue como um professor...'"
                />
              </div>

              <div className="mt-2">
                <label className={labelClass}>
                  <UploadCloud size={16} /> Arquivo Anexado
                </label>
                <div className="border-2 border-dashed border-[#C49A65]/45 dark:border-[#C49A65]/30 bg-blue-50/50 dark:bg-blue-900/10 rounded-xl p-6 text-center hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-colors cursor-pointer">
                  <input
                    type="file"
                    id="file-upload"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <label
                    htmlFor="file-upload"
                    className="cursor-pointer flex flex-col items-center w-full"
                  >
                    {formData.arquivo ? (
                      <>
                        <CheckCircle2
                          size={32}
                          className="text-emerald-500 mb-2"
                        />
                        <span className="text-sm font-bold text-[#3B514A] dark:text-[#D7D2C6]">
                          Novo: {formData.arquivo.name}
                        </span>
                      </>
                    ) : existingFile && !removeExistingFile ? (
                      <>
                        <FileText
                          size={32}
                          className="text-[#762F3D] dark:text-[#D4AD7A] mb-2"
                        />
                        <span className="text-sm font-bold text-[#3B514A] dark:text-[#D7D2C6]">
                          Manter atual (clique para trocar)
                        </span>
                      </>
                    ) : (
                      <>
                        <div className="bg-white dark:bg-slate-800 p-3 rounded-full shadow-sm mb-3">
                          <UploadCloud
                            size={24}
                            className="text-[#762F3D] dark:text-[#D4AD7A]"
                          />
                        </div>
                        <span className="text-sm font-bold text-[#762F3D] dark:text-[#D4AD7A]">
                          {existingFile ? "Anexar Novo Arquivo" : "Carregar Arquivo"}
                        </span>
                      </>
                    )}
                  </label>
                </div>
                {existingFile && !removeExistingFile && !formData.arquivo && (
                  <div className="flex items-center justify-between gap-2 mt-2 px-1">
                    <a
                      href={existingFile}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-bold text-[#762F3D] dark:text-[#D4AD7A] hover:underline truncate"
                    >
                      Ver arquivo atual
                    </a>
                    <button
                      type="button"
                      onClick={() => setRemoveExistingFile(true)}
                      className="inline-flex items-center gap-1 text-xs font-bold text-red-600 dark:text-red-400 hover:underline bg-transparent border-none cursor-pointer"
                    >
                      <Trash2 size={12} /> Remover anexo
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label className={labelClass}>
                  <LinkIcon size={14} /> Link Externo (Opcional)
                </label>
                <input
                  type="url"
                  name="link_material"
                  value={formData.link_material}
                  onChange={handleChange}
                  className={inputClass}
                  placeholder="Ex: https://youtu.be/..."
                />
              </div>
            </div>

            {/* Direita (Pedagógico) */}
            <div className="lg:col-span-8 flex flex-col gap-6">
              <h3 className="text-base font-extrabold text-[#263C36] dark:text-[#F3EFE5] uppercase tracking-wider flex items-center gap-2 mb-2 pb-3 border-b border-[#C49A65]/25 dark:border-[#C49A65]/20">
                <BookOpen size={20} className="text-[#762F3D]" /> Detalhamento
                Pedagógico
              </h3>

              <div>
                <label className={labelClass}>
                  {isProfessorComputacao
                    ? "Outros Objetivos (BNCC)"
                    : "BNCC / Objetivos"}
                </label>
                <textarea
                  name="bncc"
                  value={formData.bncc}
                  onChange={handleChange}
                  rows="3"
                  className={inputClass}
                  placeholder="Cite os códigos e objetivos da BNCC relacionados..."
                />
              </div>

              {!isProfessorComputacao && (
                <div
                  onClick={handleToggleComp}
                  className="flex items-center gap-3 p-4 rounded-xl cursor-pointer bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 border border-[#C49A65]/40 dark:border-[#C49A65]/25 hover:border-slate-300 transition-colors"
                >
                  <input
                    type="checkbox"
                    checked={mostrarCampoComp}
                    readOnly
                    className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500"
                  />
                  <span className="font-bold text-sm text-[#3B514A] dark:text-[#D7D2C6]">
                    Esta prática possui interdisciplinaridade com Computação?
                  </span>
                </div>
              )}

              {mostrarCampoComp && (
                <div>
                  <label className={labelClass}>
                    <Cpu size={14} /> BNCC Computação
                  </label>
                  <textarea
                    name="bncc_computacao"
                    value={formData.bncc_computacao}
                    onChange={handleChange}
                    rows="3"
                    className={inputClass}
                    placeholder="Habilidades de computação abordadas..."
                  />
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className={labelClass}>
                    <Wrench size={14} /> Metodologia
                  </label>
                  <input
                    type="text"
                    name="metodologia"
                    value={formData.metodologia}
                    onChange={handleChange}
                    className={inputClass}
                    placeholder="Ex: Sala Invertida, PBL..."
                  />
                </div>
                <div>
                  <label className={labelClass}>
                    <Clock size={14} /> Duração
                  </label>
                  <input
                    type="text"
                    name="duracao"
                    value={formData.duracao}
                    onChange={handleChange}
                    className={inputClass}
                    placeholder="Ex: 50 min, 2 aulas..."
                  />
                </div>
              </div>

              <div>
                <label className={labelClass}>
                  <Package size={14} /> Recursos Didáticos
                </label>
                <div className="flex flex-wrap gap-2 mb-3">
                  {RECURSOS_COMUNS.map((res) => {
                    const isSelected = formData.recursos.includes(res)
                    return (
                      <button
                        key={res}
                        type="button"
                        onClick={() => toggleRecurso(res)}
                        className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors flex items-center gap-1.5 ${isSelected ? "bg-[#762F3D] text-white border-[#762F3D] shadow-md" : "bg-white dark:bg-slate-800 text-[#485E57] dark:text-[#C9C4B6] border-[#C49A65]/40 dark:border-[#C49A65]/25 hover:bg-slate-50"}`}
                      >
                        {res}
                      </button>
                    )
                  })}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Outro recurso..."
                    value={customResource}
                    onChange={(e) => setCustomResource(e.target.value)}
                    onKeyDown={addCustomResource}
                    className={inputClass}
                  />
                  <button
                    type="button"
                    onClick={addCustomResource}
                    className="bg-[#EAE4D6] dark:bg-[#223530] border border-[#C49A65]/40 dark:border-[#C49A65]/25 text-[#485E57] dark:text-[#C9C4B6] px-4 rounded-xl hover:bg-slate-200 transition-colors"
                  >
                    <Plus size={18} />
                  </button>
                </div>

                <div className="flex flex-wrap gap-2 mt-3">
                  {formData.recursos
                    .filter((r) => !RECURSOS_COMUNS.includes(r))
                    .map((res, i) => (
                      <span
                        key={i}
                        className="px-3 py-1 bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-400 rounded-full text-xs font-bold flex items-center gap-2 border border-amber-200 dark:border-amber-800/50"
                      >
                        {res}{" "}
                        <button
                          type="button"
                          onClick={() => toggleRecurso(res)}
                          className="hover:text-amber-500"
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                </div>
              </div>

              <div>
                <label className={labelClass}>
                  <Lightbulb size={14} /> Relato da Experiência
                </label>
                <textarea
                  name="experiencia"
                  value={formData.experiencia}
                  onChange={handleChange}
                  rows="5"
                  className={inputClass}
                  placeholder="Descreva como foi a aplicação em sala de aula, o engajamento dos alunos e os desafios encontrados..."
                />
              </div>

              <div>
                <label className={labelClass}>
                  <Target size={14} /> Resultados Obtidos
                </label>
                <textarea
                  name="resultados"
                  value={formData.resultados}
                  onChange={handleChange}
                  rows="3"
                  className={inputClass}
                  placeholder="Quais foram as evidências de aprendizagem? O que os alunos produziram ou demonstraram?"
                />
              </div>

              {/* AUTORIA BUTTON */}
              <div className="mt-4 flex flex-col md:flex-row items-center justify-between bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 border border-[#C49A65]/40 dark:border-[#C49A65]/25 p-4 rounded-xl gap-4">
                <div>
                  <h4 className="font-bold text-sm text-[#263C36] dark:text-[#F3EFE5] mb-1">
                    Deseja receber os créditos por essa prática?
                  </h4>
                  <p className="text-xs text-[#546862] dark:text-[#B6C2BC]">
                    Por padrão, sua produção será enviada anonimamente para
                    evitar vieses na revisão. Mas você pode assinar a obra se
                    preferir.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleToggleAutoria}
                  className={`shrink-0 flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-sm border transition-all ${
                    !formData.anonimo
                      ? "bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800"
                      : "bg-[#FAF7F0] dark:bg-[#1B2A26] text-[#546862] dark:text-[#B6C2BC] border-[#C49A65]/50 dark:border-[#C49A65]/30"
                  }`}
                >
                  {!formData.anonimo ? (
                    <UserCheck size={16} />
                  ) : (
                    <EyeOff size={16} />
                  )}
                  {!formData.anonimo ? "Assinar Obra" : "Manter Anônimo"}
                </button>
              </div>

              {/* Botões */}
              <div className="flex flex-col-reverse sm:flex-row justify-end gap-4 mt-6 pt-6 border-t border-[#C49A65]/25 dark:border-[#C49A65]/20">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleUpdate(true)}
                  className="flex items-center justify-center gap-2 px-6 py-3 rounded-xl font-bold text-[#3B514A] dark:text-[#D7D2C6] bg-white dark:bg-slate-800 border border-[#C49A65]/40 dark:border-[#C49A65]/25 hover:bg-slate-50 transition-colors disabled:opacity-70"
                >
                  {submittingMode === "draft" ? (
                    <Loader2 className="animate-spin" size={18} />
                  ) : (
                    <Save size={18} />
                  )}
                  {submittingMode === "draft"
                    ? "Salvando..."
                    : isDraftStatus
                      ? "Salvar Rascunho"
                      : "Salvar Alterações"}
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleUpdate(false)}
                  className="flex items-center justify-center gap-2 px-8 py-3 rounded-xl font-bold text-white bg-[#762F3D] hover:bg-[#5E232F] transition-all shadow-md shadow-[#762F3D]/15 disabled:opacity-70"
                >
                  {submittingMode === "submit" ? (
                    <Loader2 className="animate-spin" size={18} />
                  ) : (
                    <Send size={18} />
                  )}
                  {submittingMode === "submit"
                    ? "Enviando..."
                    : isDraftStatus
                      ? "Enviar para Revisão"
                      : "Salvar e Reenviar"}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* ======================= INFORMATIVO DE PDF ======================= */}
        <div className="h-px bg-slate-200 dark:bg-slate-700 my-8 w-full"></div>

        <div className="w-full">
          <div className="bg-gradient-to-r from-emerald-50 to-teal-50 dark:from-emerald-950/30 dark:to-teal-950/30 border border-emerald-200 dark:border-emerald-800/60 rounded-xl p-6 md:p-8 flex flex-col sm:flex-row items-center sm:items-start gap-5 shadow-sm">
            <div className="bg-emerald-100 dark:bg-emerald-900/50 p-4 rounded-full shrink-0 shadow-sm border border-emerald-200 dark:border-emerald-800">
              <Sparkles
                size={32}
                className="text-emerald-700 dark:text-emerald-400"
              />
            </div>
            <div className="text-center sm:text-left">
              <h4 className="text-lg md:text-xl font-black text-emerald-800 dark:text-emerald-300 mb-2 m-0 tracking-tight">
                Sua prática é um Plano de Aula?
              </h4>
              <p className="text-sm text-emerald-700/90 dark:text-emerald-400/90 leading-relaxed m-0 max-w-3xl">
                Que incrível! ✨ Não se preocupe com formatações complexas
                agora, apenas concentre-se em relatar a sua experiência com a
                turma. Assim que você{" "}
                <strong className="text-emerald-800 dark:text-emerald-300 font-extrabold">
                  salvar sua produção
                </strong>
                , o T.E.I.A. vai disponibilizar magicamente um botão especial lá
                nos detalhes da sua prática (na aba "Minhas Produções") para
                gerar e baixar na hora o seu documento em{" "}
                <strong className="text-emerald-800 dark:text-emerald-300 font-extrabold">
                  PDF no padrão oficial (IFB / MEC)
                </strong>
                !
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default EditarProducao

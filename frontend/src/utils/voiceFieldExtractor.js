/**
 * Extrator determinístico instantâneo (<1ms) para preenchimento ao vivo
 * dos campos da ficha de catalogação T.E.I.A enquanto o professor fala.
 */

export const NIVEIS_OPCOES = [
  "Fundamental 1",
  "Fundamental 2",
  "Ensino Médio",
  "Ensino Superior",
]

export const CATEGORIAS_OPCOES = [
  "Plano de Aula",
  "Sequência Didática",
  "Rubrica de Avaliação",
  "Texto de Apoio",
  "Slide / Apresentação",
  "Lista de Exercícios",
  "Quiz / Questões",
  "Imagens / Vídeos",
  "Estudo de Caso",
  "Simulação / Roleplay",
  "Prompt para Alunos",
]

export const RECURSOS_OPCOES = [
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

const DISCIPLINA_REGRAS = [
  ["Língua Portuguesa", [/\bportugu[eê]s\b/i, /\bl[ií]ngua portuguesa\b/i, /\breda[cç][aã]o\b/i, /\bliteratura\b/i]],
  ["Matemática", [/\bmatem[aá]tica\b/i, /\b[aá]lgebra\b/i, /\bgeometria\b/i, /\bfra[cç][oõ]es\b/i]],
  ["História", [/\bhist[oó]ria\b/i]],
  ["Geografia", [/\bgeografia\b/i]],
  ["Ciências", [/\bci[eê]ncias\b/i]],
  ["Biologia", [/\bbiologia\b/i]],
  ["Física", [/\bf[ií]sica\b/i]],
  ["Química", [/\bqu[ií]mica\b/i]],
  ["Computação", [/\bcomputa[cç][aã]o\b/i, /\bprograma[cç][aã]o\b/i, /\bpensamento computacional\b/i, /\brob[oó]tica\b/i]],
  ["Inglês", [/\bingl[eê]s\b/i, /\bl[ií]ngua inglesa\b/i]],
  ["Arte", [/\barte(?:s)?\b/i]],
  ["Educação Física", [/\beduca[cç][aã]o f[ií]sica\b/i]],
  ["Filosofia", [/\bfilosofia\b/i]],
  ["Sociologia", [/\bsociologia\b/i]],
]

const IA_FERRAMENTAS = [
  ["ChatGPT", /\bchat\s*gpt\b|\bgpt[-\s]?[345]\b/i],
  ["Gemini", /\bgemini\b/i],
  ["Claude", /\bclaude\b/i],
  ["Copilot", /\bcopilot\b/i],
  ["Canva IA", /\bcanva\b/i],
  ["Perplexity", /\bperplexity\b/i],
  ["NotebookLM", /\bnotebook\s*lm\b/i],
  ["Midjourney", /\bmidjourney\b/i],
  ["Gamma", /\bgamma\b/i],
  ["Kahoot", /\bkahoot\b/i],
]

const RECURSO_REGRAS = [
  ["Projetor", /\bprojetor\b|\bdatashow\b|\bdata\s*show\b|\bslides?\b/i],
  ["Internet / Wi-Fi", /\binternet\b|\bwi-?fi\b|\bonline\b/i],
  ["Celulares (BYOD)", /\bcelular(?:es)?\b|\bsmartphone(?:s)?\b|\bbyod\b/i],
  ["Laboratório de Informática", /\blaborat[oó]rio\b|\bcomputador(?:es)?\b|\bnotebook(?:s)?\b|\bchromebook(?:s)?\b/i],
  ["Tablets", /\btablet(?:s)?\b|\bipad(?:s)?\b/i],
  ["Quadro Branco", /\bquadro\b|\blousa\b/i],
  ["IA Generativa", /\b(?:ia|i\.a\.)\b|\bintelig[eê]ncia artificial\b|\bchat\s*gpt\b|\bgemini\b|\bclaude\b|\bcopilot\b/i],
  ["Jogos", /\bjogo(?:s)?\b|\bgamifica[cç][aã]o\b|\bquiz\b|\bkahoot\b/i],
  ["Livro Didático", /\blivro(?:s)?\s+did[aá]tico(?:s)?\b|\bapostila\b/i],
]

const BNCC_CODE_RE = /\b((?:EF|EM|EI)\d{2}[A-Z]{2,3}\d{2,3})\b/gi

export function extractLiveFieldsFromSpeech(fullTranscript) {
  const text = (fullTranscript || "").trim()
  if (!text) return {}

  const patch = {
    experiencia: text,
  }

  // Nível de ensino
  if (/\bensino\s+superior\b|\bfaculdade\b|\buniversidade\b|\bgradua[cç][aã]o\b/i.test(text)) {
    patch.nivel = "Ensino Superior"
  } else if (/\bensino\s+m[eé]dio\b|\b[123][º°o]?\s*(?:ano\s+do\s+)?m[eé]dio\b/i.test(text)) {
    patch.nivel = "Ensino Médio"
  } else if (/\bfundamental\s*(?:2|ii)\b|\b[6789][º°o]?\s*ano\b/i.test(text)) {
    patch.nivel = "Fundamental 2"
  } else if (/\bfundamental\s*(?:1|i)\b|\b[12345][º°o]?\s*ano\b|\banos\s+iniciais\b/i.test(text)) {
    patch.nivel = "Fundamental 1"
  }

  // Disciplina
  for (const [label, patterns] of DISCIPLINA_REGRAS) {
    if (patterns.some((re) => re.test(text))) {
      patch.disciplina = label
      break
    }
  }

  // Categoria
  if (/\bsequ[eê]ncia\s+did[aá]tica\b/i.test(text)) {
    patch.categoria = "Sequência Didática"
  } else if (/\br[uú]brica\b/i.test(text)) {
    patch.categoria = "Rubrica de Avaliação"
  } else if (/\bquiz\b|\bquest[oõ]es\b/i.test(text)) {
    patch.categoria = "Quiz / Questões"
  } else if (/\blista\s+de\s+exerc[ií]cios\b|\bexerc[ií]cios\b/i.test(text)) {
    patch.categoria = "Lista de Exercícios"
  } else if (/\bsimula[cç][aã]o\b|\broleplay\b|\bjogo\s+de\s+pap[eé]is\b/i.test(text)) {
    patch.categoria = "Simulação / Roleplay"
  } else if (/\bestudo\s+de\s+caso\b/i.test(text)) {
    patch.categoria = "Estudo de Caso"
  } else if (/\bslide(?:s)?\b|\bapresenta[cç][aã]o\b/i.test(text)) {
    patch.categoria = "Slide / Apresentação"
  } else if (/\btexto\s+de\s+apoio\b/i.test(text)) {
    patch.categoria = "Texto de Apoio"
  } else if (/\bprompt(?:s)?\s+para\s+alunos\b/i.test(text)) {
    patch.categoria = "Prompt para Alunos"
  } else if (/\bplano\s+de\s+aula\b|\baula\b/i.test(text)) {
    patch.categoria = "Plano de Aula"
  }

  // Ferramenta de IA
  const foundIAs = IA_FERRAMENTAS.filter(([, re]) => re.test(text)).map(([name]) => name)
  if (foundIAs.length > 0) {
    patch.modelo_ia = foundIAs.join(", ")
  }

  // Duração
  const durMatch =
    text.match(/\b(\d+\s*(?:aulas?|encontros?|horas?|minutos?|min)\b(?:\s*de\s*\d+\s*(?:minutos?|min|horas?))?)/i) ||
    text.match(/\b((?:uma|duas|tr[eê]s|quatro|cinco)\s+(?:aulas?|encontros?|horas?)(?:\s+de\s+\d+\s*(?:minutos?|min))?)/i)
  if (durMatch) {
    patch.duracao = durMatch[1].trim()
  }

  // Recursos
  const foundRecursos = RECURSO_REGRAS.filter(([, re]) => re.test(text)).map(([label]) => label)
  if (foundRecursos.length > 0) {
    patch.recursos = foundRecursos
  }

  // Códigos BNCC citados explicitamente
  const matches = [...text.matchAll(BNCC_CODE_RE)].map((m) => m[1].toUpperCase())
  if (matches.length > 0) {
    const bncc = []
    const bnccComp = []
    for (const code of matches) {
      if (code.slice(4, 6) === "CO") {
        if (!bnccComp.includes(code)) bnccComp.push(code)
      } else if (!bncc.includes(code)) {
        bncc.push(code)
      }
    }
    if (bncc.length > 0) patch.bncc = bncc.join("\n\n")
    if (bnccComp.length > 0) patch.bncc_computacao = bnccComp.join("\n\n")
  }

  return patch
}

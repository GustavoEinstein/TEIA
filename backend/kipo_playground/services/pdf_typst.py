"""
Serviço de geração de PDFs institucionais em alta performance com Typst (motor em Rust).

Substitui o WeasyPrint (eliminando dependências pesadas Pango/HarfBuzz/GLib/Cairo da imagem Docker)
e compila os 3 documentos oficiais do T.E.I.A diretamente em memória via `sys_inputs` JSON
(100% seguro contra injeção de markup e SSRF):
  1. Plano de Aula institucional (MEC / SEEDF)
  2. Relatório de Impacto Pedagógico (UnB / Extensão)
  3. Relatório de Auditoria de Conformidade LGPD (Art. 37)
"""

import json
import typst


_TEMPLATE_PRODUCAO = r"""
#let d = json(bytes(sys.inputs.data))

#set page(
  paper: "a4",
  margin: (x: 1.5cm, y: 1.5cm),
  footer: align(right, text(size: 9pt, fill: rgb("#475569"))[#context counter(page).display("1 / 1", both: true)]),
)
#set text(size: 9.5pt, fill: rgb("#263c36"), lang: "pt")
#set par(leading: 0.65em)

#align(center)[
  #text(weight: "bold", size: 10pt, fill: rgb("#263c36"))[MINISTÉRIO DA EDUCAÇÃO] \
  #text(weight: "bold", size: 10pt, fill: rgb("#263c36"))[SECRETARIA DE ESTADO DE EDUCAÇÃO DO DISTRITO FEDERAL — SEEDF] \
  #v(4pt)
  #text(weight: "bold", size: 14pt, tracking: 0.8pt, fill: rgb("#762f3d"))[PLANO DE AULA]
]
#v(8pt)

#let lbl(t) = text(weight: "bold", size: 9pt, fill: rgb("#263c36"))[#t]

#table(
  columns: (1fr, 1fr),
  inset: 7pt,
  stroke: 0.7pt + rgb("#263c36"),
  table.cell(colspan: 2, fill: rgb("#f3efe5"))[#text(weight: "bold", size: 9.5pt, fill: rgb("#762f3d"))[IDENTIFICAÇÃO]],
  [#lbl("Curso / Nível:") \ #d.nivel_ensino],
  [#lbl("Componente Curricular:") \ #d.disciplina],
  [#lbl("Módulo, Período, Semestre, Ano:") \ #d.periodo],
  [#lbl("Docente:") \ #text(weight: "bold")[#d.docente]],
  [#lbl("Duração:") \ #d.duracao],
  [#lbl("Conteúdo (Recorte do tema):") \ #d.titulo],

  table.cell(colspan: 2)[
    #lbl("Objetivo Geral:") \
    Desenvolver habilidades práticas e teóricas integradas às diretrizes da BNCC através da aplicação da temática na disciplina de #d.disciplina.
  ],

  table.cell(colspan: 2)[
    #lbl("Objetivos Específicos (BNCC / BNCC Computação):") \
    #d.bncc
    #if d.bncc_computacao != "" [
      \ \ #text(weight: "bold")[BNCC Computação:] #d.bncc_computacao
    ]
  ],

  table.cell(colspan: 2)[
    #lbl("Metodologia de Ensino:") \
    #d.relato
    #if d.metodologia != "" [
      \ \ #text(weight: "bold")[Abordagem Metodológica:] #d.metodologia
    ]
  ],

  table.cell(colspan: 2)[
    #lbl("Recursos Didáticos (IA / Materiais):") \
    #d.recursos_str
    #if d.modelo_ia != "" [
      \ #text(weight: "bold")[Ferramenta/Modelo de IA:] #d.modelo_ia
    ]
    #if d.prompts_ia != "" [
      \ \ #text(weight: "bold")[Prompts Utilizados:] \ #d.prompts_ia
    ]
  ],

  table.cell(colspan: 2)[
    #lbl("Instrumentos e Formas de Avaliação da Aprendizagem:") \
    #d.resultados
  ],

  table.cell(colspan: 2)[
    #lbl("Bibliografia Básica:") \
    BRASIL. Ministério da Educação. Base Nacional Comum Curricular. Brasília: MEC, 2018. \
    #d.disciplina — Orientações Curriculares e Materiais Didáticos de Apoio.
  ],

  table.cell(colspan: 2)[
    #lbl("Bibliografia Complementar:") \
    Documentos institucionais e materiais de apoio pedagógico da Secretaria de Educação.
  ],
)
""".encode("utf-8")


_TEMPLATE_IMPACTO = r"""
#let d = json(bytes(sys.inputs.data))
#let k = d.kpis

#set page(
  paper: "a4",
  margin: (x: 15mm, y: 17mm),
  footer: [
    #set text(size: 8pt, fill: rgb("#64748b"))
    #grid(
      columns: (1fr, auto),
      [T.E.I.A • Universidade de Brasília (UnB) — Dados Agregados Anonimizados (LGPD)],
      [#context [Página #counter(page).display("1 de 1", both: true)]],
    )
  ],
)
#set text(size: 9.2pt, fill: rgb("#263c36"), lang: "pt")

// Cabeçalho institucional
#block(
  width: 100%,
  fill: rgb("#263c36"),
  stroke: (bottom: 2.5pt + rgb("#c49a65")),
  inset: 14pt,
  radius: 8pt,
)[
  #text(size: 8pt, weight: "bold", fill: rgb("#e2c290"), tracking: 1pt)[
    UNIVERSIDADE DE BRASÍLIA (UnB) • PROJETO DE EXTENSÃO E PESQUISA T.E.I.A.
  ] \
  #v(2pt)
  #text(size: 16pt, weight: "bold", fill: rgb("#f3efe5"))[Relatório de Impacto Pedagógico] \
  #v(3pt)
  #text(size: 8.5pt, fill: rgb("#d7d2c6"))[
    Período analisado: *#d.periodo_label* • Emitido em: *#d.gerado_fmt* • Responsável: *#d.solicitante*
  ]
]

#let sec(t) = {
  v(10pt)
  block(
    width: 100%,
    below: 6pt,
    stroke: (bottom: 1.5pt + rgb("#c49a65")),
    inset: (bottom: 3pt),
  )[#text(size: 10.5pt, weight: "bold", fill: rgb("#762f3d"))[#t]]
}

#let kpi(label, val, sub) = block(
  width: 100%,
  fill: rgb("#faf7f0"),
  stroke: 0.7pt + rgb("#d7c3a3"),
  radius: 6pt,
  inset: 8pt,
)[
  #text(size: 7.2pt, weight: "bold", fill: rgb("#546862"))[#upper(label)] \
  #v(2pt)
  #text(size: 15pt, weight: "bold", fill: rgb("#263c36"))[#val] \
  #text(size: 7.5pt, fill: rgb("#485e57"))[#sub]
]

#sec("1. INDICADORES-CHAVE DE IMPACTO (KPIs)")
#grid(
  columns: (1fr, 1fr, 1fr, 1fr),
  gutter: 6pt,
  kpi("Escolas Atendidas", str(k.escolas_atendidas), str(k.docentes_ativos) + " docentes ativos"),
  kpi("Práticas Aprovadas", str(k.producoes_aprovadas), "de " + str(k.total_producoes) + " (" + str(k.taxa_aprovacao) + "% aprov.)"),
  kpi("Reuso Pedagógico", str(k.total_releituras), str(k.taxa_reuso) + "% adaptações/releituras"),
  kpi("Qualidade Média", str(k.media_qualidade_geral) + "/5", str(k.total_avaliacoes) + " avaliações duplo-cego"),
  kpi("Códigos BNCC Únicos", str(k.total_codigos_bncc_unicos), "Habilidades mapeadas"),
  kpi("Engajamento Acervo", str(k.total_curtidas), "curtidas • " + str(k.total_favoritos) + " salvas"),
  kpi("Comunidade & Fórum", str(k.total_topicos_forum), "tópicos • " + str(k.total_comentarios_forum) + " comentários"),
  kpi("Tempo 1ª Revisão", str(d.saude_revisao.tempo_medio_horas) + "h", str(d.saude_revisao.fila_atual) + " na fila"),
)

#sec("2. QUALIDADE PEDAGÓGICA (6 DIMENSÕES DA REVISÃO DUPLO-CEGO)")
#table(
  columns: (2fr, 1fr, 2fr),
  inset: 5pt,
  stroke: 0.5pt + rgb("#cbd5e1"),
  fill: (_, row) => if row == 0 { rgb("#f3efe5") } else if calc.even(row) { rgb("#faf7f0") } else { white },
  [*Dimensão Avaliada*], [*Nota Média (0–5)*], [*Desempenho (%)*],
  ..d.qualidade_dimensoes.map(item => (
    [*#item.label*],
    [#item.media / 5.0],
    [#item.percentual%],
  )).flatten()
)

#grid(
  columns: (1fr, 1fr),
  gutter: 10pt,
  [
    #sec("3. MODELOS DE IA MAIS UTILIZADOS")
    #if d.por_modelo_ia.len() > 0 [
      #table(
        columns: (2fr, auto, auto),
        inset: 4.5pt,
        stroke: 0.5pt + rgb("#cbd5e1"),
        fill: (_, row) => if row == 0 { rgb("#f3efe5") } else if calc.even(row) { rgb("#faf7f0") } else { white },
        [*Ferramenta / IA*], [*Qtd.*], [* % *],
        ..d.por_modelo_ia.map(m => ([#m.modelo], [#m.total], [#m.percentual%])).flatten()
      )
    ] else [
      #text(size: 8.5pt, fill: rgb("#64748b"))[Sem registros no período.]
    ]
  ],
  [
    #sec("4. DISTRIBUIÇÃO POR DISCIPLINA")
    #if d.por_disciplina.len() > 0 [
      #table(
        columns: (2fr, auto, auto, auto),
        inset: 4.5pt,
        stroke: 0.5pt + rgb("#cbd5e1"),
        fill: (_, row) => if row == 0 { rgb("#f3efe5") } else if calc.even(row) { rgb("#faf7f0") } else { white },
        [*Disciplina*], [*Total*], [*Aprov.*], [*Fila*],
        ..d.por_disciplina.map(x => ([#x.disciplina], [#x.total], [#x.aprovadas], [#x.em_revisao])).flatten()
      )
    ] else [
      #text(size: 8.5pt, fill: rgb("#64748b"))[Sem registros no período.]
    ]
  ],
)

#sec("5. HABILIDADES DA BNCC MAIS TRABALHADAS")
#if d.top_bncc.len() > 0 [
  #for item in d.top_bncc [
    #box(
      fill: rgb("#f3efe5"),
      stroke: 0.6pt + rgb("#c49a65"),
      inset: (x: 6pt, y: 2.5pt),
      radius: 10pt,
    )[#text(size: 8pt, weight: "bold", fill: rgb("#762f3d"))[#item.codigo (#item.ocorrencias)]]
    #h(4pt)
  ]
] else [
  #text(size: 8.5pt, fill: rgb("#64748b"))[Nenhum código BNCC padronizado encontrado no período.]
]

#sec("6. EVOLUÇÃO MENSAL")
#table(
  columns: (1fr, 1fr, 1fr, 1fr),
  inset: 4.5pt,
  stroke: 0.5pt + rgb("#cbd5e1"),
  fill: (_, row) => if row == 0 { rgb("#f3efe5") } else if calc.even(row) { rgb("#faf7f0") } else { white },
  [*Mês*], [*Novas Produções*], [*Aprovadas*], [*Novos Docentes*],
  ..d.evolucao_mensal.map(m => ([*#m.label*], [#m.producoes], [#m.aprovadas], [#m.docentes])).flatten()
)

#sec("7. ALCANCE POR ESCOLA (TOP 10)")
#if d.top_escolas.len() > 0 [
  #table(
    columns: (3fr, 1fr, 1fr, 1fr),
    inset: 4.5pt,
    stroke: 0.5pt + rgb("#cbd5e1"),
    fill: (_, row) => if row == 0 { rgb("#f3efe5") } else if calc.even(row) { rgb("#faf7f0") } else { white },
    [*Instituição de Ensino*], [*Docentes*], [*Produções*], [*Aprovadas*],
    ..d.top_escolas.map(e => ([#e.escola], [#e.docentes], [#e.producoes], [#e.aprovadas])).flatten()
  )
] else [
  #text(size: 8.5pt, fill: rgb("#64748b"))[Nenhuma escola informada no período.]
]

#v(8pt)
#block(
  width: 100%,
  fill: rgb("#ecfdf5"),
  stroke: 0.8pt + rgb("#a7f3d0"),
  radius: 6pt,
  inset: 9pt,
)[
  #text(size: 8.2pt, fill: rgb("#065f46"))[
    *Conformidade LGPD (Lei nº 13.709/2018):* Este relatório contém exclusivamente indicadores estatísticos agregados e anonimizados, sem identificação pessoal (PII) de docentes ou revisores, adequado para prestação de contas institucional (UnB / SEEDF / GDF) e publicações científicas.
  ]
]
""".encode("utf-8")


_TEMPLATE_LGPD = r"""
#let r = json(bytes(sys.inputs.data))
#let m = r.metricas
#let p = r.politica_retencao

#set page(
  paper: "a4",
  margin: (x: 14mm, y: 17mm),
  footer: [
    #set text(size: 7.8pt, fill: rgb("#64748b"))
    #grid(
      columns: (1fr, auto),
      [T.E.I.A • UnB • Relatório de Conformidade LGPD],
      [#context [Página #counter(page).display("1 de 1", both: true)]],
    )
  ],
)
#set text(size: 8.8pt, fill: rgb("#0f172a"), lang: "pt")

#block(
  width: 100%,
  stroke: (bottom: 2.5pt + rgb("#c49a65")),
  inset: (bottom: 8pt),
  below: 12pt,
)[
  #box(fill: rgb("#f3efe5"), stroke: 0.6pt + rgb("#c49a65"), inset: (x: 6pt, y: 2.5pt), radius: 4pt)[
    #text(size: 7.2pt, weight: "bold", fill: rgb("#762f3d"))[LGPD (LEI 13.709/2018) • PRESTAÇÃO DE CONTAS (ART. 37)]
  ] \
  #v(4pt)
  #text(size: 14.5pt, weight: "bold", fill: rgb("#263c36"))[Relatório de Auditoria de Dados e Retenção — T.E.I.A.] \
  #v(3pt)
  #text(size: 8.2pt, fill: rgb("#485e57"))[
    *Controlador:* Universidade de Brasília (UnB) | *DPO:* #r.dpo \
    *Emitido em:* #r.emitido_em | *Janela de auditoria:* últimos #r.periodo_dias dias
  ]
]

#let sec(t) = {
  v(10pt)
  block(width: 100%, below: 6pt, stroke: (bottom: 1pt + rgb("#c49a65")), inset: (bottom: 3pt))[
    #text(size: 10.5pt, weight: "bold", fill: rgb("#762f3d"))[#t]
  ]
}

#let kpi(label, val, sub) = block(
  width: 100%,
  fill: rgb("#faf7f0"),
  stroke: 0.7pt + rgb("#d7c3a3"),
  radius: 5pt,
  inset: 7pt,
)[
  #text(size: 7pt, weight: "bold", fill: rgb("#546862"))[#upper(label)] \
  #text(size: 13.5pt, weight: "bold", fill: rgb("#263c36"))[#val] \
  #if sub != "" [#text(size: 7.5pt, fill: rgb("#485e57"))[#sub]]
]

#sec("1. Resumo Executivo e Indicadores de Privacidade")
#grid(
  columns: (1fr, 1fr, 1fr, 1fr),
  gutter: 6pt,
  kpi("Usuários Ativos", str(m.usuarios_ativos), ""),
  kpi("Contas no Limbo", str(m.contas_em_limbo), str(m.limbo_expirados) + " vencida(s)"),
  kpi("Exclusões Concluídas", str(m.exclusoes_concluidas), str(m.desistencias_retorno) + " retorno(s)"),
  kpi("Prod. Anonimizadas", str(m.producoes_anonimizadas), "de " + str(m.producoes_aprovadas_total) + " aprovadas"),
)
#v(4pt)
#block(width: 100%, fill: rgb("#faf7f0"), stroke: (left: 2.5pt + rgb("#762f3d")), inset: 7pt)[
  #text(size: 8.2pt)[
    *Indicadores complementares:* Opt-out de ranking: *#m.usuarios_opt_out_ranking* docente(s) |
    Notificações expiradas pendentes: *#m.notificacoes_expiradas* |
    Eventos LGPD no período: *#m.eventos_auditoria_periodo*.
  ]
]

#sec("2. Política de Retenção Vigente")
#table(
  columns: (2fr, 1.1fr, 2fr),
  inset: 4.5pt,
  stroke: 0.5pt + rgb("#cbd5e1"),
  fill: (_, row) => if row == 0 { rgb("#f3efe5") } else { white },
  [*Parâmetro*], [*Prazo Configurado*], [*Fundamento Legal*],
  [Quarentena de Exclusão (Limbo)], [*#p.dias_limbo_exclusao dias*], [Art. 18 LGPD + Proteção ao Titular],
  [Logs de Acesso e Segurança], [*#p.dias_retencao_logs_acesso dias*], [Art. 15 Marco Civil da Internet (mín. 180d)],
  [Notificações (Lidas / Não Lidas)], [*#p.dias_retencao_notificacoes_lidas d / #p.dias_retencao_notificacoes_nao_lidas d*], [Art. 7º, IX e Art. 15 LGPD],
  [Rascunhos Inativos], [*#p.dias_retencao_rascunhos_inativos dias*], [Art. 15 e Art. 16 LGPD (Minimização)],
  [Consentimento / Auditoria / CRM], [*#p.anos_retencao_consentimentos a / #p.anos_retencao_auditoria_admin a / #p.anos_retencao_crm_diario a*], [Art. 8º, Art. 37 e Art. 7º, II LGPD],
)
#text(size: 8pt, fill: rgb("#475569"))[Última execução da rotina de limpeza: *#p.ultima_limpeza_em*.]

#sec("3. Contas em Quarentena (Limbo)")
#if r.limbo_ativo.len() > 0 [
  #table(
    columns: (1.2fr, 1.5fr, 1.1fr, 0.9fr, 0.7fr, 1fr),
    inset: 4pt,
    stroke: 0.5pt + rgb("#cbd5e1"),
    fill: (_, row) => if row == 0 { rgb("#f3efe5") } else { white },
    [*Protocolo*], [*Contato (Mascarado)*], [*Solicitado em*], [*Expira em*], [*Restam*], [*Aprov./Rasc.*],
    ..r.limbo_ativo.map(item => (
      raw(item.protocolo),
      [#item.contato_mascarado],
      [#item.solicitado_em],
      [#item.expira_em],
      [#if item.expirado [Vencido] else [#item.dias_restantes d]],
      [#item.producoes_aprovadas / #item.producoes_nao_aprovadas],
    )).flatten()
  )
] else [
  #text(size: 8.2pt, fill: rgb("#475569"))[Nenhuma conta encontra-se em período de quarentena (limbo) no momento da emissão.]
]

#sec("4. Histórico de Pedidos de Exclusão (Sem PII de Titulares Eliminados)")
#if r.historico_exclusoes.len() > 0 [
  #table(
    columns: (1.2fr, 0.9fr, 1.1fr, 1.1fr, 1.2fr, 1fr),
    inset: 4pt,
    stroke: 0.5pt + rgb("#cbd5e1"),
    fill: (_, row) => if row == 0 { rgb("#f3efe5") } else { white },
    [*Protocolo*], [*Hash*], [*Status*], [*Solicitado em*], [*Produções*], [*Responsável*],
    ..r.historico_exclusoes.map(item => (
      raw(item.protocolo),
      raw(item.user_hash),
      [#item.status_label],
      [#item.solicitado_em],
      [#item.producoes_aprovadas anon. / #item.producoes_nao_aprovadas excl.],
      [#if item.status == "cancelada" [#item.cancelado_por] else [#item.executado_por]],
    )).flatten()
  )
] else [
  #text(size: 8.2pt, fill: rgb("#475569"))[Nenhum pedido de exclusão registrado até o momento.]
]

#sec("5. Trilha de Auditoria LGPD (Últimos " + str(r.periodo_dias) + " dias)")
#if m.trilha_auditoria_truncada [
  #block(width: 100%, fill: rgb("#faf7f0"), stroke: (left: 2.5pt + rgb("#762f3d")), inset: 6pt)[
    #text(size: 8pt)[Exibindo os *#m.eventos_auditoria_exibidos* eventos mais recentes de *#m.eventos_auditoria_periodo* no período.]
  ]
]
#if r.trilha_auditoria.len() > 0 [
  #table(
    columns: (1fr, 1.3fr, 1fr, 0.9fr, 2.5fr),
    inset: 4pt,
    stroke: 0.5pt + rgb("#cbd5e1"),
    fill: (_, row) => if row == 0 { rgb("#f3efe5") } else { white },
    [*Data/Hora*], [*Ação*], [*Protocolo*], [*Ator*], [*Detalhes*],
    ..r.trilha_auditoria.map(log => (
      [#log.data],
      [*#log.acao*],
      raw(log.protocolo),
      [#log.ator],
      [#log.detalhes],
    )).flatten()
  )
] else [
  #text(size: 8.2pt, fill: rgb("#475569"))[Sem eventos registrados na janela selecionada.]
]

#sec("6. Integridade e Autenticidade do Relatório")
#block(width: 100%, fill: rgb("#faf7f0"), stroke: (left: 2.5pt + rgb("#762f3d")), inset: 7pt)[
  #text(size: 8pt)[*SHA-256 do conteúdo estruturado:*] \
  #text(size: 7.4pt, fill: rgb("#475569"))[#raw(r.sha256_integridade)]
]
""".encode("utf-8")


def _compile_typst(template_bytes: bytes, data: dict) -> bytes:
    """Compila template Typst em memória (motor Rust) passando dados via JSON sys_inputs."""
    serialized = json.dumps(data, ensure_ascii=False, default=str)
    return typst.compile(
        template_bytes,
        sys_inputs={"data": serialized},
        format="pdf",
    )


def render_producao_pdf(
    *,
    producao,
    docente: str,
    nivel_ensino: str,
    relato: str,
    recursos_str: str,
) -> bytes:
    """Gera o Plano de Aula institucional (MEC/SEEDF) em PDF via Typst."""
    payload = {
        "nivel_ensino": str(nivel_ensino or "-"),
        "disciplina": str(getattr(producao, "disciplina", "") or "-"),
        "periodo": str(getattr(producao, "duracao", "") or "1º Semestre"),
        "docente": str(docente or "Não informado"),
        "duracao": str(getattr(producao, "duracao", "") or "2 aulas (100 min)"),
        "titulo": str(getattr(producao, "titulo", "") or "-"),
        "bncc": str(getattr(producao, "bncc", "") or "Não informado."),
        "bncc_computacao": str(getattr(producao, "bncc_computacao", "") or ""),
        "relato": str(relato or "Não informado."),
        "metodologia": str(getattr(producao, "metodologia", "") or ""),
        "recursos_str": str(recursos_str or "-"),
        "modelo_ia": str(getattr(producao, "modelo_ia", "") or ""),
        "prompts_ia": str(getattr(producao, "prompts_ia", "") or ""),
        "resultados": str(
            getattr(producao, "resultados", "")
            or "Avaliação formativa e contínua através da observação direta do desempenho dos estudantes e análise das produções realizadas durante a aula."
        ),
    }
    return _compile_typst(_TEMPLATE_PRODUCAO, payload)


def render_impacto_pdf(data: dict, gerado_fmt: str, solicitante: str) -> bytes:
    """Gera o Relatório Institucional de Impacto Pedagógico (UnB/GDF) em PDF via Typst."""
    payload = {
        **data,
        "gerado_fmt": str(gerado_fmt),
        "solicitante": str(solicitante),
    }
    return _compile_typst(_TEMPLATE_IMPACTO, payload)


def render_lgpd_audit_pdf(relatorio: dict) -> bytes:
    """Gera o Relatório de Auditoria de Conformidade LGPD (Art. 37) em PDF via Typst."""
    return _compile_typst(_TEMPLATE_LGPD, relatorio)

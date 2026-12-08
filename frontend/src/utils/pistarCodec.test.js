import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { pistarToFlow, flowToPistar, exportPistarToSvg } from "./pistarCodec.js"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const seedPath = path.resolve(
  __dirname,
  "../../../backend/kipo_playground/agents/default_teia_istar_model.json",
)

test("pistarCodec preserva round-trip lossless (SD e SR) do modelo oficial T.E.I.A.", () => {
  const original = JSON.parse(fs.readFileSync(seedPath, "utf-8"))

  // 1. Conversão SR completa (todos expandidos)
  const { nodes, edges } = pistarToFlow(original, new Set())
  const roundtrip = flowToPistar(nodes, edges, original, new Set())

  assert.equal(roundtrip.istar, "2.0")
  assert.equal(roundtrip.tool, "pistar.2.1.0")
  assert.equal(roundtrip.actors.length, original.actors.length)
  assert.equal(roundtrip.dependencies.length, original.dependencies.length)

  const origInner = original.actors.reduce((acc, a) => acc + a.nodes.length, 0)
  const rtInner = roundtrip.actors.reduce((acc, a) => acc + a.nodes.length, 0)
  assert.equal(rtInner, origInner)

  // 2. Visão SD (colapsando ator com filhos) preserva filhos no JSON exportado
  const collapsed = new Set(["ag-rust", "role-autor"])
  const sdFlow = pistarToFlow(original, collapsed)
  assert.ok(sdFlow.nodes.length < nodes.length, "Atores colapsados devem ocultar elementos internos na visão SD")
  const sdRoundtrip = flowToPistar(sdFlow.nodes, sdFlow.edges, original, collapsed)
  const sdInner = sdRoundtrip.actors.reduce((acc, a) => acc + a.nodes.length, 0)
  assert.equal(sdInner, origInner, "Elementos internos de atores colapsados devem ser preservados ao salvar")

  // 3. Exportação SVG vetorial válida
  const svg = exportPistarToSvg(original, new Set())
  assert.ok(svg.startsWith("<svg") && svg.includes("</svg>"))
  assert.ok(svg.includes("T.E.I.A."))
})

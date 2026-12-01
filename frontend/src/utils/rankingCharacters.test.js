import { describe, it } from "node:test"
import assert from "node:assert/strict"
import {
  SPECIES_LIST,
  buildCharacterSvgString,
  getAvatarTraits,
  getCharacterSvgBase64DataUrl,
  getCharacterSvgDataUrl,
} from "./rankingCharacters.js"

describe("3D unique avatar generator", () => {
  it("generates deterministic avatars for the same user seed", () => {
    const a = getAvatarTraits(42)
    const b = getAvatarTraits(42)
    assert.equal(a.signature, b.signature)
    assert.equal(getCharacterSvgDataUrl(42), getCharacterSvgDataUrl(42))
  })

  it("assigns 12 distinct species for the first 12 sequential teacher IDs", () => {
    const speciesSet = new Set()
    for (let id = 1; id <= SPECIES_LIST.length; id += 1) {
      speciesSet.add(getAvatarTraits(id).species.id)
    }
    assert.equal(speciesSet.size, SPECIES_LIST.length)
  })

  it("produces 100% unique avatars across 100 sequential teachers", () => {
    const signatures = new Set()
    for (let id = 1; id <= 100; id += 1) {
      signatures.add(getAvatarTraits(id).signature)
    }
    assert.equal(signatures.size, 100)
  })

  it("produces valid SVG and base64 data URLs for canvas export across all 12 species", () => {
    for (let id = 1; id <= 24; id += 1) {
      const svg = buildCharacterSvgString(id, "test", 340)
      assert.ok(svg.startsWith("<svg "))
      assert.ok(svg.endsWith("</svg>"))
      assert.ok(!svg.includes("undefined"))
      assert.ok(!svg.includes("NaN"))
      const b64 = getCharacterSvgBase64DataUrl(id, 340)
      assert.ok(b64.startsWith("data:image/svg+xml;base64,"))
    }
  })
})

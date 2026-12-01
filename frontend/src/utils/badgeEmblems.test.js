import { describe, it } from "node:test"
import assert from "node:assert/strict"
import {
  BADGE_SHAPES,
  BADGE_SYMBOLS,
  BADGE_THEMES,
  buildBadgeSvgString,
  encodeBadgeIcon,
  parseBadgeIcon,
} from "./badgeEmblems.js"

describe("3D badge emblem library", () => {
  it("encodes and parses symbol|theme|shape cleanly", () => {
    const encoded = encodeBadgeIcon("coruja", "safira", "escudo")
    assert.equal(encoded, "coruja|safira|escudo")
    assert.deepEqual(parseBadgeIcon(encoded), {
      symbol: "coruja",
      theme: "safira",
      shape: "escudo",
    })
  })

  it("maps legacy Lucide icon names to 3D emblems without breaking", () => {
    assert.equal(parseBadgeIcon("star").symbol, "estrela")
    assert.equal(parseBadgeIcon("rocket").symbol, "foguete")
    assert.equal(parseBadgeIcon("award").symbol, "medalha")
    assert.equal(parseBadgeIcon("desconhecido").symbol, "trofeu")
  })

  it("generates valid SVG markup for all 18 symbols across themes and shapes", () => {
    for (const sym of BADGE_SYMBOLS) {
      for (const shp of BADGE_SHAPES) {
        const theme = BADGE_THEMES[0].id
        const svg = buildBadgeSvgString(encodeBadgeIcon(sym.id, theme, shp.id), 96)
        assert.ok(svg.startsWith("<svg "))
        assert.ok(svg.endsWith("</svg>"))
        assert.ok(!svg.includes("undefined"))
      }
    }
  })
})

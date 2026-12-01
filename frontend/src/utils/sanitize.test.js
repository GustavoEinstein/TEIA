import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { escapeHtml, isSafeUrl } from "./sanitize.js"

describe("sanitize utilities", () => {
  it("escapes HTML special characters properly", () => {
    assert.equal(
      escapeHtml(`<script>alert("xss" & 'test')</script>`),
      "&lt;script&gt;alert(&quot;xss&quot; &amp; &#039;test&#039;)&lt;/script&gt;",
    )
    assert.equal(escapeHtml(null), "")
    assert.equal(escapeHtml(""), "")
  })

  it("allows only safe URLs and blocks dangerous schemes", () => {
    assert.equal(isSafeUrl("https://teia.cic.unb.br/dashboard"), true)
    assert.equal(isSafeUrl("http://localhost:5173"), true)
    assert.equal(isSafeUrl("mailto:suporte@unb.br"), true)
    assert.equal(isSafeUrl("/dashboard/producao/1"), true)
    assert.equal(isSafeUrl("#secao"), true)

    assert.equal(isSafeUrl("javascript:alert(1)"), false)
    assert.equal(isSafeUrl("  JAVASCRIPT:alert(1)"), false)
    assert.equal(isSafeUrl("data:text/html,<script>alert(1)</script>"), false)
    assert.equal(isSafeUrl("vbscript:msgbox(1)"), false)
    assert.equal(isSafeUrl("file:///etc/passwd"), false)
    assert.equal(isSafeUrl(""), false)
    assert.equal(isSafeUrl(null), false)
  })
})

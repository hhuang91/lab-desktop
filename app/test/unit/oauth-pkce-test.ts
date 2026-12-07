import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createCodeVerifier, getCodeChallenge } from '../../src/lib/oauth-pkce'
import { supportsOAuthPKCE } from '../../src/lib/endpoint-capabilities'
import { getDotComAPIEndpoint } from '../../src/lib/api'

describe('OAuth PKCE', () => {
  it('derives the S256 challenge from the verifier as RFC 7636 specifies', () => {
    // The example in RFC 7636, Appendix B.
    assert.equal(
      getCodeChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'),
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'
    )
  })

  it('makes a new high-entropy verifier for every sign-in', () => {
    const verifiers = new Set(
      Array.from({ length: 20 }, () => createCodeVerifier())
    )
    assert.equal(verifiers.size, 20)
    for (const verifier of verifiers) {
      // 43 to 128 unreserved characters, per RFC 7636 section 4.1.
      assert.match(verifier, /^[A-Za-z0-9\-._~]{43,128}$/)
    }
  })

  it('is used for GitHub.com and GHE.com but not Enterprise Server', () => {
    assert.equal(supportsOAuthPKCE(getDotComAPIEndpoint()), true)
    assert.equal(supportsOAuthPKCE('https://api.customer.ghe.com'), true)
    assert.equal(
      supportsOAuthPKCE('https://enterprise.example.com/api/v3'),
      false
    )
  })
})

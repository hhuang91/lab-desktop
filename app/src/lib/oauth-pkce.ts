import { createHash, randomBytes } from 'crypto'

/**
 * Proof Key for Code Exchange (PKCE, RFC 7636) for browser sign-in.
 *
 * A desktop app can't keep its OAuth client secret secret, so anyone who
 * intercepted an authorization code could redeem it. With PKCE each sign-in
 * makes a one-time verifier and sends only its hash with the authorization
 * request. Redeeming the code then needs the verifier itself, which never
 * leaves the app.
 */

/** A one-time code verifier: 32 random bytes as 43 base64url characters. */
export function createCodeVerifier(): string {
  return randomBytes(32).toString('base64url')
}

/** The S256 code challenge for a verifier, as sent to the authorize page. */
export function getCodeChallenge(verifier: string): string {
  return createHash('sha256').update(verifier, 'ascii').digest('base64url')
}

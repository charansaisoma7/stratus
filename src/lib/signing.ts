/**
 * Compact HMAC-SHA256 signed tokens (`payload.signature`, base64url).
 * Uses Web Crypto so it runs in Node, the Edge runtime and tests alike.
 * Used for demo-mode sessions, upload intents and public share links.
 */

export type SignedPayload = Record<string, unknown> & { exp: number }

const encoder = new TextEncoder()
const decoder = new TextDecoder()

function toBase64Url(bytes: Uint8Array): string {
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/")
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/**
 * Decode a signature, accepting only its one canonical spelling. The last
 * base64url character carries padding bits that decoding ignores, so without
 * this check a few different strings would verify as the same signature.
 */
function signatureBytes(value: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null
  try {
    const bytes = fromBase64Url(value)
    return toBase64Url(bytes) === value ? bytes : null
  } catch {
    // Impossible lengths (one character past a multiple of 4) don't decode.
    return null
  }
}

async function importKey(secret: string) {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  )
}

export async function signToken(payload: SignedPayload, secret: string): Promise<string> {
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)))
  const key = await importKey(secret)
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(body)))
  return `${body}.${toBase64Url(signature)}`
}

/** Returns the payload when the signature is valid and the token has not expired. */
export async function verifyToken<T extends SignedPayload>(
  token: string,
  secret: string,
  now = Date.now(),
): Promise<T | null> {
  const parts = token.split(".")
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null
  const [body, signature] = parts
  const expected = signatureBytes(signature)
  if (!expected) return null
  try {
    const key = await importKey(secret)
    // crypto.subtle.verify compares in constant time
    const valid = await crypto.subtle.verify("HMAC", key, expected, encoder.encode(body))
    if (!valid) return null
    const payload = JSON.parse(decoder.decode(fromBase64Url(body))) as T
    if (typeof payload.exp !== "number" || payload.exp <= now) return null
    return payload
  } catch {
    return null
  }
}

/** HMAC-SHA256 of `value`, base64url. Deterministic: the same input always signs the same. */
export async function signValue(value: string, secret: string): Promise<string> {
  const key = await importKey(secret)
  return toBase64Url(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(value))))
}

/** Constant-time check of a `signValue` signature. */
export async function verifyValue(value: string, signature: string, secret: string) {
  const expected = signatureBytes(signature)
  if (!expected) return false
  try {
    const key = await importKey(secret)
    return await crypto.subtle.verify("HMAC", key, expected, encoder.encode(value))
  } catch {
    return false
  }
}

/** Cryptographically random URL-safe id. */
export function randomId(bytes = 16): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(bytes)))
}

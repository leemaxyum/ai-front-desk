const encoder = new TextEncoder();
const COOKIE = 'okghumo_vendor';
const SESSION_MS = 8 * 60 * 60 * 1000;

function base64url(bytes) {
  let raw = '';
  for (const byte of bytes) raw += String.fromCharCode(byte);
  return btoa(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64url(value) {
  const raw = atob(value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

function equal(a, b) {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}

async function digest(value) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
}

async function signature(secret, payload) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(payload)));
}

export async function passwordMatches(input, expected) {
  if (typeof input !== 'string' || !expected) return false;
  return equal(await digest(input), await digest(expected));
}

export async function sessionCookie(secret, secure = false) {
  const payload = base64url(encoder.encode(JSON.stringify({ expires: Date.now() + SESSION_MS, nonce: crypto.randomUUID() })));
  const proof = base64url(await signature(secret, payload));
  return `${COOKIE}=${payload}.${proof}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MS / 1000}${secure ? '; Secure' : ''}`;
}

export async function hasVendorSession(cookieHeader, secret) {
  if (!secret) return false;
  const token = String(cookieHeader || '').split(';').map((part) => part.trim()).find((part) => part.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  if (!token) return false;
  const [payload, proof, extra] = token.split('.');
  if (!payload || !proof || extra) return false;
  try {
    const actual = fromBase64url(proof);
    if (!equal(actual, await signature(secret, payload))) return false;
    const data = JSON.parse(new TextDecoder().decode(fromBase64url(payload)));
    return Number.isFinite(data.expires) && data.expires > Date.now();
  } catch {
    return false;
  }
}

export function clearSessionCookie(secure = false) {
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`;
}

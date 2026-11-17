import { createHash, randomBytes } from 'node:crypto';

/** Session tokens: 256 random bits, sent to the browser; only their hash is stored. */
export function newSessionToken(): { token: string; tokenHash: Buffer } {
  const token = randomBytes(32).toString('base64url');
  return { token, tokenHash: hashToken(token) };
}

export function hashToken(token: string): Buffer {
  return createHash('sha256').update(token).digest();
}

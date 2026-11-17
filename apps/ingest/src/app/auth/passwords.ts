import { randomBytes } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';

/*
 * Argon2id with the library defaults (m = 19 MiB, t = 2, p = 1), which match
 * OWASP's minimum recommendation. Parameters are stored in each hash, so they
 * can be raised later without breaking existing passwords.
 */

/** Rejects absurd inputs before hashing (Argon2 cost grows with length). */
export const PASSWORD_MAX_LENGTH = 256;

export function hashPassword(password: string): Promise<string> {
  return hash(password);
}

export async function verifyPassword(
  passwordHash: string,
  password: string,
): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

let dummyHash: Promise<string> | undefined;

/**
 * Burns the same time as a real check when the email doesn't exist, so login
 * timing doesn't reveal which emails have accounts.
 */
export async function verifyAgainstDummy(password: string): Promise<false> {
  dummyHash ??= hash(randomBytes(16).toString('hex'));
  await verifyPassword(await dummyHash, password);
  return false;
}

/** Readable random password for admin resets (about 120 bits). */
export function generatePassword(): string {
  return randomBytes(15).toString('base64url');
}

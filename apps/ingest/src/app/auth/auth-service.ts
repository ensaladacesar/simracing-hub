import type { AuthUser } from '@simracing/telemetry-core';
import {
  generatePassword,
  hashPassword,
  verifyAgainstDummy,
  verifyPassword,
} from './passwords';
import { hashToken, newSessionToken } from './tokens';
import type { UserRecord, UserStore } from './user-store';

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Sliding expiry: push the expiry forward at most once a day per session. */
const EXTEND_AFTER_MS = 24 * 60 * 60 * 1000;

export interface ClientMeta {
  ip?: string;
  userAgent?: string;
}

export interface LoggedIn {
  user: AuthUser;
  /** Goes to the browser in the session cookie. */
  token: string;
}

export interface Authenticated {
  user: AuthUser;
  sessionId: string;
}

/** Accounts and login sessions, independent of HTTP. */
export class AuthService {
  constructor(
    private readonly store: UserStore,
    private readonly now: () => number = Date.now,
  ) {}

  async needsSetup(): Promise<boolean> {
    return (await this.store.countUsers()) === 0;
  }

  /** Creates the first account (admin). Null if one already exists. */
  async setup(
    input: { email: string; displayName: string; password: string },
    meta: ClientMeta,
  ): Promise<LoggedIn | null> {
    const user = await this.store.createFirstAdmin({
      email: normaliseEmail(input.email),
      displayName: input.displayName.trim(),
      passwordHash: await hashPassword(input.password),
    });
    return user ? this.startSession(user, meta) : null;
  }

  /** Null for a wrong email or password (indistinguishable on purpose). */
  async login(
    email: string,
    password: string,
    meta: ClientMeta,
  ): Promise<LoggedIn | null> {
    const record = await this.store.findUserByEmail(normaliseEmail(email));
    if (!record) return verifyAgainstDummy(password).then(() => null);
    if (!(await verifyPassword(record.passwordHash, password))) return null;
    await this.store.recordLogin(record.id);
    return this.startSession(toAuthUser(record), meta);
  }

  async authenticate(token: string | undefined): Promise<Authenticated | null> {
    if (!token) return null;
    const found = await this.store.findAuthSession(hashToken(token));
    if (!found) return null;
    const { session, user } = found;
    const remaining = session.expiresAt.getTime() - this.now();
    if (SESSION_TTL_MS - remaining > EXTEND_AFTER_MS) {
      await this.store.extendAuthSession(
        session.id,
        new Date(this.now() + SESSION_TTL_MS),
      );
    }
    return { user, sessionId: session.id };
  }

  async logout(token: string | undefined): Promise<void> {
    if (token) await this.store.deleteAuthSession(hashToken(token));
  }

  /** Changes the password and logs out every other session. */
  async changePassword(
    userId: string,
    currentSessionId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<boolean> {
    const record = await this.store.findUserById(userId);
    if (
      !record ||
      !(await verifyPassword(record.passwordHash, currentPassword))
    ) {
      return false;
    }
    await this.store.setPasswordHash(userId, await hashPassword(newPassword));
    await this.store.deleteUserAuthSessions(userId, currentSessionId);
    return true;
  }

  /** Admin recovery: sets a random password and logs the user out everywhere. */
  async resetPassword(email: string): Promise<string | null> {
    const record = await this.store.findUserByEmail(normaliseEmail(email));
    if (!record) return null;
    const password = generatePassword();
    await this.store.setPasswordHash(record.id, await hashPassword(password));
    await this.store.deleteUserAuthSessions(record.id);
    return password;
  }

  private async startSession(
    user: AuthUser,
    meta: ClientMeta,
  ): Promise<LoggedIn> {
    const { token, tokenHash } = newSessionToken();
    await this.store.createAuthSession({
      userId: user.id,
      tokenHash,
      expiresAt: new Date(this.now() + SESSION_TTL_MS),
      ip: meta.ip,
      userAgent: meta.userAgent?.slice(0, 300),
    });
    return { user, token };
  }
}

function toAuthUser(record: UserRecord): AuthUser {
  return {
    id: record.id,
    email: record.email,
    displayName: record.displayName,
    role: record.role,
  };
}

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

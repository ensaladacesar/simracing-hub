import type { AuthUser } from '@simracing/telemetry-core';

export interface UserRecord extends AuthUser {
  passwordHash: string;
}

export interface AuthSessionRecord {
  id: string;
  userId: string;
  expiresAt: Date;
}

export interface NewUser {
  /** Already normalised (trimmed, lower case). */
  email: string;
  displayName: string;
  passwordHash: string;
}

export interface NewAuthSession {
  userId: string;
  tokenHash: Buffer;
  expiresAt: Date;
  ip?: string;
  userAgent?: string;
}

/** Persistence for accounts and login sessions (Postgres: pg-store.ts). */
export interface UserStore {
  countUsers(): Promise<number>;
  /** Creates the admin only if no user exists yet; null otherwise. Atomic. */
  createFirstAdmin(user: NewUser): Promise<AuthUser | null>;
  findUserByEmail(email: string): Promise<UserRecord | null>;
  findUserById(id: string): Promise<UserRecord | null>;
  setPasswordHash(userId: string, passwordHash: string): Promise<void>;
  recordLogin(userId: string): Promise<void>;

  createAuthSession(session: NewAuthSession): Promise<AuthSessionRecord>;
  /** Only sessions that have not expired. */
  findAuthSession(
    tokenHash: Buffer,
  ): Promise<{ session: AuthSessionRecord; user: AuthUser } | null>;
  extendAuthSession(id: string, expiresAt: Date): Promise<void>;
  deleteAuthSession(tokenHash: Buffer): Promise<void>;
  /** Logs a user out everywhere, optionally keeping one session. */
  deleteUserAuthSessions(
    userId: string,
    keepSessionId?: string,
  ): Promise<number>;
}

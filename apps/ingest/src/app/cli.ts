import { AuthService } from './auth/auth-service';
import type { UserStore } from './auth/user-store';

/**
 * Admin commands, run in place of the service:
 *   node main.js user:reset-password <email>
 * (in Docker: docker compose exec ingest node main.js user:reset-password …)
 */
export const CLI_COMMANDS = ['user:reset-password'] as const;

export function isCliCommand(arg: string | undefined): boolean {
  return (CLI_COMMANDS as readonly string[]).includes(arg ?? '');
}

/** Returns the process exit code; prints to `out`. */
export async function runCli(
  args: string[],
  store: UserStore,
  out: (line: string) => void,
): Promise<number> {
  const [command, email] = args;
  if (command === 'user:reset-password') {
    if (!email) {
      out('Usage: user:reset-password <email>');
      return 2;
    }
    const password = await new AuthService(store).resetPassword(email);
    if (!password) {
      out(`No user with email ${email}`);
      return 1;
    }
    out(`New password for ${email}: ${password}`);
    out(
      "All of this user's sessions were logged out. Change it after logging in.",
    );
    return 0;
  }
  out(`Unknown command: ${command ?? ''}`);
  return 2;
}

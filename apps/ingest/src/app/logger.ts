export type LogFields = Record<string, unknown>;

export interface Logger {
  info(msg: string, fields?: LogFields): void;
  warn(msg: string, fields?: LogFields): void;
  error(msg: string, fields?: LogFields): void;
}

const write =
  (level: string, out: (line: string) => void) =>
  (msg: string, fields?: LogFields) =>
    out(
      `${new Date().toISOString()} ${level} ${msg}` +
        (fields ? ` ${JSON.stringify(fields)}` : ''),
    );

export const consoleLogger: Logger = {
  info: write('INFO ', console.log),
  warn: write('WARN ', console.warn),
  error: write('ERROR', console.error),
};

export const silentLogger: Logger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

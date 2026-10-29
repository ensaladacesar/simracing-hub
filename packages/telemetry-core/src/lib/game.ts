/** Games the hub knows how to ingest. */
export const GAME_IDS = [
  'forza-motorsport',
  'forza-horizon',
  'ea-wrc',
  'f1',
  'ac-rally',
] as const;

export type GameId = (typeof GAME_IDS)[number];

export const GAME_LABELS: Record<GameId, string> = {
  'forza-motorsport': 'Forza Motorsport',
  'forza-horizon': 'Forza Horizon',
  'ea-wrc': 'EA Sports WRC',
  f1: 'F1',
  'ac-rally': 'Assetto Corsa Rally',
};

export function isGameId(value: unknown): value is GameId {
  return (
    typeof value === 'string' && (GAME_IDS as readonly string[]).includes(value)
  );
}

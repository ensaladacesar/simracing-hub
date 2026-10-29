import { GAME_IDS, GAME_LABELS, isGameId } from './game';

describe('game', () => {
  it('has a label for every game', () => {
    for (const id of GAME_IDS) {
      expect(GAME_LABELS[id]).toBeTruthy();
    }
  });

  it('validates game ids', () => {
    expect(isGameId('forza-horizon')).toBe(true);
    expect(isGameId('gran-turismo-7')).toBe(false);
    expect(isGameId(42)).toBe(false);
  });
});

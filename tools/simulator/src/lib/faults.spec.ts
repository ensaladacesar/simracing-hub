import { parseFault } from './faults';

describe('parseFault', () => {
  it('parses a valid fault spec', () => {
    expect(parseFault('late-brake:corner=3:meters=15')).toEqual({
      kind: 'late-brake',
      corner: 3,
      meters: 15,
    });
    expect(parseFault('timid-exit:corner=1:meters=20')).toEqual({
      kind: 'timid-exit',
      corner: 1,
      meters: 20,
    });
  });

  it.each([
    ['unknown-kind:corner=1:meters=1'],
    ['late-brake:corner=0:meters=1'],
    ['late-brake:corner=1.5:meters=1'],
    ['late-brake:corner=1:meters=0'],
    ['late-brake:corner=1:meters=-5'],
    ['late-brake:meters=1'],
    ['late-brake:corner=1'],
  ])('rejects %s', (spec) => {
    expect(() => parseFault(spec)).toThrow();
  });
});

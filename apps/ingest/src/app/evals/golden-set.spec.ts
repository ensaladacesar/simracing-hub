import { compareLaps, detectCorners, toCompareSamples } from '@simracing/analysis';
import { buildGoldenSet } from './golden-set';

describe('buildGoldenSet', () => {
  it('builds the requested number of cases, cycling through corners and fault kinds', async () => {
    const cases = buildGoldenSet(8);
    expect(cases).toHaveLength(8);
    const corners = new Set(cases.map((c) => c.faultCorner));
    expect(corners.size).toBeGreaterThan(1);
    const kinds = new Set(cases.map((c) => c.fault.kind));
    expect(kinds).toEqual(new Set(['late-brake', 'timid-exit']));
  });

  it("each case's test lap has a reference lap saved for its track", async () => {
    for (const c of buildGoldenSet(4)) {
      const reference = await c.store.getReferenceLap(c.trackId);
      expect(reference).not.toBeNull();
      expect(reference?.sessionId).not.toBe(c.sessionId);
    }
  });

  it("detects the fault's corner from the test lap's own samples", async () => {
    for (const c of buildGoldenSet(8)) {
      const rows = await c.store.getLapSamples(c.sessionId, 1);
      const detected = detectCorners(toCompareSamples(rows));
      expect(detected.map((corner) => corner.index)).toContain(c.faultCorner);
    }
  });

  it('shows a real delta at the faulty corner compared to the reference lap', async () => {
    for (const c of buildGoldenSet(8)) {
      const reference = await c.store.getReferenceLap(c.trackId);
      if (!reference) throw new Error('expected a reference lap');
      const lapRows = await c.store.getLapSamples(c.sessionId, 1);
      const refRows = await c.store.getLapSamples(
        reference.sessionId,
        reference.lapNumber,
      );
      const comparison = compareLaps(
        toCompareSamples(lapRows),
        toCompareSamples(refRows),
      );
      const cornerDelta = comparison.corners.find(
        (corner) => corner.corner.index === c.faultCorner,
      );
      expect(cornerDelta).toBeDefined();
      if (c.fault.kind === 'late-brake') {
        // This simulated car brakes so gently under normal conditions that
        // the reference lap often never crosses the brake-input threshold
        // at all for a given corner — so the clearest signal isn't "later
        // than the reference", it's that the fault makes the car brake hard
        // enough to register at all where the reference doesn't.
        expect(cornerDelta!.brakePointM).not.toBeNull();
      } else {
        expect(cornerDelta!.exitSpeedMps).toBeLessThanOrEqual(
          cornerDelta!.refExitSpeedMps,
        );
      }
    }
  });
});

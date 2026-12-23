/**
 * Known, deliberately-injected driving mistakes: the ground truth that the
 * deterministic analysis (and later, the LLM debrief) should be able to
 * recover from the resulting samples.
 */
export interface Fault {
  kind: 'late-brake' | 'timid-exit';
  /** 1-based, in lap order (`track.corners[0]` is corner 1). */
  corner: number;
  /** How far late/how long the mistake lasts, in metres. */
  meters: number;
}

const FAULT_KINDS: Fault['kind'][] = ['late-brake', 'timid-exit'];

/** Parses a `--fault` flag, e.g. `"late-brake:corner=3:meters=15"`. */
export function parseFault(spec: string): Fault {
  const [kind, ...params] = spec.split(':');
  if (!FAULT_KINDS.includes(kind as Fault['kind'])) {
    throw new Error(
      `Unknown fault kind "${kind}" (expected ${FAULT_KINDS.join(' or ')})`,
    );
  }
  const values = Object.fromEntries(
    params.map((p) => {
      const eq = p.indexOf('=');
      return eq === -1 ? [p, ''] : [p.slice(0, eq), p.slice(eq + 1)];
    }),
  );
  const corner = Number(values['corner']);
  const meters = Number(values['meters']);
  if (!Number.isInteger(corner) || corner < 1) {
    throw new Error(`Invalid "corner" in fault "${spec}" (must be >= 1)`);
  }
  if (!(meters > 0)) {
    throw new Error(`Invalid "meters" in fault "${spec}" (must be > 0)`);
  }
  return { kind: kind as Fault['kind'], corner, meters };
}

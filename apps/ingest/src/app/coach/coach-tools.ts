import { betaZodTool } from '@anthropic-ai/sdk/helpers/beta/zod';
import { compareLaps, detectCorners, toCompareSamples } from '@simracing/analysis';
import { z } from 'zod';
import type { TelemetryStore } from '../db/store';

/** Sessions aren't scoped by driver; this just bounds how many the model gets at once. */
const MAX_SESSIONS = 20;

/**
 * Read-only tools the coach agent uses to explore a driver's telemetry
 * history before proposing a practice plan. `userId` scopes only
 * `get_driver_profile`, since sessions/laps aren't partitioned by driver.
 */
export function createCoachTools(store: TelemetryStore, userId: string) {
  const listSessions = betaZodTool({
    name: 'list_sessions',
    description:
      "Lists recent telemetry sessions, newest first, with each session's game, track, car and lap count. Pass trackId to narrow to past sessions on the same track being coached.",
    inputSchema: z.object({
      limit: z.number().int().min(1).max(MAX_SESSIONS).optional(),
      trackId: z.string().optional(),
    }),
    run: async ({ limit, trackId }) => {
      const sessions = await store.listSessions({ limit: limit ?? MAX_SESSIONS });
      const filtered = trackId
        ? sessions.filter((s) => s.trackId === trackId)
        : sessions;
      return JSON.stringify(filtered);
    },
  });

  const getLapSummary = betaZodTool({
    name: 'get_lap_summary',
    description:
      "Gets one lap's own time and validity within a session, plus the session's track and car.",
    inputSchema: z.object({
      sessionId: z.string(),
      lapNumber: z.number().int().min(0),
    }),
    run: async ({ sessionId, lapNumber }) => {
      const session = await store.getSession(sessionId);
      const lap = session?.laps.find((l) => l.lapNumber === lapNumber);
      if (!session || !lap) {
        return JSON.stringify({ error: 'lap not found' });
      }
      return JSON.stringify({
        trackId: session.trackId,
        carId: session.carId,
        ...lap,
      });
    },
  });

  const compareLapsTool = betaZodTool({
    name: 'compare_laps',
    description:
      "Compares one lap against a reference lap by distance: total time delta and, per corner, brake point/min speed/exit speed deltas. Omit refSessionId and refLapNumber to use the track's saved reference lap.",
    inputSchema: z.object({
      sessionId: z.string(),
      lapNumber: z.number().int().min(0),
      refSessionId: z.string().optional(),
      refLapNumber: z.number().int().min(0).optional(),
    }),
    run: async ({ sessionId, lapNumber, refSessionId, refLapNumber }) => {
      let refSession = refSessionId;
      let refLap = refLapNumber;
      if (refSession === undefined || refLap === undefined) {
        const session = await store.getSession(sessionId);
        const reference = session?.trackId
          ? await store.getReferenceLap(session.trackId)
          : null;
        if (!reference) {
          return JSON.stringify({ error: 'no reference lap set for this track' });
        }
        refSession = reference.sessionId;
        refLap = reference.lapNumber;
      }
      const [lapRows, refRows] = await Promise.all([
        store.getLapSamples(sessionId, lapNumber),
        store.getLapSamples(refSession, refLap),
      ]);
      const lapSamples = toCompareSamples(lapRows);
      const refSamples = toCompareSamples(refRows);
      if (lapSamples.length === 0 || refSamples.length === 0) {
        return JSON.stringify({ error: 'lap not found' });
      }
      const comparison = compareLaps(lapSamples, refSamples);
      // deltaByDistance is a dense per-sample curve for charting; the coach
      // only needs the totals and the per-corner breakdown.
      return JSON.stringify({
        deltaTotalS: comparison.deltaTotalS,
        corners: comparison.corners,
      });
    },
  });

  const getCornerStats = betaZodTool({
    name: 'get_corner_stats',
    description:
      "Detects this lap's own corners (position, apex speed, direction) from its steering and lateral-acceleration trace, without needing a reference lap.",
    inputSchema: z.object({
      sessionId: z.string(),
      lapNumber: z.number().int().min(0),
    }),
    run: async ({ sessionId, lapNumber }) => {
      const rows = await store.getLapSamples(sessionId, lapNumber);
      const samples = toCompareSamples(rows);
      if (samples.length === 0) {
        return JSON.stringify({ error: 'lap not found' });
      }
      return JSON.stringify(detectCorners(samples));
    },
  });

  const getDriverProfile = betaZodTool({
    name: 'get_driver_profile',
    description:
      'Gets what the coach already remembers about this driver on a track: past issues, the advice given, and whether it worked.',
    inputSchema: z.object({
      trackId: z.string(),
    }),
    run: async ({ trackId }) => {
      const memory = await store.getDriverMemory(userId, trackId);
      return JSON.stringify(memory ?? { entries: [] });
    },
  });

  return [
    listSessions,
    getLapSummary,
    compareLapsTool,
    getCornerStats,
    getDriverProfile,
  ];
}

import { encodePacket, type Layout } from '../binary';
import { F1_HEADER, F1_PACKET_FORMAT, F1_PACKET_SIZES } from './layouts';

export interface F1HeaderValues {
  packetFormat?: number;
  sessionUID?: number;
  sessionTime?: number;
  frameIdentifier?: number;
  playerCarIndex?: number;
}

/**
 * Builds a full-size F1 packet: header plus one car's data at its index in
 * the per-car array (other cars stay zeroed). For tests and the simulator.
 */
export function encodeF1Packet<N extends string>(
  packetId: number,
  carLayout: Layout<N>,
  stride: number,
  values: Partial<Record<N, number>>,
  header: F1HeaderValues = {},
): Uint8Array {
  const size = F1_PACKET_SIZES[packetId];
  if (size === undefined) throw new Error(`No size for F1 packet ${packetId}`);
  const player = header.playerCarIndex ?? 0;
  const packet = new Uint8Array(size);
  packet.set(
    encodePacket(F1_HEADER, {
      packetFormat: header.packetFormat ?? F1_PACKET_FORMAT,
      gameYear: 25,
      packetId,
      sessionUID: header.sessionUID ?? 1,
      sessionTime: header.sessionTime ?? 0,
      frameIdentifier: header.frameIdentifier ?? 0,
      playerCarIndex: player,
      secondaryPlayerCarIndex: 255,
    }),
  );
  packet.set(
    encodePacket(carLayout, values),
    F1_HEADER.packetSize + player * stride,
  );
  return packet;
}

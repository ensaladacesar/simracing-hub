/**
 * Helpers to describe fixed binary packet layouts as an ordered field list,
 * the same way game vendors document them. Offsets are derived from the list,
 * never written by hand.
 */

export type FieldType =
  | 's8'
  | 'u8'
  | 's16'
  | 'u16'
  | 's32'
  | 'u32'
  | 'f32'
  /** Read as a JS number: exact up to 2^53, plenty for counters. */
  | 'u64'
  | 'f64'
  /** One byte, 0 = false. Read as 0 or 1. */
  | 'bool';

export const FIELD_SIZES: Record<FieldType, number> = {
  s8: 1,
  u8: 1,
  s16: 2,
  u16: 2,
  s32: 4,
  u32: 4,
  f32: 4,
  u64: 8,
  f64: 8,
  bool: 1,
};

export type FieldSpec = readonly (readonly [name: string, type: FieldType])[];

export interface FieldInfo {
  offset: number;
  type: FieldType;
}

export interface Layout<N extends string> {
  fields: Record<N, FieldInfo>;
  /** Bytes covered by the declared fields. */
  dataSize: number;
  /** Bytes on the wire, including trailing padding. */
  packetSize: number;
}

/** Packed (no alignment) layout. `packetSize` accounts for trailing padding. */
export function defineLayout<const S extends FieldSpec>(
  spec: S,
  packetSize?: number,
): Layout<S[number][0]> {
  const fields = {} as Record<S[number][0], FieldInfo>;
  let offset = 0;
  for (const [name, type] of spec) {
    if (name in fields) {
      throw new Error(`Duplicate field "${name}" in layout`);
    }
    fields[name as S[number][0]] = { offset, type };
    offset += FIELD_SIZES[type];
  }
  const size = packetSize ?? offset;
  if (size < offset) {
    throw new Error(
      `Packet size ${size} is smaller than its fields (${offset})`,
    );
  }
  return { fields, dataSize: offset, packetSize: size };
}

/** All values in game packets are little-endian. */
export function readField(view: DataView, { offset, type }: FieldInfo): number {
  switch (type) {
    case 's8':
      return view.getInt8(offset);
    case 'u8':
      return view.getUint8(offset);
    case 's16':
      return view.getInt16(offset, true);
    case 'u16':
      return view.getUint16(offset, true);
    case 's32':
      return view.getInt32(offset, true);
    case 'u32':
      return view.getUint32(offset, true);
    case 'f32':
      return view.getFloat32(offset, true);
    case 'u64':
      return Number(view.getBigUint64(offset, true));
    case 'f64':
      return view.getFloat64(offset, true);
    case 'bool':
      return view.getUint8(offset) === 0 ? 0 : 1;
  }
}

export function writeField(
  view: DataView,
  { offset, type }: FieldInfo,
  value: number,
): void {
  switch (type) {
    case 's8':
      return view.setInt8(offset, value);
    case 'u8':
      return view.setUint8(offset, value);
    case 's16':
      return view.setInt16(offset, value, true);
    case 'u16':
      return view.setUint16(offset, value, true);
    case 's32':
      return view.setInt32(offset, value, true);
    case 'u32':
      return view.setUint32(offset, value, true);
    case 'f32':
      return view.setFloat32(offset, value, true);
    case 'u64':
      return view.setBigUint64(offset, BigInt(Math.trunc(value)), true);
    case 'f64':
      return view.setFloat64(offset, value, true);
    case 'bool':
      return view.setUint8(offset, value ? 1 : 0);
  }
}

/** Typed field reader over a packet. Respects `byteOffset` of pooled buffers. */
export function createReader<N extends string>(
  layout: Layout<N>,
  data: Uint8Array,
): (name: N) => number {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  return (name) => readField(view, layout.fields[name]);
}

/** Builds a packet from field values; missing fields are zero. */
export function encodePacket<N extends string>(
  layout: Layout<N>,
  values: Partial<Record<N, number>>,
): Uint8Array {
  const data = new Uint8Array(layout.packetSize);
  const view = new DataView(data.buffer);
  for (const name of Object.keys(values) as N[]) {
    const value = values[name];
    if (value !== undefined) {
      writeField(view, layout.fields[name], value);
    }
  }
  return data;
}

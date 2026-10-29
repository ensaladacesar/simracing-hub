import { createReader, defineLayout, encodePacket } from './binary';

describe('binary', () => {
  const layout = defineLayout(
    [
      ['a', 'u8'],
      ['b', 's16'],
      ['c', 'f32'],
      ['d', 'u32'],
      ['e', 's8'],
    ],
    16,
  );

  it('derives packed offsets and sizes', () => {
    expect(layout.fields.a.offset).toBe(0);
    expect(layout.fields.b.offset).toBe(1);
    expect(layout.fields.c.offset).toBe(3);
    expect(layout.fields.d.offset).toBe(7);
    expect(layout.fields.e.offset).toBe(11);
    expect(layout.dataSize).toBe(12);
    expect(layout.packetSize).toBe(16);
  });

  it('round-trips little-endian values', () => {
    const packet = encodePacket(layout, {
      a: 200,
      b: -1234,
      c: 1.5,
      d: 4_000_000_000,
      e: -100,
    });
    expect(packet.byteLength).toBe(16);
    expect(packet[1]).toBe(0x2e); // -1234 = 0xfb2e, low byte first
    const read = createReader(layout, packet);
    expect(read('a')).toBe(200);
    expect(read('b')).toBe(-1234);
    expect(read('c')).toBe(1.5);
    expect(read('d')).toBe(4_000_000_000);
    expect(read('e')).toBe(-100);
  });

  it('reads from a view with a non-zero byteOffset', () => {
    const packet = encodePacket(layout, { b: 42 });
    const pooled = new Uint8Array(64);
    pooled.set(packet, 20);
    const read = createReader(layout, pooled.subarray(20, 36));
    expect(read('b')).toBe(42);
  });

  it('rejects invalid layouts', () => {
    expect(() => defineLayout([['a', 'u32']], 2)).toThrow();
    expect(() =>
      defineLayout([
        ['a', 'u8'],
        ['a', 'u8'],
      ]),
    ).toThrow();
  });
});

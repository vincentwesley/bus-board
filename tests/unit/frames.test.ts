import { describe, expect, it } from "vitest";
import { demoPayload } from "../../src/shared/demo";
import { decodeFrames, encodeFrames } from "../../src/shared/frames";
import { PALETTE, renderPages } from "../../src/shared/render";
import { sgt } from "./helpers";

const now = sgt(2024, 8, 14, 12);

describe("frames codec", () => {
  const p = demoPayload(now);
  const buf = encodeFrames(p, now, { pollS: 20, sleepS: 0 });
  const d = decodeFrames(buf);

  it("header fields and size", () => {
    expect(d).toMatchObject({ width: 64, height: 32, sets: 3, pageMs: 4000, pollS: 20, sleepS: 0, serverEpochS: Math.floor(now / 1000), brightness: 255, flags: 1 });
    expect(buf.length).toBe(70 + d.sets * d.pages * 64 * 32 / 2);
    expect(d.palette).toEqual(PALETTE("amber"));
  });
  it("roundtrips pixels", () => {
    expect(d.frames).toHaveLength(3);
    expect(d.frames[0]).toEqual(renderPages(p, now, 64, 32));
  });
  it("dim mode scales brightness, off sets flag", () => {
    expect(decodeFrames(encodeFrames({ ...p, mode: "dim" }, now, { pollS: 20, sleepS: 5 })).brightness).toBe(64);
    const off = decodeFrames(encodeFrames({ ...p, mode: "off" }, now, { pollS: 20, sleepS: 5 }));
    expect(off.flags & 2).toBe(2);
    expect(off.sleepS).toBe(5);
  });
  it("throws on bad magic or length", () => {
    const bad = buf.slice();
    bad[0] = 0x58;
    expect(() => decodeFrames(bad)).toThrow();
    expect(() => decodeFrames(buf.slice(0, buf.length - 1))).toThrow();
    expect(() => decodeFrames(new Uint8Array(10))).toThrow();
  });
});

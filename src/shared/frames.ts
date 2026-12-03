import { PALETTE, renderPages } from "./render";
import { MIN } from "./schedule";
import { isStale } from "./timing";
import type { DisplayPayload } from "./types";

const HEAD = 70;
export type DecodedFrames = {
  width: number; height: number; pages: number; sets: number; pageMs: number; pollS: number; sleepS: number;
  serverEpochS: number; brightness: number; flags: number; palette: [number, number, number][]; frames: Uint8Array[][];
};

export function encodeFrames(payload: DisplayPayload, now: number, opts: { pollS: number; sleepS: number; pageMs?: number }): Uint8Array {
  const width = payload.display.width;
  const height = 32;
  const sets = [0, 1, 2].map((k) =>
    renderPages({ ...payload, fetchedAt: payload.fetchedAt + k * MIN }, now + k * MIN, width, height),
  );
  const pages = Math.max(...sets.map((s) => s.length));
  const fb = (width * height) / 2;
  const out = new Uint8Array(HEAD + 3 * pages * fb);
  const dv = new DataView(out.buffer);
  out.set([0x42, 0x42, 0x46, 0x31, width, height, pages, 3]);
  dv.setUint16(8, opts.pageMs ?? 4000, true);
  dv.setUint16(10, opts.pollS, true);
  dv.setUint32(12, opts.sleepS, true);
  dv.setUint32(16, Math.floor(now / 1000), true);
  const f = payload.display.brightness / 100 * 255 * (payload.mode === "dim" ? 0.25 : 1);
  out[20] = Math.max(0, Math.min(255, Math.round(f)));
  out[21] = (payload.demo ? 1 : 0) | (payload.mode === "off" ? 2 : 0) | (isStale(payload, now) ? 4 : 0);
  PALETTE(payload.display.theme).forEach((c, i) => out.set(c, 22 + i * 3));
  sets.forEach((set, si) => {
    for (let pi = 0; pi < pages; pi++) {
      const px = set[Math.min(pi, set.length - 1)];
      let o = HEAD + (si * pages + pi) * fb;
      for (let i = 0; i < px.length; i += 2) out[o++] = (px[i] << 4) | (px[i + 1] & 15);
    }
  });
  return out;
}

export function decodeFrames(buf: Uint8Array): DecodedFrames {
  if (buf.length < HEAD || String.fromCharCode(buf[0], buf[1], buf[2], buf[3]) !== "BBF1") throw new Error("Bad frame data (magic)");
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const [width, height, pages, sets] = [buf[4], buf[5], buf[6], buf[7]];
  const fb = (width * height) / 2;
  if (!Number.isInteger(fb) || buf.length !== HEAD + sets * pages * fb) throw new Error("Bad frame data (length)");
  const palette: [number, number, number][] = [];
  for (let i = 0; i < 16; i++) palette.push([buf[22 + i * 3], buf[23 + i * 3], buf[24 + i * 3]]);
  const frames: Uint8Array[][] = [];
  for (let s = 0; s < sets; s++) {
    const set: Uint8Array[] = [];
    for (let p = 0; p < pages; p++) {
      const px = new Uint8Array(width * height);
      const o = HEAD + (s * pages + p) * fb;
      for (let i = 0; i < fb; i++) {
        px[i * 2] = buf[o + i] >> 4;
        px[i * 2 + 1] = buf[o + i] & 15;
      }
      set.push(px);
    }
    frames.push(set);
  }
  return {
    width, height, pages, sets, pageMs: dv.getUint16(8, true), pollS: dv.getUint16(10, true), sleepS: dv.getUint32(12, true),
    serverEpochS: dv.getUint32(16, true), brightness: buf[20], flags: buf[21], palette, frames,
  };
}

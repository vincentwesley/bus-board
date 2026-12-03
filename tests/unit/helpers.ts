/** Epoch ms for an SGT wall-clock time. 2024-08-14 is a Wednesday. */
export const sgt = (y: number, mo: number, d: number, h: number, mi = 0, s = 0) => Date.UTC(y, mo - 1, d, h - 8, mi, s);

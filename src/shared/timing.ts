// Shared timing constants: polling, staleness and upstream cache TTLs (one place so client and Worker agree).
export const DEFAULT_POLL_MS = 20000; // client fallback when the server gives no interval
export const MIN_POLL_MS = 5000;
export const BACKOFF_CAP_MS = 300000; // 5 min
export const MAX_SLEEP_POLL_MS = 30 * 60000; // longest wait while the board sleeps
export const DEFAULT_SERVER_POLL_S = 60; // Worker POLL_SECONDS default
export const MIN_SERVER_POLL_S = 10;

export const BUS_TTL_S = 20;
export const ALERTS_TTL_S = 60;
export const CROWD_TTL_S = 300;
export const STOP_SERVICES_TTL_S = 60;
export const STOP_INFO_TTL_S = 86400;

export const STALE_MS = 60000;
export const isStale = (p: { fetchedAt: number }, now: number): boolean => now - p.fetchedAt > STALE_MS;

/** Next poll delay from a frame header's pollS (0 = unset). */
export const framePollMs = (pollS: number): number => Math.max(MIN_POLL_MS, pollS * 1000 || DEFAULT_POLL_MS);

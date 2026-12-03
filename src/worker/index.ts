export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  DEMO: string;
  LTA_ACCOUNT_KEY?: string;
}

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export default {
  async fetch(req, env): Promise<Response> {
    const { pathname } = new URL(req.url);
    if (pathname.startsWith("/api/")) return json({ error: "not_found" }, 404);
    return env.ASSETS.fetch(req);
  },
  async scheduled(): Promise<void> {
    // stub: weekly refresh of bundled stop data
  },
} satisfies ExportedHandler<Env>;

/**
 * NBA Stats — shared favorites sync Worker (Cloudflare KV version).
 *
 * Stores one shared favorites list in Cloudflare KV. No GitHub token, no expiry.
 *
 *   GET  /  -> { players: [...], teams: [...] }
 *   POST /  with { players, teams }  -> saves and returns the stored list
 *
 * Binding: FAVORITES (KV namespace)
 * Var: ALLOW_ORIGIN (comma-separated allowlist of origins)
 */

const KEY = "favorites";

// ALLOW_ORIGIN may be a comma-separated allowlist; we reflect the matching origin.
function pickOrigin(request, env) {
  const allowed = (env.ALLOW_ORIGIN || "*").split(",").map(s => s.trim());
  if (allowed.includes("*")) return "*";
  const o = request.headers.get("Origin") || "";
  return allowed.includes(o) ? o : allowed[0];
}
function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
}
function json(body, origin, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...corsHeaders(origin) },
  });
}

// Keep only sane string ids, deduped and capped — basic abuse guard.
function clean(arr) {
  if (!Array.isArray(arr)) return [];
  const seen = new Set();
  for (const v of arr) {
    const s = String(v).slice(0, 24);
    if (/^[A-Za-z0-9_-]+$/.test(s)) seen.add(s);
    if (seen.size >= 300) break;
  }
  return [...seen];
}

async function readFavorites(env) {
  const raw = await env.FAVORITES.get(KEY);
  if (!raw) return { players: [], teams: [] };
  try { return JSON.parse(raw); } catch { return { players: [], teams: [] }; }
}

export default {
  async fetch(request, env) {
    const origin = pickOrigin(request, env);
    if (request.method === "OPTIONS") return new Response(null, { headers: corsHeaders(origin) });
    try {
      if (request.method === "GET") {
        const data = await readFavorites(env);
        return json({ players: clean(data.players), teams: clean(data.teams) }, origin);
      }
      if (request.method === "POST") {
        const incoming = await request.json().catch(() => ({}));
        const data = { players: clean(incoming.players), teams: clean(incoming.teams) };
        await env.FAVORITES.put(KEY, JSON.stringify(data));
        return json(data, origin);
      }
      return json({ error: "method not allowed" }, origin, 405);
    } catch (e) {
      return json({ error: String(e && e.message || e) }, origin, 502);
    }
  },
};

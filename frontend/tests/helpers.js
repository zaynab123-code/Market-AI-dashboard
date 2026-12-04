import { vi } from "vitest";

export const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** Replaces global fetch with a router. Keys look like "GET /path-prefix" or "POST /path".
 * A handler is a value, a function({url, init}) returning a value, or a Response.
 * Returns the recorded calls so tests can assert on what was requested. */
export function mockFetch(handlers) {
  const calls = [];
  globalThis.fetch = vi.fn(async (url, init = {}) => {
    const path = String(url).replace("http://127.0.0.1:8000", "");
    const method = (init.method || "GET").toUpperCase();
    calls.push({ url: path, method, init });
    for (const [key, handler] of Object.entries(handlers)) {
      const [m, prefix] = key.split(" ");
      if (m === method && path.startsWith(prefix)) {
        const out = typeof handler === "function" ? handler({ url: path, init }) : handler;
        if (out instanceof Response) return out;
        if (out && out.__status) return json(out.body, out.__status);
        return json(out);
      }
    }
    return json({ detail: `no mock for ${method} ${path}` }, 404);
  });
  return calls;
}

export const status = (code, body) => ({ __status: code, body });

// Small web server for Render: serves the pages in /public and the Stripe payment endpoints.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { basename, extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import createCheckout from "./create-checkout.mjs";
import checkoutStatus from "./checkout-status.mjs";
import admin from "./admin.mjs";
import { countVisit, fillIn, saveVisits, start } from "./settings.mjs";

const PUBLIC = fileURLToPath(new URL("../public", import.meta.url));
const PORT = process.env.PORT || 3000;
const MAX_BODY = 20_000, MAX_ADMIN_BODY = 200_000;
const API = { "/api/create-checkout": createCheckout, "/api/checkout-status": checkoutStatus };
const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8",
};
const SECURITY = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
};

// The dashboard page may only run its own code and must stay out of search engines
const ADMIN_HEADERS = {
  "X-Robots-Tag": "noindex, nofollow",
  "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
};

// Pages wait briefly for the saved settings when the site first wakes up
const settingsReady = Promise.race([start(), new Promise((r) => setTimeout(r, 3000))]);

function send(res, status, body, headers = {}) {
  res.writeHead(status, { ...SECURITY, ...headers });
  res.end(body);
}

async function readBody(req, max = MAX_BODY) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > max) return null;
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

async function handleApi(handler, req, res, url) {
  const body = req.method === "POST" ? await readBody(req) : undefined;
  if (body === null) return send(res, 413, '{"error":"Request too large"}', { "Content-Type": "application/json", Connection: "close" });
  const reply = await handler(new Request(url, { method: req.method, body, headers: { "content-type": "application/json" } }));
  send(res, reply.status, await reply.text(), { "Content-Type": "application/json", "Cache-Control": "no-store" });
}

async function handleAdmin(req, res, url, path) {
  const body = req.method === "POST" ? await readBody(req, MAX_ADMIN_BODY) : undefined;
  if (body === null) return send(res, 413, '{"error":"Request too large"}', { "Content-Type": "application/json", Connection: "close" });
  const ip = req.headers["cf-connecting-ip"] || req.headers["x-forwarded-for"]?.split(",").at(-1).trim() || req.socket.remoteAddress;
  const reply = await admin({ method: req.method, path, body: body?.toString(), headers: req.headers, url, ip });
  const cookie = reply.headers.get("set-cookie");
  send(res, reply.status, await reply.text(), { "Content-Type": "application/json", "Cache-Control": "no-store", ...(cookie ? { "Set-Cookie": cookie } : {}) });
}

async function handleFile(req, res, pathname) {
  if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "Method not allowed", { Allow: "GET, HEAD" });
  const file = normalize(join(PUBLIC, pathname === "/" ? "index.html" : pathname));
  const type = TYPES[extname(file)];
  if (!file.startsWith(PUBLIC + sep) || !type) return send(res, 404, "Page not found");

  let data;
  try { data = await readFile(file); } catch { return send(res, 404, "Page not found"); }

  const name = basename(file), isAdmin = name.startsWith("admin.");
  if (!isAdmin && (type.startsWith("text/html") || name === "products.js")) {
    await settingsReady;
    data = Buffer.from(fillIn(name, data.toString()));
  }

  const isImage = type.startsWith("image/");
  const etag = `"${createHash("sha1").update(data).digest("base64url")}"`;
  const headers = {
    "Content-Type": type,
    ETag: etag,
    // Pages, prices and styles are re-checked on every visit, so price changes show straight away
    "Cache-Control": isImage ? "public, max-age=604800" : "no-cache",
    Vary: "Accept-Encoding",
    ...(isAdmin ? ADMIN_HEADERS : {}),
  };
  if (req.headers["if-none-match"]?.replace(/^W\//, "") === etag) return send(res, 304, undefined, headers);
  if (!isImage && /\bgzip\b/.test(req.headers["accept-encoding"] || "")) {
    data = gzipSync(data);
    headers["Content-Encoding"] = "gzip";
  }
  headers["Content-Length"] = data.length;
  send(res, 200, req.method === "HEAD" ? undefined : data, headers);
}

const server = createServer(async (req, res) => {
  try {
    const proto = req.headers["x-forwarded-proto"]?.split(",")[0].trim() || "http";
    let url, pathname;
    try {
      url = new URL(`${proto}://${req.headers.host}${req.url}`);
      pathname = decodeURIComponent(url.pathname);
      if (pathname.includes("\0")) throw new Error("bad path");
    } catch { return send(res, 400, "Bad request"); }

    if (pathname === "/healthz") return send(res, 200, "ok");
    if (Object.hasOwn(API, pathname)) return await handleApi(API[pathname], req, res, url);
    if (pathname.startsWith("/api/admin/")) return await handleAdmin(req, res, url, pathname.slice(11));
    countVisit(req, pathname);
    return await handleFile(req, res, /^\/admin\/?$/.test(pathname) ? "/admin.html" : pathname);
  } catch (e) {
    console.error("Request failed:", e.message);
    if (!res.headersSent) send(res, 500, "Something went wrong");
    else res.end();
  }
}).listen(PORT, "0.0.0.0", () => {
  console.log(`Moteb site running on port ${PORT}. Stripe payments: ${process.env.STRIPE_SECRET_KEY ? "on" : "off (STRIPE_SECRET_KEY not set)"}`);
});

// Render sends SIGTERM before it restarts the site: save the visit count first
process.on("SIGTERM", async () => {
  server.close();
  await Promise.race([saveVisits().catch(() => {}), new Promise((r) => setTimeout(r, 8000))]);
  process.exit(0);
});

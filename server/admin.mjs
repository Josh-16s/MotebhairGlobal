// /api/admin/* : sign-in, settings and sales figures for the owner's dashboard.
import { createHmac, createHash, timingSafeEqual } from "node:crypto";
import { json } from "./store.mjs";
import { DEFAULTS, ensureLoaded, getSettings, saveSettings } from "./settings.mjs";
import { getTexts, loadTexts, saveTexts } from "./texts.mjs";
import { metrics } from "./metrics.mjs";

const COOKIE = "moteb_admin";
const HOURS = 24;
const MIN_PASSWORD = 12;
const WINDOW = 15 * 60_000, PER_PERSON = 8, OVERALL = 200;
let fails = [];

const password = () => process.env.ADMIN_PASSWORD || "";
const hash = (s) => createHash("sha256").update(String(s)).digest();
const same = (a, b) => timingSafeEqual(hash(a), hash(b));
// Changing the password or the Stripe key signs everyone out.
const sign = (v) => createHmac("sha256", `${process.env.STRIPE_SECRET_KEY}|${password()}`).update(v).digest("base64url");

const cookie = (value, age, secure) => `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure ? "; Secure" : ""}`;

function signedIn(header) {
  const [exp, sig] = (header?.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`))?.[1] || "").split(".");
  return Boolean(exp && sig && /^\d+$/.test(exp) && same(sig, sign(exp)) && Number(exp) > Date.now());
}

export default async function admin({ method, path, body, headers, url, ip }) {
  if (password().length < MIN_PASSWORD || !process.env.STRIPE_SECRET_KEY) return json({ error: "The dashboard hasn't been switched on yet." }, 503);
  const secure = url.protocol === "https:";

  let data = {};
  if (method === "POST") {
    if (headers.origin !== url.origin || !/^application\/json\b/.test(headers["content-type"] || "")) return json({ error: "Request refused" }, 403);
    try { data = JSON.parse(body); } catch { return json({ error: "Bad request" }, 400); }
  } else if (method !== "GET") return json({ error: "Method not allowed" }, 405);

  if (path === "login" && method === "POST") {
    fails = fails.filter((f) => f.at > Date.now() - WINDOW);
    if (fails.filter((f) => f.ip === ip).length >= PER_PERSON || fails.length >= OVERALL) return json({ error: "Too many tries. Please wait 15 minutes." }, 429);
    if (!same(data?.password ?? "", password())) {
      fails.push({ ip, at: Date.now() });
      await new Promise((r) => setTimeout(r, 500));
      return json({ error: "That password isn't right." }, 401);
    }
    fails = fails.filter((f) => f.ip !== ip);
    const exp = String(Date.now() + HOURS * 3600_000);
    const res = json({ ok: true });
    res.headers.set("set-cookie", cookie(`${exp}.${sign(exp)}`, HOURS * 3600, secure));
    return res;
  }

  if (!signedIn(headers.cookie)) return json({ error: "Please sign in." }, 401);

  if (path === "logout" && method === "POST") {
    const res = json({ ok: true });
    res.headers.set("set-cookie", cookie("", 0, secure));
    return res;
  }
  try {
    if (path === "settings") {
      await ensureLoaded();
      return json({ settings: method === "POST" ? await saveSettings(data) : getSettings(), original: DEFAULTS });
    }
    if (path === "texts") {
      if (method === "GET") await loadTexts();
      return json({ sections: method === "POST" ? await saveTexts(data) : getTexts() });
    }
    if (path === "metrics" && method === "GET") return json(await metrics());
  } catch (e) {
    if (e.invalid) return json({ error: e.message }, 400);
    console.error(`Dashboard ${path} failed:`, e.message);
    return json({ error: "Stripe didn't respond as expected, so nothing was changed. Please try again." }, 502);
  }
  return json({ error: "Not found" }, 404);
}

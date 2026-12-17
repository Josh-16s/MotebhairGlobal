// The settings the owner can change from /admin, plus the daily visit count.
// They are kept on one hidden (inactive) product in Stripe, so no separate database is needed
// and they survive restarts and new versions of the site.
import { STORE, PRODUCTS, stripe } from "./store.mjs";
import { fillText, loadTexts, productText } from "./texts.mjs";

const ID = "moteb_site_settings";
const PRODUCT = PRODUCTS[0];
const hasKey = () => Boolean(process.env.STRIPE_SECRET_KEY);

export const DEFAULTS = {
  price: PRODUCT.price,
  inStock: true,
  announcement: "Free delivery within the UK",
  heroText: "Beautiful hair deserves beautiful care. A lightweight spray designed to moisturise, soften and refresh your hair, and enhance its natural shine.",
  productText: PRODUCT.description,
  email: STORE.orderEmail,
  whatsapp: STORE.whatsapp,
  instagram: STORE.instagram,
  tiktok: STORE.tiktok,
};

let current = { ...DEFAULTS };
let visits = {};        // { "v_2026_12": [0, 4, …] }  one number per day of the month
let pending = {};       // visits counted since the last save: { "2026-12-16": 3 }
let loaded = false;
let queue = Promise.resolve();
const inTurn = (fn) => { const run = queue.then(fn); queue = run.catch(() => {}); return run; };

/* ---------- Checking what was typed ---------- */
const bad = (message) => { throw Object.assign(new Error(message), { invalid: true }); };
const text = (v, label, max) => {
  const s = String(v ?? "").replace(/\s+/g, " ").trim();
  if (!s) bad(`Please fill in the ${label}.`);
  if (s.length > max) bad(`The ${label} is too long (${max} characters at most).`);
  return s;
};
const link = (v, label, domain) => {
  const s = String(v ?? "").trim();
  if (!s) return "";
  let u;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); } catch { bad(`Please check the ${label} link.`); }
  if (u.hostname !== domain && !u.hostname.endsWith(`.${domain}`)) bad(`The ${label} link should start with ${domain}.`);
  u.protocol = "https:"; u.search = ""; u.hash = ""; u.username = ""; u.password = "";
  if (u.href.length > 300) bad(`The ${label} link is too long.`);
  return u.href;
};

export function validate(input) {
  const i = input && typeof input === "object" ? input : {};
  const rawPrice = String(i.price ?? "").trim().replace(/^£/, "");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(rawPrice) || Number(rawPrice) < 1) bad("Please enter a price between £1 and £999.99, for example 20.99.");
  const email = String(i.email ?? "").trim();
  if (!/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(email) || email.length > 200) bad("Please check the contact email.");
  let whatsapp = String(i.whatsapp ?? "").replace(/[^\d]/g, "").replace(/^00/, "");
  if (whatsapp.startsWith("0")) whatsapp = `44${whatsapp.slice(1)}`;
  if (whatsapp && !/^\d{10,15}$/.test(whatsapp)) bad("Please check the WhatsApp number.");
  return {
    price: Number(rawPrice),
    inStock: i.inStock === true,
    announcement: text(i.announcement, "top banner", 80),
    heroText: text(i.heroText, "home page introduction", 300),
    productText: text(i.productText, "product description", 480),
    email,
    whatsapp,
    instagram: link(i.instagram, "Instagram", "instagram.com"),
    tiktok: link(i.tiktok, "TikTok", "tiktok.com"),
  };
}

/* ---------- Using the settings on the site ---------- */
const storePart = (s) => ({ orderEmail: s.email, whatsapp: s.whatsapp, instagram: s.instagram, tiktok: s.tiktok });
const productPart = (s) => ({ price: s.price, inStock: s.inStock, description: s.productText });

function apply(s) {
  current = s;
  Object.assign(STORE, storePart(s));
  Object.assign(PRODUCT, productPart(s));
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Adds the saved settings to a page or to products.js as it is sent out.
export function fillIn(name, source) {
  if (name === "products.js") {
    return `${source}\n/* Saved from the dashboard */\nObject.assign(window.STORE, ${JSON.stringify(storePart(current))});\nObject.assign(window.PRODUCTS[0], ${JSON.stringify(productPart(current))});\n${productText()}`;
  }
  const values = { announcement: current.announcement, heroText: current.heroText, price: `£${current.price.toFixed(2)}` };
  return fillText(source).replace(/(<(\w+)[^>]*\sdata-s="(\w+)"[^>]*>)[^<]*(<\/\2>)/g, (all, open, tag, key, close) =>
    Object.hasOwn(values, key) ? open + esc(values[key]) + close : all);
}

/* ---------- Loading and saving ---------- */
// Each value is stored with "=" in front, because Stripe treats an empty value as "delete this".
const pack = (s) => Object.fromEntries(Object.entries(s).map(([k, v]) => [`metadata[s_${k}]`, `=${v}`]));

function unpack(meta) {
  const s = { ...DEFAULTS };
  for (const k of Object.keys(DEFAULTS)) {
    const v = meta[`s_${k}`];
    if (typeof v === "string" && v[0] === "=") s[k] = v.slice(1);
  }
  return validate({ ...s, inStock: String(s.inStock) === "true" });
}

async function fetchRecord() {
  try { return (await stripe(`products/${ID}`)).metadata || {}; }
  catch (e) { if (e.code === "resource_missing") return null; throw e; }
}

const readVisits = (meta) => Object.fromEntries(
  Object.entries(meta).filter(([k]) => /^v_\d{4}_\d{2}$/.test(k)).map(([k, v]) => [k, v.split(",").map((n) => Number(n) || 0)]));

async function write(fields, exists) {
  if (exists) return stripe(`products/${ID}`, { method: "POST", form: fields });
  return stripe("products", {
    method: "POST",
    form: { id: ID, name: "Website settings (do not delete)", description: "Used by motebglobalhairlounge.uk to store dashboard settings.", active: "false", ...fields },
  });
}

const load = () => inTurn(async () => {
  if (!hasKey()) { loaded = true; return; }
  const meta = await fetchRecord();
  if (meta) { apply(unpack(meta)); visits = readVisits(meta); }
  loaded = true;
});

// Makes sure the saved price is known before anyone is charged.
export const ensureLoaded = async () => { if (!loaded) await load(); };
export const getSettings = () => ({ ...current });

export const saveSettings = (input) => {
  const next = validate(input);
  return inTurn(async () => {
    const meta = await fetchRecord();
    await write(pack(next), Boolean(meta));
    apply(next);
    loaded = true;
    return getSettings();
  });
};

/* ---------- Visits ---------- */
const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });
export const ukDay = (date = new Date()) => dayFmt.format(date); // 2026-12-16

const BOTS = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|monitor|curl|wget|python|lighthouse/i;
const PAGES = new Set(["/", "/index.html", "/shop.html", "/product.html"]);

// Counts someone arriving from outside the site. Nothing is stored on their device and no details are kept.
export function countVisit(req, pathname) {
  const h = req.headers;
  if (req.method !== "GET" || !PAGES.has(pathname)) return;
  if (h["sec-fetch-dest"] !== "document" || !["none", "cross-site"].includes(h["sec-fetch-site"])) return;
  if (h["sec-purpose"] || h.purpose || BOTS.test(h["user-agent"] || "")) return;
  if (/(?:^|;\s*)moteb_admin=/.test(h.cookie || "")) return; // the owner's own visits
  const d = ukDay();
  pending[d] = (pending[d] || 0) + 1;
}

const slot = (day) => [`v_${day.slice(0, 4)}_${day.slice(5, 7)}`, Number(day.slice(8)) - 1];
function addTo(all, extra) {
  const out = Object.fromEntries(Object.entries(all).map(([k, v]) => [k, [...v]]));
  for (const [day, n] of Object.entries(extra)) {
    const [k, i] = slot(day);
    const list = (out[k] ||= []);
    while (list.length <= i) list.push(0);
    list[i] += n;
  }
  return out;
}

export function getVisits() {
  const all = addTo(visits, pending), out = {};
  for (const [k, list] of Object.entries(all)) list.forEach((n, i) => { if (n) out[`${k.slice(2, 6)}-${k.slice(7)}-${String(i + 1).padStart(2, "0")}`] = n; });
  return out;
}

export const saveVisits = () => inTurn(async () => {
  if (!hasKey() || !Object.keys(pending).length) return;
  const batch = pending;
  pending = {};
  try {
    const meta = await fetchRecord();
    const next = addTo(readVisits(meta || {}), batch);
    const months = new Set(Object.keys(batch).map((d) => slot(d)[0]));
    await write(Object.fromEntries([...months].map((k) => [`metadata[${k}]`, next[k].join(",")])), Boolean(meta));
    visits = next;
  } catch (e) {
    for (const [d, n] of Object.entries(batch)) pending[d] = (pending[d] || 0) + n; // try again later
    throw e;
  }
});

export function start() {
  const warn = (what) => (e) => console.error(`${what}:`, e.message);
  const readAll = () => Promise.all([load(), loadTexts()]);
  // If Stripe can't be reached when the site wakes up, keep trying until it can
  const begin = () => readAll().catch((e) => { warn("Could not load saved settings")(e); setTimeout(begin, 15_000).unref(); });
  const first = begin();
  const tick = async () => { await saveVisits().catch(warn("Could not save visits")); await readAll().catch(warn("Could not refresh settings")); };
  setInterval(tick, 5 * 60_000).unref();
  return first;
}

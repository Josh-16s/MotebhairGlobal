// The wording the owner can change from /admin. In the pages, anything marked data-t="name" can be edited.
// Only changed wording is stored, on a second hidden product in Stripe. The original always stays in the code.
import { readFileSync } from "node:fs";
import { STORE, PRODUCTS, stripe } from "./store.mjs";

const ID = "moteb_site_text";
const PIECE = 480, MAX_PIECES = 45, MAX_TEXT = 1000; // Stripe allows 50 values of 500 characters
const PRODUCT = PRODUCTS[0];

const SECTIONS = {
  hero: "Top of the home page (small lines)", strip: "Four-word strip", about: "What is Moteb Rose?", benefits: "Benefits", breakage: "Hair breakage",
  who: "Who can use it", ingredients: "Ingredients", product: "Product box", how: "How to use", why: "Why you need it", difference: "The Moteb difference",
  closing: "Closing message", review: "Customer review", faq: "Questions and answers", contact: "Contact", shop: "Shop page", checkout: "Checkout page", footer: "Bottom of every page",
};
const LABELS = { h1: "Heading", h2: "Heading", h3: "Title", p: "Text", span: "Small line", li: "Word", summary: "Question", blockquote: "Review" };

const MARK = /<(\w+)((?:\s[^>]*)?\sdata-t="([\w.]+)"[^>]*)>([\s\S]*?)<\/\1>/g;
const decode = (h) => h.replace(/<\/?b>/g, "**").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const encode = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\n/g, "<br>");

/* ---------- The original wording ---------- */
const fields = new Map();
for (const page of ["index", "shop", "checkout"]) {
  const html = readFileSync(new URL(`../public/${page}.html`, import.meta.url), "utf8");
  for (const [, tag, , key, inner] of html.matchAll(MARK)) {
    if (!fields.has(key)) fields.set(key, { section: key.split(".")[0], label: tag === "p" && key.startsWith("faq.") ? "Answer" : LABELS[tag] || "Text", original: decode(inner) });
  }
}
for (const [key, label, original] of [
  ["product.details", "Tick list (one per line)", PRODUCT.details.join("\n")],
  ["product.origin", "Where it's made", PRODUCT.origin],
  ["product.delivery", "Delivery", STORE.info.delivery],
  ["product.payment", "Secure payment", STORE.info.payment],
  ["product.returns", "Returns", STORE.info.returns],
]) fields.set(key, { section: "product", label, original });

let changed = {};
let queue = Promise.resolve();
const inTurn = (fn) => { const run = queue.then(fn); queue = run.catch(() => {}); return run; };
const bad = (message) => { throw Object.assign(new Error(message), { invalid: true }); };

/* ---------- Using the wording on the site ---------- */
const now = (key) => changed[key] ?? fields.get(key).original;

export const fillText = (html) => html.replace(MARK, (all, tag, attrs, key) =>
  Object.hasOwn(changed, key) ? `<${tag}${attrs}${changed[key] ? "" : " hidden"}>${encode(changed[key])}</${tag}>` : all);

export const productText = () => `Object.assign(window.STORE.info, ${JSON.stringify({ delivery: now("product.delivery"), payment: now("product.payment"), returns: now("product.returns") })});
Object.assign(window.PRODUCTS[0], ${JSON.stringify({ details: now("product.details").split("\n").filter(Boolean), origin: now("product.origin") })});\n`;

export const getTexts = () => Object.entries(SECTIONS).map(([id, title]) => ({
  title,
  fields: [...fields].filter(([, f]) => f.section === id).map(([key, f]) => ({ key, label: f.label, original: f.original, text: now(key) })),
}));

/* ---------- Loading and saving ---------- */
// Stored as JSON cut into pieces. The "=" and "." protect spaces at either end of a piece.
const toPieces = (obj) => {
  const s = JSON.stringify(obj).replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
  return s.match(new RegExp(`.{1,${PIECE}}`, "g")).map((p) => `=${p}.`);
};
const fromPieces = (meta) => {
  let s = "";
  for (let i = 0; meta[`t_${i}`]; i++) s += meta[`t_${i}`].slice(1, -1);
  const all = s ? JSON.parse(s) : {};
  return Object.fromEntries(Object.entries(all).filter(([k, v]) => fields.has(k) && typeof v === "string"));
};

async function fetchRecord() {
  try { return (await stripe(`products/${ID}`)).metadata || {}; }
  catch (e) { if (e.code === "resource_missing") return null; throw e; }
}

export const loadTexts = () => inTurn(async () => {
  if (!process.env.STRIPE_SECRET_KEY) return;
  changed = fromPieces((await fetchRecord()) || {});
});

// edits: { "how.3": "New wording", … }  Wording that matches the original is simply forgotten.
export const saveTexts = (edits) => {
  if (!edits || typeof edits !== "object" || Array.isArray(edits)) bad("Nothing to save.");
  const clean = Object.entries(edits).map(([key, value]) => {
    const f = fields.get(key);
    if (!f || typeof value !== "string") bad("Please refresh the dashboard and try again.");
    const t = value.replace(/\r\n?/g, "\n").replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    if (t.length > MAX_TEXT) bad(`“${t.slice(0, 30)}…” is too long (${MAX_TEXT} characters at most).`);
    return [key, t, f.original];
  });
  return inTurn(async () => {
    const meta = await fetchRecord();
    const next = fromPieces(meta || {});
    for (const [key, t, original] of clean) { if (t === original) delete next[key]; else next[key] = t; }
    const pieces = toPieces(next);
    if (pieces.length > MAX_PIECES) bad("That's more changed text than the dashboard can hold. Please shorten some of it.");
    const form = Object.fromEntries(pieces.map((p, i) => [`metadata[t_${i}]`, p]));
    for (const k of Object.keys(meta || {})) if (/^t_\d+$/.test(k) && Number(k.slice(2)) >= pieces.length) form[`metadata[${k}]`] = "";
    if (meta) await stripe(`products/${ID}`, { method: "POST", form });
    else await stripe("products", { method: "POST", form: { id: ID, name: "Website text (do not delete)", description: "Used by motebglobalhairlounge.uk to store text changed in the dashboard.", active: "false", ...form } });
    changed = next;
    return getTexts();
  });
};

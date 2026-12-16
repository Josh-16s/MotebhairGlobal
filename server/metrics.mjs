// Sales figures for the dashboard, read from Stripe.
import { stripe } from "./store.mjs";
import { getVisits, ukDay } from "./settings.mjs";

const DAYS = 90;
let cache = { at: 0, data: null };

const bottles = (items) => [...String(items || "").matchAll(/(\d+) × /g)].reduce((a, m) => a + Number(m[1]), 0);

async function paidOrders(since) {
  const out = [];
  let after = "";
  for (let page = 0; page < 30; page++) {
    const q = new URLSearchParams({ status: "complete", limit: "100", "created[gte]": String(since), "expand[]": "data.payment_intent.latest_charge" });
    if (after) q.set("starting_after", after);
    const res = await stripe(`checkout/sessions?${q}`);
    out.push(...res.data);
    if (!res.has_more || !res.data.length) return { list: out, complete: true };
    after = res.data.at(-1).id;
  }
  return { list: out, complete: false };
}

export async function metrics() {
  if (cache.data && Date.now() - cache.at < 60_000) return { ...cache.data, visits: getVisits() };
  const { list, complete } = await paidOrders(Math.floor(Date.now() / 1000) - (DAYS + 1) * 86400);
  const orders = list.filter((s) => s.payment_status === "paid").map((s) => {
    const m = s.metadata || {}, charge = s.payment_intent?.latest_charge;
    const at = new Date(s.created * 1000);
    return {
      ref: m.order_ref || s.client_reference_id || "", at: at.toISOString(), day: ukDay(at),
      total: s.amount_total || 0, refunded: charge?.amount_refunded || 0, bottles: bottles(m.items),
      items: m.items || "", name: m.customer_name || "", email: m.customer_email || s.customer_details?.email || "",
      phone: m.customer_phone || "", address: m.delivery_address || "", notes: m.notes || "",
    };
  });
  cache = { at: Date.now(), data: { today: ukDay(), days: DAYS, complete, orders } };
  return { ...cache.data, visits: getVisits() };
}

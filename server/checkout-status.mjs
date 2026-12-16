// GET /api/checkout-status?id=cs_...  → tells the thank-you page whether payment went through
import { json, stripe } from "./store.mjs";

export default async (req) => {
  if (!process.env.STRIPE_SECRET_KEY) return json({ error: "payments-not-configured" }, 503);
  const id = new URL(req.url).searchParams.get("id") || "";
  if (!/^cs_[A-Za-z0-9_]+$/.test(id)) return json({ error: "Bad id" }, 400);
  try {
    const s = await stripe(`checkout/sessions/${id}`);
    return json({
      paid: s.payment_status === "paid",
      ref: s.client_reference_id,
      total: (s.amount_total || 0) / 100,
      email: s.customer_details?.email || s.customer_email,
      payment: s.payment_intent,
    });
  } catch (e) {
    return json({ error: e.message }, 400);
  }
};


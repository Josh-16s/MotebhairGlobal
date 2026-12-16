// POST /api/create-checkout  → creates a Stripe Checkout page and returns its URL
import { STORE, priceItems, json, stripe } from "./store.mjs";
import { ensureLoaded } from "./settings.mjs";

const clip = (v, n = 200) => String(v ?? "").trim().slice(0, n);

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!process.env.STRIPE_SECRET_KEY) return json({ error: "payments-not-configured" }, 503);

  let body;
  try { body = await req.json(); } catch { return json({ error: "Bad request" }, 400); }

  // Never charge until the price saved in the dashboard is known
  try { await ensureLoaded(); } catch (e) {
    console.error("Settings unavailable at checkout:", e.message);
    return json({ error: "payment-unavailable" }, 502);
  }

  let lines;
  try { lines = priceItems(body?.items); } catch (e) { return json({ error: e.message }, 400); }

  try {
    const c = body.customer || {};
    if (!clip(c.address1) || !clip(c.city) || !clip(c.postcode)) {
      return json({ error: "Please enter your UK delivery address." }, 400);
    }
    const fee = STORE.deliveryFee;
    const origin = new URL(req.url).origin;
    const ref = clip(body.ref, 20);

    const items = lines.map((l) => `${l.qty} × ${l.label}`).join(", ");
    const details = {
      order_ref: ref,
      items: clip(items, 480),
      fulfilment: "UK delivery",
      customer_name: clip(c.name),
      customer_email: clip(c.email),
      customer_phone: clip(c.phone, 40),
      delivery_address: clip([c.address1, c.address2, c.city, c.postcode].map((v) => clip(v)).filter(Boolean).join(", "), 480),
      notes: clip(c.notes, 480),
    };

    const form = {
      mode: "payment",
      customer_email: clip(c.email),
      client_reference_id: ref,
      success_url: `${origin}/checkout.html?paid={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/checkout.html?cancelled=1`,
      "shipping_options[0][shipping_rate_data][type]": "fixed_amount",
      "shipping_options[0][shipping_rate_data][display_name]": fee ? "UK delivery" : "Free UK delivery",
      "shipping_options[0][shipping_rate_data][fixed_amount][amount]": String(Math.round(fee * 100)),
      "shipping_options[0][shipping_rate_data][fixed_amount][currency]": "gbp",
      "payment_intent_data[description]": clip(`Moteb order ${ref}: ${items} (UK delivery)`, 500),
      // Stripe emails the customer a receipt here for real (live) payments
      "payment_intent_data[receipt_email]": clip(c.email),
      "payment_intent_data[shipping][name]": clip(c.name),
      "payment_intent_data[shipping][phone]": clip(c.phone, 40),
      "payment_intent_data[shipping][address][line1]": clip(c.address1),
      "payment_intent_data[shipping][address][line2]": clip(c.address2),
      "payment_intent_data[shipping][address][city]": clip(c.city),
      "payment_intent_data[shipping][address][postal_code]": clip(c.postcode, 12),
      "payment_intent_data[shipping][address][country]": "GB",
    };
    for (const [k, v] of Object.entries(details)) {
      if (v) form[`metadata[${k}]`] = form[`payment_intent_data[metadata][${k}]`] = v;
    }
    lines.forEach((l, i) => {
      form[`line_items[${i}][quantity]`] = String(l.qty);
      form[`line_items[${i}][price_data][currency]`] = "gbp";
      form[`line_items[${i}][price_data][unit_amount]`] = String(l.pence);
      form[`line_items[${i}][price_data][product_data][name]`] = l.label;
    });

    const session = await stripe("checkout/sessions", { method: "POST", form });
    return json({ url: session.url });
  } catch (e) {
    if (/email/i.test(e.param || "")) return json({ error: "Please check your email address." }, 400);
    console.error("Stripe checkout failed:", e.message);
    return json({ error: "payment-unavailable" }, 502);
  }
};


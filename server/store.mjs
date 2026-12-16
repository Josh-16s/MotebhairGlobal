// Loads the same products.js the website uses, so prices only live in one place.
globalThis.window = globalThis.window || globalThis;
await import("../public/assets/js/products.js");
export const STORE = globalThis.window.STORE;
export const PRODUCTS = globalThis.window.PRODUCTS;

// Works out the real price of each line on the server (never trust prices sent by the browser).
export function priceItems(items) {
  if (!Array.isArray(items) || !items.length || items.length > 50) throw new Error("Your bag is empty.");
  return items.map((it) => {
    const p = PRODUCTS.find((x) => x.id === it.id);
    if (!p) throw new Error("A product in your bag is no longer available.");
    if (p.inStock === false) throw new Error(`Sorry, ${p.name} is sold out at the moment.`);
    const qty = Math.floor(Number(it.qty));
    if (!(qty >= 1 && qty <= 99)) throw new Error("Please check the quantities in your bag.");
    let unit = p.price, label = p.name;
    if (p.options) {
      const o = p.options.find((x) => x.label === it.option);
      if (!o) throw new Error(`Please choose an option for ${p.name}.`);
      unit = o.price; label = `${p.name} (${o.label})`;
    }
    return { id: p.id, label, unit, qty, pence: Math.round(unit * 100) };
  });
}

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

export async function stripe(path, { method = "GET", form } = {}) {
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
      ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
    body: form ? new URLSearchParams(form).toString() : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data?.error?.message || "Stripe error"), { param: data?.error?.param, code: data?.error?.code });
  return data;
}

/* Checkout: shows the order summary and emails the order to the shop */
(function () {
  const { Cart, money, esc, delivery } = window.Moteb, S = window.STORE;
  const root = document.querySelector("[data-checkout]");
  const form = document.getElementById("order-form");
  const sumEl = document.querySelector("[data-summary]");
  const addrFields = document.querySelector("[data-address-fields]");
  const msg = form.querySelector(".form-msg");
  const method = () => form.method.value;

  document.querySelector("[data-deliv-note]").textContent =
    S.deliveryFee ? money(S.deliveryFee) : "Free";

  function summary() {
    const lines = Cart.lines();
    if (!lines.length) {
      root.innerHTML = `<div class="done"><h1>Your bag is empty</h1><p class="muted">Add something you love, then come back here to check out.</p><a class="btn" href="shop.html">Shop now</a></div>`;
      return;
    }
    const sub = Cart.subtotal(), del = delivery(sub, method());
    sumEl.innerHTML = lines.map((l) => `
      <div class="sum-line"><img src="${esc(l.p.images[0])}" alt="">
        <div>${esc(l.p.name)}<small>${l.option ? esc(l.option) + " · " : ""}Qty ${l.qty}</small></div>
        <b>${money(l.total)}</b></div>`).join("") + `
      <div class="totals">
        <div><span>Subtotal</span><span>${money(sub)}</span></div>
        <div><span>${method() === "collect" ? "Collection" : "Delivery"}</span><span>${del ? money(del) : "Free"}</span></div>
        <div class="grand"><span>Total</span><span>${money(sub + del)}</span></div>
      </div>`;
  }
  window.onCartChange = summary;

  form.addEventListener("change", (e) => {
    if (e.target.name === "method") {
      const collect = method() === "collect";
      addrFields.hidden = collect;
      addrFields.querySelectorAll("[required], [data-req]").forEach((i) => { i.dataset.req = 1; i.required = !collect; });
      summary();
    }
  });

  /* ---------- Email the order to the shop ---------- */
  async function emailOrder(order) {
    const res = await fetch(`https://formsubmit.co/ajax/${S.orderEmail}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(order),
      keepalive: true, // carry on sending if the customer leaves the page
      signal: AbortSignal.timeout(40000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || String(data.success) !== "true") throw new Error(data.message || "Send failed");
  }
  const mailtoFor = (order) => `mailto:${S.orderEmail}?subject=${encodeURIComponent(order._subject)}&body=${encodeURIComponent(
    Object.entries(order).filter(([k]) => !k.startsWith("_")).map(([k, v]) => `${k}: ${v}`).join("\n"))}`;

  function thankYou({ ref, name, email, total, paid }) {
    Cart.clear();
    window.onCartChange = null;
    root.innerHTML = `<div class="done">
      <div class="tick">✓</div>
      <span class="eyebrow">Order ${esc(ref)}</span>
      <h1>Thank you${name ? ", " + esc(name) : ""}!</h1>
      <p class="muted">${paid
        ? `Your payment was successful and your order is confirmed. A receipt is on its way to <b>${esc(email)}</b>, and we'll let you know when your order is on its way.`
        : `Your order has been sent to us. We'll email you at <b>${esc(email)}</b> shortly to confirm it and send payment details.`}</p>
      <p class="muted">Order total: <b>${money(total)}</b></p>
      <a class="btn" href="index.html">Back to Moteb</a></div>`;
    window.scrollTo(0, 0);
  }

  /* ---------- Place order ---------- */
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (form._honey.checked) return;
    if (!form.checkValidity()) { form.reportValidity(); return; }
    const lines = Cart.lines(); if (!lines.length) return;
    const btn = form.querySelector("[type=submit]");
    btn.disabled = true; btn.textContent = "Taking you to secure payment…";
    msg.className = "form-msg muted"; msg.textContent = "";

    const f = Object.fromEntries(new FormData(form));
    const sub = Cart.subtotal(), del = delivery(sub, f.method), total = sub + del;
    const ref = "MGH-" + Date.now().toString(36).toUpperCase().slice(-6);
    const name = `${f.first_name} ${f.last_name}`;
    const items = lines.map((l) => `${l.qty} × ${l.p.name}${l.option ? ` (${l.p.optionLabel || "Option"}: ${l.option})` : ""} @ ${money(l.unit)} = ${money(l.total)}`).join("\n");
    const address = f.method === "collect" ? "COLLECTION from the lounge" : [f.address1, f.address2, f.city, f.postcode].filter(Boolean).join(", ");
    const order = {
      _subject: `New order ${ref} — ${name} — ${money(total)}`,
      _template: "table",
      _captcha: "false",
      _replyto: f.email,
      "Order reference": ref,
      "Customer name": name,
      Email: f.email,
      Phone: f.phone,
      Fulfilment: f.method === "collect" ? "Collect from lounge" : "UK delivery",
      "Delivery address": address,
      Items: items,
      Subtotal: money(sub),
      Delivery: del ? money(del) : "Free",
      Total: money(total),
      Notes: f.notes || "—",
    };

    // 1) Try card payment through Stripe
    try {
      const res = await fetch("/api/create-checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ref, method: f.method,
          items: Cart.items,
          customer: { name, email: f.email, phone: f.phone, address1: f.address1, address2: f.address2, city: f.city, postcode: f.postcode, notes: f.notes },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.url) {
        sessionStorage.setItem("moteb_pending", JSON.stringify({ order, ref, first: f.first_name, email: f.email, total }));
        location.href = data.url;
        return;
      }
      // Payments switched on but something about the order was wrong: tell the customer
      if (res.status === 400 && data.error) throw Object.assign(new Error(data.error), { show: true });
      // Otherwise (payments not set up yet), fall through to ordering by email
    } catch (err) {
      if (err.show) {
        msg.className = "form-msg err"; msg.textContent = err.message;
        btn.disabled = false; btn.textContent = "Continue to payment";
        return;
      }
    }

    // 2) Fallback: send the order by email and pay later
    btn.textContent = "Sending your order…";
    order._subject = `New order ${ref} (PAYMENT PENDING) — ${name} — ${money(total)}`;
    order.Payment = "Not paid yet — please send payment details";
    try {
      await emailOrder(order);
      thankYou({ ref, name: f.first_name, email: f.email, total, paid: false });
    } catch {
      msg.className = "form-msg err";
      msg.innerHTML = `We couldn't send your order just now. <a href="${mailtoFor(order)}" style="text-decoration:underline">Tap here to email it to us instead</a>. Everything is already filled in.`;
      btn.disabled = false; btn.textContent = "Try again";
    }
  });

  /* ---------- Coming back from Stripe ---------- */
  async function handleReturn() {
    const q = new URLSearchParams(location.search);
    if (q.get("cancelled")) {
      msg.className = "form-msg err";
      msg.textContent = "Payment was cancelled, so you haven't been charged. Your bag is saved whenever you're ready.";
      history.replaceState(null, "", "checkout.html");
      return;
    }
    const id = q.get("paid");
    if (!id) return;
    const pending = JSON.parse(sessionStorage.getItem("moteb_pending") || "null");
    root.innerHTML = `<div class="done"><h1>Confirming your payment…</h1></div>`;
    let st = {};
    try { st = await (await fetch(`/api/checkout-status?id=${encodeURIComponent(id)}`)).json(); } catch {}
    if (!st.paid) {
      root.innerHTML = `<div class="done"><h1>We couldn't confirm your payment</h1><p class="muted">If you were charged, don't worry: email us at <a data-email href="mailto:${esc(S.orderEmail)}" style="text-decoration:underline">${esc(S.orderEmail)}</a> and we'll sort it out.</p><a class="btn" href="checkout.html">Back to checkout</a></div>`;
      return;
    }
    sessionStorage.removeItem("moteb_pending");
    history.replaceState(null, "", "checkout.html");
    thankYou({ ref: st.ref || pending?.ref || "", name: pending?.first, email: st.email || pending?.email, total: st.total, paid: true });
    // Email the paid order to the shop in the background, so a slow email service never holds up the customer.
    // The order is also saved in Stripe, whatever happens here.
    if (pending && sessionStorage.getItem("moteb_sent") !== id) {
      const o = { ...pending.order, _subject: `PAID order ${st.ref || pending.ref} — ${pending.order["Customer name"]} — ${money(st.total)}`, Payment: `PAID by card via Stripe (${st.payment || id})`, Total: money(st.total) };
      try { await emailOrder(o); sessionStorage.setItem("moteb_sent", id); } catch (err) { console.warn("Order email not confirmed:", err.message); }
    }
  }

  summary();
  handleReturn();
})();

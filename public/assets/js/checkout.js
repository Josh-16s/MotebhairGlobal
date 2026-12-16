/* Checkout: shows the order summary and sends the customer to Stripe to pay */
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

  function thankYou({ ref, name, email, total }) {
    Cart.clear();
    window.onCartChange = null;
    root.innerHTML = `<div class="done">
      <div class="tick">✓</div>
      <span class="eyebrow">Order ${esc(ref)}</span>
      <h1>Thank you${name ? ", " + esc(name) : ""}!</h1>
      <p class="muted">Your payment was successful and your order is confirmed. A receipt is on its way to <b>${esc(email)}</b>, and we'll let you know when your order is on its way.</p>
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
    const ref = "MGH-" + Date.now().toString(36).toUpperCase().slice(-6);
    const name = `${f.first_name} ${f.last_name}`;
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
        sessionStorage.setItem("moteb_pending", JSON.stringify({ ref, first: f.first_name, email: f.email }));
        location.href = data.url;
        return;
      }
      // Something about the order needs fixing (for example the email address): tell the customer
      if (res.status === 400 && data.error) throw Object.assign(new Error(data.error), { show: true });
      throw new Error("Payment unavailable");
    } catch (err) {
      msg.className = "form-msg err";
      if (err.show) msg.textContent = err.message;
      else msg.innerHTML = `Sorry, we couldn't open the payment page, and you haven't been charged. Please try again, or <a href="mailto:${esc(S.orderEmail)}" style="text-decoration:underline">email us</a> and we'll help.`;
      btn.disabled = false; btn.textContent = "Continue to payment";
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
    thankYou({ ref: st.ref || pending?.ref || "", name: pending?.first, email: st.email || pending?.email, total: st.total });
  }

  summary();
  handleReturn();
})();

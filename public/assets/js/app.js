/* Moteb Global Hair Lounge — shop, cart and page logic (no frameworks) */
(function () {
  const S = window.STORE, P = window.PRODUCTS;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = new Intl.NumberFormat("en-GB", { style: "currency", currency: S.currency });
  const money = (n) => fmt.format(n);
  const byId = (id) => P.find((p) => p.id === id);

  /* ---------- Cart (saved in the browser) ---------- */
  const KEY = "moteb_cart_v2";
  const Cart = {
    items: (() => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } })(),
    save() { localStorage.setItem(KEY, JSON.stringify(this.items)); render(); },
    lines() {
      return this.items.map((it) => {
        const p = byId(it.id); if (!p) return null;
        const opt = p.options ? p.options.find((o) => o.label === it.option) : null;
        const unit = opt ? opt.price : p.price;
        return { ...it, p, unit, total: unit * it.qty };
      }).filter(Boolean);
    },
    count() { return this.items.reduce((a, b) => a + b.qty, 0); },
    subtotal() { return this.lines().reduce((a, l) => a + l.total, 0); },
    add(id, option, qty) {
      const ex = this.items.find((i) => i.id === id && i.option === option);
      ex ? (ex.qty += qty) : this.items.push({ id, option, qty });
      this.save();
    },
    set(i, qty) { if (qty < 1) this.items.splice(i, 1); else this.items[i].qty = Math.min(qty, 999); this.save(); },
    clear() { this.items = []; this.save(); },
  };
  const delivery = (sub) => (sub === 0 ? 0 : S.deliveryFee);
  window.Moteb = { Cart, money, esc, byId, delivery };

  /* ---------- Cart drawer ---------- */
  function buildDrawer() {
    document.body.insertAdjacentHTML("beforeend", `
      <div class="drawer-bg" data-close-cart></div>
      <aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="cart-title">
        <div class="drawer__head"><h3 id="cart-title">Your bag</h3>
          <button class="icon-btn" data-close-cart aria-label="Close bag"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
        <div class="drawer__body" id="cart-body"></div>
        <div class="drawer__foot" id="cart-foot"></div>
      </aside>
      <div class="toast" role="status" aria-live="polite"></div>`);
  }
  const openCart = () => { document.body.classList.add("cart-open"); $(".drawer [data-close-cart]").focus(); };
  const closeCart = () => document.body.classList.remove("cart-open");

  function render() {
    $$(".cart-count").forEach((el) => { const n = Cart.count(); el.textContent = n || ""; el.dataset.n = n; });
    const body = $("#cart-body"), foot = $("#cart-foot");
    if (!body) return;
    const lines = Cart.lines();
    if (!lines.length) {
      body.innerHTML = `<div class="empty"><p class="muted">Your bag is empty.</p><a class="btn" href="shop.html">Shop now</a></div>`;
      foot.innerHTML = "";
    } else {
      body.innerHTML = lines.map((l, i) => `
        <div class="line">
          <a href="product.html?id=${l.p.id}"><img src="${esc(l.p.images[0])}" alt="" loading="lazy"></a>
          <div><div class="line__name">${esc(l.p.name)}</div>
            <div class="line__opt">${l.option ? esc((l.p.optionLabel || "Option") + ": " + l.option) + " · " : ""}${money(l.unit)}</div>
            <div class="qty"><button data-q="${i}" data-d="-1" aria-label="Decrease">−</button><input value="${l.qty}" data-qi="${i}" inputmode="numeric" aria-label="Quantity"><button data-q="${i}" data-d="1" aria-label="Increase">+</button></div></div>
          <div class="line__right"><b>${money(l.total)}</b><button class="remove" data-rm="${i}">Remove</button></div>
        </div>`).join("");
      const sub = Cart.subtotal();
      foot.innerHTML = `
        <div class="row"><span>Subtotal</span><b>${money(sub)}</b></div>
        <p class="note"><b>Free delivery within the UK.</b> Secure payment by card, Apple Pay or Google Pay.</p>
        <a class="btn btn--block" href="checkout.html">Checkout</a>`;
    }
    if (typeof window.onCartChange === "function") window.onCartChange();
  }

  let toastT;
  function toast(msg) {
    const t = $(".toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2200);
  }

  /* ---------- Product cards ---------- */
  const priceHTML = (p) => `${p.options && new Set(p.options.map((o) => o.price)).size > 1 ? "<small>From</small> " : ""}${money(p.price)}${p.priceSuffix ? `<small>${esc(p.priceSuffix)}</small>` : ""}`;
  const card = (p) => `
    <article class="card reveal">
      <a class="card__img" href="product.html?id=${p.id}">
        <img src="${esc(p.images[0])}" alt="${esc(p.name)}" loading="lazy" width="500" height="625">
        ${p.inStock === false || p.badge ? `<span class="badge">${p.inStock === false ? "Sold out" : esc(p.badge)}</span>` : ""}
        <span class="card__quick"><span class="btn btn--light btn--block">${p.options ? "Choose options" : "View product"}</span></span>
      </a>
      <div class="card__meta"><span class="card__cat">${esc(p.category)}</span><span class="price">${priceHTML(p)}</span></div>
      <h3 class="card__name"><a href="product.html?id=${p.id}">${esc(p.name)}</a></h3>
    </article>`;

  function renderGrids() {
    $$("[data-products]").forEach((el) => {
      const mode = el.dataset.products;
      const list = mode === "featured" ? P.filter((p) => p.featured) : P;
      el.innerHTML = list.map(card).join("");
    });
    const shop = $("[data-shop]");
    if (shop) {
      const cats = ["All", ...new Set(P.map((p) => p.category))];
      const params = new URLSearchParams(location.search);
      let active = cats.includes(params.get("c")) ? params.get("c") : "All";
      const f = $("[data-filters]"), g = $("[data-shop-grid]");
      const draw = () => {
        f.innerHTML = cats.map((c) => `<button class="chip" aria-pressed="${c === active}" data-c="${esc(c)}">${esc(c)}</button>`).join("");
        const list = active === "All" ? P : P.filter((p) => p.category === active);
        g.innerHTML = list.map(card).join("");
        f.hidden = cats.length <= 2;
        observe();
      };
      f.addEventListener("click", (e) => {
        const b = e.target.closest("[data-c]"); if (!b) return;
        active = b.dataset.c; history.replaceState(null, "", active === "All" ? "shop.html" : `shop.html?c=${encodeURIComponent(active)}`); draw();
      });
      draw();
    }
  }

  /* ---------- Product page ---------- */
  function renderPDP() {
    const el = $("[data-pdp]"); if (!el) return;
    const p = byId(el.dataset.id || new URLSearchParams(location.search).get("id"));
    if (!p) { el.innerHTML = `<div class="done"><h1>Product not found</h1><a class="btn" href="shop.html">Back to shop</a></div>`; return; }
    if (!el.dataset.id) document.title = `${p.name} — ${S.name}`;
    let opt = p.options ? p.options[0] : null, qty = 1;
    const price = () => money(opt ? opt.price : p.price) + (p.priceSuffix || "");
    el.innerHTML = `
      <div class="pdp">
        <div class="pdp__gallery"><div class="pdp__main"><img src="${esc(p.images[0])}" alt="${esc(p.name)}" width="800" height="1000" data-main></div>
          ${p.images.length > 1 ? `<div class="thumbs">${p.images.map((im, i) => `<button type="button" data-th="${i}" aria-label="Show photo ${i + 1}" aria-pressed="${i === 0}"><img src="${esc(im)}" alt="" loading="lazy"></button>`).join("")}</div>` : ""}</div>
        <div>
          <div class="crumbs"><a href="index.html">Home</a> / <a href="shop.html">Shop</a></div>
          <${el.dataset.id ? "h2" : "h1"} style="font-size:clamp(2.2rem,4vw,3.2rem)">${esc(p.name)}</${el.dataset.id ? "h2" : "h1"}>
          ${p.size ? `<div class="card__cat" style="margin-bottom:.6rem">${esc(p.size)}</div>` : ""}
          <div class="pdp__price" data-price>${price()}</div>
          <p class="muted">${esc(p.description)}</p>
          ${p.options ? `<span class="opt-label">${esc(p.optionLabel || "Option")}: <b data-optname>${esc(opt.label)}</b></span>
            <div class="opts" role="radiogroup">${p.options.map((o, i) => `<button class="opt" role="radio" aria-checked="${i === 0}" data-o="${i}">${esc(o.label)}</button>`).join("")}</div>` : ""}
          <span class="opt-label">Quantity</span>
          <div class="buy-row">
            <div class="qty"><button data-pq="-1" aria-label="Decrease">−</button><input value="1" data-pqi inputmode="numeric" aria-label="Quantity"><button data-pq="1" aria-label="Increase">+</button></div>
            <button class="btn" data-add${p.inStock === false ? " disabled" : ""}>${p.inStock === false ? "Sold out" : "Add to bag"}</button>
          </div>
          ${p.details ? `<ul class="ticks">${p.details.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>` : ""}
          ${p.origin ? `<p class="origin">${esc(p.origin)}</p>` : ""}
          <div class="info">
            <details><summary>Delivery</summary><p>Orders are packed within 1–2 working days. Delivery within the UK is free.</p></details>
            <details><summary>Secure payment</summary><p>Pay by card, Apple Pay or Google Pay through Stripe's secure checkout. Your card details never touch our website.</p></details>
            <details><summary>Returns</summary><p>Unopened, unused items can be returned within 14 days. For hygiene reasons we can't accept returns on opened hair or used products unless faulty.</p></details>
          </div>
        </div>
      </div>`;
    el.addEventListener("click", (e) => {
      const o = e.target.closest("[data-o]");
      if (o) { opt = p.options[+o.dataset.o]; $$("[data-o]", el).forEach((b) => b.setAttribute("aria-checked", b === o)); $("[data-optname]", el).textContent = opt.label; $("[data-price]", el).textContent = price(); }
      const th = e.target.closest("[data-th]");
      if (th) { $("[data-main]", el).src = p.images[+th.dataset.th]; $$("[data-th]", el).forEach((b) => b.setAttribute("aria-pressed", b === th)); }
      const q = e.target.closest("[data-pq]");
      if (q) { qty = Math.max(1, qty + +q.dataset.pq); $("[data-pqi]", el).value = qty; }
      if (e.target.closest("[data-add]")) { Cart.add(p.id, opt ? opt.label : null, qty); openCart(); }
    });
    $("[data-pqi]", el).addEventListener("change", (e) => { qty = Math.max(1, parseInt(e.target.value) || 1); e.target.value = qty; });
  }

  /* ---------- Scroll reveal ---------- */
  const io = "IntersectionObserver" in window ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -40px" }) : null;
  const observe = () => $$(".reveal:not(.in)").forEach((el) => (io ? io.observe(el) : el.classList.add("in")));

  /* ---------- Contact links from settings ---------- */
  function fillContacts() {
    $$("[data-email]").forEach((a) => { a.href = "mailto:" + S.orderEmail; if (!a.textContent.trim()) a.textContent = S.orderEmail; });
    $$("[data-whatsapp]").forEach((a) => S.whatsapp ? (a.href = "https://wa.me/" + S.whatsapp) : a.closest("[data-optional]")?.remove());
    $$("[data-instagram]").forEach((a) => S.instagram ? (a.href = S.instagram) : a.closest("[data-optional]")?.remove());
    $$("[data-tiktok]").forEach((a) => S.tiktok ? (a.href = S.tiktok) : a.closest("[data-optional]")?.remove());
    $$("[data-handle]").forEach((a) => (a.textContent = S.tiktok.match(/@[^/?]+/)?.[0] || "Follow us"));
    $$("[data-year]").forEach((y) => (y.textContent = new Date().getFullYear()));
    $$("[data-from-price]").forEach((y) => (y.textContent = money(P[0].price)));
  }

  /* ---------- Boot ---------- */
  buildDrawer();
  renderGrids();
  renderPDP();
  fillContacts();
  render();
  observe();
  if (location.hash) { const t = document.getElementById(location.hash.slice(1)); if (t) requestAnimationFrame(() => t.scrollIntoView()); }

  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-open-cart]")) { e.preventDefault(); openCart(); }
    if (e.target.closest("[data-close-cart]")) closeCart();
    const q = e.target.closest("[data-q]");
    if (q) { const i = +q.dataset.q; Cart.set(i, Cart.items[i].qty + +q.dataset.d); }
    const rm = e.target.closest("[data-rm]");
    if (rm) Cart.set(+rm.dataset.rm, 0);
    const m = e.target.closest(".menu-btn");
    if (m) { const n = $(".nav"); const o = n.classList.toggle("open"); m.setAttribute("aria-expanded", o); }
  });
  document.addEventListener("change", (e) => { if (e.target.matches("[data-qi]")) Cart.set(+e.target.dataset.qi, parseInt(e.target.value) || 0); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeCart(); });
  window.addEventListener("storage", (e) => { if (e.key === KEY) { Cart.items = JSON.parse(e.newValue || "[]"); render(); } });
})();

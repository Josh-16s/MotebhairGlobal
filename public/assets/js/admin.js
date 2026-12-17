/* Owner's dashboard. Everything private comes from /api/admin after signing in. */
(function () {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pounds = (pence) => new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(pence / 100);
  const num = (n) => n.toLocaleString("en-GB");
  const form = $("#edit-form"), saveBtn = $("[type=submit]", form), saveMsg = $(".form-msg", form);
  let texts = null, data = null, range = 30, saved = "";

  async function api(path, body) {
    let res;
    try {
      res = await fetch(`/api/admin/${path}`, body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    } catch { throw new Error("Couldn't reach the site. Please check your connection."); }
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(out.error || "Something went wrong. Please try again."), { status: res.status });
    return out;
  }

  /* ---------- Signing in ---------- */
  function showLogin(message = "") {
    $("#app").hidden = true; $("#login").hidden = false;
    const m = $("#login .form-msg"); m.textContent = message; m.className = "form-msg err";
    $("#login [name=password]").focus();
  }
  async function open() {
    try { fillForm((await api("settings")).settings); }
    catch (e) { return showLogin(e.status === 401 ? "" : e.message); }
    $("#login").hidden = true; $("#app").hidden = false;
    loadMetrics();
  }
  $("#login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target, btn = $("button", f);
    btn.disabled = true;
    try { await api("login", { password: f.password.value }); f.password.value = ""; await open(); }
    catch (err) { showLogin(err.message); }
    btn.disabled = false;
  });
  $("#logout").addEventListener("click", async () => {
    if (unsaved() && !confirm("You have unsaved changes. Sign out anyway?")) return;
    try { await api("logout", {}); } catch (e) { if (e.status !== 401) return alert(e.message); }
    leaving = true; location.reload();
  });

  /* ---------- Tabs ---------- */
  $$("[data-tab]").forEach((b) => b.addEventListener("click", () => {
    $$("[data-tab]").forEach((x) => x.setAttribute("aria-pressed", x === b));
    $$("[data-view]").forEach((v) => (v.hidden = v.dataset.view !== b.dataset.tab));
    if (b.dataset.tab === "text") { if (!texts) loadTexts(); } else if (b.dataset.tab !== "edit") loadMetrics();
    scrollTo(0, 0);
  }));
  $$("[data-range]").forEach((b) => b.addEventListener("click", () => {
    range = +b.dataset.range;
    $$("[data-range]").forEach((x) => x.setAttribute("aria-pressed", x === b));
    draw();
  }));

  /* ---------- Figures ---------- */
  async function loadMetrics() {
    const msg = $("#metrics-msg");
    try { data = await api("metrics"); msg.hidden = true; }
    catch (e) { if (e.status === 401) return showLogin("Please sign in again."); msg.textContent = e.message; msg.hidden = false; if (!data) return; }
    draw(); drawOrders();
  }
  const utc = (day) => new Date(`${day}T12:00:00Z`);
  const short = (day) => utc(day).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

  function days() {
    const end = utc(data.today), list = [];
    for (let i = range - 1; i >= 0; i--) {
      const day = new Date(end - i * 86400000).toISOString().slice(0, 10);
      list.push({ day, sales: 0, orders: 0, bottles: 0, visits: data.visits[day] || 0 });
    }
    const by = new Map(list.map((d) => [d.day, d]));
    for (const o of data.orders) {
      const d = by.get(o.day); if (!d) continue;
      d.sales += o.total - o.refunded;
      if (o.refunded < o.total) { d.orders++; d.bottles += o.bottles; }
    }
    return list;
  }

  function draw() {
    if (!data || $("#app").hidden) return;
    const list = days(), sum = (k, l = list) => l.reduce((a, d) => a + d[k], 0);
    const orders = sum("orders"), first = Object.keys(data.visits).sort()[0];
    const tracked = list.filter((d) => first && d.day >= first), seen = sum("visits", tracked);
    $("#tiles").innerHTML = [
      ["Sales after refunds", pounds(sum("sales"))],
      ["Orders", num(orders)],
      ["Bottles sold", num(sum("bottles"))],
      ["Average order", orders ? pounds(sum("sales") / orders) : "–"],
      ["Visits", first ? num(seen) : "–"],
      ["Orders per 100 visits", seen ? (sum("orders", tracked) / seen * 100).toFixed(1) : "–"],
    ].map(([k, v]) => `<div class="tile"><span>${k}</span><b>${v}</b></div>`).join("");

    // 90 days is shown by week so the bars stay readable
    const points = range < 90 ? list.map((d) => ({ ...d, label: short(d.day) })) : weekly(list);
    chart($("#chart-sales"), points, "sales", (v) => pounds(v), (v) => `£${num(v / 100)}`, 1000);
    chart($("#chart-visits"), points, "visits", (v) => `${num(v)} visit${v === 1 ? "" : "s"}`, num, 4);

    $("#figures").innerHTML = `<thead><tr><th scope="col">Day</th><th scope="col">Sales</th><th scope="col">Orders</th><th scope="col">Bottles</th><th scope="col">Visits</th></tr></thead><tbody>${
      [...list].reverse().map((d) => `<tr><th scope="row">${short(d.day)}</th><td>${pounds(d.sales)}</td><td>${num(d.orders)}</td><td>${num(d.bottles)}</td><td>${first && d.day >= first ? num(d.visits) : "–"}</td></tr>`).join("")}</tbody>`;
    $("#footnote").textContent = `${first ? `Visits have been counted since ${short(first)}. ` : "Visits will appear once people start arriving. "}A visit is someone arriving at the site; your own visits while signed in aren't counted. Refunds are taken off the day of the order. Stripe's fees aren't deducted.${data.complete ? "" : " Only the newest 3,000 orders are included."}`;
  }
  function weekly(list) {
    const out = [];
    for (let i = list.length; i > 0; i -= 7) {
      const w = list.slice(Math.max(0, i - 7), i), total = (k) => w.reduce((a, d) => a + d[k], 0);
      out.unshift({ label: w.length > 1 ? `${short(w[0].day)} – ${short(w.at(-1).day)}` : short(w[0].day), tick: short(w[0].day), sales: total("sales"), visits: total("visits") });
    }
    return out;
  }

  function niceMax(v, min) {
    v = Math.max(v, min);
    const p = 10 ** Math.floor(Math.log10(v));
    return [1, 2, 4, 5, 10].map((m) => m * p).find((m) => m >= v);
  }
  function chart(el, pts, key, full, axis, min) {
    const W = Math.max(260, el.clientWidth), H = 220, L = 48, B = 26, T = 8, ih = H - B - T, step = (W - L) / pts.length;
    const max = niceMax(Math.max(...pts.map((p) => p[key])), min), y = (v) => T + ih * (1 - v / max);
    const bw = Math.min(24, Math.max(2, step - 2)), every = Math.ceil(pts.length / Math.max(2, Math.floor((W - L) / 75)));
    const grid = [0, max / 2, max].map((v) => `<line class="grid" x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${esc(axis(v))}</text>`).join("");
    const bars = pts.map((p, i) => {
      const x = L + i * step + (step - bw) / 2, v = Math.max(0, p[key]), h = ih * v / max, r = Math.min(4, bw / 2, h), top = T + ih - h;
      return `<rect class="hit" x="${L + i * step}" y="${T}" width="${step}" height="${ih}" data-i="${i}"/>${h ? `<path class="bar" pointer-events="none" d="M${x} ${T + ih}V${top + r}Q${x} ${top} ${x + r} ${top}H${x + bw - r}Q${x + bw} ${top} ${x + bw} ${top + r}V${T + ih}Z"/>` : ""}${
        i % every === 0 ? `<text x="${L + i * step + step / 2}" y="${H - 6}" text-anchor="middle">${esc(p.tick || p.label)}</text>` : ""}`;
    }).join("");
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Bar chart. The same figures are in the table below.">${grid}${bars}</svg><div class="tip" hidden></div>`;
    const tip = $(".tip", el), show = (e) => {
      const hit = e.target.closest?.(".hit"); if (!hit) { tip.hidden = true; return; }
      const i = +hit.dataset.i, p = pts[i];
      tip.innerHTML = `<b>${esc(full(p[key]))}</b>${esc(p.label)}`; tip.hidden = false;
      const half = tip.offsetWidth / 2, x = el.offsetLeft + L + (i + .5) * step;
      tip.style.left = `${Math.min(Math.max(x, half + 4), el.offsetLeft + W - half)}px`;
      tip.style.top = `${el.offsetTop + y(Math.max(0, p[key])) - 6}px`;
    };
    el.onpointermove = show; el.onpointerdown = show; el.onpointerleave = () => (tip.hidden = true);
  }
  let t; addEventListener("resize", () => { clearTimeout(t); t = setTimeout(draw, 150); });

  /* ---------- Orders ---------- */
  function drawOrders() {
    const opened = new Set($$(".order[open]").map((d) => d.dataset.ref));
    $("#orders").innerHTML = data.orders.length ? data.orders.map((o) => {
      const when = new Date(o.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
      const refund = o.refunded ? ` <span class="refund">${o.refunded >= o.total ? "Refunded" : `${pounds(o.refunded)} refunded`}</span>` : "";
      const rows = [["Order", o.ref], ["Items", o.items], ["Deliver to", [o.name, o.address].filter(Boolean).join(", ")], ["Phone", o.phone], ["Email", o.email], ["Notes", o.notes]];
      return `<details class="order" data-ref="${esc(o.ref)}"${opened.has(o.ref) ? " open" : ""}><summary><span class="muted">${when}</span><span><b>${esc(o.name || o.email || o.ref)}</b> · ${num(o.bottles)} bottle${o.bottles === 1 ? "" : "s"}</span><span>${pounds(o.total)}${refund}</span></summary><dl>${
        rows.filter(([, v]) => v).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("")}</dl></details>`;
    }).join("") : `<div class="panel"><p class="muted">No orders yet. They'll appear here as soon as someone pays.</p></div>`;
  }

  /* ---------- Editing ---------- */
  const SIGNED_OUT = "You've been signed out, so this wasn't saved. Open the dashboard in a new tab, sign in, then press Save here again.";
  const values = () => ({ ...Object.fromEntries(new FormData(form)), inStock: form.inStock.checked });
  const snapshot = () => JSON.stringify(values());
  const isChanged = () => Boolean(saved) && snapshot() !== saved;
  function fillForm(s) {
    for (const [k, v] of Object.entries(s)) { const i = form.elements[k]; if (!i) continue; if (i.type === "checkbox") i.checked = v; else i.value = k === "price" ? v.toFixed(2) : v; }
    saved = snapshot(); saveBtn.disabled = true;
  }
  form.addEventListener("input", () => { saveBtn.disabled = !isChanged(); saveMsg.className = "form-msg muted"; saveMsg.textContent = isChanged() ? "You have unsaved changes." : ""; });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!isChanged()) return;
    const before = JSON.parse(saved), now = values();
    if (before.price !== now.price && !confirm(`Change the price from £${before.price} to £${now.price.replace(/^£/, "")}? Customers will pay the new price straight away.`)) return;
    if (before.inStock && !now.inStock && !confirm("Mark Moteb Rose as sold out? Customers won't be able to order until you tick “In stock” again.")) return;
    saveBtn.disabled = true; saveMsg.className = "form-msg muted"; saveMsg.textContent = "Saving…";
    try {
      fillForm((await api("settings", now)).settings);
      saveMsg.className = "form-msg ok"; saveMsg.textContent = "Saved. Your changes are live.";
    } catch (err) {
      saveBtn.disabled = false; saveMsg.className = "form-msg err";
      saveMsg.textContent = err.status === 401 ? SIGNED_OUT : err.message;
    }
  });

  /* ---------- Page text ---------- */
  const textForm = $("#text-form"), textBtn = $("[type=submit]", textForm), textMsg = $(".form-msg", textForm);
  const boxes = () => $$("textarea", textForm);
  const textEdits = () => Object.fromEntries(boxes().filter((t) => t.value !== texts[t.name].text).map((t) => [t.name, t.value]));
  const grow = (t) => { t.style.height = "auto"; t.style.height = `${t.scrollHeight + 2}px`; };

  function fillTexts(sections) {
    const opened = new Set($$("details[open]", textForm).map((d) => d.dataset.title));
    texts = Object.fromEntries(sections.flatMap((s) => s.fields.map((f) => [f.key, f])));
    const field = (f) => `<div class="tfield"><label class="f"><span>${esc(f.label)}</span><textarea name="${f.key}" maxlength="1000" rows="1">${esc(f.text)}</textarea></label><button type="button" class="undo" data-undo="${f.key}"${f.text === f.original ? " hidden" : ""}>Put back the original</button></div>`;
    $("#text-sections").innerHTML = sections.map((s) => `<details class="panel tsec" data-title="${esc(s.title)}"${opened.has(s.title) ? " open" : ""}><summary>${esc(s.title)}</summary><div>${s.fields.map(field).join("")}</div></details>`).join("");
    $$("details[open] textarea", textForm).forEach(grow);
  }
  async function loadTexts() {
    const note = $("#text-load");
    try { fillTexts((await api("texts")).sections); note.hidden = true; }
    catch (e) { if (e.status === 401) return showLogin("Please sign in again."); note.textContent = e.message; note.hidden = false; }
  }
  function textChanged(t) {
    grow(t);
    $(`[data-undo="${t.name}"]`, textForm).hidden = t.value === texts[t.name].original;
    const n = Object.keys(textEdits()).length;
    textBtn.disabled = !n; textMsg.className = "form-msg muted"; textMsg.textContent = n ? `${n} unsaved change${n === 1 ? "" : "s"}.` : "";
  }
  textForm.addEventListener("toggle", (e) => { if (e.target.open) $$("textarea", e.target).forEach(grow); }, true);
  textForm.addEventListener("input", (e) => textChanged(e.target));
  textForm.addEventListener("click", (e) => {
    const b = e.target.closest("[data-undo]"); if (!b) return;
    const t = textForm.elements[b.dataset.undo]; t.value = texts[b.dataset.undo].original; textChanged(t); t.focus();
  });
  textForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const edits = textEdits(); if (!Object.keys(edits).length) return;
    textBtn.disabled = true; textMsg.className = "form-msg muted"; textMsg.textContent = "Saving…";
    boxes().forEach((t) => (t.readOnly = true));
    try {
      fillTexts((await api("texts", edits)).sections);
      textMsg.className = "form-msg ok"; textMsg.textContent = "Saved. Your changes are live.";
    } catch (err) {
      textBtn.disabled = false; textMsg.className = "form-msg err"; textMsg.textContent = err.status === 401 ? SIGNED_OUT : err.message;
    }
    boxes().forEach((t) => (t.readOnly = false));
  });

  let leaving = false;
  const unsaved = () => isChanged() || Boolean(texts && Object.keys(textEdits()).length);
  addEventListener("beforeunload", (e) => { if (!leaving && unsaved()) e.preventDefault(); });

  open();
})();

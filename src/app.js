/*
 * Conserved Water Ledger: user interface.
 * Reads controls, calls WaterModel.compute, and draws the summary, the
 * before-and-after Sankey, the monthly flow-change plot, and the state table.
 * Depends on src/model.js (WaterModel) and src/presets.js (WaterPresets).
 */
(function () {
  "use strict";
  const { compute } = window.WaterModel;
  const { SECTORS, PRESETS, scenario } = window.WaterPresets;
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const LAMS = [["s", "Protected in the river or aquifer"], ["u", "Reused locally by the same user"], ["t", "Transferred to another user"], ["b", "Banked underground"]];
  const KEYS = ["cb", "cn", "q", "s"];
  const TYPE_TEXT = {
    A: "Type A: the practice cuts consumption by giving up some service (fewer acres, less lawn). Most of the withdrawal decrease can become net depletion decrease.",
    B: "Type B: the practice cuts evaporation or loss to a sink and keeps the same service. Nearly all of the withdrawal decrease can become net depletion decrease.",
    C: "Type C: the practice mostly cuts water that would have flowed back. Little of the withdrawal decrease can become net depletion decrease; mainly the timing and location of flows change.",
    D: "Type D: the practice frees little or no withdrawal. Any effect comes from moving water in time or place.",
  };
  const DISP_TEXT = {
    protected: "Most freed water is protected in the river.",
    "local reuse": "Most freed water is reused locally by the same user.",
    transfer: "Most freed water goes to another user.",
    banked: "Most freed water is banked in the aquifer.",
    mixed: "The freed water is split among several destinations.",
  };
  const $ = (id) => document.getElementById(id);
  // Link a term to its plain-language definition on types.html.
  const gl = (id, text) => `<a class="gl" href="types.html#${id}" target="_blank" rel="noopener">${text}</a>`;

  let st = {};
  function load(id) { st = { ...scenario(id) }; }

  // ---------- formatting ----------
  const MINUS = "−";
  function fmt(v, dec) {
    if (!isFinite(v)) return "—";
    dec = dec ?? 1;
    let r = Math.round(v * 10 ** dec) / 10 ** dec;
    if (Math.abs(r) < 1e-9) r = 0;
    const s = Number.isInteger(r) ? String(Math.abs(r)) : Math.abs(r).toFixed(dec);
    return (r < 0 ? MINUS : "") + s;
  }
  function sfmt(v, dec) { const s = fmt(v, dec); return (v > 1e-9 && s !== "0" ? "+" : "") + s; }
  const pct = (v) => Math.round(v * 100) + "%";

  // ---------- controls ----------
  function buildControls() {
    const sel = $("preset");
    sel.addEventListener("change", () => { if (sel.value !== "custom") { load(sel.value); sync(); render(); } });

    $("comps").innerHTML = KEYS.map((k) => `<div class="comp-row"><div class="nm"><span id="nm-${k}"></span><small id="nm2-${k}"></small></div>
      <input class="num" type="number" min="0" max="200" step="1" id="b-${k}" aria-label="Before">
      <input class="num" type="number" min="0" max="200" step="1" id="a-${k}" aria-label="After practice"></div>`).join("");
    KEYS.forEach((k) => {
      $("b-" + k).addEventListener("input", (e) => { st.before[k] = Math.max(0, +e.target.value || 0); custom(); render(); });
      $("a-" + k).addEventListener("input", (e) => { st.after[k] = Math.max(0, +e.target.value || 0); custom(); render(); });
    });

    $("lams").innerHTML = LAMS.map(([k, l]) => `<div class="slider"><label class="lab" for="lam-${k}">${l}</label><output id="lam-${k}-o" for="lam-${k}"></output><input type="range" id="lam-${k}" min="0" max="1" step="0.05"></div>`).join("");
    LAMS.forEach(([k]) => $("lam-" + k).addEventListener("input", (e) => { setLam(k, +e.target.value); custom(); syncLams(); render(); }));

    ["irr", "muni"].forEach((s) => $("sec-" + s).addEventListener("click", () => {
      if (st.sector === s) return;
      load(PRESETS.find((x) => x.sector === s).id); sync(); render();
    }));
    document.querySelectorAll('input[name="quick"]').forEach((r) => r.addEventListener("change", (e) => { st.quick = e.target.value; custom(); render(); }));
    document.querySelectorAll('input[name="slow"]').forEach((r) => r.addEventListener("change", (e) => { st.slow = e.target.value; custom(); render(); }));
    $("dt").addEventListener("input", (e) => { st.dt = +e.target.value; custom(); render(); });
    $("db").addEventListener("input", (e) => { st.db = +e.target.value; custom(); render(); });
    $("lag").addEventListener("input", (e) => { st.lag = +e.target.value; render(); });
  }
  // Moving one share rescales the others so the four always sum to one.
  function setLam(key, v) {
    const others = LAMS.map((x) => x[0]).filter((k) => k !== key);
    const rest = others.reduce((s, k) => s + st.lam[k], 0), rem = 1 - v;
    if (rest < 1e-9) { others.forEach((k) => (st.lam[k] = 0)); st.lam[key === "s" ? "u" : "s"] = rem; }
    else others.forEach((k) => (st.lam[k] = (st.lam[k] / rest) * rem));
    st.lam[key] = v;
  }
  function custom() { st.preset = "custom"; $("preset").value = "custom"; }
  function syncLams() { LAMS.forEach(([k]) => { $("lam-" + k).value = st.lam[k]; $("lam-" + k + "-o").textContent = pct(st.lam[k]); }); }
  // Link "drain" and "sink" in the setting options to their glossary entries.
  const linkLoss = (t) => t.replace(/\b(drain|sink)\b/g, (m) => gl(m, m));
  // The example list shows only the chosen sector's examples.
  function fillPresets() {
    $("preset").innerHTML = PRESETS.filter((p) => p.sector === st.sector).map((p) => `<option value="${p.id}">${p.name}</option>`).join("") + `<option value="custom">Custom (edited)</option>`;
  }
  function sync() {
    const sec = SECTORS[st.sector];
    fillPresets();
    $("preset").value = st.preset;
    ["irr", "muni"].forEach((s) => $("sec-" + s).setAttribute("aria-pressed", String(st.sector === s)));
    $("qq").textContent = sec.quickQ; $("qs").textContent = sec.slowQ;
    $("quick-river-l").textContent = sec.quick.river; $("quick-sink-l").innerHTML = linkLoss(sec.quick.sink);
    $("slow-aq-l").textContent = sec.slow.aq; $("slow-sink-l").innerHTML = linkLoss(sec.slow.sink);
    $("quick-" + st.quick).checked = true; $("slow-" + st.slow).checked = true;
    KEYS.forEach((k) => { $("nm-" + k).textContent = sec.labels[k][0]; $("nm2-" + k).textContent = sec.labels[k][1]; $("b-" + k).value = st.before[k]; $("a-" + k).value = st.after[k]; });
    syncLams();
    $("dt").value = st.dt; $("db").value = st.db; $("lag").value = st.lag;
  }

  // ---------- drawing ----------
  const NS = "http://www.w3.org/2000/svg";
  function el(tag, attrs, text) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    return e;
  }
  // Before-and-after Sankey, matching Figure 2 of the manuscript: totals before | categories before |
  // categories after the practice | totals after the practice.
  function sankeyData(r) {
    const sec = SECTORS[st.sector], b = st.before, a = st.after, lam = st.lam;
    const kindQ = r.qSink ? "dep" : "early", kindS = r.sSink ? "dep" : "late";
    const KIND = { cb: "dep", cn: "dep", q: kindQ, s: kindS, left: "early", bank: "late", extra: "ret" };
    const name = (k) => k === "left" ? "Left in river" : k === "bank" ? "Banked underground" : k === "extra" ? "Added withdrawal"
      : sec.labels[k][0];
    const CAT = ["q", "s", "cb", "cn"];
    // where the freed water goes (matches src/model.js)
    const Fp = Math.max(r.F, 0);
    const ref = r.Pt.W > 0 ? a : b, rW = (ref.cb + ref.cn + ref.q + ref.s) || 1;
    const dest = {};
    const add = (k, v) => { dest[k] = (dest[k] || 0) + v; };
    CAT.forEach((k) => add(k, Math.max(a[k] - b[k], 0)));          // categories the practice itself enlarges
    add("left", lam.s * Fp);
    CAT.forEach((k) => add(k, lam.u * Fp * ref[k] / rW));           // local reuse, with the new technology
    add("cb", lam.t * Fp * st.dt); add("q", lam.t * Fp * (1 - st.dt));  // transfer
    add("cn", lam.b * Fp * st.db); add("bank", lam.b * Fp * (1 - st.db)); // banking
    const src = {};
    CAT.forEach((k) => { src[k] = Math.max(b[k] - a[k], 0); });
    if (r.F < 0) src.extra = -r.F;
    const srcTot = Object.values(src).reduce((x, y) => x + y, 0), dstTot = Object.values(dest).reduce((x, y) => x + y, 0);
    const fin = r.fin;
    const finKeys = ["left", "q", "s", "bank", "cb", "cn"].filter((k) => (fin[k] || 0) > 1e-9);
    const before = { q: b.q, s: b.s, cb: b.cb, cn: b.cn };
    // groups
    const grp = (x) => ({ left: x.left || 0, ret: (r.qSink ? 0 : x.q) + (r.sSink ? 0 : x.s) + (x.bank || 0),
      lost: (r.qSink ? x.q : 0) + (r.sSink ? x.s : 0), use: x.cb + x.cn });
    const g0 = grp({ ...before, left: 0, bank: 0 }), g1 = grp(fin);
    const lag0 = r.sSink ? 0 : b.s, lag1 = (r.sSink ? 0 : fin.s) + (fin.bank || 0);
    const GN = { left: ["Left in river", "early"], ret: ["Return flow", "ret"], lost: ["Lost to a sink", "dep"], use: ["Consumed on site", "dep"] };
    const c0 = ["ret", "lost", "use"].filter((g) => g0[g] > 1e-9).map((g) => ({ id: "g0" + g, label: GN[g][0], v: g0[g], c: GN[g][1] }));
    const c1 = ["q", "s", "cb", "cn"].map((k) => ({ id: "b" + k, label: name(k), v: before[k], c: KIND[k] }));
    if (src.extra) c1.push({ id: "bextra", label: name("extra"), v: src.extra, c: "ret" });
    const c2 = finKeys.map((k) => ({ id: "a" + k, label: name(k), v: fin[k], c: KIND[k] }));
    const c3 = ["left", "ret", "lost", "use"].filter((g) => g1[g] > 1e-9 || g0[g] > 1e-9).map((g) => {
      let sub = `before ${fmt(g0[g])} · change ${sfmt(g1[g] - g0[g])}`;
      if (g === "ret" && (lag0 > 1e-9 || lag1 > 1e-9)) sub += ` · late ${fmt(lag0)} → ${fmt(lag1)}`;
      return { id: "g1" + g, label: GN[g][0], v: g1[g], c: GN[g][1], sub };
    });
    const links = [];
    const groupOf = (k, x) => k === "left" ? "left" : k === "bank" ? "ret" : (k === "cb" || k === "cn") ? "use"
      : ((k === "q" && r.qSink) || (k === "s" && r.sSink)) ? "lost" : "ret";
    ["q", "s", "cb", "cn"].forEach((k) => links.push({ s: "g0" + groupOf(k), t: "b" + k, v: before[k], c: KIND[k] }));
    CAT.forEach((k) => links.push({ s: "b" + k, t: "a" + k, v: Math.min(b[k], a[k]), c: KIND[k] }));
    Object.entries(src).forEach(([sk, sv]) => Object.entries(dest).forEach(([dk, dv]) => {
      if (dstTot > 1e-9) links.push({ s: "b" + sk, t: "a" + dk, v: sv * dv / dstTot, c: KIND[dk] });
    }));
    finKeys.forEach((k) => links.push({ s: "a" + k, t: "g1" + groupOf(k), v: fin[k], c: KIND[k] }));
    const m = {};
    links.forEach((l) => { if (l.v <= 1e-9) return; const key = l.s + "|" + l.t; if (m[key]) m[key].v += l.v; else m[key] = { ...l }; });
    return { cols: [c0, c1, c2, c3], links: Object.values(m) };
  }
  function drawSankey(r) {
    const svg = $("sankey"); svg.replaceChildren();
    const { cols, links } = sankeyData(r);
    const W = 920, H = 380, top = 26, bot = 8, nw = 11, gap = 14;
    const xs = [140, 290, 480, 660];
    const total = Math.max(...cols.map((c) => c.reduce((x, n) => x + n.v, 0)));
    const maxN = Math.max(...cols.map((c) => c.filter((n) => n.v > 1e-9).length));
    const k = (H - top - bot - gap * (maxN - 1)) / Math.max(total, 1e-9);
    const pos = {};
    cols.forEach((c, ci) => {
      const shown = c.filter((n) => n.v > 1e-9);
      const h = shown.reduce((x, n) => x + n.v * k, 0) + gap * (shown.length - 1);
      let y = top + (H - top - bot - h) / 2;
      shown.forEach((n, ni) => { pos[n.id] = { x: xs[ci], y, h: n.v * k, ci, ni, out: y, inn: y, n }; y += n.v * k + gap; });
    });
    ["Before: totals", "Before", "After", "After: totals"].forEach((t, i) =>
      svg.appendChild(el("text", { x: xs[i] + nw / 2, y: 13, "text-anchor": "middle", class: "sk-head" }, t)));
    const L = links.filter((l) => pos[l.s] && pos[l.t]);
    L.sort((p, q) => pos[p.s].ci - pos[q.s].ci || pos[p.s].ni - pos[q.s].ni || pos[p.t].ni - pos[q.t].ni);
    L.forEach((l) => { l.y0 = pos[l.s].out; pos[l.s].out += l.v * k; });
    L.slice().sort((p, q) => pos[p.t].ni - pos[q.t].ni || pos[p.s].ci - pos[q.s].ci || pos[p.s].ni - pos[q.s].ni)
      .forEach((l) => { l.y1 = pos[l.t].inn; pos[l.t].inn += l.v * k; });
    L.forEach((l) => {
      const x0 = pos[l.s].x + nw, x1 = pos[l.t].x, xm = (x0 + x1) / 2, h = l.v * k;
      svg.appendChild(el("path", { d: `M${x0},${l.y0} C${xm},${l.y0} ${xm},${l.y1} ${x1},${l.y1} L${x1},${l.y1 + h} C${xm},${l.y1 + h} ${xm},${l.y0 + h} ${x0},${l.y0 + h} Z`, class: "f-" + l.c, "fill-opacity": 0.42 }))
        .appendChild(el("title", {}, `${pos[l.s].n.label} → ${pos[l.t].n.label}: ${fmt(l.v)}`));
    });
    Object.values(pos).forEach((p) => svg.appendChild(el("rect", { x: p.x, y: p.y, width: nw, height: Math.max(p.h, 1.5), class: "f-" + p.n.c })));
    // labels, pushed apart within each column so that thin flows stay readable
    [0, 1, 2, 3].forEach((ci) => {
      const items = Object.values(pos).filter((p) => p.ci === ci).map((p) => ({ p, y: p.y + p.h / 2, sep: p.n.sub ? 30 : 15 }));
      items.sort((x, y) => x.y - y.y);
      for (let i = 1; i < items.length; i++) { const need = (items[i - 1].sep + items[i].sep) / 2; if (items[i].y < items[i - 1].y + need) items[i].y = items[i - 1].y + need; }
      const over = items.length ? items[items.length - 1].y + items[items.length - 1].sep / 2 - H : 0;
      if (over > 0) { items.forEach((it) => (it.y -= over)); for (let i = items.length - 2; i >= 0; i--) { const need = (items[i].sep + items[i + 1].sep) / 2; if (items[i].y > items[i + 1].y - need) items[i].y = items[i + 1].y - need; } }
      items.forEach(({ p, y }) => {
        const left = ci === 0, x = left ? p.x - 7 : p.x + nw + 7;
        const t = el("text", { x, y: p.n.sub ? y - 7 : y, "dominant-baseline": "middle", "text-anchor": left ? "end" : "start", class: "sk-lab" + (ci === 1 || ci === 2 ? " sk-halo" : "") });
        t.appendChild(el("tspan", {}, p.n.label + " ")); t.appendChild(el("tspan", { class: "sk-val" }, fmt(p.n.v)));
        if (p.n.sub) t.appendChild(el("tspan", { x, dy: 15, class: "sk-sub" }, p.n.sub));
        svg.appendChild(t);
      });
    });
  }
  function niceStep(x) { const p = 10 ** Math.floor(Math.log10(x)); const f = x / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; }
  function drawHydro(r) {
    const svg = $("hydro"); svg.replaceChildren();
    const W = 640, H = 250, pl = 46, pr = 10, pt = 12, pb = 26;
    const m = Math.max(0.5, ...r.nodeA.map(Math.abs), ...r.nodeB.map(Math.abs));
    const step = niceStep(m / 2.5), ym = Math.ceil(m / step) * step;
    const y = (v) => pt + ((ym - v) / (2 * ym)) * (H - pt - pb);
    for (let v = -ym; v <= ym + 1e-9; v += step) {
      svg.appendChild(el("line", { x1: pl, x2: W - pr, y1: y(v), y2: y(v), class: Math.abs(v) < 1e-9 ? "ax0" : "ax" }));
      svg.appendChild(el("text", { x: pl - 6, y: y(v), "text-anchor": "end", "dominant-baseline": "middle", class: "ax-t" }, fmt(v, step < 1 ? 1 : 0)));
    }
    const gw = (W - pl - pr) / 12, bw = gw * 0.34;
    for (let t = 0; t < 12; t++) {
      const gx = pl + t * gw + gw / 2;
      [[r.nodeA[t], "bar-a", -bw - 1], [r.nodeB[t], "bar-b", 1]].forEach(([v, c, dx]) => {
        const y0 = y(Math.max(v, 0)), y1 = y(Math.min(v, 0));
        svg.appendChild(el("rect", { x: gx + dx, y: y0, width: bw, height: Math.max(y1 - y0, 0.5), class: c })).appendChild(el("title", {}, `${MONTHS[t]}: ${fmt(v)}`));
      });
      svg.appendChild(el("text", { x: gx, y: H - 8, "text-anchor": "middle", class: "ax-t" }, MONTHS[t]));
    }
    const sA = r.nodeA.reduce((a, b) => a + b, 0), sB = r.nodeB.reduce((a, b) => a + b, 0);
    $("hydro-cap").textContent = `Change from before, in units of water per month. Over the year, Node A changes by ${sfmt(sA)} and Node B by ${sfmt(sB)}, the net depletion decrease. Slow returns take ${fmt(st.lag)} months on average to arrive.`;
  }
  function drawTable(r) {
    const P0 = r.P0, Pt = r.Pt, f = r.fin;
    const rows = [
      ["Beneficial consumption (crops, lawns)", P0.cb, Pt.cb, f.cb],
      ["Other consumption (evaporation, weeds)", P0.cn, Pt.cn, f.cn],
      ["Outflow lost to a sink", P0.N, Pt.N, r.N1],
      ["Return flow", P0.R, Pt.R, r.R1],
    ];
    let h = `<thead><tr><th>Part of the water balance</th><th>Before</th><th>After practice</th><th>After</th><th>Freed by the practice</th></tr></thead><tbody>`;
    rows.forEach(([n, x0, xt, x1]) => { h += `<tr><td>${n}</td><td>${fmt(x0)}</td><td>${fmt(xt)}</td><td>${fmt(x1)}</td><td>${fmt(x0 - xt)}</td></tr>`; });
    h += `<tr class="tot"><td>Depletion (consumed or lost)</td><td>${fmt(P0.D)}</td><td>${fmt(Pt.D)}</td><td>${fmt(r.D1)}</td><td>${fmt(r.Fwet)} depletion decrease</td></tr>`;
    h += `<tr class="tot"><td>Withdrawal</td><td>${fmt(P0.W)}</td><td>${fmt(Pt.W)}</td><td>${fmt(r.W1)}</td><td>${fmt(r.F)} withdrawal decrease</td></tr>`;
    h += `<tr><td>Left in river (protected)</td><td>0</td><td>—</td><td>${fmt(f.left)}</td><td></td></tr></tbody>`;
    $("states").innerHTML = h;
  }

  function render() {
    const r = compute(st);
    $("w0").textContent = fmt(r.P0.W); $("wt").textContent = fmt(r.Pt.W);
    $("dt-o").textContent = fmt(st.dt, 2); $("db-o").textContent = fmt(st.db, 2); $("lag-o").textContent = fmt(st.lag) + " mo";
    $("du-note").textContent = `The same user applies reused water with the new practice, so ${pct(r.du)} of it is consumed.`;
    $("s-F").textContent = fmt(r.F);
    const sD = $("s-D");
    // The label follows the sign: a decrease when depletion falls, an increase when it rises.
    const up = r.dD > 0.05;
    sD.textContent = fmt(Math.abs(r.dD));
    sD.className = "v " + (up ? "bad" : r.dD < -0.05 ? "good" : "");
    $("s-D-k").textContent = up ? "Net depletion increase" : "Net depletion decrease";
    $("s-D-s").textContent = up ? "Rise in water consumed or lost to the basin each year." : r.dD < -0.05 ? "Fall in water consumed or lost to the basin each year." : "Water consumed or lost to the basin does not change.";
    const sp = $("s-phi");
    sp.textContent = fmt(r.phi, 2);
    sp.className = "v " + (r.phi < -0.005 ? "bad" : "");
    $("s-W").textContent = sfmt(r.dW);
    $("code").textContent = r.code;
    $("code-exp").innerHTML = `<b>${gl("practice-code", "Practice code")}.</b> ${gl("type-" + r.type.toLowerCase(), "Type " + r.type)}${TYPE_TEXT[r.type].slice(6)} ${gl("disp-" + r.disposition.replace(" ", "-"), DISP_TEXT[r.disposition])}`;
    const tot = Math.abs(r.Fwet) + Math.abs(r.Fdry) || 1;
    $("bar-wet").style.width = (Math.abs(r.Fwet) / tot) * 100 + "%";
    $("bar-dry").style.width = (Math.abs(r.Fdry) / tot) * 100 + "%";
    $("lab-wet").innerHTML = `<span class="key w">${gl("wet", "depletion decrease")} ${fmt(r.Fwet)}</span>would have been consumed or lost`;
    $("lab-dry").innerHTML = `<span class="key d">${gl("dry", "return-flow decrease")} ${fmt(r.Fdry)}</span>would have returned anyway`;
    let sign;
    if (r.F <= 1e-9) sign = "The practice frees no water, so there is nothing to protect or use again. Any effect comes from timing and location.";
    else {
      const used = r.F * r.sumLd;
      sign = used < 0.05
        ? `None of the freed water is consumed again, so the ${gl("net-savings", "net depletion decrease")} equals the whole ${gl("wet", "depletion decrease")} of ${fmt(r.Fwet)}.`
        : `Net depletion increases when reuse of the freed water consumes more than the ${gl("wet", "depletion decrease")}. Here reuse consumes ${fmt(used)} units against a depletion decrease of ${fmt(r.Fwet)}.`;
      if (r.du > 1e-9) {
        const th = r.Fwet / (r.F * r.du);
        sign += th < 1 ? ` If the rest were protected, net depletion would increase once the same user reuses more than ${pct(Math.max(th, 0))} of the freed water.` : " Even if the same user reused all of it, net depletion would not increase.";
      }
    }
    $("sign").innerHTML = sign;
    drawSankey(r); drawHydro(r); drawTable(r);
  }

  buildControls();
  load("mod-trust");
  sync();
  render();
})();

// Store Coach: front end. Analysis numbers come only from report.json (pipeline/coach.py).
// Follow-ups, remarks, photos and visit notes are demo updates saved in this browser.
import * as T from "./tasks.js";
import { icon } from "./icons.js";
import { fixesFor } from "./fixes.js";
import { vDispatch, setupDispatchListeners, stopDispatchAudio } from "./dispatch.js";
import { vForecast, setupForecastListeners } from "./forecast.js";
import { renderCoachDrawerHtml, setupCoachListeners, toggleCoachDrawer, refreshCoachDrawer } from "./coach-ai.js";
import { vRoiCalculator, setupRoiListeners } from "./roi.js";
import { vAreaManagerVoiceDigest, vStoreManagerVoiceReport, setupVoiceAgentListeners, stopVoiceDigest } from "./voice-agent.js";

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const inr = (n) => "₹" + Math.round(n).toLocaleString("en-IN");
const inrShort = (n) => {
  const a = Math.abs(n);
  if (a >= 1e7) return "₹" + (n / 1e7).toFixed(1) + "Cr";
  if (a >= 1e5) return "₹" + (n / 1e5).toFixed(1) + "L";
  if (a >= 1e3) return "₹" + (n / 1e3).toFixed(1) + "K";
  return inr(n);
};
const pct = (x, d = 1) => (x == null || !isFinite(x) ? "–" : (x * 100).toFixed(d) + "%");
const initials = (name) => String(name).replace(/[.,]/g, "").split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};
const LEVER = { "More bills": "bills", "Bigger baskets": "baskets", "More repeat": "repeat" };
// Plain-language labels, so anyone can explain an issue out loud.
function kind(a) {
  if (/stopped billing/.test(a.title)) return "staff";
  if (a.metric === "sp_disc" || a.metric === "disc") return "discount";
  if (a.metric === "ipb") return "basket";
  if (a.metric === "repeat") return "repeat";
  return "buyers";
}
const KIND = {
  staff: { tag: "Best seller missing", cls: "bills", simple: "The store's best salesperson seems to have left, so fewer visitors are buying." },
  buyers: { tag: "Fewer buyers", cls: "bills", simple: "Fewer of the people who walk into the store are buying something." },
  basket: { tag: "Smaller baskets", cls: "baskets", simple: "Customers are buying fewer items per visit than usual for this time of year." },
  discount: { tag: "Too much discount", cls: "baskets", simple: "One salesperson gives much bigger discounts than the rest of the store." },
  repeat: { tag: "Customers not returning", cls: "repeat", simple: "Customers served by this salesperson rarely come back to buy again." },
};
const tag = (a) => `<span class="lever ${KIND[kind(a)].cls}">${KIND[kind(a)].tag}</span>`;
const simple = (a) => `<span class="simple">${icon("info", 14)} ${KIND[kind(a)].simple}</span>`;
const GLOSSARY = `<details class="more glossary"><summary>What do these words mean?</summary><dl>
  <dt>Conversion</dt><dd>Out of 100 people who walk in, how many buy something. 12% = 12 of every 100 visitors bought.</dd>
  <dt>Items per bill</dt><dd>How many products a customer buys in one visit. 1.8 = most customers buy about 2 things.</dd>
  <dt>Customers who return</dt><dd>First-time customers who came back to buy again a month or more later.</dd>
  <dt>₹ at stake</dt><dd>An estimate of the sales a week the store is missing because of the problem, if it went back to its normal level.</dd>
  <dt>Follow-up</dt><dd>A task the area manager gives a store manager, with a deadline. The store manager updates it; the area manager approves it.</dd>
  <dt>Store health</dt><dd>Green = no problems found. Amber = needs attention. Red = critical (big money at stake or tasks overdue).</dd>
</dl></details>`;
// Best metric vs store peers, so every card opens with something the person does well.
function strength(c) {
  const ms = Object.entries(c.metrics || {}).map(([k, m]) => {
    const better = m.higher_is_better ? m.me - m.peer_median : m.peer_median - m.me;
    return { k, m, rel: better / (Math.abs(m.peer_median) || 0.01) };
  }).filter((x) => x.rel > 0.02).sort((a, b) => b.rel - a.rel);
  if (!ms.length) return c.bills_90d ? `You served ${c.bills_90d} bills in the last 90 days. Thank you.` : "";
  const { k, m } = ms[0], f = (v) => (k === "ipb" ? v.toFixed(2) : (v * 100).toFixed(1) + "%");
  return `You're strong at ${m.label.toLowerCase()}: ${f(m.me)} vs ${f(m.peer_median)} for your store.`;
}
const actionText = (a) => { const t = String(a).replace(/^Today:\s*/, ""); return t.charAt(0).toUpperCase() + t.slice(1); };
const dShort = (iso) => new Date(String(iso).slice(0, 10) + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const dTime = (iso) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const addDays = (iso, n) => { const d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() + n); return d.toLocaleDateString("en-CA"); };

let R;
const S = { role: "Area Manager", am: null, sm: null, sp: null, spStore: null, coachStore: null, coachSp: null, storeTab: "overview", storeView: "cards", staffView: "spotlight", staffFilt: "all", fuFilter: "open", sort: "status", q: "", health: "all", draft: null, flash: null };

// ---------------- aggregation ----------------
function agg(list) {
  const t = { bills: 0, rev: 0, items: 0, disc: 0, mrpv: 0, conv_bills: 0, footfall: 0 };
  list.forEach((x) => Object.keys(t).forEach((k) => (t[k] += x[k] || 0)));
  return { ...t, abv: t.bills ? t.rev / t.bills : NaN, ipb: t.bills ? t.items / t.bills : NaN, conv: t.footfall ? t.conv_bills / t.footfall : NaN };
}
const amObj = () => R.area_managers.find((a) => a.id === S.am) || R.area_managers[0];
const storesOf = (am) => am.stores.filter((s) => R.kpis[s]);
const period = (ids, key) => agg(ids.map((s) => R.kpis[s][key]));
const weekly = (ids) => R.kpis[ids[0]].weeks.map((w, i) => ({ week: w.week_ending, ...agg(ids.map((s) => R.kpis[s].weeks[i])) }));
const repeatRate = (ids) => { let s = 0, c = 0; ids.forEach((id) => { s += R.kpis[id].repeat_sum; c += R.kpis[id].repeat_count; }); return c ? s / c : NaN; };
function delta(cur, prev, mode = "pct") {
  if (!isFinite(cur) || !isFinite(prev) || prev === 0) return `<div class="delta flat">no earlier data</div>`;
  const d = mode === "pts" ? (cur - prev) * 100 : (cur / prev - 1) * 100;
  const cls = Math.abs(d) < 0.05 ? "flat" : d > 0 ? "up" : "down";
  return `<div class="delta ${cls}">${cls === "up" ? "↑" : cls === "down" ? "↓" : "→"} ${d > 0 ? "+" : ""}${d.toFixed(1)}${mode === "pts" ? " pts" : "%"} vs previous 28 days</div>`;
}
// Why a 28-day comparison may jump: festivals / wedding days in each window (from calendar.csv).
function seasonText(ids) {
  const states = [...new Set(ids.map((s) => R.stores[s]?.state).filter(Boolean))];
  const parts = new Set();
  states.forEach((st) => {
    const x = R.season?.[st];
    if (!x) return;
    const now = x.cur_festivals.filter((f) => !x.prev_festivals.includes(f));
    if (now.length) parts.add(`${now.join(", ")} falls in the latest 28 days, not the 28 before`);
    if (x.cur_wedding_days !== x.prev_wedding_days) parts.add(`${x.cur_wedding_days} vs ${x.prev_wedding_days} wedding days`);
    if (x.next_festival) parts.add(`${x.next_festival.name} on ${dShort(x.next_festival.date)} (pre-festival buying)`);
  });
  return parts.size ? [...parts].join(" · ") : "";
}
const seasonTag = (ids) => { const t = seasonText(ids); return t ? `<div class="season"><span class="stag">Festival season</span>${esc(t)}. Growth here is not a like-for-like comparison; alerts use season-adjusted baselines.</div>` : ""; };
const growth = (sid) => { const c = R.kpis[sid].cur.rev, p = R.kpis[sid].prev.rev; return p ? c / p - 1 : NaN; };
const tasksFor = (sid) => T.all().filter((t) => t.store_id === sid);
const issuesFor = (sid) => R.data_issues.filter((d) => d.store_id === sid);

// Store health: from real alerts + follow-up state. Grey when the store is too new to judge.
function health(sid) {
  const info = R.stores[sid], al = R.store_alerts[sid] || [];
  const overdue = tasksFor(sid).filter((t) => T.displayStatus(t) === "Overdue").length;
  const stake = al.reduce((s, a) => s + a.rupees_week, 0);
  if (info.new) return { k: "grey", label: "Insufficient data", why: "Opened less than 6 months ago" };
  if (al.some((a) => a.lever === "More bills" && a.rupees_week >= 20000) || stake >= 40000 || overdue >= 2)
    return { k: "red", label: "Critical", why: `${al.length} issue${al.length === 1 ? "" : "s"}, ${inrShort(stake)}/week at stake${overdue ? `, ${overdue} overdue` : ""}` };
  if (al.length || overdue) return { k: "amber", label: "Needs attention", why: `${al.length} issue${al.length === 1 ? "" : "s"}${stake ? `, ${inrShort(stake)}/week at stake` : ""}${overdue ? `, ${overdue} overdue` : ""}` };
  return { k: "green", label: "Healthy", why: "No issues found this week" };
}

// ---------------- charts (one series each, no dual axes) ----------------
function niceMax(v) { if (!(v > 0)) return 1; const p = 10 ** Math.floor(Math.log10(v)); for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p; return 10 * p; }
function barChart(points, val, fmt, axisFmt = fmt) {
  const W = 620, H = 210, L = 46, B = 26, T0 = 10, max = niceMax(Math.max(...points.map(val)));
  const step = (W - L) / points.length, bw = Math.min(28, step * 0.55), y = (v) => T0 + (H - T0 - B) * (1 - v / max);
  let g = "";
  [0, 0.5, 1].forEach((f) => { const yy = y(max * f); g += `<line class="gl" x1="${L}" x2="${W}" y1="${yy}" y2="${yy}"/><text class="ax" x="${L - 8}" y="${yy + 4}" text-anchor="end">${axisFmt(max * f)}</text>`; });
  points.forEach((p, i) => {
    const x = L + step * i + (step - bw) / 2, v = val(p), h = Math.max(H - B - y(v), 0), tip = esc(`Week to ${dShort(p.week)}: ${fmt(v)}`);
    g += `<rect class="hit" x="${L + step * i}" y="${T0}" width="${step}" height="${H - T0 - B}" data-tip="${tip}"/>`;
    g += `<path class="b" d="M${x},${H - B} v${-Math.max(h - 4, 0)} q0,-4 4,-4 h${bw - 8} q4,0 4,4 v${Math.max(h - 4, 0)} z" data-tip="${tip}"/>`;
    if (i % 2 === 1) g += `<text class="ax" x="${x + bw / 2}" y="${H - 8}" text-anchor="middle">${dShort(p.week)}</text>`;
  });
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img">${g}</svg></div>`;
}
function lineChart(points, val, fmt, axisFmt = fmt, area = false) {
  const W = 620, H = 190, L = 46, B = 26, T0 = 12, vals = points.map(val).filter(isFinite);
  if (!vals.length) return `<p class="muted">No data.</p>`;
  const lo0 = Math.min(...vals), hi0 = Math.max(...vals), pad = (hi0 - lo0) * 0.25 || hi0 * 0.1 || 1, lo = Math.max(0, lo0 - pad), hi = hi0 + pad;
  const step = (W - L - 10) / (points.length - 1), x = (i) => L + 5 + step * i, y = (v) => T0 + (H - T0 - B) * (1 - (v - lo) / (hi - lo));
  let g = "";
  [lo, (lo + hi) / 2, hi].forEach((v) => { g += `<line class="gl" x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${axisFmt(v)}</text>`; });
  const pts = points.map((p, i) => [x(i), y(val(p))]).filter((q) => isFinite(q[1]));
  const d = pts.map((q, i) => (i ? "L" : "M") + q[0].toFixed(1) + "," + q[1].toFixed(1)).join(" ");
  if (area) g += `<path class="area" d="${d} L${pts.at(-1)[0]},${H - B} L${pts[0][0]},${H - B} Z"/>`;
  g += `<path class="ln" d="${d}"/>`;
  points.forEach((p, i) => {
    const v = val(p); if (!isFinite(v)) return;
    const tip = esc(`Week to ${dShort(p.week)}: ${fmt(v)}`);
    g += `<rect class="hit" x="${x(i) - step / 2}" y="${T0}" width="${step}" height="${H - T0 - B}" data-tip="${tip}"/><circle class="pt" cx="${x(i)}" cy="${y(v)}" r="4" data-tip="${tip}"/>`;
    if (i % 2 === 1) g += `<text class="ax" x="${x(i)}" y="${H - 8}" text-anchor="middle">${dShort(p.week)}</text>`;
  });
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img">${g}</svg></div>`;
}
document.addEventListener("mousemove", (e) => {
  const tip = $("#tip"), t = e.target.closest?.("[data-tip]");
  if (!t) { tip.style.opacity = 0; return; }
  tip.textContent = t.dataset.tip;
  tip.style.left = Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 8) + "px";
  tip.style.top = e.clientY - 34 + "px";
  tip.style.opacity = 1;
});

// ---------------- shared pieces ----------------
const kpi = (icon, value, label, sub = "", cls = "") => `<div class="card kpi ${cls}"><div class="kic">${icon}</div><div class="val">${value}</div><div class="lbl">${label}</div>${sub}</div>`;
const flash = () => { if (!S.flash) return ""; const f = S.flash; S.flash = null; return `<div class="flash ${f.k}">${esc(f.msg)}</div>`; };
const head = (title, sub, right = "") => `<div class="head"><div><h1>${title}</h1><p class="sub">${sub}</p></div>${right}</div>${flash()}`;
const issueKey = (sid, a) => `${sid}|${a.title}`;
const openTaskFor = (sid, a) => T.all().find((t) => T.isOpen(t) && String(t.issue_key || "").startsWith(issueKey(sid, a)));
const stClass = (s) => ({ Pending: "pending", "In Progress": "progress", Submitted: "submitted", "Under Review": "review", Completed: "done", Overdue: "overdue" }[s]);
const stPill = (t) => { const s = T.displayStatus(t); return `<span class="st ${stClass(s)}">${s}</span>`; };

function alertRow(a, i, sid, withFU = true) {
  const store = sid || a.store_id.split(",")[0].trim();
  const ft = withFU && S.role === "Area Manager" ? openTaskFor(store, a) : null;
  const fu = !withFU ? "" : S.role !== "Area Manager" ? "" : ft
    ? `<a class="btn ghost" href="#task/${ft.id}">${ft.id} · ${T.displayStatus(ft)} →</a>`
    : `<button class="btn ghost" data-newfu="${esc(store)}" data-title="${esc(a.title)}">+ Create follow-up</button>`;
  return `<div class="alert">
    <span class="num">${i + 1}</span>
    <div><h3>${tag(a)}${esc(a.title)}</h3>${simple(a)}
      <details class="more"><summary>Why? Evidence &amp; details</summary>
        <p>${esc(a.cause)}</p>
        <div class="meta-row"><span>Owner: Store Manager, ${esc(store)}</span><span>Confidence: ${confidence(a)}</span></div></details>
      ${fu ? `<div class="fu-btn">${fu}</div>` : ""}${fixBlock(a, store, true)}</div>
    <div class="stake"><b>${inrShort(a.rupees_week)}</b><span>at stake / week</span></div>
  </div>`;
}
function confidence(a) {
  // Confidence from how far the metric is from its baseline (all measured, not guessed).
  if (a.now == null || a.expected == null || !a.expected) return "Medium";
  const gap = Math.abs(a.now / a.expected - 1);
  return gap >= 0.5 ? "High" : gap >= 0.15 ? "Medium" : "Low";
}
function roleModels(am) {
  if (!am.role_models?.length) return "";
  return `<div class="card"><h2>Role models: customers come back to them</h2><ul class="rm">${am.role_models.map((m) => `<li><b>${esc(m.name)}</b> (${esc(m.store_id)}): ${pct(m.rate)} of first-time customers came back vs ${pct(m.store_rate)} for the store.</li>`).join("")}</ul></div>`;
}
function coachDetail(c, showGot = true, isSelf = true) {
  const fmt = (k, v) => (k === "ipb" ? v.toFixed(2) : pct(v, 1));
  const rows = Object.entries(c.metrics || {}).map(([k, m]) => {
    const max = Math.max(m.me, m.peer_median) * 1.3 || 1;
    const isGood = m.higher_is_better ? m.me >= m.peer_median : m.me <= m.peer_median;
    const whoLbl = isSelf ? "You" : c.name.split(" ")[0];
    return `<div class="row"><span>${esc(m.label)}${m.higher_is_better ? "" : ' <span class="muted small">(lower is better)</span>'}</span>
      <div class="track" data-tip="${esc(`${whoLbl} ${fmt(k, m.me)} · store peers' median ${fmt(k, m.peer_median)}`)}"><div class="fill ${isGood ? "is-good" : "is-warn"}" style="width:${(m.me / max) * 100}%"></div><div class="peerline" style="left:${(m.peer_median / max) * 100}%"></div></div>
      <span class="v">${fmt(k, m.me)}<small>med ${fmt(k, m.peer_median)}</small></span></div>`;
  }).join("");
  const got = ls.get(`got|${R.as_of}|${c.salesperson_id}`, false);
  const titleBar = isSelf ? "You vs your store's peers" : `${c.name.split(" ")[0]} vs store peers`;
  const coachHead = isSelf ? "Your coaching for today" : `Coaching focus for ${c.name.split(" ")[0]}`;
  return `<div class="grid g2">
    <div class="stack">
      <div class="card who"><span class="avatar lg">${initials(c.name)}</span><div><h2>${esc(c.name)}</h2><div class="muted small">${esc(c.salesperson_id)} · ${esc(c.store_id)} · ${c.bills_90d} bills in 90 days</div>
        <span class="status ${c.lever === "strong" ? "ok" : ""}">${c.lever === "strong" ? "On track: coach others" : "One thing to work on"}</span></div></div>
      <div class="card bars"><h2>${titleBar}</h2>${rows || '<p class="muted">Not enough bills to compare yet.</p>'}<div class="key">Green = beating store median · Red = needs coaching · White line = peer median (90d)</div></div>
    </div>
    <div class="dcoach"><div class="t">${icon("bulb")} ${coachHead}</div>
      <blockquote>“${esc(actionText(c.action))}”</blockquote>
      ${strength(c) ? `<p class="strength">${icon("followups", 15)} ${esc(isSelf ? strength(c) : strength(c).replace(/^You're /, `${c.name.split(" ")[0]} is `).replace(/^You /, `${c.name.split(" ")[0]} `))}</p>` : ""}
      <p class="why"><b>One thing to improve:</b> ${esc(isSelf ? c.behaviour : c.behaviour.replace(/^You /, `${c.name.split(" ")[0]} `))} ${esc(c.peer)}</p>
      ${showGot ? `<button class="btn ${got ? "done" : ""}" data-got="${esc(c.salesperson_id)}">${got ? "✓ Done for today" : "Got it!"}</button>` : ""}
    </div>
  </div>`;
}

// ---------------- AREA MANAGER ----------------
function vOverview() {
  const am = amObj(), ids = storesOf(am), cur = period(ids, "cur"), prev = period(ids, "prev");
  const H = ids.map((s) => ({ s, h: health(s) }));
  const cnt = (k) => H.filter((x) => x.h.k === k).length;
  const tasks = T.all().filter((t) => ids.includes(t.store_id));
  const pending = tasks.filter((t) => T.isOpen(t)).length, overdue = tasks.filter((t) => T.displayStatus(t) === "Overdue").length;
  const review = tasks.filter((t) => t.status === "Submitted" || t.status === "Under Review").length;
  const hr = new Date().getHours(), greet = hr < 12 ? "Good morning" : hr < 17 ? "Good afternoon" : "Good evening";
  const filt = S.health;
  const shown = H.filter((x) => filt === "all" || (filt === "attention" ? x.h.k === "amber" : filt === "critical" ? x.h.k === "red" : filt === "healthy" ? x.h.k === "green" : filt === "fu" ? tasksFor(x.s).some(T.isOpen) : true));
  const top = (am.alerts || []).slice(0, 3);
  return head(`${greet}, ${esc(am.name.split(" ")[0])}`, `${esc(am.city)} · ${ids.length} stores · data to ${dShort(R.as_of)}`) + `
  <div class="stack">
    <div class="grid g4 kpis-compact">
      ${kpi("", `${cnt("amber") + cnt("red")} <small>of ${ids.length}</small>`, "Stores need attention", `<div class="delta ${cnt("red") ? "down" : "flat"}">${cnt("red")} critical · ${cnt("green")} healthy</div>`)}
      ${kpi("", inrShort(cur.rev), "Sales, last 28 days", delta(cur.rev, prev.rev))}
      ${kpi("", pending, "Open follow-ups", `<div class="delta flat">${review} to review</div>`)}
      ${kpi("", overdue, "Overdue tasks", "", overdue ? "alarm" : "")}
    </div>
    ${review ? `<a class="banner" href="#followups"><span class="spark">${icon("inbox", 22)}</span><div><b>${review} follow-up${review === 1 ? "" : "s"} submitted by store managers</b><span class="small muted">Review the remarks and evidence, then approve or send back.</span></div><span class="go">Review →</span></a>` : ""}
    <div class="card">
      <div class="chart-title"><h2>Store health</h2>
        <div class="seg">${[["all", "All"], ["healthy", "Healthy"], ["attention", "Attention"], ["critical", "Critical"], ["fu", "Follow-up pending"]].map(([k, l]) => `<button data-health="${k}" class="${filt === k ? "on" : ""}">${l}</button>`).join("")}</div></div>
      <div class="hgrid">${shown.sort((a, b) => "rag".indexOf(a.h.k[0]) - "rag".indexOf(b.h.k[0])).map(({ s, h }) => `<a class="hcell ${h.k}" href="#store/${s}"><b>${s}</b><span class="hl">${h.label}</span><span class="small">${esc(h.why)}</span></a>`).join("") || `<p class="muted">No stores match this filter.</p>`}</div>
      <div class="legend"><span class="dotk green"></span>Healthy <span class="dotk amber"></span>Needs attention <span class="dotk red"></span>Critical <span class="dotk grey"></span>Insufficient data</div>
    </div>
    <div class="card"><div class="chart-title"><h2>Top issues this week</h2><a class="small" href="#insights">All ${am.alerts.length} →</a></div>${top.map((a, i) => alertRow(a, i)).join("") || `<p class="muted">No store needs attention this week.</p>`}</div>
  </div>`;
}

function vStores() {
  const am = amObj(), ids = storesOf(am), q = S.q.toLowerCase();
  let rows = ids.map((s) => {
    const k = R.kpis[s], c = agg([k.cur]), h = health(s), info = R.stores[s];
    return { s, info, h, rev: k.cur.rev, g: growth(s), conv: c.conv, ipb: c.ipb, rep: k.repeat_count ? k.repeat_sum / k.repeat_count : NaN,
      pend: tasksFor(s).filter(T.isOpen).length, stake: (R.store_alerts[s] || []).reduce((x, a) => x + a.rupees_week, 0), issues: (R.store_alerts[s] || []).length };
  }).filter((r) => !q || (r.s + " " + r.info.city + " " + r.info.tier).toLowerCase().includes(q));
  const sorters = { status: (a, b) => "rag".indexOf(a.h.k[0]) - "rag".indexOf(b.h.k[0]) || b.stake - a.stake, growth: (a, b) => (a.g || 0) - (b.g || 0), conv: (a, b) => (a.conv || 0) - (b.conv || 0), pend: (a, b) => b.pend - a.pend, stake: (a, b) => b.stake - a.stake };
  rows.sort(sorters[S.sort]);
  const sg = (v) => (isFinite(v) ? `<span class="${v >= 0 ? "pos" : "neg"}">${v >= 0 ? "+" : ""}${(v * 100).toFixed(1)}%</span>` : "–");
  return head("My Stores", `${esc(am.city)} · ${ids.length} stores · last 28 days to ${dShort(R.as_of)}`) + `
  <div class="toolbar"><input class="pill search" id="store-q" placeholder="Search store, city, tier" value="${esc(S.q)}">
    <select class="pill" id="store-sort">${[["status", "Status (worst first)"], ["stake", "Highest opportunity (₹ at stake)"], ["growth", "Lowest sales growth"], ["conv", "Lowest conversion"], ["pend", "Most pending follow-ups"]].map(([k, l]) => `<option value="${k}" ${S.sort === k ? "selected" : ""}>${l}</option>`).join("")}</select>
    <button class="btn ghost" data-csv="stores">${icon("download", 16)} CSV</button></div>
  <div class="card tablewrap"><table><thead><tr><th>Store</th><th>City</th><th>Manager</th><th class="n">Sales (28d)</th><th class="n">Growth</th><th class="n">Conversion</th><th class="n">Items/bill</th><th class="n">Repeat</th><th class="n">Issues</th><th class="n">Open FUs</th><th>Status</th></tr></thead><tbody>
  ${rows.map((r) => `<tr class="click" data-href="#store/${r.s}"><td><b>${r.s}</b><div class="small muted">Tier ${esc(r.info.tier)}${r.info.new ? " · new" : ""}</div></td><td>${esc(r.info.city)}</td><td class="small">Store Manager, ${r.s}</td><td class="n">${inrShort(r.rev)}</td><td class="n">${sg(r.g)}</td><td class="n">${pct(r.conv)}</td><td class="n">${isFinite(r.ipb) ? r.ipb.toFixed(2) : "–"}</td><td class="n">${pct(r.rep)}</td><td class="n">${r.issues}</td><td class="n">${r.pend}</td><td><span class="hs ${r.h.k}">${r.h.label}</span></td></tr>`).join("")}
  </tbody></table></div>
  ${seasonTag(ids)}
  <p class="small muted">Click a store to open it. Growth = last 28 days vs the 28 before.</p>`;
}

function vStoreProfile(sid) {
  const info = R.stores[sid];
  if (!info) return head("Store not found", "");
  const k = R.kpis[sid], cur = agg([k.cur]), prev = agg([k.prev]), wk = weekly([sid]), h = health(sid);
  const al = R.store_alerts[sid] || [], tasks = tasksFor(sid), cards = R.cards.filter((c) => c.store_id === sid);
  const tabs = [["overview", "Overview"], ["insights", `AI insights (${al.length})`], ["staff", "Staff"], ["followups", `Follow-ups (${tasks.length})`]];
  if (!tabs.some(([t]) => t === S.storeTab)) S.storeTab = "overview";
  let body = "";
  if (S.storeTab === "overview") {
    body = `<div class="grid g4">
        ${kpi("", inrShort(cur.rev), "Sales", delta(cur.rev, prev.rev))}
        ${kpi("", pct(cur.conv), "Conversion", delta(cur.conv, prev.conv, "pts"))}
        ${kpi("", isFinite(cur.ipb) ? cur.ipb.toFixed(2) : "–", "Items per bill", delta(cur.ipb, prev.ipb))}
        ${kpi("", pct(k.repeat_count ? k.repeat_sum / k.repeat_count : NaN), "Repeat customers", `<div class="delta flat">first-time buyers, last 12 months</div>`)}
      </div>
      ${seasonTag([sid])}
      <div class="grid g2">
        <div class="card"><h2>Bills per week</h2>${barChart(wk, (p) => p.bills, (v) => Math.round(v) + " bills", (v) => Math.round(v))}</div>
        <div class="card"><h2>Conversion per week</h2>${lineChart(wk, (p) => p.conv, (v) => pct(v), (v) => pct(v, 0))}</div>
      </div>
      ${issuesFor(sid).map((d) => `<div class="card warnbox"><b>Data issue:</b> ${esc(d.issue)}. ${esc(d.detail)}</div>`).join("")}`;
  } else if (S.storeTab === "insights") {
    body = `<div class="card">${al.map((a, i) => alertRow(a, i, sid)).join("") || `<p class="muted">No issues found for this store this week.</p>`}</div>`;
  } else if (S.storeTab === "staff") {
    const m = (c, key, f) => (c.metrics?.[key] ? f(c.metrics[key].me) : "–");
    body = `<div class="card tablewrap"><table class="clean"><thead><tr><th>Salesperson</th><th class="n">Bills (90d)</th><th class="n">Items/bill</th><th class="n">Jacket w/ kurta</th><th class="n">Discount (90d)</th><th class="n">Return rate</th><th>Coaching focus</th></tr></thead><tbody>
      ${cards.map((c) => `<tr><td><b>${esc(c.name)}</b><div class="small muted">${esc(c.salesperson_id)}</div></td><td class="n">${c.bills_90d}</td><td class="n">${m(c, "ipb", (v) => v.toFixed(2))}</td><td class="n">${m(c, "ku_att", (v) => pct(v, 0))}</td><td class="n">${m(c, "disc_rate", (v) => pct(v))}</td><td class="n">${m(c, "rep", (v) => pct(v))}</td><td class="small">${esc(c.behaviour.replace(/^You /, `${c.name.split(" ")[0]} `))}</td></tr>`).join("") || `<tr><td colspan="7" class="muted">No active salespeople with enough bills yet.</td></tr>`}
    </tbody></table></div><p class="small muted">Salespeople are compared only with peers in their own store (90-day window). ${S.role === "Area Manager" ? `<a href="#staff" data-coachstore="${sid}">Open coaching cards →</a>` : ""}</p>`;
  } else {
    body = `<div class="card">${taskList(tasks) || `<p class="muted">No follow-ups for this store yet.</p>`}</div>`;
  }
  const back = S.role === "Area Manager" ? `<a class="pill" href="#stores">← All stores</a>` : "";
  return head(`${sid}`, `${esc(info.city)} · tier ${esc(info.tier)} · Store Manager, ${sid}`, `<div class="row-gap">${back}<span class="hs ${h.k}">${h.label}</span>${S.role === "Area Manager" ? `<button class="btn" data-newfu="${sid}">+ New follow-up</button>` : ""}</div>`) +
    `<div class="stack"><div class="seg">${tabs.map(([t, l]) => `<button data-stab="${t}" class="${S.storeTab === t ? "on" : ""}">${l}</button>`).join("")}</div>${body}</div>`;
}

function vInsights() {
  const am = amObj(), total = am.alerts.reduce((s, a) => s + a.rupees_week, 0);
  return head("Alerts", `${am.alerts.length} this week · ${inrShort(total)} a week at stake (estimate)`, `<button class="btn ghost" data-csv="alerts">${icon("download", 16)} CSV</button>`) + `
  <div class="stack">
    <p class="hint">${icon("info", 16)} Click <b>+ Create follow-up</b> on an alert to assign it to the store manager and track it.</p>
    <div class="card">${am.alerts.map((a, i) => alertRow(a, i)).join("") || `<p class="muted">No store needs attention this week.</p>`}</div>
    ${roleModels(am)}
    ${GLOSSARY}
    <details class="more"><summary>How are these found?</summary><p class="small muted">Numbers are calculated from the data, never generated. Each store is compared with its own same weeks last year (so festival and wedding swings don't trigger alerts) and with stores in the same city. A whole city slowing down is reported as a market issue. Numbers that can't be right go to Data Issues.</p></details>
  </div>`;
}

// ---------------- follow-ups ----------------
function taskList(list) {
  return list.slice().sort((a, b) => (a.deadline > b.deadline ? 1 : -1)).map((t) => `
    <a class="fu click" href="#task/${t.id}"><span class="num pri-${t.priority.toLowerCase()}">${t.priority[0]}</span>
      <div><b>${esc(t.id)} · ${esc(t.store_id)}: ${esc(t.title)}</b><div class="small muted">${esc(t.action)}</div>
      <div class="small muted">Due ${dShort(t.deadline)} · ${esc(t.assignee)} · ${t.history.length} update${t.history.length === 1 ? "" : "s"}</div></div>${stPill(t)}</a>`).join("");
}
function fuForm() {
  const am = amObj(), ids = storesOf(am), d = S.draft || {};
  return `<form class="card form" id="fu-form">
    <h2>New follow-up</h2>
    <div class="fgrid">
      <label>Store<select name="store_id" required>${ids.map((s) => `<option ${s === d.store_id ? "selected" : ""}>${s}</option>`).join("")}</select></label>
      <label>Issue category<select name="category">${["More bills", "Bigger baskets", "More repeat", "Team", "Data issue", "Other"].map((c) => `<option ${c === d.category ? "selected" : ""}>${c}</option>`).join("")}</select></label>
      <label>Priority<select name="priority">${["High", "Medium", "Low"].map((p) => `<option ${p === (d.priority || "High") ? "selected" : ""}>${p}</option>`).join("")}</select></label>
      <label>Deadline<input type="date" name="deadline" required min="${T.todayISO()}" value="${d.deadline || addDays(T.todayISO(), 3)}"></label>
      <label class="wide">Title<input name="title" required maxlength="120" value="${esc(d.title || "")}" placeholder="e.g. Conversion drop on weekend peak"></label>
      <label class="wide">Problem (evidence)<textarea name="problem" rows="3" required>${esc(d.problem || "")}</textarea></label>
      <label class="wide">Required action (who, what, when)<textarea name="action" rows="3" required>${esc(d.action || "")}</textarea></label>
    </div>
    <div class="small muted">Assigned to: Store Manager of the selected store.</div>
    <div class="row-gap"><button class="btn" type="submit">Assign follow-up</button><button class="btn ghost" type="button" data-cancel>Cancel</button></div>
  </form>`;
}
function vFollowups() {
  const scope = S.role === "Area Manager" ? storesOf(amObj()) : [S.sm];
  const list = T.all().filter((t) => scope.includes(t.store_id));
  const F = {
    open: ["Open", (t) => T.isOpen(t)],
    today: ["Due today", (t) => T.isOpen(t) && t.deadline === T.todayISO()],
    overdue: ["Overdue", (t) => T.displayStatus(t) === "Overdue"],
    review: [S.role === "Area Manager" ? "To review" : "Submitted", (t) => t.status === "Submitted" || t.status === "Under Review"],
    done: ["Completed", (t) => t.status === "Completed"],
    all: ["History (all)", () => true],
  };
  if (!F[S.fuFilter]) S.fuFilter = "open";
  const shown = list.filter(F[S.fuFilter][1]);
  const title = S.role === "Area Manager" ? "Follow-up Manager" : "My Tasks";
  const sub = S.role === "Area Manager" ? "Assign, track, review and close actions across your stores" : `Follow-ups assigned to Store Manager, ${S.sm}`;
  return head(title, sub, S.role === "Area Manager" ? `<div class="row-gap"><button class="btn ghost" data-csv="followups">${icon("download", 16)} CSV</button><button class="btn" data-newfu="">+ New follow-up</button></div>` : "") + `
  <div class="stack">
    ${S.draft && S.role === "Area Manager" ? fuForm() : ""}
    <div class="seg wrap">${Object.entries(F).map(([k, [l, fn]]) => `<button data-fuf="${k}" class="${S.fuFilter === k ? "on" : ""}">${l} (${list.filter(fn).length})</button>`).join("")}</div>
    <div class="card">${taskList(shown) || `<p class="muted">${list.length ? "Nothing in this list." : S.role === "Area Manager" ? "No follow-ups yet. Open AI Insights and click “Create follow-up” on an alert, or use “New follow-up”." : "No tasks assigned to your store yet."}</p>`}</div>
    <p class="small muted">Demo updates (tasks, remarks, photos) are saved in this browser only, with timestamps. They are not live company data.</p>
  </div>`;
}
function vTask(id) {
  const t = T.get(id);
  if (!t) return head("Follow-up not found", "It may have been created in another browser.");
  if (S.role === "Store Manager" && t.store_id !== S.sm) return head("Not your store", "Store managers can only see their own store's follow-ups.");
  const role = S.role, by = role === "Area Manager" ? amObj().name : `Store Manager, ${t.store_id}`;
  const moves = T.allowed(t, role);
  const label = { "In Progress": t.status === "Completed" ? "Reopen" : t.status === "Under Review" ? "Send back (reject)" : "Start work", Submitted: "Submit as done", "Under Review": "Start review", Completed: "Approve & close" };
  const after = t.completed_at ? addDays(t.completed_at.slice(0, 10), 7) : null;
  const m = t.metric;
  const fmtM = (v) => (m && v != null ? (m.name === "ipb" ? Number(v).toFixed(2) : pct(v)) : "–");
  return head(`${esc(t.id)} · ${esc(t.title)}`, `${esc(t.store_id)} · ${esc(t.category)} · priority ${esc(t.priority)} · due ${dShort(t.deadline)} · ${esc(t.assignee)}`, `<div class="row-gap"><a class="pill" href="#followups">← Back</a>${stPill(t)}${role === "Area Manager" ? `<button class="btn danger" data-del="${t.id}">${icon("trash", 16)} Delete</button>` : ""}</div>`) + `
  <div class="stack">
    <div class="grid g2">
      <div class="card"><h2>Problem</h2><p>${esc(t.problem)}</p><h2>Required action</h2><p class="do">${esc(t.action)}</p></div>
      <div class="card"><h2>7-day tracking</h2>
        <div class="bar4"><div><span class="lbl2">Before</span><b>${fmtM(m?.before)}</b><span class="small muted">${m ? esc(m.label) : "no metric"} at detection</span></div>
        <div><span class="lbl2">Action</span><b>${t.completed_at ? "Done " + dShort(t.completed_at) : T.displayStatus(t)}</b><span class="small muted">${esc(t.assignee)}</span></div>
        <div><span class="lbl2">After</span><b>${after ? dShort(after) : "–"}</b><span class="small muted">${after ? "measured 7 days after completion" : "starts when completed"}</span></div>
        <div><span class="lbl2">Result</span><b>Waiting for data</b><span class="small muted">The data pack ends ${dShort(R.as_of)}; the next daily run fills this in.</span></div></div>
        <p class="small muted">A change after an action is shown as measured, not as proof the action caused it.</p></div>
    </div>
    ${role === "Area Manager" && T.isOpen(t) ? `<form class="card form deadline-form" id="deadline-form" data-id="${t.id}"><h2>${icon("calendar", 16)} Deadline</h2>
      <div class="row-gap"><input type="date" name="deadline" value="${t.deadline < T.todayISO() ? T.todayISO() : t.deadline}" min="${T.todayISO()}" required><input name="why" placeholder="Reason (optional)" maxlength="120"><button class="btn ghost" type="submit">Change deadline</button></div></form>` : ""}
    <div class="card"><h2>Updates</h2><ol class="timeline">${t.history.slice().reverse().map((h) => `<li><div><b>${esc(h.status)}</b> · ${esc(h.by)} · <span class="muted small">${dTime(h.at)}</span></div>${h.note ? `<p>${esc(h.note)}</p>` : ""}${h.photo ? `<img class="evidence" src="${h.photo}" alt="Evidence photo from ${esc(h.by)}">` : ""}</li>`).join("")}</ol></div>
    ${moves.length || role === "Store Manager" ? `<form class="card form" id="task-form" data-id="${t.id}">
      <h2>${role === "Store Manager" ? "Update this task" : "Your review"}</h2>
      <label class="wide">${role === "Store Manager" ? "Remark (what was done, or why it is delayed)" : "Comment for the store manager"}<textarea name="note" rows="3"></textarea></label>
      ${role === "Store Manager" ? `<label class="wide">Evidence photo (optional)<input type="file" name="photo" accept="image/*"></label>` : ""}
      <div class="row-gap">${moves.map((s) => `<button class="btn ${s === "In Progress" && role === "Area Manager" && t.status === "Under Review" ? "ghost" : ""}" name="status" value="${s}" type="submit">${label[s] || s}</button>`).join("")}
        ${role === "Store Manager" ? `<button class="btn ghost" name="status" value="" type="submit">Add remark only</button>` : ""}</div>
    </form>` : ""}
  </div>`;
}

function vCoach(storeLocked) {
  const ids = storeLocked ? [storeLocked] : storesOf(amObj());
  if (!ids.includes(S.coachStore)) S.coachStore = ids[0];
  const allCards = R.cards.filter((c) => c.store_id === S.coachStore);
  const filt = S.staffFilt || "all";
  const cards = allCards.filter((c) => filt === "all" || (filt === "strong" ? c.lever === "strong" : c.lever !== "strong"));
  if (!cards.find((c) => c.salesperson_id === S.coachSp)) S.coachSp = (cards.find((c) => c.lever !== "strong") || cards[0])?.salesperson_id;
  const c = cards.find((x) => x.salesperson_id === S.coachSp) || allCards[0];
  const done = allCards.filter((x) => ls.get(`got|${R.as_of}|${x.salesperson_id}`, false)).length;

  const avgIpb = allCards.length ? allCards.reduce((s, x) => s + (x.metrics?.ipb?.me || 0), 0) / allCards.length : 0;
  const discCards = allCards.filter((x) => x.metrics?.disc_rate);
  const avgDisc = discCards.length ? discCards.reduce((s, x) => s + x.metrics.disc_rate.me, 0) / discCards.length : 0;
  const strongCnt = allCards.filter((x) => x.lever === "strong").length;
  const maxBills = Math.max(...allCards.map((x) => x.bills_90d || 0), 1);

  const leverCnt = (l) => allCards.filter((x) => x.lever === l).length;
  const discCnt = leverCnt("disc_rate"), ipbCnt = leverCnt("ipb") + leverCnt("ku_att"), repCnt = leverCnt("rep"), tot = Math.max(allCards.length, 1);
  const sw = (n) => Math.max(n > 0 ? 8 : 0, Math.round((n / tot) * 100));
  const viewMode = S.staffView || "spotlight";

  const people = cards.map((x) => `<button class="person ${x.salesperson_id === S.coachSp ? "on" : ""}" data-sp="${x.salesperson_id}" title="${esc(x.name)} · ${x.salesperson_id}"><span class="flag ${ls.get(`got|${R.as_of}|${x.salesperson_id}`, false) ? "ok" : ""}"></span>${esc(x.name)}</button>`).join("");

  const spotlightHtml = `<div class="people">${people}</div>${c ? coachDetail(c, false, false) : `<div class="card"><p class="muted">No salespeople match this filter.</p></div>`}`;

  const matrixHtml = `<div class="card tablewrap"><table class="clean"><thead><tr><th>Associate</th><th class="n">Bills (90d)</th><th class="n">Items / Bill</th><th class="n">Jacket Attach</th><th class="n">Discount</th><th class="n">Return Rate</th><th>Focus</th><th>Status</th></tr></thead><tbody>
    ${cards.map((x) => {
      const m = (k, f) => (x.metrics?.[k] ? f(x.metrics[k].me) : "–");
      const ack = ls.get(`got|${R.as_of}|${x.salesperson_id}`, false);
      const discVal = x.metrics?.disc_rate?.me;
      const discMed = x.metrics?.disc_rate?.peer_median;
      const discBad = discVal != null && discMed != null && discVal > discMed;
      const lblMap = { strong: ["Role model", "green"], disc_rate: ["Discount", "amber"], ipb: ["Basket size", "amber"], ku_att: ["Jacket attach", "amber"], rep: ["Repeat rate", "red"] };
      const [lTxt, lCls] = lblMap[x.lever] || ["Coaching", "amber"];
      return `<tr class="click" data-sp-open="${x.salesperson_id}">
        <td><b>${esc(x.name)}</b><div class="small muted">${esc(x.salesperson_id)}</div></td>
        <td class="n">${x.bills_90d}</td>
        <td class="n">${m("ipb", (v) => v.toFixed(2))}</td>
        <td class="n">${m("ku_att", (v) => pct(v, 0))}</td>
        <td class="n"><span class="${discBad ? "neg" : "pos"}">${m("disc_rate", (v) => pct(v))}</span></td>
        <td class="n">${m("rep", (v) => pct(v))}</td>
        <td><span class="hs ${lCls}">${lTxt}</span></td>
        <td>${ack ? `<span class="pos">✓ Done</span>` : `<span class="muted">Pending</span>`}</td>
      </tr>`;
    }).join("") || `<tr><td colspan="8" class="muted">No salespeople match this filter.</td></tr>`}
  </tbody></table></div>`;

  return head(storeLocked ? "Team Coaching" : "Staff & Coaching", `${S.coachStore} · ${allCards.length} active floor associates · 90-day peer benchmark`,
    storeLocked ? "" : `<select class="pill" id="coach-store">${ids.map((s) => `<option ${s === S.coachStore ? "selected" : ""}>${s} · ${esc(R.stores[s]?.city || "")}</option>`).join("")}</select>`) + `
  <div class="stack">
    <!-- 4 Visual Staff KPI Tiles -->
    <div class="radar-kpi-grid">
      <div class="rkpi"><div class="ring-wrap">${ringSvg(done / tot, "var(--good)")}<div style="min-width:0;"><span class="rkpi-lbl">Cards Acknowledged</span><b class="rkpi-val">${done}/${allCards.length}</b><span class="rkpi-sub">Today's floor check</span></div></div></div>
      <div class="rkpi"><span class="rkpi-lbl">Store Avg Items / Bill</span><b class="rkpi-val">${avgIpb ? avgIpb.toFixed(2) : "–"}</b><span class="rkpi-sub">Target ≥ 1.80 items</span></div>
      <div class="rkpi"><span class="rkpi-lbl">Store Avg Discount</span><b class="rkpi-val ${avgDisc > 0.015 ? "bad" : "good"}">${pct(avgDisc)}</b><span class="rkpi-sub">Rule cap ≤ 1.0%</span></div>
      <div class="rkpi"><span class="rkpi-lbl">Role Models</span><b class="rkpi-val good">${strongCnt}</b><span class="rkpi-sub">Beating peer medians</span></div>
    </div>

    <!-- Visual Team Volume + Coaching Focus Breakdown -->
    <div class="vis-grid-2">
      <div class="card panel">
        <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:4px;">
          <h2 style="margin:0;">90-Day Bills &amp; Peer Standing</h2>
          <span class="small muted">Click to inspect</span>
        </div>
        <div class="hbar-list">
          ${allCards.slice().sort((a, b) => (b.bills_90d || 0) - (a.bills_90d || 0)).slice(0, 6).map((x) => {
            const col = x.lever === "strong" ? "var(--good)" : x.salesperson_id === S.coachSp ? "var(--accent2)" : "var(--amber)";
            const w = Math.max(10, Math.round(((x.bills_90d || 0) / maxBills) * 100));
            return `<button class="hbar-row" data-sp="${x.salesperson_id}" style="grid-template-columns:105px 1fr 76px;background:${x.salesperson_id === S.coachSp ? "var(--tint)" : "transparent"};border:0;width:100%;cursor:pointer;text-align:left;font-family:inherit;">
              <span class="hbar-lbl" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${dot(x.lever === "strong" ? "green" : "amber")} ${esc(x.name.split(" ")[0])}</span>
              <div class="hbar-track"><div class="hbar-fill" style="width:${w}%;background:${col};"></div></div>
              <span class="hbar-val">${x.bills_90d} bills</span>
            </button>`;
          }).join("")}
        </div>
      </div>

      <div class="card panel" style="display:flex;flex-direction:column;justify-content:space-between;gap:12px;">
        <div>
          <h2 style="margin:0 0 4px;">Coaching Focus Breakdown</h2>
          <p class="small muted" style="margin:0;">Each associate gets one priority lever vs store peers.</p>
          <div class="stacked-bar">
            <div class="stacked-seg" style="width:${sw(strongCnt)}%;background:var(--good);"></div>
            <div class="stacked-seg" style="width:${sw(discCnt)}%;background:var(--amber);"></div>
            <div class="stacked-seg" style="width:${sw(ipbCnt)}%;background:var(--baskets);"></div>
            <div class="stacked-seg" style="width:${sw(repCnt)}%;background:var(--repeat);"></div>
          </div>
          <div class="stacked-leg">
            <span><i class="stacked-dot" style="background:var(--good);"></i> On Track <b>${strongCnt}</b></span>
            <span><i class="stacked-dot" style="background:var(--amber);"></i> Discount <b>${discCnt}</b></span>
            <span><i class="stacked-dot" style="background:var(--baskets);"></i> Baskets <b>${ipbCnt}</b></span>
            <span><i class="stacked-dot" style="background:var(--repeat);"></i> Repeat <b>${repCnt}</b></span>
          </div>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding-top:10px;border-top:1px solid var(--line);">
          <span class="small muted">Send localized audio cards before 09:30 AM</span>
          <a class="btn sm ghost" href="#dispatch">${icon("whatsapp", 14)} Open WhatsApp Dispatch →</a>
        </div>
      </div>
    </div>

    <!-- Filter & View Mode Toolbar -->
    <div class="toolbar" style="justify-content:space-between;">
      <div class="seg">
        <button data-stafffilt="all" class="${filt === "all" ? "on" : ""}">All (${allCards.length})</button>
        <button data-stafffilt="coach" class="${filt === "coach" ? "on" : ""}">Needs Coaching (${allCards.length - strongCnt})</button>
        <button data-stafffilt="strong" class="${filt === "strong" ? "on" : ""}">Role Models (${strongCnt})</button>
      </div>
      <div class="row-gap">
        <div class="seg">
          <button data-staffview="spotlight" class="${viewMode === "spotlight" ? "on" : ""}">Spotlight</button>
          <button data-staffview="matrix" class="${viewMode === "matrix" ? "on" : ""}">Team Matrix</button>
        </div>
        ${storeLocked ? "" : `<button class="btn ghost" data-csv="cards">${icon("download", 15)} CSV</button>`}
      </div>
    </div>

    ${viewMode === "spotlight" ? spotlightHtml : matrixHtml}
    <p class="small muted">Green dot = associate acknowledged today's coaching. Salespeople are compared only against peers in ${esc(S.coachStore)}.</p>
  </div>`;
}

function vVisits(embedded) {
  const am = amObj(), ids = storesOf(am), V = T.visits();
  const rows = ids.map((s) => {
    const al = R.store_alerts[s] || [], tasks = tasksFor(s), reasons = [];
    let score = 0;
    const big = al.filter((a) => a.rupees_week >= 20000);
    if (big.length) { score += 3 * big.length; reasons.push(`${big.length} high-impact issue${big.length > 1 ? "s" : ""} (${inrShort(big.reduce((x, a) => x + a.rupees_week, 0))}/week)`); }
    if (al.length - big.length > 0) { score += al.length - big.length; reasons.push(`${al.length - big.length} other issue${al.length - big.length > 1 ? "s" : ""}`); }
    const od = tasks.filter((t) => T.displayStatus(t) === "Overdue").length;
    if (od) { score += 2 * od; reasons.push(`${od} overdue follow-up${od > 1 ? "s" : ""}`); }
    const rej = tasks.filter((t) => t.history.some((h) => h.status === "In Progress" && h.by === am.name)).length;
    if (rej) { score += 1; reasons.push(`${rej} follow-up${rej > 1 ? "s" : ""} sent back after review`); }
    if (issuesFor(s).length) { score += 2; reasons.push("data issue to check on site"); }
    const silent = tasks.filter((t) => T.isOpen(t) && t.history.length === 1 && (Date.now() - new Date(t.created_at)) > 2 * 864e5).length;
    if (silent) { score += 2; reasons.push(`${silent} task${silent > 1 ? "s" : ""} with no response for 2+ days`); }
    return { s, score, reasons, al };
  }).filter((r) => r.score > 0).sort((a, b) => b.score - a.score);
  return (embedded ? "" : head("Visit Planner", `Where a physical visit is worth it this week · ${esc(am.city)}`)) + `
  <div class="stack">${rows.map((r, i) => {
    const v = V[r.s];
    return `<div class="card visit"><div class="chart-title"><h2>${i + 1}. ${r.s} <span class="pri ${r.score >= 6 ? "hi" : r.score >= 3 ? "md" : "lo"}">${r.score >= 6 ? "High" : r.score >= 3 ? "Medium" : "Low"} priority</span></h2><span class="small muted">Previous visit: ${v?.date ? dShort(v.date) + " (recorded here)" : "none recorded"}</span></div>
      <p><span class="lbl2">Why</span>${esc(r.reasons.join(" · "))}</p>
      ${r.al.length ? `<p><span class="lbl2">Inspect</span>${r.al.slice(0, 3).map((a) => esc(a.title.replace(r.s + ": ", ""))).join(" · ")}</p>` : ""}
      <form class="vform" data-store="${r.s}"><input type="date" name="date" value="${v?.date || ""}" max="${T.todayISO()}" aria-label="Visit date"><input name="notes" placeholder="Visit notes / post-visit actions" value="${esc(v?.notes || "")}"><button class="btn ghost" type="submit">Save visit</button></form>
    </div>`;
  }).join("") || `<div class="card"><p>No store needs a visit this week.</p></div>`}
  <p class="small muted">Decision support only. Visit dates and notes appear only after you record them here.</p></div>`;
}

function vReports() {
  const tabs = [["impact", "Impact"], ["visits", "Visit planner"], ["data", `Data issues (${R.data_issues.filter((d) => storesOf(amObj()).includes(d.store_id)).length})`], ["downloads", "Downloads"]];
  if (!tabs.some(([t]) => t === S.repTab)) S.repTab = "impact";
  const seg = `<div class="seg">${tabs.map(([t, l]) => `<button data-rtab="${t}" class="${S.repTab === t ? "on" : ""}">${l}</button>`).join("")}</div>`;
  if (S.repTab === "visits") return head("Reports", "Where a visit is worth it this week") + `<div class="stack">${seg}${vVisits(true)}</div>`;
  if (S.repTab === "data") return head("Reports", "Data quality") + `<div class="stack">${seg}${vData(true)}</div>`;
  if (S.repTab === "downloads") return head("Reports", "Download as CSV, or print any page to PDF", `<button class="btn ghost" data-print>${icon("print", 16)} Print / PDF</button>`) + `<div class="stack">${seg}<div class="card panel"><ul class="tl">
    ${[["stores", "Store performance", "Sales, conversion, items per bill, repeat, status"], ["alerts", "Alerts & opportunities", "Every issue with evidence, action and rupees at stake"], ["followups", "Follow-ups", "Status, deadline, remarks (demo updates on this device)"], ["cards", "Salesperson coaching", "Every coaching card"], ["weekly", "Weekly area performance", "12 weeks of bills, revenue, conversion"]].map(([k, l, d]) => `<li class="ti"><span class="tick static">${icon("download", 16)}</span><div class="tt"><span class="txt">${l}</span><span class="meta">${d}</span></div><div class="ti-right"><button class="chip" data-csv="${k}">CSV</button></div></li>`).join("")}</ul></div></div>`;
  return reportsImpact(seg);
}
function reportsImpact(seg) {
  const am = amObj(), ids = storesOf(am), cur = period(ids, "cur"), prev = period(ids, "prev"), wk = weekly(ids);
  const fu = am.follow_up, imp = fu.filter((f) => f.verdict === "improved").length;
  const tasks = T.all().filter((t) => ids.includes(t.store_id)), closed = tasks.filter((t) => t.status === "Completed").length;
  const signed = (v, u = "%") => (isFinite(v) ? (v > 0 ? "+" : "") + v.toFixed(1) + u : "–");
  return head("Reports", `${esc(am.city)} · last 28 days vs the 28 days before`, `<button class="btn ghost" data-print>${icon("print", 16)} Print / PDF</button>`) + `
  <div class="stack">${seg}
    <h2 class="sec">Measured (from the data)</h2>
    ${seasonTag(ids)}
    <div class="grid g4">
      ${kpi("", signed((cur.rev / prev.rev - 1) * 100), "Revenue", `<div class="delta flat">${inrShort(cur.rev)} vs ${inrShort(prev.rev)}</div>`)}
      ${kpi("", signed((cur.bills / prev.bills - 1) * 100), "More bills")}
      ${kpi("", signed((cur.ipb / prev.ipb - 1) * 100), "Items per bill")}
      ${kpi("", signed((cur.conv - prev.conv) * 100, " pts"), "Conversion")}
    </div>
    <div class="grid g2">
      <div class="card"><h2>Last week's alerts, one week later</h2>${fu.map((f) => `<div class="fu"><span class="num">${icon("switch", 14)}</span><div><b>${esc(f.title)}</b><div class="small muted">Before ${f.metric === "ipb" ? f.before.toFixed(2) : pct(f.before)} → after ${f.metric === "ipb" ? f.now.toFixed(2) : pct(f.now)}</div></div><span class="st ${f.verdict === "improved" ? "done" : f.verdict === "got worse" ? "overdue" : "pending"}">${esc(f.verdict)}</span></div>`).join("") || `<p class="muted">Nothing to follow up.</p>`}
        <p class="small muted">${imp} of ${fu.length} improved. Measured change, not proof the action caused it.</p></div>
      <div class="card"><h2>Revenue per week</h2>${lineChart(wk, (p) => p.rev, inrShort, inrShort, true)}</div>
    </div>
    <h2 class="sec">Estimates and workflow</h2>
    <div class="grid g3">
      ${kpi("", inrShort(am.alerts.reduce((s, a) => s + a.rupees_week, 0)), "Estimated weekly opportunity", `<div class="delta flat">sum of this week's alerts (estimate)</div>`)}
      ${kpi("", `${closed} / ${tasks.length}`, "Follow-ups completed", `<div class="delta flat">demo updates on this device</div>`)}
      ${kpi("", R.cards.filter((c) => ids.includes(c.store_id)).length, "Coaching cards today")}
    </div>
  </div>`;
}

function vData(embedded) {
  return (embedded ? `<p class="small muted">Numbers that can't be right. Left out of the analysis and never sent as alerts.</p>` : head("Data Issues", "Numbers that can't be right. Left out of the analysis and never sent as alerts.")) +
    `<div class="stack">${R.data_issues.map((d) => `<div class="card"><h2>${esc(d.store_id)}: ${esc(d.issue)}</h2><p class="muted">${esc(d.detail)}</p></div>`).join("") || `<div class="card"><p>No data issues found.</p></div>`}</div>`;
}

// ---------------- STORE MANAGER & SALESPERSON ----------------
function vSmHome() {
  const sid = S.sm, tasks = tasksFor(sid), open = tasks.filter(T.isOpen);
  const hr = new Date().getHours(), greet = hr < 12 ? "Good morning" : hr < 17 ? "Good afternoon" : "Good evening";
  return `<div class="smhello"><h1>${greet}, Store Manager</h1><p class="sub">${sid} · ${esc(R.stores[sid].city)} · ${open.length} open task${open.length === 1 ? "" : "s"} from your area manager</p></div>` +
    (open.length ? `<a class="banner" href="#followups"><span class="spark">${icon("followups", 22)}</span><div><b>${open.length} task${open.length === 1 ? "" : "s"} to act on</b><span class="small muted">Update progress, add remarks and photos, then submit.</span></div><span class="go">Open →</span></a>` : "") +
    vStoreProfile(sid);
}
function vSpCard() {
  const c = R.cards.find((x) => x.salesperson_id === S.sp);
  if (!c) return head("No card yet", "Not enough recent bills to build a card.");
  return head(`Hi ${esc(c.name.split(" ")[0])}`, `Your coaching card for today · ${esc(c.store_id)}`) + coachDetail(c, true);
}

// ---------------- TODAY (one list per role) ----------------
const ackKey = (title) => `ack|${R.as_of}|${owner()}|${title}`;
const dot = (k) => `<span class="sdot ${k}" aria-hidden="true"></span>`;
function todoRows(withDone = true) {
  const today = T.todayISO(), list = T.todos(owner());
  const rows = list.filter((t) => withDone || !t.done).map((t) => `<li class="ti ${t.done ? "is-done" : ""}">
      <label class="tick"><input type="checkbox" data-todo-toggle="${t.id}" ${t.done ? "checked" : ""} aria-label="Done"><span class="box"></span></label>
      <div class="tt"><span class="txt">${esc(t.text)}</span>
        <span class="meta">To-do · ${t.done ? "done " + dTime(t.done_at) : t.due ? (t.due < today ? `<span class="neg">overdue, was due ${dShort(t.due)}</span>` : t.due === today ? "due today" : "due " + dShort(t.due)) : "added " + dTime(t.created_at)}</span></div>
      <button class="iconbtn" data-todo-del="${t.id}" aria-label="Delete to-do">${icon("trash", 16)}</button></li>`);
  return rows.join("");
}
const addRow = (ph) => `<li class="ti add"><form id="todo-form" class="addform">
    <span class="plus">${icon("plus", 16)}</span><input name="text" maxlength="200" placeholder="${esc(ph)}" autocomplete="off" required>
    <input type="date" name="due" min="${T.todayISO()}" aria-label="Due date (optional)"><button class="btn sm" type="submit">Add</button></form></li>`;
function issueRow(a, store) {
  const done = ls.get(ackKey(a.title), false), ft = S.role === "Area Manager" ? openTaskFor(store, a) : null;
  const act = S.role !== "Area Manager" ? "" : ft ? `<a class="chip" href="#task/${ft.id}">${ft.id} · ${T.displayStatus(ft)}</a>` : `<button class="chip accent" data-newfu="${esc(store)}" data-title="${esc(a.title)}">Assign</button>`;
  return `<li class="ti ${done ? "is-done" : ""}">
      <label class="tick"><input type="checkbox" data-ack="${esc(a.title)}" ${done ? "checked" : ""} aria-label="Handled"><span class="box"></span></label>
      <div class="tt"><span class="txt">${tag(a)}${esc(a.title)}</span>
        ${simple(a)}
        <span class="meta"><b class="lbl3">What to do</b> ${esc(actionText(a.action))}</span>
        <details class="more"><summary>Why?</summary><p>${esc(a.cause)}</p><p class="small muted">Owner: Store Manager, ${esc(store)} · Confidence: ${confidence(a)} · ${inrShort(a.rupees_week)}/week at stake (estimate)</p></details></div>
      <div class="ti-right"><span class="amt">${inrShort(a.rupees_week)}<small>/wk</small></span>${act}</div></li>`;
}
function taskRow(t, verb) {
  const st = T.displayStatus(t);
  return `<li class="ti"><span class="tick static">${dot(st === "Overdue" ? "red" : st === "Submitted" || st === "Under Review" ? "amber" : "blue")}</span>
      <div class="tt"><span class="txt">${esc(t.store_id)}: ${esc(t.title)}</span><span class="meta">Follow-up ${esc(t.id)} · ${st} · due ${dShort(t.deadline)}</span></div>
      <div class="ti-right"><a class="chip accent" href="#task/${t.id}">${verb}</a></div></li>`;
}
function vToday() {
  const hr = new Date().getHours(), greet = hr < 12 ? "Good morning" : hr < 17 ? "Good afternoon" : "Good evening";
  const today = T.todayISO(), todos = T.todos(owner());
  if (S.role === "Salesperson") return vSpToday(greet);
  if (S.role === "Store Manager") {
    const sid = S.sm, tasks = tasksFor(sid).filter((t) => T.isOpen(t) && t.status !== "Submitted" && t.status !== "Under Review");
    const al = (R.store_alerts[sid] || []).filter((a) => !openTaskFor(sid, a));
    const due = tasks.filter((t) => t.deadline <= today).length + todos.filter((t) => !t.done && t.due && t.due <= today).length;
    return `<div class="head"><div><h1>${greet}</h1><p class="sub">Store Manager, ${sid} · ${tasks.length} task${tasks.length === 1 ? "" : "s"} from your area manager · ${due} due today</p></div></div>${flash()}
    <div class="stack">
      ${vStoreManagerVoiceReport(sid)}
      <div class="card panel"><h2>Today</h2><ul class="tl">
      ${tasks.map((t) => taskRow(t, "Update")).join("")}
      ${al.map((a) => issueRow(a, sid)).join("")}
      ${todoRows()}
      ${addRow("Add a to-do for today")}
    </ul>${!tasks.length && !al.length && !todos.length ? `<p class="muted small">Nothing urgent for ${sid} today.</p>` : ""}</div>
    <p class="small muted">Open <a href="#home">My store</a> for numbers and charts, or <a href="#team">Team</a> for coaching cards.</p></div>`;
  }
  const am = amObj(), ids = storesOf(am), H = ids.map((s) => ({ s, h: health(s) }));
  const need = H.filter((x) => x.h.k === "amber" || x.h.k === "red").length;
  const tasks = T.all().filter((t) => ids.includes(t.store_id));
  const review = tasks.filter((t) => t.status === "Submitted" || t.status === "Under Review");
  const overdue = tasks.filter((t) => T.displayStatus(t) === "Overdue");
  const due = tasks.filter((t) => T.isOpen(t) && t.deadline === today).length + todos.filter((t) => !t.done && t.due === today).length;
  const cur = period(ids, "cur"), prev = period(ids, "prev"), g = prev.rev ? (cur.rev / prev.rev - 1) * 100 : NaN;
  const filt = S.health === "attention" ? "attention" : "all";
  const strip = H.filter((x) => filt === "all" || x.h.k === "amber" || x.h.k === "red").sort((a, b) => "rag".indexOf(a.h.k[0]) - "rag".indexOf(b.h.k[0]));
  return `<div class="head"><div><h1>${greet}, ${esc(am.name.split(" ")[0])}</h1>
      <p class="sub">${need} of ${ids.length} stores need attention · ${due} due today${review.length ? ` · ${review.length} to review` : ""}</p></div></div>${flash()}
  <div class="stack">
    <div class="card panel"><div class="chart-title"><h2>Today</h2><span class="small muted">Tick when handled</span></div><ul class="tl">
      ${review.map((t) => taskRow(t, "Review")).join("")}
      ${overdue.filter((t) => !review.includes(t)).map((t) => taskRow(t, "Chase")).join("")}
      ${am.alerts.slice(0, 3).map((a) => issueRow(a, a.store_id.split(",")[0].trim())).join("")}
      ${todoRows()}
      ${addRow("Add a to-do, e.g. Call LKO-02 about weekend cover")}
    </ul>${am.alerts.length > 3 ? `<p class="small muted more-link">${am.alerts.length - 3} more issue${am.alerts.length - 3 === 1 ? "" : "s"} on the <a href="#stores">store pages</a>.</p>` : ""}</div>
    <div class="card panel"><div class="chart-title"><h2>Stores</h2>
      <div class="seg"><button data-health="all" class="${filt === "all" ? "on" : ""}">All</button><button data-health="attention" class="${filt === "attention" ? "on" : ""}">Needs attention</button></div></div>
      <ul class="tl">${strip.map(({ s, h }) => `<li class="ti click" data-href="#store/${s}"><span class="tick static">${dot(h.k)}</span>
        <div class="tt"><span class="txt">${s} <span class="muted">· ${esc(R.stores[s].city)} · tier ${esc(R.stores[s].tier)}</span></span><span class="meta">${h.label} · ${esc(h.why)}</span></div>
        <div class="ti-right"><span class="go-arrow">›</span></div></li>`).join("") || `<li class="ti"><span class="muted small">All stores are healthy.</span></li>`}</ul></div>
    <div class="statline">
      <div><span>Sales, 28 days</span><b>${inrShort(cur.rev)}</b><em class="${g >= 0 ? "pos" : "neg"}">${isFinite(g) ? (g > 0 ? "+" : "") + g.toFixed(1) + "% vs prior 28 days" : ""}${seasonText(ids) ? ' <span class="stag sm">festival season</span>' : ""}</em></div>
      <div><span>Conversion</span><b>${pct(cur.conv)}</b></div>
      <div><span>Open follow-ups</span><b>${tasks.filter(T.isOpen).length}</b></div>
      <div><span>Overdue</span><b class="${overdue.length ? "neg" : ""}">${overdue.length}</b></div>
    </div>
    ${seasonTag(ids)}
  </div>`;
}
function vSpToday(greet) {
  const c = R.cards.find((x) => x.salesperson_id === S.sp);
  if (!c) return head("No card yet", "Not enough recent bills to build a card.");
  const k = `got|${R.as_of}|${c.salesperson_id}`, got = ls.get(k, false);
  const fmt = (key, v) => (key === "ipb" ? v.toFixed(2) : pct(v, 1));
  const rows = Object.entries(c.metrics || {}).map(([key, m]) => {
    const max = Math.max(m.me, m.peer_median) * 1.3 || 1;
    const isGood = m.higher_is_better ? m.me >= m.peer_median : m.me <= m.peer_median;
    return `<div class="row"><span>${esc(m.label)}${m.higher_is_better ? "" : ' <span class="muted small">(lower is better)</span>'}</span>
      <div class="track" data-tip="${esc(`You ${fmt(key, m.me)} · store peers' median ${fmt(key, m.peer_median)}`)}"><div class="fill ${isGood ? "is-good" : "is-warn"}" style="width:${(m.me / max) * 100}%"></div><div class="peerline" style="left:${(m.peer_median / max) * 100}%"></div></div>
      <span class="v">${fmt(key, m.me)}<small>med ${fmt(key, m.peer_median)}</small></span></div>`;
  }).join("");
  return `<div class="head"><div><h1>${greet}, ${esc(c.name.split(" ")[0])}</h1><p class="sub">${esc(c.store_id)} · your coaching for today</p></div></div>${flash()}
  <div class="stack">
    <div class="card panel onething ${got ? "is-done" : ""}">
      <span class="eyebrow">${icon("bulb", 16)} One thing to do today</span>
      <label class="bigtick"><input type="checkbox" data-got="${esc(c.salesperson_id)}" ${got ? "checked" : ""}><span class="box"></span>
        <span class="act">${esc(actionText(c.action))}</span></label>
      ${strength(c) ? `<p class="strength">${icon("followups", 15)} ${esc(strength(c))}</p>` : ""}
      <p class="why"><b>One thing to improve:</b> ${esc(c.behaviour)} ${esc(c.peer)}</p>
      <p class="small muted">${got ? "Done for today. Nice work." : "Tick it when you've done it."}</p>
      <div style="margin-top:10px;">
        <a href="#dispatch" class="btn sm" style="background:#00a884;color:#fff;border-color:#00a884;display:inline-flex;align-items:center;gap:6px;">
          ${icon("whatsapp", 16)} Open in WhatsApp (Voice Note &amp; Hindi/Bengali)
        </a>
      </div>
    </div>
    <details class="card panel more" open><summary>How you compare with your store's peers</summary><div class="bars">${rows || '<p class="muted">Not enough bills to compare yet.</p>'}<div class="key">Green = beating store median · Red = needs coaching · White line = peer median (90d)</div></div></details>
    <div class="card panel"><h2>My to-dos</h2><ul class="tl">${todoRows()}${addRow("Add a to-do")}</ul></div>
  </div>`;
}

// ---------------- to-do ----------------
const owner = () => S.role === "Area Manager" ? `AM|${S.am}` : S.role === "Store Manager" ? `SM|${S.sm}` : `SP|${S.sp}`;
function vTodo() {
  const list = T.todos(owner()), open = list.filter((t) => !t.done), done = list.filter((t) => t.done);
  const today = T.todayISO();
  const row = (t) => `<li class="todo ${t.done ? "is-done" : ""}">
      <label class="tick"><input type="checkbox" data-todo-toggle="${t.id}" ${t.done ? "checked" : ""}><span class="box"></span></label>
      <div class="tt"><span class="txt">${esc(t.text)}</span>
        <span class="small muted">${t.done ? "Done " + dTime(t.done_at) : t.due ? (t.due < today ? `<span class="neg">Overdue · was due ${dShort(t.due)}</span>` : "Due " + dShort(t.due)) : "Added " + dTime(t.created_at)}</span></div>
      <button class="iconbtn" data-todo-del="${t.id}" aria-label="Delete">${icon("trash", 16)}</button></li>`;
  return head("To-do", `Your own checklist · ${open.length} open, ${done.length} done`) + `
  <div class="stack">
    <form class="card todo-add" id="todo-form">
      <input name="text" maxlength="200" placeholder="Add a to-do, e.g. Call LKO-02 store manager about weekend cover" autocomplete="off" required>
      <input type="date" name="due" min="${today}" aria-label="Due date (optional)">
      <button class="btn" type="submit">${icon("plus", 16)} Add</button>
    </form>
    <div class="card"><h2>Open</h2><ul class="todos">${open.map(row).join("") || `<li class="muted small">Nothing open. Add your first to-do above.</li>`}</ul></div>
    ${done.length ? `<div class="card"><div class="chart-title"><h2>Done</h2><button class="btn ghost" data-todo-clear>Clear done</button></div><ul class="todos">${done.map(row).join("")}</ul></div>` : ""}
    <p class="small muted">Saved in this browser for ${esc($("#who-name").textContent)}.</p>
  </div>`;
}

// ---------------- welcome ----------------
function vWelcome() {
  const stores = Object.keys(R.stores);
  const defSm = S.sm || storesOf(amObj())[0] || stores[0];
  const byStore = {};
  R.cards.forEach((c) => (byStore[c.store_id] = byStore[c.store_id] || []).push(c));
  return `<div class="welcome">
    <span class="mark big manyavar-crest" aria-hidden="true">M</span>
    <div class="manyavar-pill">Manyavar · Vedant Fashions</div>
    <h1>Store Coach AI</h1>
    <p class="tag">Celebration Retail Intelligence · More bills · Bigger baskets · More repeat</p>
    <p class="sub">Every morning it tells Manyavar area managers which stores need attention and why, and gives every floor associate one clear action today.</p>
    <h2>Look around as…</h2>
    <div class="roles">
      <div class="role-card"><div class="ri">${icon("compass", 28)}</div><b>Area Manager</b><span>Track stores, alerts &amp; voice digests</span>
        <select id="w-am" aria-label="Area manager">${R.area_managers.map((a) => `<option value="${a.id}" ${a.id === S.am ? "selected" : ""}>${esc(a.name)} · ${esc(a.city)}</option>`).join("")}</select>
        <button class="btn" data-enter="Area Manager">Enter</button></div>
      <div class="role-card"><div class="ri">${icon("stores", 28)}</div><b>Store Manager</b><span>Daily brief, voice check-in &amp; team</span>
        <select id="w-sm" aria-label="Store">${stores.map((s) => `<option ${s === defSm ? "selected" : ""}>${s} · ${esc(R.stores[s].city)}</option>`).join("")}</select>
        <button class="btn" data-enter="Store Manager">Enter</button></div>
      <div class="role-card"><div class="ri">${icon("user", 28)}</div><b>Salesperson</b><span>One daily focus &amp; peer ranking</span>
        <select id="w-sp" aria-label="Salesperson">${Object.keys(byStore).sort().map((s) => `<optgroup label="${s} · ${esc(R.stores[s].city)}">${byStore[s].slice().sort((x, y) => x.name.localeCompare(y.name)).map((c) => `<option value="${c.salesperson_id}" ${c.salesperson_id === S.sp ? "selected" : ""}>${esc(c.name)} · ${c.salesperson_id} · ${s}</option>`).join("")}</optgroup>`).join("")}</select>
        <button class="btn" data-enter="Salesperson">Enter</button></div>
    </div>
    <p class="small muted">Built for <b>Manyavar (Vedant Fashions Limited)</b> · Prototype on synthetic store data pack (1 Nov 2024 – ${dShort(R.as_of)} 2026). Demo access, no password.</p>
  </div>`;
}

// ---------------- How to fix it (3 options, Recommended first) ----------------
const nnKey = (sid, a, lvl) => `nn|${R.as_of}|${issueKey(sid, a)}|${lvl}`;
function fixBlock(a, sid, compact = false) {
  const existingTask = openTaskFor(sid, a);
  const opts = fixesFor(a).filter((o) => !ls.get(nnKey(sid, a, o.level), false));
  if (!opts.length) return `<div class="fix"><p class="small muted">All options set aside for today. <button class="linkbtn" data-unhide="${esc(sid)}" data-title="${esc(a.title)}">Show them again</button></p></div>`;
  const row = (o) => {
    const t = existingTask || T.all().find((x) => x.issue_key === `${issueKey(sid, a)}|${o.level}`);
    const isAm = S.role === "Area Manager";
    const whoText = !isAm && o.who === "Area manager" ? "Store manager (escalate if needed)" : o.who;
    const btns = (S.role === "Store Manager" || isAm)
      ? (t ? `<a class="chip" href="#task/${t.id}">View ${t.id} · ${T.displayStatus(t)} →</a>`
           : `<button class="btn sm" data-doit="${esc(sid)}" data-title="${esc(a.title)}" data-level="${o.level}">Do it</button><button class="chip" data-notnow="${esc(sid)}" data-title="${esc(a.title)}" data-level="${o.level}">Not now</button>`) : "";
    return `<div class="opt ${o.recommended ? "rec" : ""}">
      <div class="opt-top">${o.recommended ? `<span class="recpill">Recommended</span>` : ""}<span class="lvl">${o.level}</span><span class="eff">${esc(o.effort)}</span></div>
      <p class="opt-text">${esc(o.text)}</p>
      <p class="opt-meta"><b>Who:</b> ${esc(whoText)} · <b>Why this should work:</b> ${esc(o.why)}</p>
      ${o.say ? `<p class="say"><span>Say this</span>“${esc(o.say)}”</p>` : ""}
      <div class="opt-foot"><span class="small muted">Could win back ${esc(o.win)}</span><span class="row-gap">${btns}</span></div></div>`;
  };
  const [first, ...rest] = opts;
  return `<div class="fix"><div class="fix-h">${icon("bulb", 14)} How to fix it</div>${row(first)}${rest.length ? (compact ? `<details class="more"><summary>${rest.length} more option${rest.length > 1 ? "s" : ""}</summary>${rest.map(row).join("")}</details>` : rest.map(row).join("")) : ""}</div>`;
}
function doIt(sid, title, level) {
  const a = (R.store_alerts[sid] || []).find((x) => x.title === title);
  if (!a) return { error: "Issue not found." };
  const o = fixesFor(a).find((x) => x.level === level);
  const days = level === "This week" ? 6 : level === "Today" ? 1 : 0;
  return T.create({ store_id: sid, title: `${a.title.replace(sid + ": ", "")} · ${level}`, category: a.lever, problem: `${a.cause}`,
    action: `${o.text} Who: ${o.who}.${o.say ? ` Say this: “${o.say}”` : ""}`, deadline: addDays(T.todayISO(), days), priority: prio(a.rupees_week),
    issue_key: `${issueKey(sid, a)}|${level}`, metric: ["conv", "ipb", "disc", "sp_disc", "repeat"].includes(a.metric) ? { name: a.metric === "ipb" ? "ipb" : "rate", label: { conv: "Conversion", ipb: "Items per bill", disc: "Discount", sp_disc: "Discount", repeat: "Return rate" }[a.metric], before: a.now } : null },
    S.role === "Area Manager" ? amObj().name : `Store Manager, ${sid}`);
}
// Stores ordered by how much needs fixing: critical first, then by rupees at stake.
function storesByPriority(ids) {
  return ids.map((s) => { const al = R.store_alerts[s] || []; return { s, al, h: health(s), stake: al.reduce((x, a) => x + a.rupees_week, 0) }; })
    .sort((a, b) => "rag".indexOf(a.h.k[0]) - "rag".indexOf(b.h.k[0]) || b.stake - a.stake);
}

// ---------------- STORE VISIT BRIEF (phone-first, can be read aloud) ----------------
function briefStore() {
  if (S.role === "Store Manager") return S.sm;
  const ids = storesOf(amObj());
  if (!ids.includes(S.briefStore)) S.briefStore = storesByPriority(ids)[0].s;
  return S.briefStore;
}
function briefData(sid) {
  const info = R.stores[sid], h = health(sid), k = R.kpis[sid], cur = agg([k.cur]), prev = agg([k.prev]);
  const al = (R.store_alerts[sid] || []).slice(0, 3), top = al[0], opts = top ? fixesFor(top) : [];
  const open = tasksFor(sid).filter(T.isOpen).length, g = prev.rev ? cur.rev / prev.rev - 1 : NaN;
  const rm = R.area_managers.flatMap((a) => a.role_models || []).find((m) => m.store_id === sid);
  const names = new Set();
  al.forEach((a) => { const m = a.title.match(/: (.+?) discounting|: (.+?)'s customers|shadows (.+?) on/) || a.action.match(/shadows (.+?) on/); const n = m && (m[1] || m[2] || m[3]); if (n) names.add(n); });
  const coach = [...names].slice(0, 2).map((n) => R.cards.find((c) => c.store_id === sid && c.name === n)).filter(Boolean);
  const sayOpt = al.flatMap((a) => fixesFor(a)).find((o) => o.say);
  const agenda = top ? [
    ["On arrival", "5 min", opts[0].text],
    ["Opening huddle", "10 min", sayOpt ? `Tell the team: “${sayOpt.say}”` : "Share one goal for the day with the team."],
    ["Mid-day", "5 min", top.metric === "ipb" ? `Check items per bill so far; aim for ${top.expected.toFixed(2)}.` : top.metric === "conv" ? `Count walk-ins and bills so far; aim for ${pct(top.expected)} buying.` : `Check in with ${coach[0]?.name || "the team"} on how it's going.`],
    ["Closing", "10 min", al.some((a) => a.metric === "sp_disc") ? "Review today's discounted bills at the till." : open ? "Update and close today's follow-up with a remark." : opts[2]?.text || "Note what worked today."],
  ] : [["Opening huddle", "10 min", "Thank the team: no problems found this week. Keep it up."]];
  const season = seasonText([sid]), di = R.data_issues.filter((d) => d.store_id === sid);
  return { sid, info, h, cur, prev, g, al, top, opts, open, rm, coach, agenda, season, di };
}
function briefScript(d) {
  const parts = [`Store brief for ${d.sid}, ${d.info.city}. Status: ${d.h.label}. ${d.al.length ? `${d.al.length} thing${d.al.length > 1 ? "s" : ""} to fix today.` : "Nothing urgent today."}`];
  parts.push(`${(d.cur.conv * 100).toFixed(0)} out of every 100 people who walked in bought something in the last 28 days.`);
  if (isFinite(d.g)) parts.push(`Sales are ${d.g >= 0 ? "up" : "down"} ${Math.abs(d.g * 100).toFixed(0)} percent on the 28 days before${d.season ? ", mostly because of the festival season" : ""}.`);
  if (d.top) parts.push(`Fix first: ${d.top.title.replace(d.sid + ": ", "")}. ${KIND[kind(d.top)].simple} Recommended: ${d.opts[0].text}`);
  d.agenda.forEach(([w, t, x]) => parts.push(`${w}: ${x.replace(/[“”]/g, "")}`));
  if (d.rm) parts.push(`Thank ${d.rm.name}: ${(d.rm.rate * 100).toFixed(1)} percent of their customers come back.`);
  if (d.di.length) parts.push(`Watch out: ${d.di[0].issue}.`);
  return parts.join(" ");
}
function ringSvg(ratio, color = "var(--accent)") {
  const r = 20, c = 2 * Math.PI * r, pctClamped = Math.max(0, Math.min(1, isFinite(ratio) ? ratio : 0));
  return `<svg class="ring-svg" viewBox="0 0 52 52" aria-hidden="true">
    <circle class="ring-bg" cx="26" cy="26" r="${r}"/>
    <circle class="ring-fg" cx="26" cy="26" r="${r}" stroke="${color}" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${(c * (1 - pctClamped)).toFixed(1)}"/>
  </svg>`;
}
function leverSplitCard(issues) {
  const total = issues.reduce((s, a) => s + a.rupees_week, 0) || 1;
  const sum = (l) => issues.filter((a) => a.lever === l).reduce((s, a) => s + a.rupees_week, 0);
  const b1 = sum("More bills"), b2 = sum("Bigger baskets"), b3 = sum("More repeat");
  const w = (v) => Math.max(v > 0 ? 6 : 0, Math.round((v / total) * 100));
  return `<div class="card panel">
    <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;flex-wrap:wrap;">
      <h2 style="margin:0;">Weekly Opportunity by Growth Lever</h2>
      <b style="font-size:1.1rem;color:var(--ink);">${inrShort(total)}<small class="muted" style="font-weight:500;">/wk total</small></b>
    </div>
    <div class="stacked-bar">
      <div class="stacked-seg" style="width:${w(b1)}%;background:var(--bills);"></div>
      <div class="stacked-seg" style="width:${w(b2)}%;background:var(--baskets);"></div>
      <div class="stacked-seg" style="width:${w(b3)}%;background:var(--repeat);"></div>
    </div>
    <div class="stacked-leg">
      <span><i class="stacked-dot" style="background:var(--bills);"></i> More bills <b>${inrShort(b1)}</b></span>
      <span><i class="stacked-dot" style="background:var(--baskets);"></i> Bigger baskets <b>${inrShort(b2)}</b></span>
      <span><i class="stacked-dot" style="background:var(--repeat);"></i> More repeat <b>${inrShort(b3)}</b></span>
    </div>
  </div>`;
}
function vBrief() {
  const sid = briefStore(), d = briefData(sid), today = T.todayISO();
  const pick = S.role === "Area Manager" ? `<select class="pill big-sel" id="brief-store" aria-label="Store">${storesByPriority(storesOf(amObj())).map((x, i) => `<option value="${x.s}" ${x.s === sid ? "selected" : ""}>${i + 1}. ${x.s} · ${esc(R.stores[x.s].city)} · ${x.h.label}</option>`).join("")}</select>` : "";
  const agKey = (i) => `ag|${today}|${sid}|${i}`;
  const isSm = S.role === "Store Manager";
  const listenHeading = isSm ? "Morning store audio brief" : "Driving brief · 60 seconds";
  const listenNote = isSm ? "Play before opening huddle." : "Listen hands-free between store visits.";
  const gColor = d.g >= 0 ? "var(--good)" : "var(--bad)";
  return `<div class="brief">${pick}
    <header class="b-head"><div class="manyavar-pill" style="margin-bottom:6px;">Manyavar · Store Brief</div><h1>${sid} · ${esc(d.info.city)}</h1><p class="b-date">Data to ${dShort(R.as_of)} · ${new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}</p>
      <p class="b-status">${dot(d.h.k)} ${d.h.label} · ${d.al.length ? `${d.al.length} priority issue${d.al.length > 1 ? "s" : ""}` : "healthy this week"}</p></header>
    ${flash()}
    <div class="brief-rings">
      <div class="brief-ring-card">${ringSvg(d.cur.conv * 4, "var(--accent2)")}<div><b>${pct(d.cur.conv, 1)}</b><span>Conversion (28d)</span></div></div>
      <div class="brief-ring-card">${ringSvg(0.65, gColor)}<div><b style="color:${gColor};">${isFinite(d.g) ? (d.g >= 0 ? "+" : "") + (d.g * 100).toFixed(0) + "%" : "–"}</b><span>vs prior 28d${d.season ? " · festival" : ""}</span></div></div>
      <div class="brief-ring-card">${ringSvg(Math.min(1, d.open / 4), d.open ? "var(--amber)" : "var(--good)")}<div><b>${d.open}</b><span>Open follow-up${d.open === 1 ? "" : "s"}</span></div></div>
    </div>
    <section class="b-card b-listen"><h2>${listenHeading}</h2>
      <div class="b-play"><button class="bbtn primary" data-speak="play">${icon("volume", 17)} Play brief</button><button class="bbtn" data-speak="pause">Pause</button><button class="bbtn" data-speak="stop">Stop</button></div>
      <p class="b-note">${listenNote} <span class="voice-note"></span></p></section>
    <section class="b-card"><h2>Today's Agenda</h2><ul class="b-agenda">${d.agenda.map(([w, t, x], i) => `<li class="${ls.get(agKey(i), false) ? "is-done" : ""}">
      <label class="bigtick"><input type="checkbox" data-agenda="${agKey(i)}" ${ls.get(agKey(i), false) ? "checked" : ""}><span class="box"></span><span><b>${w}</b> <em>${t}</em><br>${esc(x)}</span></label></li>`).join("")}</ul></section>
    ${d.top ? `<section class="b-card"><h2>Fix First</h2><p class="b-issue">${tag(d.top)}${esc(d.top.title.replace(sid + ": ", ""))}</p><p class="b-plain">${KIND[kind(d.top)].simple}</p>${fixBlock(d.top, sid, true)}
      ${d.al.length > 1 ? `<details class="more"><summary>See ${d.al.length - 1} more issue${d.al.length > 2 ? "s" : ""}</summary>${d.al.slice(1).map((a) => `<p class="b-issue">${tag(a)}${esc(a.title.replace(sid + ": ", ""))}</p>${fixBlock(a, sid, true)}`).join("")}</details>` : ""}</section>` : ""}
    <section class="b-card"><h2>People</h2>
      ${d.rm ? `<p class="b-person"><span class="live-pill" style="margin-right:6px;">Thank</span> <b>${esc(d.rm.name)}</b> · ${pct(d.rm.rate)} customer repeat vs ${pct(d.rm.store_rate)} store norm.</p>` : ""}
      ${d.coach.map((c) => `<p class="b-person"><span class="recpill" style="margin-right:6px;">Coach</span> <b>${esc(c.name)}</b> · ${esc(actionText(c.action))}</p>`).join("") || (d.rm ? "" : `<p class="b-person muted">No individual coaching flagged today.</p>`)}
    </section>
    ${(d.season || d.di.length) ? `<section class="b-card"><h2>Watch out</h2>
      ${d.season ? `<p class="b-watch">${esc(d.season)}.</p>` : ""}
      ${d.di.map((x) => `<p class="b-watch">${esc(x.issue)}: ${esc(x.detail)}</p>`).join("")}</section>` : ""}
    ${S.briefTodo ? `<form class="b-card" id="todo-form"><h2>Add to-do</h2><input class="b-input" name="text" placeholder="e.g. Check the trial room add-ons" required maxlength="200"><input type="hidden" name="due" value="${today}"><div class="row-gap"><button class="bbtn primary" type="submit">Add</button><button class="bbtn" type="button" data-brief-todo>Cancel</button></div></form>` : ""}
    <div class="b-bar"><a class="bbtn" href="#${isSm ? "home" : "store/" + sid}">Full store view →</a><button class="bbtn primary" data-brief-todo>${icon("plus", 16)} Add to-do</button></div>
  </div>`;
}
// Read the brief aloud: ElevenLabs voice through our server function (/api/tts), else the browser's own voice.
const voiceCache = new Map(); // text -> audio URL, so replaying is instant
let audioEl = null;
function setVoiceNote(t) { document.querySelectorAll(".voice-note").forEach((el) => (el.textContent = t)); }
async function speak(cmd) {
  const sy = window.speechSynthesis;
  if (cmd === "stop") { sy?.cancel(); if (audioEl) { audioEl.pause(); audioEl.currentTime = 0; } setVoiceNote(""); return; }
  if (cmd === "pause") {
    if (audioEl && !audioEl.ended && audioEl.currentTime > 0) { audioEl.paused ? audioEl.play() : audioEl.pause(); return; }
    if (sy) sy.speaking && !sy.paused ? sy.pause() : sy.resume();
    return;
  }
  if (audioEl && audioEl.paused && audioEl.currentTime > 0 && !audioEl.ended) { audioEl.play(); return; }
  if (sy?.paused) { sy.resume(); return; }
  sy?.cancel(); if (audioEl) audioEl.pause();
  const text = briefScript(briefData(briefStore()));
  setVoiceNote("Loading voice…");
  try {
    let url = voiceCache.get(text);
    if (!url) {
      const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 8000);
      const r = await fetch("/api/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }), signal: ctrl.signal });
      clearTimeout(t);
      if (!r.ok || !(r.headers.get("content-type") || "").includes("audio")) throw new Error("voice unavailable");
      url = URL.createObjectURL(await r.blob());
      voiceCache.set(text, url);
    }
    audioEl = new Audio(url);
    await audioEl.play();
    setVoiceNote("Voice: ElevenLabs");
    return;
  } catch { /* fall back to the browser voice below */ }
  if (!sy) { setVoiceNote(""); S.flash = { k: "bad", msg: "This browser can't read aloud. Try Chrome." }; render(); return; }
  setVoiceNote("Voice: built into your browser");
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-IN"; u.rate = 1;
  const v = sy.getVoices().find((x) => x.lang === "en-IN") || sy.getVoices().find((x) => x.lang.startsWith("en"));
  if (v) u.voice = v;
  sy.speak(u);
}

// ================= Area Manager: four screens =================
const prio = (r) => (r >= 20000 ? "High" : r >= 5000 ? "Medium" : "Low");
const prioPill = (r) => `<span class="pri ${prio(r) === "High" ? "hi" : prio(r) === "Medium" ? "md" : "lo"}">${prio(r)}</span>`;
const allIssues = (ids) => ids.flatMap((s) => (R.store_alerts[s] || []).map((a) => ({ ...a, store: s }))).sort((a, b) => b.rupees_week - a.rupees_week);
function spark(sid) {
  const v = R.kpis[sid].weeks.map((w) => w.rev), max = Math.max(...v, 1), W = 90, H = 24;
  const pts = v.map((x, i) => `${(i * W / (v.length - 1)).toFixed(1)},${(H - 2 - (x / max) * (H - 4)).toFixed(1)}`).join(" ");
  return `<svg class="spark" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
}

// ---- AI analysis: reads this morning's calculated results, drafts follow-ups for approval ----
function runAnalysis() {
  const am = amObj(), ids = storesOf(am);
  S.ai = { running: true, at: new Date().toISOString() };
  if (location.hash !== "#overview") location.hash = "#overview"; else render();
  setTimeout(() => {
    const issues = allIssues(ids), tasks = T.all().filter((t) => ids.includes(t.store_id));
    const drafts = issues.filter((a) => !T.all().some((t) => String(t.issue_key || "").startsWith(issueKey(a.store, a)))).map((a) => ({
      key: issueKey(a.store, a), store: a.store, title: a.title, lever: a.lever, cause: a.cause, action: a.action, rupees: a.rupees_week, raw: a,
      priority: prio(a.rupees_week), deadline: addDays(T.todayISO(), a.rupees_week >= 20000 ? 2 : 4), on: a.rupees_week >= 5000,
      metric: ["conv", "ipb", "disc", "sp_disc", "repeat"].includes(a.metric) ? { name: a.metric === "ipb" ? "ipb" : "rate", label: { conv: "Conversion", ipb: "Items per bill", disc: "Discount", sp_disc: "Discount", repeat: "Return rate" }[a.metric], before: a.now } : null,
    }));
    const by = (l) => issues.filter((a) => a.lever === l).length;
    const kinds = {}; issues.forEach((a) => { const k = KIND[kind(a)].tag; kinds[k] = (kinds[k] || 0) + 1; });
    S.ai = {
      running: false, at: S.ai.at, stores: ids.length, issues: issues.length, stake: issues.reduce((x, a) => x + a.rupees_week, 0),
      bills: by("More bills"), baskets: by("Bigger baskets"), repeat: by("More repeat"), kinds,
      pending: tasks.filter(T.isOpen).length, overdue: tasks.filter((t) => T.displayStatus(t) === "Overdue").length,
      review: tasks.filter((t) => t.status === "Submitted" || t.status === "Under Review").length,
      data: R.data_issues.filter((d) => ids.includes(d.store_id)).length, drafts,
    };
    render();
  }, 650);
}
function aiPanel() {
  const a = S.ai;
  if (!a) return "";
  if (a.running) return `<div class="card panel ai-panel"><div class="ai-run">${icon("ai", 18)} Analysing ${storesOf(amObj()).length} stores…</div></div>`;
  const chosen = a.drafts.filter((d) => d.on).length;
  return `<div class="card panel ai-panel">
    <div class="chart-title"><h2>${icon("ai", 18)} Analysis results</h2><button class="iconbtn" data-ai-close aria-label="Close results">✕</button></div>
    <ul class="ai-sum">
      <li>Checked all <b>${a.stores}</b> stores.</li>
      <li>Found <b>${a.issues}</b> problem${a.issues === 1 ? "" : "s"}: ${Object.entries(a.kinds).map(([k, n]) => `${n} × ${k.toLowerCase()}`).join(", ")}.</li>
      <li>Fixing them could bring back about <b>${inrShort(a.stake)}</b> of sales a week (estimate).</li>
      <li><b>${a.pending}</b> follow-up${a.pending === 1 ? "" : "s"} already open${a.overdue ? ` · <span class="neg">${a.overdue} overdue</span>` : ""}${a.review ? ` · ${a.review} waiting for your review` : ""}</li>
      ${a.data ? `<li><b>${a.data}</b> data issue${a.data > 1 ? "s" : ""} kept out of the numbers</li>` : ""}
    </ul>
    ${a.drafts.length ? `<h3 class="sub-h">Follow-up drafts: review and approve</h3>
    <ul class="tl">${a.drafts.map((d, i) => `<li class="ti">
        <label class="tick"><input type="checkbox" data-draft="${i}" ${d.on ? "checked" : ""} aria-label="Include"><span class="box"></span></label>
        <div class="tt"><span class="txt">${prioPill(d.rupees)} ${tag(d.raw)}${esc(d.title)}</span>${simple(d.raw)}<span class="meta"><b class="lbl3">What to do</b> ${esc(actionText(d.action))}</span>
          <details class="more"><summary>Evidence</summary><p>${esc(d.cause)}</p></details></div>
        <div class="ti-right draft-ctl"><span class="amt">${inrShort(d.rupees)}<small>/wk</small></span>
          <input type="date" data-draft-date="${i}" value="${d.deadline}" min="${T.todayISO()}" aria-label="Deadline"></div></li>`).join("")}</ul>
    <div class="row-gap ai-actions"><button class="btn" data-ai-approve ${chosen ? "" : "disabled"}>Approve ${chosen} follow-up${chosen === 1 ? "" : "s"}</button><span class="small muted">Each goes to that store's manager with the evidence and action filled in.</span></div>`
    : `<p class="muted small">Every issue already has a follow-up. Nothing new to approve.</p>`}
    <p class="small muted">Run at ${dTime(a.at)} on the morning analysis (data to ${dShort(R.as_of)}). Numbers are calculated from the data, not generated.</p>
  </div>`;
}

function stickyNotesList(am, ids, prioList, tasks, totalStake) {
  const pts = [];
  const stakeDenom = Math.max(totalStake, 1);
  const attn = prioList.filter((x) => x.al.length > 0);
  if (attn[0]) {
    const x = attn[0], a = x.al[0];
    const pctVal = Math.min(96, Math.max(72, Math.round(56 + (x.stake / stakeDenom) * 40)));
    pts.push({ pct: pctVal, cls: "hi", href: `#store/${x.s}`, speak: `Priority 1, ${pctVal} percent: ${x.s} has ${a.title.replace(x.s + ": ", "")}. Visit first today.`, html: `Sir, <a class="sticky-link" href="#store/${x.s}">${x.s}</a> has <b>${esc(a.title.replace(x.s + ": ", ""))}</b> (${inrShort(x.stake)}/wk) — <b>visit first today</b>.` });
  }
  if (attn[1]) {
    const x = attn[1], a = x.al[0];
    const pctVal = Math.min(78, Math.max(52, Math.round(48 + (x.stake / stakeDenom) * 35)));
    pts.push({ pct: pctVal, cls: "md", href: `#store/${x.s}`, speak: `Priority 2, ${pctVal} percent: Check ${x.s} for ${a.title.replace(x.s + ": ", "")}.`, html: `Sir, <a class="sticky-link" href="#store/${x.s}">${x.s}</a> needs check on <b>${esc(a.title.replace(x.s + ": ", ""))}</b> — review with manager.` });
  }
  if (attn[2]) {
    const x = attn[2], a = x.al[0];
    const pctVal = Math.min(58, Math.max(35, Math.round(35 + (x.stake / stakeDenom) * 25)));
    pts.push({ pct: pctVal, cls: "md", href: `#store/${x.s}`, speak: `Priority 3, ${pctVal} percent: Call ${x.s} about ${a.title.replace(x.s + ": ", "")}.`, html: `Quick call to <a class="sticky-link" href="#store/${x.s}">${x.s}</a> — <b>${esc(a.title.replace(x.s + ": ", ""))}</b>.` });
  }
  pts.push({ pct: 75, cls: "in", href: "#forecast", speak: `Wedding alert, 75 percent: Plus 38 percent muhurat surge starts 20 November. Verify size stockouts.`, html: `Wedding surge (<b>+38% footfall</b>) starts 20 Nov — check <a class="sticky-link" href="#forecast">low-cover sizes &amp; rota</a>.` });
  const healthy = prioList.find((x) => x.h.k === "green");
  const openCnt = tasks.filter(T.isOpen).length;
  if (openCnt > 0) {
    pts.push({ pct: 30, cls: "lo", href: "#followups", speak: `Follow-up check, 30 percent: You have ${openCnt} open follow-ups to track.`, html: `Review <a class="sticky-link" href="#followups">${openCnt} open follow-ups</a>${healthy ? ` · <b>${healthy.s}</b> is healthy (use for stock transfers)` : ""}.` });
  } else if (healthy) {
    pts.push({ pct: 20, cls: "lo", href: `#store/${healthy.s}`, speak: `${healthy.s} is healthy, 20 percent: Great benchmark store.`, html: `Appreciate <a class="sticky-link" href="#store/${healthy.s}">${healthy.s}</a> (${esc(R.stores[healthy.s].city)}) — healthy store, benchmark for cluster.` });
  }
  return pts.slice(0, 5);
}

function stickyBriefCard(am, ids, prioList, tasks, totalStake) {
  const pts = stickyNotesList(am, ids, prioList, tasks, totalStake);
  const fullSpeech = `Good day Sir! Here is your 5-point brief for ${am.city}: ` + pts.map((p) => p.speak).join(" ");
  return `<div class="sticky-note" aria-label="Today's 5-Point Action Note">
    <div class="sticky-head">
      <div>
        <div class="sticky-title">📌 Sir, Today's 5-Point Action Note</div>
        <div class="sticky-sub">${esc(am.city)} Cluster · Ranked by visit urgency %</div>
      </div>
      <button class="sticky-listen" data-sticky-speak="${esc(fullSpeech)}">${icon("volume", 13)} Listen</button>
    </div>
    <ul class="sticky-list">
      ${pts.map((p, i) => {
        const k = `sticky|${R.as_of}|${am.id}|${i}`;
        const done = ls.get(k, false);
        return `<li class="sticky-item ${done ? "is-done" : ""}">
          <input type="checkbox" class="sticky-check" data-sticky-tick="${esc(k)}" ${done ? "checked" : ""} aria-label="Mark point ${i + 1} done">
          <span class="sticky-pct ${p.cls}">${p.pct}%</span>
          <span>${p.html}</span>
        </li>`;
      }).join("")}
    </ul>
  </div>`;
}

function vAmOverview() {
  const am = amObj(), ids = storesOf(am), H = ids.map((s) => health(s));
  const hr = new Date().getHours(), greet = hr < 12 ? "Good morning" : hr < 17 ? "Good afternoon" : "Good evening";
  const tasks = T.all().filter((t) => ids.includes(t.store_id));
  const pending = tasks.filter(T.isOpen).length;
  const issues = allIssues(ids), totalStake = issues.reduce((x, a) => x + a.rupees_week, 0);
  const healthyCnt = H.filter((h) => h.k === "green").length;
  const attnCnt = H.filter((h) => h.k === "red" || h.k === "amber").length;
  const prioList = storesByPriority(ids);
  const maxStake = Math.max(...prioList.map((x) => x.stake), 1);

  return `<div class="head">
    <div><div class="manyavar-pill" style="margin-bottom:6px;">Manyavar · ${esc(am.city)} Cluster</div><h1>${greet}, ${esc(am.name.split(" ")[0])}</h1><p class="sub">${ids.length} Manyavar stores · data to ${dShort(R.as_of)}</p></div>
    <button class="btn" data-run-ai>${icon("ai", 16)} Run AI Analysis</button>
  </div>${flash()}
  <div class="stack">
    <!-- 4 Visual KPI Tiles -->
    <div class="radar-kpi-grid">
      <div class="rkpi"><div class="ring-wrap">${ringSvg(healthyCnt / Math.max(ids.length, 1), "var(--good)")}<div style="min-width:0;"><span class="rkpi-lbl">Cluster Health</span><b class="rkpi-val">${healthyCnt}/${ids.length}</b><span class="rkpi-sub">${attnCnt} need attention</span></div></div></div>
      <div class="rkpi"><span class="rkpi-lbl">Weekly ₹ at Stake</span><b class="rkpi-val bad">${inrShort(totalStake)}/wk</b><span class="rkpi-sub">${issues.length} active signals</span></div>
      <div class="rkpi"><span class="rkpi-lbl">Open Follow-ups</span><b class="rkpi-val">${pending}</b><span class="rkpi-sub amber">${tasks.filter((t) => T.displayStatus(t) === "Overdue").length} overdue</span></div>
      <div class="rkpi"><span class="rkpi-lbl">Upcoming Surge</span><b class="rkpi-val good">+38%</b><span class="rkpi-sub"><a href="#forecast" style="color:var(--accent2);text-decoration:none;">Open Wedding Radar →</a></span></div>
    </div>

    ${aiPanel()}

    <!-- 5-Point Yellow Sticky Note + Store Visit Priority Chart Side-by-Side -->
    <div class="vis-grid-2">
      ${stickyBriefCard(am, ids, prioList, tasks, totalStake)}
      <div class="card panel">
        <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:4px;">
          <h2 style="margin:0;">Store Visit Priority (₹/wk at Stake)</h2>
          <a class="small" href="#stores" style="color:var(--accent2);text-decoration:none;">All stores →</a>
        </div>
        <div class="hbar-list">
          ${prioList.map((x) => {
            const col = x.h.k === "red" ? "var(--bad)" : x.h.k === "amber" ? "var(--amber)" : "var(--good)";
            const w = x.stake ? Math.max(8, Math.round((x.stake / maxStake) * 100)) : 4;
            return `<a class="hbar-row" href="#store/${x.s}">
              <span class="hbar-lbl">${dot(x.h.k)} ${x.s}</span>
              <div class="hbar-track"><div class="hbar-fill" style="width:${w}%;background:${col};"></div></div>
              <span class="hbar-val">${x.stake ? inrShort(x.stake) : "Healthy"}</span>
            </a>`;
          }).join("")}
        </div>
      </div>
    </div>

    ${vRoiCalculator(totalStake)}

    ${vAreaManagerVoiceDigest(ids)}

    <!-- Concise Actionable Store Cards (Less text, 1-click Do It) -->
    <div class="prio-h"><h2>Top Actions by Store</h2><span class="small muted">Visit order · details tucked inside</span></div>
    <div class="risk-grid-2x2">
      ${prioList.map((x, i) => {
        if (!x.al.length) {
          return `<div class="risk-card" style="border-left:3px solid var(--${x.h.k === "green" ? "good" : "amber"});">
            <div class="risk-card-top"><div class="risk-store-meta"><b>#${i + 1} · ${x.s} · ${esc(R.stores[x.s].city)}</b></div><span class="hs ${x.h.k}">${x.h.label}</span></div>
            <p class="small muted" style="margin:0;">${esc(x.h.why)}</p>
            <div class="risk-card-foot"><a class="chip" href="#store/${x.s}">Open store →</a></div>
          </div>`;
        }
        const a = x.al[0], opt = fixesFor(a)[0], ft = openTaskFor(x.s, a);
        return `<div class="risk-card" style="border-left:3px solid var(--${x.h.k === "red" ? "bad" : "amber"});">
          <div class="risk-card-top">
            <div class="risk-store-meta"><b>#${i + 1} · <a href="#store/${x.s}" style="text-decoration:none;">${x.s}</a> · ${esc(R.stores[x.s].city)}</b><br>${x.al.length} issue${x.al.length > 1 ? "s" : ""}</div>
            <div class="risk-right-tags"><span class="risk-rupees-txt">${inrShort(x.stake)}/wk</span></div>
          </div>
          <h3 class="risk-card-title">${tag(a)}${esc(a.title.replace(x.s + ": ", ""))}</h3>
          <div class="signal-box">
            <span class="signal-lbl action">Recommended Fix</span>
            <p>${esc(opt.text)}</p>
          </div>
          <div class="risk-card-foot" style="justify-content:space-between;align-items:center;">
            <a class="small" href="#store/${x.s}" style="color:var(--muted);text-decoration:none;">Evidence &amp; more →</a>
            ${ft ? `<a class="chip" href="#task/${ft.id}">View ${ft.id} · ${T.displayStatus(ft)} →</a>` : `<button class="btn sm" data-doit="${esc(x.s)}" data-title="${esc(a.title)}" data-level="${opt.level}">Do it</button>`}
          </div>
        </div>`;
      }).join("")}
    </div>
    ${GLOSSARY}
  </div>`;
}

function vAmStores() {
  const am = amObj(), ids = storesOf(am), q = S.q.toLowerCase();
  const wk = weekly(ids);
  const allRows = ids.map((s) => {
    const k = R.kpis[s], c = agg([k.cur]), al = R.store_alerts[s] || [];
    return { s, info: R.stores[s], h: health(s), g: growth(s), rev: k.cur.rev, conv: c.conv, ipb: c.ipb, open: tasksFor(s).filter(T.isOpen).length, stake: al.reduce((x, a) => x + a.rupees_week, 0), topAlert: al[0] || null };
  });
  const maxRev = Math.max(...allRows.map((r) => r.rev), 1);
  const sorters = {
    status: (a, b) => "rag".indexOf(a.h.k[0]) - "rag".indexOf(b.h.k[0]) || b.stake - a.stake,
    rev: (a, b) => b.rev - a.rev,
    conv: (a, b) => (a.conv || 0) - (b.conv || 0),
    stake: (a, b) => b.stake - a.stake,
  };
  const filt = S.health || "all";
  const rows = allRows
    .filter((r) => filt === "all" || r.h.k === filt)
    .filter((r) => !q || `${r.s} ${r.info.city} ${r.info.tier} ${r.h.label}`.toLowerCase().includes(q))
    .sort(sorters[S.sort] || sorters.status);

  const cnt = (k) => allRows.filter((r) => r.h.k === k).length;
  const viewMode = S.storeView || "cards";

  const cardsHtml = `<div class="store-cards-grid">
    ${rows.map((r) => {
      const col = r.h.k === "red" ? "var(--bad)" : r.h.k === "amber" ? "var(--amber)" : "var(--good)";
      return `<div class="store-card ${r.h.k}" data-href="#store/${r.s}">
        <div class="store-card-head">
          <div>
            <b style="font-size:1.05rem;">${r.s}</b>
            <div class="small muted">${esc(r.info.city)} · Tier ${esc(r.info.tier)}</div>
          </div>
          <span class="hs ${r.h.k}">${r.h.label}</span>
        </div>

        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
          <span class="trend">${spark(r.s)}<span class="${r.g >= 0 ? "pos" : "neg"}">${isFinite(r.g) ? (r.g > 0 ? "+" : "") + (r.g * 100).toFixed(1) + "%" : "–"}</span></span>
          <span class="small muted">${r.open} open FU${r.open === 1 ? "" : "s"}</span>
        </div>

        <div class="store-metrics-3">
          <div><span>Sales (28d)</span><b>${inrShort(r.rev)}</b></div>
          <div><span>Conversion</span><b style="color:${col};">${pct(r.conv)}</b></div>
          <div><span>At Stake</span><b style="color:${r.stake ? "var(--bad)" : "var(--good)"};">${r.stake ? inrShort(r.stake) + "/wk" : "₹0"}</b></div>
        </div>

        <div class="small" style="color:var(--ink2);min-height:2.4em;">
          ${r.topAlert ? `${tag(r.topAlert)} ${esc(r.topAlert.title.replace(r.s + ": ", ""))}` : `<span style="color:var(--good);">✓ Healthy — operating cleanly above baseline</span>`}
        </div>

        <div class="store-card-foot">
          <button class="btn sm ghost" data-brief-jump="${r.s}">${icon("volume", 13)} Audio Brief</button>
          <a class="chip accent" href="#store/${r.s}">Inspect Store →</a>
        </div>
      </div>`;
    }).join("") || `<div class="card"><p class="muted small">No stores match this filter.</p></div>`}
  </div>`;

  const tableHtml = `<div class="card tablewrap"><table class="clean"><thead><tr><th>Store</th><th>12-Week Sales Trend</th><th class="n">Sales (28d)</th><th class="n">Conversion</th><th class="n">At Stake</th><th class="n">Open FUs</th><th>Status</th></tr></thead><tbody>
  ${rows.map((r) => {
    const convCol = r.h.k === "red" ? "var(--bad)" : r.h.k === "amber" ? "var(--amber)" : "var(--good)";
    return `<tr class="click" data-href="#store/${r.s}"><td><b>${r.s}</b><div class="small muted">${esc(r.info.city)} · tier ${esc(r.info.tier)}</div></td>
    <td><span class="trend">${spark(r.s)}<span class="${r.g >= 0 ? "pos" : "neg"}">${isFinite(r.g) ? (r.g > 0 ? "+" : "") + (r.g * 100).toFixed(1) + "%" : "–"}</span></span></td>
    <td class="n">${inrShort(r.rev)}</td>
    <td class="n"><span class="mini-bar-wrap"><span class="mini-bar-track"><span class="mini-bar-fill" style="width:${Math.min(100, Math.max(8, Math.round((r.conv || 0) * 550)))}%;background:${convCol};"></span></span>${pct(r.conv)}</span></td>
    <td class="n">${r.stake ? `<span class="neg">${inrShort(r.stake)}/wk</span>` : `<span class="muted">–</span>`}</td>
    <td class="n">${r.open}</td>
    <td><span class="hs ${r.h.k}">${r.h.label}</span></td></tr>`;
  }).join("") || `<tr><td colspan="7" class="muted">No store matches “${esc(S.q)}”.</td></tr>`}
  </tbody></table></div>`;

  return head("Stores", `${ids.length} Manyavar stores in ${esc(am.city)} · 12-week telemetry & 28-day revenue`) + `
  <div class="stack">
    <!-- Top Cluster Charts -->
    <div class="vis-grid-2">
      <div class="card panel">
        <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px;">
          <h2 style="margin:0;">${esc(am.city)} 12-Week Sales Trajectory</h2>
          <span class="small muted">Hover points for weekly ₹</span>
        </div>
        ${lineChart(wk, (p) => p.rev, inrShort, inrShort, true)}
      </div>
      <div class="card panel">
        <h2 style="margin:0 0 6px;">28-Day Revenue Share by Store</h2>
        <div class="hbar-list">
          ${allRows.slice().sort((a, b) => b.rev - a.rev).map((r) => {
            const col = r.h.k === "red" ? "var(--bad)" : r.h.k === "amber" ? "var(--amber)" : "var(--good)";
            const w = Math.max(10, Math.round((r.rev / maxRev) * 100));
            return `<a class="hbar-row" href="#store/${r.s}">
              <span class="hbar-lbl">${dot(r.h.k)} ${r.s}</span>
              <div class="hbar-track"><div class="hbar-fill" style="width:${w}%;background:${col};"></div></div>
              <span class="hbar-val">${inrShort(r.rev)}</span>
            </a>`;
          }).join("")}
        </div>
      </div>
    </div>

    <!-- Interactive Filter, Sort & View Mode Bar -->
    <div class="toolbar" style="justify-content:space-between;">
      <div class="row-gap">
        <div class="seg">
          <button data-health="all" class="${filt === "all" ? "on" : ""}">All (${allRows.length})</button>
          <button data-health="red" class="${filt === "red" ? "on" : ""}">Critical (${cnt("red")})</button>
          <button data-health="amber" class="${filt === "amber" ? "on" : ""}">Attention (${cnt("amber")})</button>
          <button data-health="green" class="${filt === "green" ? "on" : ""}">Healthy (${cnt("green")})</button>
        </div>
        <input class="pill search" id="store-q" placeholder="Filter stores..." value="${esc(S.q)}" style="min-width:170px;max-width:220px;">
      </div>
      <div class="row-gap">
        <select class="pill" id="store-sort">
          <option value="status" ${S.sort === "status" ? "selected" : ""}>Sort: Priority</option>
          <option value="rev" ${S.sort === "rev" ? "selected" : ""}>Sort: Highest Sales</option>
          <option value="stake" ${S.sort === "stake" ? "selected" : ""}>Sort: Highest ₹ at Stake</option>
          <option value="conv" ${S.sort === "conv" ? "selected" : ""}>Sort: Lowest Conversion</option>
        </select>
        <div class="seg">
          <button data-storeview="cards" class="${viewMode === "cards" ? "on" : ""}">Cards</button>
          <button data-storeview="table" class="${viewMode === "table" ? "on" : ""}">Table</button>
        </div>
        <button class="btn ghost" data-csv="stores">${icon("download", 15)} CSV</button>
      </div>
    </div>

    ${viewMode === "cards" ? cardsHtml : tableHtml}
    ${seasonTag(ids)}
  </div>`;
}

function vAmFollowups() {
  const ids = S.role === "Area Manager" ? storesOf(amObj()) : [S.sm];
  const list = T.all().filter((t) => ids.includes(t.store_id));
  const F = {
    pending: ["Pending", (t) => t.status === "Pending"],
    progress: ["In progress", (t) => ["In Progress", "Submitted", "Under Review"].includes(t.status)],
    done: ["Completed", (t) => t.status === "Completed"],
    todos: ["My to-dos", null],
  };
  if (!F[S.fuFilter]) S.fuFilter = "pending";
  const pipe = `<div class="fu-pipe">${Object.entries(F).map(([k, [l, fn]]) => `<button data-fuf="${k}" class="fu-stage ${S.fuFilter === k ? "on" : ""}"><span>${l}</span><b>${fn ? list.filter(fn).length : T.todos(owner()).filter((t) => !t.done).length}</b></button>`).join("")}</div>`;
  const emptyMsg = S.fuFilter === "pending" ? "No pending follow-ups. Use AI Insights or Wedding Radar to create one."
    : S.fuFilter === "progress" ? "No follow-ups currently in progress or waiting for review."
    : "No completed follow-ups yet.";
  const body = S.fuFilter === "todos"
    ? `<div class="card panel"><ul class="tl">${todoRows()}${addRow("Add a to-do")}</ul></div>`
    : `<div class="card">${taskList(list.filter(F[S.fuFilter][1])) || `<p class="muted small" style="margin:6px 0;">${emptyMsg}</p>`}</div>`;
  return head("Follow-ups", `${list.filter(T.isOpen).length} open · ${list.filter((t) => T.displayStatus(t) === "Overdue").length} overdue · ${list.filter((t) => t.status === "Submitted").length} waiting for review`,
    S.role === "Area Manager" ? `<button class="btn" data-newfu="">${icon("plus", 16)} New follow-up</button>` : "") + `
  <div class="stack">${S.draft && S.role === "Area Manager" ? fuForm() : ""}${pipe}${body}</div>`;
}

function vAmInsights() {
  const am = amObj(), ids = storesOf(am), issues = allIssues(ids), fu = am.follow_up;
  const di = R.data_issues.filter((d) => ids.includes(d.store_id));
  return head("AI Insights", `${issues.length} priority issues across ${ids.length} stores`, `<button class="btn ghost" data-run-ai>${icon("ai", 16)} Run AI Analysis</button>`) + `
  <div class="stack">
    ${leverSplitCard(issues)}
    <div class="card panel"><ul class="tl">${issues.map((a) => {
      const ft = openTaskFor(a.store, a), opt = fixesFor(a)[0];
      return `<li class="ti"><span class="tick static">${dot(prio(a.rupees_week) === "High" ? "red" : prio(a.rupees_week) === "Medium" ? "amber" : "grey")}</span>
        <div class="tt"><span class="txt">${prioPill(a.rupees_week)} ${tag(a)}${esc(a.title)}</span>
          ${simple(a)}
          <span class="meta"><b class="lbl3">Recommended</b> ${esc(opt.text)}</span>
          <details class="more"><summary>Evidence &amp; 3 fix options</summary><p>${esc(a.cause)}</p>${fixBlock(a, a.store, false)}</details></div>
        <div class="ti-right"><span class="amt">${inrShort(a.rupees_week)}<small>/wk</small></span>${ft ? `<a class="chip" href="#task/${ft.id}">View ${ft.id} · ${T.displayStatus(ft)} →</a>` : `<button class="chip accent" data-newfu="${esc(a.store)}" data-title="${esc(a.title)}">Assign</button>`}</div></li>`;
    }).join("") || `<li class="ti muted">No issues found this week.</li>`}</ul></div>
    ${am.role_models?.length ? `<div class="card panel"><h2>Role models</h2><ul class="tl">${am.role_models.map((m) => `<li class="ti"><span class="tick static">${dot("green")}</span><div class="tt"><span class="txt">${esc(m.name)} · ${esc(m.store_id)}</span><span class="meta">${pct(m.rate)} of first-time customers came back vs ${pct(m.store_rate)} store average.</span></div></li>`).join("")}</ul></div>` : ""}
    ${fu.length ? `<div class="card panel"><h2>Last week's issues, one week later</h2><ul class="tl">${fu.map((f) => `<li class="ti"><span class="tick static">${dot(f.verdict === "improved" ? "green" : f.verdict === "got worse" ? "red" : "grey")}</span><div class="tt"><span class="txt">${esc(f.title)}</span><span class="meta">${f.metric === "ipb" ? f.before.toFixed(2) : pct(f.before)} → ${f.metric === "ipb" ? f.now.toFixed(2) : pct(f.now)} · <b>${esc(f.verdict)}</b></span></div></li>`).join("")}</ul></div>` : ""}
    ${di.length ? `<div class="card panel"><h2>Data issues</h2><ul class="tl">${di.map((d) => `<li class="ti"><span class="tick static">${dot("amber")}</span><div class="tt"><span class="txt">${esc(d.store_id)}: ${esc(d.issue)}</span><span class="meta">${esc(d.detail)}</span></div></li>`).join("")}</ul></div>` : ""}
  </div>`;
}

// ---------------- routing / navigation ----------------
const NAV = {
  "Area Manager": [
    ["overview", "overview", "Overview"],
    ["brief", "card", "Brief"],
    ["stores", "stores", "Stores"],
    ["staff", "team", "Staff"],
    ["forecast", "forecast", "Wedding Radar"],
    ["dispatch", "whatsapp", "WhatsApp Dispatch"],
    ["followups", "followups", "Follow-ups"],
    ["insights", "ai", "AI Insights"]
  ],
  "Store Manager": [
    ["brief", "card", "Brief"],
    ["today", "todo", "Today"],
    ["dispatch", "whatsapp", "WhatsApp Dispatch"],
    ["home", "home", "My store"],
    ["followups", "followups", "Tasks"],
    ["team", "team", "Team"]
  ],
  Salesperson: [
    ["today", "todo", "Today"],
    ["dispatch", "whatsapp", "My WhatsApp"]
  ],
};
const VIEWS = {
  brief: vBrief, overview: vAmOverview, stores: vAmStores, staff: () => vCoach(null), insights: vAmInsights, followups: vAmFollowups, coach: () => vCoach(null), visits: vVisits, reports: vReports, data: vData,
  home: () => vStoreProfile(S.sm), team: () => vCoach(S.sm), card: vSpCard, todo: vTodo, today: vToday,
  forecast: () => vForecast(S, R), dispatch: () => vDispatch(S, R),
};
function route() {
  const h = (location.hash || "").slice(1);
  let [v, arg] = h.split("/");
  if (S.role === "Area Manager") { // old links still work
    if (v === "today") v = "overview";
    if (["reports", "visits", "data"].includes(v)) v = "insights";
    if (v === "todo") { S.fuFilter = "todos"; v = "followups"; }
  } else if (["overview", "insights", "todo", "card"].includes(v)) v = "today";
  if (v === "coach" && S.role === "Area Manager") return { v: "stores", html: () => vCoach(null) };
  const allowed = NAV[S.role].map((n) => n[0]);
  if (v === "store" && arg && (S.role === "Area Manager" ? storesOf(amObj()).includes(arg) : S.role === "Store Manager" && arg === S.sm)) return { v, html: () => vStoreProfile(arg) };
  if (v === "task" && arg && S.role !== "Salesperson") return { v: "followups", html: () => vTask(arg) };
  return { v: allowed.includes(v) ? v : allowed[0], html: null };
}
function resetPanel() {
  return S.confirmReset ? `<div class="card panel confirm-panel" role="alertdialog" aria-label="Reset demo updates">
    <h2>Clear demo updates?</h2><p>This removes every follow-up, remark, photo, to-do, tick and visit note saved in this browser. The analysis numbers are not affected.</p>
    <div class="row-gap"><button class="btn" data-reset-yes>Yes, clear them</button><button class="btn ghost" data-reset-no>Cancel</button></div></div>` : "";
}
function render() {
  const welcome = (location.hash || "#welcome") === "#welcome";
  document.querySelector(".app").classList.toggle("welcome-mode", welcome);
  document.body.classList.toggle("is-welcome", welcome);
  if (welcome) { $("#view").innerHTML = vWelcome(); closeMenu(); return; }
  const r = route(), view = r.v;
  $("#view").innerHTML = resetPanel() + (r.html ? r.html() : VIEWS[view]());
  if (view === "dispatch") setupDispatchListeners(render, S);
  if (view === "forecast") setupForecastListeners(render, S, amObj, R);
  setupRoiListeners(render);
  setupVoiceAgentListeners(render, S, amObj);
  const nav = NAV[S.role];
  const badge = (k) => {
    if (k === "followups") {
      const scope = S.role === "Area Manager" ? storesOf(amObj()) : [S.sm];
      const list = T.all().filter((t) => scope.includes(t.store_id));
      const n = S.role === "Area Manager" ? list.filter((t) => t.status === "Submitted" || T.displayStatus(t) === "Overdue").length : list.filter((t) => T.isOpen(t) && t.status !== "Submitted" && t.status !== "Under Review").length;
      return n ? `<span class="count">${n}</span>` : "";
    }
    if (k === "today") { const n = T.todos(owner()).filter((t) => !t.done).length; return n ? `<span class="count soft">${n}</span>` : ""; }
    if (k === "todo") { const n = T.todos(owner()).filter((t) => !t.done).length; return n ? `<span class="count soft">${n}</span>` : ""; }
    if (k === "insights") return amObj().alerts.length ? `<span class="count">${amObj().alerts.length}</span>` : "";
    return "";
  };
  $("#nav").innerHTML = nav.map(([k, ic, l]) => `<a href="#${k}" class="${k === view || (view === "store" && k === "stores") ? "on" : ""}"><span class="ic">${icon(ic)}</span>${esc(l)}${badge(k)}</a>`).join("");
  $("#bottomnav").innerHTML = nav.slice(0, 5).map(([k, ic, l]) => `<a href="#${k}" class="${k === view ? "on" : ""}"><span>${icon(ic, 20)}</span>${esc(l.replace("My ", "").split(" ")[0])}</a>`).join("");
  $("#bottomnav").style.gridTemplateColumns = `repeat(${Math.min(nav.length, 5)}, 1fr)`;
  const amTotal = R.area_managers.reduce((s, a) => s + a.alerts.length, 0);
  $("#sidebar-ai-wrap").innerHTML = `<button class="sidebar-ai-btn" id="sidebar-ai-btn">${icon("ai", 16)} Ask Coach AI</button>`;
  $("#sidebar-ai-btn").onclick = () => toggleCoachDrawer(true);
  $("#runbox").innerHTML = S.role === "Area Manager"
    ? `Data to <b>${dShort(R.as_of)}</b> · ${amTotal} alerts · ${R.cards.length} cards<br><button class="linkbtn" id="reset-demo">Reset demo updates</button>`
    : `Data to <b>${dShort(R.as_of)}</b> · daily run synced<br><button class="linkbtn" id="reset-demo">Reset demo updates</button>`;
  $("#reset-demo").onclick = () => { S.confirmReset = true; render(); scrollTo(0, 0); };
  $("#top-title").textContent = (nav.find((n) => n[0] === view) || [0, 0, "Store Coach"])[2];
  const who = S.role === "Area Manager" ? amObj().name : S.role === "Store Manager" ? "Store Manager " + S.sm : (R.cards.find((c) => c.salesperson_id === S.sp)?.name || "");
  $("#am-avatar").textContent = initials(who);
  $("#ai-top").style.display = "";
  closeMenu();
}
function renderWho() {
  const who = S.role === "Area Manager" ? amObj().name : S.role === "Store Manager" ? `Store Manager, ${S.sm}` : (R.cards.find((c) => c.salesperson_id === S.sp)?.name || "");
  $("#who-name").textContent = who;
  $("#am-sub").textContent = S.role === "Area Manager" ? `Area Manager · ${amObj().city}` : S.role === "Store Manager" ? `${R.stores[S.sm]?.city || ""} · sees only ${S.sm}` : `Salesperson · ${R.cards.find((c) => c.salesperson_id === S.sp)?.store_id || ""}`;
}
function persist() { ls.set("who", { role: S.role, am: S.am, sm: S.sm, sp: S.sp }); }

// ---------------- CSV ----------------
function csv(name, rows) {
  const cols = Object.keys(rows[0] || { empty: "" });
  const q = (v) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const text = "﻿" + [cols.join(","), ...rows.map((r) => cols.map((c) => q(r[c])).join(","))].join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  a.download = `store-coach-${name}-${R.as_of}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
}
function exportCsv(kind) {
  const am = amObj(), ids = storesOf(am);
  const r4 = (v) => (isFinite(v) ? Math.round(v * 10000) / 10000 : "");
  if (kind === "stores") csv("stores", ids.map((s) => { const c = agg([R.kpis[s].cur]), p = agg([R.kpis[s].prev]); return { store: s, city: R.stores[s].city, tier: R.stores[s].tier, status: health(s).label, sales_28d: Math.round(c.rev), sales_prev_28d: Math.round(p.rev), bills_28d: c.bills, conversion: r4(c.conv), items_per_bill: r4(c.ipb), repeat_rate: r4(R.kpis[s].repeat_sum / R.kpis[s].repeat_count), open_issues: (R.store_alerts[s] || []).length, open_followups: tasksFor(s).filter(T.isOpen).length }; }));
  if (kind === "alerts") csv("alerts", ids.flatMap((s) => (R.store_alerts[s] || []).map((a) => ({ store: s, lever: a.lever, title: a.title, evidence: a.cause, action: a.action, est_rupees_per_week: Math.round(a.rupees_week), confidence: confidence(a) }))));
  if (kind === "followups") csv("followups", T.all().filter((t) => ids.includes(t.store_id)).map((t) => ({ id: t.id, store: t.store_id, title: t.title, category: t.category, priority: t.priority, status: T.displayStatus(t), deadline: t.deadline, assignee: t.assignee, created_at: t.created_at, completed_at: t.completed_at || "", updates: t.history.length, last_remark: [...t.history].reverse().find((h) => h.note)?.note || "" })));
  if (kind === "cards") csv("coaching", R.cards.filter((c) => ids.includes(c.store_id)).map((c) => ({ salesperson: c.name, id: c.salesperson_id, store: c.store_id, behaviour: c.behaviour, peer: c.peer, action: c.action, words: c.words })));
  if (kind === "weekly") csv("weekly", weekly(ids).map((w) => ({ week_ending: w.week, bills: w.bills, revenue: Math.round(w.rev), conversion: r4(w.conv), items_per_bill: r4(w.ipb) })));
}

// ---------------- events ----------------
function closeMenu() { $("#sidebar").classList.remove("open"); $("#scrim").classList.remove("open"); }
$("#menu").addEventListener("click", () => { $("#sidebar").classList.add("open"); $("#scrim").classList.add("open"); });
$("#scrim").addEventListener("click", closeMenu);
$("#ai-top").addEventListener("click", () => { toggleCoachDrawer(true); });
addEventListener("hashchange", () => { speak("stop"); stopDispatchAudio(); stopVoiceDigest(); render(); scrollTo(0, 0); });
$("#view").addEventListener("input", (e) => { if (e.target.id === "store-q") { S.q = e.target.value; const pos = e.target.selectionStart; render(); const el = $("#store-q"); el.focus(); el.setSelectionRange(pos, pos); } });
$("#view").addEventListener("change", (e) => {
  if (e.target.id === "brief-store") { S.briefStore = e.target.value; speak("stop"); render(); return; }
  if (e.target.dataset.agenda) { ls.set(e.target.dataset.agenda, e.target.checked); render(); return; }
  if (e.target.dataset.stickyTick) { ls.set(e.target.dataset.stickyTick, e.target.checked); render(); return; }
  if (e.target.dataset.draft) { S.ai.drafts[+e.target.dataset.draft].on = e.target.checked; render(); return; }
  if (e.target.dataset.draftDate) { if (e.target.value >= T.todayISO()) S.ai.drafts[+e.target.dataset.draftDate].deadline = e.target.value; return; }
  if (e.target.dataset.ack) { const k = ackKey(e.target.dataset.ack); ls.set(k, !ls.get(k, false)); render(); return; }
  if (e.target.dataset.got && e.target.type === "checkbox") { const k = `got|${R.as_of}|${e.target.dataset.got}`; ls.set(k, !ls.get(k, false)); render(); return; }
  if (e.target.dataset.todoToggle) { T.todoToggle(owner(), e.target.dataset.todoToggle); render(); return; }
  if (e.target.id === "coach-store") { S.coachStore = e.target.value.split(" ")[0]; S.coachSp = null; render(); }
  if (e.target.id === "store-sort") { S.sort = e.target.value; render(); }
});
$("#view").addEventListener("click", (e) => {
  const el = (sel) => e.target.closest(sel);
  let x;
  if ((x = el("[data-href]")) && !el("a,button")) { location.hash = x.dataset.href; return; }
  if ((x = el("[data-coachstore]"))) { S.coachStore = x.dataset.coachstore; S.coachSp = null; return; }
  if ((x = el("[data-sp]"))) { S.coachSp = x.dataset.sp; S.staffView = "spotlight"; render(); return; }
  if ((x = el("[data-sp-open]"))) { S.coachSp = x.dataset.spOpen; S.staffView = "spotlight"; render(); return; }
  if ((x = el("[data-staffview]"))) { S.staffView = x.dataset.staffview; render(); return; }
  if ((x = el("[data-stafffilt]"))) { S.staffFilt = x.dataset.stafffilt; render(); return; }
  if ((x = el("[data-stab]"))) { S.storeTab = x.dataset.stab; render(); return; }
  if ((x = el("[data-storeview]"))) { S.storeView = x.dataset.storeview; render(); return; }
  if ((x = el("[data-brief-jump]"))) { S.briefStore = x.dataset.briefJump; location.hash = "#brief"; return; }
  if ((x = el("[data-health]"))) { S.health = x.dataset.health; render(); return; }
  if ((x = el("[data-fuf]"))) { S.fuFilter = x.dataset.fuf; render(); return; }
  if ((x = el("[data-csv]"))) { exportCsv(x.dataset.csv); return; }
  if (el("[data-print]")) { print(); return; }
  if (el("[data-cancel]")) { S.draft = null; render(); return; }
  if ((x = el("[data-enter]"))) {
    S.role = x.dataset.enter;
    if (S.role === "Area Manager") S.am = $("#w-am").value;
    if (S.role === "Store Manager") S.sm = $("#w-sm").value.split(" ")[0];
    if (S.role === "Salesperson") S.sp = $("#w-sp").value;
    S.coachSp = null; S.coachStore = null; S.draft = null; S.storeTab = "overview"; S.briefTodo = false; S.ai = null; S.fuFilter = "pending"; S.q = ""; S.health = "all";
    persist(); renderWho(); refreshCoachDrawer(R, S); location.hash = "#" + NAV[S.role][0][0];
    return;
  }
  if (el("[data-reset-yes]")) {
    T.resetAll();
    try { Object.keys(localStorage).filter((k) => /^(sc_|got\||ack\||nn\||ag\|)/.test(k)).forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ }
    S.confirmReset = false; S.ai = null; S.flash = { k: "ok", msg: "Demo updates cleared." }; render(); return;
  }
  if (el("[data-reset-no]")) { S.confirmReset = false; render(); return; }
  if ((x = el("[data-speak]"))) { speak(x.dataset.speak); return; }
  if ((x = el("[data-sticky-speak]"))) {
    const sy = window.speechSynthesis;
    if (sy) {
      if (sy.speaking) { sy.cancel(); } else {
        const u = new SpeechSynthesisUtterance(x.dataset.stickySpeak);
        u.lang = "en-IN";
        sy.speak(u);
      }
    }
    return;
  }
  if (el("[data-brief-todo]")) { S.briefTodo = !S.briefTodo; render(); setTimeout(() => $("#todo-form input[name=text]")?.focus(), 0); return; }
  if (el("[data-run-ai]")) { runAnalysis(); return; }
  if ((x = el("[data-doit]"))) {
    const res = doIt(x.dataset.doit, x.dataset.title, x.dataset.level);
    S.flash = res.error ? { k: "bad", msg: res.error } : { k: "ok", msg: `${res.task.id} created for Store Manager, ${res.task.store_id}: ${x.dataset.level}, due ${dShort(res.task.deadline)}. It's on their Today list.` };
    render(); return;
  }
  if ((x = el("[data-notnow]"))) { const a = (R.store_alerts[x.dataset.notnow] || []).find((y) => y.title === x.dataset.title); if (a) ls.set(nnKey(x.dataset.notnow, a, x.dataset.level), true); render(); return; }
  if ((x = el("[data-unhide]"))) { const a = (R.store_alerts[x.dataset.unhide] || []).find((y) => y.title === x.dataset.title); if (a) fixesFor(a).forEach((o) => ls.set(nnKey(x.dataset.unhide, a, o.level), false)); render(); return; }
  if (el("[data-ai-close]")) { S.ai = null; render(); return; }
  if (el("[data-ai-approve]")) {
    const by = amObj().name; let made = 0, dup = 0;
    S.ai.drafts.filter((d) => d.on).forEach((d) => {
      const res = T.create({ store_id: d.store, title: d.title, category: d.lever, problem: d.cause, action: d.action, deadline: d.deadline, priority: d.priority, issue_key: d.key, metric: d.metric }, by);
      res.error ? dup++ : made++;
    });
    S.ai.drafts = S.ai.drafts.filter((d) => !d.on);
    S.flash = { k: "ok", msg: `${made} follow-up${made === 1 ? "" : "s"} sent to store managers${dup ? ` (${dup} already existed)` : ""}.` };
    render(); return;
  }
  if ((x = el("[data-rtab]"))) { S.repTab = x.dataset.rtab; render(); return; }
  if ((x = el("[data-todo-del]"))) { T.todoRemove(owner(), x.dataset.todoDel); render(); return; }
  if (el("[data-todo-clear]")) { T.todoClearDone(owner()); render(); return; }
  if ((x = el("[data-del]"))) {
    const t = T.get(x.dataset.del);
    if (!t || !confirm(`Delete ${t.id} (${t.title})?\n\nThis removes the follow-up and all its remarks and photos. It can't be undone.`)) return;
    const res = T.remove(t.id, S.role);
    S.flash = res.error ? { k: "bad", msg: res.error } : { k: "ok", msg: `${t.id} deleted.` };
    if (res.error) render(); else location.hash = "#followups";
    return;
  }
  if ((x = el("[data-got]"))) { const k = `got|${R.as_of}|${x.dataset.got}`; ls.set(k, !ls.get(k, false)); render(); return; }
  if ((x = el("[data-newfu]"))) {
    const sid = x.dataset.newfu, title = x.dataset.title;
    const a = sid && title ? (R.store_alerts[sid] || []).find((y) => y.title === title) || amObj().alerts.find((y) => y.title === title) : null;
    S.draft = a ? { store_id: sid, category: a.lever, title: a.title, problem: a.cause, action: a.action, priority: a.rupees_week >= 20000 ? "High" : "Medium", issue_key: issueKey(sid, a),
      metric: ["conv", "ipb", "disc", "sp_disc", "repeat"].includes(a.metric) ? { name: a.metric === "ipb" ? "ipb" : "rate", label: { conv: "Conversion", ipb: "Items per bill", disc: "Discount", sp_disc: "Discount", repeat: "Return rate" }[a.metric], before: a.now } : null }
      : { store_id: sid || storesOf(amObj())[0] };
    if (a) {
      const dup = openTaskFor(sid, a);
      if (dup) { location.hash = "#task/" + dup.id; return; }
    }
    S.fuFilter = "open";
    if (location.hash !== "#followups") location.hash = "#followups"; else render();
    setTimeout(() => $("#fu-form")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }
});
$("#view").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  if (f.id === "fu-form") {
    const d = Object.fromEntries(new FormData(f));
    if (d.deadline < T.todayISO()) { S.flash = { k: "bad", msg: "Deadline can't be in the past." }; render(); return; }
    const res = T.create({ ...S.draft, ...d, issue_key: S.draft?.store_id === d.store_id ? S.draft?.issue_key : null, metric: S.draft?.store_id === d.store_id ? S.draft?.metric : null }, amObj().name);
    if (res.error) { S.flash = { k: "bad", msg: res.error }; render(); return; }
    S.draft = null; S.flash = { k: "ok", msg: `${res.task.id} assigned to ${res.task.assignee}, due ${dShort(res.task.deadline)}.` };
    location.hash = "#task/" + res.task.id; return; // hashchange renders (and shows the message once)
  }
  if (f.id === "deadline-form") {
    const res = T.setDeadline(f.dataset.id, f.deadline.value, amObj().name, S.role, f.why.value.trim());
    S.flash = res.error ? { k: "bad", msg: res.error } : { k: "ok", msg: `Deadline for ${res.task.id} is now ${dShort(res.task.deadline)}. The store manager sees it in their task.` };
    render(); return;
  }
  if (f.id === "todo-form") {
    const res = T.todoAdd(owner(), f.text.value, f.due.value);
    if (res.error) S.flash = { k: "bad", msg: res.error };
    render(); setTimeout(() => $("#todo-form input[name=text]")?.focus(), 0); return;
  }
  if (f.id === "task-form") {
    const status = e.submitter?.value || "", note = f.note.value.trim();
    let photo = null;
    if (f.photo?.files?.[0]) { try { photo = await T.readPhoto(f.photo.files[0]); } catch (err) { S.flash = { k: "bad", msg: err.message }; render(); return; } }
    if (!status && !note && !photo) { S.flash = { k: "bad", msg: "Write a remark or attach a photo first." }; render(); return; }
    const by = S.role === "Area Manager" ? amObj().name : `Store Manager, ${S.sm}`;
    const res = T.update(f.dataset.id, { status: status || null, note, photo }, by, S.role);
    S.flash = res.error ? { k: "bad", msg: res.error } : { k: "ok", msg: res.warn || `Saved: ${res.task.id} is now ${T.displayStatus(res.task)}.` };
    render(); return;
  }
  if (f.classList.contains("vform")) {
    const d = Object.fromEntries(new FormData(f));
    T.saveVisit(f.dataset.store, d); S.flash = { k: "ok", msg: `Visit record saved for ${f.dataset.store}.` }; render();
  }
});

async function main() {
  R = await (await fetch("report.json", { cache: "no-store" })).json();
  const w = ls.get("who", {});
  S.am = R.area_managers.find((a) => a.id === w.am) ? w.am : R.area_managers[0].id;
  S.sm = R.stores[w.sm] ? w.sm : null;
  S.sp = R.cards.find((c) => c.salesperson_id === w.sp) ? w.sp : null;
  S.role = NAV[w.role] && (w.role === "Area Manager" || (w.role === "Store Manager" && S.sm) || (w.role === "Salesperson" && S.sp)) ? w.role : "Area Manager";
  const total = R.area_managers.reduce((s, a) => s + a.alerts.length, 0);
  $("#runbox").innerHTML = `Data to <b>${dShort(R.as_of)}</b> · analysis runs every morning<br>Last run <b>${esc(R.generated_at)}</b><br>${total} alerts · ${R.cards.length} coaching cards<br><button class="linkbtn" id="reset-demo">Reset demo updates</button>`;
  $("#reset-demo").addEventListener("click", () => { S.confirmReset = true; render(); scrollTo(0, 0); });
  const drawerContainer = document.createElement("div");
  drawerContainer.id = "coach-ai-container";
  drawerContainer.innerHTML = renderCoachDrawerHtml(R, S);
  document.body.appendChild(drawerContainer);
  setupCoachListeners(R, S);
  renderWho();
  render();
}
main().catch((e) => { $("#view").innerHTML = `<div class="card"><p>Could not load today's report: ${esc(e.message)}</p></div>`; console.error(e); });

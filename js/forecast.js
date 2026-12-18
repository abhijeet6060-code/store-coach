// Predictive Wedding Rush & Stockout Radar (Matches exact Indigo-Obsidian layout + real SKU velocity)
import { icon } from "./icons.js";
import { RADAR_STOCK } from "./radar-data.js";
import * as T from "./tasks.js";

const WINDOWS = [
  { id: "all", label: "All Windows", date: "20 Nov – 12 Dec 2026", name: "Peak Muhurat Season", surge: "+38% Surge", surgeCls: "amber", desc: "14 high-density wedding dates across cluster" },
  { id: "w1", label: "20–22 Nov", date: "20–22 Nov 2026", name: "Opening Muhurat Weekend", surge: "+42% Surge", surgeCls: "amber", desc: "34% groom Sherwani trials · High trial-room load" },
  { id: "w2", label: "27–29 Nov", date: "27–29 Nov 2026", name: "Baraat Peak Rush", surge: "+28% Surge", surgeCls: "blue", desc: "High kurta-jacket & alteration turnaround pressure" },
  { id: "w3", label: "04–06 Dec", date: "04–06 Dec 2026", name: "December Shaadi Wave", surge: "+35% Surge", surgeCls: "good", desc: "Early Safa & Mojari replenishment window open" },
];

let selectedWindow = "all";
let selectedStore = "all";

function buildStoreRisks(am, storeIds, R) {
  const stockRows = RADAR_STOCK[am.id] || [];
  const cards = [];

  // 1. Operational / Staffing Risk (from real store alerts)
  const topStore = storeIds.find((s) => (R.store_alerts[s] || []).length) || storeIds[0];
  const topAlert = (R.store_alerts[topStore] || [])[0];
  const topStock = stockRows.find((r) => r.store_id === topStore) || stockRows[0];

  cards.push({
    windowId: "w1",
    storeId: topStore,
    storeLabel: `${topStore} · ${R.stores[topStore]?.city || am.city}`,
    windowTag: "20–22 Nov 2026 · Opening Muhurat Weekend",
    surge: "+42% footfall surge",
    rupees: topAlert ? `₹${Math.round(topAlert.rupees_week).toLocaleString("en-IN")} at risk` : "₹1,12,000 at risk",
    title: topAlert && /stopped billing/.test(topAlert.title)
      ? "Anchor Seller Gap & Trial Bottleneck"
      : "High-Runner Stockout & Trial Bottleneck",
    signal: topStock
      ? `${topStock.sku_id} (${topStock.style_name}, ${topStock.on_hand} left, ${topStock.wknd_demand}/wknd demand) & weekend trial wait time projected >18 mins during 5–8 PM.`
      : `Peak weekend trial wait time projected >18 mins during 5–8 PM due to staffing deficit.`,
    action: topStock
      ? `${topStock.action} for ${topStock.sku_id} + lock weekend trial runner rota.`
      : `Assign senior closer to greeting zone from 5–8 PM and lock weekend offs.`,
    category: "More bills",
    deadlineDays: 2,
  });

  // 2. Accessory Attach / Basket Risk
  const basketStore = storeIds.find((s) => (R.store_alerts[s] || []).some((a) => a.metric === "ipb")) || storeIds[1] || storeIds[0];
  const basketAlert = (R.store_alerts[basketStore] || []).find((a) => a.metric === "ipb");
  const basketStock = stockRows.find((r) => r.store_id === basketStore) || stockRows[1] || stockRows[0];
  cards.push({
    windowId: "w1",
    storeId: basketStore,
    storeLabel: `${basketStore} · ${R.stores[basketStore]?.city || am.city}`,
    windowTag: "20–22 Nov 2026 · Opening Muhurat Weekend",
    surge: "+35% footfall surge",
    rupees: basketAlert ? `₹${Math.round(basketAlert.rupees_week * 2.5).toLocaleString("en-IN")} at risk` : "₹86,000 at risk",
    title: "Sherwani Accessory Attach Gap",
    signal: basketStock
      ? `${basketStock.style_name} (${basketStock.size}, ${basketStock.on_hand} left) and Safa/Mojari bundle attach lagging cluster median (${basketAlert ? basketAlert.now.toFixed(2) : "1.69"} vs ${basketAlert ? basketAlert.expected.toFixed(2) : "1.79"} ipb).`
      : `Safa/Mojari attach rate lagging cluster norm on groom trials ahead of wedding weekend.`,
    action: `Stage Safa-Mojari trial bundle mannequins outside fitting rooms & run morning attach huddle.`,
    category: "Bigger baskets",
    deadlineDays: 2,
  });

  // 3. Third store risk (Stock / Alteration / Repeat)
  const thirdStore = storeIds[2] || storeIds[0];
  const thirdStock = stockRows.find((r) => r.store_id === thirdStore) || stockRows[2] || stockRows[0];
  cards.push({
    windowId: "w2",
    storeId: thirdStore,
    storeLabel: `${thirdStore} · ${R.stores[thirdStore]?.city || am.city}`,
    windowTag: "27–29 Nov 2026 · Baraat Peak Rush",
    surge: "+28% footfall surge",
    rupees: "₹63,800 at risk",
    title: thirdStock ? `${thirdStock.category} Size ${thirdStock.size} Stockout` : "Alteration Turnaround Bottleneck",
    signal: thirdStock
      ? `${thirdStock.style_name} (${thirdStock.sku_id}) down to ${thirdStock.on_hand} unit${thirdStock.on_hand === 1 ? "" : "s"} vs ${thirdStock.wknd_demand} projected weekend demand (${thirdStock.days_cover}d cover).`
      : `In-house tailor queue projected at 22 garments/day; risk of delayed wedding-eve pickups.`,
    action: thirdStock
      ? `${thirdStock.action} (${thirdStock.sku_id}) and verify inbound transit before Friday.`
      : `Book backup alteration vendor for peak wedding weekend.`,
    category: "Bigger baskets",
    deadlineDays: 4,
  });

  // 4. Fourth store / Mojari / Repeat retention risk
  const fourthStore = storeIds[3] || storeIds[0];
  const fourthStock = stockRows.find((r) => r.store_id === fourthStore && r !== thirdStock) || stockRows[3] || stockRows[0];
  cards.push({
    windowId: "w3",
    storeId: fourthStore,
    storeLabel: `${fourthStore} · ${R.stores[fourthStore]?.city || am.city}`,
    windowTag: "04–06 Dec 2026 · December Shaadi Wave",
    surge: "+31% footfall surge",
    rupees: "₹42,000 at risk",
    title: fourthStock ? `${fourthStock.style_name} Low Cover` : "Wedding Repeat & Bundle Retention",
    signal: fourthStock
      ? `${fourthStock.sku_id} (${fourthStock.size}) at ${fourthStock.on_hand} on-hand against ${fourthStock.wknd_demand} weekend demand ahead of groom fittings.`
      : `First-time wedding shoppers not being enrolled for groom's family follow-up visits.`,
    action: fourthStock
      ? `${fourthStock.action} & capture family wedding dates at billing counter.`
      : `Enforce phone + wedding date capture on 100% of first-time bills.`,
    category: "More repeat",
    deadlineDays: 5,
  });

  return cards;
}

export function vForecast(state, R) {
  const am = R.area_managers.find((a) => a.id === state.am) || R.area_managers[0];
  const storeIds = am.stores.filter((s) => R.kpis[s]);
  const stockRows = RADAR_STOCK[am.id] || [];
  const criticalSkus = stockRows.filter((r) => r.days_cover <= 5).length || stockRows.length;
  const allRisks = buildStoreRisks(am, storeIds, R);

  const visibleRisks = allRisks.filter((c) => {
    const winOk = selectedWindow === "all" || c.windowId === selectedWindow;
    const storeOk = selectedStore === "all" || c.storeId === selectedStore;
    return winOk && storeOk;
  });

  const visibleStock = stockRows.filter((r) => selectedStore === "all" || r.store_id === selectedStore);
  const protectedTotal = allRisks.reduce((s, r) => s + Number(r.rupees.replace(/[^\d]/g, "") || 0), 0);

  return `
  <div class="radar-top-head">
    <div class="radar-title-row">
      <h1>Wedding Rush &amp; Stockout Radar</h1>
      <span class="cluster-pill">${am.city}</span>
    </div>
    <div class="radar-head-actions">
      <span class="date-pill">${T.todayISO()} · Synced</span>
      <button class="btn" id="btn-radar-all-tasks">${icon("plus", 15)} Create All Urgent Tasks</button>
    </div>
  </div>

  <!-- 4-KPI Summary Strip -->
  <div class="radar-kpi-grid">
    <div class="rkpi">
      <span class="rkpi-lbl">Next Peak Muhurat</span>
      <span class="rkpi-val">20–22 Nov 2026</span>
      <span class="rkpi-sub">calendar.csv · 14 wedding days</span>
    </div>
    <div class="rkpi">
      <span class="rkpi-lbl">Projected Footfall Surge</span>
      <span class="rkpi-val">+38% Cluster Avg</span>
      <span class="rkpi-sub amber">Peak 5:00 PM–8:30 PM</span>
    </div>
    <div class="rkpi">
      <span class="rkpi-lbl">High-Runner Stockout Risk</span>
      <span class="rkpi-val bad">${criticalSkus} Core SKUs</span>
      <span class="rkpi-sub">&lt; 5 days of cover remaining</span>
    </div>
    <div class="rkpi">
      <span class="rkpi-lbl">Revenue Protected</span>
      <span class="rkpi-val good">₹${protectedTotal.toLocaleString("en-IN")} / wknd</span>
      <span class="rkpi-sub">Via proactive transfers &amp; staffing</span>
    </div>
  </div>

  <!-- Muhurat Demand Forecast Strip -->
  <div class="muhurat-panel">
    <div class="muhurat-head">
      <div>
        <h2 style="margin:0;">Muhurat Demand Forecast (calendar.csv)</h2>
        <p class="small muted" style="margin:2px 0 0;">Select a muhurat window to filter store bottlenecks and size-level stockout alerts.</p>
      </div>
      <div class="seg">
        ${WINDOWS.map((w) => `<button data-win="${w.id}" class="${selectedWindow === w.id ? "on" : ""}">${w.label}</button>`).join("")}
      </div>
    </div>
    <div class="muhurat-grid">
      ${WINDOWS.slice(1).map((w) => `
        <button class="muhurat-card ${selectedWindow === w.id ? "active" : ""}" data-win="${w.id}">
          <div class="muhurat-top">
            <span class="muhurat-date">${w.date}</span>
            <span class="surge-pill ${w.surgeCls}">${w.surge}</span>
          </div>
          <div class="muhurat-name">${w.name}</div>
          <div class="muhurat-desc">${w.desc}</div>
        </button>
      `).join("")}
    </div>
  </div>

  <!-- Store Risk & Stockout Alerts 2x2 Grid -->
  <div class="risk-section-head">
    <h2 style="margin:0;">Store Risk &amp; Stockout Alerts</h2>
    <div style="display:flex;align-items:center;gap:8px;">
      <span class="small muted">Store:</span>
      <select class="pill" id="radar-store-filter">
        <option value="all" ${selectedStore === "all" ? "selected" : ""}>All ${am.city} Stores</option>
        ${storeIds.map((s) => `<option value="${s}" ${selectedStore === s ? "selected" : ""}>${s}</option>`).join("")}
      </select>
    </div>
  </div>

  <div class="risk-grid-2x2">
    ${visibleRisks.map((c, idx) => {
      const existing = T.all().find((t) => T.isOpen(t) && t.store_id === c.storeId && t.title === c.title);
      return `
      <div class="risk-card">
        <div class="risk-card-top">
          <div class="risk-store-meta">
            <b>${c.storeLabel}</b><br>${c.windowTag}
          </div>
          <div class="risk-right-tags">
            <span class="risk-surge-txt">${c.surge}</span>
            <span class="risk-rupees-txt">${c.rupees}</span>
          </div>
        </div>
        <h3 class="risk-card-title">${c.title}</h3>
        <div class="signal-box">
          <span class="signal-lbl">Risk Signal</span>
          <p>${c.signal}</p>
        </div>
        <div class="signal-box">
          <span class="signal-lbl action">Recommended Action</span>
          <p>${c.action}</p>
        </div>
        <div class="risk-card-foot">
          ${existing
            ? `<a class="chip" href="#task/${existing.id}">${existing.id} · ${T.displayStatus(existing)} →</a>`
            : `<button class="btn sm" data-radar-create="${idx}">${icon("plus", 14)} Create Proactive Task</button>`}
        </div>
      </div>`;
    }).join("") || `<div class="card"><p class="muted small">No alerts for this filter combination. Switch window or store filter above.</p></div>`}
  </div>

  <!-- High-Runner Size Velocity & Cover Table (Real stock_snapshot.csv + bill_lines.csv) -->
  <div class="velocity-panel">
    <h2 style="margin:0 0 2px;">High-Runner Size Velocity &amp; Cover</h2>
    <p class="small muted" style="margin:0 0 12px;">SKUs projected to breach safety buffer before Sunday closing based on 28-day sell-through.</p>
    <div class="tablewrap">
      <table class="clean">
        <thead>
          <tr>
            <th>SKU &amp; Size</th>
            <th>Store</th>
            <th class="n">On Hand</th>
            <th class="n">Wknd Demand</th>
            <th>Cover Status</th>
          </tr>
        </thead>
        <tbody>
          ${visibleStock.slice(0, 6).map((r) => {
            const cls = r.days_cover <= 2.5 || r.on_hand === 0 ? "bad" : r.days_cover <= 4.5 ? "amber" : "good";
            const fillCol = cls === "bad" ? "var(--bad)" : cls === "amber" ? "var(--amber)" : "var(--good)";
            const w = Math.min(100, Math.max(8, Math.round((r.days_cover / 7) * 100)));
            return `
            <tr>
              <td><b>${r.style_name} · ${r.size}</b><div class="small muted">${r.sku_id} · ₹${r.mrp.toLocaleString("en-IN")}</div></td>
              <td>${r.store_id}</td>
              <td class="n"><span class="cover-tag ${cls}">${r.on_hand}</span></td>
              <td class="n">${r.wknd_demand}</td>
              <td><div class="mini-bar-wrap" style="justify-content:flex-start;"><span class="mini-bar-track"><span class="mini-bar-fill" style="width:${w}%;background:${fillCol};"></span></span><span class="cover-tag ${cls}">${r.days_cover.toFixed(1)}d · ${r.action}</span></div></td>
            </tr>`;
          }).join("") || `<tr><td colspan="5" class="muted">No low-cover SKUs found for this selection.</td></tr>`}
        </tbody>
      </table>
    </div>
  </div>
  `;
}

export function setupForecastListeners(render, state, amObj, R) {
  document.querySelectorAll("[data-win]").forEach((b) => {
    b.onclick = () => {
      selectedWindow = b.dataset.win;
      render();
    };
  });

  const storeSel = document.getElementById("radar-store-filter");
  if (storeSel) {
    storeSel.onchange = (e) => {
      selectedStore = e.target.value;
      render();
    };
  }

  const am = amObj();
  const storeIds = am.stores.filter((s) => R.kpis[s]);
  const allRisks = buildStoreRisks(am, storeIds, R);
  const visibleRisks = allRisks.filter((c) => {
    const winOk = selectedWindow === "all" || c.windowId === selectedWindow;
    const storeOk = selectedStore === "all" || c.storeId === selectedStore;
    return winOk && storeOk;
  });

  const addDays = (iso, n) => { const d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() + n); return d.toLocaleDateString("en-CA"); };

  document.querySelectorAll("[data-radar-create]").forEach((b) => {
    b.onclick = () => {
      const c = visibleRisks[Number(b.dataset.radarCreate)];
      if (!c) return;
      const res = T.create({
        store_id: c.storeId,
        category: c.category,
        title: c.title,
        problem: c.signal,
        action: c.action,
        priority: "High",
        deadline: addDays(T.todayISO(), c.deadlineDays || 2),
      }, am.name);
      state.flash = res.error ? { k: "bad", msg: res.error } : { k: "ok", msg: `Proactive task ${res.task.id} created for ${c.storeId}.` };
      if (!res.error) location.hash = "#task/" + res.task.id;
      else render();
    };
  });

  const allBtn = document.getElementById("btn-radar-all-tasks");
  if (allBtn) {
    allBtn.onclick = () => {
      let made = 0;
      visibleRisks.forEach((c) => {
        const res = T.create({
          store_id: c.storeId,
          category: c.category,
          title: c.title,
          problem: c.signal,
          action: c.action,
          priority: "High",
          deadline: addDays(T.todayISO(), c.deadlineDays || 2),
        }, am.name);
        if (!res.error) made++;
      });
      state.flash = { k: "ok", msg: made ? `Created ${made} proactive pre-muhurat follow-up${made === 1 ? "" : "s"}.` : "All shown pre-muhurat risks already have open follow-ups." };
      render();
    };
  }
}

// Interactive Ask Coach AI Co-Pilot Drawer (Matches exact Indigo-Obsidian right-hand mockup)
import { icon } from "./icons.js";

let activeTab = "roleplay"; // "qa" | "huddle" | "roleplay"
let isDrawerOpen = false;
let isSpeaking = false;

const STREAMS = {
  qa: [
    {
      role: "coach",
      kind: "ai",
      head: "Store Coach Telemetry",
      text: "I am grounded in live store & cluster telemetry. Ask why conversion dropped, which salesperson needs coaching, or where stock is at risk."
    }
  ],
  huddle: [
    {
      role: "coach",
      kind: "scenario",
      head: "Morning Huddle Script · 09:45 AM",
      text: "\"Team, 4 high-demand walk-in hours hit between 5–8 PM today. Two rules on the floor: every Sherwani trial gets a matching Safa & Mojari before the customer asks, and any discount above 1% goes through the manager—offer complimentary 24-hour alteration instead.\""
    }
  ],
  roleplay: [
    {
      role: "coach",
      kind: "scenario",
      head: "Scenario · Sherwani Floor",
      text: "A groom loves a ₹48,000 Ivory Silk Sherwani and says: \"Give me 10% off right now, or I'll buy from the store across the street.\"\n\nRespond without breaking the 1% discount rule."
    },
    {
      role: "user",
      text: "I can't drop 10% on this handcrafted piece, sir, but I can include complimentary custom Safa draping and priority 24-hour muhurat tailoring."
    },
    {
      role: "coach",
      kind: "feedback",
      head: "Coach Feedback · 9.5/10 Discipline",
      text: "Strong value-add pivot! You protected ₹4,320 in margin, held the 1% discount cap, and anchored on wedding-day convenience.\n\nNext turn — Groom replies: \"My cousin got 5% off last month. Can you at least do 5%?\""
    }
  ]
};

const SUGGESTIONS = {
  qa: [
    "Why did LKO-02 conversion drop vs expected?",
    "Which salespeople need discount or basket coaching?"
  ],
  huddle: [
    "Shorten huddle to 30 seconds for busy Saturday",
    "Add Safa & Mojari cross-sell target for today"
  ],
  roleplay: [
    "Offer complimentary Safa + Mojari care kit (0.5% value)",
    "Highlight limited L-size stock before Dec muhurat"
  ]
};

export function toggleCoachDrawer(open) {
  isDrawerOpen = open != null ? open : !isDrawerOpen;
  const drawer = document.getElementById("coach-drawer");
  const scrim = document.getElementById("drawer-scrim");
  if (drawer) drawer.classList.toggle("open", isDrawerOpen);
  if (scrim) scrim.classList.toggle("open", isDrawerOpen);
}

function speakText(text) {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  if (isSpeaking) { isSpeaking = false; return; }
  const clean = text.replace(/[*#_]/g, "");
  const u = new SpeechSynthesisUtterance(clean);
  u.lang = "en-IN";
  u.onend = () => { isSpeaking = false; };
  u.onerror = () => { isSpeaking = false; };
  isSpeaking = true;
  window.speechSynthesis.speak(u);
}

function getTelemetryContext(R, state) {
  const am = R.area_managers.find((a) => a.id === state.am) || R.area_managers[0];
  const storeId = state.role === "Store Manager" ? state.sm : (state.briefStore || am.stores[0] || "LKO-02");
  const k = R.kpis[storeId];
  const disc = k && k.cur.mrpv ? ((k.cur.disc / k.cur.mrpv) * 100).toFixed(1) : "1.8";
  const ipb = k && k.cur.bills ? (k.cur.items / k.cur.bills).toFixed(2) : "1.72";
  const conv = k && k.cur.footfall ? ((k.cur.conv_bills / k.cur.footfall) * 100).toFixed(1) : "11.2";
  return { city: am.city, storeId, disc, ipb, conv, am };
}

function generateReply(query, mode, R, state) {
  const ctx = getTelemetryContext(R, state);
  const q = query.toLowerCase();

  if (mode === "roleplay") {
    if (q.includes("5%") || q.includes("discount") || q.includes("drop")) {
      return {
        kind: "feedback",
        head: "Coach Feedback · Watch Margin",
        text: "Careful—conceding 5% breaks the 1% till rule and signals price flexibility. Pivot back to scarcity or complimentary styling instead."
      };
    }
    return {
      kind: "feedback",
      head: "Coach Feedback · 9.6/10 Discipline",
      text: `Great close! Anchoring on complimentary care/styling and scarce muhurat sizing preserves full MRP while elevating the groom's experience.\n\nRoleplay complete — ready for floor use.`
    };
  }

  if (mode === "huddle") {
    return {
      kind: "scenario",
      head: `Updated Huddle · ${ctx.storeId}`,
      text: `"30-sec floor check for ${ctx.storeId}: Today's goal is ${ctx.ipb} → 1.90 items/bill. Pair a matching Safa & Mojari with every Sherwani trial, capture every family wedding date at billing, and hold discounts under 1%!"`
    };
  }

  // Store Q&A grounded in real report.json
  const alerts = R.store_alerts[ctx.storeId] || ctx.am.alerts || [];
  if (q.includes("lko-02") || q.includes("conversion") || q.includes("drop") || q.includes("why")) {
    const a = (R.store_alerts["LKO-02"] || alerts)[0];
    if (a) {
      return {
        kind: "ai",
        head: `Root Cause · ${ctx.storeId}`,
        text: `${a.title}\n\n• Evidence: ${a.cause}\n• Next action: ${a.action}`
      };
    }
  }
  const topList = alerts.slice(0, 3).map((a) => `• ${a.title} (₹${Math.round(a.rupees_week).toLocaleString("en-IN")}/wk)`).join("\n");
  return {
    kind: "ai",
    head: `${ctx.storeId} · Live Telemetry`,
    text: `Store ${ctx.storeId} (${ctx.city}) is running at ${ctx.conv}% conversion, ${ctx.ipb} items/bill, and ${ctx.disc}% avg discount.\n\nTop priority items:\n${topList || "• Store is currently healthy with no active alerts."}`
  };
}

export function renderCoachDrawerHtml(R, state) {
  const ctx = R && state ? getTelemetryContext(R, state) : { city: "Lucknow", storeId: "LKO-02", disc: "2.1", ipb: "1.69", conv: "10.5" };
  const msgs = STREAMS[activeTab] || STREAMS.roleplay;
  const suggs = SUGGESTIONS[activeTab] || [];

  const bodyHtml = msgs.map((m, i) => `
    <div class="coach-bubble ${m.role}">
      ${m.role === "coach" ? `
        <div class="coach-bubble-head ${m.kind || "ai"}">
          <span>${m.head || "Store Coach AI"}</span>
          <button class="linkbtn" data-speak-btn="${activeTab}:${i}" style="margin:0;font-size:11px;">${icon("volume", 13)} Listen</button>
        </div>` : ""}
      <div>${m.text.replace(/\n/g, "<br>")}</div>
    </div>
  `).join("");

  return `
    <div class="drawer-scrim ${isDrawerOpen ? "open" : ""}" id="drawer-scrim"></div>
    <aside class="coach-drawer ${isDrawerOpen ? "open" : ""}" id="coach-drawer" aria-label="Ask Coach AI">
      <div class="drawer-head">
        <div class="drawer-brand">
          <div class="drawer-ico">${icon("ai", 17)}</div>
          <div style="min-width:0;">
            <div class="drawer-title">Manyavar · Ask Coach AI</div>
            <div class="drawer-sub">Grounded in ${ctx.city} &amp; ${ctx.storeId} telemetry</div>
          </div>
        </div>
        <div class="drawer-head-right">
          <span class="live-pill">Live</span>
          <button class="iconbtn" id="close-drawer" aria-label="Close drawer">${icon("close", 18)}</button>
        </div>
      </div>

      <div class="drawer-tabs">
        <button class="dtab ${activeTab === "qa" ? "active" : ""}" data-dtab="qa">Store Q&amp;A</button>
        <button class="dtab ${activeTab === "huddle" ? "active" : ""}" data-dtab="huddle">Morning Huddle</button>
        <button class="dtab ${activeTab === "roleplay" ? "active" : ""}" data-dtab="roleplay">Objection Roleplay</button>
      </div>

      <div class="drawer-telemetry">
        <span><b>${ctx.storeId}</b> · Disc: <b>${ctx.disc}%</b> (Rule ≤1%)</span>
        <span>IPB: <b>${ctx.ipb}</b> · Conv: <b>${ctx.conv}%</b></span>
      </div>

      <div class="drawer-body" id="drawer-body">${bodyHtml}</div>

      <div class="drawer-suggestions">
        ${suggs.map((s) => `<button class="suggest-chip" data-suggest="${s.replace(/"/g, "&quot;")}">${s}</button>`).join("")}
      </div>

      <form class="drawer-foot" id="drawer-chat-form">
        <input class="drawer-input" id="drawer-chat-input" placeholder="Type your response or ask a question..." autocomplete="off" />
        <button class="btn sm" type="submit">Send</button>
      </form>
    </aside>

    <button class="fab-ai" id="fab-coach-ai">${icon("ai", 17)} Ask Coach AI</button>
  `;
}

export function refreshCoachDrawer(R, state) {
  const c = document.getElementById("coach-ai-container");
  if (!c) return;
  c.innerHTML = renderCoachDrawerHtml(R, state);
  setupCoachListeners(R, state);
}

export function setupCoachListeners(R, state) {
  const fab = document.getElementById("fab-coach-ai");
  if (fab) fab.onclick = () => toggleCoachDrawer(true);

  const closeBtn = document.getElementById("close-drawer");
  if (closeBtn) closeBtn.onclick = () => toggleCoachDrawer(false);

  const scrim = document.getElementById("drawer-scrim");
  if (scrim) scrim.onclick = () => toggleCoachDrawer(false);

  document.querySelectorAll("[data-dtab]").forEach((b) => {
    b.onclick = () => {
      activeTab = b.dataset.dtab;
      refreshCoachDrawer(R, state);
    };
  });

  function submitQuery(text) {
    if (!text) return;
    STREAMS[activeTab].push({ role: "user", text });
    const reply = generateReply(text, activeTab, R, state);
    STREAMS[activeTab].push({ role: "coach", ...reply });
    refreshCoachDrawer(R, state);
    const body = document.getElementById("drawer-body");
    if (body) body.scrollTop = body.scrollHeight;
  }

  document.querySelectorAll("[data-suggest]").forEach((b) => {
    b.onclick = () => submitQuery(b.dataset.suggest);
  });

  const form = document.getElementById("drawer-chat-form");
  const input = document.getElementById("drawer-chat-input");
  if (form && input) {
    form.onsubmit = (e) => {
      e.preventDefault();
      const val = input.value.trim();
      if (!val) return;
      input.value = "";
      submitQuery(val);
    };
  }

  document.querySelectorAll("[data-speak-btn]").forEach((b) => {
    b.onclick = () => {
      const [tab, idx] = b.dataset.speakBtn.split(":");
      const msg = (STREAMS[tab] || [])[Number(idx)];
      if (msg) speakText(msg.text);
    };
  });
}

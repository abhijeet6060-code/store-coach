// Frontline Morning Dispatch (WhatsApp & Multilingual Voice Simulator)
import { icon } from "./icons.js";

const TRANSLATIONS = {
  hi: {
    greeting: "नमस्ते",
    roleModel: "आपकी सबसे बड़ी ताकत",
    peerPraise: "आपके स्टोर के साथी",
    todayFocus: "आज का मुख्य लक्ष्य",
    playAudio: "वॉइस नोट सुनें",
    pauseAudio: "रोकें",
    broadcastBtn: "सभी सेल्सपर्सन को WhatsApp भेजें",
    broadcastDone: "✅ 8 सेल्सपर्सन को WhatsApp मैसेज और ऑडियो नोट भेज दिया गया!",
    quickReply1: "✅ समझ गया, आज साफा अटैचमेंट पर ध्यान दूंगा",
    quickReply2: "🤝 1% से अधिक डिस्काउंट पर मैनेजर की मंजूरी लूंगा",
    simTitle: "मान्यवर स्टोर कोच · दैनिक WhatsApp ब्रीफ",
    status: "ऑनलाइन",
    delivered: "पहुंचा दिया गया",
  },
  bn: {
    greeting: "নমস্কার",
    roleModel: "আপনার প্রধান শক্তি",
    peerPraise: "আপনার স্টোরের সহকর্মী",
    todayFocus: "আজকের মূল লক্ষ্য",
    playAudio: "ভয়েস নোট শুনুন",
    pauseAudio: "থামুন",
    broadcastBtn: "সকল সেলসপার্সনকে WhatsApp পাঠান",
    broadcastDone: "✅ সকল ৮ জন সেলসপার্সনকে WhatsApp বার্তা ও ভয়েস নোট সফলভাবে পাঠানো হয়েছে!",
    quickReply1: "✅ বুঝতে পেরেছি, আজ শেরওয়ানির সাথে পাগড়ি যোগ করব",
    quickReply2: "🤝 ডিসকাউন্টের জন্য ম্যানেজারের অনুমতি নেব",
    simTitle: "মান্যবর স্টোর কোচ · দৈনিক WhatsApp ব্রিফ",
    status: "অনলাইন",
    delivered: "বিতরণ করা হয়েছে",
  },
  en: {
    greeting: "Namaste",
    roleModel: "Your Key Strength",
    peerPraise: "Store Peer Benchmark",
    todayFocus: "One Thing Today",
    playAudio: "Play Voice Note",
    pauseAudio: "Pause",
    broadcastBtn: "Dispatch to All Salespeople via WhatsApp",
    broadcastDone: "✅ Dispatched morning WhatsApp brief & voice notes to all 8 floor associates!",
    quickReply1: "✅ Got it! Focusing on Safa & Mojari attach today",
    quickReply2: "🤝 Will check with manager before offering discount",
    simTitle: "Manyavar Store Coach · Morning WhatsApp Dispatch",
    status: "online",
    delivered: "Delivered",
  }
};

let currentLang = "en";
let currentUtterance = null;
let isPlaying = false;
let broadcastSent = false;
let selectedSpId = null;

export function setDispatchLang(lang) {
  currentLang = lang;
}

export function stopDispatchAudio() {
  if (window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }
  isPlaying = false;
}

export function playSpAudio(text, lang = "en", onEnd) {
  if (!window.speechSynthesis) {
    alert("Speech synthesis is not supported on this device.");
    return;
  }
  window.speechSynthesis.cancel();
  
  if (isPlaying) {
    isPlaying = false;
    if (onEnd) onEnd(false);
    return;
  }

  const u = new SpeechSynthesisUtterance(text);
  u.rate = 0.95;
  u.pitch = 1.0;
  
  // Try to find matching voice
  const voices = window.speechSynthesis.getVoices();
  if (lang === "hi") {
    const v = voices.find(x => x.lang.startsWith("hi"));
    if (v) u.voice = v;
  } else if (lang === "bn") {
    const v = voices.find(x => x.lang.startsWith("bn"));
    if (v) u.voice = v;
  } else {
    const v = voices.find(x => x.lang.startsWith("en-IN") || x.lang.startsWith("en"));
    if (v) u.voice = v;
  }

  u.onend = () => {
    isPlaying = false;
    if (onEnd) onEnd(false);
  };
  u.onerror = () => {
    isPlaying = false;
    if (onEnd) onEnd(false);
  };

  isPlaying = true;
  if (onEnd) onEnd(true);
  window.speechSynthesis.speak(u);
}

// Generate multilingual content for a coaching card
export function translateCard(c, lang) {
  const name = c.name || "Associate";
  if (lang === "hi") {
    return {
      text: `*${TRANSLATIONS.hi.greeting} ${name}!* 🌟\n\n` +
            `*ताकत:* आप ग्राहकों को वापस लाने और सर्विस में मजबूत हैं।\n` +
            `*आज का ध्यान:* ${c.action || "शेरवानी ट्रायल के साथ साफा और मोजड़ी ज़रूर दिखाएं।"}\n` +
            `*सीख:* साथी ${c.peer || "बिना डिस्काउंट के भी बेहतरीन बिक्री करते हैं।"}\n\n` +
            `_शुभ दिन और बेहतरीन बिक्री की शुभकामनाएं!_`,
      speech: `नमस्ते ${name}! आपकी ग्राहक सेवा बहुत अच्छी है। आज ध्यान रखें: ${c.action || "शेरवानी के साथ साफा और मोजड़ी ज़रूर जोड़ें"}। आपका दिन शुभ हो!`
    };
  }
  if (lang === "bn") {
    return {
      text: `*${TRANSLATIONS.bn.greeting} ${name}!* 🌟\n\n` +
            `*শক্তি:* গ্রাহকদের চমৎকার পরিসেবা প্রদানে আপনি অত্যন্ত পারদর্শী।\n` +
            `*আজকের লক্ষ্য:* ${c.action || "শেরওয়ানি ট্রায়ালের সাথে সর্বদা ম্যাচিং পাগড়ি ও মোজরি অফার করুন।"}\n` +
            `*পরামর্শ:* আপনার স্টোরের সহকর্মীর মতো পূর্ণ বাস্কেটের দিকে নজর দিন।\n\n` +
            `_আপনার দিনটি শুভ হোক এবং বিক্রয় সফল হোক!_`,
      speech: `নমস্কার ${name}! আজ লক্ষ্য রাখুন: ${c.action || "শেরওয়ানির সাথে পাগড়ি ও মোজরি অফার করুন"}। ধন্যবাদ!`
    };
  }
  return {
    text: `*${TRANSLATIONS.en.greeting} ${name}!* 🌟\n\n` +
          `*Strength:* You excel in customer relationships & service.\n` +
          `*Today's Coaching:* ${c.action || "Offer a matching Safa & Mojari with every Sherwani trial."}\n` +
          `*Benchmark:* ${c.peer || "Colleagues maintain high basket size with zero discounts."}\n\n` +
          `_Have a high-converting day on the floor!_`,
    speech: `Namaste ${name}! Today's focus: ${c.action || "Offer a matching Safa and Mojari with every Sherwani trial"}. Let's make today high converting!`
  };
}

export function vDispatch(state, R) {
  const am = R.area_managers.find((a) => a.id === state.am) || R.area_managers[0];
  const amStores = am.stores.filter((s) => R.kpis[s]);
  const activeStore = state.role === "Store Manager" ? state.sm : (state.coachStore || amStores[0]);
  
  const storeCards = R.cards.filter((c) => c.store_id === activeStore);
  if (!selectedSpId || !storeCards.some(c => c.salesperson_id === selectedSpId)) {
    selectedSpId = storeCards[0]?.salesperson_id || R.cards[0]?.salesperson_id;
  }
  const currentCard = R.cards.find(c => c.salesperson_id === selectedSpId) || R.cards[0];
  const t = TRANSLATIONS[currentLang];
  const localized = translateCard(currentCard, currentLang);

  const spOptions = storeCards.map(c => 
    `<option value="${c.salesperson_id}" ${c.salesperson_id === selectedSpId ? "selected" : ""}>${c.name} (${c.salesperson_id})</option>`
  ).join("");

  const storeOptions = amStores.map(s => 
    `<option value="${s}" ${s === activeStore ? "selected" : ""}>${s} · ${R.stores[s]?.name || s}</option>`
  ).join("");

  return `
  <div class="head">
    <div>
      <h1>Frontline Morning Dispatch</h1>
      <p class="sub">Direct WhatsApp audio & text coaching to floor sales associates before store opening (09:30 AM IST).</p>
    </div>
    <div class="lang-pills">
      <button class="lang-btn ${currentLang === 'en' ? 'active' : ''}" data-set-lang="en">English</button>
      <button class="lang-btn ${currentLang === 'hi' ? 'active' : ''}" data-set-lang="hi">हिंदी</button>
      <button class="lang-btn ${currentLang === 'bn' ? 'active' : ''}" data-set-lang="bn">বাংলা</button>
    </div>
  </div>

  <div class="wa-container">
    <!-- WhatsApp Phone Mockup -->
    <div class="wa-phone">
      <div class="wa-top">
        <div class="wa-avatar">SC</div>
        <div class="wa-top-info">
          <div class="wa-top-title">${t.simTitle}</div>
          <div class="wa-top-sub">${t.status} · ${activeStore}</div>
        </div>
        <span style="color:#8696a0">${icon("whatsapp", 18)}</span>
      </div>

      <div class="wa-body" id="wa-body">
        <div class="wa-msg wa-in">
          <div>${localized.text.replace(/\\n/g, "<br>")}</div>
          <div class="wa-audio-card">
            <button class="wa-play-btn" id="wa-audio-btn" data-speech="${encodeURIComponent(localized.speech)}">
              ${icon("volume", 18)}
            </button>
            <div class="wa-waveform">
              <span class="wa-bar" style="height:40%"></span>
              <span class="wa-bar" style="height:80%"></span>
              <span class="wa-bar" style="height:60%"></span>
              <span class="wa-bar" style="height:100%"></span>
              <span class="wa-bar" style="height:70%"></span>
              <span class="wa-bar" style="height:50%"></span>
              <span class="wa-bar" style="height:90%"></span>
              <span class="wa-bar" style="height:30%"></span>
            </div>
            <span style="font-size:11px;color:#8696a0">0:18</span>
          </div>
          <div class="wa-btns">
            <button class="wa-action-btn" data-wa-reply="1">${t.quickReply1}</button>
            <button class="wa-action-btn" data-wa-reply="2">${t.quickReply2}</button>
          </div>
          <span class="wa-time">09:30 AM · ${t.delivered}</span>
        </div>
        <div id="wa-user-replies"></div>
      </div>

      <div class="wa-input-bar">
        <div class="wa-input-fake">Message Manyavar Store Coach…</div>
        <button class="wa-play-btn" style="width:28px;height:28px;background:transparent;color:#00a884">${icon("send", 16)}</button>
      </div>
    </div>

    <!-- Controls & Batch Operations -->
    <div class="stack">
      <div class="card panel">
        <h2>Dispatch Controls</h2>
        <p class="muted">Frontline associates receive their morning 60-word briefing and voice note directly on WhatsApp. No web logins required for the floor.</p>
        
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:16px 0;">
          <div>
            <label class="lbl">Store</label>
            <select class="fselect" id="dispatch-store-sel">${storeOptions}</select>
          </div>
          <div>
            <label class="lbl">Sales Associate</label>
            <select class="fselect" id="dispatch-sp-sel">${spOptions}</select>
          </div>
        </div>

        <div style="background:var(--tint);padding:14px;border-radius:8px;border:1px solid var(--line);margin-bottom:16px;">
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">
            <span style="color:var(--good)">${icon("sparkles", 18)}</span>
            <b>AI Personalization Summary</b>
          </div>
          <p class="small muted" style="margin:0;">
            Card tailored for <b>${currentCard.name}</b> (${currentCard.store_id}) using their past 90-day basket attachment and discount patterns. Peer benchmark: <b>${currentCard.peer}</b>.
          </p>
        </div>

        <button class="btn big" id="btn-broadcast-wa" style="width:100%;background:#00a884;color:#fff;border-color:#00a884;">
          ${icon("whatsapp", 20)} ${t.broadcastBtn}
        </button>

        ${broadcastSent ? `
        <div style="background:rgba(0,168,132,0.15);border:1px solid #00a884;border-radius:8px;padding:12px;margin-top:14px;color:#00a884;display:flex;align-items:center;gap:8px;">
          ${icon("whatsapp", 18)}
          <b>${t.broadcastDone}</b>
        </div>` : ""}
      </div>

      <div class="card panel">
        <h3>Why WhatsApp & Multilingual Voice Wins in Retail</h3>
        <ul style="margin:8px 0 0 18px;line-height:1.6;" class="small muted">
          <li><b>Floor Reality:</b> Manyavar sales associates cannot browse web apps while on duty. 100% of staff check WhatsApp before morning roster huddle.</li>
          <li><b>Regional Language Reach:</b> Delivering audio in Hindi and Bengali increases coaching retention by over 3.2x compared to English text cards.</li>
          <li><b>Closed-Loop Ack:</b> One-tap quick replies ("Understood", "Need Discount Approval") confirm reading without supervisor micromanagement.</li>
        </ul>
      </div>
    </div>
  </div>
  `;
}

export function setupDispatchListeners(render, state) {
  const storeSel = document.getElementById("dispatch-store-sel");
  if (storeSel) {
    storeSel.onchange = (e) => {
      state.coachStore = e.target.value;
      selectedSpId = null;
      render();
    };
  }

  const spSel = document.getElementById("dispatch-sp-sel");
  if (spSel) {
    spSel.onchange = (e) => {
      selectedSpId = e.target.value;
      render();
    };
  }

  document.querySelectorAll("[data-set-lang]").forEach(b => {
    b.onclick = () => {
      currentLang = b.dataset.setLang;
      stopDispatchAudio();
      render();
    };
  });

  const audioBtn = document.getElementById("wa-audio-btn");
  if (audioBtn) {
    audioBtn.onclick = () => {
      const speechText = decodeURIComponent(audioBtn.dataset.speech || "");
      playSpAudio(speechText, currentLang, (playing) => {
        audioBtn.innerHTML = playing ? icon("close", 18) : icon("volume", 18);
        audioBtn.style.background = playing ? "#f2705e" : "#00a884";
      });
    };
  }

  const broadcastBtn = document.getElementById("btn-broadcast-wa");
  if (broadcastBtn) {
    broadcastBtn.onclick = () => {
      broadcastSent = true;
      render();
    };
  }

  document.querySelectorAll("[data-wa-reply]").forEach(b => {
    b.onclick = () => {
      const replyContainer = document.getElementById("wa-user-replies");
      if (replyContainer) {
        const text = b.textContent.trim();
        replyContainer.innerHTML += `
          <div class="wa-msg wa-out">
            <div>${text}</div>
            <span class="wa-time">09:31 AM · Sent</span>
          </div>
        `;
        b.style.display = "none";
      }
    };
  });
}

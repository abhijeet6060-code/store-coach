// Voice AI Agent: Store Manager Daily Voice Reporting & Area Manager Store-Wise Voice Digest
import { icon } from "./icons.js";

const DEFAULT_REPORTS = {
  "LKO-02": {
    store_id: "LKO-02",
    manager_name: "Rajesh Verma",
    updated_at: "Today, 05:45 PM",
    audio_text: "LKO-02 Store Update from Manager Rajesh: Wedding trials peaked between 4 and 7 PM with 38 walk-ins. We assigned Sumit to Imran's regular customers; he called 18 of them today and 4 confirmed Sherwani trial appointments for Saturday. Footfall conversion was steady at 11%, but we urgently need maroon Safas in size 40 replenished before the weekend.",
    transcript: "Afternoon wedding trials were heavy. Assigned Sumit to Imran's regular customers; he called 18 clients, 4 booked appointments for Saturday. Need maroon Safa replenishment in size 40.",
    highlights: ["Sumit contacted 18 VIP customers of Imran C. (4 Saturday appointments booked)", "38 afternoon wedding trials handled", "Maroon Safa size 40 stock running low on floor"],
    status: "Attention: Stock & Roster",
    sentiment: "Positive Momentum"
  },
  "LKO-03": {
    store_id: "LKO-03",
    manager_name: "Vikas Saxena",
    updated_at: "Today, 04:30 PM",
    audio_text: "LKO-03 Store Update from Manager Vikas: Basket cross-selling initiative is active on the floor. Rizwan paired Safa and Mojari on 6 Sherwani trials today, lifting his items per bill to 1.76. Team is adhering to the trial room visual kit.",
    transcript: "Basket size improving. Rizwan successfully paired Safa and Mojari on 6 Sherwani trials today. Items per bill reaching 1.76.",
    highlights: ["Rizwan paired accessories on 6 groom trials", "Items per bill up to 1.76 vs 1.69 baseline", "Trial room accessory kit fully deployed"],
    status: "Improving",
    sentiment: "High Energy"
  },
  "LKO-04": {
    store_id: "LKO-04",
    manager_name: "Anil Tripathi",
    updated_at: "Today, 03:15 PM",
    audio_text: "LKO-04 Store Update from Manager Anil: Customer repeat tracking is now enforced at billing. Kunal recorded customer wedding dates for 14 first-time buyers today and enrolled them in our bridal follow-up program.",
    transcript: "Kunal recorded wedding dates for 14 new buyers at checkout to initiate repeat follow-up.",
    highlights: ["14 wedding dates captured at till by Kunal", "Zero unauthorized discount exceptions today", "Customer loyalty retention on track"],
    status: "On Track",
    sentiment: "Steady"
  },
  "LKO-01": {
    store_id: "LKO-01",
    manager_name: "Sunil Mehrotra",
    updated_at: "Today, 02:00 PM",
    audio_text: "LKO-01 Store Update from Manager Sunil: Store is operating smoothly at 13.8% conversion. Morning huddle completed on time. No inventory or staffing flags.",
    transcript: "Smooth operations. Conversion 13.8%. Morning huddle targets on track.",
    highlights: ["Conversion strong at 13.8%", "Full staff present for evening shift", "Display guidelines 100% compliant"],
    status: "Healthy",
    sentiment: "Excellent"
  }
};

let currentStorePlaying = null;
let isAudioDigestPlaying = false;
let currentUtterance = null;
let isRecording = false;
let recognition = null;

function getSavedReports() {
  try {
    const saved = localStorage.getItem("sc_voice_reports");
    return saved ? { ...DEFAULT_REPORTS, ...JSON.parse(saved) } : DEFAULT_REPORTS;
  } catch (e) {
    return DEFAULT_REPORTS;
  }
}

function saveReports(reports) {
  try {
    localStorage.setItem("sc_voice_reports", JSON.stringify(reports));
  } catch (e) {}
}

export function stopVoiceDigest() {
  if (window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }
  isAudioDigestPlaying = false;
  currentStorePlaying = null;
  updateDigestUi();
}

export function playStoreAudio(storeId, onComplete) {
  const reports = getSavedReports();
  const rep = reports[storeId];
  if (!rep || !window.speechSynthesis) return;

  stopVoiceDigest();
  isAudioDigestPlaying = true;
  currentStorePlaying = storeId;
  updateDigestUi();

  const u = new SpeechSynthesisUtterance(rep.audio_text);
  u.rate = 1.0;
  u.pitch = 1.0;
  
  // Choose Indian English voice if available
  const voices = window.speechSynthesis.getVoices();
  const inVoice = voices.find(v => v.lang.startsWith("en-IN") || v.lang.startsWith("en"));
  if (inVoice) u.voice = inVoice;

  u.onend = () => {
    isAudioDigestPlaying = false;
    currentStorePlaying = null;
    updateDigestUi();
    if (onComplete) onComplete();
  };
  u.onerror = () => {
    isAudioDigestPlaying = false;
    currentStorePlaying = null;
    updateDigestUi();
  };

  currentUtterance = u;
  window.speechSynthesis.speak(u);
}

export function playAllStoresSequentially(storeIds) {
  if (isAudioDigestPlaying) {
    stopVoiceDigest();
    return;
  }
  
  let index = 0;
  function next() {
    if (index >= storeIds.length) {
      isAudioDigestPlaying = false;
      currentStorePlaying = null;
      updateDigestUi();
      return;
    }
    const sid = storeIds[index];
    index++;
    playStoreAudio(sid, () => {
      // Pause 0.8s between stores
      setTimeout(next, 800);
    });
  }
  next();
}

function updateDigestUi() {
  document.querySelectorAll("[data-digest-play-all]").forEach(b => {
    b.innerHTML = isAudioDigestPlaying && !currentStorePlaying
      ? `${icon("close", 18)} Pause Digest`
      : `${icon("volume", 18)} ${isAudioDigestPlaying ? 'Pause Voice Digest' : 'Listen to All Stores (Voice AI)'}`;
  });

  document.querySelectorAll("[data-play-store-voice]").forEach(b => {
    const sid = b.dataset.playStoreVoice;
    const isThis = isAudioDigestPlaying && currentStorePlaying === sid;
    b.innerHTML = isThis ? icon("close", 14) : icon("volume", 14);
    b.classList.toggle("playing", isThis);
  });

  const banner = document.getElementById("active-voice-banner");
  if (banner) {
    banner.style.display = isAudioDigestPlaying && currentStorePlaying ? "flex" : "none";
    const storeLabel = document.getElementById("active-voice-store");
    if (storeLabel && currentStorePlaying) storeLabel.textContent = currentStorePlaying;
  }
}

// ----------------- AREA MANAGER VIEW COMPONENT (Compact Visual Strip) -----------------
export function vAreaManagerVoiceDigest(storeIds) {
  const reports = getSavedReports();
  const relevantStores = storeIds.filter(s => reports[s]);

  const pillsHtml = relevantStores.map(sid => {
    const r = reports[sid];
    const dotCol = r.sentiment.includes("Excellent") || r.sentiment.includes("High") ? "var(--good)" : r.sentiment.includes("Positive") ? "var(--blue)" : "var(--amber)";
    return `
      <div class="voice-pill-card">
        <div class="voice-pill-meta">
          <div class="voice-pill-title">
            <span style="width:7px;height:7px;border-radius:50%;background:${dotCol};display:inline-block;flex:none;"></span>
            <span>${sid}</span>
            <span class="small muted" style="font-weight:400;">· ${r.updated_at.replace("Today, ", "")}</span>
          </div>
          <div class="voice-pill-sub" title="${r.transcript.replace(/"/g, "&quot;")}">${r.highlights[0] || r.transcript}</div>
        </div>
        <button class="btn sm ghost" data-play-store-voice="${sid}" aria-label="Listen to ${sid}" title="Listen to ${sid}">
          ${icon("volume", 14)}
        </button>
      </div>
    `;
  }).join("");

  return `
    <div class="voice-strip">
      <div class="voice-strip-head">
        <div style="display:flex;align-items:center;gap:10px;">
          <span style="color:var(--accent2);display:inline-flex;">${icon("volume", 20)}</span>
          <div>
            <b style="font-size:.95rem;">Driving Mode · Store-Wise Voice Briefing</b>
            <div class="small muted">Hands-free 20-sec floor check-ins from store managers</div>
          </div>
        </div>
        <button class="btn sm" data-digest-play-all>
          ${icon("volume", 15)} Listen to All Stores
        </button>
      </div>

      <div id="active-voice-banner" style="display:none;background:var(--bg2);border:1px solid var(--line);border-radius:8px;padding:7px 12px;margin-top:10px;align-items:center;gap:10px;">
        <span style="color:var(--good);">●</span>
        <span class="small"><b>Speaking:</b> Field update for <b id="active-voice-store">LKO-02</b></span>
        <button class="linkbtn small" onclick="window.speechSynthesis.cancel()" style="margin:0 0 0 auto;color:var(--bad);">Stop</button>
      </div>

      <div class="voice-pills-grid">
        ${pillsHtml}
      </div>
    </div>
  `;
}

// ----------------- STORE MANAGER VOICE REPORT COMPONENT -----------------
export function vStoreManagerVoiceReport(storeId) {
  const reports = getSavedReports();
  const current = reports[storeId] || {
    store_id: storeId,
    manager_name: "Store Manager",
    updated_at: "Not reported today",
    transcript: "No voice report filed yet today. Tap the microphone below to submit hands-free check-in.",
    highlights: [],
    sentiment: "Pending"
  };

  return `
    <div class="voice-strip" style="border-left-color:var(--good);">
      <div class="voice-strip-head">
        <div style="display:flex;align-items:center;gap:10px;">
          <span style="color:var(--good);display:inline-flex;">${icon("volume", 20)}</span>
          <div>
            <b style="font-size:.95rem;">Daily Voice Field Check-In</b>
            <div class="small muted">Speak 20 seconds instead of typing. Auto-transcribed for your Area Manager.</div>
          </div>
        </div>
        <span class="live-pill">${current.sentiment}</span>
      </div>

      <div style="background:var(--bg2);border-radius:8px;padding:10px 12px;margin:10px 0;border:1px solid var(--line);">
        <div class="small muted" style="margin-bottom:4px;">Latest · <b>${current.updated_at}</b></div>
        <p style="margin:0;font-size:.86rem;color:var(--ink2);">${current.transcript}</p>
        ${current.highlights.length ? `
          <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;">
            ${current.highlights.map(h => `<span class="small" style="background:var(--tint);border:1px solid var(--line);padding:2px 8px;border-radius:5px;color:var(--ink2);font-size:.74rem;">✓ ${h}</span>`).join("")}
          </div>
        ` : ""}
      </div>

      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <button class="btn sm" id="btn-record-voice" data-store="${storeId}" style="background:var(--good);color:#090b0f;">
          ${icon("volume", 15)} <span id="record-btn-text">Tap to Speak Report</span>
        </button>
        <button class="btn sm ghost" id="btn-sample-voice" data-store="${storeId}">
          ${icon("sparkles", 14)} Use Sample Voice Note
        </button>
        <span class="small muted" id="voice-record-status"></span>
      </div>
    </div>
  `;
}

// ----------------- LISTENERS -----------------
export function setupVoiceAgentListeners(render, state, amObj) {
  // Area Manager: Play all stores
  document.querySelectorAll("[data-digest-play-all]").forEach(b => {
    b.onclick = () => {
      const am = amObj();
      const storeIds = am ? am.stores : ["LKO-02", "LKO-03", "LKO-04", "LKO-01"];
      playAllStoresSequentially(storeIds);
    };
  });

  // Area Manager: Play individual store
  document.querySelectorAll("[data-play-store-voice]").forEach(b => {
    b.onclick = () => {
      const sid = b.dataset.playStoreVoice;
      if (isAudioDigestPlaying && currentStorePlaying === sid) {
        stopVoiceDigest();
      } else {
        playStoreAudio(sid);
      }
    };
  });

  // Store Manager: Live Voice Recording / Speech Recognition
  const recordBtn = document.getElementById("btn-record-voice");
  if (recordBtn) {
    recordBtn.onclick = () => {
      const sid = recordBtn.dataset.store;
      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;

      if (!SpeechRec) {
        alert("Live microphone speech recognition is not supported in this browser. Using smart demo simulation.");
        applyDemoVoiceReport(sid, render, state);
        return;
      }

      if (isRecording) {
        if (recognition) recognition.stop();
        isRecording = false;
        document.getElementById("record-btn-text").textContent = "Tap to Speak Today's Report";
        return;
      }

      try {
        recognition = new SpeechRec();
        recognition.lang = "en-IN";
        recognition.interimResults = false;
        
        recognition.onstart = () => {
          isRecording = true;
          const txt = document.getElementById("record-btn-text");
          if (txt) txt.textContent = "Listening... Speak now!";
          const status = document.getElementById("voice-record-status");
          if (status) status.textContent = "🎙️ Listening to your update...";
        };

        recognition.onresult = (event) => {
          const spoken = event.results[0][0].transcript;
          handleSpokenReport(sid, spoken, render, state);
        };

        recognition.onerror = () => {
          isRecording = false;
          applyDemoVoiceReport(sid, render, state);
        };

        recognition.onend = () => {
          isRecording = false;
          const txt = document.getElementById("record-btn-text");
          if (txt) txt.textContent = "Tap to Speak Today's Report";
        };

        recognition.start();
      } catch (err) {
        applyDemoVoiceReport(sid, render, state);
      }
    };
  }

  // Store Manager: Demo simulation button
  const sampleBtn = document.getElementById("btn-sample-voice");
  if (sampleBtn) {
    sampleBtn.onclick = () => {
      const sid = sampleBtn.dataset.store;
      applyDemoVoiceReport(sid, render, state);
    };
  }
}

function handleSpokenReport(sid, spokenText, render, state) {
  const reports = getSavedReports();
  const timeStr = "Today, " + new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
  
  reports[sid] = {
    store_id: sid,
    manager_name: "Store Manager",
    updated_at: timeStr,
    audio_text: `${sid} Store Update from Manager: ${spokenText}`,
    transcript: spokenText,
    highlights: ["Spoken Voice Check-in Recorded", "Transcribed automatically by Voice AI", "Available in Area Manager digest"],
    status: "Updated",
    sentiment: "Live Recorded"
  };

  saveReports(reports);
  state.flash = { k: "ok", msg: `Voice report recorded & analyzed for ${sid}. Area Manager can now listen to it!` };
  render();
}

function applyDemoVoiceReport(sid, render, state) {
  const sampleUpdates = {
    "LKO-02": "Evening wedding trials reached 45 walk-ins. Sumit called 22 customers of Imran; 5 booked trials for Saturday. Footfall was heavy; maroon safas size 40 running out.",
    "LKO-03": "Accessories cross-sell active. Rizwan attached safa on 7 trials. Items per bill reaching 1.78.",
    "LKO-04": "Loyalty registration running at 100%. Captured 16 wedding dates at billing counter.",
    "LKO-01": "Conversion steady at 14.1%. Full staff on floor, no operational delays."
  };

  const text = sampleUpdates[sid] || `Floor operations running smoothly. Customer footfall on track for ${sid}.`;
  handleSpokenReport(sid, text, render, state);
}

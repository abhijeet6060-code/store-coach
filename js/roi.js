// Visual & Compact Executive ROI & Leakage Impact Model
import { icon } from "./icons.js";

let recoveryRate = 60;

export function vRoiCalculator(clusterWeeklyLoss = 130000) {
  const clusterAnnual = clusterWeeklyLoss * 52;
  const nationalAnnualTotal = 405000000; // ₹40.5 Cr across 600+ stores
  const recoveredAmount = nationalAnnualTotal * (recoveryRate / 100);

  const formatCr = (num) => "₹" + (num / 10000000).toFixed(1) + " Cr";
  const formatLakh = (num) => "₹" + (num / 100000).toFixed(1) + " L";

  return `
  <div class="roi-box">
    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;">
      <div>
        <span class="badge" style="font-size:.7rem;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--accent2);">Nationwide ROI Model · 600+ Stores</span>
        <h2 style="margin:2px 0 0;">Annual Profit Lift Potential</h2>
      </div>
      <div style="display:flex;align-items:baseline;gap:16px;">
        <div style="text-align:right;">
          <span class="small muted" style="display:block;">Cluster Annualized</span>
          <b style="font-size:1.05rem;color:var(--ink2);">${formatLakh(clusterAnnual)}/yr</b>
        </div>
        <div style="text-align:right;">
          <span class="small muted" style="display:block;">National Lift (${recoveryRate}%)</span>
          <b style="font-size:1.45rem;color:var(--good);" id="roi-lift-num">${formatCr(recoveredAmount)}</b>
        </div>
      </div>
    </div>

    <!-- Visual Proportional Leakage Bar -->
    <div class="stacked-bar" aria-label="Leakage split by lever">
      <div class="stacked-seg" style="width:45%;background:var(--baskets);" title="Add-on Attachments: ₹18.2 Cr"></div>
      <div class="stacked-seg" style="width:37%;background:var(--bills);" title="Rota & Peak Retention: ₹14.8 Cr"></div>
      <div class="stacked-seg" style="width:18%;background:var(--repeat);" title="Discount Discipline: ₹7.5 Cr"></div>
    </div>
    <div class="stacked-leg">
      <span><i class="stacked-dot" style="background:var(--baskets);"></i> Add-on Attach <b>₹18.2 Cr</b> (45%)</span>
      <span><i class="stacked-dot" style="background:var(--bills);"></i> Rota &amp; Peak Cover <b>₹14.8 Cr</b> (37%)</span>
      <span><i class="stacked-dot" style="background:var(--repeat);"></i> Discount Cap <b>₹7.5 Cr</b> (18%)</span>
    </div>

    <div class="roi-slider-wrap">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:8px;flex-wrap:wrap;">
        <span class="small muted">Execution Recovery Target</span>
        <span class="small" style="font-weight:700;color:var(--accent2);" id="roi-rate-display">${recoveryRate}% → ${formatCr(recoveredAmount)} / yr</span>
      </div>
      <input type="range" id="roi-slider" min="20" max="100" step="5" value="${recoveryRate}" style="width:100%;accent-color:var(--accent);cursor:pointer;" />
    </div>
  </div>
  `;
}

export function setupRoiListeners(render) {
  const slider = document.getElementById("roi-slider");
  if (slider) {
    slider.oninput = (e) => {
      recoveryRate = parseInt(e.target.value, 10);
      const recovered = "₹" + ((405000000 * (recoveryRate / 100)) / 10000000).toFixed(1) + " Cr";
      const display = document.getElementById("roi-rate-display");
      const liftNum = document.getElementById("roi-lift-num");
      if (display) display.textContent = `${recoveryRate}% → ${recovered} / yr`;
      if (liftNum) liftNum.textContent = recovered;
    };
    slider.onchange = () => render();
  }
}

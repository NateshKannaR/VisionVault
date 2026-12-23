"use strict";

// Theme toggle (dark by default, respects saved preference or system setting)
const themeBtn = document.getElementById("theme-toggle");
const themeLabel = document.getElementById("theme-label");
function applyTheme(theme) {
  const next = theme === "light" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  if (themeLabel) themeLabel.textContent = next === "light" ? "Light" : "Dark";
  try { localStorage.setItem("vv-theme", next); } catch {}
}
try {
  const saved = localStorage.getItem("vv-theme");
  applyTheme(saved || (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark"));
} catch {
  applyTheme("dark");
}
if (themeBtn) {
  themeBtn.addEventListener("click", () => {
    applyTheme(document.documentElement.dataset.theme === "light" ? "dark" : "light");
  });
}

// Synthetic, clearly non-production sample texts for the interactive redaction lab
const samples = {
  support: "Help triage this support ticket.\n\nContact: riley@example.test\nPhone: +1 (415) 555-0136\n\nIssue: Cannot access the demo portal.",
  config: "Inspect this demo configuration.\n\nDATABASE_URL=postgres://demo:password@localhost/demo\nOWNER_EMAIL=dev@example.test",
  form: "Validate this sample registration.\n\nEmail: jordan@example.test\nPhone: +1 (415) 555-0136",
  indian: "Verify these synthetic Indian records.\n\nPAN: ABCDE1234F\nIFSC: HDFC0001234\nUPI: sample@okhdfcbank\nTamil digits: ஆதார் ௨௩௪௫ ௬௭௮௯ ௦௧௨௩",
  secrets: "Rotate these synthetic tokens.\n\nOPENROUTER_KEY=" + ["sk", "or", "v1", "a".repeat(48)].join("-") + "\nJWT=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.syntheticSignatureOnly\nIBAN=GB29NWBK60161331926819",
};

const source = document.getElementById("source");
const preview = document.getElementById("preview");
const matchCount = document.getElementById("match-count");
const findings = document.getElementById("lab-findings");
const metrics = document.getElementById("lab-metrics");
const metricMs = document.getElementById("metric-ms");
const metricIn = document.getElementById("metric-in");
const metricOut = document.getElementById("metric-out");
const injectionAlert = document.getElementById("lab-injection");
const permanentToggle = document.getElementById("lab-permanent");
const customTermInput = document.getElementById("lab-custom-term");
const copy = document.getElementById("copy");
const clear = document.getElementById("clear-lab");
const status = document.getElementById("lab-status");
const sampleButtons = [...document.querySelectorAll("[data-example]")];
const encoder = new TextEncoder();
let sanitized = "";

function showLabStatus(message) {
  status.textContent = message;
  status.hidden = !message;
}

function renderLab(sample) {
  showLabStatus("");
  const input = source.value;
  clear.disabled = !input;
  if (sample !== undefined) {
    sampleButtons.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.example === sample)));
  }
  const customTerm = customTermInput ? customTermInput.value.trim() : "";
  const permanentMode = permanentToggle ? permanentToggle.checked : false;
  let matches = [];
  let elapsedMs = null;
  let inj = null;

  try {
    const out = PromptScrubber.scrub(input, {}, {
      customRules: customTerm ? [customTerm] : [],
      permanentMode,
    });
    sanitized = out.sanitized;
    matches = out.matches;
    elapsedMs = out.elapsedMs;
    if (typeof PromptScrubber.detectPromptInjection === "function") {
      inj = PromptScrubber.detectPromptInjection(input);
    }
  } catch {
    sanitized = "";
    matches = [];
    showLabStatus("The local scrubber could not load. Reload the page to try again.");
  }

  const tokens = new Set(matches.map(({ token }) => token));
  if (permanentMode) tokens.add("[REDACTED]");
  const nodes = sanitized.split(/(\[[A-Z0-9_]+(?:_\d+)?\])/).map((part) => {
    if (!tokens.has(part)) return document.createTextNode(part);
    const mark = document.createElement("mark");
    mark.textContent = part;
    return mark;
  });
  preview.replaceChildren(...nodes);
  preview.dataset.empty = String(!sanitized);
  if (!sanitized) preview.textContent = "Redacted text appears here.";
  copy.disabled = !sanitized;

  const count = matches.length;
  matchCount.textContent = !input ? "—" : count === 0 ? "0 matches" : count === 1 ? "1 match" : count + " matches";

  if (metrics) {
    metrics.hidden = !input;
    if (input) {
      metricMs.textContent = elapsedMs !== null ? `${elapsedMs.toFixed(2)} ms` : "unavailable";
      metricIn.textContent = `${encoder.encode(input).byteLength} B`;
      metricOut.textContent = `${encoder.encode(sanitized).byteLength} B`;
    }
  }

  if (injectionAlert) {
    if (inj && inj.detected) {
      injectionAlert.textContent = inj.warning;
      injectionAlert.hidden = false;
    } else {
      injectionAlert.hidden = true;
      injectionAlert.textContent = "";
    }
  }

  const categories = new Map();
  for (const m of matches) {
    const key = m.detector && m.checksumValid === true
      ? `${m.label} (${m.detector})`
      : m.label;
    categories.set(key, (categories.get(key) || 0) + 1);
  }
  findings.replaceChildren(...Array.from(categories, ([label, total]) => {
    const item = document.createElement("li");
    item.textContent = total + " " + label;
    return item;
  }));
  findings.hidden = !count;
  if (input.trim() && !count && sanitized) showLabStatus("No supported patterns matched.");
}

function loadSample(sample) {
  source.value = samples[sample];
  renderLab(sample);
}

for (const button of sampleButtons) button.addEventListener("click", () => loadSample(button.dataset.example));
source.addEventListener("input", () => renderLab(""));
if (permanentToggle) permanentToggle.addEventListener("change", () => renderLab());
if (customTermInput) customTermInput.addEventListener("input", () => renderLab());
clear.addEventListener("click", () => {
  source.value = "";
  renderLab("");
  source.focus();
});
copy.addEventListener("click", async () => {
  const output = sanitized;
  try {
    await navigator.clipboard.writeText(output);
    if (sanitized === output) showLabStatus("Redacted output copied.");
  } catch {
    if (sanitized === output) {
      showLabStatus("Select and copy the output manually.");
      preview.focus();
    }
  }
});
loadSample("support");

// Responsive menu
const menu = document.getElementById("site-menu");
const navigation = document.getElementById("site-navigation");
const mobile = window.matchMedia("(max-width: 760px)");
menu.hidden = false;
menu.closest(".vv-header").dataset.menuReady = "";

function setMenuOpen(open) {
  menu.setAttribute("aria-expanded", String(open));
  navigation.classList.toggle("is-open", open);
}
menu.addEventListener("click", () => setMenuOpen(menu.getAttribute("aria-expanded") !== "true"));
mobile.addEventListener("change", () => setMenuOpen(false));
navigation.addEventListener("click", (event) => {
  if (event.target.closest("a")) setMenuOpen(false);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && menu.getAttribute("aria-expanded") === "true") {
    setMenuOpen(false);
    menu.focus();
  }
});

// Walkthrough video chapter controls
const video = document.getElementById("demoVideoPlayer");
const chapters = [...document.querySelectorAll("[data-seek]")];
function setCurrentChapter(current) {
  for (const button of chapters) {
    if (button === current) button.setAttribute("aria-current", "true");
    else button.removeAttribute("aria-current");
  }
}
for (const button of chapters) {
  button.addEventListener("click", () => {
    video.currentTime = Number(button.dataset.seek);
    setCurrentChapter(button);
    video.play().catch(() => {});
    if (mobile.matches) video.scrollIntoView({ block: "nearest" });
  });
}
function syncChapter() {
  if (video.seeking) return;
  const timestamp = Math.round(video.currentTime * 1000) / 1000;
  const current = chapters.findLast((button) => Number(button.dataset.seek) <= timestamp);
  setCurrentChapter(current);
}
video.addEventListener("timeupdate", syncChapter);
video.addEventListener("seeked", syncChapter);

// Reproducible local scrubber check
const checks = [
  ["riley@example.test", "+1 (415) 555-0136"],
  ["TEST0000123", "ABCDE1234F"],
  ["-----BEGIN PRIVATE KEY-----\nsynthetic\n-----END PRIVATE KEY-----"],
];
let evidence;
const result = document.getElementById("check-result");
const download = document.getElementById("evidence");
const stages = document.querySelectorAll("#stagesGrid button");
for (const button of stages) {
  button.addEventListener("click", () => {
    stages.forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
    download.disabled = true;
    try {
      const examples = checks[Number(button.dataset.stage) - 1];
      const start = performance.now();
      const outputs = examples.map((value) => PromptScrubber.scrub(value));
      const elapsed = performance.now() - start;
      const bytes = encoder.encode(JSON.stringify(outputs.map((o) => o.sanitized))).length;
      const passed = outputs.filter((o, i) => o.matches.length && !o.sanitized.includes(examples[i])).length;
      evidence = {
        scope: button.textContent,
        examples,
        passed,
        elapsedMs: elapsed,
        serializedBytes: bytes,
        version: "1.2.0",
        timestamp: new Date().toISOString(),
        limitations: "Local synthetic text only. No network, image or provider verification.",
      };
      result.textContent = (passed === examples.length ? "PASS" : "FAIL") + " · " + passed + "/" + examples.length +
        " examples masked · " + elapsed.toFixed(2) + " ms · " + bytes + " bytes of serialized output";
      download.disabled = false;
    } catch (error) {
      result.textContent = "Unavailable — " + error.message;
    }
  });
}
download.addEventListener("click", async () => {
  const report = evidence;
  try {
    const digest = await crypto.subtle.digest("SHA-256", encoder.encode(JSON.stringify(report)));
    const sha256 = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify({ report, sha256 }, null, 2)], { type: "application/json" }));
    link.download = "visionvault-local-check.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  } catch (error) {
    result.textContent = "Export unavailable — " + error.message;
  }
});

// Quick local text-file redaction check (zero upload)
const docInput = document.getElementById("doc-quick-input");
const docStatus = document.getElementById("doc-quick-status");
const docDownload = document.getElementById("doc-quick-download");
let docSanitized = "";
let docOutName = "sanitized.txt";
if (docInput && docStatus && docDownload) {
  docInput.addEventListener("change", async () => {
    docSanitized = "";
    docDownload.disabled = true;
    const file = docInput.files && docInput.files[0];
    if (!file) {
      docStatus.textContent = "No file loaded.";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      docStatus.textContent = "Rejected: file exceeds 5 MB limit.";
      return;
    }
    try {
      const bytes = await file.arrayBuffer();
      if (new Uint8Array(bytes).includes(0)) {
        docStatus.textContent = "Rejected: binary content detected.";
        return;
      }
      const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      const out = PromptScrubber.scrub(text, {}, { permanentMode: true });
      docSanitized = out.sanitized;
      docOutName = file.name.replace(/\.([^.]+)$/, ".redacted.$1");
      docStatus.textContent = `Scanned ${file.name}: ${out.matches.length} match(es) permanently masked in ${out.elapsedMs.toFixed(2)} ms.`;
      docDownload.disabled = false;
    } catch (err) {
      docStatus.textContent = "Rejected: " + (err.message || "unreadable file.");
    }
  });
  docDownload.addEventListener("click", () => {
    if (!docSanitized) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([docSanitized], { type: "text/plain;charset=UTF-8" }));
    link.download = docOutName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  });
}

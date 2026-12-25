(() => {
  const STORAGE_KEY = "enterprisePolicy";
  const input = document.getElementById("policyJsonInput");
  const badge = document.getElementById("policyStatusBadge");
  const conflictsEl = document.getElementById("policyConflicts");
  const statusEl = document.getElementById("policyStatus");
  if (!input || !badge || !statusEl || typeof PolicyEngine === "undefined") return;

  function setStatus(kind, message) {
    statusEl.className = "toast show " + kind;
    statusEl.textContent = message;
  }

  function renderConflicts(conflicts) {
    if (!conflictsEl) return;
    if (!conflicts || conflicts.length === 0) {
      conflictsEl.hidden = true;
      conflictsEl.textContent = "";
      return;
    }
    conflictsEl.hidden = false;
    conflictsEl.textContent = "Conflicts: " + conflicts.map((c) => c.message).join(" · ");
  }

  function setBadge(active, name) {
    badge.textContent = active ? "Active" : "Default";
    badge.title = active && name ? name : "Default local guardrails";
    badge.className = active ? "pill ok" : "pill";
  }

  async function loadStored() {
    try {
      const got = await chrome.storage.local.get(STORAGE_KEY);
      const stored = got && got[STORAGE_KEY];
      if (stored) {
        input.value = JSON.stringify(stored, null, 2);
        const checked = PolicyEngine.validatePolicy(stored);
        renderConflicts(checked.valid ? PolicyEngine.detectConflicts(checked.policy) : []);
        setBadge(checked.valid, checked.policy?.name);
      } else {
        setBadge(false);
        renderConflicts([]);
      }
    } catch (_) {
      setBadge(false);
    }
  }

  document.getElementById("policyLoadDefaultBtn").addEventListener("click", () => {
    input.value = PolicyEngine.exportPolicy(PolicyEngine.DEFAULT_POLICY);
    renderConflicts([]);
    setStatus("info", "Loaded default local-first template. Click Validate & apply to save.");
  });

  document.getElementById("policySaveBtn").addEventListener("click", async () => {
    const raw = input.value.trim();
    if (!raw) {
      setStatus("error", "Paste policy JSON or click Load template first.");
      return;
    }
    const result = PolicyEngine.importPolicy(raw);
    if (!result.valid) {
      renderConflicts([]);
      setStatus("error", "Invalid policy: " + result.errors.join("; "));
      return;
    }
    renderConflicts(result.conflicts);
    try {
      await chrome.storage.local.set({ [STORAGE_KEY]: result.policy });
      input.value = JSON.stringify(result.policy, null, 2);
      setBadge(true, result.policy.name);
      setStatus(
        result.conflicts.length ? "warn" : "success",
        result.conflicts.length
          ? `Policy saved with ${result.conflicts.length} conflict warning(s). Review above.`
          : "Enterprise policy validated and applied to execution layer."
      );
    } catch (err) {
      setStatus("error", "Could not save policy: " + (err.message || "storage error"));
    }
  });

  document.getElementById("policyExportBtn").addEventListener("click", async () => {
    const raw = input.value.trim();
    let policyObj = PolicyEngine.DEFAULT_POLICY;
    if (raw) {
      const checked = PolicyEngine.importPolicy(raw);
      if (!checked.valid) {
        setStatus("error", "Fix policy errors before exporting.");
        return;
      }
      policyObj = checked.policy;
    }
    const json = PolicyEngine.exportPolicy(policyObj);
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    try {
      await chrome.downloads.download({ url, filename: "visionvault-policy.json" });
      setStatus("success", "Policy JSON export started.");
    } catch (_) {
      setStatus("error", "Export failed. Copy the JSON directly from the editor.");
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
  });

  document.getElementById("policyClearBtn").addEventListener("click", async () => {
    try {
      await chrome.storage.local.remove(STORAGE_KEY);
      input.value = "";
      renderConflicts([]);
      setBadge(false);
      setStatus("info", "Custom policy cleared. Default local guardrails remain active.");
    } catch (err) {
      setStatus("error", "Could not clear policy: " + (err.message || "storage error"));
    }
  });

  loadStored();
})();

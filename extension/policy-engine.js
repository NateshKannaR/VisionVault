/**
 * policy-engine.js — Enterprise Privacy Policy Engine for VisionVault
 *
 * Enforces organizational privacy rules in the execution layer (not just UI settings):
 * - Allowed / blocked websites (exact hostname or subdomain matching)
 * - Allowed AI providers (offline, ollama, openrouter, gemini, openai_compat)
 * - Local-only mode enforcement
 * - Sensitive-data categories enabled/disabled
 * - Custom redaction rules (with safe regex validation to reject ReDoS shapes)
 * - Maximum permitted upload size (bytes)
 * - Mandatory action approval flags
 * - Retention period (days) and export restrictions
 * - Policy import, export, schema validation, and conflict detection
 */

(function (global) {
  "use strict";

  const VALID_PROVIDERS = new Set(["offline", "ollama", "openrouter", "gemini", "openai_compat", "rules"]);
  const VALID_CATEGORIES = new Set(["secret", "pii", "financial", "custom"]);

  const DEFAULT_POLICY = Object.freeze({
    schemaVersion: 1,
    name: "Default Local-First Policy",
    localOnly: true,
    allowedDomains: [],
    blockedDomains: [],
    allowedProviders: ["offline", "rules"],
    enabledCategories: ["secret", "pii", "financial", "custom"],
    customRules: [],
    maxUploadBytes: 5 * 1024 * 1024,
    requireApprovalForConsequential: true,
    requireApprovalForUploads: true,
    retentionDays: 7,
    allowAuditExport: true,
    allowSanitizedPdfExport: true,
  });

  function normalizeDomain(raw) {
    const cleaned = String(raw || "").trim().toLowerCase().replace(/^https?:\/\//, "").split(/[/?#]/)[0].replace(/\.+$/, "");
    if (!cleaned || /\s/.test(cleaned) || !/^[a-z0-9.-]+$/.test(cleaned)) return "";
    return cleaned;
  }

  function domainMatches(hostname, rule) {
    const h = normalizeDomain(hostname);
    const r = normalizeDomain(rule);
    if (!h || !r) return false;
    return h === r || h.endsWith("." + r);
  }

  function isUnsafeRegexPattern(pattern) {
    const s = String(pattern || "");
    if (s.length > 200) return true;
    // Reject nested quantifiers such as (a+)+, (a*)*, (a+)*
    return /(\([^)]*[+*][^)]*\))[+*]/.test(s);
  }

  function validatePolicy(input) {
    const errors = [];
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return { valid: false, errors: ["Policy must be a JSON object."], policy: null };
    }

    const p = {
      schemaVersion: 1,
      name: String(input.name ?? DEFAULT_POLICY.name).slice(0, 120),
      localOnly: Boolean(input.localOnly ?? DEFAULT_POLICY.localOnly),
      allowedDomains: [],
      blockedDomains: [],
      allowedProviders: [],
      enabledCategories: [],
      customRules: [],
      maxUploadBytes: input.maxUploadBytes !== undefined ? Number(input.maxUploadBytes) : DEFAULT_POLICY.maxUploadBytes,
      requireApprovalForConsequential: input.requireApprovalForConsequential !== undefined
        ? Boolean(input.requireApprovalForConsequential)
        : DEFAULT_POLICY.requireApprovalForConsequential,
      requireApprovalForUploads: input.requireApprovalForUploads !== undefined
        ? Boolean(input.requireApprovalForUploads)
        : DEFAULT_POLICY.requireApprovalForUploads,
      retentionDays: input.retentionDays !== undefined ? Number(input.retentionDays) : DEFAULT_POLICY.retentionDays,
      allowAuditExport: input.allowAuditExport !== undefined ? Boolean(input.allowAuditExport) : DEFAULT_POLICY.allowAuditExport,
      allowSanitizedPdfExport: input.allowSanitizedPdfExport !== undefined ? Boolean(input.allowSanitizedPdfExport) : DEFAULT_POLICY.allowSanitizedPdfExport,
    };

    if (input.allowedDomains !== undefined && !Array.isArray(input.allowedDomains)) {
      errors.push("allowedDomains must be an array of hostnames.");
    } else {
      for (const d of input.allowedDomains || []) {
        const n = normalizeDomain(d);
        if (!n) errors.push(`Invalid hostname in allowedDomains: ${String(d).slice(0, 60)}`);
        else if (!p.allowedDomains.includes(n)) p.allowedDomains.push(n);
      }
    }

    if (input.blockedDomains !== undefined && !Array.isArray(input.blockedDomains)) {
      errors.push("blockedDomains must be an array of hostnames.");
    } else {
      for (const d of input.blockedDomains || []) {
        const n = normalizeDomain(d);
        if (!n) errors.push(`Invalid hostname in blockedDomains: ${String(d).slice(0, 60)}`);
        else if (!p.blockedDomains.includes(n)) p.blockedDomains.push(n);
      }
    }

    const rawProviders = input.allowedProviders !== undefined ? input.allowedProviders : DEFAULT_POLICY.allowedProviders;
    if (!Array.isArray(rawProviders)) {
      errors.push("allowedProviders must be an array.");
    } else {
      for (const prov of rawProviders) {
        const key = String(prov || "").trim().toLowerCase();
        if (!VALID_PROVIDERS.has(key)) errors.push(`Unknown provider in allowedProviders: ${key}`);
        else if (!p.allowedProviders.includes(key)) p.allowedProviders.push(key);
      }
    }

    const rawCategories = input.enabledCategories !== undefined ? input.enabledCategories : DEFAULT_POLICY.enabledCategories;
    if (!Array.isArray(rawCategories)) {
      errors.push("enabledCategories must be an array.");
    } else {
      for (const cat of rawCategories) {
        const key = String(cat || "").trim().toLowerCase();
        if (!VALID_CATEGORIES.has(key)) errors.push(`Unknown category in enabledCategories: ${key}`);
        else if (!p.enabledCategories.includes(key)) p.enabledCategories.push(key);
      }
    }

    if (input.customRules !== undefined && !Array.isArray(input.customRules)) {
      errors.push("customRules must be an array.");
    } else {
      for (const rule of input.customRules || []) {
        if (typeof rule === "string") {
          if (rule.trim()) p.customRules.push(rule.trim());
        } else if (rule && typeof rule === "object" && rule.pattern) {
          if (isUnsafeRegexPattern(rule.pattern)) {
            errors.push(`Rejected potentially unsafe regex rule: ${String(rule.label || rule.pattern).slice(0, 60)}`);
            continue;
          }
          try {
            new RegExp(String(rule.pattern), String(rule.flags || "gi"));
          } catch (e) {
            errors.push(`Invalid regex in customRules: ${e.message}`);
            continue;
          }
          p.customRules.push({
            type: String(rule.type || "custom_rule").slice(0, 48),
            label: String(rule.label || "Custom Policy Rule").slice(0, 80),
            token: String(rule.token || "CUSTOM_RULE").slice(0, 40),
            pattern: String(rule.pattern),
            flags: String(rule.flags || "gi"),
          });
        } else {
          errors.push("Each customRule must be a non-empty string or an object with a regex pattern.");
        }
      }
    }

    if (!Number.isSafeInteger(p.maxUploadBytes) || p.maxUploadBytes < 1024 || p.maxUploadBytes > 100 * 1024 * 1024) {
      errors.push("maxUploadBytes must be an integer between 1024 and 104857600.");
    }
    if (!Number.isSafeInteger(p.retentionDays) || p.retentionDays < 0 || p.retentionDays > 3650) {
      errors.push("retentionDays must be an integer between 0 and 3650.");
    }

    return { valid: errors.length === 0, errors, policy: p };
  }

  /**
   * Detects contradictory or risky rules inside a validated policy.
   */
  function detectConflicts(policy) {
    const conflicts = [];
    if (!policy) return conflicts;

    for (const a of policy.allowedDomains || []) {
      for (const b of policy.blockedDomains || []) {
        if (domainMatches(a, b) || domainMatches(b, a)) {
          conflicts.push({
            code: "domain_overlap",
            severity: "high",
            message: `Domain conflict: "${a}" is allowed while "${b}" is blocked. Deny rules take precedence.`,
          });
        }
      }
    }

    const remoteProviders = (policy.allowedProviders || []).filter((x) => ["openrouter", "gemini", "openai_compat"].includes(x));
    if (policy.localOnly && remoteProviders.length > 0) {
      conflicts.push({
        code: "local_only_vs_remote_provider",
        severity: "high",
        message: `Local-only mode is enabled, but remote provider(s) [${remoteProviders.join(", ")}] are listed as allowed. Local-only takes precedence.`,
      });
    }

    if ((policy.enabledCategories || []).length === 0) {
      conflicts.push({
        code: "no_categories_enabled",
        severity: "high",
        message: "All sensitive-data detection categories are disabled. No automatic redaction will occur.",
      });
    }

    if (policy.retentionDays === 0) {
      conflicts.push({
        code: "zero_retention",
        severity: "medium",
        message: "retentionDays is 0: audit history will not persist across sessions.",
      });
    }

    return conflicts;
  }

  function evaluateNavigation(policy, targetUrl) {
    let hostname = "";
    let protocol = "";
    try {
      const parsed = new URL(String(targetUrl || ""));
      hostname = parsed.hostname.toLowerCase();
      protocol = parsed.protocol;
    } catch (_) {
      return { allowed: false, reason: "Invalid destination URL." };
    }
    if (protocol !== "https:" && protocol !== "http:") {
      return { allowed: false, reason: `Protocol "${protocol}" is blocked by navigation policy.` };
    }
    for (const blocked of policy.blockedDomains || []) {
      if (domainMatches(hostname, blocked)) {
        return { allowed: false, reason: `Domain "${hostname}" matches blocked rule "${blocked}".` };
      }
    }
    if (Array.isArray(policy.allowedDomains) && policy.allowedDomains.length > 0) {
      const matched = policy.allowedDomains.some((allowed) => domainMatches(hostname, allowed));
      if (!matched) {
        return { allowed: false, reason: `Domain "${hostname}" is not in allowedDomains.` };
      }
    }
    return { allowed: true, reason: "Allowed by navigation policy." };
  }

  function evaluateProvider(policy, providerName) {
    const key = String(providerName || "").trim().toLowerCase();
    if (!VALID_PROVIDERS.has(key)) {
      return { allowed: false, reason: `Unknown AI provider "${key}".` };
    }
    if (policy.localOnly && ["openrouter", "gemini", "openai_compat"].includes(key)) {
      return { allowed: false, reason: `Provider "${key}" blocked: localOnly policy is enabled.` };
    }
    if (Array.isArray(policy.allowedProviders) && !policy.allowedProviders.includes(key)) {
      return { allowed: false, reason: `Provider "${key}" is not permitted by allowedProviders policy.` };
    }
    return { allowed: true, reason: `Provider "${key}" permitted.` };
  }

  function evaluateUpload(policy, byteLength) {
    const size = Number(byteLength);
    if (!Number.isFinite(size) || size < 0) {
      return { allowed: false, reason: "Invalid upload byte length." };
    }
    if (size > policy.maxUploadBytes) {
      return {
        allowed: false,
        reason: `Upload size (${size} bytes) exceeds policy limit (${policy.maxUploadBytes} bytes).`,
      };
    }
    return {
      allowed: true,
      requiresApproval: Boolean(policy.requireApprovalForUploads),
      reason: "Within upload size limit.",
    };
  }

  function exportPolicy(policy) {
    const checked = validatePolicy(policy);
    if (!checked.valid) {
      throw new Error("Cannot export invalid policy: " + checked.errors.join("; "));
    }
    return JSON.stringify(checked.policy, null, 2);
  }

  function importPolicy(jsonText) {
    let parsed;
    try {
      parsed = typeof jsonText === "string" ? JSON.parse(jsonText) : jsonText;
    } catch (e) {
      return { valid: false, errors: ["Invalid JSON: " + e.message], conflicts: [], policy: null };
    }
    const checked = validatePolicy(parsed);
    const conflicts = checked.valid ? detectConflicts(checked.policy) : [];
    return { ...checked, conflicts };
  }

  const PolicyEngine = {
    DEFAULT_POLICY,
    VALID_PROVIDERS: Array.from(VALID_PROVIDERS),
    VALID_CATEGORIES: Array.from(VALID_CATEGORIES),
    validatePolicy,
    detectConflicts,
    evaluateNavigation,
    evaluateProvider,
    evaluateUpload,
    exportPolicy,
    importPolicy,
    isUnsafeRegexPattern,
  };

  global.PolicyEngine = PolicyEngine;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = PolicyEngine;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);

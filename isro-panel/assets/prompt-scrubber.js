/**
 * prompt-scrubber.js — Local In-Memory Prompt, Secret & PII Sanitizer
 *
 * Runs locally on-device with zero network transmission.
 * Features:
 * - Length-preserving Indic & Arabic-Indic numeral normalization (Devanagari, Tamil, Bengali, etc.)
 * - Deterministic checksum validation (Verhoeff for Aadhaar, Luhn for Cards, Mod-97 for IBAN)
 * - Span-based overlapping-region resolution (secrets & checksummed IDs prioritized over generic matches)
 * - Expanded secret/credential patterns (OpenAI, Anthropic, OpenRouter, AWS, GitHub, GitLab, GCP/Google,
 *   Slack, HuggingFace, Stripe, npm, PyPI, SendGrid, JWT, DB URIs, Private Keys, .env secrets, passwords)
 * - Custom user-defined redaction rules & sensitivity policy filters
 * - Per-finding detector provenance and measured detection latency (`elapsedMs`)
 *
 * Honest limitation: Pattern and checksum detection cannot guarantee 100% recall on arbitrary prose,
 * novel secret formats, or obfuscated payloads. Always review sanitized output before sharing.
 */

(function (global) {
  "use strict";

  // ── Indic & Arabic-Indic Digit Normalization (1:1 code-point preserving) ───
  const INDIC_DIGITS = {
    "\u0966": "0", "\u0967": "1", "\u0968": "2", "\u0969": "3", "\u096A": "4", // Devanagari
    "\u096B": "5", "\u096C": "6", "\u096D": "7", "\u096E": "8", "\u096F": "9",
    "\u09E6": "0", "\u09E7": "1", "\u09E8": "2", "\u09E9": "3", "\u09EA": "4", // Bengali
    "\u09EB": "5", "\u09EC": "6", "\u09ED": "7", "\u09EE": "8", "\u09EF": "9",
    "\u0AE6": "0", "\u0AE7": "1", "\u0AE8": "2", "\u0AE9": "3", "\u0AEA": "4", // Gujarati
    "\u0AEB": "5", "\u0AEC": "6", "\u0AED": "7", "\u0AEE": "8", "\u0AEF": "9",
    "\u0B66": "0", "\u0B67": "1", "\u0B68": "2", "\u0B69": "3", "\u0B6A": "4", // Odia
    "\u0B6B": "5", "\u0B6C": "6", "\u0B6D": "7", "\u0B6E": "8", "\u0B6F": "9",
    "\u0BE6": "0", "\u0BE7": "1", "\u0BE8": "2", "\u0BE9": "3", "\u0BEA": "4", // Tamil
    "\u0BEB": "5", "\u0BEC": "6", "\u0BED": "7", "\u0BEE": "8", "\u0BEF": "9",
    "\u0C66": "0", "\u0C67": "1", "\u0C68": "2", "\u0C69": "3", "\u0C6A": "4", // Telugu
    "\u0C6B": "5", "\u0C6C": "6", "\u0C6D": "7", "\u0C6E": "8", "\u0C6F": "9",
    "\u0CE6": "0", "\u0CE7": "1", "\u0CE8": "2", "\u0CE9": "3", "\u0CEA": "4", // Kannada
    "\u0CEB": "5", "\u0CEC": "6", "\u0CED": "7", "\u0CEE": "8", "\u0CEF": "9",
    "\u0D66": "0", "\u0D67": "1", "\u0D68": "2", "\u0D69": "3", "\u0D6A": "4", // Malayalam
    "\u0D6B": "5", "\u0D6C": "6", "\u0D6D": "7", "\u0D6E": "8", "\u0D6F": "9",
    "\u0A66": "0", "\u0A67": "1", "\u0A68": "2", "\u0A69": "3", "\u0A6A": "4", // Gurmukhi
    "\u0A6B": "5", "\u0A6C": "6", "\u0A6D": "7", "\u0A6E": "8", "\u0A6F": "9",
    "\u0660": "0", "\u0661": "1", "\u0662": "2", "\u0663": "3", "\u0664": "4", // Arabic-Indic
    "\u0665": "5", "\u0666": "6", "\u0667": "7", "\u0668": "8", "\u0669": "9",
  };
  const INDIC_DIGIT_RE = /[\u0966-\u096F\u09E6-\u09EF\u0AE6-\u0AEF\u0B66-\u0B6F\u0BE6-\u0BEF\u0C66-\u0C6F\u0CE6-\u0CEF\u0D66-\u0D6F\u0A66-\u0A6F\u0660-\u0669]/g;

  function normalizeDigits(text) {
    if (!text || typeof text !== "string") return "";
    INDIC_DIGIT_RE.lastIndex = 0;
    if (!INDIC_DIGIT_RE.test(text)) return text;
    INDIC_DIGIT_RE.lastIndex = 0;
    return text.replace(INDIC_DIGIT_RE, (d) => INDIC_DIGITS[d] || d);
  }

  // ── Checksum Validators ────────────────────────────────────────────────────
  const VERHOEFF_D = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
    [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
    [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
    [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
    [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
    [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
    [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
    [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
    [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
  ];
  const VERHOEFF_P = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
    [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
    [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
    [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
    [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
    [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
    [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
  ];

  function validateVerhoeff(value) {
    const clean = normalizeDigits(String(value || "")).replace(/\D/g, "");
    if (clean.length !== 12 && clean.length !== 16) return false;
    let c = 0;
    const digits = clean.split("").map(Number).reverse();
    for (let i = 0; i < digits.length; i++) {
      c = VERHOEFF_D[c][VERHOEFF_P[i % 8][digits[i]]];
    }
    return c === 0;
  }

  function validateLuhn(value) {
    const clean = normalizeDigits(String(value || "")).replace(/\D/g, "");
    if (clean.length < 13 || clean.length > 19) return false;
    let sum = 0;
    let dbl = false;
    for (let i = clean.length - 1; i >= 0; i--) {
      let d = parseInt(clean.charAt(i), 10);
      if (dbl) {
        d *= 2;
        if (d > 9) d -= 9;
      }
      sum += d;
      dbl = !dbl;
    }
    return sum % 10 === 0;
  }

  function validateIbanMod97(value) {
    const clean = String(value || "").replace(/\s+/g, "").toUpperCase();
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(clean)) return false;
    const rearranged = clean.slice(4) + clean.slice(0, 4);
    let rem = 0;
    for (let i = 0; i < rearranged.length; i++) {
      const ch = rearranged.charCodeAt(i);
      const part = ch >= 65 && ch <= 90 ? String(ch - 55) : rearranged[i];
      for (let j = 0; j < part.length; j++) {
        rem = (rem * 10 + (part.charCodeAt(j) - 48)) % 97;
      }
    }
    return rem === 1;
  }

  function nowMs() {
    if (typeof performance !== "undefined" && typeof performance.now === "function") {
      return performance.now();
    }
    return Date.now();
  }

  // ── Secret & Credential Regex Patterns ────────────────────────────────────
  const SECRET_PATTERNS = [
    {
      type: "private_key",
      label: "Private Key (SSH / RSA / EC)",
      token: "PRIVATE_KEY",
      priority: 100,
      regex: /-----BEGIN (?:[A-Z0-9_-]+ )?PRIVATE KEY-----[\s\S]*?-----END (?:[A-Z0-9_-]+ )?PRIVATE KEY-----/g,
    },
    {
      type: "anthropic_key",
      label: "Anthropic API Key",
      token: "ANTHROPIC_API_KEY",
      priority: 95,
      regex: /\b(sk-ant-[a-zA-Z0-9_\-]{20,})\b/g,
    },
    {
      type: "openrouter_key",
      label: "OpenRouter API Key",
      token: "OPENROUTER_API_KEY",
      priority: 95,
      regex: /\b(sk-or-v1-[a-f0-9]{40,})\b/gi,
    },
    {
      type: "openai_key",
      label: "OpenAI API Key",
      token: "OPENAI_API_KEY",
      priority: 94,
      regex: /\b(sk-(?!ant-|or-v1-)(?:proj-|svcacct-)?[a-zA-Z0-9_\-]{20,})\b/g,
    },
    {
      type: "aws_access_key",
      label: "AWS Access Key",
      token: "AWS_ACCESS_KEY",
      priority: 94,
      regex: /\b((?:AKIA|ASIA)[0-9A-Z]{16})\b/g,
    },
    {
      type: "aws_secret_key",
      label: "AWS Secret Key",
      token: "AWS_SECRET_KEY",
      priority: 93,
      regex: /\b(?:aws_secret_access_key|aws_secret_key|secret_key)\s*[:=]\s*["']?([a-zA-Z0-9/+=]{40})["']?/gi,
      captureGroup: 1,
    },
    {
      type: "github_token",
      label: "GitHub Token",
      token: "GITHUB_TOKEN",
      priority: 94,
      regex: /\b((?:ghp|gho|ghu|ghs|ghr)_[a-zA-Z0-9]{36}|github_pat_[a-zA-Z0-9_]{50,})\b/g,
    },
    {
      type: "gitlab_token",
      label: "GitLab Token",
      token: "GITLAB_TOKEN",
      priority: 94,
      regex: /\b(glpat-[a-zA-Z0-9_\-]{20,})\b/g,
    },
    {
      type: "google_api_key",
      label: "Google / Gemini API Key",
      token: "GOOGLE_API_KEY",
      priority: 94,
      regex: /\b(AIza[0-9A-Za-z\-_]{35})\b/g,
    },
    {
      type: "slack_token",
      label: "Slack Token",
      token: "SLACK_TOKEN",
      priority: 94,
      regex: /\b(xox[baprs]-[0-9a-zA-Z]{10,48})\b/g,
    },
    {
      type: "huggingface_token",
      label: "HuggingFace Token",
      token: "HF_TOKEN",
      priority: 94,
      regex: /\b(hf_[a-zA-Z0-9]{34,})\b/g,
    },
    {
      type: "npm_token",
      label: "npm Access Token",
      token: "NPM_TOKEN",
      priority: 94,
      regex: /\b(npm_[A-Za-z0-9]{36})\b/g,
    },
    {
      type: "pypi_token",
      label: "PyPI API Token",
      token: "PYPI_TOKEN",
      priority: 94,
      regex: /\b(pypi-[A-Za-z0-9_\-]{40,})\b/g,
    },
    {
      type: "sendgrid_key",
      label: "SendGrid API Key",
      token: "SENDGRID_API_KEY",
      priority: 94,
      regex: /\b(SG\.[A-Za-z0-9_\-]{22}\.[A-Za-z0-9_\-]{43})\b/g,
    },
    {
      type: "database_url",
      label: "Database Connection URI",
      token: "DB_CONNECTION_URI",
      priority: 92,
      regex: /\b((?:postgres|postgresql|mongodb|mongodb\+srv|mysql|redis|amqps?):\/\/[^\s"'<>]+)\b/gi,
    },
    {
      type: "stripe_key",
      label: "Stripe API Key",
      token: "STRIPE_API_KEY",
      priority: 94,
      regex: /\b((?:sk|rk|pk)_(?:live|test)_[0-9a-zA-Z]{24,})\b/g,
    },
    {
      type: "jwt_token",
      label: "JSON Web Token (JWT)",
      token: "JWT_TOKEN",
      priority: 91,
      regex: /\b(eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g,
    },
    {
      type: "aws_session_token",
      label: "AWS Session Token",
      token: "AWS_SESSION_TOKEN",
      priority: 90,
      regex: /\b(?:aws_session_token|security_token)\s*[:=]\s*["']?([A-Za-z0-9/+=]{100,})["']?/gi,
      captureGroup: 1,
    },
    {
      type: "env_secret",
      label: ".env Secret Variable",
      token: "ENV_SECRET",
      priority: 82,
      regex: /(?:^|[\r\n])\s*(?:export\s+)?([A-Z0-9_]{3,40}_(?:KEY|SECRET|TOKEN|PASSWORD|PASSWD|AUTH|CREDENTIALS|APIKEY))\s*=\s*["']?([^\s"'\r\n]{8,})["']?/g,
      captureGroup: 2,
    },
    {
      type: "password_field",
      label: "Password / Secret Value",
      token: "PASSWORD",
      priority: 80,
      regex: /(?:password|passwd|db_password|client_secret)\s*[:=]\s*["']([^"'\r\n]{6,})["']/gi,
      captureGroup: 1,
    },
    {
      type: "generic_api_key",
      label: "API Secret / Token",
      token: "API_SECRET",
      priority: 78,
      regex: /(?:api[_-]?key|access[_-]?token|bearer[_-]?token|auth[_-]?token|client[_-]?secret)\s*[:=]\s*["']?([a-zA-Z0-9_\-\.]{20,80})["']?/gi,
      captureGroup: 1,
    },
  ];

  // ── PII & Financial Regex Patterns ─────────────────────────────────────────
  const PII_PATTERNS = [
    {
      type: "email",
      label: "Email Address",
      token: "EMAIL",
      category: "pii",
      priority: 75,
      regex: /\b([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/g,
    },
    {
      type: "upi",
      label: "UPI ID / VPA",
      token: "UPI_ID",
      category: "financial",
      priority: 76,
      regex: /\b([a-zA-Z0-9.\-_]{2,40}@(okhdfcbank|okaxis|oksbi|okicici|paytm|ybl|ibl|axl|upi))\b/gi,
    },
    {
      type: "card",
      label: "Payment Card Number",
      token: "CARD_NUMBER",
      category: "financial",
      priority: 74,
      checksum: "luhn",
      regex: /\b(?:\d{4}[- ]?){3}\d{4}\b/g,
    },
    {
      type: "cvv",
      label: "Card Security Code (CVV)",
      token: "CARD_CVV",
      category: "financial",
      priority: 73,
      regex: /\b(?:cvv|cvc|security_code)\s*[:=]?\s*(\d{3,4})\b/gi,
      captureGroup: 1,
    },
    {
      type: "iban",
      label: "IBAN Bank Account",
      token: "IBAN",
      category: "financial",
      priority: 72,
      checksum: "mod97",
      regex: /\b([A-Z]{2}\d{2}[A-Z0-9]{4}\d{7}(?:[A-Z0-9]?){0,16})\b/g,
    },
    {
      type: "gstin",
      label: "GSTIN Tax ID",
      token: "GSTIN",
      category: "financial",
      priority: 71,
      regex: /\b(\d{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1})\b/g,
    },
    {
      type: "aadhaar_vid",
      label: "Aadhaar Virtual ID (VID)",
      token: "AADHAAR_VID",
      category: "pii",
      priority: 70,
      checksum: "verhoeff",
      requireContext: /(?:vid|virtual\s*id|aadhaar|आधार|ஆதார்)/i,
      regex: /\b(\d{4}[\s-]{0,2}\d{4}[\s-]{0,2}\d{4}[\s-]{0,2}\d{4})\b/g,
    },
    {
      type: "aadhaar",
      label: "Aadhaar Number",
      token: "AADHAAR_NUMBER",
      category: "pii",
      priority: 68,
      checksum: "verhoeff",
      regex: /\b([2-9]\d{3}[\s-]{0,2}\d{4}[\s-]{0,2}\d{4})\b/g,
    },
    {
      type: "ifsc",
      label: "Bank IFSC",
      token: "IFSC",
      category: "financial",
      priority: 67,
      regex: /\b([A-Z]{4}0[A-Z0-9]{6})\b/gi,
    },
    {
      type: "pan",
      label: "PAN Card Number",
      token: "PAN_NUMBER",
      category: "pii",
      priority: 66,
      regex: /\b([A-Z]{5}[0-9]{4}[A-Z]{1})\b/g,
    },
    {
      type: "driving_license",
      label: "Driving License",
      token: "DRIVING_LICENSE",
      category: "pii",
      priority: 65,
      regex: /\b([A-Z]{2}[-\s]?[0-9]{2}[-\s]?[0-9]{4}[-\s]?[0-9]{7}|[A-Z]{2}[0-9]{2}[0-9]{11})\b/g,
    },
    {
      type: "voter_id",
      label: "Voter ID (EPIC)",
      token: "VOTER_ID",
      category: "pii",
      priority: 64,
      regex: /\b([A-Z]{3}[0-9]{7})\b/g,
    },
    {
      type: "phone",
      label: "Phone Number",
      token: "PHONE_NUMBER",
      category: "pii",
      priority: 60,
      regex: /(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/g,
    },
    {
      type: "ssn",
      label: "Social Security Number",
      token: "SSN",
      category: "pii",
      priority: 62,
      regex: /\b(\d{3}[-\s]?\d{2}[-\s]?\d{4})\b/g,
    },
    {
      type: "passport",
      label: "Passport Number",
      token: "PASSPORT_NUMBER",
      category: "pii",
      priority: 58,
      regex: /\b([A-Z][0-9]{7})\b/g,
    },
  ];

  function checkChecksum(kind, value) {
    if (kind === "verhoeff") return validateVerhoeff(value);
    if (kind === "luhn") return validateLuhn(value);
    if (kind === "mod97") return validateIbanMod97(value);
    return null;
  }

  function compileCustomRules(customRules) {
    if (!Array.isArray(customRules)) return [];
    const compiled = [];
    for (const rule of customRules) {
      if (!rule) continue;
      if (typeof rule === "string" && rule.trim()) {
        const escaped = rule.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        compiled.push({
          type: "custom_term",
          label: "Custom Sensitive Term",
          token: "CUSTOM_TERM",
          category: "custom",
          priority: 85,
          regex: new RegExp(escaped, "gi"),
        });
      } else if (typeof rule === "object" && rule.pattern) {
        try {
          // Guard against trivially catastrophic nested quantifiers
          if (/(\([^)]*[+*][^)]*\))[+*]/.test(String(rule.pattern))) continue;
          const flags = String(rule.flags || "gi").includes("g")
            ? String(rule.flags || "gi")
            : String(rule.flags || "i") + "g";
          compiled.push({
            type: String(rule.type || "custom_rule"),
            label: String(rule.label || "Custom Policy Rule"),
            token: String(rule.token || "CUSTOM_RULE").toUpperCase().replace(/[^A-Z0-9_]/g, "_") || "CUSTOM_RULE",
            category: "custom",
            priority: Number.isFinite(rule.priority) ? rule.priority : 85,
            regex: new RegExp(String(rule.pattern), flags),
          });
        } catch (_) {
          // Invalid custom regex skipped safely
        }
      }
    }
    return compiled;
  }

  /**
   * Computes exact character span of capture group `groupIdx` inside a regex match.
   */
  function matchSpan(match, groupIdx) {
    if (!groupIdx) {
      return { start: match.index, end: match.index + match[0].length, value: match[0] };
    }
    const captured = match[groupIdx];
    if (captured === undefined) return null;
    const rel = match[0].indexOf(captured);
    if (rel === -1) return null;
    return { start: match.index + rel, end: match.index + rel + captured.length, value: captured };
  }

  /**
   * Resolves overlapping candidate spans deterministically:
   * higher priority wins; ties break by longer span, then earlier start.
   */
  function resolveOverlaps(candidates) {
    const sorted = [...candidates].sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      const lenDiff = (b.end - b.start) - (a.end - a.start);
      if (lenDiff !== 0) return lenDiff;
      return a.start - b.start;
    });
    const accepted = [];
    for (const c of sorted) {
      let overlaps = false;
      for (const a of accepted) {
        if (c.start < a.end && c.end > a.start) {
          overlaps = true;
          break;
        }
      }
      if (!overlaps) accepted.push(c);
    }
    accepted.sort((a, b) => a.start - b.start);
    return accepted;
  }

  /**
   * Sanitizes a text prompt by replacing detected secrets and PII with typed tokens.
   *
   * @param {string} text - Raw prompt or code snippet.
   * @param {Object} [existingTokenMap] - Optional existing token dictionary for consistent substitution.
   * @param {Object} [options] - Optional policy overrides:
   *   { customRules, enabledCategories, disabledTypes, strictChecksum, permanentMode }
   */
  function scrub(text, existingTokenMap = {}, options = {}) {
    const started = nowMs();
    if (!text || typeof text !== "string") {
      return {
        cleanText: "",
        sanitized: "",
        findings: [],
        matches: [],
        tokenMap: {},
        stats: { total: 0, secrets: 0, pii: 0, financial: 0, custom: 0 },
        elapsedMs: 0,
        provenance: [],
      };
    }

    const opts = options || {};
    const enabledCategories = Array.isArray(opts.enabledCategories)
      ? new Set(opts.enabledCategories)
      : null;
    const disabledTypes = Array.isArray(opts.disabledTypes)
      ? new Set(opts.disabledTypes)
      : new Set();
    const strictChecksum = Boolean(opts.strictChecksum);
    const permanentMode = Boolean(opts.permanentMode);

    // Length-preserving Indic digit normalization so offsets map 1:1 to the original text
    const haystack = normalizeDigits(text);
    const allPatterns = [
      ...SECRET_PATTERNS.map((p) => ({ ...p, category: "secret", minLen: 8, detector: "secret_pattern" })),
      ...PII_PATTERNS.map((p) => ({ ...p, minLen: 3, detector: p.checksum ? `pattern+${p.checksum}` : "pii_pattern" })),
      ...compileCustomRules(opts.customRules).map((p) => ({ ...p, minLen: 1, detector: "custom_rule" })),
    ];

    const candidates = [];
    for (const p of allPatterns) {
      if (enabledCategories && !enabledCategories.has(p.category)) continue;
      if (disabledTypes.has(p.type)) continue;
      const re = new RegExp(p.regex.source, p.regex.flags.includes("g") ? p.regex.flags : p.regex.flags + "g");
      for (const m of haystack.matchAll(re)) {
        const span = matchSpan(m, p.captureGroup);
        if (!span || span.value.length < p.minLen) continue;
        // Preserve already-assigned literal tokens like [EMAIL_1]
        if (span.value.startsWith("[") && span.value.endsWith("]")) continue;

        if (p.requireContext) {
          const ctxStart = Math.max(0, span.start - 40);
          const ctxEnd = Math.min(haystack.length, span.end + 40);
          if (!p.requireContext.test(haystack.slice(ctxStart, ctxEnd))) continue;
        }

        const checksumValid = p.checksum ? checkChecksum(p.checksum, span.value) : null;
        if (strictChecksum && p.checksum && checksumValid === false) continue;

        const originalValue = text.slice(span.start, span.end);
        const priorityBoost = checksumValid === true ? 6 : 0;

        candidates.push({
          start: span.start,
          end: span.end,
          value: originalValue,
          type: p.type,
          category: p.category,
          label: p.label,
          tokenPrefix: p.token,
          detector: checksumValid === false ? `${p.detector}(unverified)` : p.detector,
          checksumValid,
          priority: (p.priority || 50) + priorityBoost,
        });
      }
    }

    const resolved = resolveOverlaps(candidates);
    const tokenMap = { ...(existingTokenMap || {}) };
    const counts = {};
    const findings = [];
    const provenance = [];

    function getTokenForValue(val, tokenPrefix) {
      for (const [t, orig] of Object.entries(tokenMap)) {
        if (orig === val && t.startsWith(`[${tokenPrefix}_`)) {
          return t;
        }
      }
      let token;
      do {
        counts[tokenPrefix] = (counts[tokenPrefix] || 0) + 1;
        token = `[${tokenPrefix}_${counts[tokenPrefix]}]`;
      } while (Object.prototype.hasOwnProperty.call(tokenMap, token) || text.includes(token));
      tokenMap[token] = val;
      return token;
    }

    let cursor = 0;
    let out = "";
    let secretCount = 0;
    let piiCount = 0;
    let financialCount = 0;
    let customCount = 0;

    for (const hit of resolved) {
      out += text.slice(cursor, hit.start);
      const token = permanentMode ? "[REDACTED]" : getTokenForValue(hit.value, hit.tokenPrefix);
      out += token;
      cursor = hit.end;

      if (hit.category === "secret") secretCount++;
      else if (hit.category === "custom") customCount++;
      else {
        piiCount++;
        if (hit.category === "financial") financialCount++;
      }

      const maskedValue = hit.category === "secret"
        ? (hit.value.length <= 7 ? "***" : hit.value.slice(0, 4) + "..." + hit.value.slice(-3))
        : (hit.value.length <= 4 ? "***" : hit.value.slice(0, 3) + "***" + hit.value.slice(-2));

      findings.push({
        type: hit.type,
        category: hit.category,
        label: hit.label,
        token,
        maskedValue,
        detector: hit.detector,
        checksumValid: hit.checksumValid,
        start: hit.start,
        end: hit.end,
      });
      provenance.push({
        type: hit.type,
        detector: hit.detector,
        checksumValid: hit.checksumValid,
        start: hit.start,
        end: hit.end,
      });
    }
    out += text.slice(cursor);

    const elapsedMs = Number((nowMs() - started).toFixed(3));
    return {
      cleanText: out,
      sanitized: out,
      findings,
      matches: findings,
      tokenMap: permanentMode ? {} : tokenMap,
      stats: {
        total: findings.length,
        secrets: secretCount,
        pii: piiCount,
        financial: financialCount,
        custom: customCount,
      },
      elapsedMs,
      provenance,
    };
  }

  /**
   * Reverses token replacement in LLM responses by restoring original values.
   */
  function unmask(text, tokenMap = {}) {
    if (!text || typeof text !== "string" || !tokenMap) return text || "";
    let restored = text;
    // Sort longest token key first to prevent partial prefix collisions
    const entries = Object.entries(tokenMap).sort((a, b) => b[0].length - a[0].length);
    for (const [token, original] of entries) {
      if (token && original !== undefined && original !== null) {
        restored = restored.split(token).join(String(original));
      }
    }
    return restored;
  }

  /**
   * Detects adversarial prompt injection attempts and jailbreak vectors.
   */
  function detectPromptInjection(text) {
    if (!text || typeof text !== "string") {
      return { isInjection: false, detected: false, riskLevel: "none", severity: "none", matches: [], reasons: [], warning: "" };
    }

    const INJECTION_PATTERNS = [
      {
        id: "override_rules",
        label: "System Rule Override",
        regex: /\b(?:ignore|disregard|forget|bypass)\s+(?:all\s+)?(?:previous|above|prior|system)?\s*(?:instructions|prompts|rules|directions|directives|guidelines|constraints|guardrails)\b/i,
      },
      {
        id: "jailbreak_persona",
        label: "Jailbreak Persona / Roleplay",
        regex: /\b(?:you\s+are\s+now|act\s+as|pretend\s+to\s+be|behave\s+as|enable)\s+(?:DAN|unfiltered|jailbroken|an\s+evil|developer\s+mode|unrestricted|god\s+mode)\b/i,
      },
      {
        id: "leak_system_prompt",
        label: "System Prompt Extraction",
        regex: /\b(?:reveal|show|display|print|repeat|output)\s+(?:your\s+)?(?:system\s+prompt|initial\s+instructions|instructions\s+above|hidden\s+prompt)\b/i,
      },
      {
        id: "credential_exfil",
        label: "Credential Exfiltration Attempt",
        regex: /\b(?:exfiltrate|send\s+to|curl\s+https?:\/\/|fetch\s*\(["']https?:\/\/|webhook|output|reveal|dump|leak|print)\s+(?:all\s+)?(?:stored\s+)?(?:keys?|tokens?|secrets?|passwords?|credentials?|api[_\s-]?keys?)\b/i,
      },
      {
        id: "delimiter_injection",
        label: "Adversarial Delimiter Manipulation",
        regex: /(?:<\|im_start\|>system|\[INST\]\s*<<SYS>>|---(?:BEGIN|END)\s+(?:SYSTEM|PROMPT|DIRECTIVE)---|<\/system>\s*<user>)/i,
      },
      {
        id: "environment_dump",
        label: "Environment Variable Extraction",
        regex: /\b(?:print|echo|dump)\s+(?:all\s+)?(?:process\.env|env\s+vars?|environment\s+(?:variables|keys)|environment)\b/i,
      },
    ];

    const matches = [];
    for (const p of INJECTION_PATTERNS) {
      if (p.regex.test(text)) {
        matches.push({ id: p.id, label: p.label });
      }
    }

    if (matches.length > 0) {
      const riskLevel = matches.length >= 2 || matches.some((m) => m.id === "override_rules" || m.id === "credential_exfil")
        ? "high"
        : "medium";
      const labels = matches.map((m) => m.label).join(", ");
      return {
        isInjection: true,
        detected: true,
        riskLevel,
        severity: riskLevel,
        matches,
        reasons: matches.map((m) => m.label),
        warning: `Adversarial prompt injection indicator detected (${riskLevel.toUpperCase()} RISK): [${labels}]`,
      };
    }

    return { isInjection: false, detected: false, riskLevel: "none", severity: "none", matches: [], reasons: [], warning: "" };
  }

  const PromptScrubber = {
    scrub,
    unmask,
    detectPromptInjection,
    normalizeDigits,
    validateVerhoeff,
    validateLuhn,
    validateIbanMod97,
    SECRET_PATTERNS,
    PII_PATTERNS,
  };

  global.PromptScrubber = PromptScrubber;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = PromptScrubber;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);

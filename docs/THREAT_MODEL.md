# VisionVault Threat Model

**Scope:** Browser extension (`extension/`), optional FastAPI planner (`server/`), static public site (`public/`, `isro-panel/`), and local document/prompt processing modules.
**Disclaimer:** ISRO-themed demo portals are fictional test fixtures with synthetic records and no official affiliation.

## 1. Protected Assets

1. **Personal Identifiable Information (PII) & financial identifiers** (Aadhaar, VID, PAN, IFSC, UPI, payment cards, IBAN, GSTIN, passports, driving licenses, emails, phones).
2. **Secrets & credentials** (API keys, private keys, JWTs, database URIs, `.env` secrets, passwords).
3. **Encrypted Vault contents** and user PIN/passphrase material.
4. **Browser session integrity** (preventing unauthorized navigation, form submissions, or unintended uploads).
5. **Audit evidence** stored locally inside the browser profile.

## 2. Trust Boundaries

| Boundary | Trusted Side | Untrusted Side | Enforcement |
| --- | --- | --- | --- |
| TB-1: Webpage ↔ Extension Content Script | Extension isolated world | Host page DOM, scripts, frames, user-editable inputs | DOM-safe rendering (`textContent`), protocol filtering, untrusted content warning, cross-origin iframe rejection |
| TB-2: Extension Local Memory ↔ Remote Planner | On-device detectors, vault, policy gate | Planner server & remote LLM APIs | Fail-closed image gate, metadata/nested string inspection, vault-field indirection, explicit `allowed_providers` enforcement |
| TB-3: Planner Server Ingress | Internal FastAPI app | Network callers / browsers | Bearer token auth (`hmac.compare_digest`), loopback-only default without token, explicit CORS allowlist, 12 MiB body cap, 120 req/min rate cap |
| TB-4: Document Input ↔ Redaction Engine | Verified UTF-8 / text-layer PDF bytes | Uploaded/dropped files | Magic-header check, `/Encrypt` rejection, binary NUL rejection, extension allowlist, deflate output size cap (32 MiB), corrupted-stream rejection |
| TB-5: Vault Rest Storage ↔ Memory Session | Unlocked session (PIN-protected) | Disk / browser profile inspection | AES-256-GCM authenticated encryption, PBKDF2-HMAC-SHA256 (310,000 iterations), CSPRNG-only salt/IV, configurable auto-lock & memory cleanup |

## 3. Attack Surfaces & Mitigations

| Attack Surface | Threat | Mitigation Implemented |
| --- | --- | --- |
| **DOM-based XSS** | Untrusted filenames, mission fields, or scrubbed HTML rendered via `innerHTML` | Strict CSP (`script-src 'self'`) on homepage; `textContent` / DOM creation in `showProcessingOverlay`, Redaction Lab preview, and portal tables |
| **Prompt Injection** | Malicious webpage instructions overriding planner or attempting credential exfiltration | `PromptScrubber.detectPromptInjection()` flags override/exfil/delimiter vectors; background outbound checks block injection indicators; planner treats page content as untrusted data |
| **Unsafe Navigation** | Redirects to `javascript:`, `file:`, `data:` or blocked domains | `PolicyEngine.evaluateNavigation()` restricts to `http:`/`https:`, evaluates `blockedDomains` before `allowedDomains` |
| **Sensitive Data Leakage** | Raw PII, secrets, or unverified pixels sent to AI providers | Verhoeff (Aadhaar), Luhn (cards), Mod-97 (IBAN), Indic digit normalization (Devanagari/Tamil/Bengali/etc.), span-based overlap resolution, fail-closed image guard |
| **Vault Key-Management Weakness** | Weak PRNG, low KDF cost, indefinite unlocked session, hardcoded fallback keys | Removed `Math.random()` from `vault.js`, removed zero-byte fallback in `vault-crypto.js`, removed hardcoded device key fallback, upgraded PIN hash & backup KDF to PBKDF2-HMAC-SHA256 (310,000 iterations) with legacy SHA-256 auto-migration, configurable auto-lock |
| **Silent AI Fallback** | Deterministic rules masquerading as AI inference | Explicit `execution_mode: "strict"` / `require_ai: true` returns HTTP 503 with `attempts` and `skipped` diagnostics; responses expose `provider`, `model`, `source`, `latency_ms`, `usage` |
| **Unsafe File Parsing** | Encrypted/corrupted PDFs, zip/deflate bombs, binary masquerading as text | Header checks, `/Encrypt` rejection, 32 MiB inflate cap, explicit corrupted-stream warnings (no raw compressed bytes emitted), binary NUL rejection, metadata-free clean PDF export |
| **Custom Regex ReDoS** | Catastrophic backtracking from user-supplied policy rules | `PolicyEngine.isUnsafeRegexPattern()` rejects oversized patterns and nested quantifiers |
| **Supply Chain** | Known dependency vulnerabilities or tampered release packages | `npm audit`, `pip-audit`, reproducible deterministic ZIP builds with `SHA256SUMS`, generated CycloneDX SBOM (`docs/sbom.json`) |

## 4. Known Residual Risks & Limitations

1. **Broad extension permissions:** `extension/manifest.json` retains `<all_urls>` and `debugger` because Chrome panel screenshot capture and trusted input require them.
2. **Device-only vault mode:** Without a user PIN, the device-local encryption key resides in the same `chrome.storage.local` profile as the ciphertext. Set a PIN to protect storage against offline inspection.
3. **JavaScript heap hygiene:** Strings in V8 are immutable; `lockVault()` overwrites object entries and drops references as best-effort cleanup, but cannot guarantee physical RAM zeroization.
4. **Detection completeness:** Regex, checksum, UltraFace (ONNX), and Tesseract (`eng+hin`) detectors can miss obfuscated text, unsupported scripts (e.g. Tamil image OCR without `tam.traineddata`), canvas graphics, or novel secret formats.
5. **Scanned PDFs:** Image-only PDFs without a text layer are rejected explicitly; no PDF page rasterizer is bundled.
6. **Chat-site DOM interception:** `initInPageShield()` supports explicit host adapters (`chatgpt.com`, `chat.openai.com`, `claude.ai`, `gemini.google.com`, `deepseek.com`, `perplexity.ai`, `poe.com`, `huggingface.co`, `copilot.microsoft.com`); it does not intercept arbitrary browser traffic or site background requests.
7. **Firefox build:** Unsigned experimental MV3 package; runtime behavior, signing, and offscreen compatibility require manual browser verification.
8. **Single-process rate limit:** `PlannerPolicy` limits 120 req/min per process; multi-replica deployments need shared ingress rate limiting.

# VisionVault

**A local-first AI privacy and reviewed browser automation platform.**

[![VisionVault CI](https://github.com/NateshKannaR/VisionVault/actions/workflows/ci.yml/badge.svg)](https://github.com/NateshKannaR/VisionVault/actions/workflows/ci.yml)

VisionVault scans browser tabs and documents locally before sensitive data can leave your device. It combines DOM inspection, bundled ONNX face detection (UltraFace RFB-320), local OCR (`eng+hin` Tesseract WASM), Indic numeral normalization, checksum validation (Verhoeff, Luhn, Mod-97), an AES-256-GCM encrypted vault, an execution-layer policy engine, and optional multi-provider AI planning.

The public website runs the same `PromptScrubber` engine in browser memory for its interactive Redaction Lab. The ISRO-themed portals are **fictional demonstration environments using synthetic data only** with no official affiliation.

![VisionVault public site with its interactive redaction lab](docs/redaction-lab.png)

[Watch a short demo of the redaction lab](docs/redaction-lab.mp4).

## Quickstart

### Build and preview the public site

Requires Node.js **22.12+** (tested on Node v26.13.1 in this revision).

```sh
npm ci
npm run build
npm run preview
```

Visit the [deployed VisionVault demo](https://isrovisionvault.vercel.app/) or [local preview](http://127.0.0.1:8080/).

| Artifact under `dist/site/` | Contents |
| --- | --- |
| `index.html`, `assets/` | Static site, theme switcher, architecture visualization, local scrubber & quick file check |
| `downloads/visionvault-chromium.zip` | Reproducible Manifest V3 package for Chrome, Edge, Brave, and Chromium |
| `downloads/visionvault-firefox.zip` | Experimental unsigned Manifest V3 package for Firefox |
| `downloads/SHA256SUMS` | SHA-256 digests for both archives |

### Install the extension

1. Download or extract `visionvault-chromium.zip` (or select the repository's `extension/` directory).
2. Open `chrome://extensions` (or `edge://extensions`), enable **Developer mode**, and click **Load unpacked**.
3. Open a regular webpage, open the VisionVault side panel, and click **Scan active tab**.

For Firefox Developer/Nightly, run `npm run build:firefox` and load `extension-firefox/manifest.json` via `about:debugging#/runtime/this-firefox` (unsigned temporary add-on).

### Optional FastAPI planner server

Requires Python **3.12+**:

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install -r server/requirements.txt
cp server/.env.example server/.env
uvicorn main:app --app-dir server --host 127.0.0.1 --port 8000
```

## Architecture & Privacy Data Flow

```mermaid
flowchart LR
    A[Browser Tab / File] --> B[Local Detection: DOM + UltraFace ONNX + OCR + Checksums]
    B --> C[Span Overlap Resolution + Indic Digit Normalization]
    C --> D[AES-256-GCM Vault & Token Map]
    D --> E[Enterprise Policy Gate + User Review]
    E -->|Offline mode| F[Deterministic Rules Planner]
    E -->|Hybrid / Strict AI mode| G[Authenticated Planner API]
    G --> H[Ollama / OpenAI-Compat / OpenRouter / Gemini]
    F --> I[Validated Browser Actions]
    H --> I
    I -->|Local-only vault resolution| A
    G -. local metadata log .-> J[Browser Audit Log]
```

## Execution Modes

| Mode | Behavior |
| --- | --- |
| **Offline** | Local detectors and deterministic rules only; zero planner network requests |
| **Hybrid** | Local masking & policy gating; sanitized context sent to allowed providers with rules fallback if unavailable |
| **Strict AI** | Requires a usable configured AI provider response (`require_ai: true` or `execution_mode: "strict"`); returns HTTP 503 with `attempts` & `skipped` diagnostics instead of silent fallback |

## Planner API Summary

| Endpoint | Auth | Purpose |
| --- | --- | --- |
| `GET /livez` | None | Liveness probe |
| `GET /health` | Bearer token (or loopback) | Configured backend, active chain, model names, circuit-breaker cooldowns |
| `GET /api/providers/status` | Bearer token (or loopback) | Per-provider configured/reachable/cooldown state (never exposes API keys) |
| `POST /api/agent/plan` | Bearer token (or loopback) | Decompose multi-clause instructions into bounded milestones |
| `POST /api/agent/step` | Bearer token (or loopback) | Single-step planning with `provider`, `model`, `source`, `latency_ms`, `usage`, `mode`, `allowed_providers` policy enforcement |
| `POST /api/agent/step/stream` | Bearer token (or loopback) | SSE streaming equivalent of `/api/agent/step` |
| `POST /plan-action` | Bearer token (or loopback) | Legacy alias of `/api/agent/step` |

## Feature Status Matrix

| Capability | Status | Notes |
| --- | --- | --- |
| Prompt & Secret Scrubber (`extension/prompt-scrubber.js`) | Implemented & unit tested | Indic digits (10 scripts), Verhoeff/Luhn/Mod-97 checksum provenance, overlap resolution, expanded secrets, custom rules, permanent mode, measured `elapsedMs` |
| Document Scrubber (`extension/pdf-scrubber.js`) | Implemented & unit tested | Text-layer PDF extraction, encrypted/binary/corrupted-stream rejection, metadata detection & stripping, clean PDF-1.4 export; no PDF page rasterizer for scanned PDFs |
| Enterprise Policy Engine (`extension/policy-engine.js`) | Implemented & unit tested | Allow/block domains, provider enforcement, category toggles, ReDoS-guarded custom regex, upload limits, conflict detection, import/export |
| Encrypted Vault (`extension/vault.js`, `vault-crypto.js`) | Implemented & unit tested | AES-256-GCM, PBKDF2-HMAC-SHA256 (310,000 iterations), legacy SHA-256 PIN auto-migration, zero `Math.random()`, CSPRNG fail-closed, configurable auto-lock |
| AI Chat Firewall (`extension/content.js`) | Implemented | Explicit host adapters: ChatGPT, Claude, Gemini, DeepSeek, Perplexity, Poe, HuggingFace, Copilot (DOM-safe overlay) |
| Multi-Provider Server (`server/main.py`) | Implemented & tested | Ollama, OpenAI-compatible self-hosted, OpenRouter, Gemini, rules; strict mode, circuit breaker, policy enforcement, latency & token reporting |
| Live Ollama Inference | Partial | Live `qwen2.5:7b` executed in strict mode (10.19s, 738 prompt / 39 eval tokens); value extraction accuracy on test prompt was imperfect |
| Chromium Extension | CI-configured MV3 | WASM SIMD acceleration (optional WebGPU JSEP build not bundled) |
| Firefox Extension | Experimental | Unsigned MV3 package; runtime validation pending |
| Security & Supply Chain | Documented & generated | See [`docs/THREAT_MODEL.md`](docs/THREAT_MODEL.md) and [`docs/sbom.json`](docs/sbom.json) (`npm run sbom`) |

## Browser Compatibility

| Browser | Status |
| --- | --- |
| Google Chrome / Chromium / Brave / Edge | Supported MV3 target (`visionvault-chromium.zip`) |
| Mozilla Firefox | Experimental unsigned MV3 build (`visionvault-firefox.zip`) |

## Verification & Supply Chain

```sh
npm test                                    # 18 automated JS suites
npm run sbom                                # Regenerate CycloneDX docs/sbom.json
npm run build                               # Build static site & reproducible ZIPs
python3 eval/check-release.py               # Verify ZIP checksums & site parity
npm audit --audit-level=high                # Node dependency audit
server/.venv/bin/python eval/test-fallback-chain.py
server/.venv/bin/python eval/test-planner-http.py
```

See [`FINAL_VERIFICATION.md`](FINAL_VERIFICATION.md) for the complete verification report with honest `PASS` / `PARTIAL` / `FAIL` / `NOT TESTED` classifications and [`LIMITATIONS.md`](LIMITATIONS.md) for known boundaries.

## Technical Overview (for Engineering Interviews)

- **Cybersecurity:** Defense-in-depth trust boundaries separating untrusted webpage DOM from local AES-256-GCM vault state and optional remote planners; constant-time bearer auth and PIN verification; fail-closed CSPRNG and image gates; DOM-safe rendering with strict CSP (`script-src 'self'`); explicit threat model covering residual risks.
- **Full-Stack:** Shared isomorphic sanitizer (`prompt-scrubber.js`) powering both the Chrome MV3 extension and zero-upload public site; deterministic reproducible packaging via `fflate` with SHA-256 verification; FastAPI planner with bounded request policy, SSE streaming parity, and strict execution modes.
- **AI / ML:** Hybrid local perception (UltraFace-RFB-320 ONNX + Tesseract WASM + deterministic checksums) paired with multi-provider orchestration (Ollama, OpenAI-compatible self-hosted, OpenRouter, Gemini), circuit breakers, real latency/usage telemetry, and prompt-injection detection.

## Disclaimer & License

MIT License. The ISRO-themed employee, HR, and intranet portals are fictional test fixtures using synthetic data with no official affiliation.

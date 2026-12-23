# VisionVault 1.2.0 review

**Decision — hold release.** Draft PR #5 targets main from upgrade/local-first-verification. The baseline is 58ef7f6. Use only synthetic values in the sample portals. The project has no official ISRO affiliation.

PASS means the specified check succeeded. PARTIAL means a capability or its coverage has known gaps. FAIL means a check failed. NOT TESTED means the required environment or evidence was missing. These results cover the branch and its fixtures. They cannot establish general detection accuracy, regulatory compliance or absence of leakage.

## Verification matrix

| Capability | Status | Evidence and boundary |
|---|---|---|
| Dependency installation and build | PASS | Clean npm install and npm run build with Node 24.22.3. |
| Existing npm suite | PASS | All 17 scripts ran through the portal test, including 302 planner checks, 49 guard checks, 24 PII checks, encryption, PDF parsing, MCP, UI wiring and vision assets. |
| Chromium extension | PASS | Chrome for Testing 159.0.8154.112 loaded the unpacked MV3 source. npm run test:browser exercised package downloads, local capture, stale reviews, panel navigation, backup, restoration, masking and network inspection. |
| Live synthetic workflow | PASS | VV_HEADLESS=1 npm run verify passed 35 checks. The run used local rules. It sent no planner bodies. Its network assertions alone cannot demonstrate remote safety. |
| Planner HTTP | PASS | Five Uvicorn tests including strict JSON, legacy and SSE failure paths. Fourteen separate server contract assertions against a running local process. |
| Provider dispatch | PASS | 22 Python assertions with provider doubles in eval/test-fallback-chain.py. |
| Ollama | FAIL | eval/test-live-providers.py could not reach the local endpoint. No inference verified. |
| Gemini and OpenRouter | NOT TESTED | No configured provider keys. Token counters are populated only from provider response fields. |
| DOM, local face and OCR | PARTIAL | Synthetic screenshot masking passed, including avatar and text regions. This does not isolate each detector's recall. The face model is UltraFace. UI geometry remains heuristic. |
| Scanned documents | PARTIAL | Image OCR and text-layer PDF extraction exist. Image-only PDFs are rejected. No PDF page rasterizer or multilingual assessment. |
| Indian identifiers and secrets | PARTIAL | IFSC, PAN, payment data and key fixtures exercised. Coverage depends on formatting. Held-out recall and precision have not been established. |
| Outgoing body checks | PASS | Local HTTP receiver observed the expected metadata request. Seven negative cases stayed local, including nested values, custom terms and an unverified image. No live hosted image request was made. |
| Dashboard | PARTIAL | Scan counters, permissions, mode, last provider, blocked count and filterable outbound log. Block events are bounded separately. No consolidated timeline for all decisions. |
| Evidence exports | PARTIAL | Local scan and synthetic text reports include version, scope and SHA-256. A checksum detects changed bytes only with a trusted comparison. The separate network export can contain sensitive context. |
| Vault and restoration | PARTIAL | PIN expiry, encrypted backup and restore tests passed. Extension views may retain already displayed data. Device-only keys share the browser profile with ciphertext. The lock does not protect a compromised browser profile. |
| Automation approvals | PARTIAL | Risky clicks and non-search Enter pause for approval. Target labels are imperfect. Legitimate dynamic changes can require another scan. No guarantee across arbitrary sites, pop-ups or synthetic events. |
| Mission extraction | PARTIAL | Explicit table keys from the expected HTTPS source only. Unit fixtures test input and missing evidence. Unstructured prose and changed pages can be unavailable. No live government workflow tested. |
| Demo portal | PARTIAL | Local session, roles, messaging, form operations and sign-out passed. Vercel is static with local storage. No production identity, multi-user database or complete CRUD service. |
| Permissions | PARTIAL | Restricting hosts to HTTP and HTTPS broke screenshot capture from the panel. Restored all-URL access. Debugger permission remains for browser input. Optional-host design needs a different capture workflow. |
| Responsive and accessible UI | PARTIAL | Keyboard, focus and tabs exercised in Chromium. Checked 19 portal navigation targets and five local form previews. Four pages fit at widths of 320, 375, 768 and 1440 pixels. Recomputed all three text evidence checksums. No full screen-reader audit or exhaustive button and input matrix. |
| Firefox | NOT TESTED | Package built and checked. Runtime, signing, offscreen compatibility and permission prompts remain unverified. |
| Supply chain | PASS | npm audit reported zero known vulnerabilities. pip-audit reported no known vulnerabilities after removing the optional Pillow converter. This scope excludes bundled models and vendored JS. |
| Packages | PASS | Two builds produced identical SHA256SUMS. eval/check-release.py checks ZIP integrity, version and bundled background script. |
| Vercel preview | PASS | Deployment for 3a8c1f6 matched 12 expected pages, assets and packages plus nine redirect checks. Exact HTML comparison excludes the appended Vercel feedback script. Recheck the newest revision with the deployment job. |
| Production parity | NOT TESTED | Production is on the previous release. No main merge or production promotion authorized. |
| Complete manual review and secret clearance | PARTIAL | Targeted source review and automated hygiene checks. No exhaustive audit of every third-party file, historical commit, dependency, fixture or possible secret. |
| Benchmarks | PARTIAL | Missing values render as n/a. The archived report is historical. No fresh benchmark corpus run or independent evaluation. |

## Implementation findings

Line references point to the indicated baseline or changed source. The generated copies in public and isro-panel share the corresponding source fixes.

| Source and line | Severity | Issue | Disposition |
|---|---|---|---|
| public/index.html 3318, 3928, 3981, 4108 at baseline | High | Simulated budget and attack results, random latency, fixed object count, unsupported attestation | Removed staged panels from all three homepages. public/assets/site.js 139 runs scoped synthetic checks and measures actual bytes and time. No trained UI model is bundled. |
| extension/vision/vitScreenDetector.js 1, 146 | Medium | Heuristics labelled as neural inference | Reports JavaScript and geometry heuristics. Scores are heuristic weights, not measured probabilities. |
| extension/privacy-firewall.js 311, 384 | High | Preset entropy, recovery claims and unconditional success | Requires an RGBA buffer. Returns measured statistics or unavailable. Removed invented recovery rates. |
| extension/content.js 2466, 2502, 2515 | High | Intercepted file failures could forward original content | Reject failed scans, ask before attaching processed output, drop original filename. File interception cannot control arbitrary webpage scripts. |
| extension/content.js 2740–3050 | High | Automatic restoration, clipboard substitution and hidden raw text in shared page DOM | Removed automatic restoration and hidden values. Require a trusted click and confirmation to copy private data. |
| extension/background.js 564–700 | High | Nested sensitive strings and budget failures needed explicit blocking | Inspect metadata values, reject injection indicators and custom terms, require detector evidence for images, store bounded block metadata. |
| extension/background.js 235, 1503, 2200 | High | Unsafe destinations, silent fallback and stale approvals | Restrict navigation protocols, stop strict runs, recheck approved targets. Destination trust remains task-dependent. |
| extension/vault.js 209, 402, 464 | High | Indefinite in-memory PIN and legacy plaintext paths | Five-minute cached PIN expiry. Removed plaintext save fallbacks in panel and worker. |
| extension/offscreen.js 65, 100, 122 | High | OCR failure could appear successful and adapter presence implied backend use | Propagate detector failure and remove unsupported ViT backend status. |
| extension/task-planner.js 1560, 1596 | High | Fixed mission values and assumed successful extraction | Require source evidence. Example mission values moved into tests. |
| extension/popup.js 1988, extension/audit-log.js 99 | Medium | Missing routing, permission, block and usage evidence | Added runtime summary and history. Recorded request bodies and masked images remain local and should be cleared after review. |
| server/main.py 161, 1213, 2004 | High | Silent deterministic fallback and ambiguous route metadata | rules_plan, explicit source and attempts, strict mode with HTTP 503. Legacy tier mock is retained for clients. |
| server/app/http_policy.py 18, 55 | Medium | No planner rate cap | 120 authenticated or local planning requests per minute per process. Multiple replicas need shared enforcement. |
| server/requirements.txt 5 at baseline | High | Pillow 13.0.0 flagged by pip-audit for CVE-2026-137940 | Removed optional image conversion. Ollama vision may consume more memory with original masked PNGs. |
| extension/manifest.json 6–23, manifest.firefox.json 12–22 | High | Broad capture permissions | Residual risk documented above. |
| vercel.json 67 | Medium | Overly permissive defaults and JS evaluation | Removed unsafe-eval, restricted connections and framing. Homepage also disallows inline scripts. Demo pages still require inline code. |
| employee-portal.html 3027, hr-portal.html 1327, 1390 | High | User-entered values rendered into HTML and missing values invented | Escape mission display text, require identifiers, remove fabricated input defaults and use reserved example email domains. |
| isro-panel/server.js 312–400 | Medium | Local demo endpoints absent from static hosting | Clearly label storage scope and use local demo calls only on loopback. No official services are connected. |
| eval/generate-report.js 61–66, 170 | Medium | Missing benchmark fields printed as undefined or zero | Render unavailable fields as n/a. |
| package.json 3, .github/workflows/ci.yml 13 | Medium | Version drift and missing deployment checks | Align 1.2.0 manifests and package metadata. Gate artifact upload on planner, browser, dependency and deployment checks. Repository branch protection is separate. |
| isro-panel/vercel.json 3, scripts/build-site.js 104 | High | Preview aliases returned 404 because the active Vercel root lacked routing and demo-page.html | Added redirects, deployed headers, copied demo page and extended deployment checks. |
| demo-page.html 442 and isro-intranet-demo.html 349 before final cleanup | High | Static safety indicators and form toasts implied measured safety or saved records | Replaced with counts of populated fields and explicit local preview wording. Intranet messages use textContent. |
| scripts/preview-site.js 40 | Medium | Local walkthrough seeking could time out because the server ignored byte ranges | Added single-range support and 206 and 416 tests. All four chapter controls reached their targets locally. |

## Reproduction

Use Python 3.12 and Node 22 or newer. Install the pinned server dependencies in an isolated environment. Set VV_CHROME to the Chrome for Testing executable if needed.

```sh
npm ci
npm run build
npm test
npm run test:browser
VV_HEADLESS=1 npm run verify
python eval/test-fallback-chain.py
python eval/test-planner-http.py
npm audit
pip-audit -r server/requirements.txt
python eval/check-release.py
```

For the HTTP contract start the local planner on 127.0.0.1 port 8000 with providers disabled, then run `python eval/test-server-contract.py`. For optional real inference, configure server-side provider access and run `python eval/test-live-providers.py`. This sends a synthetic search task and may incur provider charges. An unavailable provider or skipped test yields a nonzero status. To compare a deployed revision run `python eval/check-release.py "$PREVIEW_URL"` after building the same commit.

# Contributing to VisionVault

Use Node.js 22.12 or later and install the locked dependencies with `npm ci`. Planner changes also need Python 3.12 and the dependencies in `server/requirements.txt`.

## Reproduce a problem locally

Use a synthetic sample in the redaction lab or a fixture under `eval/pages/`. When reporting a bug, include the browser and version, steps to reproduce, and the expected and actual behavior. Check screenshots, exported audits, and logs for private data before attaching them.

## Check your changes

- Run `npm test` for the extension and demo portal checks.
- Run `npm run build:vercel` after changing the extension or site. Include the refreshed files in `public/` and `isro-panel/` in the same pull request.
- Run `npm run test:browser` after building for changes to browser behavior. Set `VV_CHROME` to a Chrome for Testing binary if your usual browser is managed.
- From the repository root, use `python eval/test-fallback-chain.py` and `python eval/test-planner-http.py` for planner changes.

Describe what changed and list the checks you ran in the pull request. Add a synthetic fixture when a bug requires new coverage.

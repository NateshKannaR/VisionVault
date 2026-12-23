"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");

const root = path.resolve(__dirname, "..");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const lock = JSON.parse(fs.readFileSync(path.join(root, "package-lock.json"), "utf8"));
const reqLines = fs.readFileSync(path.join(root, "server", "requirements.txt"), "utf8")
  .split(/\r?\n/)
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith("#"));

const components = [];
const seen = new Set();

for (const [loc, info] of Object.entries(lock.packages || {})) {
  if (!loc || !info || !info.version) continue;
  const name = info.name || loc.replace(/^.*node_modules\//, "");
  const purl = `pkg:npm/${encodeURIComponent(name)}@${info.version}`;
  if (seen.has(purl)) continue;
  seen.add(purl);
  components.push({
    type: "library",
    name,
    version: info.version,
    scope: info.dev ? "optional" : "required",
    purl,
  });
}

for (const line of reqLines) {
  const m = line.match(/^([A-Za-z0-9_.\-]+)==([A-Za-z0-9_.\-+]+)$/);
  if (!m) continue;
  const [, name, version] = m;
  const purl = `pkg:pypi/${name.toLowerCase()}@${version}`;
  if (seen.has(purl)) continue;
  seen.add(purl);
  components.push({
    type: "library",
    name,
    version,
    scope: "required",
    purl,
  });
}

components.sort((a, b) => a.purl.localeCompare(b.purl));

const sbom = {
  bomFormat: "CycloneDX",
  specVersion: "1.5",
  version: 1,
  metadata: {
    component: {
      type: "application",
      name: pkg.name,
      version: pkg.version,
      description: pkg.description,
    },
    tools: [{ name: "visionvault-generate-sbom", version: "1.0.0" }],
  },
  components,
};

const outPath = path.join(root, "docs", "sbom.json");
fs.mkdirSync(path.dirname(outPath), { recursive: true });
const json = JSON.stringify(sbom, null, 2) + "\n";
fs.writeFileSync(outPath, json);
const sha256 = createHash("sha256").update(json).digest("hex");
console.log(`Generated docs/sbom.json (${components.length} components, sha256=${sha256})`);

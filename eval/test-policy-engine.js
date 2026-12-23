#!/usr/bin/env node
/**
 * test-policy-engine.js — Unit tests for enterprise policy validation,
 * conflict detection, import/export, and execution-layer enforcement.
 */

"use strict";

const assert = require("assert");
const PolicyEngine = require("../extension/policy-engine.js");

let passed = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`  ok   ${name}`);
    passed++;
  } catch (err) {
    console.error(`  FAIL ${name}`);
    console.error(`       ${err.message}`);
    process.exit(1);
  }
}

console.log("\nTesting Enterprise PolicyEngine\n");

test("Default policy validates cleanly with zero conflicts", () => {
  const res = PolicyEngine.validatePolicy(PolicyEngine.DEFAULT_POLICY);
  assert.strictEqual(res.valid, true);
  assert.deepStrictEqual(PolicyEngine.detectConflicts(res.policy), []);
});

test("Rejects invalid providers, categories, unsafe regex, and bad limits", () => {
  const bad = PolicyEngine.validatePolicy({
    allowedProviders: ["unknown-llm"],
    enabledCategories: ["magic"],
    customRules: [{ label: "bad", pattern: "(a+)+" }],
    maxUploadBytes: 100,
    retentionDays: -5,
  });
  assert.strictEqual(bad.valid, false);
  assert.ok(bad.errors.length >= 5, `Expected >=5 errors, got ${bad.errors.length}`);
});

test("Detects domain overlap, localOnly vs remote provider, and disabled category conflicts", () => {
  const res = PolicyEngine.validatePolicy({
    localOnly: true,
    allowedDomains: ["example.com", "app.corp.test"],
    blockedDomains: ["sub.example.com", "corp.test"],
    allowedProviders: ["offline", "gemini"],
    enabledCategories: [],
    retentionDays: 0,
  });
  assert.strictEqual(res.valid, true);
  const conflicts = PolicyEngine.detectConflicts(res.policy);
  const codes = new Set(conflicts.map((c) => c.code));
  assert.ok(codes.has("domain_overlap"));
  assert.ok(codes.has("local_only_vs_remote_provider"));
  assert.ok(codes.has("no_categories_enabled"));
  assert.ok(codes.has("zero_retention"));
});

test("Enforces navigation allow/block lists and blocks unsafe protocols", () => {
  const policy = PolicyEngine.validatePolicy({
    allowedDomains: ["docs.example.com", "app.example.com"],
    blockedDomains: ["blocked.docs.example.com"],
  }).policy;
  assert.strictEqual(PolicyEngine.evaluateNavigation(policy, "https://docs.example.com/page").allowed, true);
  assert.strictEqual(PolicyEngine.evaluateNavigation(policy, "https://blocked.docs.example.com/x").allowed, false);
  assert.strictEqual(PolicyEngine.evaluateNavigation(policy, "https://evil.example.org/").allowed, false);
  assert.strictEqual(PolicyEngine.evaluateNavigation(policy, "javascript:alert(1)").allowed, false);
  assert.strictEqual(PolicyEngine.evaluateNavigation(policy, "file:///etc/passwd").allowed, false);
});

test("Enforces localOnly and allowedProviders at execution layer", () => {
  const strictLocal = PolicyEngine.validatePolicy({
    localOnly: true,
    allowedProviders: ["offline", "ollama", "gemini"],
  }).policy;
  assert.strictEqual(PolicyEngine.evaluateProvider(strictLocal, "offline").allowed, true);
  assert.strictEqual(PolicyEngine.evaluateProvider(strictLocal, "ollama").allowed, true);
  assert.strictEqual(PolicyEngine.evaluateProvider(strictLocal, "gemini").allowed, false);

  const hybrid = PolicyEngine.validatePolicy({
    localOnly: false,
    allowedProviders: ["offline", "ollama", "openai_compat"],
  }).policy;
  assert.strictEqual(PolicyEngine.evaluateProvider(hybrid, "openai_compat").allowed, true);
  assert.strictEqual(PolicyEngine.evaluateProvider(hybrid, "openrouter").allowed, false);
});

test("Enforces upload size limits and import/export round-trip", () => {
  const exported = PolicyEngine.exportPolicy({
    ...PolicyEngine.DEFAULT_POLICY,
    name: "Corp Policy v1",
    maxUploadBytes: 2048,
    customRules: ["SECRET-CODENAME-77"],
  });
  const imported = PolicyEngine.importPolicy(exported);
  assert.strictEqual(imported.valid, true);
  assert.strictEqual(imported.policy.name, "Corp Policy v1");
  assert.strictEqual(PolicyEngine.evaluateUpload(imported.policy, 1024).allowed, true);
  assert.strictEqual(PolicyEngine.evaluateUpload(imported.policy, 4096).allowed, false);
  assert.strictEqual(PolicyEngine.importPolicy("{bad-json").valid, false);
});

console.log(`\nAll ${passed} PolicyEngine tests passed.\n`);

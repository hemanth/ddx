import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { startLocalServer } from './server-harness.mjs';
import {
  launchBrowserSession,
  openApp,
  getRuntimeCapabilities,
  ensureOpenJevReady
} from './browser-harness.mjs';
import { runContractChecks } from './contract-guard.mjs';
import { buildTier1Tests } from './tier1-features.mjs';
import { buildTier2Tests } from './tier2-boundaries.mjs';
import { buildTier3Tests } from './tier3-pairwise.mjs';
import { buildTier4Tests } from './tier4-vignettes.mjs';
import { buildTier5Tests } from './tier5-adversarial.mjs';

const VALID_MODELS = new Set(['qwen3-0.6b', 'minicpm5-2b', 'qwen3.5-4b']);

export function getAllTests() {
  return [
    ...buildTier1Tests(),
    ...buildTier2Tests(),
    ...buildTier3Tests(),
    ...buildTier4Tests()
  ];
}

export function validateTestRegistry(tests) {
  assert.equal(tests.length, 102, `Expected 102 total E2E tests, found ${tests.length}`);
  const seenIds = new Set();
  const counts = { 1: 0, 2: 0, 3: 0, 4: 0 };

  for (const t of tests) {
    assert.ok(t.id && typeof t.id === 'string', 'Every test must have a non-empty string id');
    assert.ok(!seenIds.has(t.id), `Duplicate test id detected: ${t.id}`);
    seenIds.add(t.id);
    assert.ok([1, 2, 3, 4].includes(t.tier), `Invalid tier ${t.tier} on test ${t.id}`);
    assert.ok(t.feature && typeof t.feature === 'string', `Missing feature on test ${t.id}`);
    assert.ok(t.description && typeof t.description === 'string', `Missing description on test ${t.id}`);
    assert.equal(typeof t.run, 'function', `Test ${t.id} missing runnable function`);
    counts[t.tier] += 1;
  }

  assert.equal(counts[1], 40, `Expected 40 Tier 1 tests, got ${counts[1]}`);
  assert.equal(counts[2], 40, `Expected 40 Tier 2 tests, got ${counts[2]}`);
  assert.equal(counts[3], 12, `Expected 12 Tier 3 tests, got ${counts[3]}`);
  assert.equal(counts[4], 10, `Expected 10 Tier 4 tests, got ${counts[4]}`);

  return counts;
}

function writeJsonReport(reportPath, payload) {
  if (!reportPath) return;
  const resolved = path.resolve(reportPath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, JSON.stringify(payload, null, 2));
}

function filterTests(allTests, { tierEnv, testIdEnv }) {
  let selected = allTests;
  let pool = allTests;
  if (tierEnv && tierEnv !== 'all') {
    if (tierEnv === 'contract') {
      selected = selected.filter((t) => t.feature === 'F-E8');
    } else if (tierEnv === '5') {
      const tier5 = buildTier5Tests();
      const seenT5 = new Set();
      for (const t of tier5) {
        assert.ok(t.id && typeof t.id === 'string', 'Every Tier 5 test must have an id');
        assert.ok(!seenT5.has(t.id), `Duplicate Tier 5 test id: ${t.id}`);
        seenT5.add(t.id);
        assert.equal(t.tier, 5, `Invalid tier on ${t.id}`);
        assert.equal(typeof t.run, 'function', `Test ${t.id} missing run()`);
      }
      selected = tier5;
      pool = tier5;
    } else {
      const tierNum = Number(tierEnv);
      if (![1, 2, 3, 4].includes(tierNum)) {
        throw new Error(`Invalid DDX_TIER="${tierEnv}". Expected all | 1 | 2 | 3 | 4 | 5 | contract.`);
      }
      selected = selected.filter((t) => t.tier === tierNum);
    }
  }
  if (testIdEnv && testIdEnv.trim()) {
    const wanted = new Set(
      testIdEnv
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    );
    selected = selected.filter((t) => wanted.has(t.id));
    for (const w of wanted) {
      if (!pool.some((t) => t.id === w)) {
        throw new Error(`Unknown test ID in DDX_TEST_ID: "${w}"`);
      }
    }
  }
  return selected;
}

async function runHarnessCheck(ctx, allTests, tierCounts) {
  const session = await ctx.openIsolatedSession();
  try {
    const { page, assertNoRuntimeErrors } = session;
    await openApp(page, ctx.baseUrl);
    const caps = await getRuntimeCapabilities(page);
    assert.equal(caps.crossOriginIsolated, true, 'HARNESS_CHECK: window.crossOriginIsolated must be true');
    assert.equal(caps.hasSharedArrayBuffer, true, 'HARNESS_CHECK: SharedArrayBuffer must be available');
    assert.equal(caps.hasWebAssembly, true, 'HARNESS_CHECK: WebAssembly must be available');

    const domCheck = await page.evaluate(() => ({
      hasNarrativeInput: Boolean(document.getElementById('clinical-narrative-input')),
      hasRunBtn: Boolean(document.getElementById('btn-run-diagnosis')),
      hasEngineSelect: Boolean(document.getElementById('engine-mode-select')),
      presetCount: document.querySelectorAll('#preset-pills .sample-pill').length
    }));
    assert.equal(domCheck.hasNarrativeInput, true, 'HARNESS_CHECK: missing #clinical-narrative-input');
    assert.equal(domCheck.hasRunBtn, true, 'HARNESS_CHECK: missing #btn-run-diagnosis');
    assert.equal(domCheck.hasEngineSelect, true, 'HARNESS_CHECK: missing #engine-mode-select');
    assert.ok(domCheck.presetCount >= 10, `HARNESS_CHECK: expected >=10 presets, got ${domCheck.presetCount}`);

    await assertNoRuntimeErrors();

    return {
      status: 'HARNESS_OK',
      mode: 'harness-check',
      baseUrl: ctx.baseUrl,
      modelId: ctx.modelId,
      registeredTests: allTests.length,
      tierCounts,
      executedTierTests: 0,
      note: 'HARNESS_OK: 102 tests registered and validated; runtime COOP/COEP, SharedArrayBuffer, DOM, and error-free load verified. Tier 1-4 tests were NOT executed in harness-check mode.',
      runtimeCapabilities: caps,
      domCheck
    };
  } finally {
    await session.close();
  }
}

async function runContractMode(ctx) {
  const staticResult = runContractChecks({ checkSync: process.env.DDX_CHECK_SYNC === '1' });
  const browserProbes = { ok: true, details: {} };

  const session = await ctx.openIsolatedSession();
  try {
    const { page, assertNoRuntimeErrors } = session;
    await openApp(page, ctx.baseUrl);
    const caps = await getRuntimeCapabilities(page);
    assert.equal(caps.crossOriginIsolated, true, 'COOP/COEP crossOriginIsolated must be true');
    assert.equal(caps.hasSharedArrayBuffer, true, 'SharedArrayBuffer must be enabled');

    const catResp = await page.evaluate(async () => {
      const r = await fetch('./api/catalog');
      const j = await r.json();
      return {
        status: r.status,
        conditions: j.conditions?.length || 0,
        evidences: Object.keys(j.evidences || {}).length
      };
    });
    assert.equal(catResp.status, 200);
    assert.equal(catResp.conditions, 49);
    assert.equal(catResp.evidences, 223);

    await assertNoRuntimeErrors();
    browserProbes.details = { caps, catalog: catResp };
  } catch (err) {
    browserProbes.ok = false;
    browserProbes.error = err.message;
  } finally {
    await session.close();
  }

  return {
    status: staticResult.ok && browserProbes.ok ? 'CONTRACT_OK' : 'CONTRACT_FAIL',
    mode: 'contract',
    baseUrl: ctx.baseUrl,
    staticChecks: staticResult.checks,
    browserProbes
  };
}

async function main() {
  const mode = (process.env.DDX_MODE || 'full').trim().toLowerCase();
  if (!['full', 'contract', 'harness-check'].includes(mode)) {
    throw new Error(`Invalid DDX_MODE="${mode}". Expected full | contract | harness-check.`);
  }

  const allTests = getAllTests();
  const tierCounts = validateTestRegistry(allTests);

  const explicitBaseUrl = (process.env.DDX_BASE_URL || '').trim();
  const isRemote = Boolean(explicitBaseUrl);
  const modelId = (process.env.DDX_MODEL || (isRemote ? 'qwen3.5-4b' : 'qwen3-0.6b')).trim();
  if (!VALID_MODELS.has(modelId)) {
    throw new Error(`Invalid DDX_MODEL="${modelId}". Expected qwen3-0.6b | minicpm5-2b | qwen3.5-4b.`);
  }

  const serverHarness = explicitBaseUrl ? null : await startLocalServer();
  const baseUrl = explicitBaseUrl
    ? explicitBaseUrl.endsWith('/')
      ? explicitBaseUrl
      : `${explicitBaseUrl}/`
    : serverHarness.baseUrl;

  let sharedSession = null;
  let openJevPreparedModel = null;

  async function closeSharedSession() {
    openJevPreparedModel = null;
    if (sharedSession) {
      const s = sharedSession;
      sharedSession = null;
      await s.close().catch(() => {});
    }
  }

  const ctx = {
    baseUrl,
    modelId,
    isLocalServer: !explicitBaseUrl,
    serverHarness,
    closeSharedSession,
    async openIsolatedSession(opts = {}) {
      if (!opts.keepSharedSession) {
        await closeSharedSession();
      }
      return launchBrowserSession({ baseUrl, isolated: true, ...opts });
    },
    async prepareSharedPage({ openJev = false } = {}) {
      if (!sharedSession || sharedSession.page.isClosed()) {
        sharedSession = await launchBrowserSession({ baseUrl, isolated: false });
        await openApp(sharedSession.page, baseUrl);
        openJevPreparedModel = null;
      }
      await sharedSession.page.evaluate(() => {
        window.__ddxWorkerTestHook = { blockExtract: false, delayExtractMs: 0 };
        try {
          localStorage.removeItem('typesafe_jev_api_key');
        } catch {
          // ignore
        }
      });
      await sharedSession.resetCollectors();
      if (openJev) {
        const needsReady =
          openJevPreparedModel !== modelId ||
          (await sharedSession.page.evaluate((mid) => {
            const selected = document.getElementById('engine-mode-select')?.value || '';
            if (selected !== `openjev:${mid}`) return true;
            const evs = window.__ddxWorkerEvents || [];
            for (let i = evs.length - 1; i >= 0; i--) {
              const d = evs[i]?.data;
              if (d?.type === 'ready' && d?.modelId === mid) return false;
              if (d?.type === 'terminated' || d?.type === 'error' || (d?.type === 'load' && d?.modelId !== mid)) {
                return true;
              }
            }
            return true;
          }, modelId));
        if (needsReady) {
          await ensureOpenJevReady(sharedSession.page, modelId);
          openJevPreparedModel = modelId;
        }
      }
      return sharedSession;
    }
  };

  try {
    console.log(`[DDx E2E] mode=${mode} baseUrl=${baseUrl} model=${modelId}`);

    if (mode === 'harness-check') {
      const report = await runHarnessCheck(ctx, allTests, tierCounts);
      console.log(
        `[DDx E2E] ${report.status} · ${report.registeredTests} tests registered (T1=${tierCounts[1]}, T2=${tierCounts[2]}, T3=${tierCounts[3]}, T4=${tierCounts[4]}) · COI=${report.runtimeCapabilities.crossOriginIsolated} SAB=${report.runtimeCapabilities.hasSharedArrayBuffer} GPU=${report.runtimeCapabilities.hasGpuAdapter}`
      );
      writeJsonReport(process.env.DDX_JSON_REPORT, report);
      return;
    }

    if (mode === 'contract') {
      const report = await runContractMode(ctx);
      for (const chk of report.staticChecks) {
        console.log(`  [${chk.ok ? 'PASS' : 'FAIL'}] static:${chk.name}${chk.ok ? '' : ' -> ' + JSON.stringify(chk.violations)}`);
      }
      console.log(
        `  [${report.browserProbes.ok ? 'PASS' : 'FAIL'}] browser:coop_coep_catalog${report.browserProbes.ok ? '' : ' -> ' + report.browserProbes.error}`
      );
      writeJsonReport(process.env.DDX_JSON_REPORT, report);
      if (report.status !== 'CONTRACT_OK') {
        process.exitCode = 1;
      }
      return;
    }

    // DDX_MODE=full (default)
    const selected = filterTests(allTests, {
      tierEnv: (process.env.DDX_TIER || 'all').trim().toLowerCase(),
      testIdEnv: process.env.DDX_TEST_ID || ''
    });

    if (selected.length === 0) {
      throw new Error('No E2E tests matched filter criteria');
    }

    console.log(`[DDx E2E] Running ${selected.length} of ${allTests.length} registered tests...`);
    const results = [];
    let passed = 0;
    let failed = 0;

    for (const test of selected) {
      const t0 = Date.now();
      try {
        await test.run(ctx);
        const durationMs = Date.now() - t0;
        passed += 1;
        results.push({ id: test.id, tier: test.tier, feature: test.feature, status: 'PASS', durationMs });
        console.log(`  [PASS] ${test.id} (${test.feature}) · ${test.description} [${durationMs}ms]`);
      } catch (err) {
        const durationMs = Date.now() - t0;
        failed += 1;
        const message = err?.message || String(err);
        results.push({
          id: test.id,
          tier: test.tier,
          feature: test.feature,
          status: 'FAIL',
          durationMs,
          error: message
        });
        console.error(`  [FAIL] ${test.id} (${test.feature}) · ${test.description} [${durationMs}ms]\n         ${message}`);
      }
    }

    const summary = {
      status: failed === 0 ? 'PASS' : 'FAIL',
      mode,
      baseUrl,
      modelId,
      totalRegistered: allTests.length,
      executed: selected.length,
      passed,
      failed,
      results
    };
    writeJsonReport(process.env.DDX_JSON_REPORT, summary);
    console.log(`[DDx E2E] Summary: ${passed}/${selected.length} passed, ${failed} failed (total registered: ${allTests.length})`);
    if (failed > 0) process.exitCode = 1;
  } finally {
    await closeSharedSession();
    if (serverHarness) {
      await serverHarness.close().catch(() => {});
    }
  }
}

main().catch((err) => {
  console.error('[DDx E2E] Fatal runner error:', err?.stack || err?.message || err);
  process.exitCode = 1;
});

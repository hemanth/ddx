import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createAppServer } from '../server.mjs';
import { chromium } from '/Users/lika/labs/emotion-wiki/node_modules/playwright/index.mjs';

const MODEL_ID = process.env.OPENJEV_MODEL_ID || 'minicpm5-2b';
const CACHE_DIR =
  process.env.OPENJEV_CACHE_DIR || path.join(os.homedir(), '.cache', 'ddx-openjev-playwright');

fs.mkdirSync(CACHE_DIR, { recursive: true });

const RIGHT_ABDOMEN_SITES = new Set([
  'E_55_@_V_84',  // flank(R)
  'E_55_@_V_87',  // iliac fossa(R)
  'E_55_@_V_103', // hypochondrium(R)
  'E_55_@_V_113', // renal fossa(R)
  'E_55_@_V_187', // belly
  'E_55_@_V_71'   // epigastrium (fallback abdomen)
]);

const BACK_SITES = new Set([
  'E_55_@_V_170', // posterior chest wall(R)
  'E_55_@_V_171', // posterior chest wall(L)
  'E_55_@_V_39',  // thoracic spine
  'E_55_@_V_40',  // lumbar spine
  'E_55_@_V_127', // scapula(R)
  'E_55_@_V_128', // scapula(L)
  'E_55_@_V_113', // renal fossa(R)
  'E_55_@_V_114'  // renal fossa(L)
]);

function sumProbs(probObjOrArr) {
  const vals = Array.isArray(probObjOrArr) ? probObjOrArr : Object.values(probObjOrArr || {});
  return vals.reduce((acc, v) => acc + Number(v || 0), 0);
}

async function main() {
  const appServer = createAppServer();
  const [appListener] = appServer.listeners('request');
  const wrappedServer = http.createServer((req, res) => {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
    return appListener(req, res);
  });

  const preferredPort = parseInt(process.env.M1_TEST_PORT || '3497', 10);
  await new Promise((resolve, reject) => {
    wrappedServer.once('error', (err) => {
      if (err.code === 'EADDRINUSE' && preferredPort !== 0) {
        wrappedServer.listen(0, '127.0.0.1', resolve);
      } else {
        reject(err);
      }
    });
    wrappedServer.listen(preferredPort, '127.0.0.1', resolve);
  });
  const { port } = wrappedServer.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  console.log(`[verify-m1-browser] Serving on ${baseUrl} with COOP/COEP headers; model=${MODEL_ID}`);

  let context = null;
  try {
    context = await chromium.launchPersistentContext(CACHE_DIR, {
      headless: true,
      args: ['--disable-dev-shm-usage']
    });
    const page = context.pages()[0] || (await context.newPage());

    const consoleErrors = [];
    const pageErrors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
      if (msg.type() === 'error' || msg.type() === 'warning' || msg.text().includes('[openjev]')) {
        console.log(`[browser:${msg.type()}]`, msg.text());
      }
    });
    page.on('pageerror', (err) => {
      console.error('[browser:pageerror]', err?.message || String(err));
      pageErrors.push(err?.message || String(err));
    });
    page.on('requestfailed', (req) => {
      console.error('[browser:requestfailed]', req.url(), req.failure()?.errorText);
    });

    await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(500);

    const envCheck = await page.evaluate(() => ({
      crossOriginIsolated: window.crossOriginIsolated,
      hasSharedArrayBuffer: typeof SharedArrayBuffer === 'function',
      winnerName: document.getElementById('winner-diag-name')?.textContent || ''
    }));
    console.log('[verify-m1-browser] Environment check:', envCheck);
    assert.equal(envCheck.crossOriginIsolated, true, 'Expected window.crossOriginIsolated === true');
    assert.equal(envCheck.hasSharedArrayBuffer, true, 'Expected SharedArrayBuffer available');
    assert.ok(envCheck.winnerName.length > 0, 'Expected app.js initial preset render to populate winner-diag-name');

    const loadRes = await page.evaluate(async (targetModel) => {
      const mod = await import('/clinical-browser-engine.js?v=5');
      const progressEvents = [];
      let lastPct = -10;
      const t0 = performance.now();
      const ready = await mod.loadOpenJevModel(
        targetModel,
        (evt) => {
          if (evt.type === 'loading' || evt.type === 'loaded') {
            console.log('[openjev]', JSON.stringify(evt));
            progressEvents.push(evt);
          } else if (evt.type === 'progress' && (evt.percent ?? 0) >= lastPct + 10) {
            lastPct = evt.percent ?? 0;
            console.log('[openjev]', evt.text || `${lastPct}%`);
          }
        },
        { allowCpuFallback: true }
      );
      return {
        ready,
        totalMs: Math.round(performance.now() - t0),
        progressEvents
      };
    }, MODEL_ID);
    console.log('[verify-m1-browser] Model loaded:', JSON.stringify(loadRes));

    // Test Case 1: Multi-symptom pain + respiratory note
    const case1Extract = await page.evaluate(async (targetModel) => {
      const mod = await import('/clinical-browser-engine.js?v=5');
      return mod.extractClinicalFindingsInBrowser({
        narrative: 'right side abdomen pain, back pain and cough',
        age: 45,
        sex: 'F',
        modelId: targetModel
      });
    }, MODEL_ID);
    console.log('[verify-m1-browser] Case 1 extraction:', JSON.stringify(case1Extract, null, 2));

    assert.equal(case1Extract.extractionMethod, 'openjev_system_one');
    assert.ok(case1Extract.presentCodes.includes('E_201'), `Expected E_201 (Cough) in ${JSON.stringify(case1Extract.presentCodes)}`);
    assert.ok(case1Extract.presentCodes.includes('E_53'), `Expected E_53 (Pain) in ${JSON.stringify(case1Extract.presentCodes)}`);
    assert.ok(
      case1Extract.presentCodes.some((c) => RIGHT_ABDOMEN_SITES.has(c)),
      `Expected right-sided abdominal E_55 site in ${JSON.stringify(case1Extract.presentCodes)}`
    );
    assert.ok(
      case1Extract.presentCodes.some((c) => BACK_SITES.has(c)),
      `Expected back/posterior E_55 site in ${JSON.stringify(case1Extract.presentCodes)}`
    );

    // Test Case 2: Cardiac chest pain + sweating + negations + antecedents
    const case2Extract = await page.evaluate(async (targetModel) => {
      const mod = await import('/clinical-browser-engine.js?v=5');
      return mod.extractClinicalFindingsInBrowser({
        narrative: '58yo male with chest pain at rest and sweating; denies fever or cough. History of hypertension and smoking.',
        age: 58,
        sex: 'M',
        modelId: targetModel
      });
    }, MODEL_ID);
    console.log('[verify-m1-browser] Case 2 extraction:', JSON.stringify(case2Extract, null, 2));

    assert.equal(case2Extract.extractionMethod, 'openjev_system_one');
    const hasChestPain =
      case2Extract.presentCodes.includes('E_14') ||
      (case2Extract.presentCodes.includes('E_53') &&
        (case2Extract.presentCodes.includes('E_55_@_V_101') || case2Extract.presentCodes.includes('E_55_@_V_29')));
    assert.ok(hasChestPain, `Expected chest pain (E_14 or E_53+chest site) in ${JSON.stringify(case2Extract.presentCodes)}`);
    assert.ok(case2Extract.presentCodes.includes('E_50'), `Expected E_50 (Diaphoresis) in ${JSON.stringify(case2Extract.presentCodes)}`);
    assert.ok(case2Extract.absentCodes.includes('E_91'), `Expected denied E_91 (Fever) in ${JSON.stringify(case2Extract.absentCodes)}`);
    assert.ok(case2Extract.absentCodes.includes('E_201'), `Expected denied E_201 (Cough) in ${JSON.stringify(case2Extract.absentCodes)}`);
    assert.ok(case2Extract.presentCodes.includes('E_104'), `Expected antecedent E_104 (HTN) in ${JSON.stringify(case2Extract.presentCodes)}`);
    assert.ok(case2Extract.presentCodes.includes('E_79'), `Expected antecedent E_79 (Smoking) in ${JSON.stringify(case2Extract.presentCodes)}`);

    // Test Case 3: Full 10-primitive F3 evaluation via classifyEncounterWithOpenJev
    const case1Full = await page.evaluate(async ({ targetModel, extracted }) => {
      const mod = await import('/clinical-browser-engine.js?v=5');
      return mod.classifyEncounterWithOpenJev({
        narrative: 'right side abdomen pain, back pain and cough',
        extractedFindings: extracted,
        age: 45,
        sex: 'F',
        modelId: targetModel
      });
    }, { targetModel: MODEL_ID, extracted: case1Extract });
    console.log('[verify-m1-browser] Case 1 full F3:', JSON.stringify({
      engine: case1Full.engine,
      winner: { id: case1Full.winner.id, name: case1Full.winner.name, probability: case1Full.winner.probability },
      routing: case1Full.routing,
      primitives: case1Full.primitives,
      clinical_vignette: case1Full.systemOneInspector?.state?.case_metadata?.clinical_vignette
    }, null, 2));

    const case2Full = await page.evaluate(async ({ targetModel, extracted }) => {
      const mod = await import('/clinical-browser-engine.js?v=5');
      return mod.classifyEncounterWithOpenJev({
        narrative: '58yo male with chest pain at rest and sweating; denies fever or cough. History of hypertension and smoking.',
        extractedFindings: extracted,
        age: 58,
        sex: 'M',
        modelId: targetModel
      });
    }, { targetModel: MODEL_ID, extracted: case2Extract });

    for (const [name, fullRes] of [['Case 1', case1Full], ['Case 2', case2Full]]) {
      const { choices, scores, nouls } = fullRes.primitives;
      assert.equal(Object.keys(choices).length, 4, `${name}: expected 4 choice primitives`);
      assert.equal(Object.keys(scores).length, 2, `${name}: expected 2 score primitives`);
      assert.equal(Object.keys(nouls).length, 4, `${name}: expected 4 noul primitives`);

      for (const [k, v] of Object.entries(choices)) {
        assert.ok(v?.choice, `${name}: choice ${k} missing .choice`);
        const s = sumProbs(v.probabilities);
        assert.ok(s > 0.95 && s < 1.05, `${name}: choice ${k} probs sum=${s}`);
      }
      for (const [k, v] of Object.entries(scores)) {
        assert.ok(Number.isFinite(v?.score) && v.score >= 0 && v.score <= 3, `${name}: score ${k} out of range: ${v?.score}`);
        assert.equal(v.probabilities?.length, 4, `${name}: score ${k} should have 4 probabilities`);
        const s = sumProbs(v.probabilities);
        assert.ok(s > 0.95 && s < 1.05, `${name}: score ${k} probs sum=${s}`);
      }
      for (const [k, v] of Object.entries(nouls)) {
        assert.ok(Number.isFinite(v?.noul) && v.noul >= 0 && v.noul <= 1, `${name}: noul ${k} out of range: ${v?.noul}`);
      }
    }

    assert.equal(
      case1Full.systemOneInspector?.state?.case_metadata?.clinical_vignette,
      'right side abdomen pain, back pain and cough'
    );
    const deniedCodes = (case2Full.systemOneInspector?.state?.pertinent_negatives_denied || []).map((n) => n.code);
    assert.ok(deniedCodes.includes('E_91'), `Expected E_91 in pertinent_negatives_denied: ${JSON.stringify(deniedCodes)}`);
    assert.ok(deniedCodes.includes('E_201'), `Expected E_201 in pertinent_negatives_denied: ${JSON.stringify(deniedCodes)}`);

    assert.deepEqual(consoleErrors, [], `Console errors occurred: ${JSON.stringify(consoleErrors)}`);
    assert.deepEqual(pageErrors, [], `Page errors occurred: ${JSON.stringify(pageErrors)}`);

    console.log(`[verify-m1-browser] ALL M1 REAL-BROWSER CHECKS PASSED (${MODEL_ID})!`);
  } finally {
    await context?.close().catch(() => {});
    await new Promise((resolve) => wrappedServer.close(resolve));
  }
}

main().catch((err) => {
  console.error('[verify-m1-browser] FAILED:', err);
  process.exit(1);
});

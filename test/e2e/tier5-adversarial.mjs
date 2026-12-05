import assert from 'node:assert/strict';
import {
  openApp,
  ensureOpenJevReady,
  selectOpenJevModel,
  startBlankPatient,
  submitHpiNote,
  selectPreset,
  readChartBuckets,
  readWinnerAndTriage,
  readCdrCards,
  readVoiQuestions,
  answerVoiQuestion,
  chartEvidenceByCode,
  openMdmNote,
  readInspectorJson,
  waitForRevealCards
} from './browser-harness.mjs';

function buildMockWorkerScript({
  extractResult = {
    present: [{ code: 'E_201', baseCode: 'E_201', label: 'Cough', span: 'cough', confidence: 0.92, source: 'system_one' }],
    absent: [],
    antecedents: []
  },
  extractDelayMs = 0
} = {}) {
  const payloadJson = JSON.stringify(extractResult);
  return `
    const MOCK_EXTRACT = ${payloadJson};
    const EXTRACT_DELAY = ${Number(extractDelayMs) || 0};
    self.addEventListener('message', ({ data }) => {
      if (!data || typeof data !== 'object') return;
      if (data.type === 'load') {
        setTimeout(() => {
          self.postMessage({ type: 'ready', modelId: data.modelId, modelName: data.modelId, warmupMs: 1 });
        }, 10);
      } else if (data.type === 'extract_findings') {
        setTimeout(() => {
          self.postMessage({
            type: 'extract_result',
            requestId: data.requestId,
            modelId: data.modelId || 'minicpm5-2b',
            present: MOCK_EXTRACT.present || [],
            absent: MOCK_EXTRACT.absent || [],
            antecedents: MOCK_EXTRACT.antecedents || [],
            extractionMethod: 'openjev_system_one',
            latencyMs: 5
          });
        }, EXTRACT_DELAY);
      } else if (data.type === 'evaluate') {
        self.postMessage({
          type: 'evaluated',
          requestId: data.requestId,
          modelId: 'minicpm5-2b',
          model: 'openjev/minicpm5-2b',
          latencyMs: 5,
          readouts: 10
        });
      }
    });
  `;
}

async function fulfillMockWorker(page, body) {
  await page.route('**/openjev-worker.js*', (route) =>
    route.fulfill({
      status: 200,
      headers: {
        'Content-Type': 'application/javascript; charset=utf-8',
        'Cross-Origin-Embedder-Policy': 'credentialless',
        'Cross-Origin-Resource-Policy': 'same-origin'
      },
      body
    })
  );
}

async function switchToLocalQmrMode(page) {
  const drawerHidden = await page.locator('#drawer-engine').evaluate((el) => el.hasAttribute('hidden'));
  if (drawerHidden) await page.click('#btn-toggle-engine');
  await page.click('#btn-mode-cloud');
  const stillHidden = await page.locator('#drawer-engine').evaluate((el) => el.hasAttribute('hidden'));
  if (!stillHidden) await page.click('#btn-close-engine');
}

export function buildTier5Tests() {
  return [
    {
      id: 'T5-E01',
      tier: 5,
      feature: 'F-E4+F-E2',
      description: 'G-01: Categorical V_12/V_10 VOI - No button denies E_131/E_135 without charting positive',
      async run(ctx) {
        const session = await ctx.openIsolatedSession();
        try {
          const { page, assertNoRuntimeErrors } = session;
          await openApp(page, ctx.baseUrl);
          await switchToLocalQmrMode(page);
          await startBlankPatient(page);
          await chartEvidenceByCode(page, 'E_129', 'pos');
          await chartEvidenceByCode(page, 'E_91', 'pos');
          await waitForRevealCards(page);

          const qs = await readVoiQuestions(page);
          const target = qs.find((q) => q.code === 'E_131' || q.code === 'E_135');
          assert.ok(target, `Expected E_131 or E_135 in VOI questions, got ${JSON.stringify(qs.map((q) => q.code))}`);

          const card = page.locator(`.voi-question-card[data-voi-code="${target.code}"]`);
          const v10Count = await card.locator('[data-voi-value="V_10"]').count();
          const noBtns = await card.locator('[data-voi-no]').count();
          assert.equal(v10Count, 0, 'Contradictory data-voi-value="V_10" button must not be rendered');
          assert.equal(noBtns, 1, 'Expected single clean − No button');
          const noBtnText = (await card.locator('[data-voi-no]').textContent())?.trim() || '';
          assert.match(noBtnText, /−\s*No/);

          await card.locator('[data-voi-no]').click();
          await waitForRevealCards(page);

          const chart = await readChartBuckets(page);
          assert.ok(chart.negatives.some((n) => n.code === target.code), `Expected ${target.code} in − Pertinent Negatives`);
          assert.ok(!chart.positives.some((p) => p.code === target.code), `${target.code} must NOT be in + Pertinent Positives`);

          const qsAfter = await readVoiQuestions(page);
          assert.ok(!qsAfter.some((q) => q.code === target.code), `${target.code} should disappear from VOI after denial`);
          await assertNoRuntimeErrors();
        } finally {
          await session.close();
        }
      }
    },
    {
      id: 'T5-E02',
      tier: 5,
      feature: 'F-E2+F-E4',
      description: 'G-06: #patient-age-input blur (change) does not swallow clicks on ROS tabs or VOI buttons',
      async run(ctx) {
        const session = await ctx.openIsolatedSession();
        try {
          const { page, assertNoRuntimeErrors } = session;
          await fulfillMockWorker(
            page,
            buildMockWorkerScript({
              extractResult: {
                present: [{ code: 'E_201', baseCode: 'E_201', label: 'Cough', span: 'cough', confidence: 0.92, source: 'system_one' }],
                absent: [],
                antecedents: []
              }
            })
          );
          await openApp(page, ctx.baseUrl);
          await selectOpenJevModel(page, 'minicpm5-2b');

          // Case A: empty HPI + age edit -> immediate ROS tab click
          await startBlankPatient(page);
          await page.click('#patient-age-input');
          await page.fill('#patient-age-input', '33');
          await page.click('#ros-tabs-bar [data-ros-tab="cardiopulmonary"]');
          await page.waitForTimeout(100);
          const activeTab = await page.locator('#ros-tabs-bar .ros-tab-btn.active').getAttribute('data-ros-tab');
          assert.equal(activeTab, 'cardiopulmonary', `Expected cardiopulmonary tab active, got ${activeTab}`);
          const rosHidden = await page.locator('#ros-quick-grid').evaluate((el) => el.hasAttribute('hidden'));
          assert.equal(rosHidden, false, 'Expected #ros-quick-grid visible after ROS tab click');

          // Case B: non-empty HPI + age edit -> immediate VOI button click
          await submitHpiNote(page, { age: 40, sex: 'F', narrative: 'cough' });
          await waitForRevealCards(page);
          const beforeChart = await readChartBuckets(page);
          await page.click('#patient-age-input');
          await page.fill('#patient-age-input', '55');
          const firstVoiBtn = page.locator('#voi-questions-container .voi-action-btn.yes, #voi-questions-container .voi-value-pill').first();
          await firstVoiBtn.click();
          await page.waitForTimeout(150);
          const afterChart = await readChartBuckets(page);
          assert.ok(
            afterChart.posCount > beforeChart.posCount,
            `Expected VOI click after age edit to increment posCount (${beforeChart.posCount} -> ${afterChart.posCount})`
          );
          await assertNoRuntimeErrors();
        } finally {
          await session.close();
        }
      }
    },
    {
      id: 'T5-E03',
      tier: 5,
      feature: 'F-E2+F-E3',
      description: 'G-07: Parent denial prunes all child sources & System One absent prunes manual children & manual child reconciles denied parent',
      async run(ctx) {
        const session = await ctx.openIsolatedSession();
        try {
          const { page, assertNoRuntimeErrors } = session;
          await fulfillMockWorker(
            page,
            buildMockWorkerScript({
              extractResult: {
                present: [{ code: 'E_201', baseCode: 'E_201', label: 'Cough', span: 'cough', confidence: 0.92, source: 'system_one' }],
                absent: [{ code: 'E_53', baseCode: 'E_53', label: 'Localized pain', span: 'denies pain', confidence: 0.91, source: 'system_one' }],
                antecedents: []
              }
            })
          );
          await openApp(page, ctx.baseUrl);
          await selectOpenJevModel(page, 'minicpm5-2b');

          // 1. Preset rash children pruned when E_129 denied
          await selectPreset(page, 'ddx-01-anaphylaxis', { waitForEval: false });
          await chartEvidenceByCode(page, 'E_129', 'neg');
          let chart = await readChartBuckets(page);
          const rashChildrenLeft = chart.positives.filter((p) => /^E_13[0-6]$/.test(p.code));
          assert.equal(rashChildrenLeft.length, 0, `Expected 0 rash children left after E_129 denial, got ${JSON.stringify(rashChildrenLeft)}`);

          // 2. Manual E_56 pruned when System One returns absent: ['E_53']
          await startBlankPatient(page);
          await chartEvidenceByCode(page, 'E_56', 'pos');
          chart = await readChartBuckets(page);
          assert.ok(chart.positives.some((p) => p.code === 'E_56'), 'Expected E_56 charted before HPI denial');

          await submitHpiNote(page, { age: 45, sex: 'F', narrative: 'cough, denies any pain' });
          chart = await readChartBuckets(page);
          assert.ok(chart.negatives.some((n) => n.code === 'E_53'), 'Expected E_53 in − Denies from System One');
          assert.ok(!chart.positives.some((p) => p.code === 'E_56'), 'Expected manual E_56 pruned when E_53 denied by System One');

          // 3. Adding manual E_56 while E_53 is denied reconciles UI chart and Inspector state 100%
          await chartEvidenceByCode(page, 'E_56', 'pos');
          await waitForRevealCards(page);
          chart = await readChartBuckets(page);
          const insp = await readInspectorJson(page);
          const inspPresentCodes = new Set(
            (insp.request?.state?.presenting_symptoms_by_information_content || []).map((s) => s.code)
          );
          assert.ok(chart.positives.some((p) => p.code === 'E_56'), 'Expected E_56 in UI positives');
          assert.ok(inspPresentCodes.has('E_56'), 'Expected E_56 in Inspector state (no UI/engine divergence)');
          assert.ok(inspPresentCodes.has('E_53'), 'Expected parent E_53 reconciled into Inspector state');
          await assertNoRuntimeErrors();
        } finally {
          await session.close();
        }
      }
    },
    {
      id: 'T5-E04',
      tier: 5,
      feature: 'F-E7',
      description: 'G-08: #engine-mode-select switch supersedes active load & aborted .gguf clears queued badge',
      async run(ctx) {
        const session = await ctx.openIsolatedSession();
        try {
          const { page, assertNoRuntimeErrors } = session;
          let qwenRequested = false;

          await page.route('**/*MiniCPM5-2B*.gguf*', () => {
            // Intentionally hold MiniCPM5-2B download to simulate mid-flight slow load
          });
          await page.route('**/*Qwen3-0.6B*.gguf*', async (route) => {
            qwenRequested = true;
            await route.abort('failed');
          });

          await openApp(page, ctx.baseUrl);
          await selectOpenJevModel(page, 'minicpm5-2b');
          await page.click('#btn-toggle-engine');
          await page.click('#btn-load-openjev');
          await page.click('#btn-close-engine');
          await page.waitForTimeout(200);

          await selectOpenJevModel(page, 'qwen3-0.6b');
          await startBlankPatient(page);
          await page.fill('#clinical-narrative-input', 'fever and cough');
          await page.click('#btn-run-diagnosis');

          const deadline = Date.now() + 15000;
          while (!qwenRequested && Date.now() < deadline) {
            await page.waitForTimeout(100);
          }
          assert.equal(qwenRequested, true, 'Expected Qwen3-0.6B GGUF request to start immediately via supersede');

          await page.waitForFunction(
            () => {
              const badge = document.getElementById('nlp-parse-status-badge')?.textContent || '';
              const btn = document.getElementById('run-btn-label')?.textContent || '';
              return /Failed|Error/i.test(badge) && /Update Differential/i.test(btn);
            },
            null,
            { timeout: 15000 }
          );

          const finalBadge = await page.locator('#nlp-parse-status-badge').textContent();
          const finalBtn = await page.locator('#run-btn-label').textContent();
          assert.doesNotMatch(finalBadge || '', /Queued · Loading/i);
          assert.match(finalBadge || '', /Failed|Error/i);
          assert.match(finalBtn || '', /Update Differential/i);
          await assertNoRuntimeErrors({ allowConsoleError: true });
        } finally {
          await session.close();
        }
      }
    },
    {
      id: 'T5-E05',
      tier: 5,
      feature: 'F-E2+F-E3',
      description: 'G-10: resetBlankPatient() (#btn-new-patient) resets age=45 and sex=F without demographic leak',
      async run(ctx) {
        const session = await ctx.openIsolatedSession();
        try {
          const { page, assertNoRuntimeErrors } = session;
          await openApp(page, ctx.baseUrl);
          await switchToLocalQmrMode(page);

          await selectPreset(page, 'ddx-14-boerhaave', { waitForEval: false });
          assert.equal(await page.inputValue('#patient-age-input'), '68');
          assert.equal(await page.inputValue('#patient-sex-select'), 'M');

          await startBlankPatient(page);
          assert.equal(await page.inputValue('#patient-age-input'), '45', 'Age must reset to 45 on #btn-new-patient');
          assert.equal(await page.inputValue('#patient-sex-select'), 'F', 'Sex must reset to F on #btn-new-patient');

          await chartEvidenceByCode(page, 'E_173', 'pos');
          await waitForRevealCards(page);
          const cdrs = await readCdrCards(page);
          const heart = cdrs.find((c) => /HEART/i.test(c.title));
          assert.equal(heart?.tier, 'LOW_RISK', `Expected LOW_RISK HEART tier for 45F GERD, got ${heart?.tier}`);
          const ui = await readWinnerAndTriage(page);
          assert.ok(ui.esiLevel >= 3, `Expected non-emergent GERD (ESI >= 3) after reset, got ESI ${ui.esiLevel}`);
          const mdm = await openMdmNote(page);
          assert.match(mdm, /45yo Female/, 'MDM note must reflect reset 45yo Female demographics');
          await assertNoRuntimeErrors();
        } finally {
          await session.close();
        }
      }
    },
    {
      id: 'T5-E06',
      tier: 5,
      feature: 'F-E7',
      description: 'G-13: Invalid BYOK key (HTTP 401) surfaces explicit warning cue in #api-key-status-badge and #nlp-parse-status-badge',
      async run(ctx) {
        const session = await ctx.openIsolatedSession();
        try {
          const { page, assertNoRuntimeErrors } = session;
          await page.route('**/api/classify', async (route) => {
            const resp = await route.fetch();
            const json = await resp.json();
            json.engine = { ...(json.engine || {}), liveApi: false, model: 'qmr-dt-fallback (HTTP 401)' };
            json.extraction = { ...(json.extraction || {}), error: 'System One API HTTP 401' };
            await route.fulfill({
              status: 200,
              contentType: 'application/json; charset=utf-8',
              body: JSON.stringify(json)
            });
          });

          await openApp(page, ctx.baseUrl);
          await page.click('#btn-toggle-engine');
          await page.click('#btn-mode-cloud');
          await page.fill('#jev-api-key-input', 'ts_invalid_123');
          await page.click('#btn-save-api-key');

          await page.waitForFunction(
            () => /401|REJECTED/i.test(document.getElementById('api-key-status-badge')?.textContent || ''),
            null,
            { timeout: 10000 }
          );
          const keyBadge = (await page.locator('#api-key-status-badge').textContent())?.trim() || '';
          const nlpBadge = (await page.locator('#nlp-parse-status-badge').textContent())?.trim() || '';
          assert.match(keyBadge, /401|REJECTED/i, `Expected rejected key badge, got "${keyBadge}"`);
          assert.match(nlpBadge, /401|Warning|Fallback/i, `Expected warning cue in NLP badge, got "${nlpBadge}"`);
          await assertNoRuntimeErrors();
        } finally {
          await session.close();
        }
      }
    },
    {
      id: 'T5-E07',
      tier: 5,
      feature: 'F-E8+F-E2',
      description: 'G-04: DOM XSS immunity against malicious _@_ sub-tokens and labels',
      async run(ctx) {
        const session = await ctx.openIsolatedSession();
        try {
          const { page, assertNoRuntimeErrors } = session;
          await fulfillMockWorker(
            page,
            buildMockWorkerScript({
              extractResult: {
                present: [
                  {
                    code: 'E_55_@_<img src=x onerror="window.__xssChipTriggered=true">',
                    baseCode: 'E_55',
                    label: '<img src=x onerror="window.__xssChipTriggered=true">',
                    span: 'pain',
                    confidence: 0.9,
                    source: 'system_one'
                  },
                  {
                    code: 'E_56_@_<svg onload="window.__xssChipTriggered=true">',
                    baseCode: 'E_56',
                    label: '<svg onload="window.__xssChipTriggered=true">',
                    span: 'severe',
                    confidence: 0.9,
                    source: 'system_one'
                  },
                  {
                    code: 'E_201',
                    baseCode: 'E_201',
                    label: '<img src=x onerror="window.__xssChipTriggered=true">',
                    span: 'cough',
                    confidence: 0.9,
                    source: 'system_one'
                  }
                ],
                absent: [],
                antecedents: []
              }
            })
          );

          await openApp(page, ctx.baseUrl);
          await selectOpenJevModel(page, 'minicpm5-2b');
          await page.evaluate(() => {
            window.__xssChipTriggered = false;
          });
          await startBlankPatient(page);
          await submitHpiNote(page, { age: 40, sex: 'F', narrative: 'chest pain and cough' });
          const xssFired = await page.evaluate(() => Boolean(window.__xssChipTriggered));
          assert.equal(xssFired, false, 'DOM XSS payload executed in chart');
          await assertNoRuntimeErrors();
        } finally {
          await session.close();
        }
      }
    },
    {
      id: 'T5-E08',
      tier: 5,
      feature: 'F-E3+F-E6',
      description: 'G-17 & G-18: MDM note retains >8 findings + sub-token details & sparse cue counts distinctBaseEvidences',
      async run(ctx) {
        const session = await ctx.openIsolatedSession();
        try {
          const { page, assertNoRuntimeErrors } = session;
          await fulfillMockWorker(
            page,
            buildMockWorkerScript({
              extractResult: {
                present: [
                  { code: 'E_53', baseCode: 'E_53', label: 'Localized pain', span: 'pain', confidence: 0.92, source: 'system_one' },
                  { code: 'E_55_@_V_84', baseCode: 'E_55', label: 'flank(R)', span: 'right flank', confidence: 0.88, source: 'system_one' },
                  { code: 'E_55_@_V_170', baseCode: 'E_55', label: 'posterior chest wall(R)', span: 'back', confidence: 0.88, source: 'system_one' },
                  { code: 'E_201', baseCode: 'E_201', label: 'Cough', span: 'cough', confidence: 0.92, source: 'system_one' }
                ],
                absent: [],
                antecedents: []
              }
            })
          );
          await openApp(page, ctx.baseUrl);
          await selectOpenJevModel(page, 'minicpm5-2b');
          await startBlankPatient(page);
          await submitHpiNote(page, { age: 44, sex: 'F', narrative: 'right flank pain, back pain and cough' });

          const cueText = await page.locator('.sparse-uncertainty-cue').textContent();
          assert.match(cueText || '', /3 findings/i, `Expected sparse cue for 3 distinct bases across 4 tokens, got "${cueText}"`);

          // Switch to Cloud/QMR mode and load ddx-02 + extra symptoms (>8 positives)
          await switchToLocalQmrMode(page);
          await selectPreset(page, 'ddx-02-possible_nstemi_stemi', { waitForEval: false });
          for (const extra of ['E_91', 'E_201', 'E_66', 'E_50', 'E_77']) {
            await chartEvidenceByCode(page, extra, 'pos');
          }
          await waitForRevealCards(page);
          const mdm = await openMdmNote(page);
          const sec1 = mdm.split('2. BEDSIDE CLINICAL DECISION RULES')[0] || '';
          assert.match(sec1, /lower chest/i, 'Expected E_55 sub-token detail (lower chest) in MDM Section 1');
          assert.match(sec1, /\(7\)/, 'Expected E_56 sub-token detail (7) in MDM Section 1');
          assert.match(sec1, /Purulent sputum/i, 'Expected >8th positive symptom retained in MDM Section 1');
          await assertNoRuntimeErrors();
        } finally {
          await session.close();
        }
      }
    },
    {
      id: 'T5-E09',
      tier: 5,
      feature: 'F-E7+F-E2',
      description: 'G-20: CSS --accent-orange defined, .catalog-item styled, and #ros-tabs-bar role=tab/aria-selected updates',
      async run(ctx) {
        const session = await ctx.openIsolatedSession();
        try {
          const { page, assertNoRuntimeErrors } = session;
          await openApp(page, ctx.baseUrl);
          await switchToLocalQmrMode(page);

          const accentVal = await page.evaluate(() =>
            getComputedStyle(document.documentElement).getPropertyValue('--accent-orange').trim().toLowerCase()
          );
          assert.equal(accentVal, '#f05032', `Expected --accent-orange=#f05032, got "${accentVal}"`);

          await page.click('details.details-card[data-reveal-step="6"] > summary');
          const catStyle = await page.evaluate(() => {
            const el = document.querySelector('#catalog-grid .catalog-item');
            if (!el) return null;
            const cs = getComputedStyle(el);
            return {
              borderTopWidth: cs.borderTopWidth,
              backgroundColor: cs.backgroundColor
            };
          });
          assert.ok(catStyle, 'Expected .catalog-item elements');
          assert.notEqual(catStyle.borderTopWidth, '0px', 'Expected non-zero border on .catalog-item');
          assert.notEqual(catStyle.backgroundColor, 'rgba(0, 0, 0, 0)', 'Expected non-transparent background on .catalog-item');

          const tablistRole = await page.locator('#ros-tabs-bar').getAttribute('role');
          assert.equal(tablistRole, 'tablist');
          await page.click('#ros-tabs-bar [data-ros-tab="cardiopulmonary"]');
          const cpSel = await page.locator('#ros-tabs-bar [data-ros-tab="cardiopulmonary"]').getAttribute('aria-selected');
          const chartedSel = await page.locator('#ros-tabs-bar [data-ros-tab="charted"]').getAttribute('aria-selected');
          assert.equal(cpSel, 'true');
          assert.equal(chartedSel, 'false');
          await assertNoRuntimeErrors();
        } finally {
          await session.close();
        }
      }
    },
    {
      id: 'T5-E10',
      tier: 5,
      feature: 'F-E4+F-E6+F-E7',
      description: 'G-22: MDM includes VOI clinician label & mid-flight model switch drops stale extraction results',
      async run(ctx) {
        const session = await ctx.openIsolatedSession();
        try {
          const { page, assertNoRuntimeErrors } = session;
          await fulfillMockWorker(
            page,
            `
              self.addEventListener('message', ({ data }) => {
                if (!data || typeof data !== 'object') return;
                if (data.type === 'load') {
                  setTimeout(() => {
                    self.postMessage({ type: 'ready', modelId: data.modelId, modelName: data.modelId, warmupMs: 1 });
                  }, 10);
                } else if (data.type === 'extract_findings') {
                  const isSlow = /stale-trigger/i.test(data.narrative || '');
                  setTimeout(() => {
                    self.postMessage({
                      type: 'extract_result',
                      requestId: data.requestId,
                      modelId: data.modelId || 'minicpm5-2b',
                      present: isSlow
                        ? [{ code: 'E_194', baseCode: 'E_194', label: 'Inspiratory stridor', span: 'stale', confidence: 0.9, source: 'system_one' }]
                        : [{ code: 'E_181', baseCode: 'E_181', label: 'Nasal congestion', span: 'runny nose', confidence: 0.9, source: 'system_one' }],
                      absent: [],
                      antecedents: [],
                      extractionMethod: 'openjev_system_one',
                      latencyMs: 5
                    });
                  }, isSlow ? 500 : 20);
                } else if (data.type === 'evaluate') {
                  self.postMessage({
                    type: 'evaluated',
                    requestId: data.requestId,
                    modelId: 'qwen3-0.6b',
                    model: 'openjev/qwen3-0.6b',
                    latencyMs: 5,
                    readouts: 10
                  });
                }
              });
            `
          );

          await openApp(page, ctx.baseUrl);
          // Part A: VOI clinician label appears in MDM Section 1
          await switchToLocalQmrMode(page);
          await startBlankPatient(page);
          await chartEvidenceByCode(page, 'E_53', 'pos');
          await chartEvidenceByCode(page, 'E_14', 'pos');
          await waitForRevealCards(page);
          const qs = await readVoiQuestions(page);
          const q0 = qs[0];
          const q0Label = q0.title.split('(')[0].trim();
          await answerVoiQuestion(page, 0, q0.hasYes ? 'yes' : q0.valueButtons[0].value);
          const mdm = await openMdmNote(page);
          assert.ok(
            mdm.toLowerCase().includes(q0Label.toLowerCase()),
            `Expected MDM Section 1 to contain answered VOI label "${q0Label}"`
          );

          // Part B: Mid-flight slow extraction superseded by model switch + new HPI
          await selectOpenJevModel(page, 'minicpm5-2b');
          await startBlankPatient(page);
          await page.fill('#clinical-narrative-input', 'stale-trigger');
          await page.click('#btn-run-diagnosis');
          await page.waitForTimeout(80);
          await selectOpenJevModel(page, 'qwen3-0.6b');
          await submitHpiNote(page, { age: 28, sex: 'F', narrative: 'runny nose' });
          await page.waitForTimeout(600);

          const chart = await readChartBuckets(page);
          assert.ok(chart.positives.some((p) => p.code === 'E_181'), 'Expected fresh E_181 charted');
          assert.ok(!chart.positives.some((p) => p.code === 'E_194'), 'Stale E_194 from superseded run must not leak into chart');
          await assertNoRuntimeErrors();
        } finally {
          await session.close();
        }
      }
    },
    {
      id: 'T5-E11',
      tier: 5,
      feature: 'F-E7+F-E1',
      description: 'G-23: Passive page open fires zero .gguf downloads; HPI focus triggers lazy OpenJev load',
      async run(ctx) {
        const session = await ctx.openIsolatedSession();
        try {
          const { page, assertNoRuntimeErrors } = session;
          const ggufRequests = [];

          await page.route('**/api/catalog', async (route) => {
            const resp = await route.fetch();
            const json = await resp.json();
            json.engine = { ...(json.engine || {}), liveJevReady: false };
            await route.fulfill({
              status: 200,
              contentType: 'application/json; charset=utf-8',
              body: JSON.stringify(json)
            });
          });
          await page.route('**/*.gguf*', (route) => {
            ggufRequests.push(route.request().url());
            // Hold download without completing so we verify intent trigger without downloading 1.56 GB
          });

          await openApp(page, ctx.baseUrl);
          await page.waitForTimeout(1500);

          assert.equal(
            ggufRequests.length,
            0,
            `Expected zero .gguf requests on passive page open, got ${JSON.stringify(ggufRequests)}`
          );
          const bootEvents = await page.evaluate(() => window.__ddxWorkerEvents || []);
          assert.equal(
            bootEvents.some((e) => e.dir === 'out' && e.data?.type === 'load'),
            false,
            'Expected zero worker load messages on passive page open'
          );

          const ui = await readWinnerAndTriage(page);
          assert.ok(ui.name.length > 0, 'Expected QMR-DT preset winner rendered in standby mode');
          const standbyStatus = (await page.locator('#openjev-status-text').textContent()) || '';
          const standbyBadge = (await page.locator('#nlp-parse-status-badge').textContent()) || '';
          assert.match(standbyStatus, /Standby/i, `Expected Standby status text, got "${standbyStatus}"`);
          assert.match(standbyBadge, /Standby/i, `Expected Standby badge text, got "${standbyBadge}"`);

          // Now express user intent by focusing #clinical-narrative-input
          await page.focus('#clinical-narrative-input');
          await page.waitForFunction(
            () => (window.__ddxWorkerEvents || []).some((e) => e.dir === 'out' && e.data?.type === 'load'),
            null,
            { timeout: 10000 }
          );
          const deadline = Date.now() + 10000;
          while (ggufRequests.length === 0 && Date.now() < deadline) {
            await page.waitForTimeout(100);
          }
          assert.ok(ggufRequests.length >= 1, 'Expected .gguf download to initiate after HPI focus intent');
          await assertNoRuntimeErrors();
        } finally {
          await session.close();
        }
      }
    },
    {
      id: 'T5-E12',
      tier: 5,
      feature: 'F-E7+F-E1',
      description: 'G-25: UI recovers cleanly from worker.onerror crash and fatal WllamaRuntimeError without hanging',
      async run(ctx) {
        const session = await ctx.openIsolatedSession();
        try {
          const { page, getRuntimeErrors } = session;
          let workerBootCount = 0;

          await page.route('**/openjev-worker.js*', (route) => {
            workerBootCount += 1;
            const boot = workerBootCount;
            const body = `
              const BOOT_NUM = ${boot};
              self.addEventListener('message', ({ data }) => {
                if (!data || typeof data !== 'object') return;
                if (data.type === 'load') {
                  if (BOOT_NUM === 1) {
                    setTimeout(() => { throw new Error('Simulated worker.onerror crash'); }, 10);
                    return;
                  }
                  setTimeout(() => {
                    self.postMessage({ type: 'ready', modelId: data.modelId, modelName: data.modelId, warmupMs: 1 });
                  }, 10);
                } else if (data.type === 'extract_findings') {
                  if (BOOT_NUM === 2) {
                    setTimeout(() => {
                      self.postMessage({
                        type: 'error',
                        requestId: data.requestId,
                        fatal: true,
                        message: 'WllamaRuntimeError: Aborted(OOM)'
                      });
                    }, 10);
                    return;
                  }
                  setTimeout(() => {
                    self.postMessage({
                      type: 'extract_result',
                      requestId: data.requestId,
                      modelId: data.modelId || 'minicpm5-2b',
                      present: [{ code: 'E_201', baseCode: 'E_201', label: 'Cough', span: 'cough', confidence: 0.94, source: 'system_one' }],
                      absent: [],
                      antecedents: [],
                      extractionMethod: 'openjev_system_one',
                      latencyMs: 5
                    });
                  }, 10);
                } else if (data.type === 'evaluate') {
                  self.postMessage({
                    type: 'evaluated',
                    requestId: data.requestId,
                    modelId: 'minicpm5-2b',
                    model: 'openjev/minicpm5-2b',
                    latencyMs: 5,
                    readouts: 10
                  });
                }
              });
            `;
            return route.fulfill({
              status: 200,
              headers: {
                'Content-Type': 'application/javascript; charset=utf-8',
                'Cross-Origin-Embedder-Policy': 'credentialless',
                'Cross-Origin-Resource-Policy': 'same-origin'
              },
              body
            });
          });

          await openApp(page, ctx.baseUrl);
          await selectOpenJevModel(page, 'minicpm5-2b');
          await startBlankPatient(page);

          // 1. Trigger boot #1 worker.onerror during intent load on HPI focus
          await page.focus('#clinical-narrative-input');
          await page.waitForFunction(
            () => {
              const badge = document.getElementById('nlp-parse-status-badge')?.textContent || '';
              const btn = document.getElementById('run-btn-label')?.textContent || '';
              return /Failed|Error/i.test(badge) && /Update Differential/i.test(btn);
            },
            null,
            { timeout: 10000 }
          );

          // 2. Submit HPI -> spawns worker #2, loads cleanly, then hits fatal WllamaRuntimeError on extract
          await page.fill('#clinical-narrative-input', 'persistent cough');
          await page.click('#btn-run-diagnosis');
          await page.waitForFunction(
            () => {
              const badge = document.getElementById('nlp-parse-status-badge')?.textContent || '';
              const btn = document.getElementById('run-btn-label')?.textContent || '';
              return /OpenJev Error/i.test(badge) && /Update Differential/i.test(btn) && !/Queued/i.test(badge);
            },
            null,
            { timeout: 10000 }
          );

          // 3. Retry HPI again -> spawns worker #3, recovers cleanly and charts E_201
          await submitHpiNote(page, { age: 40, sex: 'F', narrative: 'dry cough for 2 days' });
          const chart = await readChartBuckets(page);
          assert.ok(chart.positives.some((p) => p.code === 'E_201'), 'Expected fresh worker #3 to extract and chart E_201');
          assert.ok(workerBootCount >= 3, `Expected >= 3 worker spawns across crash recoveries, got ${workerBootCount}`);

          const errs = await getRuntimeErrors({ allowConsoleError: true });
          assert.equal(errs.pageErrors.length, 0, `Unexpected pageErrors: ${errs.pageErrors.join(' | ')}`);
          assert.equal(errs.localHttpErrors.length, 0, `Unexpected HTTP errors: ${JSON.stringify(errs.localHttpErrors)}`);
        } finally {
          await session.close();
        }
      }
    },
    {
      id: 'T5-E13',
      tier: 5,
      feature: 'F-E7',
      description: 'G-26 & G-27: pagehide terminates worker & BroadcastChannel releases hidden tab GPU memory',
      async run(ctx) {
        const session = await ctx.openIsolatedSession();
        try {
          const { page, assertNoRuntimeErrors } = session;
          let workerSpawnCount = 0;

          await page.route('**/openjev-worker.js*', (route) => {
            workerSpawnCount += 1;
            return route.fulfill({
              status: 200,
              headers: {
                'Content-Type': 'application/javascript; charset=utf-8',
                'Cross-Origin-Embedder-Policy': 'credentialless',
                'Cross-Origin-Resource-Policy': 'same-origin'
              },
              body: buildMockWorkerScript({
                extractResult: {
                  present: [{ code: 'E_201', baseCode: 'E_201', label: 'Cough', span: 'cough', confidence: 0.92, source: 'system_one' }],
                  absent: [],
                  antecedents: []
                }
              })
            });
          });

          await openApp(page, ctx.baseUrl);
          await ensureOpenJevReady(page, 'minicpm5-2b');

          const beforeHide = await page.evaluate(async () => {
            const eng = await import(new URL('./clinical-browser-engine.js?v=5', window.location.href).href);
            return { loaded: eng.getLoadedOpenJevModelId(), active: eng.isOpenJevWorkerActive() };
          });
          assert.equal(beforeHide.loaded, 'minicpm5-2b');
          assert.equal(beforeHide.active, true);

          // Part A: pagehide releases worker & resets loadedModelId
          await page.evaluate(() => {
            window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }));
          });
          await page.waitForTimeout(100);

          const afterHide = await page.evaluate(async () => {
            const eng = await import(new URL('./clinical-browser-engine.js?v=5', window.location.href).href);
            return { loaded: eng.getLoadedOpenJevModelId(), active: eng.isOpenJevWorkerActive() };
          });
          assert.equal(afterHide.loaded, null, 'Expected getLoadedOpenJevModelId() === null after pagehide');
          assert.equal(afterHide.active, false, 'Expected worker terminated after pagehide');

          // Subsequent run spawns fresh worker and works cleanly
          await startBlankPatient(page);
          await submitHpiNote(page, { age: 36, sex: 'F', narrative: 'cough' });
          assert.ok(workerSpawnCount >= 2, `Expected fresh worker spawned after pagehide, got ${workerSpawnCount}`);

          // Part B: BroadcastChannel('ddx-openjev-lifecycle') releases hidden tab worker
          await page.evaluate(() => {
            Object.defineProperty(document, 'hidden', { value: true, configurable: true });
            const ch = new BroadcastChannel('ddx-openjev-lifecycle');
            ch.postMessage({ type: 'openjev_claiming_gpu', tabId: 'peer-active-tab', modelId: 'minicpm5-2b', ts: Date.now() });
            ch.close();
          });

          await page.waitForFunction(
            () => /GPU memory released for active tab/i.test(document.getElementById('openjev-status-text')?.textContent || ''),
            null,
            { timeout: 5000 }
          );
          const afterBroadcast = await page.evaluate(async () => {
            const eng = await import(new URL('./clinical-browser-engine.js?v=5', window.location.href).href);
            return {
              loaded: eng.getLoadedOpenJevModelId(),
              active: eng.isOpenJevWorkerActive(),
              status: document.getElementById('openjev-status-text')?.textContent || ''
            };
          });
          assert.equal(afterBroadcast.loaded, null, 'Expected hidden tab worker released on BroadcastChannel claim');
          assert.equal(afterBroadcast.active, false, 'Expected hidden tab worker terminated');
          assert.match(afterBroadcast.status, /GPU memory released for active tab/i);

          // Restore visible and verify clean resume
          await page.evaluate(() => {
            Object.defineProperty(document, 'hidden', { value: false, configurable: true });
          });
          await startBlankPatient(page);
          await submitHpiNote(page, { age: 36, sex: 'F', narrative: 'cough again' });
          const chart = await readChartBuckets(page);
          assert.ok(chart.positives.some((p) => p.code === 'E_201'), 'Expected clean resume after BroadcastChannel release');
          await assertNoRuntimeErrors();
        } finally {
          await session.close();
        }
      }
    },
    {
      id: 'T5-E14',
      tier: 5,
      feature: 'F-E7+F-E1',
      description: 'G-28: real openjev-worker.js propagates Stage 2B WllamaRuntimeError, resets worker state, and recovers on retry',
      async run(ctx) {
        const session = await ctx.openIsolatedSession();
        try {
          const { page, assertNoRuntimeErrors } = session;
          let wllamaBootCount = 0;

          await page.route('**/vendor/wllama/index.js*', (route) => {
            wllamaBootCount += 1;
            const bootNum = wllamaBootCount;
            const body = `
              export const LoggerWithoutDebug = {};
              export class Wllama {
                async loadModelFromUrl() {}
                async exit() {}
                async createChatCompletion(req) {
                  const sys = req?.messages?.[0]?.content || '';
                  const usr = req?.messages?.[1]?.content || '';
                  if (usr === 'Reply with A or B.') {
                    return {
                      choices: [{ logprobs: { content: [{ top_logprobs: [
                        { token: 'A', bytes: [65], id: 32, logprob: -0.1 },
                        { token: 'B', bytes: [66], id: 33, logprob: -2.0 }
                      ] }] } }],
                      usage: { prompt_tokens: 4 }
                    };
                  }
                  if (sys.includes('Decompose every finding')) {
                    return {
                      choices: [{ message: { content: JSON.stringify({
                        present_symptoms: ['pain in belly'],
                        pain_locations: ['belly'],
                        pain_radiations: [],
                        antecedents: [],
                        exposures_or_triggers: [],
                        denied_findings: []
                      }) } }],
                      usage: { prompt_tokens: 10 }
                    };
                  }
                  if (sys.includes('clinical ontology mapper')) {
                    return {
                      choices: [{ logprobs: { content: [{ top_logprobs: [
                        { token: 'A', bytes: [65], logprob: -3.0 }
                      ] }] } }],
                      usage: { prompt_tokens: 10 }
                    };
                  }
                  if (sys.includes('clinical anatomy mapper')) {
                    if (${bootNum} === 1) {
                      const e = new Error('WllamaRuntimeError: Aborted(OOM)');
                      e.name = 'RuntimeError';
                      throw e;
                    }
                    return {
                      choices: [{ message: { content: JSON.stringify({ loc_0: ['belly'] }) } }],
                      usage: { prompt_tokens: 10 }
                    };
                  }
                  return {
                    choices: [{ logprobs: { content: [{ top_logprobs: [
                      { token: 'A', bytes: [65], logprob: -0.1 },
                      { token: 'B', bytes: [66], logprob: -2.0 }
                    ] }] } }],
                    usage: { prompt_tokens: 10 }
                  };
                }
              }
            `;
            return route.fulfill({
              status: 200,
              headers: {
                'Content-Type': 'application/javascript; charset=utf-8',
                'Cross-Origin-Embedder-Policy': 'credentialless',
                'Cross-Origin-Resource-Policy': 'same-origin'
              },
              body
            });
          });

          await openApp(page, ctx.baseUrl);
          await selectOpenJevModel(page, 'qwen3-0.6b');
          await startBlankPatient(page);

          // 1. Submit HPI -> Stage 2B throws fatal WllamaRuntimeError on boot #1
          await page.fill('#clinical-narrative-input', 'pain in belly');
          await page.click('#btn-run-diagnosis');
          await page.waitForFunction(
            () => {
              const badge = document.getElementById('nlp-parse-status-badge')?.textContent || '';
              const btn = document.getElementById('run-btn-label')?.textContent || '';
              return /OpenJev Error/i.test(badge) && /Update Differential/i.test(btn);
            },
            null,
            { timeout: 15000 }
          );

          const afterCrash = await page.evaluate(async () => {
            const eng = await import(new URL('./clinical-browser-engine.js?v=5', window.location.href).href);
            return {
              loaded: eng.getLoadedOpenJevModelId(),
              active: eng.isOpenJevWorkerActive(),
              badge: document.getElementById('nlp-parse-status-badge')?.textContent || ''
            };
          });
          assert.equal(afterCrash.loaded, null, 'Expected getLoadedOpenJevModelId() === null after fatal Stage 2B error');
          assert.equal(afterCrash.active, false, 'Expected worker terminated after fatal Stage 2B error');
          assert.match(afterCrash.badge, /OpenJev Error/i);

          // 2. Retry HPI -> spawns worker #2, completes Stage 2B + Stage 3 cleanly, charts E_55_@_V_187
          await submitHpiNote(page, { age: 40, sex: 'F', narrative: 'pain in belly today' });
          const chart = await readChartBuckets(page);
          assert.ok(wllamaBootCount >= 2, `Expected >= 2 worker Wllama boots, got ${wllamaBootCount}`);
          assert.ok(chart.positives.some((p) => p.code === 'E_53'), 'Expected E_53 charted after retry');
          assert.ok(
            chart.positives.some((p) => p.code === 'E_55'),
            `Expected E_55 belly site charted after Stage 2B recovery, got ${JSON.stringify(chart.positives)}`
          );
          await assertNoRuntimeErrors();
        } finally {
          await session.close();
        }
      }
    },
    {
      id: 'T5-E15',
      tier: 5,
      feature: 'F-E7+F-E1',
      description: 'G-29: Concurrent triggerOpenJevLoad during webgpuUnavailable auto-fallback processes queued HPI and clears fallback badge',
      async run(ctx) {
        const session = await ctx.openIsolatedSession();
        try {
          const { page, assertNoRuntimeErrors } = session;
          await fulfillMockWorker(
            page,
            `
              self.addEventListener('message', ({ data }) => {
                if (!data || typeof data !== 'object') return;
                if (data.type === 'load') {
                  if (data.modelId === 'minicpm5-2b') {
                    setTimeout(() => {
                      self.postMessage({
                        type: 'error',
                        webgpuUnavailable: true,
                        requiresWebGPU: true,
                        modelId: 'minicpm5-2b',
                        message: 'MiniCPM5 2B (1.56 GB) requires WebGPU hardware acceleration to avoid browser renderer OOM.'
                      });
                    }, 350);
                  } else {
                    setTimeout(() => {
                      self.postMessage({ type: 'ready', modelId: data.modelId, modelName: 'Qwen3 0.6B', warmupMs: 1 });
                    }, 60);
                  }
                } else if (data.type === 'extract_findings') {
                  self.postMessage({
                    type: 'extract_result',
                    requestId: data.requestId,
                    modelId: 'qwen3-0.6b',
                    present: [{ code: 'E_201', baseCode: 'E_201', label: 'Cough', span: 'cough', confidence: 0.93, source: 'system_one' }],
                    absent: [],
                    antecedents: [],
                    extractionMethod: 'openjev_system_one',
                    latencyMs: 5
                  });
                } else if (data.type === 'evaluate') {
                  self.postMessage({
                    type: 'evaluated',
                    requestId: data.requestId,
                    modelId: 'qwen3-0.6b',
                    model: 'openjev/qwen3-0.6b',
                    latencyMs: 5,
                    readouts: 10
                  });
                }
              });
            `
          );

          // Part A: HPI focus + immediate submit while minicpm5-2b is probing WebGPU -> auto-fallback to qwen3-0.6b runs extract+eval
          await openApp(page, ctx.baseUrl);
          await selectOpenJevModel(page, 'minicpm5-2b');
          await startBlankPatient(page);

          await page.focus('#clinical-narrative-input');
          await page.waitForTimeout(50);
          await page.fill('#clinical-narrative-input', 'dry cough');
          await page.click('#btn-run-diagnosis');

          await page.waitForFunction(
            () => {
              const evs = window.__ddxWorkerEvents || [];
              const hasExtract = evs.some((e) => e.dir === 'in' && e.data?.type === 'extract_result');
              const hasEval = evs.some((e) => e.dir === 'in' && e.data?.type === 'evaluated');
              const btn = document.getElementById('run-btn-label')?.textContent || '';
              return hasExtract && hasEval && /Update Differential/i.test(btn);
            },
            null,
            { timeout: 15000 }
          );

          const partA = await page.evaluate(async () => {
            const eng = await import(new URL('./clinical-browser-engine.js?v=5', window.location.href).href);
            return {
              mode: document.getElementById('engine-mode-select')?.value || '',
              loaded: eng.getLoadedOpenJevModelId(),
              nlpBadge: document.getElementById('nlp-parse-status-badge')?.textContent || ''
            };
          });
          assert.equal(partA.mode, 'openjev:qwen3-0.6b');
          assert.equal(partA.loaded, 'qwen3-0.6b');
          assert.match(partA.nlpBadge, /System One Chart:/i);
          assert.doesNotMatch(partA.nlpBadge, /Falling back|Queued/i);

          const chart = await readChartBuckets(page);
          assert.ok(chart.positives.some((p) => p.code === 'E_201'), 'Expected dry cough E_201 charted after auto-fallback');

          // Part B: Focus-only auto-fallback (without HPI submit) refreshes #nlp-parse-status-badge off fallback text
          await openApp(page, ctx.baseUrl);
          await selectOpenJevModel(page, 'minicpm5-2b');
          await startBlankPatient(page);
          await page.focus('#clinical-narrative-input');

          await page.waitForFunction(
            () => {
              const evs = window.__ddxWorkerEvents || [];
              return evs.some((e) => e.dir === 'in' && e.data?.type === 'ready' && e.data?.modelId === 'qwen3-0.6b');
            },
            null,
            { timeout: 15000 }
          );
          await page.waitForTimeout(80);
          const focusBadge = (await page.locator('#nlp-parse-status-badge').textContent()) || '';
          assert.doesNotMatch(focusBadge, /Falling back/i, `Badge stuck on fallback text: "${focusBadge}"`);
          await assertNoRuntimeErrors();
        } finally {
          await session.close();
        }
      }
    },
    {
      id: 'T5-E16',
      tier: 5,
      feature: 'F-E7',
      description: 'G-30: #btn-mode-cloud terminates loaded OpenJev worker & initApp() ./api/catalog switch cancels early intent load',
      async run(ctx) {
        // Part A: #btn-mode-cloud click terminates already-loaded OpenJev worker
        const sessionA = await ctx.openIsolatedSession();
        try {
          const { page, assertNoRuntimeErrors } = sessionA;
          await fulfillMockWorker(page, buildMockWorkerScript());
          await openApp(page, ctx.baseUrl);
          await ensureOpenJevReady(page, 'minicpm5-2b');

          const beforeCloud = await page.evaluate(async () => {
            const eng = await import(new URL('./clinical-browser-engine.js?v=5', window.location.href).href);
            return { loaded: eng.getLoadedOpenJevModelId(), active: eng.isOpenJevWorkerActive() };
          });
          assert.equal(beforeCloud.loaded, 'minicpm5-2b');
          assert.equal(beforeCloud.active, true);

          await switchToLocalQmrMode(page);

          const afterCloud = await page.evaluate(async () => {
            const eng = await import(new URL('./clinical-browser-engine.js?v=5', window.location.href).href);
            return {
              loaded: eng.getLoadedOpenJevModelId(),
              active: eng.isOpenJevWorkerActive(),
              mode: document.getElementById('engine-mode-select')?.value || ''
            };
          });
          assert.equal(afterCloud.mode, 'typesafe-cloud');
          assert.equal(afterCloud.loaded, null, 'Expected loaded OpenJev model cleared on #btn-mode-cloud');
          assert.equal(afterCloud.active, false, 'Expected OpenJev worker terminated on #btn-mode-cloud');
          await assertNoRuntimeErrors();
        } finally {
          await sessionA.close();
        }

        // Part B: slow ./api/catalog (liveJevReady: true) resets early intent-triggered OpenJev load
        const sessionB = await ctx.openIsolatedSession();
        try {
          const { page, assertNoRuntimeErrors } = sessionB;
          await fulfillMockWorker(
            page,
            `
              self.addEventListener('message', ({ data }) => {
                if (data?.type === 'load') {
                  setTimeout(() => {
                    self.postMessage({ type: 'ready', modelId: data.modelId, modelName: data.modelId, warmupMs: 1 });
                  }, 1200);
                }
              });
            `
          );
          await page.route('**/api/catalog', async (route) => {
            await new Promise((r) => setTimeout(r, 450));
            await route.fulfill({
              status: 200,
              contentType: 'application/json; charset=utf-8',
              body: JSON.stringify({ engine: { liveJevReady: true } })
            });
          });

          await openApp(page, ctx.baseUrl);
          // Focus HPI immediately before ./api/catalog resolves
          await page.focus('#clinical-narrative-input');
          await page.waitForFunction(
            () => (window.__ddxWorkerEvents || []).some((e) => e.dir === 'out' && e.data?.type === 'load'),
            null,
            { timeout: 5000 }
          );

          await page.waitForFunction(
            () => document.getElementById('engine-mode-select')?.value === 'typesafe-cloud',
            null,
            { timeout: 5000 }
          );
          await page.waitForTimeout(150);

          const afterCatalog = await page.evaluate(async () => {
            const eng = await import(new URL('./clinical-browser-engine.js?v=5', window.location.href).href);
            return {
              loaded: eng.getLoadedOpenJevModelId(),
              active: eng.isOpenJevWorkerActive(),
              mode: document.getElementById('engine-mode-select')?.value || '',
              badge: document.getElementById('nlp-parse-status-badge')?.textContent || ''
            };
          });
          assert.equal(afterCatalog.mode, 'typesafe-cloud');
          assert.equal(afterCatalog.loaded, null);
          assert.equal(afterCatalog.active, false, 'Expected early intent OpenJev worker terminated once ./api/catalog enables Cloud mode');
          assert.doesNotMatch(afterCatalog.badge, /OpenJev Error|Queued|Standby/i);
          await assertNoRuntimeErrors();
        } finally {
          await sessionB.close();
        }
      }
    }
  ];
}

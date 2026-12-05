import assert from 'node:assert/strict';
import {
  openApp,
  ensureOpenJevReady,
  waitForOpenJevIdle,
  selectOpenJevModel,
  startBlankPatient,
  submitHpiNote,
  selectPreset,
  readChartBuckets,
  readWinnerAndTriage,
  readDifferentials,
  readCdrCards,
  readVoiQuestions,
  answerVoiQuestion,
  toggleEvidenceViaRos,
  chartEvidenceByCode,
  openMdmNote,
  readInspectorJson,
  waitForRevealCards,
  assertSystemOneExtractionEvents
} from './browser-harness.mjs';

export function buildTier3Tests() {
  return [
    {
      id: 'T3-01',
      tier: 3,
      feature: 'F-E1+F-E2+F-E3+F-E5+F-E6',
      description: 'Full doctor loop: HPI -> Chart Sync -> ACS #1 -> ECG/Troponin Orders -> MDM Note',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await startBlankPatient(page);
        const events = await submitHpiNote(page, {
          age: 58,
          sex: 'M',
          narrative: '58yo M crushing substernal chest pain at rest, sweating, history of hypertension and smoking; denies fever'
        });
        assertSystemOneExtractionEvents(events, 'T3-01');
        const chart = await readChartBuckets(page);
        assert.ok(chart.negatives.some((n) => /fever|E_91/i.test(`${n.code} ${n.text}`)), 'Expected denied fever in chart');

        const ui = await readWinnerAndTriage(page);
        assert.match(ui.name, /NSTEMI|STEMI|angina/i);
        assert.ok(ui.esiLevel <= 2);
        assert.match(ui.ordersText, /ECG|Troponin/i);

        const cdrs = await readCdrCards(page);
        const heart = cdrs.find((c) => /HEART/i.test(c.title));
        assert.ok(heart && /HIGH_RISK_ACS|MODERATE_RISK/i.test(heart.tier));

        const mdm = await openMdmNote(page);
        assert.match(mdm, /58yo Male/);
        assert.match(mdm, /Pertinent Negatives \(−\):.*Fever/i);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T3-02',
      tier: 3,
      feature: 'F-E1+F-E4+F-E3+F-E5',
      description: 'Narrative -> Follow-up Q re-rank -> Dynamic order set & MDM update',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await startBlankPatient(page);
        const events = await submitHpiNote(page, {
          age: 67,
          sex: 'M',
          narrative: 'cough and fever for 3 days'
        });
        assertSystemOneExtractionEvents(events, 'T3-02');

        // Confirm pleuritic pain + purulent sputum via ROS/Search or VOI follow-up
        await chartEvidenceByCode(page, 'E_220', 'pos');
        await chartEvidenceByCode(page, 'E_77', 'pos');
        await chartEvidenceByCode(page, 'E_94', 'pos');
        await waitForRevealCards(page);

        const diffs = await readDifferentials(page);
        const pna = diffs.find((d) => /Pneumonia/i.test(d.name));
        assert.ok(pna && pna.rank <= 3, `Expected Pneumonia in top 3 after pleuritic pain + sputum + chills, got rank=${pna?.rank}`);
        const ui = await readWinnerAndTriage(page);
        const mdm = await openMdmNote(page);
        assert.ok(mdm.includes(ui.ordersTitle));
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T3-03',
      tier: 3,
      feature: 'F-E1+F-E2',
      description: 'Manual chart override preservation across subsequent HPI re-extraction',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await startBlankPatient(page);
        const ev1 = await submitHpiNote(page, {
          age: 45,
          sex: 'F',
          narrative: 'cough and fever'
        });
        assertSystemOneExtractionEvents(ev1, 'T3-03 step 1');

        // Doctor manually flips Fever to Denied and adds Wheezing via ROS
        await chartEvidenceByCode(page, 'E_91', 'neg');
        await toggleEvidenceViaRos(page, 'cardiopulmonary', 'E_214', 'pos');
        await waitForOpenJevIdle(page);

        // Re-submit expanded HPI
        const ev2 = await submitHpiNote(page, {
          age: 45,
          sex: 'F',
          narrative: 'cough and fever and shortness of breath',
          timeoutMs: 180000
        });
        assertSystemOneExtractionEvents(ev2, 'T3-03 step 2');

        const chart = await readChartBuckets(page);
        assert.ok(chart.negatives.some((n) => n.code === 'E_91'), 'Manual − Denies Fever override MUST be preserved');
        assert.ok(chart.positives.some((p) => p.code === 'E_214'), 'Manual + Wheezing override MUST be preserved');
        assert.ok(chart.positives.some((p) => /dyspnea|shortness|E_66/i.test(`${p.code} ${p.text}`)), 'New HPI dyspnea should be extracted');
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T3-04',
      tier: 3,
      feature: 'F-E2+F-E4',
      description: 'Parent-child gating synchronization when E_129 rash is added then removed',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await chartEvidenceByCode(page, 'E_91', 'pos');
        await chartEvidenceByCode(page, 'E_201', 'pos');
        await waitForRevealCards(page);

        let qs = await readVoiQuestions(page);
        assert.equal(qs.some((q) => /^E_13[0-6]$/.test(q.code)), false, 'Rash children must be hidden before E_129');

        await chartEvidenceByCode(page, 'E_129', 'pos');
        await waitForRevealCards(page);
        await page.click('#active-evidence-chips [data-remove-code="E_129"]');
        await waitForRevealCards(page);

        qs = await readVoiQuestions(page);
        assert.equal(qs.some((q) => /^E_13[0-6]$/.test(q.code)), false, 'Rash children must disappear immediately after removing E_129');
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T3-05',
      tier: 3,
      feature: 'F-E7+F-E1+F-E8',
      description: 'Loading queue: HPI submitted during cold OpenJev load queues without regex fallback',
      async run(ctx) {
        const session = await ctx.openIsolatedSession();
        try {
          const { page, assertNoRuntimeErrors } = session;
          await openApp(page, ctx.baseUrl);
          await selectOpenJevModel(page, ctx.modelId);
          await page.click('#btn-toggle-engine');
          await page.click('#btn-load-openjev');
          await page.click('#btn-close-engine');

          await startBlankPatient(page);
          const events = await submitHpiNote(page, {
            age: 44,
            sex: 'F',
            narrative: 'right side abdomen pain, back pain and cough',
            waitForSystemOne: true,
            requireExtract: true,
            timeoutMs: 240000
          });
          assertSystemOneExtractionEvents(events, 'T3-05');
          const chart = await readChartBuckets(page);
          assert.ok(chart.posCount >= 2, `Expected >=2 findings after queued System One load, got ${chart.posCount}`);
          await assertNoRuntimeErrors();
        } finally {
          await session.close();
        }
      }
    },
    {
      id: 'T3-06',
      tier: 3,
      feature: 'F-E7+F-E3+F-E5',
      description: 'Model switching updates engine status cleanly while preserving ESI & order integrity',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await selectPreset(page, 'ddx-01-anaphylaxis', { waitForEval: true });
        const ui1 = await readWinnerAndTriage(page);
        assert.equal(ui1.esiLevel, 1);

        // Switch engine select and verify label/mode state updates cleanly, toggle Cloud -> OpenJev -> warm model
        const altModel = ctx.modelId === 'qwen3-0.6b' ? 'minicpm5-2b' : 'qwen3-0.6b';
        await selectOpenJevModel(page, altModel);
        const altLabel = await page.locator('#load-openjev-label').textContent();
        assert.match(altLabel || '', new RegExp(altModel, 'i'), `Expected load label for ${altModel}, got ${altLabel}`);

        await page.click('#btn-toggle-engine');
        await page.click('#btn-mode-cloud');
        await page.click('#btn-mode-openjev');
        await page.click('#btn-close-engine');

        await ensureOpenJevReady(page, ctx.modelId);
        await selectPreset(page, 'ddx-01-anaphylaxis', { waitForEval: true, timeoutMs: 120000 });
        const ui2 = await readWinnerAndTriage(page);
        assert.equal(ui2.esiLevel, 1);
        assert.match(ui2.ordersText, /Epinephrine/i);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T3-07',
      tier: 3,
      feature: 'F-E3+F-E5',
      description: 'applyOpenJevToClassification keeps routing ESI, order set title, and MDM synchronized with winner',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await selectPreset(page, 'ddx-48-panic_attack', { waitForEval: true });
        const ui = await readWinnerAndTriage(page);
        const insp = await readInspectorJson(page);
        const mdm = await openMdmNote(page);

        assert.ok(insp.response?.diagnostic_workup_pathway?.choice, 'Expected diagnostic_workup_pathway in inspector');
        assert.ok(mdm.includes(ui.ordersTitle), 'MDM must reflect synchronized order set title');
        assert.match(ui.name, /Panic attack/i, `Expected Panic attack #1, got ${ui.name}`);
        assert.equal(ui.esiLevel, 5, `Expected ESI 5 for Panic attack, got ESI ${ui.esiLevel}`);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T3-08',
      tier: 3,
      feature: 'F-E4+F-E2+F-E6',
      description: 'Follow-up answer loop updates Active Patient Chart and MDM Section 1',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await chartEvidenceByCode(page, 'E_53', 'pos');
        await chartEvidenceByCode(page, 'E_14', 'pos');
        await waitForRevealCards(page);

        const qs = await readVoiQuestions(page);
        assert.ok(qs.length >= 1, 'Expected VOI follow-up questions');
        const q0 = qs[0];
        const q0Label = q0.title.split('(')[0].trim();
        if (q0.valueButtons.length > 0) {
          await answerVoiQuestion(page, 0, q0.valueButtons[0].value);
        } else if (q0.hasSelect && q0.selectOptions.length > 1) {
          await answerVoiQuestion(page, 0, q0.selectOptions[1].value);
        } else {
          await answerVoiQuestion(page, 0, 'yes');
        }
        await waitForRevealCards(page);

        const chart = await readChartBuckets(page);
        const mdm = await openMdmNote(page);
        assert.ok(chart.posCount >= 3, `Expected posCount >= 3 after answering ${q0.code}, got ${chart.posCount}`);
        assert.match(mdm, /1\. SUBJECTIVE \/ HPI SUMMARY:/);
        if (q0Label) {
          assert.ok(
            mdm.toLowerCase().includes(q0Label.toLowerCase()),
            `Expected MDM Section 1 to include answered VOI label "${q0Label}"`
          );
        }
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T3-09',
      tier: 3,
      feature: 'F-E2+F-E3+F-E4',
      description: 'Negative LR- cascade lowers denied conditions and renders Denied pills in Card 04',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await chartEvidenceByCode(page, 'E_201', 'pos');
        await chartEvidenceByCode(page, 'E_91', 'pos');
        await chartEvidenceByCode(page, 'E_66', 'pos');
        await waitForRevealCards(page);

        const before = await readDifferentials(page);
        const pnaBefore = before.find((d) => /Pneumonia/i.test(d.name))?.probPct ?? 0;
        const bronchBefore = before.find((d) => /Bronchitis/i.test(d.name))?.probPct ?? 0;
        assert.ok(pnaBefore > 0 && bronchBefore > 0, `Expected Pneumonia and Bronchitis in top 10 before denial, got: ${JSON.stringify(before.slice(0, 5))}`);

        await chartEvidenceByCode(page, 'E_77', 'neg');
        await waitForRevealCards(page);

        const diffs = await readDifferentials(page);
        const pnaAfter = diffs.find((d) => /Pneumonia/i.test(d.name))?.probPct ?? 0;
        const bronchAfter = diffs.find((d) => /Bronchitis/i.test(d.name))?.probPct ?? 0;
        assert.ok(
          pnaAfter < pnaBefore,
          `Expected Pneumonia LR- posterior decrease after denying E_77 purulent sputum (${pnaBefore}% -> ${pnaAfter}%)`
        );
        assert.ok(
          bronchAfter < bronchBefore,
          `Expected Bronchitis LR- posterior decrease after denying E_77 purulent sputum (${bronchBefore}% -> ${bronchAfter}%)`
        );
        const anyDenied = diffs.some((d) => d.denied.some((pill) => /sputum/i.test(pill)));
        assert.ok(anyDenied, `Expected ✗ Denies Purulent sputum pill on differential cards, got: ${JSON.stringify(diffs.slice(0, 5).map((d) => ({ name: d.name, denied: d.denied })))}`);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T3-10',
      tier: 3,
      feature: 'F-E1+F-E5+F-E6',
      description: 'Severity downgrade loop: flipping Epiglottitis stridor to Denied + adding rhinorrhea removes IM Epi/laryngoscopy',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await chartEvidenceByCode(page, 'E_97', 'pos');
        await chartEvidenceByCode(page, 'E_194', 'pos');
        await waitForRevealCards(page);

        const high = await readWinnerAndTriage(page);
        assert.ok(high.esiLevel <= 2);

        // Flip stridor E_194 to Denied and add nasal congestion E_181
        await chartEvidenceByCode(page, 'E_194', 'neg');
        await chartEvidenceByCode(page, 'E_181', 'pos');
        await waitForRevealCards(page);

        const low = await readWinnerAndTriage(page);
        const mdmLow = await openMdmNote(page);
        assert.ok(low.esiLevel >= 4, `Expected ESI downgrade to 4-5, got ${low.esiLevel}`);
        assert.doesNotMatch(low.ordersText + mdmLow, /IM Epinephrine|Epinephrine|laryngoscopy/i);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T3-11',
      tier: 3,
      feature: 'F-E1+F-E7',
      description: 'Preset -> custom HPI edit transition re-evaluates via System One cleanly',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await selectPreset(page, 'ddx-01-anaphylaxis', { waitForEval: true });
        await startBlankPatient(page);
        const events = await submitHpiNote(page, {
          age: 26,
          sex: 'F',
          narrative: 'runny nose, sore throat, and mild cough for 2 days; denies hives or shortness of breath'
        });
        assertSystemOneExtractionEvents(events, 'T3-11');
        const ui = await readWinnerAndTriage(page);
        assert.ok(ui.esiLevel >= 4, `Expected low-acuity URTI/ENT after editing to URTI HPI, got ESI ${ui.esiLevel}`);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T3-12',
      tier: 3,
      feature: 'F-E3+F-E5+F-E8',
      description: 'Local browser engine vs POST /api/classify contract parity',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await page.fill('#patient-age-input', '26');
        await page.selectOption('#patient-sex-select', 'F');
        await chartEvidenceByCode(page, 'E_181', 'pos');
        await chartEvidenceByCode(page, 'E_97', 'pos');
        await chartEvidenceByCode(page, 'E_201', 'pos');
        await waitForRevealCards(page);
        const ui = await readWinnerAndTriage(page);

        const resp = await fetch(`${ctx.baseUrl}api/classify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            age: 26,
            sex: 'F',
            qmrOnly: true,
            evidences: ['E_181', 'E_97', 'E_201']
          })
        });
        assert.equal(resp.status, 200);
        const apiData = await resp.json();
        assert.equal(ui.esiLevel, apiData.routing.esiLevel, 'Browser and API ESI level must match');
        assert.ok(
          ui.name.toLowerCase().includes(apiData.winner.name.toLowerCase()),
          `Browser winner (${ui.name}) must match API winner (${apiData.winner.name})`
        );
        await assertNoRuntimeErrors();
      }
    }
  ];
}

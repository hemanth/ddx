import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  openApp,
  getRuntimeCapabilities,
  getWorkerEvents,
  ensureOpenJevReady,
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
  addEvidenceViaSearch,
  toggleEvidenceViaRos,
  chartEvidenceByCode,
  openMdmNote,
  readInspectorJson,
  waitForRevealCards,
  assertSystemOneExtractionEvents
} from './browser-harness.mjs';
import {
  REPO_ROOT,
  checkZeroSynonymLexicon,
  checkNoNarrativeRegexParsing,
  checkWorkerImplementsExtractFindings
} from './contract-guard.mjs';

export function buildTier1Tests() {
  return [
    // =========================================================================
    // F-E1: In-Browser System One HPI Note Extraction (5 tests)
    // =========================================================================
    {
      id: 'T1-E1-01',
      tier: 1,
      feature: 'F-E1',
      description: 'Multi-site pain + cough HPI extraction via OpenJev System One',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await startBlankPatient(page);
        const events = await submitHpiNote(page, {
          age: 44,
          sex: 'F',
          narrative: 'right side abdomen pain, back pain and cough'
        });
        const ext = assertSystemOneExtractionEvents(events, 'T1-E1-01');
        const chart = await readChartBuckets(page);
        const extPresentJoined = (ext.present || []).map((p) => `${p.code || ''} ${p.label || ''}`).join(' | ');
        const posJoined = chart.positives.map((p) => `${p.code} ${p.text} ${p.title}`).join(' | ');
        const combined = `${extPresentJoined} | ${posJoined}`;
        assert.ok(/\bE_201\b|\bcough\b/i.test(posJoined), `Expected cough in + positives, got: ${posJoined}`);
        assert.ok(
          /E_55_@_(?:V_84|V_85|V_87|V_88|V_103|V_104|V_187|V_197|V_49|V_50|V_14|V_15)\b|\b(?:abdom\w*|flank|hypochond\w*|belly|iliac|epigastr\w*)\b/i.test(
            combined
          ),
          `Expected distinct abdominal/flank pain localization (not upper chest), got: ${combined}`
        );
        assert.ok(
          /E_55_@_(?:V_170|V_171|V_39|V_40|V_127|V_128)\b|\b(?:back|posterior|spine|lumbar|scapula)\b/i.test(combined),
          `Expected distinct back/posterior pain localization (not upper chest), got: ${combined}`
        );
        assert.ok(chart.posCount >= 2, `Expected multiple findings extracted (not E_201 alone), got posCount=${chart.posCount}`);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T1-E1-02',
      tier: 1,
      feature: 'F-E1',
      description: 'Classical ACS HPI semantic extraction (rest chest pain, radiation, diaphoresis)',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await startBlankPatient(page);
        const events = await submitHpiNote(page, {
          age: 58,
          sex: 'M',
          narrative: '58yo male with crushing substernal chest pain at rest radiating to jaw and profuse sweating'
        });
        assertSystemOneExtractionEvents(events, 'T1-E1-02');
        const chart = await readChartBuckets(page);
        const posJoined = chart.positives.map((p) => `${p.code} ${p.text} ${p.title}`).join(' | ');
        assert.ok(/chest|angina|pain|E_14|E_53|E_55/i.test(posJoined), `Expected chest pain extracted, got: ${posJoined}`);
        assert.ok(/sweat|diaphoresis|E_50/i.test(posJoined), `Expected diaphoresis extracted, got: ${posJoined}`);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T1-E1-03',
      tier: 1,
      feature: 'F-E1',
      description: 'Upper respiratory prodrome semantic extraction',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await startBlankPatient(page);
        const events = await submitHpiNote(page, {
          age: 26,
          sex: 'F',
          narrative: 'runny nose, sore throat, mild cough, low-grade body aches for 2 days'
        });
        assertSystemOneExtractionEvents(events, 'T1-E1-03');
        const chart = await readChartBuckets(page);
        const posJoined = chart.positives.map((p) => `${p.code} ${p.text} ${p.title}`).join(' | ');
        assert.ok(/nasal|rhinorrhea|runny|E_181/i.test(posJoined), `Expected rhinorrhea extracted, got: ${posJoined}`);
        assert.ok(/sore throat|pharyngitis|E_97/i.test(posJoined), `Expected sore throat extracted, got: ${posJoined}`);
        assert.ok(/cough|E_201/i.test(posJoined), `Expected cough extracted, got: ${posJoined}`);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T1-E1-04',
      tier: 1,
      feature: 'F-E1',
      description: 'Allergic anaphylaxis HPI extraction (trigger, hives, swelling, wheeze/stridor)',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await startBlankPatient(page);
        const events = await submitHpiNote(page, {
          age: 29,
          sex: 'M',
          narrative: 'ate peanuts 15 minutes ago, now has hives, lip swelling, wheezing and noisy breathing'
        });
        assertSystemOneExtractionEvents(events, 'T1-E1-04');
        const chart = await readChartBuckets(page);
        const allJoined = [...chart.positives, ...chart.antecedents].map((p) => `${p.code} ${p.text} ${p.title}`).join(' | ');
        assert.ok(/allergen|food|peanut|E_42|E_12/i.test(allJoined), `Expected peanut/allergen trigger, got: ${allJoined}`);
        assert.ok(/rash|hives|urticaria|E_129/i.test(allJoined), `Expected hives/rash, got: ${allJoined}`);
        assert.ok(/swelling|edema|E_151/i.test(allJoined), `Expected swelling/edema, got: ${allJoined}`);
        assert.ok(/wheez|stridor|E_214|E_194/i.test(allJoined), `Expected wheezing/stridor, got: ${allJoined}`);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T1-E1-05',
      tier: 1,
      feature: 'F-E1',
      description: 'Antecedent & PMH extraction routes risk factors into Hx bucket',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await startBlankPatient(page);
        const events = await submitHpiNote(page, {
          age: 66,
          sex: 'M',
          narrative: '66yo smoker with COPD and diabetes presenting with worsening dyspnea and purulent sputum'
        });
        assertSystemOneExtractionEvents(events, 'T1-E1-05');
        const chart = await readChartBuckets(page);
        const hxJoined = chart.antecedents.map((p) => `${p.code} ${p.text} ${p.title}`).join(' | ');
        const posJoined = chart.positives.map((p) => `${p.code} ${p.text} ${p.title}`).join(' | ');
        assert.ok(/smok|copd|diabet|E_79|E_123|E_69/i.test(hxJoined), `Expected antecedents in Hx bucket, got: ${hxJoined}`);
        assert.ok(/dyspnea|shortness|sputum|E_66|E_77/i.test(posJoined), `Expected dyspnea/sputum in + bucket, got: ${posJoined}`);
        await assertNoRuntimeErrors();
      }
    },

    // =========================================================================
    // F-E2: Active Patient Chart (+/-) & Hx Sync (5 tests)
    // =========================================================================
    {
      id: 'T1-E2-01',
      tier: 1,
      feature: 'F-E2',
      description: 'HPI positives and pertinent negatives sync into Section 03 chart buckets',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await startBlankPatient(page);
        const events = await submitHpiNote(page, {
          age: 40,
          sex: 'F',
          narrative: 'fever and cough; denies chest pain, no hemoptysis'
        });
        assertSystemOneExtractionEvents(events, 'T1-E2-01');
        const chart = await readChartBuckets(page);
        const posJoined = chart.positives.map((p) => `${p.code} ${p.text}`).join(' | ');
        const negJoined = chart.negatives.map((p) => `${p.code} ${p.text}`).join(' | ');
        assert.ok(/fever|E_91/i.test(posJoined), `Expected fever in +, got: ${posJoined}`);
        assert.ok(/cough|E_201/i.test(posJoined), `Expected cough in +, got: ${posJoined}`);
        assert.ok(/chest|pain|E_14|E_53/i.test(negJoined), `Expected chest pain in − Denies, got: ${negJoined}`);
        assert.ok(/hemoptysis|E_45/i.test(negJoined), `Expected hemoptysis in − Denies, got: ${negJoined}`);
        assert.equal(chart.posCount, chart.positives.length + chart.antecedents.length);
        assert.equal(chart.negCount, chart.negatives.length);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T1-E2-02',
      tier: 1,
      feature: 'F-E2',
      description: 'Organ-system ROS tab quick-toggle (+ Yes / − No)',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await toggleEvidenceViaRos(page, 'cardiopulmonary', 'E_14', 'pos');
        await toggleEvidenceViaRos(page, 'cardiopulmonary', 'E_45', 'neg');
        const chart = await readChartBuckets(page);
        assert.equal(chart.posCount, 1);
        assert.equal(chart.negCount, 1);
        assert.ok(chart.positives.some((p) => p.code === 'E_14'));
        assert.ok(chart.negatives.some((n) => n.code === 'E_45'));
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T1-E2-03',
      tier: 1,
      feature: 'F-E2',
      description: 'Evidence search dropdown across 223-item catalog',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await addEvidenceViaSearch(page, 'wheezing', { code: 'E_214', polarity: 'pos' });
        const searchVal = await page.inputValue('#evidence-search-input');
        assert.equal(searchVal, '', 'Search input should clear after selecting finding');
        const chart = await readChartBuckets(page);
        assert.ok(chart.positives.some((p) => p.code === 'E_214'), 'Expected E_214 wheezing added to + positives');
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T1-E2-04',
      tier: 1,
      feature: 'F-E2',
      description: 'Chip flip (+ <-> −) and remove (×)',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await chartEvidenceByCode(page, 'E_91', 'pos');
        let chart = await readChartBuckets(page);
        assert.ok(chart.positives.some((p) => p.code === 'E_91'));

        await page.click('#active-evidence-chips [data-flip-neg="E_91"]');
        await page.waitForTimeout(150);
        chart = await readChartBuckets(page);
        assert.ok(!chart.positives.some((p) => p.code === 'E_91'), 'E_91 should leave + positives after flip');
        assert.ok(chart.negatives.some((n) => n.code === 'E_91'), 'E_91 should move to − Denies after flip');

        await page.click('#active-evidence-chips [data-remove-code="E_91"]');
        await page.waitForTimeout(150);
        chart = await readChartBuckets(page);
        assert.equal(chart.posCount, 0);
        assert.equal(chart.negCount, 0);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T1-E2-05',
      tier: 1,
      feature: 'F-E2',
      description: 'Blank Patient and Reset Chart actions clear narrative and counts',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await selectPreset(page, 'ddx-02-possible_nstemi_stemi');
        await page.click('#btn-new-patient');
        await page.waitForTimeout(150);
        let chart = await readChartBuckets(page);
        assert.equal(chart.posCount, 0);
        assert.equal(chart.negCount, 0);
        assert.equal(await page.inputValue('#clinical-narrative-input'), '');
        const badge = await page.textContent('#active-case-id-badge');
        assert.match(badge || '', /CUSTOM PATIENT CHART/i);

        await chartEvidenceByCode(page, 'E_201', 'pos');
        await page.click('#btn-clear-evidences');
        await page.waitForTimeout(150);
        chart = await readChartBuckets(page);
        assert.equal(chart.posCount, 0);
        assert.equal(chart.negCount, 0);
        await assertNoRuntimeErrors();
      }
    },

    // =========================================================================
    // F-E3: Ranked Differentials & Bayesian/System One Fusion (5 tests)
    // =========================================================================
    {
      id: 'T1-E3-01',
      tier: 1,
      feature: 'F-E3',
      description: 'Top-10 ranked differential list with descending probabilities and CRITICAL RULE-OUT badges',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await selectPreset(page, 'ddx-02-possible_nstemi_stemi');
        const rows = await readDifferentials(page);
        assert.equal(rows.length, 10, 'Expected Top 10 differential rows');
        for (let i = 1; i < rows.length; i++) {
          assert.ok(rows[i - 1].probPct >= rows[i].probPct, `Expected descending prob at row ${i}`);
        }
        assert.ok(rows[0].icd10.length >= 2, 'Expected ICD-10 badge on winner');
        assert.ok(rows.some((r) => r.criticalRuleOut), 'Expected CRITICAL RULE-OUT badge for sev <= 2 conditions');
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T1-E3-02',
      tier: 1,
      feature: 'F-E3',
      description: 'ESI triage badge critical vs low-acuity styling and levels',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await selectPreset(page, 'ddx-01-anaphylaxis');
        const acs = await readWinnerAndTriage(page);
        assert.equal(acs.esiLevel, 1);
        assert.equal(acs.esiCritical, true);

        await startBlankPatient(page);
        await chartEvidenceByCode(page, 'E_181', 'pos');
        await chartEvidenceByCode(page, 'E_97', 'pos');
        await chartEvidenceByCode(page, 'E_201', 'pos');
        await waitForRevealCards(page);
        const urti = await readWinnerAndTriage(page);
        assert.ok(urti.esiLevel >= 4, `Expected ESI 4-5 for benign URTI, got ESI ${urti.esiLevel}`);
        assert.equal(urti.esiCritical, false);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T1-E3-03',
      tier: 1,
      feature: 'F-E3',
      description: 'Bedside CDR cards (HEART >= 4, Wells PE, CURB-65, Red Flags)',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await page.fill('#patient-age-input', '66');
        await chartEvidenceByCode(page, 'E_14', 'pos');
        await chartEvidenceByCode(page, 'E_50', 'pos');
        await chartEvidenceByCode(page, 'E_104', 'pos');
        await chartEvidenceByCode(page, 'E_69', 'pos');
        await chartEvidenceByCode(page, 'E_79', 'pos');
        await waitForRevealCards(page);

        const cdrs = await readCdrCards(page);
        assert.equal(cdrs.length, 4);
        const heart = cdrs.find((c) => /HEART/i.test(c.title));
        const redFlags = cdrs.find((c) => /RED FLAGS/i.test(c.title));
        assert.ok(heart && /HIGH_RISK_ACS/i.test(heart.tier), `Expected HIGH_RISK_ACS, got ${heart?.tier}`);
        assert.ok(redFlags && !/^0\s+Active/i.test(redFlags.scoreText), `Expected >=1 active red flag, got ${redFlags?.scoreText}`);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T1-E3-04',
      tier: 1,
      feature: 'F-E3',
      description: 'Pertinent negative LR- down-ranks competing diagnosis posterior',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await chartEvidenceByCode(page, 'E_66', 'pos');
        await chartEvidenceByCode(page, 'E_201', 'pos');
        await chartEvidenceByCode(page, 'E_91', 'pos');
        await waitForRevealCards(page);

        const before = await readDifferentials(page);
        const pnaBefore = before.find((r) => /Pneumonia/i.test(r.name))?.probPct ?? 0;

        await chartEvidenceByCode(page, 'E_91', 'neg');
        await chartEvidenceByCode(page, 'E_77', 'neg');
        await chartEvidenceByCode(page, 'E_94', 'neg');
        await waitForRevealCards(page);

        const after = await readDifferentials(page);
        const pnaAfter = after.find((r) => /Pneumonia/i.test(r.name))?.probPct ?? 0;
        assert.ok(pnaAfter < pnaBefore, `Expected Pneumonia posterior to drop after denying fever/sputum/chills (${pnaBefore}% -> ${pnaAfter}%)`);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T1-E3-05',
      tier: 1,
      feature: 'F-E3',
      description: 'System One & QMR-DT fusion consistency between Card 01 UI and Card 06 Inspector JSON',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await selectPreset(page, 'ddx-02-possible_nstemi_stemi', { waitForEval: true });
        const ui = await readWinnerAndTriage(page);
        const insp = await readInspectorJson(page);
        assert.ok(insp.response?.primary_diagnosis?.choice, 'Inspector response missing primary_diagnosis');
        assert.ok(insp.response?.diagnostic_workup_pathway?.choice, 'Inspector response missing diagnostic_workup_pathway');
        assert.ok(ui.name.length > 0 && ui.ordersTitle.length > 0);
        await assertNoRuntimeErrors();
      }
    },

    // =========================================================================
    // F-E4: Interactive Follow-Up Questions & Dynamic Re-Ranking (5 tests)
    // =========================================================================
    {
      id: 'T1-E4-01',
      tier: 1,
      feature: 'F-E4',
      description: 'Follow-up questions ordered by non-negative Shannon information gain (ΔH)',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await chartEvidenceByCode(page, 'E_201', 'pos');
        await chartEvidenceByCode(page, 'E_66', 'pos');
        await waitForRevealCards(page);

        const qs = await readVoiQuestions(page);
        assert.ok(qs.length >= 2, 'Expected at least 2 VOI follow-up questions');
        for (let i = 0; i < qs.length; i++) {
          assert.ok(qs[i].gainBits >= 0, `Question ${i} has negative gain ${qs[i].gainBits}`);
          if (i > 0) {
            assert.ok(qs[i - 1].gainBits >= qs[i].gainBits, 'Questions must be sorted by descending ΔH');
          }
        }
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T1-E4-02',
      tier: 1,
      feature: 'F-E4',
      description: 'Answering + Yes on follow-up updates chart and re-ranks differentials',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await chartEvidenceByCode(page, 'E_201', 'pos');
        await chartEvidenceByCode(page, 'E_66', 'pos');
        await waitForRevealCards(page);

        const qsBefore = await readVoiQuestions(page);
        const target = qsBefore.find((q) => q.hasYes);
        assert.ok(target, 'Expected at least one binary + Yes follow-up question');
        const chartBefore = await readChartBuckets(page);

        await answerVoiQuestion(page, target.index, 'yes');
        const chartAfter = await readChartBuckets(page);
        const qsAfter = await readVoiQuestions(page);
        assert.ok(chartAfter.posCount > chartBefore.posCount, 'Expected + Positives count to increase after + Yes');
        assert.ok(!qsAfter.some((q) => q.code && q.code === target.code), 'Answered question should disappear from VOI list');
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T1-E4-03',
      tier: 1,
      feature: 'F-E4',
      description: 'Answering − No on follow-up adds pertinent negative and updates entropy',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await chartEvidenceByCode(page, 'E_201', 'pos');
        await chartEvidenceByCode(page, 'E_66', 'pos');
        await waitForRevealCards(page);

        const qsBefore = await readVoiQuestions(page);
        const target = qsBefore.find((q) => q.hasNo);
        assert.ok(target, 'Expected binary − No follow-up question');
        const negBefore = (await readChartBuckets(page)).negCount;

        await answerVoiQuestion(page, target.index, 'no');
        const negAfter = (await readChartBuckets(page)).negCount;
        const qsAfter = await readVoiQuestions(page);
        assert.equal(negAfter, negBefore + 1, 'Expected − Negatives count to increment by 1');
        assert.ok(!qsAfter.some((q) => q.code && q.code === target.code), 'Denied question should leave VOI list');
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T1-E4-04',
      tier: 1,
      feature: 'F-E4',
      description: 'Categorical/ordinal follow-up selection when pain (E_53) is present',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await chartEvidenceByCode(page, 'E_53', 'pos');
        await chartEvidenceByCode(page, 'E_14', 'pos');
        await waitForRevealCards(page);

        const qs = await readVoiQuestions(page);
        assert.ok(qs.length >= 1, 'Expected follow-up questions for pain encounter');
        const diffsBefore = await readDifferentials(page);
        const beforeChart = await readChartBuckets(page);

        // Check if any categorical/ordinal child question appears (E_54..E_59)
        const catQ = qs.find((q) => /^E_5[456789]$/.test(q.code) || q.hasSelect || q.valueButtons.length > 0 || q.hasRangeOrNumber);
        if (catQ) {
          let chosenVal = null;
          if (catQ.valueButtons.length > 0) {
            chosenVal = catQ.valueButtons[0].value;
            await answerVoiQuestion(page, catQ.index, chosenVal);
          } else if (catQ.hasSelect && catQ.selectOptions.length > 1) {
            chosenVal = catQ.selectOptions[1].value;
            await answerVoiQuestion(page, catQ.index, chosenVal);
          } else if (catQ.hasRangeOrNumber) {
            chosenVal = '7';
            await answerVoiQuestion(page, catQ.index, chosenVal);
          } else if (catQ.hasYes) {
            await answerVoiQuestion(page, catQ.index, 'yes');
          }
          await waitForRevealCards(page);
          const afterChart = await readChartBuckets(page);
          const diffsAfter = await readDifferentials(page);
          const qsAfter = await readVoiQuestions(page);
          assert.ok(afterChart.posCount >= beforeChart.posCount, 'Chart updated after categorical/ordinal answer');
          assert.ok(
            !qsAfter.some((q) => q.code && q.code === catQ.code),
            `Answered categorical/ordinal question ${catQ.code} should leave VOI list`
          );
          if (chosenVal) {
            const insp = await readInspectorJson(page);
            const inspStr = JSON.stringify(insp.request?.state?.presenting_symptoms_by_information_content || []);
            assert.ok(
              afterChart.allText.includes(chosenVal) || inspStr.includes(catQ.code),
              `Expected selected categorical/ordinal value/code (${catQ.code}=${chosenVal}) reflected in chart or telemetry`
            );
          }
          assert.notDeepEqual(
            diffsAfter.map((d) => `${d.name}:${d.probPct}`),
            diffsBefore.map((d) => `${d.name}:${d.probPct}`),
            'Differentials should re-rank or update posteriors after answering follow-up'
          );
        } else {
          // Answer top follow-up question and verify chart + differential update
          const target = qs.find((q) => q.hasYes) || qs[0];
          assert.ok(target && target.hasYes, 'Expected answerable follow-up question when pain is present');
          await answerVoiQuestion(page, target.index, 'yes');
          await waitForRevealCards(page);
          const afterChart = await readChartBuckets(page);
          const qsAfter = await readVoiQuestions(page);
          const diffsAfter = await readDifferentials(page);
          assert.ok(afterChart.posCount > beforeChart.posCount, 'Expected + Positives count to increase after follow-up');
          assert.ok(!qsAfter.some((q) => q.code && q.code === target.code), 'Answered follow-up should leave VOI list');
          assert.notDeepEqual(
            diffsAfter.map((d) => `${d.name}:${d.probPct}`),
            diffsBefore.map((d) => `${d.name}:${d.probPct}`),
            'Differentials must re-rank / update posteriors after answering follow-up'
          );
        }
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T1-E4-05',
      tier: 1,
      feature: 'F-E4',
      description: 'Rule-in + Ask pill inside Card 04 differential adds finding and updates',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await chartEvidenceByCode(page, 'E_201', 'pos');
        await waitForRevealCards(page);

        const diffsBefore = await readDifferentials(page);
        const withMissing = diffsBefore.find((d) => d.missing.length > 0);
        assert.ok(withMissing, 'Expected at least one differential row with a missing + Ask pill');
        const targetCode = withMissing.missing[0].code;

        await page.locator(`#choice-candidates-list [data-add-missing="${targetCode}"]`).first().click();
        await page.waitForTimeout(150);
        const chart = await readChartBuckets(page);
        assert.ok(
          chart.positives.some((p) => p.code === targetCode) || chart.antecedents.some((a) => a.code === targetCode),
          `Expected ${targetCode} added to chart from + Ask pill`
        );
        await assertNoRuntimeErrors();
      }
    },

    // =========================================================================
    // F-E5: Pathology & Severity-Matched Order Sets & Disposition (5 tests)
    // =========================================================================
    {
      id: 'T1-E5-01',
      tier: 1,
      feature: 'F-E5',
      description: 'Anaphylaxis ESI 1 order set includes IM Epinephrine and resuscitation disposition',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await selectPreset(page, 'ddx-01-anaphylaxis');
        const ui = await readWinnerAndTriage(page);
        assert.match(ui.name, /Anaphylaxis/i);
        assert.equal(ui.esiLevel, 1);
        assert.match(ui.ordersText, /Epinephrine/i, 'Anaphylaxis MUST include IM Epinephrine');
        assert.doesNotMatch(ui.ordersDisposition, /Outpatient.*Self-Care/i);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T1-E5-02',
      tier: 1,
      feature: 'F-E5',
      description: 'Benign URTI ESI 5 order set has ZERO IM Epinephrine, laryngoscopy, or ABG',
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
        assert.ok(ui.esiLevel >= 4, `Expected ESI 4-5 for benign URTI, got ESI ${ui.esiLevel}`);
        assert.doesNotMatch(ui.ordersText, /IM Epinephrine|Epinephrine/i, 'Benign URTI MUST NOT show IM Epinephrine');
        assert.doesNotMatch(ui.ordersText, /laryngoscopy/i, 'Benign URTI MUST NOT show laryngoscopy');
        assert.doesNotMatch(ui.ordersText, /\bABG\b/i, 'Benign URTI MUST NOT show ABG');
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T1-E5-03',
      tier: 1,
      feature: 'F-E5',
      description: 'ACS / NSTEMI-STEMI order set includes STAT 12-lead ECG, hs-Troponin, telemetry',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await selectPreset(page, 'ddx-02-possible_nstemi_stemi');
        const ui = await readWinnerAndTriage(page);
        assert.match(ui.ordersText, /ECG/i);
        assert.match(ui.ordersText, /Troponin/i);
        assert.match(ui.ordersText, /Telemetry|Cardiac/i);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T1-E5-04',
      tier: 1,
      feature: 'F-E5',
      description: 'Rib Fracture vs Boerhaave order set differentiation',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        // Rib fracture setup
        await startBlankPatient(page);
        await chartEvidenceByCode(page, 'E_216', 'pos');
        await chartEvidenceByCode(page, 'E_153', 'pos');
        await chartEvidenceByCode(page, 'E_203', 'pos');
        await chartEvidenceByCode(page, 'E_220', 'pos');
        await waitForRevealCards(page);
        const rib = await readWinnerAndTriage(page);
        assert.match(rib.name, /rib fracture/i);
        assert.doesNotMatch(rib.ordersText, /Gastrografin|Upper Endoscopy|\bEGD\b/i, 'Rib fracture must not order Gastrografin/EGD');

        // Boerhaave setup
        await selectPreset(page, 'ddx-14-boerhaave');
        const boer = await readWinnerAndTriage(page);
        assert.match(boer.name, /Boerhaave/i);
        assert.match(boer.ordersText, /NPO|Gastrografin|contrast/i);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T1-E5-05',
      tier: 1,
      feature: 'F-E5',
      description: 'Panic Attack vs Guillain-Barre order set differentiation',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await selectPreset(page, 'ddx-48-panic_attack');
        const panic = await readWinnerAndTriage(page);
        assert.match(panic.name, /Panic attack/i);
        assert.equal(panic.esiLevel, 5);
        assert.doesNotMatch(panic.ordersText, /Lumbar Puncture|\bEMG\b|Forced Vital Capacity/i, 'Panic attack must not show LP/EMG');

        await selectPreset(page, 'ddx-08-guillain_barr_syndrome');
        const gbs = await readWinnerAndTriage(page);
        assert.match(gbs.name, /Guillain/i);
        assert.match(gbs.ordersText, /Lumbar Puncture|EMG|FVC|NIF/i);
        await assertNoRuntimeErrors();
      }
    },

    // =========================================================================
    // F-E6: MDM / SOAP Note & Interactive Order Checklist (5 tests)
    // =========================================================================
    {
      id: 'T1-E6-01',
      tier: 1,
      feature: 'F-E6',
      description: 'MDM / SOAP note reflects demographics, ESI, HPI, +, −, and Hx',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await page.fill('#patient-age-input', '63');
        await page.selectOption('#patient-sex-select', 'M');
        await page.fill('#clinical-narrative-input', '63yo M acute substernal chest pressure');
        await chartEvidenceByCode(page, 'E_14', 'pos');
        await chartEvidenceByCode(page, 'E_91', 'neg');
        await chartEvidenceByCode(page, 'E_104', 'pos');
        await waitForRevealCards(page);

        const mdm = await openMdmNote(page);
        assert.match(mdm, /63yo Male/);
        assert.match(mdm, /63yo M acute substernal chest pressure/);
        assert.match(mdm, /Pertinent Positives \(\+\):.*Chest pain at rest/i);
        assert.match(mdm, /Pertinent Negatives \(−\):.*Fever/i);
        assert.match(mdm, /PMH \/ Risk Factors \(Hx\):.*Hypertension/i);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T1-E6-02',
      tier: 1,
      feature: 'F-E6',
      description: 'MDM note includes bedside CDRs and top-5 differentials with ICD-10',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await selectPreset(page, 'ddx-02-possible_nstemi_stemi');
        const mdm = await openMdmNote(page);
        assert.match(mdm, /Modified HEART Score:/);
        assert.match(mdm, /Wells PE Criteria:/);
        assert.match(mdm, /CURB-65 Severity:/);
        assert.match(mdm, /1\. .*\[ICD-10 /);
        assert.match(mdm, /5\. .*\[ICD-10 /);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T1-E6-03',
      tier: 1,
      feature: 'F-E6',
      description: 'MDM note Section 4 matches active Card 01 order set title and disposition',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await selectPreset(page, 'ddx-06-pulmonary_embolism');
        const ui = await readWinnerAndTriage(page);
        const mdm = await openMdmNote(page);
        assert.ok(mdm.includes(ui.ordersTitle), `MDM Section 4 missing order set title "${ui.ordersTitle}"`);
        assert.ok(mdm.includes(ui.ordersDisposition), `MDM Section 4 missing disposition "${ui.ordersDisposition}"`);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T1-E6-04',
      tier: 1,
      feature: 'F-E6',
      description: 'Copy MDM / SOAP Note writes exact note text to clipboard',
      async run(ctx) {
        const session = await ctx.openIsolatedSession({ permissions: ['clipboard-read', 'clipboard-write'] });
        try {
          const { page, assertNoRuntimeErrors } = session;
          await openApp(page, ctx.baseUrl);
          await selectPreset(page, 'ddx-02-possible_nstemi_stemi');
          const mdm = await openMdmNote(page);
          await page.click('#btn-copy-mdm-note');
          await page.waitForTimeout(200);
          const copiedLabel = await page.textContent('#copy-mdm-label');
          assert.match(copiedLabel || '', /Copied/i);
          const clipText = await page.evaluate(() => navigator.clipboard.readText());
          assert.equal(clipText, mdm);
          await assertNoRuntimeErrors();
        } finally {
          await session.close();
        }
      }
    },
    {
      id: 'T1-E6-05',
      tier: 1,
      feature: 'F-E6',
      description: 'Order checklist items render cleanly and support interactive click/toggle without errors',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await selectPreset(page, 'ddx-19-pneumonia');
        const count = await page.locator('#orders-checklist .order-check-item, #orders-checklist li').count();
        assert.ok(count >= 3, `Expected >=3 order checklist items, got ${count}`);
        const firstCheckbox = page.locator('#orders-checklist input[type="checkbox"]').first();
        if ((await firstCheckbox.count()) > 0) {
          const before = await firstCheckbox.isChecked();
          await firstCheckbox.click();
          const after = await firstCheckbox.isChecked();
          assert.notEqual(after, before, 'Checkbox state should toggle on click');
        } else {
          await page.locator('#orders-checklist li').first().click();
        }
        await assertNoRuntimeErrors();
      }
    },

    // =========================================================================
    // F-E7: Browser Runtime Health, COOP/COEP & Model Loading UX (5 tests)
    // =========================================================================
    {
      id: 'T1-E7-01',
      tier: 1,
      feature: 'F-E7',
      description: 'Cross-origin isolation, SharedArrayBuffer, and WebAssembly enabled',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        const caps = await getRuntimeCapabilities(page);
        assert.equal(caps.crossOriginIsolated, true, 'window.crossOriginIsolated MUST be true');
        assert.equal(caps.hasSharedArrayBuffer, true, 'SharedArrayBuffer MUST be available');
        assert.equal(caps.hasWebAssembly, true, 'WebAssembly MUST be available');
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T1-E7-02',
      tier: 1,
      feature: 'F-E7',
      description: 'Zero console/page/worker/local-HTTP errors across presets and custom runs',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await selectPreset(page, 'ddx-01-anaphylaxis');
        await selectPreset(page, 'ddx-06-pulmonary_embolism');
        await startBlankPatient(page);
        await chartEvidenceByCode(page, 'E_201', 'pos');
        await waitForRevealCards(page);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T1-E7-03',
      tier: 1,
      feature: 'F-E7',
      description: 'OpenJev auto-initialization & model readiness without Cloud BYOK key',
      async run(ctx) {
        const session = await ctx.openIsolatedSession({ preserveSharedOpfs: false });
        try {
          const { page, assertNoRuntimeErrors } = session;
          await openApp(page, ctx.baseUrl);
          const catalogLiveJevReady = await page.evaluate(async () => {
            try {
              const r = await fetch('./api/catalog');
              if (!r.ok) return false;
              const j = await r.json();
              return Boolean(j?.engine?.liveJevReady);
            } catch {
              return false;
            }
          });
          if (!catalogLiveJevReady) {
            await page.waitForFunction(
              () => /^openjev:/.test(document.getElementById('engine-mode-select')?.value || ''),
              null,
              { timeout: 5000 }
            );
            const modeVal = await page.inputValue('#engine-mode-select');
            assert.match(modeVal, /^openjev:/, `Expected OpenJev auto-selected when liveJevReady is false, got ${modeVal}`);
          } else {
            await selectOpenJevModel(page, ctx.modelId);
          }
          await ensureOpenJevReady(page, ctx.modelId);
          const status = await page.textContent('#engine-status-text');
          assert.match(status || '', /READY|MS/i);
          await assertNoRuntimeErrors();
        } finally {
          await session.close();
        }
      }
    },
    {
      id: 'T1-E7-04',
      tier: 1,
      feature: 'F-E7',
      description: 'Non-blocking loading/queueing UX while OpenJev is initializing',
      async run(ctx) {
        const session = await ctx.openIsolatedSession();
        try {
          const { page, assertNoRuntimeErrors } = session;
          await openApp(page, ctx.baseUrl);
          await selectOpenJevModel(page, ctx.modelId);
          // Start loading OpenJev and immediately submit a clinical note while loading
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
          assertSystemOneExtractionEvents(events, 'T1-E7-04');
          const chart = await readChartBuckets(page);
          assert.ok(chart.posCount >= 2, 'Queued note should populate findings once OpenJev finishes loading');
          await assertNoRuntimeErrors();
        } finally {
          await session.close();
        }
      }
    },
    {
      id: 'T1-E7-05',
      tier: 1,
      feature: 'F-E7',
      description: 'Top drawers, eval-results.json, and wllama.wasm asset integrity',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await page.click('#btn-toggle-eval');
        assert.equal(await page.locator('#drawer-eval').evaluate((el) => el.hasAttribute('hidden')), false);
        assert.ok((await page.locator('#eval-matrix-tbody tr').count()) >= 3);
        await page.click('#btn-close-eval');

        await page.click('#btn-toggle-arch');
        assert.equal(await page.locator('#drawer-arch').evaluate((el) => el.hasAttribute('hidden')), false);
        await page.click('#btn-close-arch');

        const wasmResp = await page.evaluate(async () => {
          const r = await fetch('./vendor/wllama/wasm/wllama.wasm');
          return { status: r.status, contentType: r.headers.get('content-type') || '' };
        });
        assert.equal(wasmResp.status, 200);
        assert.match(wasmResp.contentType, /wasm|octet-stream/i);
        await assertNoRuntimeErrors();
      }
    },

    // =========================================================================
    // F-E8: Zero Regex / Lexicon Contract Guard (Static & Runtime) (5 tests)
    // =========================================================================
    {
      id: 'T1-E8-01',
      tier: 1,
      feature: 'F-E8',
      description: 'Static guard: zero CLINICAL_SYNONYM_LEXICON occurrences across all 6 core files',
      async run() {
        const res = checkZeroSynonymLexicon();
        assert.ok(res.ok, `CLINICAL_SYNONYM_LEXICON violations: ${JSON.stringify(res.violations)}`);
      }
    },
    {
      id: 'T1-E8-02',
      tier: 1,
      feature: 'F-E8',
      description: 'Static guard: zero regex narrative parsing (isNegatedClause / .test(clause))',
      async run() {
        const res = checkNoNarrativeRegexParsing();
        assert.ok(res.ok, `Narrative regex violations: ${JSON.stringify(res.violations)}`);
      }
    },
    {
      id: 'T1-E8-03',
      tier: 1,
      feature: 'F-E8',
      description: 'Static guard: openjev-worker.js implements extract_findings via Wllama',
      async run() {
        const res = checkWorkerImplementsExtractFindings();
        assert.ok(res.ok, `Worker extract_findings violations: ${JSON.stringify(res.violations)}`);
      }
    },
    {
      id: 'T1-E8-04',
      tier: 1,
      feature: 'F-E8',
      description: 'Runtime guard: note analysis invokes System One worker extract_findings',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await startBlankPatient(page);
        const events = await submitHpiNote(page, {
          age: 50,
          sex: 'M',
          narrative: 'fever, cough, and chest pain'
        });
        assertSystemOneExtractionEvents(events, 'T1-E8-04');
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T1-E8-05',
      tier: 1,
      feature: 'F-E8',
      description: 'Runtime guard: zero hidden regex fallback when worker extract_findings is blocked',
      async run(ctx) {
        const session = await ctx.openIsolatedSession();
        try {
          const { page, assertNoRuntimeErrors } = session;
          await openApp(page, ctx.baseUrl);
          await ensureOpenJevReady(page, ctx.modelId);
          await startBlankPatient(page);

          // Activate controlled test hook that blocks worker extract_findings postMessage
          await page.evaluate(() => {
            window.__ddxWorkerTestHook.blockExtract = true;
          });
          await page.fill('#clinical-narrative-input', 'crushing chest pain, fever, cough, and wheezing');
          await page.click('#btn-run-diagnosis');
          await page.waitForTimeout(1500);

          const chart = await readChartBuckets(page);
          const events = await getWorkerEvents(page);
          const sentExtract = events.some((e) => e.dir === 'out' && e.data?.type === 'extract_findings');
          assert.ok(sentExtract, 'Expected UI to dispatch extract_findings to System One worker');
          assert.equal(
            chart.posCount,
            0,
            `Forbidden hidden regex fallback populated ${chart.posCount} findings while worker extract_findings was blocked`
          );
          assert.equal(chart.negCount, 0);
          await assertNoRuntimeErrors();
        } finally {
          await session.close();
        }
      }
    }
  ];
}

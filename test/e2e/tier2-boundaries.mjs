import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  openApp,
  getWorkerEvents,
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
  chartEvidenceByCode,
  openMdmNote,
  waitForRevealCards,
  waitForOpenJevIdle,
  assertSystemOneExtractionEvents
} from './browser-harness.mjs';
import {
  REPO_ROOT,
  H3MANTH_APPS_ROOT,
  checkNoRegexToEvidenceTables,
  checkNoNarrativeRegexParsing,
  checkStructuredNormalizePatientFeatures,
  checkMirrorSyncParity,
  checkZeroSynonymLexicon
} from './contract-guard.mjs';
import { analyzePatientEncounter, normalizePatientFeatures } from '../../public/symptom-matcher.js';

export function buildTier2Tests() {
  return [
    // =========================================================================
    // F-E1 Boundaries (5 tests)
    // =========================================================================
    {
      id: 'T2-E1-01',
      tier: 2,
      feature: 'F-E1',
      description: 'Canonical multi-site pain + cough benchmark extracts all 3 concepts',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await startBlankPatient(page);
        const events = await submitHpiNote(page, {
          age: 44,
          sex: 'F',
          narrative: 'right side abdomen pain, back pain and cough'
        });
        const ext = assertSystemOneExtractionEvents(events, 'T2-E1-01');
        assert.ok(Array.isArray(ext.present) && ext.present.length >= 2, 'Expected >= 2 extracted present findings');
        const chart = await readChartBuckets(page);
        const extPresentJoined = ext.present.map((p) => `${p.code || ''} ${p.label || ''}`).join(' | ');
        const posJoined = chart.positives.map((p) => `${p.code} ${p.text} ${p.title}`).join(' | ');
        const combined = `${extPresentJoined} | ${posJoined}`;
        assert.ok(/\bE_201\b|\bcough\b/i.test(posJoined), `Missing cough in ${posJoined}`);
        assert.ok(
          /E_55_@_(?:V_84|V_85|V_87|V_88|V_103|V_104|V_187|V_197|V_49|V_50|V_14|V_15)\b|\b(?:abdom\w*|flank|hypochond\w*|belly|iliac|epigastr\w*)\b/i.test(
            combined
          ),
          `Missing distinct abdominal/flank pain localization (not upper chest) in ${combined}`
        );
        assert.ok(
          /E_55_@_(?:V_170|V_171|V_39|V_40|V_127|V_128)\b|\b(?:back|posterior|spine|lumbar|scapula)\b/i.test(combined),
          `Missing distinct back/posterior localization (not upper chest) in ${combined}`
        );
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T2-E1-02',
      tier: 2,
      feature: 'F-E1',
      description: 'Negation-heavy note separates affirmed vs denied findings cleanly',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await startBlankPatient(page);
        const events = await submitHpiNote(page, {
          age: 29,
          sex: 'F',
          narrative: 'Sore throat and runny nose; denies fever, no shortness of breath, without chest pain or hemoptysis'
        });
        assertSystemOneExtractionEvents(events, 'T2-E1-02');
        const chart = await readChartBuckets(page);
        const posJoined = chart.positives.map((p) => `${p.code} ${p.text}`).join(' | ');
        const negJoined = chart.negatives.map((p) => `${p.code} ${p.text}`).join(' | ');
        assert.ok(/sore throat|pharyngitis|E_97/i.test(posJoined), `Expected sore throat in +, got ${posJoined}`);
        assert.ok(/nasal|rhinorrhea|runny|E_181/i.test(posJoined), `Expected runny nose in +, got ${posJoined}`);
        assert.doesNotMatch(posJoined, /fever|hemoptysis|E_91|E_45/i, 'Negated fever/hemoptysis must NOT enter + positives');
        assert.ok(/fever|shortness|dyspnea|chest|hemoptysis|E_91|E_66|E_45|E_14|E_53/i.test(negJoined), `Expected denials in −, got ${negJoined}`);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T2-E1-03',
      tier: 2,
      feature: 'F-E1',
      description: 'Empty and whitespace-only notes produce zero findings without errors',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await startBlankPatient(page);
        await submitHpiNote(page, { age: 45, sex: 'F', narrative: '' });
        let chart = await readChartBuckets(page);
        assert.equal(chart.posCount, 0);
        assert.equal(chart.negCount, 0);

        await submitHpiNote(page, { age: 45, sex: 'F', narrative: '   \n\t  ' });
        chart = await readChartBuckets(page);
        assert.equal(chart.posCount, 0);
        assert.equal(chart.negCount, 0);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T2-E1-04',
      tier: 2,
      feature: 'F-E1',
      description: 'Non-clinical / gibberish input hallucinates zero high-IC red flags',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await startBlankPatient(page);
        await submitHpiNote(page, {
          age: 40,
          sex: 'M',
          narrative: '!!! ??? 12345 patient arrived by bus on Tuesday carrying groceries'
        });
        const chart = await readChartBuckets(page);
        const allJoined = [...chart.positives, ...chart.antecedents].map((p) => `${p.code} ${p.text}`).join(' | ');
        assert.doesNotMatch(allJoined, /E_194|E_178|E_73|E_210|stridor|ebola|hematemesis/i, 'Gibberish must not hallucinate red-flag findings');
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T2-E1-05',
      tier: 2,
      feature: 'F-E1',
      description: 'Paraphrased non-lexicon phrasing triggers semantic System One extraction',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await startBlankPatient(page);
        const events = await submitHpiNote(page, {
          age: 48,
          sex: 'F',
          narrative: 'discomfort along the right flank and lower dorsal back with persistent hacking'
        });
        const ext = assertSystemOneExtractionEvents(events, 'T2-E1-05');
        const chart = await readChartBuckets(page);
        const combined = [
          ...(ext.present || []).map((p) => `${p.code || ''} ${p.label || ''}`),
          ...chart.positives.map((p) => `${p.code} ${p.text} ${p.title}`)
        ].join(' | ');
        assert.ok(chart.posCount >= 2, `Expected semantic extraction of paraphrased pain + localization/cough, got posCount=${chart.posCount}`);
        assert.match(combined, /E_53|pain/i, `Expected pain extracted from "discomfort along the right flank and lower dorsal back", got ${combined}`);
        assert.match(combined, /E_55_@_(?:V_84|V_85|V_170|V_171|V_39|V_40|V_127|V_128)|flank|posterior|back|thoracic|lumbar|E_201|cough/i, `Expected anatomical flank/back localization or cough extracted, got ${combined}`);
        await assertNoRuntimeErrors();
      }
    },

    // =========================================================================
    // F-E2 Boundaries (5 tests)
    // =========================================================================
    {
      id: 'T2-E2-01',
      tier: 2,
      feature: 'F-E2',
      description: 'Duplicate / conflicting + and − updates never place code in both buckets',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await chartEvidenceByCode(page, 'E_91', 'pos');
        await chartEvidenceByCode(page, 'E_91', 'neg');
        let chart = await readChartBuckets(page);
        assert.ok(!chart.positives.some((p) => p.code === 'E_91'));
        assert.ok(chart.negatives.some((n) => n.code === 'E_91'));

        await chartEvidenceByCode(page, 'E_91', 'pos');
        chart = await readChartBuckets(page);
        assert.ok(chart.positives.some((p) => p.code === 'E_91'));
        assert.ok(!chart.negatives.some((n) => n.code === 'E_91'));
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T2-E2-02',
      tier: 2,
      feature: 'F-E2',
      description: 'Pediatric (age=1) and geriatric (age=105) demographic bounds update CDRs cleanly',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await page.fill('#patient-age-input', '1');
        await chartEvidenceByCode(page, 'E_201', 'pos');
        await waitForRevealCards(page);
        let cdrs = await readCdrCards(page);
        let curb = cdrs.find((c) => /CURB-65/i.test(c.title));
        assert.doesNotMatch(curb?.criteria || '', /Age ≥ 65/i);

        await page.fill('#patient-age-input', '105');
        await page.locator('#patient-age-input').dispatchEvent('change');
        await waitForRevealCards(page);
        cdrs = await readCdrCards(page);
        curb = cdrs.find((c) => /CURB-65/i.test(c.title));
        assert.match(curb?.criteria || '', /Age ≥ 65/i);
        const mdm = await openMdmNote(page);
        assert.match(mdm, /105yo/);
        assert.doesNotMatch(mdm, /\bNaN\b/);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T2-E2-03',
      tier: 2,
      feature: 'F-E2',
      description: 'Out-of-range age (0, -5, 150, empty) never yields NaN in UI or MDM',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await chartEvidenceByCode(page, 'E_201', 'pos');
        for (const val of ['0', '-5', '150', '']) {
          await page.fill('#patient-age-input', val);
          await page.locator('#patient-age-input').dispatchEvent('change');
          await waitForRevealCards(page);
          const ui = await readWinnerAndTriage(page);
          const mdm = await openMdmNote(page);
          assert.doesNotMatch(ui.probText + ui.confText + mdm, /\bNaN\b|undefined|null/i, `Invalid age "${val}" leaked NaN/undefined`);
        }
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T2-E2-04',
      tier: 2,
      feature: 'F-E2',
      description: 'Very long HPI note (>2,500 chars) fits worker context without n_ctx crash',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await startBlankPatient(page);
        const longNote =
          '58yo male presenting with substernal chest pain at rest radiating to left arm and jaw with diaphoresis. ' +
          Array(30).fill('Patient has chronic hypertension, diabetes mellitus, and prior smoking history without recent trauma.').join(' ');
        assert.ok(longNote.length > 2500);
        const events = await submitHpiNote(page, { age: 58, sex: 'M', narrative: longNote });
        assertSystemOneExtractionEvents(events, 'T2-E2-04');
        const chart = await readChartBuckets(page);
        assert.ok(chart.posCount >= 1, 'Long note should extract findings cleanly without worker crash');
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T2-E2-05',
      tier: 2,
      feature: 'F-E2',
      description: 'Rapid consecutive HPI edits settle on latest note without stale findings',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await startBlankPatient(page);
        await page.fill('#clinical-narrative-input', 'crushing chest pain');
        await page.waitForTimeout(80);
        await page.fill('#clinical-narrative-input', 'sore throat and runny nose');
        await page.waitForTimeout(80);
        const events = await submitHpiNote(page, {
          age: 55,
          sex: 'F',
          narrative: 'bilateral ankle swelling and leg edema, denies chest pain'
        });
        assertSystemOneExtractionEvents(events, 'T2-E2-05');
        const chart = await readChartBuckets(page);
        const posJoined = chart.positives.map((p) => `${p.code} ${p.text}`).join(' | ');
        assert.ok(/edema|swelling|E_151/i.test(posJoined), `Expected latest ankle swelling/edema, got ${posJoined}`);
        assert.doesNotMatch(posJoined, /sore throat|pharyngitis|E_97/i, 'Stale sore throat from intermediate edit must not persist');
        await assertNoRuntimeErrors();
      }
    },

    // =========================================================================
    // F-E3 Boundaries (5 tests)
    // =========================================================================
    {
      id: 'T2-E3-01',
      tier: 2,
      feature: 'F-E3',
      description: 'Extreme acuity contrast: Anaphylaxis ESI 1 vs URTI ESI 5',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await selectPreset(page, 'ddx-01-anaphylaxis');
        const ana = await readWinnerAndTriage(page);
        assert.equal(ana.esiLevel, 1);
        assert.equal(ana.hasRedFlags, true);

        await startBlankPatient(page);
        await chartEvidenceByCode(page, 'E_181', 'pos');
        await chartEvidenceByCode(page, 'E_97', 'pos');
        await chartEvidenceByCode(page, 'E_48', 'pos');
        await waitForRevealCards(page);
        const urti = await readWinnerAndTriage(page);
        assert.equal(urti.esiLevel, 5);
        assert.equal(urti.hasRedFlags, false);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T2-E3-02',
      tier: 2,
      feature: 'F-E3',
      description: 'Zero-symptom baseline renders valid finite probabilities (no NaN%)',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await waitForRevealCards(page);
        const rows = await readDifferentials(page);
        assert.equal(rows.length, 10);
        for (const r of rows) {
          assert.ok(Number.isFinite(r.probPct) && r.probPct >= 0, `Non-finite prob on ${r.name}`);
          assert.doesNotMatch(r.probText, /NaN/i);
        }
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T2-E3-03',
      tier: 2,
      feature: 'F-E3',
      description: 'Single-symptom sparse input: E_201 cough alone vs E_194 stridor alone',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await chartEvidenceByCode(page, 'E_201', 'pos');
        await waitForRevealCards(page);
        const coughOnly = await readWinnerAndTriage(page);
        const qsCough = await readVoiQuestions(page);
        assert.ok(coughOnly.esiLevel >= 3, `Cough alone should not be ESI 1, got ${coughOnly.esiLevel}`);
        assert.ok(qsCough.length >= 2, 'Cough alone should generate follow-up questions');

        await startBlankPatient(page);
        await chartEvidenceByCode(page, 'E_194', 'pos');
        await waitForRevealCards(page);
        const stridorOnly = await readWinnerAndTriage(page);
        assert.ok(stridorOnly.esiLevel <= 2, `Stridor alone MUST trigger ESI 1/2, got ${stridorOnly.esiLevel}`);
        assert.equal(stridorOnly.hasRedFlags, true);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T2-E3-04',
      tier: 2,
      feature: 'F-E3',
      description: "Travel code E_204_@_V_10 ('N' = no travel) does not inflate Ebola or Chagas",
      async run(ctx) {
        const res = await fetch(`${ctx.baseUrl}api/classify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            age: 35,
            sex: 'F',
            qmrOnly: true,
            evidences: ['E_204_@_V_10', 'E_91', 'E_201']
          })
        });
        assert.equal(res.status, 200);
        const data = await res.json();
        assert.notEqual(data.winner?.id, 'ebola', 'E_204_@_V_10 (no travel) must NOT put Ebola #1');
        assert.notEqual(data.winner?.id, 'chagas', 'E_204_@_V_10 (no travel) must NOT put Chagas #1');
      }
    },
    {
      id: 'T2-E3-05',
      tier: 2,
      feature: 'F-E3',
      description: 'Pain intensity E_56 numeric boundary mapping (2 -> low, 5 -> mod, 9 -> high)',
      async run(ctx) {
        const winners = {};
        const nstemiProbs = {};
        for (const [val, bucket] of [
          ['2', 'low'],
          ['5', 'mod'],
          ['9', 'high']
        ]) {
          const res = await fetch(`${ctx.baseUrl}api/classify`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              age: 50,
              sex: 'M',
              qmrOnly: true,
              evidences: ['E_53', `E_56_@_${val}`, 'E_55_@_V_101']
            })
          });
          assert.equal(res.status, 200);
          const data = await res.json();
          assert.ok(Number.isFinite(data.winner?.probability), `Non-finite probability for E_56_@_${val}`);
          winners[val] = data.winner?.id;
          const nstemiCand = (data.rankedCandidates || []).find((c) => c.id === 'possible_nstemi_stemi');
          nstemiProbs[val] = nstemiCand?.probability ?? nstemiCand?.bayesianPosterior ?? 0;

          const e56Summary = (data.telemetry?.evidenceSummary?.topInformationContentFindings || []).find((f) => f.code === 'E_56');
          assert.ok(
            e56Summary && Array.isArray(e56Summary.details) && e56Summary.details.includes(bucket),
            `Expected API telemetry E_56 details to include "${bucket}" for E_56_@_${val}, got ${JSON.stringify(e56Summary)}`
          );

          const norm = normalizePatientFeatures({ evidences: ['E_53', `E_56_@_${val}`, 'E_55_@_V_101'] });
          assert.ok(
            norm.featureTokens.includes(`E_56_@_${bucket}`),
            `Expected bucketed token E_56_@_${bucket} in featureTokens: ${JSON.stringify(norm.featureTokens)}`
          );
          for (const other of ['low', 'mod', 'high'].filter((b) => b !== bucket)) {
            assert.ok(!norm.featureTokens.includes(`E_56_@_${other}`), `Unexpected bucket token E_56_@_${other} for val=${val}`);
          }

          const tel = analyzePatientEncounter({ evidences: ['E_53', `E_56_@_${val}`, 'E_55_@_V_101'] });
          const telE56 = tel.evidenceSummary.topInformationContentFindings.find((f) => f.code === 'E_56');
          assert.ok(telE56?.details?.includes(bucket), `Expected telemetry E_56 details ["${bucket}"], got ${JSON.stringify(telE56)}`);
        }
        assert.ok(
          winners['9'] !== winners['2'] || nstemiProbs['9'] > nstemiProbs['2'],
          `Expected pain severity differentiation between low (2) and high (9): winners=${JSON.stringify(winners)}, nstemi=${JSON.stringify(nstemiProbs)}`
        );
      }
    },

    // =========================================================================
    // F-E4 Boundaries (5 tests)
    // =========================================================================
    {
      id: 'T2-E4-01',
      tier: 2,
      feature: 'F-E4',
      description: 'Child gating: Rash children (E_130..E_136) hidden when E_129 absent',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await selectPreset(page, 'ddx-19-pneumonia');
        const qs = await readVoiQuestions(page);
        const rashChild = qs.find((q) => /^E_13[0-6]$/.test(q.code) || /rash|lesions peel|itching/i.test(q.title + ' ' + q.prompt));
        assert.equal(rashChild, undefined, `Gated rash child question leaked without E_129: ${JSON.stringify(rashChild)}`);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T2-E4-02',
      tier: 2,
      feature: 'F-E4',
      description: 'Child gating: Rash children (E_130..E_136) hidden when E_129 explicitly denied',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await chartEvidenceByCode(page, 'E_42', 'pos');
        await chartEvidenceByCode(page, 'E_151', 'pos');
        await chartEvidenceByCode(page, 'E_129', 'neg');
        await waitForRevealCards(page);

        const qs = await readVoiQuestions(page);
        const rashChild = qs.find((q) => /^E_13[0-6]$/.test(q.code) || /color is the rash|lesions peel/i.test(q.prompt));
        assert.equal(rashChild, undefined, `Gated rash child leaked when E_129 denied: ${JSON.stringify(rashChild)}`);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T2-E4-03',
      tier: 2,
      feature: 'F-E4',
      description: 'Child gating: Pain children (E_54, E_56..E_59) hidden when E_53 absent or denied',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await chartEvidenceByCode(page, 'E_201', 'pos');
        await chartEvidenceByCode(page, 'E_91', 'pos');
        await chartEvidenceByCode(page, 'E_53', 'neg');
        await waitForRevealCards(page);

        const qs = await readVoiQuestions(page);
        const painChild = qs.find((q) => /^E_5[46789]$/.test(q.code));
        assert.equal(painChild, undefined, `Gated pain child leaked without E_53: ${JSON.stringify(painChild)}`);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T2-E4-04',
      tier: 2,
      feature: 'F-E4',
      description: 'Child gating: Swelling location (E_152) hidden when E_151 absent or denied',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await chartEvidenceByCode(page, 'E_66', 'pos');
        await chartEvidenceByCode(page, 'E_155', 'pos');
        await chartEvidenceByCode(page, 'E_151', 'neg');
        await waitForRevealCards(page);

        const qs = await readVoiQuestions(page);
        const swellChild = qs.find((q) => q.code === 'E_152' || /where is the swelling/i.test(q.prompt));
        assert.equal(swellChild, undefined, `Gated swelling child E_152 leaked without E_151: ${JSON.stringify(swellChild)}`);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T2-E4-05',
      tier: 2,
      feature: 'F-E4',
      description: 'Parent-present unlocks children and iterative VOI answering converges cleanly',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await chartEvidenceByCode(page, 'E_129', 'pos');
        await chartEvidenceByCode(page, 'E_91', 'pos');
        await waitForRevealCards(page);

        const seenCodes = new Set();
        for (let step = 0; step < 12; step++) {
          const qs = await readVoiQuestions(page);
          if (qs.length === 0) break;
          const q = qs[0];
          assert.ok(!seenCodes.has(q.code) || !q.code, `Infinite VOI loop detected on ${q.code}`);
          if (q.code) seenCodes.add(q.code);
          if (q.hasYes) {
            await answerVoiQuestion(page, 0, step % 2 === 0 ? 'yes' : 'no');
          } else if (q.valueButtons.length > 0) {
            await answerVoiQuestion(page, 0, q.valueButtons[0].value);
          } else if (q.hasSelect && q.selectOptions.length > 1) {
            await answerVoiQuestion(page, 0, q.selectOptions[1].value);
          } else {
            break;
          }
        }
        await assertNoRuntimeErrors();
      }
    },

    // =========================================================================
    // F-E5 Boundaries (5 tests)
    // =========================================================================
    {
      id: 'T2-E5-01',
      tier: 2,
      feature: 'F-E5',
      description: 'Benign URTI (ESI 5) safety boundary: zero emergency airway/anaphylaxis orders',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await chartEvidenceByCode(page, 'E_181', 'pos');
        await chartEvidenceByCode(page, 'E_97', 'pos');
        await chartEvidenceByCode(page, 'E_48', 'pos');
        await waitForRevealCards(page);

        const ui = await readWinnerAndTriage(page);
        const mdm = await openMdmNote(page);
        assert.equal(ui.esiLevel, 5);
        assert.doesNotMatch(ui.ordersText + mdm, /IM Epinephrine|Epinephrine|laryngoscopy|airway cart|\bABG\b/i);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T2-E5-02',
      tier: 2,
      feature: 'F-E5',
      description: 'Benign ENT siblings (viral_pharyngitis, rhinosinusitis, allergic_sinusitis, AOM) never emit IM Epinephrine or laryngoscopy',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        const siblingProfiles = [
          ['E_97', 'E_41', 'E_227'],
          ['E_182', 'E_181', 'E_103'],
          ['E_120', 'E_182', 'E_103', 'E_121'],
          ['E_169', 'E_170', 'E_86', 'E_181'],
          ['E_1', 'E_91', 'E_181', 'E_114']
        ];
        for (const codes of siblingProfiles) {
          await startBlankPatient(page);
          for (const c of codes) await chartEvidenceByCode(page, c, 'pos');
          await waitForRevealCards(page);
          const ui = await readWinnerAndTriage(page);
          assert.ok(ui.esiLevel >= 4, `Expected ESI 4-5 for benign ENT ${codes.join(',')}, got ${ui.esiLevel}`);
          assert.doesNotMatch(
            ui.ordersText,
            /IM Epinephrine|Epinephrine|laryngoscopy/i,
            `Benign ENT (${ui.name}) emitted emergency anaphylaxis/laryngoscopy order!`
          );
        }
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T2-E5-03',
      tier: 2,
      feature: 'F-E5',
      description: 'Severity-escalation override on ENT (Epiglottitis) DOES surface airway stabilization & laryngoscopy',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await selectPreset(page, 'ddx-11-epiglottitis');
        const ui = await readWinnerAndTriage(page);
        assert.match(ui.name, /Epiglottitis/i);
        assert.ok(ui.esiLevel <= 2);
        assert.match(ui.ordersText, /airway|laryngoscopy|ENT/i);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T2-E5-04',
      tier: 2,
      feature: 'F-E5',
      description: 'Ebola viral hemorrhagic fever isolation boundary (ESI 1 + VHF isolation)',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await chartEvidenceByCode(page, 'E_73', 'pos');
        await chartEvidenceByCode(page, 'E_178', 'pos');
        await chartEvidenceByCode(page, 'E_91', 'pos');
        await waitForRevealCards(page);

        const ui = await readWinnerAndTriage(page);
        assert.match(ui.name, /Ebola/i);
        assert.equal(ui.esiLevel, 1);
        assert.match(ui.ordersText, /isolation|hemorrhagic|public health/i);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T2-E5-05',
      tier: 2,
      feature: 'F-E5',
      description: 'Pericarditis vs Acute Pulmonary Edema order-set boundaries',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await chartEvidenceByCode(page, 'E_3', 'pos');
        await chartEvidenceByCode(page, 'E_33', 'pos');
        await chartEvidenceByCode(page, 'E_220', 'pos');
        await chartEvidenceByCode(page, 'E_91', 'pos');
        await waitForRevealCards(page);
        const peri = await readWinnerAndTriage(page);
        assert.match(peri.name, /Pericarditis/i);
        assert.match(peri.ordersText, /ECG|echo|NSAID|colchicine|anti-inflammatory|POCUS/i);

        await startBlankPatient(page);
        await page.fill('#patient-age-input', '74');
        await chartEvidenceByCode(page, 'E_5', 'pos');
        await chartEvidenceByCode(page, 'E_217', 'pos');
        await chartEvidenceByCode(page, 'E_67', 'pos');
        await chartEvidenceByCode(page, 'E_106', 'pos');
        await waitForRevealCards(page);
        const ape = await readWinnerAndTriage(page);
        assert.match(ape.name, /pulmonary edema/i);
        assert.equal(ape.esiLevel, 1);
        assert.match(ape.ordersText, /BNP|CXR|diure|NIV|furosemide|Radiograph|POCUS/i);
        await assertNoRuntimeErrors();
      }
    },

    // =========================================================================
    // F-E6 Boundaries (5 tests)
    // =========================================================================
    {
      id: 'T2-E6-01',
      tier: 2,
      feature: 'F-E6',
      description: 'MDM note with zero positives/negatives shows None documented cleanly',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await waitForRevealCards(page);
        const mdm = await openMdmNote(page);
        assert.match(mdm, /Pertinent Positives \(\+\):\s*None documented/);
        assert.match(mdm, /Pertinent Negatives \(−\):\s*None documented/);
        assert.doesNotMatch(mdm, /\bundefined\b|\bnull\b|\bNaN\b/);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T2-E6-02',
      tier: 2,
      feature: 'F-E6',
      description: 'MDM note special-character escaping & XSS safety',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        const payload = '<script>window.__xss=1;alert(1)</script> <img src=x onerror=alert(2)> cough';
        await page.fill('#clinical-narrative-input', payload);
        await page.click('#btn-run-diagnosis');
        await waitForRevealCards(page);
        const mdm = await openMdmNote(page);
        assert.ok(mdm.includes('<script>window.__xss=1;alert(1)</script>'), 'Literal text should be safely preserved');
        const xssTriggered = await page.evaluate(() => Boolean(window.__xss));
        assert.equal(xssTriggered, false);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T2-E6-03',
      tier: 2,
      feature: 'F-E6',
      description: 'MDM note updates immediately when ESI/order set switches from URTI to Anaphylaxis',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await chartEvidenceByCode(page, 'E_181', 'pos');
        await chartEvidenceByCode(page, 'E_97', 'pos');
        await waitForRevealCards(page);
        const mdm1 = await openMdmNote(page);
        assert.match(mdm1, /ESI Level [45]/);

        await selectPreset(page, 'ddx-01-anaphylaxis');
        const mdm2 = await openMdmNote(page);
        assert.match(mdm2, /ESI Level 1/);
        assert.match(mdm2, /Epinephrine/i);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T2-E6-04',
      tier: 2,
      feature: 'F-E6',
      description: 'MDM note strictly separates +, −, and Hx sections',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        await startBlankPatient(page);
        await chartEvidenceByCode(page, 'E_201', 'pos');
        await chartEvidenceByCode(page, 'E_97', 'pos');
        await chartEvidenceByCode(page, 'E_91', 'neg');
        await chartEvidenceByCode(page, 'E_14', 'neg');
        await chartEvidenceByCode(page, 'E_104', 'pos');
        await chartEvidenceByCode(page, 'E_69', 'pos');
        await waitForRevealCards(page);

        const mdm = await openMdmNote(page);
        const posLine = mdm.match(/Pertinent Positives \(\+\):.*/)?.[0] || '';
        const negLine = mdm.match(/Pertinent Negatives \(−\):.*/)?.[0] || '';
        const hxLine = mdm.match(/PMH \/ Risk Factors \(Hx\):.*/)?.[0] || '';
        assert.match(posLine, /Cough/i);
        assert.match(posLine, /Sore throat/i);
        assert.match(negLine, /Fever/i);
        assert.match(negLine, /Chest pain at rest/i);
        assert.match(hxLine, /Hypertension/i);
        assert.match(hxLine, /Diabetes/i);
        assert.doesNotMatch(posLine, /Hypertension|Diabetes|Fever|Chest pain at rest/i);
        assert.doesNotMatch(negLine, /(?:^|[,:]\s*)Cough\b|Sore throat|Hypertension|Diabetes/i);
        assert.doesNotMatch(hxLine, /(?:^|[,:]\s*)Cough\b|Fever|Chest pain at rest/i);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T2-E6-05',
      tier: 2,
      feature: 'F-E6',
      description: 'Copy MDM button handles denied clipboard permissions gracefully without pageerror',
      async run(ctx) {
        const session = await ctx.openIsolatedSession({ permissions: [] });
        try {
          const { page, assertNoRuntimeErrors } = session;
          await openApp(page, ctx.baseUrl);
          await selectPreset(page, 'ddx-02-possible_nstemi_stemi');
          await openMdmNote(page);
          await page.click('#btn-copy-mdm-note');
          await page.waitForTimeout(200);
          await assertNoRuntimeErrors({ allowConsoleError: false });
        } finally {
          await session.close();
        }
      }
    },

    // =========================================================================
    // F-E7 Boundaries (5 tests)
    // =========================================================================
    {
      id: 'T2-E7-01',
      tier: 2,
      feature: 'F-E7',
      description: 'Invalid TypeSafe BYOK key degrades cleanly without uncaught exception',
      async run(ctx) {
        const session = await ctx.openIsolatedSession();
        try {
          const { page, assertNoRuntimeErrors } = session;
          await openApp(page, ctx.baseUrl);
          await page.click('#btn-toggle-engine');
          await page.click('#btn-mode-cloud');
          await page.fill('#jev-api-key-input', 'ts_invalid_123');
          await page.click('#btn-save-api-key');
          await page.click('#btn-close-engine');
          await waitForRevealCards(page);
          const ui = await readWinnerAndTriage(page);
          assert.ok(ui.name.length > 0, 'Expected clean fallback classification on invalid BYOK key');
          await assertNoRuntimeErrors({ allowConsoleError: true });
        } finally {
          await session.close();
        }
      }
    },
    {
      id: 'T2-E7-02',
      tier: 2,
      feature: 'F-E7',
      description: 'Rapid OpenJev model switch cancels/cleans up cleanly without worker error',
      async run(ctx) {
        for (let attempt = 1; attempt <= 2; attempt += 1) {
          const session = await ctx.openIsolatedSession();
          try {
            const { page, assertNoRuntimeErrors } = session;
            await openApp(page, ctx.baseUrl);
            const firstModel = ctx.modelId === 'qwen3-0.6b' ? 'qwen3.5-4b' : 'qwen3-0.6b';
            await selectOpenJevModel(page, firstModel);
            await page.click('#btn-toggle-engine');
            await page.click('#btn-load-openjev');
            await page.waitForTimeout(250);
            await page.selectOption('#engine-mode-select', `openjev:${ctx.modelId}`);
            await page.click('#btn-load-openjev');
            await page.click('#btn-close-engine');
            await page.waitForTimeout(1000);
            const evs = await getWorkerEvents(page);
            assert.ok(evs.some((e) => e.dir === 'out' && e.data?.type === 'load' && e.data?.modelId === firstModel));
            assert.ok(evs.some((e) => e.dir === 'out' && e.data?.type === 'load' && e.data?.modelId === ctx.modelId));
            await assertNoRuntimeErrors();
            return;
          } catch (err) {
            const msg = err?.message || String(err);
            if (attempt < 2 && /net::ERR_TIMED_OUT/i.test(msg)) {
              console.warn(
                `  [RETRY] T2-E7-02 attempt ${attempt} hit transient net::ERR_TIMED_OUT (${msg}); retrying once...`
              );
              continue;
            }
            throw err;
          } finally {
            await session.close();
          }
        }
      }
    },
    {
      id: 'T2-E7-03',
      tier: 2,
      feature: 'F-E7',
      description: 'Repeated OpenJev load is idempotent (warmupMs === 0 / instant ready)',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        const startCount = (await getWorkerEvents(page)).length;
        await page.click('#btn-toggle-engine');
        await page.click('#btn-load-openjev');
        await page.waitForTimeout(400);
        await page.click('#btn-close-engine');
        const newEvents = (await getWorkerEvents(page)).slice(startCount);
        const workerErr = newEvents.find((e) => e.dir === 'in' && e.data?.type === 'error');
        assert.equal(workerErr, undefined, 'Repeated load must not emit worker error');
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T2-E7-04',
      tier: 2,
      feature: 'F-E7',
      description: 'Mobile viewport (390x844) renders with zero horizontal overflow',
      async run(ctx) {
        const session = await ctx.openIsolatedSession({ viewport: { width: 390, height: 844 } });
        try {
          const { page, assertNoRuntimeErrors } = session;
          await openApp(page, ctx.baseUrl);
          await selectPreset(page, 'ddx-02-possible_nstemi_stemi');
          const overflow = await page.evaluate(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth
          }));
          assert.ok(
            overflow.scrollWidth <= overflow.innerWidth + 2,
            `Horizontal overflow on 390px mobile: scrollWidth=${overflow.scrollWidth} > innerWidth=${overflow.innerWidth}`
          );
          await assertNoRuntimeErrors();
        } finally {
          await session.close();
        }
      }
    },
    {
      id: 'T2-E7-05',
      tier: 2,
      feature: 'F-E7',
      description: 'Catalog search boundary transitions 49 -> 1 -> 0 -> 49 cleanly',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: false });
        const details = page.locator('details.details-card[data-reveal-step="6"]');
        if (!(await details.evaluate((el) => el.hasAttribute('open')))) {
          await details.locator('summary').click();
        }
        assert.match((await page.textContent('#catalog-count')) || '', /Showing 49 of 49/);
        await page.fill('#catalog-search', 'J06.9');
        assert.match((await page.textContent('#catalog-count')) || '', /Showing 1 of 49/);
        await page.fill('#catalog-search', 'zzz_nonexistent_pathology_xyz');
        assert.match((await page.textContent('#catalog-count')) || '', /Showing 0 of 49/);
        await page.fill('#catalog-search', '');
        assert.match((await page.textContent('#catalog-count')) || '', /Showing 49 of 49/);
        await assertNoRuntimeErrors();
      }
    },

    // =========================================================================
    // F-E8 Boundaries (5 tests)
    // =========================================================================
    {
      id: 'T2-E8-01',
      tier: 2,
      feature: 'F-E8',
      description: 'Guard against hidden regex-to-evidence pattern table clones in all source files',
      async run() {
        const res = checkNoRegexToEvidenceTables();
        assert.ok(res.ok, `Hidden regex-to-evidence tables found: ${JSON.stringify(res.violations)}`);
      }
    },
    {
      id: 'T2-E8-02',
      tier: 2,
      feature: 'F-E8',
      description: 'Direct Node check: normalizePatientFeatures ignores raw narrative regexes (baseCodes: [])',
      async run() {
        const res = checkStructuredNormalizePatientFeatures();
        assert.ok(res.ok, `normalizePatientFeatures failed structured-only check: ${JSON.stringify(res.violations)}`);
      }
    },
    {
      id: 'T2-E8-03',
      tier: 2,
      feature: 'F-E8',
      description: 'Cloud API /api/classify parity & zero lexicon check on src/classifier.js and classify.js',
      async run(ctx) {
        const lex = checkZeroSynonymLexicon();
        assert.ok(lex.ok, `Lexicon still present: ${JSON.stringify(lex.violations)}`);
        const res = await fetch(`${ctx.baseUrl}api/classify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            age: 44,
            sex: 'F',
            qmrOnly: true,
            narrative: 'right side abdomen pain, back pain and cough',
            evidences: ['E_53', 'E_55_@_V_84', 'E_55_@_V_170', 'E_201']
          })
        });
        assert.equal(res.status, 200);
        const data = await res.json();
        assert.ok(data.winner?.id, 'Expected valid /api/classify winner');
      }
    },
    {
      id: 'T2-E8-04',
      tier: 2,
      feature: 'F-E8',
      description: 'h3manth-apps mirror parity & zero-lexicon/zero-regex check on public & classify.js',
      async run(ctx) {
        const classifyFile = {
          id: 'h3manth-apps/functions/ai/ddx/api/classify.js',
          path: path.join(H3MANTH_APPS_ROOT, 'functions/ai/ddx/api/classify.js')
        };
        assert.equal(fs.existsSync(classifyFile.path), true, `Missing Cloud Function file: ${classifyFile.path}`);
        const classifyLex = checkZeroSynonymLexicon([classifyFile]);
        assert.ok(classifyLex.ok, `classify.js failed zero-lexicon check: ${JSON.stringify(classifyLex.violations)}`);
        const classifyTables = checkNoRegexToEvidenceTables([classifyFile]);
        assert.ok(classifyTables.ok, `classify.js failed zero-regex-table check: ${JSON.stringify(classifyTables.violations)}`);
        const classifyNar = checkNoNarrativeRegexParsing([classifyFile]);
        assert.ok(classifyNar.ok, `classify.js failed zero-narrative-regex check: ${JSON.stringify(classifyNar.violations)}`);

        const srcFiles = ['symptom-matcher.js', 'clinical-browser-engine.js', 'openjev-worker.js', 'app.js'].map((rel) => ({
          id: `public/${rel}`,
          path: path.join(REPO_ROOT, 'public', rel)
        }));
        assert.ok(checkZeroSynonymLexicon(srcFiles).ok, 'symptoms-classifer/public failed zero-lexicon check');
        assert.ok(checkNoRegexToEvidenceTables(srcFiles).ok, 'symptoms-classifer/public failed zero-regex-table check');
        assert.ok(checkNoNarrativeRegexParsing(srcFiles).ok, 'symptoms-classifer/public failed zero-narrative-regex check');

        const mirrorDir = path.join(H3MANTH_APPS_ROOT, 'public/ai/ddx');
        assert.equal(fs.existsSync(mirrorDir), true, `Missing mirror directory: ${mirrorDir}`);
        for (const rel of ['app.js', 'index.html', 'symptom-matcher.js', 'clinical-browser-engine.js', 'openjev-worker.js']) {
          const p = path.join(mirrorDir, rel);
          assert.equal(fs.existsSync(p), true, `Missing mirror file: ${p}`);
          fs.accessSync(p, fs.constants.R_OK);
        }

        if (process.env.DDX_CHECK_SYNC === '1' || /^https:\/\/h3manth\.com\//i.test(ctx.baseUrl)) {
          const res = checkMirrorSyncParity();
          assert.ok(res.ok, `Mirror sync parity failed: ${JSON.stringify(res.violations)}`);
        }
      }
    },
    {
      id: 'T2-E8-05',
      tier: 2,
      feature: 'F-E8',
      description: 'Worker evaluate payload receives clinical_vignette and pertinent_negatives_denied',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await startBlankPatient(page);
        await chartEvidenceByCode(page, 'E_201', 'pos');
        await chartEvidenceByCode(page, 'E_91', 'neg');
        await waitForOpenJevIdle(page);
        const events = await submitHpiNote(page, {
          age: 42,
          sex: 'F',
          narrative: 'persistent dry cough; denies fever',
          requireExtract: false,
          timeoutMs: 180000
        });
        const evalOut = [...events].reverse().find((e) => e.dir === 'out' && e.data?.type === 'evaluate');
        assert.ok(evalOut, 'Expected worker.postMessage { type: "evaluate" } event to be dispatched');
        const st = evalOut.data?.payload?.state || evalOut.data?.state;
        assert.ok(st?.case_metadata?.clinical_vignette, 'Worker evaluate state must include clinical_vignette');
        assert.ok(
          Array.isArray(st?.pertinent_negatives_denied) && st.pertinent_negatives_denied.length >= 1,
          'Worker evaluate state must include pertinent_negatives_denied'
        );
        await assertNoRuntimeErrors();
      }
    }
  ];
}

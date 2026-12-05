import assert from 'node:assert/strict';
import {
  startBlankPatient,
  submitHpiNote,
  readChartBuckets,
  readWinnerAndTriage,
  readDifferentials,
  readCdrCards,
  readVoiQuestions,
  answerVoiQuestion,
  waitForRevealCards,
  openMdmNote,
  assertSystemOneExtractionEvents
} from './browser-harness.mjs';

export function buildTier4Tests() {
  return [
    {
      id: 'T4-01',
      tier: 4,
      feature: 'F-E1+F-E2+F-E3+F-E5+F-E8',
      description: 'Vignette 1: Abdominal/flank/back pain + cough ("right side abdomen pain, back pain and cough")',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await startBlankPatient(page);
        const events = await submitHpiNote(page, {
          age: 44,
          sex: 'F',
          narrative: 'right side abdomen pain, back pain and cough'
        });
        const ext = assertSystemOneExtractionEvents(events, 'T4-01');
        const chart = await readChartBuckets(page);
        const extPresentJoined = (ext.present || []).map((p) => `${p.code || ''} ${p.label || ''}`).join(' | ');
        const posJoined = chart.positives.map((p) => `${p.code} ${p.text} ${p.title}`).join(' | ');
        const combined = `${extPresentJoined} | ${posJoined}`;
        assert.ok(/\bE_201\b|\bcough\b/i.test(posJoined), `Expected cough extracted, got ${posJoined}`);
        assert.ok(
          /E_55_@_(?:V_84|V_85|V_87|V_88|V_103|V_104|V_187|V_197|V_49|V_50|V_14|V_15)\b|\b(?:abdom\w*|flank|hypochond\w*|belly|iliac|epigastr\w*)\b/i.test(
            combined
          ),
          `Expected distinct right abdominal/flank pain localization extracted (not upper chest), got ${combined}`
        );
        assert.ok(
          /E_55_@_(?:V_170|V_171|V_39|V_40|V_127|V_128)\b|\b(?:back|posterior|spine|lumbar|scapula)\b/i.test(combined),
          `Expected distinct back/posterior pain localization extracted (not upper chest), got ${combined}`
        );
        assert.ok(chart.posCount >= 2, `Expected multi-symptom extraction (not E_201 alone), got ${chart.posCount}`);

        const ui = await readWinnerAndTriage(page);
        assert.doesNotMatch(ui.ordersText, /IM Epinephrine|Anaphylaxis|laryngoscopy/i);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T4-02',
      tier: 4,
      feature: 'F-E1+F-E2+F-E3+F-E4+F-E5+F-E6',
      description: 'Vignette 2: Benign URTI (ESI 4-5, zero IM Epinephrine / laryngoscopy / ABG)',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await startBlankPatient(page);
        const events = await submitHpiNote(page, {
          age: 26,
          sex: 'F',
          narrative:
            '3 days of runny nose, mild sore throat, sneezing, and occasional dry cough; denies fever, no shortness of breath, no chest pain'
        });
        assertSystemOneExtractionEvents(events, 'T4-02');
        const chart = await readChartBuckets(page);
        const posJoined = chart.positives.map((p) => `${p.code} ${p.text}`).join(' | ');
        const negJoined = chart.negatives.map((n) => `${n.code} ${n.text}`).join(' | ');
        assert.ok(/rhinorrhea|nasal|runny|E_181/i.test(posJoined), `Expected rhinorrhea in +, got ${posJoined}`);
        assert.ok(/sore throat|pharyngitis|E_97/i.test(posJoined), `Expected sore throat in +, got ${posJoined}`);
        assert.ok(/fever|shortness|dyspnea|chest|E_91|E_66|E_14|E_53/i.test(negJoined), `Expected denials in −, got ${negJoined}`);

        const ui = await readWinnerAndTriage(page);
        const mdm = await openMdmNote(page);
        assert.ok(ui.esiLevel >= 4, `Expected ESI 4-5 for benign URTI, got ESI ${ui.esiLevel}`);
        assert.equal(ui.hasRedFlags, false, 'Benign URTI should have 0 active red flags');
        assert.doesNotMatch(ui.ordersText + mdm, /IM Epinephrine|Epinephrine|laryngoscopy|\bABG\b/i);

        const qs = await readVoiQuestions(page);
        if (qs.length > 0 && qs[0].hasNo) {
          await answerVoiQuestion(page, 0, 'no');
          await waitForRevealCards(page);
          const afterChart = await readChartBuckets(page);
          assert.ok(afterChart.negCount > chart.negCount, 'Answering follow-up No should chart pertinent negative');
          const uiAfter = await readWinnerAndTriage(page);
          assert.ok(uiAfter.esiLevel >= 4, `Expected ESI >= 4 after benign follow-up, got ${uiAfter.esiLevel}`);
          assert.doesNotMatch(uiAfter.ordersText, /IM Epinephrine|Epinephrine|laryngoscopy|\bABG\b/i);
        }
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T4-03',
      tier: 4,
      feature: 'F-E1+F-E2+F-E3+F-E5+F-E6',
      description: 'Vignette 3: Acute Anaphylaxis (ESI 1, MUST include IM Epinephrine & resuscitation)',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await startBlankPatient(page);
        const events = await submitHpiNote(page, {
          age: 29,
          sex: 'M',
          narrative:
            'Known peanut allergy; ate peanut sauce 10 minutes ago and developed generalized hives, lip and tongue swelling, noisy breathing stridor, wheezing, and fainting'
        });
        assertSystemOneExtractionEvents(events, 'T4-03');
        const ui = await readWinnerAndTriage(page);
        const diffs = await readDifferentials(page);
        assert.ok(
          /Anaphylaxis/i.test(ui.name) || diffs.slice(0, 2).some((d) => /Anaphylaxis/i.test(d.name)),
          `Expected Anaphylaxis in top 2, got ${ui.name}`
        );
        assert.equal(ui.esiLevel, 1, `Expected ESI 1 for Anaphylaxis, got ${ui.esiLevel}`);
        assert.equal(ui.hasRedFlags, true, 'Anaphylaxis MUST trigger red-flag escalation');
        assert.match(ui.ordersText, /Epinephrine/i, 'Anaphylaxis MUST include IM Epinephrine');
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T4-04',
      tier: 4,
      feature: 'F-E1+F-E2+F-E3+F-E4+F-E5',
      description: 'Vignette 4: Acute Asthma / COPD Exacerbation (SABA/steroids, not CTPA-only PE pathway)',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await startBlankPatient(page);
        const events = await submitHpiNote(page, {
          age: 34,
          sex: 'F',
          narrative:
            'History of asthma, ran out of inhaler 2 days ago, now worsening shortness of breath, expiratory wheezing, and cough; denies leg swelling, no hemoptysis'
        });
        assertSystemOneExtractionEvents(events, 'T4-04');
        const diffs = await readDifferentials(page);
        const top2 = diffs.slice(0, 2).map((d) => d.name).join(' | ');
        assert.match(top2, /asthma|copd|bronch/i, `Expected Asthma/COPD in top 2, got ${top2}`);
        const ui = await readWinnerAndTriage(page);
        assert.ok(ui.esiLevel <= 3);
        assert.match(ui.ordersText, /SABA|bronchodilator|steroid|corticosteroid|ipratropium|albuterol|PEF/i);

        const qs = await readVoiQuestions(page);
        assert.ok(qs.length >= 1, 'Expected interactive VOI follow-up questions on Asthma/COPD presentation');
        const targetIdx = qs.findIndex((q) => !/asthma|copd/i.test(q.discriminatesFor || ''));
        if (targetIdx >= 0 && qs[targetIdx].hasNo) {
          await answerVoiQuestion(page, targetIdx, 'no');
          await waitForRevealCards(page);
          const afterChart = await readChartBuckets(page);
          assert.ok(afterChart.negCount >= 1, 'Expected VOI follow-up denial charted');
        } else if (qs[0].hasYes) {
          await answerVoiQuestion(page, 0, 'yes');
          await waitForRevealCards(page);
        }
        const diffsAfter = await readDifferentials(page);
        assert.match(diffsAfter.slice(0, 2).map((d) => d.name).join(' | '), /asthma|copd|bronch/i);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T4-05A',
      tier: 4,
      feature: 'F-E1+F-E2+F-E3+F-E5+F-E6',
      description: 'Vignette 5A: Chest Pain Contrast A — ACS / NSTEMI (ECG, Troponin, HEART >= 4)',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await startBlankPatient(page);
        const events = await submitHpiNote(page, {
          age: 62,
          sex: 'M',
          narrative:
            'Crushing substernal chest pain at rest radiating to left arm and jaw with profuse sweating; history of hypertension, diabetes, and smoking'
        });
        assertSystemOneExtractionEvents(events, 'T4-05A');
        const ui = await readWinnerAndTriage(page);
        const cdrs = await readCdrCards(page);
        const heart = cdrs.find((c) => /HEART/i.test(c.title));
        assert.match(ui.name, /NSTEMI|STEMI|angina/i);
        assert.ok(ui.esiLevel <= 2);
        assert.ok(heart && /HIGH_RISK_ACS/i.test(heart.tier), `Expected HEART HIGH_RISK_ACS, got ${heart?.tier}`);
        assert.match(ui.ordersText, /ECG/i);
        assert.match(ui.ordersText, /Troponin/i);
        assert.doesNotMatch(ui.ordersText, /Lumbar Puncture|\bEMG\b/i);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T4-05B',
      tier: 4,
      feature: 'F-E1+F-E2+F-E3+F-E5',
      description: 'Vignette 5B: Chest Pain Contrast B — GERD (PPI/GI, zero LP/EMG, zero IM Epinephrine)',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await startBlankPatient(page);
        const events = await submitHpiNote(page, {
          age: 41,
          sex: 'F',
          narrative:
            'Burning epigastric and lower chest pain rising to the throat with bitter taste worse after meals; denies sweating, no shortness of breath'
        });
        assertSystemOneExtractionEvents(events, 'T4-05B');
        const diffs = await readDifferentials(page);
        const top3 = diffs.slice(0, 3).map((d) => d.name).join(' | ');
        assert.match(top3, /GERD/i, `Expected GERD in top 3, got ${top3}`);
        const ui = await readWinnerAndTriage(page);
        assert.doesNotMatch(ui.ordersText, /Lumbar Puncture|\bEMG\b|IM Epinephrine/i);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T4-05C',
      tier: 4,
      feature: 'F-E1+F-E2+F-E3+F-E5',
      description: 'Vignette 5C: Chest Pain Contrast C — Panic Attack (ESI 5, zero LP/EMG/IM Epi/CTPA)',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await startBlankPatient(page);
        const events = await submitHpiNote(page, {
          age: 24,
          sex: 'F',
          narrative:
            'Sudden palpitations, choking sensation, tingling in hands and feet, and intense fear of dying during an exam; chronic anxiety; denies fever or cough'
        });
        assertSystemOneExtractionEvents(events, 'T4-05C');
        const ui = await readWinnerAndTriage(page);
        assert.match(ui.name, /Panic attack/i, `Expected Panic attack #1, got ${ui.name}`);
        assert.equal(ui.esiLevel, 5, `Expected ESI 5 for Panic attack, got ESI ${ui.esiLevel}`);
        assert.doesNotMatch(ui.ordersText, /Lumbar Puncture|\bEMG\b|IM Epinephrine|CT Pulmonary Angiography/i);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T4-06',
      tier: 4,
      feature: 'F-E1+F-E2+F-E3+F-E5',
      description: 'Vignette 6: Spontaneous Pneumothorax (upright CXR / lung US & decompression/thoracostomy)',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await startBlankPatient(page);
        const events = await submitHpiNote(page, {
          age: 23,
          sex: 'M',
          narrative:
            'Tall thin smoker with sudden sharp right-sided pleuritic chest pain and acute shortness of breath; denies fever, no productive sputum'
        });
        assertSystemOneExtractionEvents(events, 'T4-06');
        const diffs = await readDifferentials(page);
        const top3 = diffs.slice(0, 3).map((d) => d.name).join(' | ');
        assert.match(top3, /pneumothorax|embolism/i, `Expected Pneumothorax in top 3, got ${top3}`);
        const ui = await readWinnerAndTriage(page);
        assert.ok(ui.esiLevel <= 2);
        assert.match(ui.ordersText, /CXR|Radiograph|Ultrasound|thoracostomy|decompression/i);
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T4-07',
      tier: 4,
      feature: 'F-E1+F-E3+F-E5',
      description: 'Vignette 7: Acute Epiglottitis Contrast (airway red flag -> laryngoscopy / ENT standby IS shown)',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await startBlankPatient(page);
        const events = await submitHpiNote(page, {
          age: 28,
          sex: 'F',
          narrative:
            'Rapidly worsening severe throat pain, muffled hoarse voice, drooling, difficulty swallowing, sitting leaning forward with inspiratory stridor and fever'
        });
        assertSystemOneExtractionEvents(events, 'T4-07');
        const ui = await readWinnerAndTriage(page);
        assert.match(ui.name, /Epiglottitis/i);
        assert.ok(ui.esiLevel <= 2);
        assert.match(ui.ordersText, /airway|ENT|laryngoscopy/i, 'Epiglottitis MUST surface airway/ENT/laryngoscopy');
        await assertNoRuntimeErrors();
      }
    },
    {
      id: 'T4-08',
      tier: 4,
      feature: 'F-E1+F-E3+F-E5+F-E6',
      description: 'Vignette 8: Boerhaave vs Spontaneous Rib Fracture Contrast',
      async run(ctx) {
        const { page, assertNoRuntimeErrors } = await ctx.prepareSharedPage({ openJev: true });
        await startBlankPatient(page);
        const evBoer = await submitHpiNote(page, {
          age: 68,
          sex: 'M',
          narrative: 'Forceful recurrent vomiting and hematemesis followed by severe epigastric and chest pain and dyspnea'
        });
        assertSystemOneExtractionEvents(evBoer, 'T4-08 Boerhaave');
        const boer = await readWinnerAndTriage(page);
        assert.match(boer.name, /Boerhaave/i);
        assert.ok(boer.esiLevel <= 2);
        assert.match(boer.ordersText, /NPO|Gastrografin|contrast|Surgical/i);

        await startBlankPatient(page);
        const evRib = await submitHpiNote(page, {
          age: 52,
          sex: 'F',
          narrative:
            'Sharp localized right rib pain worse with movement and deep breath after severe coughing fits; history of osteoporosis'
        });
        assertSystemOneExtractionEvents(evRib, 'T4-08 Rib Fracture');
        const rib = await readWinnerAndTriage(page);
        const diffsRib = await readDifferentials(page);
        assert.ok(
          /rib fracture/i.test(rib.name) || diffsRib.slice(0, 2).some((d) => /rib fracture/i.test(d.name)),
          `Expected Spontaneous rib fracture in top 2, got ${rib.name}`
        );
        assert.doesNotMatch(rib.ordersText, /Gastrografin|Upper Endoscopy|\bEGD\b/i, 'Rib fracture must NOT emit Gastrografin/EGD');
        await assertNoRuntimeErrors();
      }
    }
  ];
}

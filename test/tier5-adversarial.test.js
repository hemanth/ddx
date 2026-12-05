import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  EVIDENCES_CATALOG,
  ageToBucket,
  normalizePatientFeatures,
  analyzePatientEncounter,
  computeClinicalEsiLevel,
  resolveClinicalOrderSet
} from '../public/symptom-matcher.js';
import {
  classifyInBrowserQmr,
  mergeOpenJevEvaluation,
  loadOpenJevModel,
  extractClinicalFindingsInBrowser,
  evaluateClinicalStateInBrowser,
  getLoadedOpenJevModelId,
  isOpenJevWorkerActive,
  resetOpenJevWorker
} from '../public/clinical-browser-engine.js';
import {
  OPENJEV_MODELS,
  OPENJEV_WLLAMA_DEFAULTS,
  getWllamaLoadOptions,
  normalizePatientAge,
  dedupeRepeatedSentences,
  boundNoteForContext,
  buildCompactEvaluationState
} from '../public/openjev-worker.js';
import { classifySymptomsWithTypeSafe } from '../src/classifier.js';
import { createAppServer } from '../server.mjs';
import { onRequestPost as cfClassifyPost } from '../../h3manth-apps/functions/ai/ddx/api/classify.js';

test('T5-U01 (G-03): buildBrowserSystemOneInspector & openjev-worker compactState shortlist parity', () => {
  const qmr = classifyInBrowserQmr({
    evidences: ['E_14', 'E_50', 'E_104'],
    age: 58,
    sex: 'M'
  });
  const shortlist = qmr.systemOneInspector.state.qmr_dt_candidate_shortlist;
  assert.ok(Array.isArray(shortlist) && shortlist.length >= 6);
  assert.ok(shortlist[0].organ_system, 'Expected organ_system on inspector shortlist');
  assert.equal(typeof shortlist[0].qmr_dt_posterior, 'number');
  assert.equal(typeof shortlist[0].ddx_severity_tier, 'number');

  const { compactState } = buildCompactEvaluationState(qmr.systemOneInspector.state);
  const parsedCompact = JSON.parse(compactState);
  assert.equal(parsedCompact.qmr_dt_candidate_shortlist.length, 6);
  for (const cand of parsedCompact.qmr_dt_candidate_shortlist) {
    assert.ok(cand.organSystem, `Missing organSystem on compactState candidate ${cand.id}`);
    assert.equal(typeof cand.bayesianPosterior, 'number', `Missing bayesianPosterior on ${cand.id}`);
    assert.equal(typeof cand.ddxSeverity, 'number', `Missing ddxSeverity on ${cand.id}`);
  }
});

test('T5-U02 (G-02): Stridor (E_194) Red-Flag Override 1 layers airway standby while preserving primary pathology orders', () => {
  const nonEntCases = [
    {
      expectedIds: new Set(['possible_nstemi_stemi', 'unstable_angina']),
      evidences: ['E_14', 'E_50', 'E_53', 'E_55_@_V_101', 'E_56_@_7', 'E_104', 'E_69', 'E_79', 'E_105', 'E_148', 'E_194'],
      age: 62,
      sex: 'M',
      primaryRe: /Aspirin|Nitroglycerin|Heparin|Troponin|ECG/i,
      therapeuticsRe: /Aspirin|Nitroglycerin|Heparin/i
    },
    {
      expectedIds: new Set(['pulmonary_embolism']),
      evidences: ['E_66', 'E_220', 'E_45', 'E_109', 'E_155', 'E_194'],
      age: 52,
      sex: 'F',
      primaryRe: /CT Pulmonary Angiography|CTPA|Anticoagulation|Heparin|Enoxaparin/i,
      therapeuticsRe: /Heparin|Enoxaparin|Apixaban|Anticoagulation/i
    },
    {
      expectedIds: new Set(['boerhaave']),
      evidences: ['E_210', 'E_211', 'E_53', 'E_55_@_V_76', 'E_66', 'E_194'],
      age: 64,
      sex: 'M',
      primaryRe: /Strict NPO|Thoracic Surgery|Gastrografin|Surgical/i,
      therapeuticsRe: /Surgical|Piperacillin|Meropenem|PPI/i
    },
    {
      expectedIds: new Set(['bronchospasm_acute_asthma_exacerbation']),
      evidences: ['E_124', 'E_214', 'E_66', 'E_201', 'E_194'],
      age: 32,
      sex: 'F',
      primaryRe: /Albuterol|SABA|corticosteroid|Prednisone|Methylprednisolone/i,
      therapeuticsRe: /Albuterol|Prednisone|Methylprednisolone|Magnesium/i
    }
  ];

  for (const sc of nonEntCases) {
    const tel = analyzePatientEncounter({ evidences: sc.evidences, age: sc.age, sex: sc.sex });
    const winner = tel.differentialShortlist[0];
    assert.ok(sc.expectedIds.has(winner.id), `Expected one of ${[...sc.expectedIds]} #1, got ${winner.id}`);
    const esiLevel = computeClinicalEsiLevel(winner, tel.clinicalDecisionRules);
    const orderSet = resolveClinicalOrderSet({
      winner,
      cdrs: tel.clinicalDecisionRules,
      esiLevel,
      telemetry: tel,
      evidences: tel.normalizedFeatures.featureTokens
    });
    const allOrders = orderSet.orders.join(' | ');
    assert.match(allOrders, sc.primaryRe, `Primary orders wiped for ${winner.id}: ${allOrders}`);
    assert.match(orderSet.therapeutics.join(' | '), sc.therapeuticsRe, `Primary therapeutics wiped for ${winner.id}`);
    assert.match(allOrders, /nasolaryngoscopy|difficult-airway|ENT & Anesthesia/i, `Missing additive airway standby for ${winner.id}`);
    assert.match(orderSet.disposition, /Airway Standby \(Stridor Present\)/i, `Missing airway escalation disposition for ${winner.id}`);
    assert.match(orderSet.orderSetTitle, /Airway Escalation/i, `Missing Airway Escalation title suffix for ${winner.id}`);
  }

  // Benign URTI + Stridor MUST still escalate to epiglottitis airway stabilization
  const urtiStridor = analyzePatientEncounter({ evidences: ['E_181', 'E_97', 'E_194'], age: 26, sex: 'F' });
  const urtiOrderSet = resolveClinicalOrderSet({
    winner: { id: 'urti', ddxSeverity: 5, organSystem: 'ent_upper_airway' },
    cdrs: urtiStridor.clinicalDecisionRules,
    esiLevel: computeClinicalEsiLevel({ id: 'urti', ddxSeverity: 5 }, urtiStridor.clinicalDecisionRules),
    telemetry: urtiStridor,
    evidences: urtiStridor.normalizedFeatures.featureTokens
  });
  assert.equal(urtiOrderSet.systemOnePathway, 'airway_laryngoscopy_abg');
  assert.equal(urtiOrderSet.workupPathway, 'epiglottitis_airway_emergency');
  assert.ok(urtiStridor.clinicalDecisionRules.estimatedEsiLevel <= 2);
});

test('T5-U03 (G-19): Allergic Asthma (E_42 + E_214 + E_66 with denied E_129/E_151) red-flag vs order-set alignment', () => {
  const tel = analyzePatientEncounter({
    age: 28,
    sex: 'F',
    evidences: ['E_42', 'E_214', 'E_66', 'E_124'],
    absentEvidences: ['E_129', 'E_151']
  });
  const winner = tel.differentialShortlist[0];
  const esiLevel = computeClinicalEsiLevel(winner, tel.clinicalDecisionRules);
  const orderSet = resolveClinicalOrderSet({
    winner,
    cdrs: tel.clinicalDecisionRules,
    esiLevel,
    telemetry: tel,
    evidences: tel.normalizedFeatures.featureTokens
  });
  const hasAnaphBanner = tel.clinicalDecisionRules.redFlags.some((rf) => /Anaphylaxis/i.test(rf));
  const hasImEpi = orderSet.orders.some((o) => /IM Epinephrine/i.test(o));
  assert.equal(hasAnaphBanner, hasImEpi, 'Anaphylaxis red-flag banner and IM Epinephrine order must always agree');
  assert.equal(hasAnaphBanner, false, 'Pure allergic asthma with denied rash/angioedema must not emit false Anaphylaxis flag');

  // Contrast: allergen + angioedema (E_151) MUST emit BOTH Anaphylaxis flag and IM Epinephrine
  const anaphTel = analyzePatientEncounter({
    age: 28,
    sex: 'F',
    evidences: ['E_42', 'E_214', 'E_66', 'E_151']
  });
  const anaphWinner = anaphTel.differentialShortlist[0];
  const anaphOrders = resolveClinicalOrderSet({
    winner: anaphWinner,
    cdrs: anaphTel.clinicalDecisionRules,
    esiLevel: computeClinicalEsiLevel(anaphWinner, anaphTel.clinicalDecisionRules),
    telemetry: anaphTel,
    evidences: anaphTel.normalizedFeatures.featureTokens
  });
  assert.equal(anaphTel.clinicalDecisionRules.redFlags.some((rf) => /Anaphylaxis/i.test(rf)), true);
  assert.equal(anaphOrders.orders.some((o) => /Epinephrine/i.test(o)), true);
});

test('T5-U04 (G-09): mergeOpenJevEvaluation syncs systemOneInspector.rawAnswers and gates RED_FLAG_EMERGENCY_ESCALATION on ESI 5 URTI', () => {
  const qmrBase = classifyInBrowserQmr({
    evidences: ['E_181', 'E_97', 'E_201'],
    absentEvidences: ['E_91', 'E_66', 'E_14', 'E_194'],
    age: 26,
    sex: 'F'
  });
  const merged = mergeOpenJevEvaluation(qmrBase, {
    model: 'openjev/qwen3-0.6b',
    latencyMs: 42,
    primary_diagnosis: {
      type: 'choice',
      choice: 'urti',
      confidence: 0.92,
      probabilities: { urti: 0.92 }
    },
    organ_system: {
      type: 'choice',
      choice: 'ent_upper_airway',
      confidence: 0.9,
      probabilities: { ent_upper_airway: 0.9 }
    },
    esi_triage_tier: {
      type: 'choice',
      choice: 'esi_1_resuscitation',
      confidence: 0.6,
      probabilities: { esi_1_resuscitation: 0.6 }
    },
    diagnostic_workup_pathway: {
      type: 'choice',
      choice: 'airway_laryngoscopy_abg',
      confidence: 0.6,
      probabilities: { airway_laryngoscopy_abg: 0.6 }
    },
    red_flag_emergency_present: { type: 'noul', noul: 0.78 }
  });

  assert.equal(merged.routing.esiLevel, 5);
  assert.equal(merged.systemOneInspector.rawAnswers.esi_triage_tier.choice, merged.routing.esiChoice);
  assert.equal(
    merged.systemOneInspector.rawAnswers.diagnostic_workup_pathway.choice,
    merged.routing.systemOnePathway
  );
  assert.notEqual(merged.routing.gate, 'RED_FLAG_EMERGENCY_ESCALATION');
});

test('T5-U05 (G-11): src/classifier.js reconstructStructuredEvidences honors extractedFindings.absent', async () => {
  const prior = analyzePatientEncounter({
    evidences: ['E_91', 'E_201'],
    age: 35,
    sex: 'F'
  });
  const res = await classifySymptomsWithTypeSafe(
    {
      ...prior,
      evidences: ['E_201'],
      extractedFindings: {
        present: ['E_201'],
        absent: ['E_91'],
        antecedents: []
      }
    },
    { qmrOnly: true }
  );
  assert.ok(res.telemetry.normalizedFeatures.absentCodes.includes('E_91'), 'Expected E_91 moved to absentCodes');
  assert.ok(!res.telemetry.normalizedFeatures.baseCodes.includes('E_91'), 'Expected stale E_91 excluded from baseCodes');
});

test('T5-U06 (G-12, G-16): openjev-worker normalizePatientAge, dedupeRepeatedSentences, and boundNoteForContext boundaries', () => {
  assert.equal(normalizePatientAge('   '), 45);
  assert.equal(normalizePatientAge(0), 0);
  assert.equal(normalizePatientAge('0'), 0);
  assert.equal(normalizePatientAge(-5), 45);
  assert.equal(normalizePatientAge(150), 105);

  const abbrRepeated = 'Dr. A. Smith has chest pain at rest. '.repeat(35);
  const deduped = dedupeRepeatedSentences(abbrRepeated);
  assert.ok(deduped.length < 120, `Expected single deduped sentence, got len=${deduped.length}: ${deduped}`);
  assert.equal((deduped.match(/Dr\. A\./g) || []).length, 1);

  const boundaryNote = `${'a'.repeat(2170)}no chest pain or shortness of breath ${'z'.repeat(1200)}`;
  const bounded = boundNoteForContext(boundaryNote, 3200);
  assert.ok(bounded.length <= 3200, `Expected <= 3200 chars, got ${bounded.length}`);
  assert.ok(!bounded.includes('no che ...'), `Mid-word cut detected in bounded note: ${bounded.slice(2160, 2200)}`);
});

test('T5-U07 (G-14, G-15): symptom-matcher neonate age: 0, age clamping, and E_56_@_5.5 / E_56_@_05 bucketing', () => {
  assert.equal(ageToBucket(0), 'infant');
  const neoNorm = normalizePatientFeatures({ age: 0, evidences: ['E_14'] });
  assert.equal(neoNorm.age, 0);
  assert.equal(neoNorm.ageBucket, 'infant');
  const neoTel = analyzePatientEncounter({ age: 0, evidences: ['E_14'] });
  assert.equal(neoTel.clinicalDecisionRules.heartPathway.score, 2);

  assert.ok(normalizePatientFeatures({ age: -999 }).age >= 0);
  assert.ok(normalizePatientFeatures({ age: 150 }).age <= 105);

  const floatNorm = normalizePatientFeatures({ evidences: ['E_53', 'E_56_@_5.5'] });
  assert.ok(floatNorm.featureTokens.includes('E_56_@_mod'), `Expected E_56_@_mod, got ${JSON.stringify(floatNorm.featureTokens)}`);
  const padNorm = normalizePatientFeatures({ evidences: ['E_53', 'E_56_@_05'] });
  assert.ok(padNorm.featureTokens.includes('E_56_@_mod'), `Expected E_56_@_mod, got ${JSON.stringify(padNorm.featureTokens)}`);

  // G-01: Binary-semantic V_12/V_10 LR- on E_131 (peeling) must not falsely penalize V_10 conditions like HIV
  const rashBase = analyzePatientEncounter({ evidences: ['E_129', 'E_91'], age: 30, sex: 'F' });
  const rashDenyPeel = analyzePatientEncounter({ evidences: ['E_129', 'E_91'], absentEvidences: ['E_131'], age: 30, sex: 'F' });
  const hivBase = rashBase.allPathologyScores.find((c) => c.id === 'hiv_initial_infection');
  const hivDenyPeel = rashDenyPeel.allPathologyScores.find((c) => c.id === 'hiv_initial_infection');
  const pnaBase = rashBase.allPathologyScores.find((c) => c.id === 'pneumonia');
  const pnaDenyPeel = rashDenyPeel.allPathologyScores.find((c) => c.id === 'pneumonia');
  assert.ok(hivDenyPeel.bayesianPosterior >= hivBase.bayesianPosterior, 'Denying peeling E_131 should not drop V_10-positive HIV');
  assert.ok(pnaDenyPeel.bayesianPosterior < pnaBase.bayesianPosterior, 'Denying peeling E_131 should rule down V_12-positive Pneumonia');
});

test('T5-U08 (G-17, G-21): full evidence retention (>8/+6/>8) & bare E_56 VOI preservation', () => {
  const allEvs = Object.values(EVIDENCES_CATALOG);
  const pos11 = allEvs.filter((e) => !e.isAntecedent && e.dataType === 'B').slice(0, 11).map((e) => e.code);
  const ant8 = allEvs.filter((e) => e.isAntecedent && e.dataType === 'B').slice(0, 8).map((e) => e.code);
  const neg10 = allEvs.filter((e) => !e.isAntecedent && e.dataType === 'B').slice(15, 25).map((e) => e.code);

  const tel = analyzePatientEncounter({
    evidences: [...pos11, ...ant8],
    absentEvidences: neg10
  });
  assert.equal(tel.evidenceSummary.topInformationContentFindings.length, 8);
  assert.equal(tel.evidenceSummary.allActiveSymptoms.length, 11);
  assert.equal(tel.evidenceSummary.allActiveAntecedents.length, 8);
  assert.equal(tel.evidenceSummary.allAbsentFindings.length, 10);

  const bareE56 = analyzePatientEncounter({ evidences: ['E_53', 'E_56'] });
  const e56Q = bareE56.activeInquiry.nextBestQuestions.find((q) => q.code === 'E_56');
  assert.ok(e56Q, 'Bare E_56 should remain askable in nextBestQuestions');
  assert.equal(e56Q.inputKind, 'ordinal_scale');

  const valuedE56 = analyzePatientEncounter({ evidences: ['E_53', 'E_56_@_5'] });
  assert.equal(
    valuedE56.activeInquiry.nextBestQuestions.some((q) => q.code === 'E_56'),
    false,
    'Valued E_56_@_5 must suppress E_56 from nextBestQuestions'
  );
});

test('T5-U09 (G-05): POST /api/classify & server.mjs strict HTTP 400 validation + HEAD /api/catalog 200', async () => {
  const invalidPayloads = [
    'null',
    '{bad',
    '[1,2,3]',
    JSON.stringify({ evidences: 123 }),
    JSON.stringify({ absentEvidences: 'E_91' }),
    JSON.stringify({ extractedFindings: { present: 42 } }),
    JSON.stringify({ extractedFindings: { absent: 'bad' } }),
    JSON.stringify({ extractedFindings: 123 })
  ];

  // 1. Test Cloudflare Pages Function directly
  for (const rawBody of invalidPayloads) {
    const req = new Request('https://h3manth.com/ai/ddx/api/classify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: rawBody
    });
    const res = await cfClassifyPost({ request: req, env: {} });
    assert.equal(res.status, 400, `Cloudflare classify.js expected 400 for body=${rawBody}, got ${res.status}`);
    const j = await res.json();
    assert.ok(j.error, `Expected JSON { error } for body=${rawBody}`);
  }

  // 2. Test local Node server.mjs
  const srv = createAppServer();
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const addr = srv.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    for (const rawBody of invalidPayloads) {
      const res = await fetch(`${baseUrl}/api/classify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: rawBody
      });
      assert.equal(res.status, 400, `server.mjs expected 400 for body=${rawBody}, got ${res.status}`);
      const j = await res.json();
      assert.ok(j.error, `Expected JSON { error } for body=${rawBody}`);
    }

    const headRes = await fetch(`${baseUrl}/api/catalog`, { method: 'HEAD' });
    assert.equal(headRes.status, 200, `Expected HEAD /api/catalog 200, got ${headRes.status}`);

    // Oversized body (> 4 MB) -> 413
    const oversizedStatus = await new Promise((resolve, reject) => {
      const req = http.request(`${baseUrl}/api/classify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      }, (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode));
      });
      req.on('error', () => resolve(413));
      req.write('{"narrative":"' + 'x'.repeat(4 * 1024 * 1024 + 1024) + '"}');
      req.end();
    });
    assert.equal(oversizedStatus, 413, `Expected 413 on >4MB payload, got ${oversizedStatus}`);
  } finally {
    await new Promise((resolve) => srv.close(resolve));
  }
});

test('T5-U10 (G-24, G-25, G-31): Wllama memory-tuned defaults & worker crash/messageerror/WllamaRuntimeError/postMessage recovery', async () => {
  // 1. G-24 safe memory defaults
  assert.ok(OPENJEV_WLLAMA_DEFAULTS.parallelDownloads <= 2, `Expected parallelDownloads <= 2, got ${OPENJEV_WLLAMA_DEFAULTS.parallelDownloads}`);
  assert.ok(OPENJEV_WLLAMA_DEFAULTS.n_ctx <= 2048, `Expected n_ctx <= 2048, got ${OPENJEV_WLLAMA_DEFAULTS.n_ctx}`);
  assert.ok(OPENJEV_WLLAMA_DEFAULTS.n_batch <= 256, `Expected n_batch <= 256, got ${OPENJEV_WLLAMA_DEFAULTS.n_batch}`);
  assert.ok(OPENJEV_WLLAMA_DEFAULTS.n_ubatch <= 256, `Expected n_ubatch <= 256, got ${OPENJEV_WLLAMA_DEFAULTS.n_ubatch}`);
  assert.equal(OPENJEV_WLLAMA_DEFAULTS.cache_type_k, 'q8_0');
  assert.equal(OPENJEV_WLLAMA_DEFAULTS.cache_type_v, 'q8_0');

  const gpuOpts = getWllamaLoadOptions('minicpm5-2b', { hasWebGPU: true, hardwareConcurrency: 10 });
  assert.equal(gpuOpts.n_ctx, 2048);
  assert.equal(gpuOpts.n_batch, 256);
  assert.equal(gpuOpts.n_ubatch, 256);
  assert.equal(gpuOpts.cache_type_k, 'q8_0');
  assert.equal(gpuOpts.cache_type_v, 'q8_0');
  assert.equal(gpuOpts.n_threads, 2);
  assert.equal(gpuOpts.n_gpu_layers, 999);

  const cpuOpts = getWllamaLoadOptions('qwen3-0.6b', { hasWebGPU: false, hardwareConcurrency: 16 });
  assert.ok(cpuOpts.n_threads <= 4 && cpuOpts.n_threads >= 1);
  assert.equal(cpuOpts.n_gpu_layers, 0);

  assert.equal(OPENJEV_MODELS['minicpm5-2b'].requiresWebGPU, true);
  assert.equal(OPENJEV_MODELS['qwen3.5-4b'].requiresWebGPU, true);
  assert.equal(OPENJEV_MODELS['qwen3-0.6b'].requiresWebGPU, false);

  // 2. G-25 worker crash, messageerror, and fatal WllamaRuntimeError recovery
  function makeMockWorkerFactory(plan) {
    let spawnCount = 0;
    const workers = [];
    const factory = () => {
      spawnCount += 1;
      const idx = spawnCount;
      const listeners = { message: [], error: [], messageerror: [] };
      const w = {
        idx,
        terminated: false,
        addEventListener(type, fn) {
          listeners[type]?.push(fn);
        },
        terminate() {
          w.terminated = true;
        },
        postMessage(msg) {
          const behavior = plan(idx, msg);
          setTimeout(() => {
            if (w.terminated) return;
            if (behavior?.emitError) {
              for (const fn of listeners.error) fn({ message: behavior.emitError });
            } else if (behavior?.emitMessageError) {
              for (const fn of listeners.messageerror) fn({});
            } else if (behavior?.reply) {
              for (const fn of listeners.message) fn({ data: behavior.reply });
            }
          }, 5);
        }
      };
      workers.push(w);
      return w;
    };
    return { factory, getSpawnCount: () => spawnCount, workers };
  }

  resetOpenJevWorker();
  try {
    // Case A: worker 'error' during load -> terminates, resets, retry spawns fresh worker #2
    const caseA = makeMockWorkerFactory((idx, msg) => {
      if (idx === 1 && msg.type === 'load') return { emitError: 'Simulated renderer OOM crash' };
      if (msg.type === 'load') return { reply: { type: 'ready', modelId: msg.modelId, warmupMs: 1 } };
      return { reply: { type: 'extract_result', requestId: msg.requestId, modelId: 'minicpm5-2b', present: [], absent: [], antecedents: [] } };
    });

    await assert.rejects(
      () => loadOpenJevModel('minicpm5-2b', null, { workerFactory: caseA.factory }),
      /Simulated renderer OOM crash/
    );
    assert.equal(caseA.workers[0].terminated, true);
    assert.equal(getLoadedOpenJevModelId(), null);
    assert.equal(isOpenJevWorkerActive(), false);

    const recoveredA = await loadOpenJevModel('minicpm5-2b', null, { workerFactory: caseA.factory });
    assert.equal(recoveredA.modelId, 'minicpm5-2b');
    assert.equal(caseA.getSpawnCount(), 2);
    assert.equal(getLoadedOpenJevModelId(), 'minicpm5-2b');

    // Case B: 'messageerror' during extract_findings -> terminates & resets, retry spawns fresh worker
    resetOpenJevWorker();
    const caseB = makeMockWorkerFactory((idx, msg) => {
      if (msg.type === 'load') return { reply: { type: 'ready', modelId: msg.modelId, warmupMs: 1 } };
      if (idx === 1 && msg.type === 'extract_findings') return { emitMessageError: true };
      return {
        reply: {
          type: 'extract_result',
          requestId: msg.requestId,
          modelId: 'minicpm5-2b',
          present: [{ code: 'E_201', baseCode: 'E_201', label: 'Cough', span: 'cough', confidence: 0.9, source: 'system_one' }],
          absent: [],
          antecedents: []
        }
      };
    });

    await assert.rejects(
      () =>
        extractClinicalFindingsInBrowser({
          narrative: 'cough',
          modelId: 'minicpm5-2b',
          workerFactory: caseB.factory
        }),
      /deserialization error/
    );
    assert.equal(caseB.workers[0].terminated, true);
    assert.equal(getLoadedOpenJevModelId(), null);
    assert.equal(isOpenJevWorkerActive(), false);

    const recoveredB = await extractClinicalFindingsInBrowser({
      narrative: 'cough',
      modelId: 'minicpm5-2b',
      workerFactory: caseB.factory
    });
    assert.equal(caseB.getSpawnCount(), 2);
    assert.ok(recoveredB.presentCodes.includes('E_201'));

    // Case C: { type: 'error', fatal: true } (WllamaRuntimeError) -> terminates & clears loadedModelId
    resetOpenJevWorker();
    const caseC = makeMockWorkerFactory((idx, msg) => {
      if (msg.type === 'load') return { reply: { type: 'ready', modelId: msg.modelId, warmupMs: 1 } };
      if (idx === 1 && msg.type === 'extract_findings') {
        return {
          reply: {
            type: 'error',
            requestId: msg.requestId,
            fatal: true,
            message: 'WllamaRuntimeError: Aborted(OOM)'
          }
        };
      }
      return {
        reply: {
          type: 'extract_result',
          requestId: msg.requestId,
          modelId: 'minicpm5-2b',
          present: [{ code: 'E_91', baseCode: 'E_91', label: 'Fever', span: 'fever', confidence: 0.9, source: 'system_one' }],
          absent: [],
          antecedents: []
        }
      };
    });

    await assert.rejects(
      () =>
        extractClinicalFindingsInBrowser({
          narrative: 'fever',
          modelId: 'minicpm5-2b',
          workerFactory: caseC.factory
        }),
      /WllamaRuntimeError/
    );
    assert.equal(caseC.workers[0].terminated, true);
    assert.equal(getLoadedOpenJevModelId(), null);
    assert.equal(isOpenJevWorkerActive(), false);

    const recoveredC = await extractClinicalFindingsInBrowser({
      narrative: 'fever',
      modelId: 'minicpm5-2b',
      workerFactory: caseC.factory
    });
    assert.equal(caseC.getSpawnCount(), 2);
    assert.ok(recoveredC.presentCodes.includes('E_91'));

    // Case D (G-31): synchronous worker.postMessage throw in extractClinicalFindingsInBrowser & evaluateClinicalStateInBrowser
    resetOpenJevWorker();
    const caseD = makeMockWorkerFactory((idx, msg) => {
      if (msg.type === 'load') return { reply: { type: 'ready', modelId: msg.modelId, warmupMs: 1 } };
      if (idx === 1 && (msg.type === 'extract_findings' || msg.type === 'evaluate')) {
        throw new Error(`Simulated postMessage clone error on ${msg.type}`);
      }
      if (msg.type === 'evaluate') {
        return {
          reply: {
            type: 'evaluated',
            requestId: msg.requestId,
            modelId: 'minicpm5-2b',
            model: 'openjev/minicpm5-2b',
            latencyMs: 5,
            readouts: 10
          }
        };
      }
      return {
        reply: {
          type: 'extract_result',
          requestId: msg.requestId,
          modelId: 'minicpm5-2b',
          present: [{ code: 'E_201', baseCode: 'E_201', label: 'Cough', span: 'cough', confidence: 0.9, source: 'system_one' }],
          absent: [],
          antecedents: []
        }
      };
    });
    // Override postMessage on worker #1 to throw synchronously after load succeeds
    const caseDFactory = () => {
      const w = caseD.factory();
      if (w.idx === 1) {
        const origPost = w.postMessage.bind(w);
        w.postMessage = (msg) => {
          if (msg.type === 'extract_findings' || msg.type === 'evaluate') {
            throw new Error(`Simulated postMessage clone error on ${msg.type}`);
          }
          return origPost(msg);
        };
      }
      return w;
    };

    await assert.rejects(
      () =>
        extractClinicalFindingsInBrowser({
          narrative: 'cough',
          modelId: 'minicpm5-2b',
          workerFactory: caseDFactory
        }),
      /Simulated postMessage clone error on extract_findings/
    );
    assert.equal(caseD.workers[0].terminated, true);
    assert.equal(getLoadedOpenJevModelId(), null);
    assert.equal(isOpenJevWorkerActive(), false);

    // Retry extract succeeds cleanly on worker #2
    const recoveredDExtract = await extractClinicalFindingsInBrowser({
      narrative: 'cough',
      modelId: 'minicpm5-2b',
      workerFactory: caseDFactory
    });
    assert.equal(caseD.getSpawnCount(), 2);
    assert.ok(recoveredDExtract.presentCodes.includes('E_201'));

    // Also verify evaluateClinicalStateInBrowser synchronous postMessage throw
    resetOpenJevWorker();
    const caseDEval = makeMockWorkerFactory((idx, msg) => {
      if (msg.type === 'load') return { reply: { type: 'ready', modelId: msg.modelId, warmupMs: 1 } };
      return {
        reply: {
          type: 'evaluated',
          requestId: msg.requestId,
          modelId: 'minicpm5-2b',
          model: 'openjev/minicpm5-2b',
          latencyMs: 5,
          readouts: 10
        }
      };
    });
    const caseDEvalFactory = () => {
      const w = caseDEval.factory();
      if (w.idx === 1) {
        const origPost = w.postMessage.bind(w);
        w.postMessage = (msg) => {
          if (msg.type === 'evaluate') {
            throw new Error('Simulated postMessage clone error on evaluate');
          }
          return origPost(msg);
        };
      }
      return w;
    };

    const qmrState = classifyInBrowserQmr({ evidences: ['E_201'], age: 35, sex: 'F' }).systemOneInspector;
    await assert.rejects(
      () =>
        evaluateClinicalStateInBrowser({
          state: qmrState.state,
          candidates: [],
          questions: qmrState.questions,
          modelId: 'minicpm5-2b',
          workerFactory: caseDEvalFactory
        }),
      /Simulated postMessage clone error on evaluate/
    );
    assert.equal(caseDEval.workers[0].terminated, true);
    assert.equal(getLoadedOpenJevModelId(), null);
    assert.equal(isOpenJevWorkerActive(), false);

    const recoveredDEval = await evaluateClinicalStateInBrowser({
      state: qmrState.state,
      candidates: [],
      questions: qmrState.questions,
      modelId: 'minicpm5-2b',
      workerFactory: caseDEvalFactory
    });
    assert.equal(caseDEval.getSpawnCount(), 2);
    assert.equal(recoveredDEval.type, 'evaluated');
  } finally {
    resetOpenJevWorker();
  }
});

test('T5-U11 (G-28): real openjev-worker.js propagates fatal WllamaRuntimeError in Stage 1/2A/2B/2C and resets worker for clean retry', async () => {
  const { Worker } = await import('node:worker_threads');
  const workerUrl = new URL('../public/openjev-worker.js', import.meta.url).href;

  function makeRealOpenJevThreadFactory(failStage = 'stage2b') {
    let spawnCount = 0;
    const workers = [];
    const factory = () => {
      spawnCount += 1;
      const bootNum = spawnCount;
      const listeners = { message: [], error: [], messageerror: [] };
      const bootstrapCode = `
        import { parentPort, workerData } from 'node:worker_threads';
        import { registerHooks } from 'node:module';

        const mockWllamaSource = \`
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
                if (${bootNum === 1 && failStage === 'stage1'}) {
                  const e = new Error('WllamaRuntimeError: Aborted(OOM)');
                  e.name = 'RuntimeError';
                  throw e;
                }
                return {
                  choices: [{ message: { content: JSON.stringify({
                    present_symptoms: ['pain in belly'],
                    pain_locations: ['belly'],
                    pain_radiations: [],
                    antecedents: ${failStage === 'stage2c' ? "['asthma']" : '[]'},
                    exposures_or_triggers: [],
                    denied_findings: []
                  }) } }],
                  usage: { prompt_tokens: 10 }
                };
              }
              if (sys.includes('clinical ontology mapper')) {
                if (${bootNum === 1 && failStage === 'stage2a'}) {
                  const e = new Error('WllamaRuntimeError: Aborted(OOM)');
                  e.name = 'RuntimeError';
                  throw e;
                }
                return {
                  choices: [{ logprobs: { content: [{ top_logprobs: [
                    { token: 'A', bytes: [65], logprob: -3.0 }
                  ] }] } }],
                  usage: { prompt_tokens: 10 }
                };
              }
              if (sys.includes('clinical anatomy mapper')) {
                if (${bootNum === 1 && failStage === 'stage2b'}) {
                  const e = new Error('WllamaRuntimeError: Aborted(OOM)');
                  e.name = 'RuntimeError';
                  throw e;
                }
                return {
                  choices: [{ message: { content: JSON.stringify({ loc_0: ['belly'] }) } }],
                  usage: { prompt_tokens: 10 }
                };
              }
              if (sys.includes('clinical medical-history')) {
                if (${bootNum === 1 && failStage === 'stage2c'}) {
                  const e = new Error('WllamaRuntimeError: Aborted(OOM)');
                  e.name = 'RuntimeError';
                  throw e;
                }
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
        \`;

        registerHooks({
          resolve(specifier, context, nextResolve) {
            if (specifier.endsWith('/vendor/wllama/index.js')) {
              return { shortCircuit: true, url: 'mock://wllama' };
            }
            return nextResolve(specifier, context);
          },
          load(url, context, nextLoad) {
            if (url === 'mock://wllama') {
              return { shortCircuit: true, format: 'module', source: mockWllamaSource };
            }
            return nextLoad(url, context);
          }
        });

        const msgListeners = [];
        globalThis.self = globalThis;
        globalThis.self.location = { href: workerData.workerUrl };
        globalThis.self.postMessage = (msg) => parentPort.postMessage(msg);
        globalThis.self.addEventListener = (type, fn) => {
          if (type === 'message') msgListeners.push(fn);
        };
        parentPort.on('message', (data) => {
          for (const fn of msgListeners) fn({ data });
        });
        await import(workerData.workerUrl + '?boot=' + workerData.bootNum);
        parentPort.postMessage({ __booted: true });
      `;

      const thread = new Worker(bootstrapCode, {
        eval: true,
        workerData: { workerUrl, bootNum }
      });
      let booted = false;
      const queuedMsgs = [];
      thread.on('message', (data) => {
        if (data?.__booted) {
          booted = true;
          while (queuedMsgs.length) thread.postMessage(queuedMsgs.shift());
          return;
        }
        for (const fn of listeners.message) fn({ data });
      });
      thread.on('error', (err) => {
        for (const fn of listeners.error) fn({ message: err?.message || String(err) });
      });

      const w = {
        bootNum,
        terminated: false,
        addEventListener(type, fn) {
          listeners[type]?.push(fn);
        },
        postMessage(msg) {
          if (booted) thread.postMessage(msg);
          else queuedMsgs.push(msg);
        },
        terminate() {
          w.terminated = true;
          thread.terminate().catch(() => {});
        }
      };
      workers.push(w);
      return w;
    };
    return { factory, workers, getSpawnCount: () => spawnCount };
  }

  resetOpenJevWorker();
  try {
    for (const failStage of ['stage2b', 'stage1', 'stage2a', 'stage2c']) {
      resetOpenJevWorker();
      const harness = makeRealOpenJevThreadFactory(failStage);
      await assert.rejects(
        () =>
          extractClinicalFindingsInBrowser({
            narrative: 'pain in belly',
            modelId: 'qwen3-0.6b',
            workerFactory: harness.factory
          }),
        /WllamaRuntimeError/
      );
      assert.equal(harness.workers[0].terminated, true, `Expected worker terminated on ${failStage} fatal error`);
      assert.equal(getLoadedOpenJevModelId(), null, `Expected loadedModelId null after ${failStage} fatal error`);
      assert.equal(isOpenJevWorkerActive(), false, `Expected worker inactive after ${failStage} fatal error`);

      const recovered = await extractClinicalFindingsInBrowser({
        narrative: 'pain in belly',
        modelId: 'qwen3-0.6b',
        workerFactory: harness.factory
      });
      assert.equal(harness.getSpawnCount(), 2);
      assert.ok(
        recovered.presentCodes.includes('E_55_@_V_187'),
        `Expected belly pain site E_55_@_V_187 after ${failStage} recovery, got ${JSON.stringify(recovered.presentCodes)}`
      );
    }
  } finally {
    resetOpenJevWorker();
  }
});

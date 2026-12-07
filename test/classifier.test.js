import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { register, registerHooks } from 'node:module';
import { DDXPLUS_KB } from '../public/ddxplus-kb.js';
import {
  CONDITIONS_CATALOG,
  EVIDENCES_CATALOG,
  CLINICAL_ORDER_SETS,
  normalizePatientFeatures,
  evaluateClinicalDecisionRules,
  scoreAllPathologies,
  analyzePatientEncounter,
  computeClinicalEsiLevel,
  resolveClinicalOrderSet,
  calibrateDiagnosticCertainty,
  resolveClinicalRoutingGate
} from '../public/symptom-matcher.js';
import { createAppServer } from '../server.mjs';
import {
  buildClinicalSystemOnePayload,
  extractClinicalFindingsWithTypeSafe,
  classifySymptomsWithTypeSafe
} from '../src/classifier.js';
import {
  DEFAULT_OPENJEV_MODEL_ID,
  OPENJEV_MODELS,
  buildCatalogIndex,
  buildGbnfStringUnion,
  labelsFor,
  normalizePatientAge,
  dedupeRepeatedSentences,
  boundNoteForContext,
  selectStage3Candidates,
  buildExtractMemoKey,
  buildEvalMemoKey
} from '../public/openjev-worker.js';
import {
  assertSystemOneExtractionEvents,
  selectPreset
} from './e2e/browser-harness.mjs';
import * as browserEngine from '../public/clinical-browser-engine.js';
import {
  extractClinicalFindingsWithSystemOne,
  onRequestPost as cloudOnRequestPost
} from '../../h3manth-apps/functions/ai/ddx/api/classify.js';
import {
  onRequestGet as cloudCatalogGet,
  onRequestHead as cloudCatalogHead
} from '../../h3manth-apps/functions/ai/ddx/api/catalog.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

test('DDXPlus Knowledge Base contains all 49 ICD-10 pathologies and 223 evidences', () => {
  assert.equal(CONDITIONS_CATALOG.length, 49);
  assert.equal(Object.keys(EVIDENCES_CATALOG).length, 223);
  assert.ok(DDXPLUS_KB.featuredPresets.length >= 10);
});

test('OpenJev browser worker preserves all 3 model tiers with fast low-RAM Qwen3-0.6B default first', () => {
  const modelKeys = Object.keys(OPENJEV_MODELS);
  assert.equal(DEFAULT_OPENJEV_MODEL_ID, 'qwen3-0.6b');
  assert.deepEqual(modelKeys, ['qwen3-0.6b', 'minicpm5-2b', 'qwen3.5-4b']);
  assert.equal(OPENJEV_MODELS['minicpm5-2b'].typesafeAgreement, 0.637);
  assert.equal(OPENJEV_MODELS['qwen3.5-4b'].typesafeAgreement, 0.845);
});

test('Static invariant: zero CLINICAL_SYNONYM_LEXICON or regex note parsing across extraction files', () => {
  const filesToCheck = [
    path.join(REPO_ROOT, 'public', 'symptom-matcher.js'),
    path.join(REPO_ROOT, 'public', 'openjev-worker.js'),
    path.join(REPO_ROOT, 'public', 'clinical-browser-engine.js'),
    path.join(REPO_ROOT, 'src', 'classifier.js'),
    path.resolve(REPO_ROOT, '..', 'h3manth-apps', 'functions', 'ai', 'ddx', 'api', 'classify.js')
  ];

  for (const filePath of filesToCheck) {
    const src = fs.readFileSync(filePath, 'utf8');
    assert.equal(src.includes('CLINICAL_SYNONYM_LEXICON'), false, `${filePath} must not contain CLINICAL_SYNONYM_LEXICON`);
    assert.equal(src.includes('isNegatedClause'), false, `${filePath} must not contain isNegatedClause`);
    assert.equal(/narrative\.split/.test(src), false, `${filePath} must not split narrative via regex`);
  }
});

test('QMR-DT + Phrank IC accurately classifies featured emergency presentations', () => {
  for (const preset of DDXPLUS_KB.featuredPresets) {
    const telemetry = analyzePatientEncounter({
      evidences: preset.evidences,
      age: preset.age,
      sex: preset.sex
    });
    assert.equal(
      telemetry.differentialShortlist[0].id,
      preset.groundTruthId,
      `Expected ${preset.groundTruthName} to rank #1`
    );
  }
});

test('normalizePatientFeatures ignores free-text narrative and accepts structured System One extractedFindings', () => {
  // Narrative alone must NOT be regex-parsed
  const narrativeOnly = normalizePatientFeatures({
    age: 62,
    sex: 'M',
    narrative:
      '62yo male with crushing retrosternal chest pain at rest, profuse diaphoresis, shortness of breath, and history of hypertension, diabetes, and smoking.'
  });
  assert.deepEqual(narrativeOnly.baseCodes, []);
  assert.deepEqual(narrativeOnly.absentCodes, []);

  // Structured extractedFindings with compound codes + parent implications + overrides
  const withExtracted = normalizePatientFeatures({
    age: 45,
    sex: 'F',
    extractedFindings: {
      present: [
        { code: 'E_55_@_V_84', baseCode: 'E_55', label: 'flank(R)', span: 'right side abdomen pain', confidence: 0.92, source: 'system_one' },
        { code: 'E_55_@_V_170', baseCode: 'E_55', label: 'posterior chest wall(R)', span: 'back pain', confidence: 0.87, source: 'system_one' },
        { code: 'E_201', baseCode: 'E_201', label: 'Cough', span: 'cough', confidence: 0.96, source: 'system_one' },
        { code: 'E_130_@_V_157', baseCode: 'E_130', label: 'red', confidence: 0.82, source: 'system_one' },
        { code: 'E_152_@_V_106', baseCode: 'E_152', label: 'cheek(L)', confidence: 0.8, source: 'system_one' }
      ],
      absent: [{ code: 'E_91', baseCode: 'E_91', label: 'Fever', confidence: 0.91, source: 'system_one' }],
      antecedents: [{ code: 'E_104', baseCode: 'E_104', label: 'High blood pressure', confidence: 0.94, source: 'system_one' }]
    },
    // Clinician overrides: explicitly deny E_129 (prevents parent implication) and explicitly confirm E_91
    absentEvidences: ['E_129'],
    evidences: ['E_91']
  });

  assert.ok(withExtracted.baseCodes.includes('E_53'), 'E_55 should auto-imply parent E_53');
  assert.ok(withExtracted.featureTokens.includes('E_55_@_V_84'));
  assert.ok(withExtracted.featureTokens.includes('E_55_@_V_170'));
  assert.ok(withExtracted.baseCodes.includes('E_201'));
  assert.ok(withExtracted.baseCodes.includes('E_151'), 'E_152 should auto-imply parent E_151');
  assert.ok(withExtracted.baseCodes.includes('E_104'));
  assert.ok(!withExtracted.baseCodes.includes('E_129'), 'Explicit absentEvidences E_129 must prevent parent implication');
  assert.ok(withExtracted.baseCodes.includes('E_91'), 'Explicit evidences E_91 must override extracted absent E_91');
  assert.ok(!withExtracted.absentCodes.includes('E_91'));

  const cardiacExtracted = normalizePatientFeatures({
    age: 62,
    sex: 'M',
    extractedFindings: {
      present: ['E_14', 'E_50', 'E_66'],
      antecedents: ['E_104', 'E_69', 'E_79']
    }
  });
  const cdrs = evaluateClinicalDecisionRules(cardiacExtracted);
  assert.ok(cdrs.heartPathway.score >= 4);
  assert.equal(cdrs.hasCriticalRedFlag, true);
});

test('Pertinent Negatives (LR-) via extractedFindings.absent and absentEvidences rule down competing diagnoses', () => {
  const withoutNegs = analyzePatientEncounter({
    age: 55,
    sex: 'M',
    evidences: ['E_53', 'E_66']
  });
  const withDeniedViaExtracted = analyzePatientEncounter({
    age: 55,
    sex: 'M',
    evidences: ['E_53', 'E_66'],
    extractedFindings: {
      absent: ['E_91', 'E_201', 'E_77']
    }
  });

  const pnaBefore = withoutNegs.allPathologyScores.find((c) => c.id === 'pneumonia');
  const pnaAfter = withDeniedViaExtracted.allPathologyScores.find((c) => c.id === 'pneumonia');
  assert.ok(pnaAfter.logQmr < pnaBefore.logQmr, 'Denying fever, cough, and sputum via extractedFindings.absent should lower Pneumonia QMR log-odds via LR-');
});

test('TypeSafe System One payload compiler includes clinical_vignette, pertinent_negatives_denied, and 10 primitives', async () => {
  const preset = DDXPLUS_KB.featuredPresets[0];
  const telemetry = analyzePatientEncounter({
    evidences: preset.evidences,
    absentEvidences: ['E_91', 'E_201'],
    age: preset.age,
    sex: preset.sex
  });
  const payload = buildClinicalSystemOnePayload(telemetry, {
    caseId: preset.caseId,
    vignette: preset.vignette
  });
  assert.equal(Object.keys(payload.questions).length, 10);
  assert.equal(payload.state.case_metadata.clinical_vignette, preset.vignette);
  assert.ok(payload.state.pertinent_negatives_denied.some((n) => n.code === 'E_91'));
  assert.ok(payload.state.pertinent_negatives_denied.some((n) => n.code === 'E_201'));

  const res = await classifySymptomsWithTypeSafe(telemetry, { qmrOnly: true });
  assert.equal(res.winner.id, preset.groundTruthId);
  assert.ok(res.routing.hierarchicalBeamScore > 0);
});

test('openjev-worker dynamic catalog builder covers 96 scalar symptoms, 113 antecedents, and 164 pain sites with zero duplicates', () => {
  const cat = buildCatalogIndex(DDXPLUS_KB);
  assert.equal(cat.scalarSymptoms.length, 96);
  assert.equal(cat.antecedents.length, 113);
  assert.equal(cat.painSites.length, 164);
  assert.equal(cat.symByLabel.size, 96);
  assert.equal(cat.antByLabel.size, 113);
  assert.equal(cat.siteByLabel.size, 164);

  const rawUnion = buildGbnfStringUnion(['flank(R)', 'Cough'], { jsonQuoted: false });
  assert.equal(rawUnion, '"flank(R)" | "Cough"');
  const jsonUnion = buildGbnfStringUnion(['flank(R)', 'Cough']);
  assert.equal(jsonUnion, '"\\"flank(R)\\"" | "\\"Cough\\""');
});

test('clinical-browser-engine preserves all 8 app.js exports and merges all 10 OpenJev primitives cleanly', () => {
  const requiredExports = [
    'DDXPLUS_KB',
    'ORGAN_SYSTEM_FAMILIES',
    'CONDITIONS_CATALOG',
    'EVIDENCES_CATALOG',
    'DOCTOR_ROS_GROUPS',
    'CLINICAL_ORDER_SETS',
    'getClinicianLabel',
    'OUT_OF_CATALOG_ID',
    'analyzePatientEncounter',
    'classifyInBrowserQmr',
    'loadOpenJevModel',
    'extractClinicalFindingsInBrowser',
    'evaluateClinicalStateInBrowser',
    'mergeOpenJevEvaluation',
    'classifyEncounterWithOpenJev'
  ];
  for (const name of requiredExports) {
    assert.ok(name in browserEngine, `clinical-browser-engine.js missing export: ${name}`);
  }

  const preset = DDXPLUS_KB.featuredPresets[0];
  const base = browserEngine.classifyInBrowserQmr(
    { evidences: preset.evidences, absentEvidences: ['E_91'], age: preset.age, sex: preset.sex },
    { caseId: preset.caseId, narrative: preset.vignette }
  );
  const topCand = base.rankedCandidates[0];
  const merged = browserEngine.mergeOpenJevEvaluation(base, {
    model: 'openjev/qwen3-0.6b (Qwen3 0.6B)',
    modelId: 'qwen3-0.6b',
    latencyMs: 420,
    inputTokens: 1200,
    readouts: 10,
    primary_diagnosis: { type: 'choice', choice: topCand.id, confidence: 0.91, probabilities: { [topCand.id]: 0.88 } },
    organ_system: { type: 'choice', choice: topCand.organSystem, confidence: 0.92, probabilities: { [topCand.organSystem]: 0.9 } },
    esi_triage_tier: { type: 'choice', choice: 'esi_2_emergent', confidence: 0.87, probabilities: { esi_2_emergent: 0.85 } },
    diagnostic_workup_pathway: { type: 'choice', choice: 'ecg_troponin_cath', confidence: 0.89, probabilities: { ecg_troponin_cath: 0.86 } },
    acuity_severity_score: { type: 'score', score: 2.6, confidence: 0.88, probabilities: [0.02, 0.08, 0.3, 0.6] },
    evidence_specificity_score: { type: 'score', score: 2.4, confidence: 0.84, probabilities: [0.03, 0.12, 0.35, 0.5] },
    red_flag_noul: 0.92,
    red_flag_emergency_present: { type: 'noul', noul: 0.92 },
    cardiopulmonary_instability_risk: { type: 'noul', noul: 0.91 },
    infectious_transmissible_etiology: { type: 'noul', noul: 0.05 },
    pathognomonic_cluster_verified: { type: 'noul', noul: 0.89 }
  });

  assert.equal(merged.engine.liveApi, true);
  assert.equal(merged.primitives.choices.diagnostic_workup_pathway.choice, 'ecg_troponin_cath');
  assert.equal(merged.primitives.scores.acuity_severity_score.score, 2.6);
  assert.equal(merged.primitives.nouls.cardiopulmonary_instability_risk.noul, 0.91);
  assert.equal(merged.systemOneInspector.rawAnswers.pathognomonic_cluster_verified.noul, 0.89);
});

function createMockSystemOneResponder() {
  return (questions, state) => {
    const keys = Object.keys(questions || {});
    // Stage 2: 10-primitive clinical evaluation call
    if (keys.includes('primary_diagnosis')) {
      const topId = state?.qmr_dt_candidate_shortlist?.[0]?.id || 'pneumonia';
      const topSys = state?.qmr_dt_candidate_shortlist?.[0]?.organ_system || 'respiratory_pulmonary';
      return {
        model: 'jev-1.14.0-mock',
        usage: { input_tokens: 900, output_tokens: 10 },
        answers: {
          primary_diagnosis: { type: 'choice', choice: topId, confidence: 0.9, probabilities: { [topId]: 0.85 } },
          organ_system: { type: 'choice', choice: topSys, confidence: 0.91, probabilities: { [topSys]: 0.88 } },
          esi_triage_tier: { type: 'choice', choice: 'esi_3_urgent', confidence: 0.85, probabilities: { esi_3_urgent: 0.82 } },
          diagnostic_workup_pathway: { type: 'choice', choice: 'ctpa_chest_imaging', confidence: 0.86, probabilities: { ctpa_chest_imaging: 0.83 } },
          acuity_severity_score: { type: 'score', score: 1.8, confidence: 0.82, probabilities: [0.05, 0.25, 0.55, 0.15] },
          evidence_specificity_score: { type: 'score', score: 2.1, confidence: 0.85, probabilities: [0.05, 0.15, 0.5, 0.3] },
          red_flag_emergency_present: { type: 'noul', noul: 0.18 },
          cardiopulmonary_instability_risk: { type: 'noul', noul: 0.42 },
          infectious_transmissible_etiology: { type: 'noul', noul: 0.78 },
          pathognomonic_cluster_verified: { type: 'noul', noul: 0.82 }
        }
      };
    }

    // Pass 2: E_55 anatomical site noul calls
    if (keys.some((k) => k.startsWith('V_'))) {
      const answers = {};
      for (const k of keys) {
        if (k === 'V_84') answers[k] = { type: 'noul', noul: 0.89 };
        else if (k === 'V_40') answers[k] = { type: 'noul', noul: 0.84 };
        else if (k === 'V_170') answers[k] = { type: 'noul', noul: 0.78 };
        else answers[k] = { type: 'noul', noul: 0.12 };
      }
      return { model: 'jev-1.14.0-mock', answers };
    }

    // Pass 1: 223 evidence choice calls
    const answers = {};
    for (const k of keys) {
      if (k === 'E_53' || k === 'E_201') {
        answers[k] = { type: 'choice', choice: 'present', probabilities: { present: 0.98, absent: 0.01, not_mentioned: 0.01 }, confidence: 0.98 };
      } else if (k === 'E_91') {
        answers[k] = { type: 'choice', choice: 'absent', probabilities: { present: 0.01, absent: 0.95, not_mentioned: 0.04 }, confidence: 0.95 };
      } else {
        answers[k] = { type: 'choice', choice: 'not_mentioned', probabilities: { present: 0.02, absent: 0.02, not_mentioned: 0.96 }, confidence: 0.96 };
      }
    }
    return { model: 'jev-1.14.0-mock', answers };
  };
}

test('F4 Cloud System One extraction runs before analyzePatientEncounter and skips redundant extraction on bench inputs', async () => {
  const responder = createMockSystemOneResponder();
  let systemOneCalls = 0;
  const mockClient = {
    async systemOne({ state, questions }) {
      systemOneCalls += 1;
      return responder(questions, state);
    }
  };

  // 1. Direct free-text narrative note
  const res = await classifySymptomsWithTypeSafe(
    { age: 45, sex: 'F', narrative: 'right side abdomen pain, back pain and cough; no fever' },
    { client: mockClient }
  );
  assert.equal(res.extraction.method, 'jev_system_one');
  const presentCodes = res.telemetry.evidenceSummary.topInformationContentFindings.map((s) => s.code);
  assert.ok(presentCodes.includes('E_53'));
  assert.ok(presentCodes.includes('E_201'));
  assert.ok(res.extractedFindings.present.some((p) => p.code === 'E_55_@_V_84'));
  assert.ok(res.extractedFindings.present.some((p) => p.code === 'E_55_@_V_40'));
  assert.ok(res.telemetry.evidenceSummary.absentFindings.some((a) => a.code === 'E_91'));

  // 2. server.mjs pre-computed empty telemetry + options.vignette triggers extraction
  const emptyTelemetry = analyzePatientEncounter({ age: 45, sex: 'F', evidences: [] });
  const fromServerStyle = await classifySymptomsWithTypeSafe(emptyTelemetry, {
    client: mockClient,
    vignette: 'right side abdomen pain, back pain and cough'
  });
  assert.equal(fromServerStyle.extraction.method, 'jev_system_one');
  assert.ok(fromServerStyle.telemetry.evidenceSummary.distinctBaseEvidences >= 3);

  // 3. bench/run-eval.mjs style (evidences already populated + options.vignette) does NOT extract
  const callsBeforeBench = systemOneCalls;
  const preset = DDXPLUS_KB.featuredPresets[0];
  const benchRes = await classifySymptomsWithTypeSafe(
    { evidences: preset.evidences, age: preset.age, sex: preset.sex },
    { client: mockClient, caseId: preset.caseId, vignette: preset.vignette }
  );
  assert.equal(benchRes.extraction.method, 'structured_only');
  assert.equal(systemOneCalls - callsBeforeBench, 1, 'Bench input should make only the 1 evaluation call, not extraction');

  // 4. qmrOnly=true with narrative must NOT fabricate regex findings
  const qmrOnlyRes = await classifySymptomsWithTypeSafe(
    { age: 58, sex: 'M', narrative: 'chest pain at rest and sweating' },
    { qmrOnly: true }
  );
  assert.equal(qmrOnlyRes.telemetry.evidenceSummary.distinctBaseEvidences, 0);
});

test('F4 Cloudflare Pages Function (h3manth-apps/functions/ai/ddx/api/classify.js) extracts via System One before QMR-DT', async () => {
  const responder = createMockSystemOneResponder();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    const payload = responder(body.questions, body.state);
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  };

  try {
    const req = new Request('https://h3manth.com/ai/ddx/api/classify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        age: 45,
        sex: 'F',
        narrative: 'right side abdomen pain, back pain and cough',
        apiKey: 'ts_mock_key'
      })
    });
    const resp = await cloudOnRequestPost({ request: req, env: {} });
    assert.equal(resp.status, 200);
    const json = await resp.json();
    assert.equal(json.extraction.method, 'jev_system_one');
    assert.ok(json.extractedFindings.present.some((p) => p.code === 'E_55_@_V_84'));
    assert.ok(json.extractedFindings.present.some((p) => p.code === 'E_201'));
    assert.ok(json.telemetry.evidenceSummary.distinctBaseEvidences >= 3);

    const topFindings = json.telemetry.evidenceSummary.topInformationContentFindings;
    const e55Entry = topFindings.find((f) => f.code === 'E_55');
    const e201Entry = topFindings.find((f) => f.code === 'E_201');
    const e91Entry = json.telemetry.evidenceSummary.absentFindings.find((f) => f.code === 'E_91');
    assert.equal(e55Entry?.source, 'jev_system_one');
    assert.equal(typeof e55Entry?.confidence, 'number');
    assert.equal(e201Entry?.source, 'jev_system_one');
    assert.equal(typeof e201Entry?.confidence, 'number');
    assert.equal(e91Entry?.source, 'jev_system_one');
    assert.equal(typeof e91Entry?.confidence, 'number');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Regression: classifySymptomsWithTypeSafe preserves precomputed telemetry evidences alongside options.narrative extraction', async () => {
  const responder = createMockSystemOneResponder();
  const mockClient = {
    async systemOne({ state, questions }) {
      const keys = Object.keys(questions || {});
      // Simulate narrative extraction that ONLY finds abdominal/flank pain (E_53 + E_55_@_V_84) and denied fever (E_91),
      // WITHOUT re-extracting pre-existing chart finding E_201 (Cough).
      if (!keys.includes('primary_diagnosis') && !keys.some((k) => k.startsWith('V_'))) {
        const answers = {};
        for (const k of keys) {
          if (k === 'E_53') {
            answers[k] = { type: 'choice', choice: 'present', probabilities: { present: 0.96, absent: 0.02, not_mentioned: 0.02 }, confidence: 0.96 };
          } else if (k === 'E_91') {
            answers[k] = { type: 'choice', choice: 'absent', probabilities: { present: 0.02, absent: 0.94, not_mentioned: 0.04 }, confidence: 0.94 };
          } else {
            answers[k] = { type: 'choice', choice: 'not_mentioned', probabilities: { present: 0.02, absent: 0.02, not_mentioned: 0.96 }, confidence: 0.96 };
          }
        }
        return { model: 'jev-1.14.0-mock', answers };
      }
      return responder(questions, state);
    }
  };

  const precomputedTelemetry = analyzePatientEncounter({
    evidences: ['E_201', 'E_104'],
    absentEvidences: ['E_14'],
    age: 42,
    sex: 'M'
  });
  assert.equal(precomputedTelemetry.evidenceSummary.distinctBaseEvidences, 2);

  const res = await classifySymptomsWithTypeSafe(precomputedTelemetry, {
    client: mockClient,
    narrative: 'sharp right flank pain radiating to groin'
  });

  assert.equal(res.extraction.method, 'jev_system_one');
  const topFindings = res.telemetry.evidenceSummary.topInformationContentFindings;
  const activeAntecedents = res.telemetry.evidenceSummary.activeAntecedents;
  const absentFindings = res.telemetry.evidenceSummary.absentFindings;

  const e201 = topFindings.find((f) => f.code === 'E_201');
  const e104 = activeAntecedents.find((f) => f.code === 'E_104');
  const e53 = topFindings.find((f) => f.code === 'E_53');
  const e55 = topFindings.find((f) => f.code === 'E_55');
  const e14 = absentFindings.find((f) => f.code === 'E_14');
  const e91 = absentFindings.find((f) => f.code === 'E_91');

  assert.ok(e201, 'Precomputed E_201 (Cough) must be preserved alongside extracted findings');
  assert.equal(e201.source, 'chart');
  assert.ok(e104, 'Precomputed antecedent E_104 must be preserved');
  assert.ok(e53, 'Extracted E_53 must be present');
  assert.equal(e53.source, 'jev_system_one');
  assert.ok(e55 && e55.details.includes('flank(R)'), 'Extracted E_55_@_V_84 must be present');
  assert.equal(e55.source, 'jev_system_one');
  assert.ok(e14, 'Precomputed absent E_14 must be preserved');
  assert.ok(e91, 'Extracted absent E_91 must be present');
  assert.equal(e91.source, 'jev_system_one');
});

test('Regression: classifySymptomsWithTypeSafe preserves dataType C bucket tokens and QMR-DT posterior (with and without normalizedFeatures)', async () => {
  const responder = createMockSystemOneResponder();
  const mockClient = {
    async systemOne({ state, questions }) {
      const keys = Object.keys(questions || {});
      if (!keys.includes('primary_diagnosis') && !keys.some((k) => k.startsWith('V_'))) {
        const answers = {};
        for (const k of keys) {
          if (k === 'E_50') {
            answers[k] = { type: 'choice', choice: 'present', probabilities: { present: 0.96, absent: 0.02, not_mentioned: 0.02 }, confidence: 0.96 };
          } else {
            answers[k] = { type: 'choice', choice: 'not_mentioned', probabilities: { present: 0.02, absent: 0.02, not_mentioned: 0.96 }, confidence: 0.96 };
          }
        }
        return { model: 'jev-1.14.0-mock', answers };
      }
      return responder(questions, state);
    }
  };

  const pre = analyzePatientEncounter({
    evidences: ['E_55_@_V_101', 'E_56_@_9', 'E_58_@_2', 'E_59_@_9', 'E_53'],
    age: 62,
    sex: 'M'
  });
  const direct = analyzePatientEncounter({
    evidences: ['E_55_@_V_101', 'E_56_@_9', 'E_58_@_2', 'E_59_@_9', 'E_53', 'E_50'],
    age: 62,
    sex: 'M'
  });
  const directNstemi = direct.allPathologyScores.find((c) => c.id === 'possible_nstemi_stemi');

  // 1. Standard analyzePatientEncounter telemetry (includes normalizedFeatures)
  const resWithNorm = await classifySymptomsWithTypeSafe(pre, {
    client: mockClient,
    narrative: 'diaphoresis'
  });
  const topWithNorm = resWithNorm.telemetry.evidenceSummary.topInformationContentFindings;
  assert.deepEqual(topWithNorm.find((f) => f.code === 'E_56')?.details, ['high']);
  assert.deepEqual(topWithNorm.find((f) => f.code === 'E_59')?.details, ['high']);
  assert.deepEqual(topWithNorm.find((f) => f.code === 'E_58')?.details, ['low']);
  const normNstemi = resWithNorm.telemetry.allPathologyScores.find((c) => c.id === 'possible_nstemi_stemi');
  assert.equal(normNstemi.bayesianPosterior, directNstemi.bayesianPosterior);
  assert.equal(normNstemi.logQmr, directNstemi.logQmr);

  // 2. evidenceSummary-only path (caller strips/omits normalizedFeatures)
  const { normalizedFeatures: _omitted, ...summaryOnlyTelemetry } = pre;
  const resSummaryOnly = await classifySymptomsWithTypeSafe(summaryOnlyTelemetry, {
    client: mockClient,
    narrative: 'diaphoresis'
  });
  const topSummaryOnly = resSummaryOnly.telemetry.evidenceSummary.topInformationContentFindings;
  assert.deepEqual(topSummaryOnly.find((f) => f.code === 'E_56')?.details, ['high']);
  assert.deepEqual(topSummaryOnly.find((f) => f.code === 'E_59')?.details, ['high']);
  assert.deepEqual(topSummaryOnly.find((f) => f.code === 'E_58')?.details, ['low']);
  const summaryNstemi = resSummaryOnly.telemetry.allPathologyScores.find((c) => c.id === 'possible_nstemi_stemi');
  assert.equal(summaryNstemi.bayesianPosterior, directNstemi.bayesianPosterior);
  assert.equal(summaryNstemi.logQmr, directNstemi.logQmr);
});

test('Regression: classifySymptomsWithTypeSafe preserves >8 precomputed symptoms from analyzePatientEncounter without truncation', async () => {
  const nonAntecedentSymptoms = Object.values(EVIDENCES_CATALOG)
    .filter((ev) => !ev.isAntecedent && ev.dataType === 'B' && ev.code !== 'E_53' && ev.code !== 'E_55' && ev.code !== 'E_50' && ev.code !== 'E_91')
    .slice(0, 10)
    .map((ev) => ev.code);
  assert.equal(nonAntecedentSymptoms.length, 10);

  const pre = analyzePatientEncounter({
    evidences: nonAntecedentSymptoms,
    age: 42,
    sex: 'M'
  });
  assert.equal(pre.evidenceSummary.distinctBaseEvidences, 10);
  assert.equal(pre.evidenceSummary.topInformationContentFindings.length, 8);
  assert.equal(pre.normalizedFeatures.baseCodes.length, 10);

  const responder = createMockSystemOneResponder();
  const mockClient = {
    async systemOne({ state, questions }) {
      const keys = Object.keys(questions || {});
      if (!keys.includes('primary_diagnosis') && !keys.some((k) => k.startsWith('V_'))) {
        const answers = {};
        for (const k of keys) {
          if (k === 'E_50' || k === 'E_91') {
            answers[k] = { type: 'choice', choice: 'present', probabilities: { present: 0.95, absent: 0.02, not_mentioned: 0.03 }, confidence: 0.95 };
          } else {
            answers[k] = { type: 'choice', choice: 'not_mentioned', probabilities: { present: 0.02, absent: 0.02, not_mentioned: 0.96 }, confidence: 0.96 };
          }
        }
        return { model: 'jev-1.14.0-mock', answers };
      }
      return responder(questions, state);
    }
  };

  const res = await classifySymptomsWithTypeSafe(pre, {
    client: mockClient,
    narrative: 'sweating and fever'
  });

  assert.equal(res.telemetry.evidenceSummary.distinctBaseEvidences, 12);
  for (const code of [...nonAntecedentSymptoms, 'E_50', 'E_91']) {
    assert.ok(
      res.telemetry.normalizedFeatures.baseCodes.includes(code),
      `Expected ${code} to be preserved in normalizedFeatures.baseCodes`
    );
  }
});

test('Regression: Cloudflare classify.js preserves source and confidence provenance on extractedFindings without raw-string flattening', async () => {
  const req = new Request('https://h3manth.com/ai/ddx/api/classify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      age: 42,
      sex: 'M',
      qmrOnly: true,
      evidences: ['E_201'],
      extractedFindings: {
        extractionMethod: 'jev_system_one',
        present: [
          { code: 'E_53', baseCode: 'E_53', label: 'Pain', confidence: 0.94, source: 'jev_system_one' },
          { code: 'E_55_@_V_84', baseCode: 'E_55', label: 'flank(R)', confidence: 0.89, source: 'jev_system_one' }
        ],
        absent: [
          { code: 'E_91', baseCode: 'E_91', label: 'Fever', confidence: 0.95, source: 'jev_system_one' }
        ],
        antecedents: [
          { code: 'E_104', baseCode: 'E_104', label: 'High blood pressure', confidence: 0.91, source: 'jev_system_one' }
        ]
      }
    })
  });

  const resp = await cloudOnRequestPost({ request: req, env: {} });
  assert.equal(resp.status, 200);
  const json = await resp.json();

  const topFindings = json.telemetry.evidenceSummary.topInformationContentFindings;
  const activeAntecedents = json.telemetry.evidenceSummary.activeAntecedents;
  const absentFindings = json.telemetry.evidenceSummary.absentFindings;

  const e201 = topFindings.find((f) => f.code === 'E_201');
  const e53 = topFindings.find((f) => f.code === 'E_53');
  const e55 = topFindings.find((f) => f.code === 'E_55');
  const e104 = activeAntecedents.find((f) => f.code === 'E_104');
  const e91 = absentFindings.find((f) => f.code === 'E_91');

  assert.equal(e201?.source, 'chart');
  assert.equal(e53?.source, 'jev_system_one');
  assert.equal(e53?.confidence, 0.94);
  assert.equal(e55?.source, 'jev_system_one');
  assert.equal(e55?.confidence, 0.89);
  assert.equal(e104?.source, 'jev_system_one');
  assert.equal(e104?.confidence, 0.91);
  assert.equal(e91?.source, 'jev_system_one');
  assert.equal(e91?.confidence, 0.95);
});

test('loadOpenJevModel serializes concurrent model switches cleanly', async () => {
  browserEngine.resetOpenJevWorker();
  const loadOrder = [];
  const listeners = { message: [], error: [] };
  const mockWorker = {
    addEventListener(type, fn) {
      listeners[type]?.push(fn);
    },
    postMessage(msg) {
      if (msg.type === 'load') {
        loadOrder.push(msg.modelId);
        setTimeout(() => {
          for (const fn of listeners.message) {
            fn({ data: { type: 'ready', modelId: msg.modelId, warmupMs: 1 } });
          }
        }, 15);
      }
    },
    terminate() {}
  };

  try {
    const p1 = browserEngine.loadOpenJevModel('minicpm5-2b', null, { workerFactory: () => mockWorker });
    const p2 = browserEngine.loadOpenJevModel('qwen3-0.6b', null, { workerFactory: () => mockWorker });
    const p3 = browserEngine.loadOpenJevModel('qwen3.5-4b', null, { workerFactory: () => mockWorker });
    const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
    assert.equal(r1.modelId, 'minicpm5-2b');
    assert.equal(r2.modelId, 'qwen3-0.6b');
    assert.equal(r3.modelId, 'qwen3.5-4b');
    assert.deepEqual(loadOrder, ['minicpm5-2b', 'qwen3-0.6b', 'qwen3.5-4b']);
    assert.equal(browserEngine.getLoadedOpenJevModelId(), 'qwen3.5-4b');
  } finally {
    browserEngine.resetOpenJevWorker();
  }
});

test('Regression: classifySymptomsWithTypeSafe enforces clinician override precedence over prior telemetry (with and without normalizedFeatures)', async () => {
  const responder = createMockSystemOneResponder();
  const mockClient = {
    async systemOne({ state, questions }) {
      const keys = Object.keys(questions || {});
      if (!keys.includes('primary_diagnosis') && !keys.some((k) => k.startsWith('V_'))) {
        const answers = {};
        for (const k of keys) {
          if (k === 'E_50') {
            answers[k] = { type: 'choice', choice: 'present', probabilities: { present: 0.96, absent: 0.02, not_mentioned: 0.02 }, confidence: 0.96 };
          } else {
            answers[k] = { type: 'choice', choice: 'not_mentioned', probabilities: { present: 0.02, absent: 0.02, not_mentioned: 0.96 }, confidence: 0.96 };
          }
        }
        return { model: 'jev-1.14.0-mock', answers };
      }
      return responder(questions, state);
    }
  };

  const pre = analyzePatientEncounter({ evidences: ['E_201'], absentEvidences: ['E_91'], age: 40, sex: 'F' });
  const { normalizedFeatures: _omitted, ...strippedPre } = pre;

  // 1a. Explicit evidences ['E_91'] overrides prior telemetry absent E_91 (with normalizedFeatures)
  const overridePresentWithNorm = await classifySymptomsWithTypeSafe(
    { ...pre, evidences: ['E_91'] },
    { client: mockClient, narrative: 'diaphoresis' }
  );
  assert.ok(overridePresentWithNorm.telemetry.normalizedFeatures.baseCodes.includes('E_201'));
  assert.ok(overridePresentWithNorm.telemetry.normalizedFeatures.baseCodes.includes('E_91'));
  assert.ok(overridePresentWithNorm.telemetry.normalizedFeatures.baseCodes.includes('E_50'));
  assert.equal(overridePresentWithNorm.telemetry.normalizedFeatures.absentCodes.includes('E_91'), false);

  // 1b. Explicit evidences ['E_91'] overrides prior telemetry absent E_91 (evidenceSummary-only fallback)
  const overridePresentSummaryOnly = await classifySymptomsWithTypeSafe(
    { ...strippedPre, evidences: ['E_91'] },
    { client: mockClient, narrative: 'diaphoresis' }
  );
  assert.ok(overridePresentSummaryOnly.telemetry.normalizedFeatures.baseCodes.includes('E_201'));
  assert.ok(overridePresentSummaryOnly.telemetry.normalizedFeatures.baseCodes.includes('E_91'));
  assert.ok(overridePresentSummaryOnly.telemetry.normalizedFeatures.baseCodes.includes('E_50'));
  assert.equal(overridePresentSummaryOnly.telemetry.normalizedFeatures.absentCodes.includes('E_91'), false);

  // 2a. Explicit absentEvidences ['E_201'] overrides prior telemetry present E_201 (with normalizedFeatures)
  const overrideAbsentWithNorm = await classifySymptomsWithTypeSafe(
    { ...pre, absentEvidences: ['E_201'] },
    { client: mockClient, narrative: 'diaphoresis' }
  );
  assert.equal(overrideAbsentWithNorm.telemetry.normalizedFeatures.baseCodes.includes('E_201'), false);
  assert.ok(overrideAbsentWithNorm.telemetry.normalizedFeatures.absentCodes.includes('E_201'));
  assert.ok(overrideAbsentWithNorm.telemetry.normalizedFeatures.absentCodes.includes('E_91'));
  assert.ok(overrideAbsentWithNorm.telemetry.normalizedFeatures.baseCodes.includes('E_50'));

  // 2b. Explicit absentEvidences ['E_201'] overrides prior telemetry present E_201 (evidenceSummary-only fallback)
  const overrideAbsentSummaryOnly = await classifySymptomsWithTypeSafe(
    { ...strippedPre, absentEvidences: ['E_201'] },
    { client: mockClient, narrative: 'diaphoresis' }
  );
  assert.equal(overrideAbsentSummaryOnly.telemetry.normalizedFeatures.baseCodes.includes('E_201'), false);
  assert.ok(overrideAbsentSummaryOnly.telemetry.normalizedFeatures.absentCodes.includes('E_201'));
  assert.ok(overrideAbsentSummaryOnly.telemetry.normalizedFeatures.absentCodes.includes('E_91'));
  assert.ok(overrideAbsentSummaryOnly.telemetry.normalizedFeatures.baseCodes.includes('E_50'));

  // 3. Explicit qmrOnly + options.extractedFindings and both-explicit conflict (absentEvidences wins)
  const qmrOverrideRes = await classifySymptomsWithTypeSafe(
    { ...pre, evidences: ['E_91'] },
    { qmrOnly: true, extractedFindings: { present: [{ code: 'E_50' }], absent: [], antecedents: [] } }
  );
  assert.ok(qmrOverrideRes.telemetry.normalizedFeatures.baseCodes.includes('E_201'));
  assert.ok(qmrOverrideRes.telemetry.normalizedFeatures.baseCodes.includes('E_91'));
  assert.equal(qmrOverrideRes.telemetry.normalizedFeatures.absentCodes.includes('E_91'), false);

  const conflictAbsentWins = await classifySymptomsWithTypeSafe(
    { ...pre, evidences: ['E_91'], absentEvidences: ['E_91'] },
    { qmrOnly: true }
  );
  assert.equal(conflictAbsentWins.telemetry.normalizedFeatures.baseCodes.includes('E_91'), false);
  assert.ok(conflictAbsentWins.telemetry.normalizedFeatures.absentCodes.includes('E_91'));
});

test('Regression: explicit dataType C valued overrides supersede stale prior values while dataType M remains additive', async () => {
  // 1. Chest-pain encounter with E_56_@_9 (high) overridden by E_56_@_2 (low), with & without normalizedFeatures
  const preChest = analyzePatientEncounter({
    evidences: ['E_53', 'E_55_@_V_101', 'E_56_@_9', 'E_58_@_5'],
    absentEvidences: ['E_91'],
    age: 55,
    sex: 'M'
  });
  const expectedChest = analyzePatientEncounter({
    evidences: ['E_53', 'E_55_@_V_101', 'E_56_@_2', 'E_58_@_5'],
    absentEvidences: ['E_91'],
    age: 55,
    sex: 'M'
  });
  assert.equal(expectedChest.differentialShortlist[0].id, 'acute_pulmonary_edema');

  const { normalizedFeatures: _omitChestNorm, ...strippedChest } = preChest;
  for (const input of [
    { ...preChest, evidences: ['E_56_@_2'] },
    { ...strippedChest, evidences: ['E_56_@_2'] }
  ]) {
    const res = await classifySymptomsWithTypeSafe(input, { qmrOnly: true });
    assert.ok(res.telemetry.normalizedFeatures.featureTokens.includes('E_56_@_low'));
    assert.equal(res.telemetry.normalizedFeatures.featureTokens.includes('E_56_@_high'), false);
    const e56 = res.telemetry.evidenceSummary.topInformationContentFindings.find((f) => f.code === 'E_56');
    assert.deepEqual(e56?.details, ['low']);
    assert.equal(e56?.source, 'chart');
    assert.equal(res.telemetry.differentialShortlist[0].id, expectedChest.differentialShortlist[0].id);
  }

  // 2. Categorical dataType: 'C' override (both directions, with & without normalizedFeatures)
  const preRashYN = analyzePatientEncounter({
    evidences: ['E_129', 'E_135_@_V_12', 'E_130_@_V_157'],
    age: 30,
    sex: 'F'
  });
  const { normalizedFeatures: _omitRash1, ...strippedRashYN } = preRashYN;
  for (const input of [
    { ...preRashYN, evidences: ['E_135_@_V_10', 'E_130_@_V_138'] },
    { ...strippedRashYN, evidences: ['E_135_@_V_10', 'E_130_@_V_138'] }
  ]) {
    const res = await classifySymptomsWithTypeSafe(input, { qmrOnly: true });
    const findings = res.telemetry.evidenceSummary.topInformationContentFindings;
    assert.deepEqual(findings.find((f) => f.code === 'E_135')?.details, ['N']);
    assert.deepEqual(findings.find((f) => f.code === 'E_130')?.details, ['pale']);
  }

  const preRashNPale = analyzePatientEncounter({
    evidences: ['E_129', 'E_135_@_V_10', 'E_130_@_V_138'],
    age: 30,
    sex: 'F'
  });
  const { normalizedFeatures: _omitRash2, ...strippedRashNPale } = preRashNPale;
  for (const input of [
    { ...preRashNPale, evidences: ['E_135_@_V_12', 'E_130_@_V_157'] },
    { ...strippedRashNPale, evidences: ['E_135_@_V_12', 'E_130_@_V_157'] }
  ]) {
    const res = await classifySymptomsWithTypeSafe(input, { qmrOnly: true });
    const findings = res.telemetry.evidenceSummary.topInformationContentFindings;
    assert.deepEqual(findings.find((f) => f.code === 'E_135')?.details, ['Y']);
    assert.deepEqual(findings.find((f) => f.code === 'E_130')?.details, ['red']);
  }

  // 3. dataType: 'M' multi-value evidences remain additive
  const prePainSite = analyzePatientEncounter({
    evidences: ['E_53', 'E_55_@_V_84'],
    age: 45,
    sex: 'F'
  });
  const { normalizedFeatures: _omitPainNorm, ...strippedPainSite } = prePainSite;
  for (const input of [
    { ...prePainSite, evidences: ['E_55_@_V_170'] },
    { ...strippedPainSite, evidences: ['E_55_@_V_170'] }
  ]) {
    const res = await classifySymptomsWithTypeSafe(input, { qmrOnly: true });
    const e55 = res.telemetry.evidenceSummary.topInformationContentFindings.find((f) => f.code === 'E_55');
    assert.ok(e55?.details.includes('flank(R)'), `Expected flank(R) in ${JSON.stringify(e55?.details)}`);
    assert.ok(
      e55?.details.includes('posterior chest wall(R)'),
      `Expected posterior chest wall(R) in ${JSON.stringify(e55?.details)}`
    );
  }
});

test('Regression: E_204_@_V_10 ("no travel") supersedes prior E_204 travel and blocks extractedFindings E_204 injection', async () => {
  const preEbola = analyzePatientEncounter({
    evidences: ['E_91', 'E_50', 'E_144', 'E_204_@_V_1'],
    age: 35,
    sex: 'M'
  });
  const expectedDirect = analyzePatientEncounter({
    evidences: ['E_91', 'E_50', 'E_144', 'E_204_@_V_10'],
    age: 35,
    sex: 'M'
  });
  assert.equal(expectedDirect.differentialShortlist[0].id, 'urti');
  assert.deepEqual(
    expectedDirect.normalizedFeatures.featureTokens.filter((t) => t === 'E_204' || t.startsWith('E_204_@_')),
    []
  );

  const { normalizedFeatures: _omitEbolaNorm, ...strippedEbola } = preEbola;
  for (const input of [
    { ...preEbola, evidences: ['E_204_@_V_10'] },
    { ...strippedEbola, evidences: ['E_204_@_V_10'] },
    { ...preEbola, evidences: ['E_204_@_V_10'], extractedFindings: { present: ['E_204_@_V_1'], absent: [], antecedents: [] } }
  ]) {
    const res = await classifySymptomsWithTypeSafe(input, { qmrOnly: true });
    const tokens204 = res.telemetry.normalizedFeatures.featureTokens.filter(
      (t) => t === 'E_204' || t.startsWith('E_204_@_')
    );
    assert.deepEqual(tokens204, [], `Expected zero E_204 tokens, got ${JSON.stringify(tokens204)}`);
    assert.equal(res.telemetry.normalizedFeatures.baseCodes.includes('E_204'), false);
    assert.equal(res.telemetry.differentialShortlist[0].id, 'urti');
  }

  // Direct normalizePatientFeatures with E_204_@_V_10 blocks extractedFindings E_204_@_V_1
  const normBlocked = normalizePatientFeatures({
    evidences: ['E_91', 'E_204_@_V_10'],
    extractedFindings: { present: ['E_204_@_V_1'], absent: [], antecedents: [] }
  });
  assert.deepEqual(
    normBlocked.featureTokens.filter((t) => t === 'E_204' || t.startsWith('E_204_@_')),
    []
  );
  assert.equal(normBlocked.baseCodes.includes('E_204'), false);

  // Later explicit travel code in evidences after E_204_@_V_10 overrides the clearing
  const normReEnabled = normalizePatientFeatures({
    evidences: ['E_91', 'E_204_@_V_10', 'E_204_@_V_1']
  });
  assert.ok(normReEnabled.featureTokens.includes('E_204_@_V_1'));
});

test('Regression: dataType C collisions resolve cleanly across extractedFindings, telemetry, and repeated evidences', async () => {
  const preChest = analyzePatientEncounter({
    evidences: ['E_53', 'E_55_@_V_101', 'E_56_@_9', 'E_58_@_5'],
    absentEvidences: ['E_91'],
    age: 55,
    sex: 'M'
  });
  const { normalizedFeatures: _omitChestNorm, ...strippedChest } = preChest;

  // 1. extractedFindings updates stale telemetry dataType C value (with and without normalizedFeatures)
  for (const input of [
    { ...preChest, extractedFindings: { present: ['E_56_@_2'], absent: [], antecedents: [] } },
    { ...strippedChest, extractedFindings: { present: ['E_56_@_2'], absent: [], antecedents: [] } }
  ]) {
    const res = await classifySymptomsWithTypeSafe(input, { qmrOnly: true });
    assert.ok(res.telemetry.normalizedFeatures.featureTokens.includes('E_56_@_low'));
    assert.equal(res.telemetry.normalizedFeatures.featureTokens.includes('E_56_@_high'), false);
    assert.equal(res.telemetry.differentialShortlist[0].id, 'acute_pulmonary_edema');
  }

  // 2. Explicit clinician valued dataType C beats extractedFindings (never dual high+low)
  const clinicianWins = normalizePatientFeatures({
    evidences: ['E_53', 'E_56_@_9'],
    extractedFindings: { present: ['E_56_@_2'], absent: [], antecedents: [] }
  });
  assert.ok(clinicianWins.featureTokens.includes('E_56_@_high'));
  assert.equal(clinicianWins.featureTokens.includes('E_56_@_low'), false);

  // 3. Repeated dataType C values in evidences keep latest value only
  const latestWins = normalizePatientFeatures({
    evidences: ['E_53', 'E_56_@_9', 'E_56_@_2']
  });
  assert.ok(latestWins.featureTokens.includes('E_56_@_low'));
  assert.equal(latestWins.featureTokens.includes('E_56_@_high'), false);

  // 4. Bare clinician dataType C can still be enriched by extractedFindings, while dataType M stays additive
  const bareEnriched = normalizePatientFeatures({
    evidences: ['E_53', 'E_56', 'E_55_@_V_84'],
    extractedFindings: { present: ['E_56_@_2', 'E_55_@_V_170'], absent: [], antecedents: [] }
  });
  assert.ok(bareEnriched.featureTokens.includes('E_56_@_low'));
  assert.ok(bareEnriched.featureTokens.includes('E_55_@_V_84'));
  assert.ok(bareEnriched.featureTokens.includes('E_55_@_V_170'));
});

let cachedPostM3OnRequestPost = null;
async function getPostM3OnRequestPost() {
  if (cachedPostM3OnRequestPost) return cachedPostM3OnRequestPost;
  const postM3SymptomMatcherUrl = pathToFileURL(
    path.join(REPO_ROOT, 'public', 'symptom-matcher.js')
  ).href;
  if (typeof registerHooks === 'function') {
    registerHooks({
      resolve(specifier, context, nextResolve) {
        if (
          context.parentURL?.includes('postM3=1') &&
          specifier.endsWith('/public/ai/ddx/symptom-matcher.js')
        ) {
          return nextResolve(postM3SymptomMatcherUrl, context);
        }
        return nextResolve(specifier, context);
      }
    });
  } else {
    const loaderHookSource = `
      export async function resolve(specifier, context, nextResolve) {
        if (
          context.parentURL?.includes('postM3=1') &&
          specifier.endsWith('/public/ai/ddx/symptom-matcher.js')
        ) {
          return nextResolve(${JSON.stringify(postM3SymptomMatcherUrl)}, context);
        }
        return nextResolve(specifier, context);
      }
    `;
    register(`data:text/javascript;base64,${Buffer.from(loaderHookSource).toString('base64')}`);
  }
  const classifyUrl = pathToFileURL(
    path.resolve(REPO_ROOT, '..', 'h3manth-apps', 'functions', 'ai', 'ddx', 'api', 'classify.js')
  ).href;
  const mod = await import(`${classifyUrl}?postM3=1`);
  cachedPostM3OnRequestPost = mod.onRequestPost;
  return cachedPostM3OnRequestPost;
}

test('Regression: Cloudflare classify.js enforces E_204_@_V_10 superseding and dataType C collisions in both Pre-M3 and Post-M3 modes', async () => {
  const postM3OnRequestPost = await getPostM3OnRequestPost();

  const invoke = async (handler, body) => {
    const req = new Request('https://h3manth.com/ai/ddx/api/classify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const resp = await handler({ request: req, env: {} });
    assert.equal(resp.status, 200);
    return resp.json();
  };

  for (const [modeName, handler] of [
    ['Pre-M3', cloudOnRequestPost],
    ['Post-M3', postM3OnRequestPost]
  ]) {
    // 1. E_204_@_V_10 ("no travel") blocks extractedFindings E_204_@_V_1
    const travelBlocked = await invoke(handler, {
      age: 35,
      sex: 'M',
      qmrOnly: true,
      evidences: ['E_91', 'E_50', 'E_144', 'E_204_@_V_10'],
      extractedFindings: {
        present: [{ code: 'E_204_@_V_1', baseCode: 'E_204', source: 'jev_system_one' }],
        absent: [],
        antecedents: []
      }
    });
    const summary204 = [
      ...(travelBlocked.telemetry.evidenceSummary.topInformationContentFindings || []),
      ...(travelBlocked.telemetry.evidenceSummary.activeAntecedents || [])
    ].filter((f) => f.code === 'E_204');
    assert.deepEqual(summary204, [], `${modeName}: expected zero E_204 summary findings`);
    if (travelBlocked.telemetry.normalizedFeatures) {
      const tokens204 = travelBlocked.telemetry.normalizedFeatures.featureTokens.filter(
        (t) => t === 'E_204' || t.startsWith('E_204_@_')
      );
      assert.deepEqual(tokens204, [], `${modeName}: expected zero E_204 tokens, got ${JSON.stringify(tokens204)}`);
    }
    assert.equal(travelBlocked.telemetry.evidenceSummary.distinctBaseEvidences, 3, `${modeName}: expected 3 distinct bases`);
    assert.equal(travelBlocked.winner.id, 'urti', `${modeName}: expected urti winner`);

    // 2. Clinician dataType C valued E_56_@_9 beats extracted E_56_@_2 (no dual high+low)
    const chestRes = await invoke(handler, {
      age: 55,
      sex: 'M',
      qmrOnly: true,
      evidences: ['E_53', 'E_55_@_V_101', 'E_56_@_9', 'E_58_@_5'],
      absentEvidences: ['E_91'],
      extractedFindings: {
        present: [{ code: 'E_56_@_2', baseCode: 'E_56', source: 'jev_system_one' }],
        absent: [],
        antecedents: []
      }
    });
    const e56 = chestRes.telemetry.evidenceSummary.topInformationContentFindings.find((f) => f.code === 'E_56');
    assert.deepEqual(e56?.details, ['high'], `${modeName}: expected E_56 details ['high'], got ${JSON.stringify(e56?.details)}`);
    assert.equal(chestRes.winner.id, 'possible_nstemi_stemi', `${modeName}: expected possible_nstemi_stemi winner`);

    // 3. Repeated clinician dataType C (latest wins), categorical E_135 collision, and additive dataType M
    const multiChest = await invoke(handler, {
      age: 55,
      sex: 'M',
      qmrOnly: true,
      evidences: ['E_53', 'E_55_@_V_101', 'E_56_@_9', 'E_56_@_2', 'E_58_@_5'],
      absentEvidences: ['E_91'],
      extractedFindings: {
        present: [{ code: 'E_55_@_V_170', baseCode: 'E_55', source: 'jev_system_one' }],
        absent: [],
        antecedents: []
      }
    });
    const multiE56 = multiChest.telemetry.evidenceSummary.topInformationContentFindings.find((f) => f.code === 'E_56');
    const multiE55 = multiChest.telemetry.evidenceSummary.topInformationContentFindings.find((f) => f.code === 'E_55');
    assert.deepEqual(multiE56?.details, ['low'], `${modeName}: expected latest E_56_@_2 -> ['low']`);
    assert.ok(multiE55?.details.includes('upper chest'), `${modeName}: expected E_55 additive upper chest`);
    assert.ok(multiE55?.details.includes('posterior chest wall(R)'), `${modeName}: expected E_55 additive posterior chest wall(R)`);

    // 4. Bare clinician E_56 enriched by extractedFindings E_56_@_2 (and latest wins inside extractedFindings)
    const bareEnrichedCloud = await invoke(handler, {
      age: 55,
      sex: 'M',
      qmrOnly: true,
      evidences: ['E_53', 'E_55_@_V_101', 'E_56', 'E_58_@_5'],
      absentEvidences: ['E_91'],
      extractedFindings: {
        present: [
          { code: 'E_56_@_9', baseCode: 'E_56', source: 'jev_system_one' },
          { code: 'E_56_@_2', baseCode: 'E_56', source: 'jev_system_one' }
        ],
        absent: [],
        antecedents: []
      }
    });
    const enrichedE56 = bareEnrichedCloud.telemetry.evidenceSummary.topInformationContentFindings.find((f) => f.code === 'E_56');
    assert.deepEqual(enrichedE56?.details, ['low'], `${modeName}: expected bare E_56 enriched to ['low'] only`);

    const rashCat = await invoke(handler, {
      age: 30,
      sex: 'F',
      qmrOnly: true,
      evidences: ['E_129', 'E_135_@_V_12', 'E_130_@_V_157', 'E_91'],
      extractedFindings: {
        present: [{ code: 'E_135_@_V_10', baseCode: 'E_135', source: 'jev_system_one' }],
        absent: [],
        antecedents: []
      }
    });
    const e135 = rashCat.telemetry.evidenceSummary.topInformationContentFindings.find((f) => f.code === 'E_135');
    assert.deepEqual(e135?.details, ['Y'], `${modeName}: expected clinician E_135 ['Y'] only`);
  }
});

test('Regression: contradictory E_204_@_V_10 + E_204_@_V_1 inside extractedFindings keeps E_204 cleared across normalizePatientFeatures, classifySymptomsWithTypeSafe, and classify.js', async () => {
  const preEbola = analyzePatientEncounter({
    evidences: ['E_91', 'E_50', 'E_144', 'E_204_@_V_1'],
    age: 35,
    sex: 'M'
  });

  const contradictoryExtracted = {
    present: ['E_204_@_V_10', 'E_204_@_V_1'],
    absent: [],
    antecedents: []
  };

  // 1. normalizePatientFeatures
  const norm = normalizePatientFeatures({
    evidences: ['E_91', 'E_50', 'E_144'],
    extractedFindings: contradictoryExtracted
  });
  assert.deepEqual(
    norm.featureTokens.filter((t) => t === 'E_204' || t.startsWith('E_204_@_')),
    []
  );

  // 2. classifySymptomsWithTypeSafe over preEbola telemetry (with and without normalizedFeatures)
  const { normalizedFeatures: _omit, ...strippedPreEbola } = preEbola;
  for (const input of [
    { ...preEbola, extractedFindings: contradictoryExtracted },
    { ...strippedPreEbola, extractedFindings: contradictoryExtracted }
  ]) {
    const res = await classifySymptomsWithTypeSafe(input, { qmrOnly: true });
    assert.deepEqual(
      res.telemetry.normalizedFeatures.featureTokens.filter((t) => t === 'E_204' || t.startsWith('E_204_@_')),
      []
    );
    assert.equal(res.telemetry.differentialShortlist[0].id, 'urti');
  }

  // 3. classify.js (Pre-M3 and Post-M3)
  const postM3OnRequestPost = await getPostM3OnRequestPost();
  for (const handler of [cloudOnRequestPost, postM3OnRequestPost]) {
    const req = new Request('https://h3manth.com/ai/ddx/api/classify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        age: 35,
        sex: 'M',
        qmrOnly: true,
        evidences: ['E_91', 'E_50', 'E_144'],
        extractedFindings: contradictoryExtracted
      })
    });
    const resp = await handler({ request: req, env: {} });
    assert.equal(resp.status, 200);
    const json = await resp.json();
    const summary204 = [
      ...(json.telemetry.evidenceSummary.topInformationContentFindings || []),
      ...(json.telemetry.evidenceSummary.activeAntecedents || [])
    ].filter((f) => f.code === 'E_204');
    assert.deepEqual(summary204, []);
    if (json.telemetry.normalizedFeatures) {
      assert.deepEqual(
        json.telemetry.normalizedFeatures.featureTokens.filter((t) => t === 'E_204' || t.startsWith('E_204_@_')),
        []
      );
    }
    assert.equal(json.telemetry.evidenceSummary.distinctBaseEvidences, 3);
    assert.equal(json.winner.id, 'urti');
  }
});

test('F5: resolveClinicalOrderSet covers all 49 DDXPlus pathologies with strict safety boundaries', () => {
  const VALID_SYSTEM_ONE_PATHWAYS = new Set([
    'ecg_troponin_cath',
    'ctpa_chest_imaging',
    'airway_laryngoscopy_abg',
    'neuro_emg_lp_head_ct',
    'gi_endoscopy_contrast_ct',
    'targeted_serology_cbc_outpatient'
  ]);
  const baseCdrs = {
    hasCriticalRedFlag: false,
    redFlags: [],
    heartPathway: { score: 0 },
    wellsPe: { score: 0 },
    curb65: { score: 0 }
  };

  for (const cond of CONDITIONS_CATALOG) {
    const orderSet = resolveClinicalOrderSet({
      winner: cond,
      cdrs: baseCdrs,
      esiLevel: cond.ddxSeverity
    });
    assert.ok(orderSet.workupPathway, `Missing workupPathway for ${cond.id}`);
    assert.ok(
      VALID_SYSTEM_ONE_PATHWAYS.has(orderSet.systemOnePathway),
      `Invalid systemOnePathway ${orderSet.systemOnePathway} for ${cond.id}`
    );
    assert.ok(orderSet.orderSetTitle && orderSet.title === orderSet.orderSetTitle, `Missing title for ${cond.id}`);
    assert.ok(orderSet.disposition, `Missing disposition for ${cond.id}`);
    assert.ok(Array.isArray(orderSet.diagnosticWorkup) && orderSet.diagnosticWorkup.length > 0, `Missing diagnosticWorkup for ${cond.id}`);
    assert.ok(Array.isArray(orderSet.therapeutics), `Missing therapeutics array for ${cond.id}`);
    assert.ok(Array.isArray(orderSet.returnPrecautions) && orderSet.returnPrecautions.length > 0, `Missing returnPrecautions for ${cond.id}`);
    assert.ok(Array.isArray(orderSet.orders) && orderSet.orders.length > 0, `Missing orders for ${cond.id}`);
    assert.ok(CLINICAL_ORDER_SETS[orderSet.workupPathway], `CLINICAL_ORDER_SETS missing ${orderSet.workupPathway}`);

    if (cond.id !== 'anaphylaxis') {
      assert.equal(
        /IM Epinephrine/i.test(orderSet.orders.join(' ')),
        false,
        `Non-anaphylaxis condition ${cond.id} must NOT emit IM Epinephrine`
      );
    }
  }

  // Benign ENT conditions must never emit Epinephrine, laryngoscopy, or ABG
  const benignEnt = [
    'urti',
    'viral_pharyngitis',
    'acute_otitis_media',
    'acute_laryngitis',
    'allergic_sinusitis',
    'acute_rhinosinusitis',
    'chronic_rhinosinusitis'
  ];
  for (const id of benignEnt) {
    const cond = CONDITIONS_CATALOG.find((c) => c.id === id);
    const os = resolveClinicalOrderSet({ winner: cond, cdrs: baseCdrs, esiLevel: cond.ddxSeverity });
    assert.equal(os.urgentOrders.length, 0, `${id} must have 0 urgentOrders`);
    const fullText = [...os.orders, ...os.contraindicatedOrAvoid, ...os.returnPrecautions].join(' ');
    assert.doesNotMatch(fullText, /IM Epinephrine|Epinephrine|laryngoscopy|airway cart|\bABG\b/i, `${id} leaked forbidden airway/epi substring`);
  }

  // Stridor (E_194) escalates benign ENT to airway stabilization
  const urtiCond = CONDITIONS_CATALOG.find((c) => c.id === 'urti');
  const escalated = resolveClinicalOrderSet({
    winner: urtiCond,
    cdrs: { ...baseCdrs, hasCriticalRedFlag: true, redFlags: ['Inspiratory stridor (acute upper airway obstruction risk)'] },
    esiLevel: 2,
    evidences: ['E_97', 'E_194']
  });
  assert.match(escalated.orders.join(' '), /laryngoscopy|ENT|airway/i);

  // Specific pathology safety & clinical accuracy checks
  const rib = resolveClinicalOrderSet({
    winner: CONDITIONS_CATALOG.find((c) => c.id === 'spontaneous_rib_fracture'),
    cdrs: baseCdrs,
    esiLevel: 3
  });
  assert.doesNotMatch([...rib.orders, ...rib.contraindicatedOrAvoid].join(' '), /Gastrografin|Upper Endoscopy|\bEGD\b/i);

  const panic = resolveClinicalOrderSet({
    winner: CONDITIONS_CATALOG.find((c) => c.id === 'panic_attack'),
    cdrs: baseCdrs,
    esiLevel: 5
  });
  assert.doesNotMatch(
    [...panic.orders, ...panic.contraindicatedOrAvoid].join(' '),
    /Lumbar Puncture|\bEMG\b|Forced Vital Capacity|IM Epinephrine|CT Pulmonary Angiography/i
  );

  const ebola = resolveClinicalOrderSet({
    winner: CONDITIONS_CATALOG.find((c) => c.id === 'ebola'),
    cdrs: baseCdrs,
    esiLevel: 1
  });
  assert.match(`${ebola.disposition} ${ebola.orders.join(' ')}`, /VHF Isolation|Filovirus|Public Health/i);

  const ape = resolveClinicalOrderSet({
    winner: CONDITIONS_CATALOG.find((c) => c.id === 'acute_pulmonary_edema'),
    cdrs: baseCdrs,
    esiLevel: 1
  });
  assert.match(ape.orders.join(' '), /Furosemide|BiPAP|BNP|CXR/i);

  const peri = resolveClinicalOrderSet({
    winner: CONDITIONS_CATALOG.find((c) => c.id === 'pericarditis'),
    cdrs: baseCdrs,
    esiLevel: 4
  });
  assert.match(peri.orders.join(' '), /Colchicine|NSAID|ECG|POCUS/i);

  const asthma = resolveClinicalOrderSet({
    winner: CONDITIONS_CATALOG.find((c) => c.id === 'bronchospasm_acute_asthma_exacerbation'),
    cdrs: baseCdrs,
    esiLevel: 3
  });
  assert.match(asthma.orders.join(' '), /Albuterol|SABA|Prednisone|corticosteroid/i);
});

test('F6: nextBestQuestions enforces parent gating and exposes M/C choices metadata', () => {
  // 1. URTI & R1 (no E_129) must return zero rash children E_130..E_136
  const urtiTel = analyzePatientEncounter({ age: 26, sex: 'F', evidences: ['E_181', 'E_97', 'E_201'] });
  assert.equal(
    urtiTel.activeInquiry.nextBestQuestions.some((q) => /^E_13[0-6]$/.test(q.code)),
    false,
    'URTI without E_129 must not ask E_130..E_136'
  );

  const r1Tel = analyzePatientEncounter({
    age: 44,
    sex: 'F',
    evidences: ['E_201', 'E_53', 'E_55_@_V_84', 'E_55_@_V_170', 'E_55_@_V_187']
  });
  assert.equal(
    r1Tel.activeInquiry.nextBestQuestions.some((q) => /^E_13[0-6]$/.test(q.code)),
    false,
    'R1 without E_129 must not ask E_130..E_136'
  );

  // 2. Denied parents block all corresponding child questions
  const deniedRash = analyzePatientEncounter({
    age: 29,
    sex: 'M',
    evidences: ['E_42', 'E_151'],
    absentEvidences: ['E_129']
  });
  assert.equal(deniedRash.activeInquiry.nextBestQuestions.some((q) => /^E_13[0-6]$/.test(q.code)), false);

  const deniedPain = analyzePatientEncounter({
    age: 45,
    sex: 'F',
    evidences: ['E_201', 'E_91'],
    absentEvidences: ['E_53']
  });
  assert.equal(deniedPain.activeInquiry.nextBestQuestions.some((q) => /^E_5[46789]$/.test(q.code)), false);

  const deniedEdema = analyzePatientEncounter({
    age: 50,
    sex: 'F',
    evidences: ['E_66', 'E_155'],
    absentEvidences: ['E_151']
  });
  assert.equal(deniedEdema.activeInquiry.nextBestQuestions.some((q) => q.code === 'E_152'), false);

  // 3. Present parent unlocks M/C children with choices metadata
  const rashPresent = analyzePatientEncounter({ age: 30, sex: 'F', evidences: ['E_129', 'E_91'] });
  const rashQs = rashPresent.activeInquiry.nextBestQuestions;
  const rashChild = rashQs.find((q) => /^E_13[0-6]$/.test(q.code));
  assert.ok(rashChild, 'Present E_129 should unlock rash child question');
  assert.ok(Array.isArray(rashChild.choices) && rashChild.choices.length >= 2, 'Rash child should expose choices');

  const painPresent = analyzePatientEncounter({ age: 58, sex: 'M', evidences: ['E_53', 'E_14'] });
  const painChild = painPresent.activeInquiry.nextBestQuestions.find((q) => /^E_5[46789]$/.test(q.code));
  assert.ok(painChild, 'Present E_53 should unlock pain child question (E_54/E_57/E_56..59)');
  assert.ok(Array.isArray(painChild.choices) && painChild.choices.length >= 2, 'Pain child should expose choices');
});

test('F6: Smooth completeness curve preserves 60/60 eval parity and avoids step discontinuity at 7->8 evidences', () => {
  const evalCases = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'bench', 'ddxplus-eval-cases.json'), 'utf8'));
  let top1 = 0;
  let emTotal = 0;
  let emHits = 0;
  for (const c of evalCases) {
    const res = analyzePatientEncounter({ evidences: c.evidences, age: c.age, sex: c.sex, completeness: 1.0 });
    if (res.differentialShortlist[0].id === c.groundTruthId) top1 += 1;
    if (c.ddxSeverity <= 2) {
      emTotal += 1;
      if (res.differentialShortlist[0].id === c.groundTruthId) emHits += 1;
    }
  }
  assert.equal(top1, 60, `Expected 60/60 Top-1 on DDXPlus eval, got ${top1}/60`);
  assert.equal(emHits, emTotal, `Expected 17/17 emergency recall, got ${emHits}/${emTotal}`);

  // Smooth progression across completeness 0.74 -> 0.75 (previously a discontinuous step cliff)
  const pnaPreset = DDXPLUS_KB.featuredPresets.find((p) => p.groundTruthId === 'pneumonia');
  const normPna = normalizePatientFeatures({ evidences: pnaPreset.evidences.slice(0, 5), age: pnaPreset.age, sex: pnaPreset.sex });
  const at74 = scoreAllPathologies(normPna, { completeness: 0.74 });
  const at75 = scoreAllPathologies(normPna, { completeness: 0.75 });
  const pna74 = at74.rankedByQmr.find((c) => c.id === 'pneumonia').logQmr;
  const pna75 = at75.rankedByQmr.find((c) => c.id === 'pneumonia').logQmr;
  assert.ok(Math.abs(pna75 - pna74) < 3.0, `Expected smooth logQmr transition across 0.74->0.75 (delta=${Math.abs(pna75 - pna74)})`);
});

test('F6: CDR chest-pain localization expansion and Wells PE facial angioedema guard', () => {
  // Left/right side and posterior chest wall trigger HEART chest-pain criterion
  const latChest = evaluateClinicalDecisionRules(
    normalizePatientFeatures({ age: 58, sex: 'M', evidences: ['E_53', 'E_55_@_V_56', 'E_104'] })
  );
  assert.ok(latChest.heartPathway.score >= 3, `Expected HEART >= 3 for 58yo HTN + V_56 chest pain, got ${latChest.heartPathway.score}`);

  // Isolated V_170 in 44yo stays LOW_RISK (score 1) and does not escalate ESI
  const r1Cdrs = evaluateClinicalDecisionRules(
    normalizePatientFeatures({ age: 44, sex: 'F', evidences: ['E_53', 'E_55_@_V_170', 'E_201'] })
  );
  assert.equal(r1Cdrs.heartPathway.score, 1);
  assert.equal(r1Cdrs.heartPathway.tier, 'LOW_RISK');

  // Anaphylaxis with facial/lip swelling must NOT trigger Wells PE +3.0
  const anaPreset = DDXPLUS_KB.featuredPresets.find((p) => p.groundTruthId === 'anaphylaxis');
  const anaTel = analyzePatientEncounter({ evidences: anaPreset.evidences, age: anaPreset.age, sex: anaPreset.sex });
  assert.equal(anaTel.clinicalDecisionRules.wellsPe.score, 0);
  assert.equal(anaTel.clinicalDecisionRules.wellsPe.tier, 'PE_UNLIKELY');

  // True calf swelling (V_119) DOES trigger Wells PE +3.0
  const dvtCdrs = evaluateClinicalDecisionRules(
    normalizePatientFeatures({ age: 52, sex: 'F', evidences: ['E_151', 'E_152_@_V_119', 'E_66'] })
  );
  assert.ok(dvtCdrs.wellsPe.score >= 3.0);
});

test('F5/F6/F7: Cloud Pass-1 child gating, mergeOpenJevEvaluation ESI/orderSet sync, and server.mjs COOP/COEP + narrative', async () => {
  // 1. Cloud Pass-1 child gating strips orphan children in both src/classifier.js and classify.js
  const orphanResponder = (questions, state) => {
    const keys = Object.keys(questions || {});
    if (keys.includes('primary_diagnosis')) {
      return createMockSystemOneResponder()(questions, state);
    }
    const answers = {};
    for (const k of keys) {
      if (k === 'E_201' || k === 'E_133' || k === 'E_130' || k === 'E_152' || k === 'E_54' || k === 'E_56') {
        answers[k] = { type: 'choice', choice: 'present', probabilities: { present: 0.92, absent: 0.04, not_mentioned: 0.04 }, confidence: 0.92 };
      } else {
        answers[k] = { type: 'choice', choice: 'not_mentioned', probabilities: { present: 0.02, absent: 0.02, not_mentioned: 0.96 }, confidence: 0.96 };
      }
    }
    return { model: 'jev-1.14.0-mock', answers };
  };

  const mockClient = {
    async systemOne({ state, questions }) {
      return orphanResponder(questions, state);
    }
  };
  const extractedSrc = await extractClinicalFindingsWithTypeSafe(mockClient, { narrative: 'mild dry cough', age: 30, sex: 'F' });
  const srcCodes = extractedSrc.present.map((p) => p.code);
  assert.ok(srcCodes.includes('E_201'));
  assert.equal(srcCodes.some((c) => /^E_13[0-6]$/.test(c) || c === 'E_152' || c === 'E_54' || c === 'E_56'), false);

  const origFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    return new Response(JSON.stringify(orphanResponder(body.questions, body.state)), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  };
  try {
    const extractedCloud = await extractClinicalFindingsWithSystemOne('ts_mock', { narrative: 'mild dry cough', age: 30, sex: 'F' });
    const cloudCodes = extractedCloud.present.map((p) => p.code);
    assert.ok(cloudCodes.includes('E_201'));
    assert.equal(cloudCodes.some((c) => /^E_13[0-6]$/.test(c) || c === 'E_152' || c === 'E_54' || c === 'E_56'), false);
  } finally {
    globalThis.fetch = origFetch;
  }

  // 2. mergeOpenJevEvaluation updates ESI, workupPathway, and orderSet when winner shifts from benign ENT -> epiglottitis
  const baseUrti = browserEngine.classifyInBrowserQmr(
    { evidences: ['E_97', 'E_65'], age: 28, sex: 'F' },
    { caseId: 'shift-test', narrative: 'sore throat and painful swallowing' }
  );
  assert.ok(baseUrti.routing.esiLevel >= 3);
  assert.ok(baseUrti.rankedCandidates.some((c) => c.id === 'epiglottitis'), 'Expected epiglottitis in candidate shortlist');
  const jevProbs = {};
  for (const c of baseUrti.rankedCandidates) {
    jevProbs[c.id] = c.id === 'epiglottitis' ? 0.96 : 0.002;
  }

  const shiftedToEpi = browserEngine.mergeOpenJevEvaluation(baseUrti, {
    model: 'openjev/minicpm5-2b',
    modelId: 'minicpm5-2b',
    latencyMs: 300,
    primary_diagnosis: { type: 'choice', choice: 'epiglottitis', confidence: 0.94, probabilities: jevProbs },
    organ_system: { type: 'choice', choice: 'ent_upper_airway', confidence: 0.95, probabilities: { ent_upper_airway: 0.95 } },
    esi_triage_tier: { type: 'choice', choice: 'esi_2_emergent', confidence: 0.9, probabilities: { esi_2_emergent: 0.9 } },
    diagnostic_workup_pathway: { type: 'choice', choice: 'airway_laryngoscopy_abg', confidence: 0.9, probabilities: { airway_laryngoscopy_abg: 0.9 } },
    red_flag_emergency_present: { type: 'noul', noul: 0.92 }
  });
  assert.equal(shiftedToEpi.winner.id, 'epiglottitis');
  assert.equal(shiftedToEpi.routing.esiLevel, 2);
  assert.equal(shiftedToEpi.routing.workupPathway, 'epiglottitis_airway_emergency');
  assert.match(shiftedToEpi.orderSet.orders.join(' '), /nasolaryngoscopy|ENT/i);

  // 3. server.mjs emits COOP/COEP headers and minicpm5-2b metadata
  const srv = createAppServer();
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  try {
    const port = srv.address().port;
    const catResp = await fetch(`http://127.0.0.1:${port}/api/catalog`);
    assert.equal(catResp.headers.get('cross-origin-opener-policy'), 'same-origin');
    assert.equal(catResp.headers.get('cross-origin-embedder-policy'), 'credentialless');
    const catJson = await catResp.json();
    assert.equal(catJson.engine.inBrowserDefault, 'openjev:qwen3-0.6b');

    const clsResp = await fetch(`http://127.0.0.1:${port}/api/classify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ age: 26, sex: 'F', qmrOnly: true, evidences: ['E_181', 'E_97', 'E_201'] })
    });
    assert.equal(clsResp.status, 200);
    const clsJson = await clsResp.json();
    assert.ok(clsJson.routing.esiLevel >= 4);
    assert.doesNotMatch(clsJson.orderSet.orders.join(' '), /IM Epinephrine|Epinephrine|laryngoscopy|\bABG\b/i);
  } finally {
    await new Promise((resolve) => srv.close(resolve));
  }
});

test('F6 Regression: nextBestQuestions excludes V_11 ("NA") and V_123 ("nowhere") from M and C choices across pain, rash, and edema', () => {
  const scenarios = [
    { age: 52, sex: 'F', evidences: ['E_151', 'E_42', 'E_66'] },
    { age: 29, sex: 'M', evidences: ['E_129', 'E_91'] },
    { age: 58, sex: 'M', evidences: ['E_53', 'E_14'] },
    { age: 44, sex: 'F', evidences: ['E_53', 'E_201'] }
  ];

  for (const sc of scenarios) {
    const tel = analyzePatientEncounter(sc);
    for (const q of tel.activeInquiry.nextBestQuestions) {
      const vCodes = (q.choices || []).map((ch) => ch.vCode);
      assert.equal(
        vCodes.includes('V_11'),
        false,
        `Question ${q.code} leaked V_11 ("NA") in choices: ${JSON.stringify(vCodes)}`
      );
      assert.equal(
        vCodes.includes('V_123'),
        false,
        `Question ${q.code} leaked V_123 ("nowhere") in choices: ${JSON.stringify(vCodes)}`
      );
    }
  }
});

test('F6/F7 Regression: parent-denial gating blocks all pain (E_54..E_59), rash (E_130..E_136), and edema (E_152) children', async () => {
  // 1. nextBestQuestions blocks all children when parent is denied
  const painDenied = analyzePatientEncounter({
    age: 45,
    sex: 'M',
    evidences: ['E_14', 'E_201'],
    absentEvidences: ['E_53']
  });
  assert.equal(
    painDenied.activeInquiry.nextBestQuestions.some((q) => /^E_5[4-9]$/.test(q.code)),
    false,
    'Denied E_53 must block E_54..E_59'
  );

  const rashDenied = analyzePatientEncounter({
    age: 30,
    sex: 'F',
    evidences: ['E_91', 'E_42'],
    absentEvidences: ['E_129']
  });
  assert.equal(
    rashDenied.activeInquiry.nextBestQuestions.some((q) => /^E_13[0-6]$/.test(q.code)),
    false,
    'Denied E_129 must block E_130..E_136'
  );

  const edemaDenied = analyzePatientEncounter({
    age: 55,
    sex: 'F',
    evidences: ['E_66', 'E_155'],
    absentEvidences: ['E_151']
  });
  assert.equal(
    edemaDenied.activeInquiry.nextBestQuestions.some((q) => q.code === 'E_152'),
    false,
    'Denied E_151 must block E_152'
  );

  // 2. Cloud Pass-1 extraction strips all leaked children when parents are absent or denied
  const leakyClient = {
    async systemOne({ questions }) {
      const answers = {};
      for (const k of Object.keys(questions || {})) {
        if (k === 'E_53') {
          answers[k] = { type: 'choice', choice: 'absent', probabilities: { present: 0.02, absent: 0.94, not_mentioned: 0.04 }, confidence: 0.94 };
        } else if (/^E_5[4-9]$/.test(k) || /^E_13[0-6]$/.test(k) || k === 'E_152' || k === 'E_201') {
          answers[k] = { type: 'choice', choice: 'present', probabilities: { present: 0.91, absent: 0.04, not_mentioned: 0.05 }, confidence: 0.91 };
        } else {
          answers[k] = { type: 'choice', choice: 'not_mentioned', probabilities: { present: 0.02, absent: 0.02, not_mentioned: 0.96 }, confidence: 0.96 };
        }
      }
      return { model: 'jev-1.14.0-mock', answers };
    }
  };
  const extracted = await extractClinicalFindingsWithTypeSafe(leakyClient, {
    narrative: 'cough, denies pain',
    age: 40,
    sex: 'F'
  });
  const presentCodes = extracted.present.map((p) => p.code);
  assert.ok(presentCodes.includes('E_201'));
  assert.equal(
    presentCodes.some((c) => /^E_5[4-9]$/.test(c) || /^E_13[0-6]$/.test(c) || c === 'E_152'),
    false,
    `Leaked child codes survived parent denial/absence: ${JSON.stringify(presentCodes)}`
  );
});

test('M2.5 Regression: PAIN_CHILD_BASES implies E_53 for E_56/E_58/E_59 and blocks orphan children when parent is denied', () => {
  // 1. E_56, E_58, E_59 in extractedFindings imply E_53 when E_53 is not denied
  for (const childToken of ['E_56_@_7', 'E_58_@_6', 'E_59_@_5']) {
    const norm = normalizePatientFeatures({
      evidences: ['E_201'],
      extractedFindings: {
        present: [{ code: childToken, baseCode: childToken.split('_@_')[0], source: 'system_one' }],
        absent: [],
        antecedents: []
      }
    });
    assert.ok(
      norm.baseCodes.includes('E_53'),
      `Expected ${childToken} to imply E_53, got baseCodes=${JSON.stringify(norm.baseCodes)}`
    );
    assert.ok(
      norm.baseCodes.includes(childToken.split('_@_')[0]),
      `Expected ${childToken} retained in baseCodes`
    );
  }

  // 2. Denied E_53 suppresses orphan E_54..E_59 from extractedFindings
  const deniedPain = normalizePatientFeatures({
    evidences: ['E_201'],
    absentEvidences: ['E_53'],
    extractedFindings: {
      present: ['E_54_@_V_161', 'E_55_@_V_101', 'E_56_@_8', 'E_57_@_V_106', 'E_58_@_6', 'E_59_@_4'],
      absent: [],
      antecedents: []
    }
  });
  assert.equal(
    deniedPain.featureTokens.some((t) => /^E_5[3-9](?:$|_@_)/.test(t)),
    false,
    `Expected denied E_53 to suppress E_54..E_59 tokens, got ${JSON.stringify(deniedPain.featureTokens)}`
  );

  // 3. Denied E_129 suppresses E_130..E_136 and denied E_151 suppresses E_152
  const deniedRashAndEdema = normalizePatientFeatures({
    evidences: ['E_91'],
    absentEvidences: ['E_129', 'E_151'],
    extractedFindings: {
      present: ['E_130_@_V_157', 'E_133_@_4', 'E_152_@_V_119'],
      absent: [],
      antecedents: []
    }
  });
  assert.equal(
    deniedRashAndEdema.featureTokens.some((t) => /^E_13[0-6](?:$|_@_)/.test(t) || /^E_152(?:$|_@_)/.test(t)),
    false,
    `Expected denied E_129/E_151 to suppress child tokens, got ${JSON.stringify(deniedRashAndEdema.featureTokens)}`
  );

  // 4. Direct evidences child overrides vs absentEvidences consistency (Finding 7)
  const directDeniedPain = normalizePatientFeatures({
    evidences: ['E_201', 'E_55_@_V_84', 'E_56_@_8'],
    absentEvidences: ['E_53']
  });
  assert.equal(
    directDeniedPain.baseCodes.some((c) => /^E_5[3-9]$/.test(c)),
    false,
    `Expected denied E_53 to suppress direct child evidences E_55/E_56, got ${JSON.stringify(directDeniedPain.baseCodes)}`
  );
  assert.ok(directDeniedPain.absentCodes.includes('E_53'));

  const directDeniedRashEdema = normalizePatientFeatures({
    evidences: ['E_130_@_V_157', 'E_152_@_V_119'],
    absentEvidences: ['E_129', 'E_151']
  });
  assert.equal(
    directDeniedRashEdema.baseCodes.some((c) => /^E_13[0-6]$/.test(c) || c === 'E_152'),
    false,
    `Expected denied E_129/E_151 to suppress direct child evidences, got ${JSON.stringify(directDeniedRashEdema.baseCodes)}`
  );

  const directImpliedParent = normalizePatientFeatures({
    evidences: ['E_55_@_V_84']
  });
  assert.ok(
    directImpliedParent.baseCodes.includes('E_53'),
    `Expected direct E_55_@_V_84 without denied E_53 to imply E_53, got ${JSON.stringify(directImpliedParent.baseCodes)}`
  );
  assert.ok(directImpliedParent.featureTokens.includes('E_55_@_V_84'));
});

test('M2.5 Iteration 2 Regression: openjev-worker helpers (pain retention, memo keys, age:0, dedupe, bounds, labelsFor)', () => {
  // Finding 1: selectStage3Candidates preserves E_53/E_55/E_57 even with >=12 scalar candidates
  const candMap = new Map();
  for (let i = 1; i <= 14; i += 1) {
    candMap.set(`E_${i}`, { code: `E_${i}`, baseCode: `E_${i}`, label: `Sym ${i}`, source: 'system_one' });
  }
  candMap.set('E_53', { code: 'E_53', baseCode: 'E_53', label: 'Pain', source: 'system_one' });
  candMap.set('E_55_@_V_84', { code: 'E_55_@_V_84', baseCode: 'E_55', label: 'flank(R)', source: 'system_one' });
  candMap.set('E_57_@_V_106', { code: 'E_57_@_V_106', baseCode: 'E_57', label: 'cheek(L)', source: 'system_one' });
  const selected = selectStage3Candidates(candMap, 12);
  assert.equal(selected.filter((x) => x.baseCode !== 'E_53' && x.baseCode !== 'E_55' && x.baseCode !== 'E_57').length, 12);
  assert.ok(selected.some((x) => x.code === 'E_53'));
  assert.ok(selected.some((x) => x.code === 'E_55_@_V_84'));
  assert.ok(selected.some((x) => x.code === 'E_57_@_V_106'));

  // Finding 3: normalizePatientAge preserves age 0 and memo keys never collide
  assert.equal(normalizePatientAge(0), 0);
  assert.equal(normalizePatientAge('0'), 0);
  assert.equal(normalizePatientAge(''), 45);
  assert.equal(normalizePatientAge(null), 45);
  assert.equal(normalizePatientAge(-3), 45);
  assert.notEqual(
    buildExtractMemoKey('minicpm5-2b', 0, 'F', 'fever and cough'),
    buildExtractMemoKey('minicpm5-2b', 45, 'F', 'fever and cough')
  );

  const head = 'A'.repeat(620);
  const tail = 'Z'.repeat(220);
  const k1 = buildEvalMemoKey({
    modelId: 'minicpm5-2b',
    rawVignette: `${head}MIDDLE_ONE_CHEST_PAIN${tail}`,
    dedupedVignette: `${head}MIDDLE_ONE_CHEST_PAIN${tail}`,
    compactState: 'same-truncated-state',
    candList: [{ id: 'c1', bayesianPosterior: 0.5 }],
    organSystems: { ent: 'ENT', resp: 'Respiratory' },
    questions: { q1: 'Q1' }
  });
  const k2 = buildEvalMemoKey({
    modelId: 'minicpm5-2b',
    rawVignette: `${head}MIDDLE_TWO_ANAPHYLAXIS${tail}`,
    dedupedVignette: `${head}MIDDLE_TWO_ANAPHYLAXIS${tail}`,
    compactState: 'same-truncated-state',
    candList: [{ id: 'c1', bayesianPosterior: 0.5 }],
    organSystems: { ent: 'ENT', resp: 'Respiratory' },
    questions: { q1: 'Q1' }
  });
  const k3 = buildEvalMemoKey({
    modelId: 'minicpm5-2b',
    rawVignette: `${head}MIDDLE_ONE_CHEST_PAIN${tail}`,
    dedupedVignette: `${head}MIDDLE_ONE_CHEST_PAIN${tail}`,
    compactState: 'same-truncated-state',
    candList: [{ id: 'c1', bayesianPosterior: 0.5 }],
    organSystems: { gi: 'GI', neuro: 'Neuro' },
    questions: { q1: 'Q1' }
  });
  assert.notEqual(k1, k2);
  assert.notEqual(k1, k3);

  // Finding 4: dedupeRepeatedSentences preserves No. 1/2, dedupes trailing '.', collapses '; ' run-ons, and boundNoteForContext caps length
  const numNote = 'Assessment item No. 1: chest pain. ' + 'Filler history item. '.repeat(50) + 'Assessment item No. 2: denies fever.';
  const dedupedNum = dedupeRepeatedSentences(numNote);
  assert.ok(dedupedNum.includes('Assessment item No. 2: denies fever.'), `Lost No. 2 in: ${dedupedNum}`);

  const trailNote = 'Patient has fever. ' + 'Filler symptom detail. '.repeat(50) + 'Patient has fever.';
  const dedupedTrail = dedupeRepeatedSentences(trailNote);
  assert.equal(dedupedTrail.endsWith('Patient has fever.'), false, `Trailing dot bypassed dedupe: ${dedupedTrail}`);

  const runOn = 'patient has severe cough; '.repeat(550);
  const dedupedRunOn = dedupeRepeatedSentences(runOn);
  assert.equal(dedupedRunOn, 'patient has severe cough');

  const uniqueLong = Array.from({ length: 800 }, (_, i) => `UniqueFinding${i}`).join(' ');
  const bounded = boundNoteForContext(uniqueLong, 3200);
  assert.ok(bounded.length <= 3200, `Expected <= 3200 chars, got ${bounded.length}`);
  assert.ok(bounded.includes('UniqueFinding0') && bounded.includes('UniqueFinding799'));

  // Finding 8: labelsFor enforces 0..20 range matching top_logprobs: 20
  assert.deepEqual(labelsFor(3), ['A', 'B', 'C']);
  assert.throws(() => labelsFor(21), /top_logprobs: 20/);
});

test('M2.5 Iteration 2 Regression: browser-harness correlation & selectPreset error/timeout enforcement', async () => {
  // Finding 6a: assertSystemOneExtractionEvents must NOT mask failed/missing latest requestId with prior extract_result
  const maskedEvents = [
    { dir: 'out', data: { type: 'extract_findings', requestId: 'extract-1' } },
    { dir: 'in', data: { type: 'extract_result', requestId: 'extract-1', extractionMethod: 'openjev_system_one' } },
    { dir: 'out', data: { type: 'extract_findings', requestId: 'extract-2' } },
    { dir: 'in', data: { type: 'error', requestId: 'extract-2', message: 'Simulated failure' } }
  ];
  assert.throws(
    () => assertSystemOneExtractionEvents(maskedEvents, 'Probe 3A'),
    /extract-2.*Simulated failure/
  );

  // Finding 6b: selectPreset throws immediately on worker error event
  const mockErrorPage = {
    async click() {},
    async waitForSelector() {},
    async waitForFunction() {},
    async waitForTimeout() {},
    async evaluate(fn, sinceIdx) {
      if (sinceIdx === undefined) return 0;
      return {
        sentEval: true,
        gotEval: false,
        workerErr: 'Simulated eval OOM',
        btnLabel: 'Evaluating...',
        mode: 'openjev:minicpm5-2b'
      };
    }
  };
  await assert.rejects(
    () => selectPreset(mockErrorPage, 'ddx-01-anaphylaxis', { waitForEval: true, timeoutMs: 200 }),
    /Simulated eval OOM/
  );

  // Finding 6c: selectPreset throws explicit timeout when openjev eval never settles
  const mockTimeoutPage = {
    async click() {},
    async waitForSelector() {},
    async waitForFunction() {},
    async waitForTimeout() {
      await new Promise((r) => setTimeout(r, 40));
    },
    async evaluate(fn, sinceIdx) {
      if (sinceIdx === undefined) return 0;
      return {
        sentEval: false,
        gotEval: false,
        workerErr: null,
        btnLabel: 'Queued...',
        mode: 'openjev:minicpm5-2b'
      };
    }
  };
  await assert.rejects(
    () => selectPreset(mockTimeoutPage, 'ddx-01-anaphylaxis', { waitForEval: true, timeoutMs: 90 }),
    /Timed out after 90ms/
  );
});

test(
  'Optional Live jev-latest System One extraction parity smoke test',
  { skip: process.env.RUN_LIVE_JEV_TESTS !== '1' },
  async () => {
    const res = await classifySymptomsWithTypeSafe({
      age: 45,
      sex: 'F',
      narrative: 'right side abdomen pain, back pain and cough'
    });
    assert.equal(res.engine.liveApi, true);
    assert.equal(res.extraction.method, 'jev_system_one');
    const allCodes = [
      ...(res.extractedFindings?.present || []).map((x) => x.code),
      ...(res.extractedFindings?.antecedents || []).map((x) => x.code)
    ];
    assert.ok(allCodes.includes('E_53'), `Expected E_53 in ${JSON.stringify(allCodes)}`);
    assert.ok(allCodes.includes('E_201'), `Expected E_201 in ${JSON.stringify(allCodes)}`);
    assert.ok(
      allCodes.some((c) => c.startsWith('E_55_@_')),
      `Expected E_55 anatomical site in ${JSON.stringify(allCodes)}`
    );
  }
);

test('M3 Regression: classify.js PAIN_CHILD_BASES (E_56/E_58/E_59) parent-denial gating, explicitPresent parent implication, and catalog.js parity', async () => {
  const postM3OnRequestPost = await getPostM3OnRequestPost();
  for (const [modeName, handler] of [
    ['Pre-M3', cloudOnRequestPost],
    ['Post-M3', postM3OnRequestPost]
  ]) {
    // 1. PAIN_CHILD_BASES (E_56, E_58, E_59) blocked when absentEvidences: ['E_53']
    const deniedPainResp = await handler({
      request: new Request('https://h3manth.com/ai/ddx/api/classify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          age: 45,
          sex: 'F',
          qmrOnly: true,
          evidences: ['E_201', 'E_56_@_8'],
          absentEvidences: ['E_53'],
          extractedFindings: {
            present: ['E_56_@_8', 'E_58_@_6', 'E_59_@_5'],
            absent: [],
            antecedents: []
          }
        })
      }),
      env: {}
    });
    assert.equal(deniedPainResp.status, 200);
    const deniedPainJson = await deniedPainResp.json();
    const presentSummaryCodes = (deniedPainJson.telemetry.evidenceSummary.topInformationContentFindings || []).map(
      (f) => f.code
    );
    assert.equal(
      presentSummaryCodes.some((c) => /^E_5[3-9]$/.test(c)),
      false,
      `${modeName}: denied E_53 must suppress E_54..E_59, got ${JSON.stringify(presentSummaryCodes)}`
    );
    assert.ok(
      (deniedPainJson.telemetry.evidenceSummary.absentFindings || []).some((f) => f.code === 'E_53'),
      `${modeName}: expected E_53 in absentFindings`
    );

    // 2. explicitPresent parent implication: E_55_@_V_84 implies E_53 and shields it from extractedFindings.absent: ['E_53']
    const impliedParentResp = await handler({
      request: new Request('https://h3manth.com/ai/ddx/api/classify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          age: 44,
          sex: 'F',
          qmrOnly: true,
          evidences: ['E_55_@_V_84', 'E_201'],
          extractedFindings: {
            present: [{ code: 'E_201', baseCode: 'E_201', source: 'jev_system_one' }],
            absent: [{ code: 'E_53', baseCode: 'E_53', source: 'jev_system_one' }],
            antecedents: []
          }
        })
      }),
      env: {}
    });
    assert.equal(impliedParentResp.status, 200);
    const impliedParentJson = await impliedParentResp.json();
    const impliedCodes = (impliedParentJson.telemetry.evidenceSummary.topInformationContentFindings || []).map(
      (f) => f.code
    );
    assert.ok(impliedCodes.includes('E_53'), `${modeName}: expected implied E_53 in ${JSON.stringify(impliedCodes)}`);
    assert.ok(impliedCodes.includes('E_55'), `${modeName}: expected E_55 in ${JSON.stringify(impliedCodes)}`);
    assert.equal(
      (impliedParentJson.telemetry.evidenceSummary.absentFindings || []).some((f) => f.code === 'E_53'),
      false,
      `${modeName}: implied E_53 must not be marked absent`
    );
  }

  // 3. catalog.js inBrowserDefault === 'openjev:qwen3-0.6b' & HEAD returns 200
  const catGetResp = await cloudCatalogGet({ env: {} });
  assert.equal(catGetResp.status, 200);
  const catJson = await catGetResp.json();
  assert.equal(catJson.engine.inBrowserDefault, 'openjev:qwen3-0.6b');
  assert.equal(catJson.conditions.length, 49);
  assert.equal(Object.keys(catJson.evidences).length, 223);

  const catHeadResp = await cloudCatalogHead({ env: {} });
  assert.equal(catHeadResp.status, 200);
});

test('M3 Regression: src/classifier.js reconstructStructuredEvidences clears stale E_53 denial on explicit E_55_@_V_84 and gates prior child tokens', async () => {
  // 1. Precomputed telemetry had denied E_53; clinician explicitly confirms E_55_@_V_84
  const priorDenied = analyzePatientEncounter({
    age: 44,
    sex: 'F',
    evidences: ['E_201'],
    absentEvidences: ['E_53']
  });
  assert.ok(priorDenied.normalizedFeatures.absentCodes.includes('E_53'));

  const clearedByChild = await classifySymptomsWithTypeSafe(
    {
      ...priorDenied,
      evidences: ['E_55_@_V_84', 'E_201']
    },
    { qmrOnly: true }
  );
  assert.equal(
    clearedByChild.telemetry.normalizedFeatures.absentCodes.includes('E_53'),
    false,
    'Explicit E_55_@_V_84 must clear stale prior E_53 denial'
  );
  assert.ok(clearedByChild.telemetry.normalizedFeatures.baseCodes.includes('E_53'));
  assert.ok(clearedByChild.telemetry.normalizedFeatures.featureTokens.includes('E_55_@_V_84'));

  // 2. Precomputed telemetry had E_55_@_V_84 + E_56_@_7; clinician explicitly denies E_53
  const priorPain = analyzePatientEncounter({
    age: 44,
    sex: 'F',
    evidences: ['E_201', 'E_53', 'E_55_@_V_84', 'E_56_@_7']
  });
  const gatedByParent = await classifySymptomsWithTypeSafe(
    {
      ...priorPain,
      absentEvidences: ['E_53']
    },
    { qmrOnly: true }
  );
  assert.equal(
    gatedByParent.telemetry.normalizedFeatures.baseCodes.some((c) => /^E_5[3-9]$/.test(c)),
    false,
    `Explicitly denied E_53 must suppress prior E_54..E_59 tokens, got ${JSON.stringify(gatedByParent.telemetry.normalizedFeatures.baseCodes)}`
  );
  assert.ok(gatedByParent.telemetry.normalizedFeatures.absentCodes.includes('E_53'));
});

test('Sparse certainty calibration & diagnostic specificity: back pain + bloating + lack of sleep never ranks Inguinal hernia #1 or prints 99% certainty', async () => {
  // 1. Sparse 3-finding input (bloating + lumbar back pain, no groin/scrotal bulge/Valsalva)
  const sparse3 = analyzePatientEncounter({
    evidences: ['E_30', 'E_53', 'E_55_@_V_40'],
    age: 45,
    sex: 'M'
  });
  assert.notEqual(
    sparse3.differentialShortlist[0].id,
    'inguinal_hernia',
    'Inguinal hernia must NOT rank #1 on bloating + lumbar back pain without groin/scrotal anchors'
  );
  const herniaRow = sparse3.allPathologyScores.find((c) => c.id === 'inguinal_hernia');
  assert.equal(herniaRow.missingPathognomonicAnchor, true);
  assert.ok(
    ['gerd', 'pancreatic_neoplasm', 'anemia'].includes(sparse3.differentialShortlist[0].id),
    `Expected clinically sensible GI/constitutional top differential, got ${sparse3.differentialShortlist[0].id}`
  );
  assert.ok(
    sparse3.activeInquiry.differentialEntropyBits > 1.85,
    `Expected high entropy on sparse 3-finding input, got ${sparse3.activeInquiry.differentialEntropyBits}`
  );
  assert.ok(sparse3.activeInquiry.nextBestQuestions.length >= 3);

  // Even if an LLM outputs 0.99 raw 1-token logit softmax, certainty MUST be damped and trigger ACTIVE_INQUIRY_REQUIRED
  const dampedCert3 = calibrateDiagnosticCertainty({
    winner: sparse3.differentialShortlist[0],
    rawConfidence: 0.99,
    telemetry: sparse3
  });
  assert.ok(dampedCert3 < 0.56, `Expected sparse 3-finding certainty < 0.56 even with 0.99 raw LLM conf, got ${dampedCert3}`);
  const gate3 = resolveClinicalRoutingGate({
    winner: sparse3.differentialShortlist[0],
    cdrs: sparse3.clinicalDecisionRules,
    esiLevel: sparse3.clinicalDecisionRules.estimatedEsiLevel,
    primaryConfidence: dampedCert3,
    telemetry: sparse3,
    redFlagNoul: 0.85
  });
  assert.equal(gate3, 'ACTIVE_INQUIRY_REQUIRED');

  // 2. Sparse 4-finding input (+ E_89 non-restorative sleep / fatigue)
  const sparse4 = analyzePatientEncounter({
    evidences: ['E_30', 'E_53', 'E_55_@_V_40', 'E_89'],
    age: 45,
    sex: 'F'
  });
  assert.notEqual(sparse4.differentialShortlist[0].id, 'inguinal_hernia');
  const dampedCert4 = calibrateDiagnosticCertainty({
    winner: sparse4.differentialShortlist[0],
    rawConfidence: 0.99,
    telemetry: sparse4
  });
  assert.ok(dampedCert4 < 0.58, `Expected sparse 4-finding certainty < 0.58, got ${dampedCert4}`);

  // 3. Node classifySymptomsWithTypeSafe + Cloudflare classify.js parity with mocked 99%-overconfident LLM response
  const overconfidentMockClient = {
    async systemOne({ questions }) {
      const topId = Object.keys(questions.primary_diagnosis.criteria)[0];
      return {
        model: 'jev-mock-overconfident',
        answers: {
          primary_diagnosis: { type: 'choice', choice: topId, confidence: 0.99, probabilities: { [topId]: 0.99 } },
          organ_system: { type: 'choice', choice: 'gastrointestinal_thoracic', confidence: 0.95, probabilities: { gastrointestinal_thoracic: 0.95 } },
          esi_triage_tier: { type: 'choice', choice: 'esi_3_urgent', confidence: 0.9 },
          diagnostic_workup_pathway: { type: 'choice', choice: 'gi_endoscopy_contrast_ct', confidence: 0.9 },
          acuity_severity_score: { type: 'score', score: 1.0, confidence: 0.8 },
          evidence_specificity_score: { type: 'score', score: 0.6, confidence: 0.8 },
          red_flag_emergency_present: { type: 'noul', noul: 0.82 },
          cardiopulmonary_instability_risk: { type: 'noul', noul: 0.1 },
          infectious_transmissible_etiology: { type: 'noul', noul: 0.05 },
          pathognomonic_cluster_verified: { type: 'noul', noul: 0.2 }
        }
      };
    }
  };

  const nodeRes = await classifySymptomsWithTypeSafe(
    { evidences: ['E_30', 'E_53', 'E_55_@_V_40'], age: 45, sex: 'M' },
    { client: overconfidentMockClient }
  );
  assert.notEqual(nodeRes.winner.id, 'inguinal_hernia');
  assert.ok(nodeRes.routing.primaryConfidence < 0.56, `Node primaryConfidence must be damped, got ${nodeRes.routing.primaryConfidence}`);
  assert.equal(nodeRes.routing.gate, 'ACTIVE_INQUIRY_REQUIRED');

  const cloudReq = new Request('https://h3manth.com/ai/ddx/api/classify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      evidences: ['E_30', 'E_53', 'E_55_@_V_40'],
      age: 45,
      sex: 'M',
      qmrOnly: true
    })
  });
  const cloudResp = await cloudOnRequestPost({ request: cloudReq, env: {} });
  assert.equal(cloudResp.status, 200);
  const cloudJson = await cloudResp.json();
  assert.notEqual(cloudJson.winner.id, 'inguinal_hernia');
  assert.equal(cloudJson.winner.id, sparse3.differentialShortlist[0].id);
  assert.ok(cloudJson.routing.primaryConfidence < 0.56, `Cloudflare primaryConfidence must be damped, got ${cloudJson.routing.primaryConfidence}`);
  assert.equal(cloudJson.routing.gate, 'ACTIVE_INQUIRY_REQUIRED');

  // 4. Positive control: true Inguinal hernia with groin/iliac/scrotal pain + bulge + Valsalva stays #1 at high certainty
  const trueHernia = await classifySymptomsWithTypeSafe(
    {
      evidences: ['E_30', 'E_53', 'E_55_@_V_87', 'E_55_@_V_99', 'E_129', 'E_133_@_V_87', 'E_135_@_V_12', 'E_221'],
      age: 45,
      sex: 'M'
    },
    { qmrOnly: true }
  );
  assert.equal(trueHernia.winner.id, 'inguinal_hernia');
  assert.equal(trueHernia.winner.missingPathognomonicAnchor, false);
  assert.ok(trueHernia.routing.primaryConfidence >= 0.85, `True inguinal hernia certainty should remain high, got ${trueHernia.routing.primaryConfidence}`);

  // 5. Parity check: symptoms-classifer and h3manth-apps symptom-matcher.js are byte-identical
  const localMatcher = fs.readFileSync(path.join(REPO_ROOT, 'public', 'symptom-matcher.js'), 'utf8');
  const cloudMatcher = fs.readFileSync('/Users/lika/labs/h3manth-apps/public/ai/ddx/symptom-matcher.js', 'utf8');
  assert.equal(localMatcher, cloudMatcher, 'public/symptom-matcher.js and h3manth-apps/public/ai/ddx/symptom-matcher.js must stay in 100% parity');
});

test('ACS cardiac-ischemia anchor guard: back pain + anxious + bloating never ranks NSTEMI/STEMI or Angina #1', async () => {
  const acsIds = new Set(['possible_nstemi_stemi', 'unstable_angina', 'stable_angina']);

  // 1. Back pain (thoracic spine) + anxiety (E_16) + bloating (E_30)
  const thoracicAnxious = await classifySymptomsWithTypeSafe(
    { evidences: ['E_30', 'E_16', 'E_53', 'E_55_@_V_39'], age: 45, sex: 'M' },
    { qmrOnly: true }
  );
  assert.equal(thoracicAnxious.winner.id, 'panic_attack');
  assert.equal(
    thoracicAnxious.rankedCandidates.slice(0, 3).some((c) => acsIds.has(c.id)),
    false,
    `ACS must not appear in top 3 without cardiac anchors, got ${thoracicAnxious.rankedCandidates.slice(0, 3).map((c) => c.id)}`
  );
  for (const id of acsIds) {
    const row = thoracicAnxious.telemetry.allPathologyScores.find((c) => c.id === id);
    assert.equal(row.missingPathognomonicAnchor, true, `${id} should flag missingPathognomonicAnchor`);
  }
  assert.ok(thoracicAnxious.routing.primaryConfidence < 0.65);
  assert.equal(thoracicAnxious.routing.gate, 'ACTIVE_INQUIRY_REQUIRED');

  // 2. Accidental posterior chest wall (E_55_@_V_171) + anxiety + bloating
  const postChestAnxious = await classifySymptomsWithTypeSafe(
    { evidences: ['E_30', 'E_16', 'E_53', 'E_55_@_V_171'], age: 45, sex: 'M' },
    { qmrOnly: true }
  );
  assert.equal(postChestAnxious.winner.id, 'panic_attack');
  assert.equal(acsIds.has(postChestAnxious.winner.id), false);
  assert.ok(postChestAnxious.routing.primaryConfidence < 0.65);
  assert.equal(postChestAnxious.routing.gate, 'ACTIVE_INQUIRY_REQUIRED');

  // 3. Back pain (thoracic spine) + bloating even if anxiety wasn't extracted
  const thoracicBloating = await classifySymptomsWithTypeSafe(
    { evidences: ['E_30', 'E_53', 'E_55_@_V_39'], age: 45, sex: 'M' },
    { qmrOnly: true }
  );
  assert.equal(acsIds.has(thoracicBloating.winner.id), false);
  assert.notEqual(thoracicBloating.winner.id, 'inguinal_hernia');
  assert.equal(thoracicBloating.winner.id, 'gerd');
  assert.equal(thoracicBloating.routing.gate, 'ACTIVE_INQUIRY_REQUIRED');

  // 4. Positive control: real NSTEMI/STEMI with anterior chest pain + diaphoresis + CV risks preserves ESI 1
  const realAcs = await classifySymptomsWithTypeSafe(
    { evidences: ['E_14', 'E_50', 'E_53', 'E_55_@_V_101', 'E_66', 'E_104', 'E_69', 'E_105'], age: 64, sex: 'M' },
    { qmrOnly: true }
  );
  assert.ok(acsIds.has(realAcs.winner.id), `Expected ACS winner on real ischemic vignette, got ${realAcs.winner.id}`);
  assert.equal(realAcs.winner.missingPathognomonicAnchor, false);
  assert.equal(realAcs.routing.esiLevel, 1);
  assert.equal(realAcs.routing.gate, 'RED_FLAG_EMERGENCY_ESCALATION');
  assert.ok(realAcs.routing.primaryConfidence >= 0.85);
});

test('Preset-to-custom HPI detach: public/app.js prunes preset-seeded ROS codes when user edits narrative without clicking New Blank Patient', () => {
  const appSource = fs.readFileSync(path.join(REPO_ROOT, 'public', 'app.js'), 'utf8');
  assert.match(appSource, /let\s+activePresetVignette\s*=\s*null;/);
  assert.match(appSource, /function\s+prunePresetFindings\s*\(\)/);
  assert.match(appSource, /function\s+detachActivePresetIfNarrativeChanged\s*\(cleanNarrative\)/);
  assert.match(appSource, /tokenSources\.get\(tok\)\s*!==\s*'preset'/);
  assert.match(appSource, /narrativeInput\?\.addEventListener\('input'[\s\S]{0,220}detachActivePresetIfNarrativeChanged/);
  assert.match(appSource, /async function runCurrentEncounter[\s\S]{0,1200}detachActivePresetIfNarrativeChanged\(cleanNarrative\)/);
  assert.match(appSource, /lastExtractedNarrative\s*!==\s*null\s*&&\s*cleanNarrative\s*!==\s*lastExtractedNarrative[\s\S]{0,120}pruneHpiOnlyFindings\(\)/);
});

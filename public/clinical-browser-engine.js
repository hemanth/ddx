import { DDXPLUS_KB } from './ddxplus-kb.js';
import {
  ORGAN_SYSTEM_FAMILIES,
  CONDITIONS_CATALOG,
  EVIDENCES_CATALOG,
  DOCTOR_ROS_GROUPS,
  CLINICAL_ORDER_SETS,
  getClinicianLabel,
  OUT_OF_CATALOG_ID,
  analyzePatientEncounter,
  computeClinicalEsiLevel,
  resolveClinicalOrderSet
} from './symptom-matcher.js';

export {
  DDXPLUS_KB,
  ORGAN_SYSTEM_FAMILIES,
  CONDITIONS_CATALOG,
  EVIDENCES_CATALOG,
  DOCTOR_ROS_GROUPS,
  CLINICAL_ORDER_SETS,
  getClinicianLabel,
  OUT_OF_CATALOG_ID,
  analyzePatientEncounter,
  computeClinicalEsiLevel,
  resolveClinicalOrderSet
};

export function buildBrowserSystemOneInspector(telemetry, metadata = {}) {
  const shortlist = telemetry.differentialShortlist || [];
  const diagnosisCriteria = {};
  for (const cand of shortlist) {
    diagnosisCriteria[cand.id] = {
      name: cand.name,
      icd10: cand.icd10,
      organ_system: cand.organSystemLabel,
      ddx_severity_tier: cand.ddxSeverity,
      clinical_pearl: cand.clinicalPearl,
      qmr_dt_bayesian_posterior: cand.bayesianPosterior,
      phrank_ic_score: cand.phrankIcScore,
      matched_signature_findings: cand.matchedSignature.map((s) => s.label),
      denied_signature_findings: (cand.deniedSignature || []).map((s) => s.label)
    };
  }
  diagnosisCriteria[OUT_OF_CATALOG_ID] = {
    name: 'None of the shortlisted pathologies (open-set presentation)'
  };

  const state = {
    case_metadata: {
      case_id: metadata.caseId || 'live-encounter',
      clinical_vignette: metadata.vignette || metadata.narrative || null
    },
    patient_demographics: telemetry.patientDemographics,
    presenting_symptoms_by_information_content: telemetry.evidenceSummary.topInformationContentFindings.map((s) => ({
      code: s.code,
      finding: s.label,
      details: s.details,
      ic_nats: s.informationContent
    })),
    pertinent_negatives_denied: (telemetry.evidenceSummary.absentFindings || []).map((n) => ({
      code: n.code,
      denied_finding: n.label,
      ic_nats: n.informationContent
    })),
    medical_history_antecedents: telemetry.evidenceSummary.activeAntecedents.map((a) => ({
      code: a.code,
      antecedent: a.label,
      ic_nats: a.informationContent
    })),
    clinical_decision_rules: telemetry.clinicalDecisionRules,
    organ_system_posteriors: telemetry.organSystemPosteriors,
    qmr_dt_candidate_shortlist: shortlist.slice(0, 8).map((c) => ({
      id: c.id,
      name: c.name,
      icd10: c.icd10,
      organ_system: c.organSystem,
      ddx_severity_tier: c.ddxSeverity,
      qmr_dt_posterior: c.bayesianPosterior,
      phrank_ic_score: c.phrankIcScore,
      matched_findings: c.matchedSignature.map((s) => s.label),
      denied_findings: (c.deniedSignature || []).map((s) => s.label)
    })),
    sequential_active_inquiry: {
      differential_entropy_bits: telemetry.activeInquiry.differentialEntropyBits,
      highest_info_gain_questions: telemetry.activeInquiry.nextBestQuestions.slice(0, 3)
    }
  };

  const questions = {
    primary_diagnosis: { type: 'choice', options: Object.keys(diagnosisCriteria) },
    organ_system: { type: 'choice', options: Object.keys(ORGAN_SYSTEM_FAMILIES) },
    esi_triage_tier: {
      type: 'choice',
      options: ['esi_1_resuscitation', 'esi_2_emergent', 'esi_3_urgent', 'esi_4_less_urgent', 'esi_5_non_urgent']
    },
    diagnostic_workup_pathway: {
      type: 'choice',
      options: [
        'ecg_troponin_cath',
        'ctpa_chest_imaging',
        'airway_laryngoscopy_abg',
        'neuro_emg_lp_head_ct',
        'gi_endoscopy_contrast_ct',
        'targeted_serology_cbc_outpatient'
      ]
    },
    acuity_severity_score: { type: 'score', range: [0, 3] },
    evidence_specificity_score: { type: 'score', range: [0, 3] },
    red_flag_emergency_present: { type: 'noul' },
    cardiopulmonary_instability_risk: { type: 'noul' },
    infectious_transmissible_etiology: { type: 'noul' },
    pathognomonic_cluster_verified: { type: 'noul' }
  };

  return { state, questions };
}

export function classifyInBrowserQmr(patientInput, metadata = {}) {
  const startedAt = performance.now();
  const telemetry = patientInput.differentialShortlist
    ? patientInput
    : analyzePatientEncounter(patientInput);
  const shortlist = telemetry.differentialShortlist || [];
  const cdrs = telemetry.clinicalDecisionRules;
  const top = shortlist[0];

  const diagProbs = {};
  let sumP = 0;
  for (const c of shortlist) {
    diagProbs[c.id] = c.bayesianPosterior;
    sumP += c.bayesianPosterior;
  }
  const openSetP = Math.max(0.002, Number((1 - sumP).toFixed(4)));
  diagProbs[OUT_OF_CATALOG_ID] = openSetP;
  const normTotal = sumP + openSetP || 1;
  for (const k of Object.keys(diagProbs)) {
    diagProbs[k] = Number((diagProbs[k] / normTotal).toFixed(4));
  }

  const sysProbs = { ...telemetry.organSystemPosteriors };
  const topSys = Object.entries(sysProbs).sort((a, b) => b[1] - a[1])[0]?.[0] || top.organSystem;

  const esiMap = {
    1: 'esi_1_resuscitation',
    2: 'esi_2_emergent',
    3: 'esi_3_urgent',
    4: 'esi_4_less_urgent',
    5: 'esi_5_non_urgent'
  };
  const esiLevel = computeClinicalEsiLevel(top, cdrs);
  const esiKey = esiMap[esiLevel] || 'esi_3_urgent';
  const esiProbs = {
    esi_1_resuscitation: 0.03,
    esi_2_emergent: 0.05,
    esi_3_urgent: 0.05,
    esi_4_less_urgent: 0.04,
    esi_5_non_urgent: 0.03
  };
  esiProbs[esiKey] = 0.8;

  const orderSet = resolveClinicalOrderSet({
    winner: top,
    cdrs,
    esiLevel,
    telemetry,
    evidences: telemetry.normalizedFeatures?.featureTokens || []
  });
  const workupKey = orderSet.systemOnePathway || 'targeted_serology_cbc_outpatient';

  const workupProbs = {
    ecg_troponin_cath: 0.04,
    ctpa_chest_imaging: 0.04,
    airway_laryngoscopy_abg: 0.04,
    neuro_emg_lp_head_ct: 0.04,
    gi_endoscopy_contrast_ct: 0.04,
    targeted_serology_cbc_outpatient: 0.04
  };
  workupProbs[workupKey] = 0.76;

  const acuityVal = Number(Math.min(3, Math.max(0.2, (5 - cdrs.estimatedEsiLevel) * 0.75)).toFixed(2));
  const specVal = Number(Math.min(3, Math.max(0.5, top.phrankIcScore / 5.5)).toFixed(2));
  const makeScoreDist = (val) => {
    const raw = [0, 1, 2, 3].map((lvl) => Math.exp(-Math.pow(lvl - val, 2) / 0.55));
    const s = raw.reduce((a, b) => a + b, 0) || 1;
    return raw.map((x) => Number((x / s).toFixed(4)));
  };

  const infectiousIds = new Set([
    'pneumonia', 'influenza', 'urti', 'viral_pharyngitis', 'acute_laryngitis',
    'croup', 'epiglottitis', 'whooping_cough', 'tuberculosis', 'hiv_initial_infection',
    'ebola', 'chagas', 'acute_otitis_media', 'acute_rhinosinusitis', 'bronchiolitis', 'bronchitis'
  ]);
  const isInf = infectiousIds.has(top.id);
  const hasCp = top.organSystem === 'cardiovascular' || top.organSystem === 'respiratory_pulmonary' || cdrs.hasCriticalRedFlag;
  const primaryConf = Number(Math.min(0.99, Math.max(0.55, diagProbs[top.id] * 1.18)).toFixed(3));

  const rawAnswers = {
    primary_diagnosis: { type: 'choice', choice: top.id, confidence: primaryConf, probabilities: diagProbs },
    organ_system: { type: 'choice', choice: topSys, confidence: 0.88, probabilities: sysProbs },
    esi_triage_tier: { type: 'choice', choice: esiKey, confidence: 0.86, probabilities: esiProbs },
    diagnostic_workup_pathway: { type: 'choice', choice: workupKey, confidence: 0.84, probabilities: workupProbs },
    acuity_severity_score: { type: 'score', score: acuityVal, confidence: 0.85, probabilities: makeScoreDist(acuityVal) },
    evidence_specificity_score: { type: 'score', score: specVal, confidence: 0.87, probabilities: makeScoreDist(specVal) },
    red_flag_emergency_present: { type: 'noul', noul: cdrs.hasCriticalRedFlag || top.ddxSeverity <= 2 ? 0.94 : 0.08 },
    cardiopulmonary_instability_risk: { type: 'noul', noul: hasCp ? 0.89 : 0.11 },
    infectious_transmissible_etiology: { type: 'noul', noul: isInf ? 0.93 : 0.06 },
    pathognomonic_cluster_verified: { type: 'noul', noul: top.matchedSignature.length >= 2 ? 0.95 : 0.48 }
  };

  const rankedCandidates = shortlist.map((cand) => ({
    ...cand,
    jevProbability: cand.bayesianPosterior,
    probability: cand.bayesianPosterior
  }));

  const winner = rankedCandidates[0];
  const runnerUp = rankedCandidates[1] || winner;
  const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
  const inspector = buildBrowserSystemOneInspector(telemetry, metadata);

  let routingGate = 'AUTO_VERIFIED_DIFFERENTIAL';
  if (
    esiLevel <= 2 ||
    winner.ddxSeverity <= 2 ||
    cdrs?.hasCriticalRedFlag ||
    (rawAnswers.red_flag_emergency_present.noul >= 0.7 && esiLevel <= 3)
  ) {
    routingGate = 'RED_FLAG_EMERGENCY_ESCALATION';
  } else if (primaryConf < 0.65 || telemetry.activeInquiry.differentialEntropyBits > 1.85) {
    routingGate = 'ACTIVE_INQUIRY_REQUIRED';
  }

  return {
    engine: {
      provider: 'In-Browser QMR-DT + Phrank Bayesian Engine',
      model: 'qmr-dt-49-ddxplus',
      liveApi: false,
      keySource: 'browser-deterministic',
      latencyMs,
      usage: { input_tokens: 0, output_tokens: 0 }
    },
    winner,
    runnerUp,
    rankedCandidates,
    routing: {
      gate: routingGate,
      esiLevel,
      esiChoice: esiKey,
      workupPathway: orderSet.workupPathway,
      systemOnePathway: orderSet.systemOnePathway,
      primaryConfidence: primaryConf,
      hierarchicalBeamScore: winner.hierarchicalBeamScore,
      differentialEntropyBits: telemetry.activeInquiry.differentialEntropyBits,
      summary: `Evaluated in browser via QMR-DT Bipartite Bayesian Network + Phrank IC (${latencyMs}ms). Winner: ${winner.name} (${winner.icd10}).`
    },
    orderSet,
    telemetry,
    primitives: {
      choices: {
        primary_diagnosis: rawAnswers.primary_diagnosis,
        organ_system: rawAnswers.organ_system,
        esi_triage_tier: rawAnswers.esi_triage_tier,
        diagnostic_workup_pathway: rawAnswers.diagnostic_workup_pathway
      },
      scores: {
        acuity_severity_score: rawAnswers.acuity_severity_score,
        evidence_specificity_score: rawAnswers.evidence_specificity_score
      },
      nouls: {
        red_flag_emergency_present: rawAnswers.red_flag_emergency_present,
        cardiopulmonary_instability_risk: rawAnswers.cardiopulmonary_instability_risk,
        infectious_transmissible_etiology: rawAnswers.infectious_transmissible_etiology,
        pathognomonic_cluster_verified: rawAnswers.pathognomonic_cluster_verified
      }
    },
    systemOneInspector: {
      state: inspector.state,
      questions: inspector.questions,
      rawAnswers
    }
  };
}

let workerInstance = null;
let workerLoadedModelId = null;
let pendingLoad = null;
let requestCounter = 0;
const pendingRequests = new Map();

function nextRequestId(prefix = 'req') {
  requestCounter += 1;
  return `${prefix}-${Date.now()}-${requestCounter}`;
}

function defaultWorkerUrl() {
  return new URL('./openjev-worker.js?v=6', import.meta.url).href;
}

function isFatalErrorPayload(data) {
  if (!data) return false;
  if (data.fatal === true) return true;
  const msg = String(data.message || '');
  return /WllamaRuntimeError|RuntimeError|wllama has crashed|device\.lost|device lost|out of memory|OOM|\babort(?:ed)?\b|WebAssembly\.Memory|Cannot allocate/i.test(
    msg
  );
}

function terminateAndRejectWorker(err, { isSuperseded = false } = {}) {
  if (workerInstance && typeof workerInstance.terminate === 'function') {
    try {
      workerInstance.terminate();
    } catch {
      // ignore worker termination errors
    }
  }
  workerInstance = null;
  workerLoadedModelId = null;
  if (isSuperseded && err && typeof err === 'object') {
    err.superseded = true;
  }
  if (pendingLoad) {
    const active = pendingLoad;
    pendingLoad = null;
    active.reject?.(err);
  }
  for (const [reqId, entry] of pendingRequests.entries()) {
    pendingRequests.delete(reqId);
    if (entry.timeoutId) clearTimeout(entry.timeoutId);
    entry.reject?.(err);
  }
}

function ensureWorker(workerFactory = null) {
  if (workerInstance) return workerInstance;
  if (typeof Worker === 'undefined' && typeof workerFactory !== 'function') {
    throw new Error('Web Worker API is unavailable in this environment');
  }
  workerInstance =
    typeof workerFactory === 'function'
      ? workerFactory()
      : new Worker(defaultWorkerUrl(), { type: 'module' });

  workerInstance.addEventListener('message', ({ data }) => {
    if (!data || typeof data !== 'object') return;
    if (data.type === 'loading' || data.type === 'progress' || data.type === 'loaded') {
      pendingLoad?.onProgress?.(data);
      return;
    }
    if (data.type === 'ready') {
      workerLoadedModelId = data.modelId || pendingLoad?.modelId || workerLoadedModelId;
      const active = pendingLoad;
      pendingLoad = null;
      active?.resolve(data);
      return;
    }
    if (data.type === 'extract_progress') {
      const reqId = data.requestId;
      if (reqId && pendingRequests.has(reqId)) {
        pendingRequests.get(reqId)?.onProgress?.(data);
      }
      return;
    }
    if (data.type === 'extract_result' || data.type === 'evaluated' || data.type === 'result') {
      const reqId = data.requestId;
      if (reqId && pendingRequests.has(reqId)) {
        const entry = pendingRequests.get(reqId);
        pendingRequests.delete(reqId);
        if (entry.timeoutId) clearTimeout(entry.timeoutId);
        entry.resolve(data);
      }
      return;
    }
    if (data.type === 'error') {
      const err = new Error(data.message || 'OpenJev worker error');
      const fatal = isFatalErrorPayload(data);
      err.fatal = fatal;
      err.webgpuUnavailable = Boolean(data.webgpuUnavailable);
      err.requiresWebGPU = Boolean(data.requiresWebGPU);
      if (data.modelId) err.modelId = data.modelId;

      const reqId = data.requestId;
      if (fatal) {
        if (reqId && pendingRequests.has(reqId)) {
          const entry = pendingRequests.get(reqId);
          pendingRequests.delete(reqId);
          if (entry.timeoutId) clearTimeout(entry.timeoutId);
          entry.reject(err);
        }
        terminateAndRejectWorker(err);
        return;
      }

      if (reqId && pendingRequests.has(reqId)) {
        const entry = pendingRequests.get(reqId);
        pendingRequests.delete(reqId);
        if (entry.timeoutId) clearTimeout(entry.timeoutId);
        entry.reject(err);
      } else if (pendingLoad) {
        const active = pendingLoad;
        pendingLoad = null;
        active.reject(err);
      }
    }
  });

  workerInstance.addEventListener('error', (event) => {
    const err = new Error(event?.message || 'OpenJev worker runtime error');
    err.fatal = true;
    terminateAndRejectWorker(err);
  });

  workerInstance.addEventListener('messageerror', () => {
    const err = new Error('OpenJev worker message deserialization error');
    err.fatal = true;
    terminateAndRejectWorker(err);
  });

  return workerInstance;
}

export function getLoadedOpenJevModelId() {
  return workerLoadedModelId;
}

export function isOpenJevWorkerActive() {
  return Boolean(workerInstance);
}

export function resetOpenJevWorker() {
  const supersededErr = new Error('OpenJev worker superseded');
  terminateAndRejectWorker(supersededErr, { isSuperseded: true });
}

export const DEFAULT_OPENJEV_MODEL_ID = 'minicpm5-2b';

export async function loadOpenJevModel(modelId = DEFAULT_OPENJEV_MODEL_ID, onProgress = null, options = {}) {
  if (options?.supersede && pendingLoad && pendingLoad.modelId !== modelId) {
    resetOpenJevWorker();
  }
  while (pendingLoad) {
    if (pendingLoad.modelId === modelId) {
      return pendingLoad.promise;
    }
    await pendingLoad.promise.catch(() => {});
  }
  if (workerLoadedModelId === modelId && workerInstance) {
    return { modelId, cached: true, warmupMs: 0 };
  }
  const worker = ensureWorker(options.workerFactory);
  let resolveFn;
  let rejectFn;
  const promise = new Promise((resolve, reject) => {
    resolveFn = resolve;
    rejectFn = reject;
  });
  pendingLoad = {
    modelId,
    onProgress,
    resolve: resolveFn,
    reject: rejectFn,
    promise
  };
  try {
    worker.postMessage({
      type: 'load',
      modelId,
      ...(options?.allowCpuFallback ? { allowCpuFallback: true } : {})
    });
  } catch (err) {
    terminateAndRejectWorker(err);
    return promise;
  }
  return promise;
}

export async function extractClinicalFindingsInBrowser({
  narrative = '',
  age = 45,
  sex = 'F',
  modelId = null,
  onProgress = null,
  workerFactory = null
} = {}) {
  const cleanNarrative = String(narrative || '').trim();
  if (!cleanNarrative) {
    return {
      modelId: workerLoadedModelId || modelId || null,
      present: [],
      absent: [],
      antecedents: [],
      presentCodes: [],
      absentCodes: [],
      extractionMethod: 'openjev_system_one',
      latencyMs: 0
    };
  }

  const targetModelId = modelId || workerLoadedModelId || DEFAULT_OPENJEV_MODEL_ID;
  await loadOpenJevModel(targetModelId, onProgress, { workerFactory });

  const worker = ensureWorker(workerFactory);
  const requestId = nextRequestId('extract');
  const res = await new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      if (!pendingRequests.has(requestId)) return;
      pendingRequests.delete(requestId);
      const err = new Error('System One HPI extraction timed out (75s). Worker reset to free memory — try Qwen3-0.6B or retry.');
      err.fatal = true;
      terminateAndRejectWorker(err);
      reject(err);
    }, 75000);
    pendingRequests.set(requestId, { resolve, reject, onProgress, timeoutId });
    try {
      worker.postMessage({
        type: 'extract_findings',
        requestId,
        narrative: cleanNarrative,
        age,
        sex
      });
    } catch (err) {
      clearTimeout(timeoutId);
      pendingRequests.delete(requestId);
      terminateAndRejectWorker(err);
      reject(err);
    }
  });

  const present = Array.isArray(res.present) ? res.present : [];
  const absent = Array.isArray(res.absent) ? res.absent : [];
  const antecedents = Array.isArray(res.antecedents) ? res.antecedents : [];
  return {
    modelId: res.modelId || targetModelId,
    present,
    absent,
    antecedents,
    presentCodes: [...present, ...antecedents].map((item) => item.code).filter(Boolean),
    absentCodes: absent.map((item) => item.code).filter(Boolean),
    extractionMethod: res.extractionMethod || 'openjev_system_one',
    latencyMs: res.latencyMs ?? 0
  };
}

export async function evaluateClinicalStateInBrowser({
  state,
  candidates = [],
  organSystems = ORGAN_SYSTEM_FAMILIES,
  questions = null,
  modelId = null,
  onProgress = null,
  workerFactory = null
} = {}) {
  const targetModelId = modelId || workerLoadedModelId || DEFAULT_OPENJEV_MODEL_ID;
  await loadOpenJevModel(targetModelId, onProgress, { workerFactory });

  const worker = ensureWorker(workerFactory);
  const requestId = nextRequestId('eval');
  return new Promise((resolve, reject) => {
    pendingRequests.set(requestId, { resolve, reject });
    try {
      worker.postMessage({
        type: 'evaluate',
        requestId,
        payload: {
          state,
          candidates,
          organSystems,
          questions
        }
      });
    } catch (err) {
      pendingRequests.delete(requestId);
      terminateAndRejectWorker(err);
      reject(err);
    }
  });
}

export function mergeOpenJevEvaluation(classification, evalRes) {
  if (!classification || !evalRes) return classification;

  const primDiag = evalRes.primary_diagnosis || evalRes.choices?.primary_diagnosis;
  const orgSys = evalRes.organ_system || evalRes.choices?.organ_system;
  const esiTier = evalRes.esi_triage_tier || evalRes.choices?.esi_triage_tier;
  const workup = evalRes.diagnostic_workup_pathway || evalRes.choices?.diagnostic_workup_pathway;
  const acuityScore = evalRes.acuity_severity_score || evalRes.scores?.acuity_severity_score;
  const specScore = evalRes.evidence_specificity_score || evalRes.scores?.evidence_specificity_score;
  const redFlagNoul =
    evalRes.red_flag_emergency_present ||
    evalRes.noul?.red_flag_emergency_present ||
    (Number.isFinite(evalRes.red_flag_noul) ? { type: 'noul', noul: Number(evalRes.red_flag_noul.toFixed(3)) } : null);
  const cpNoul = evalRes.cardiopulmonary_instability_risk || evalRes.noul?.cardiopulmonary_instability_risk;
  const infNoul = evalRes.infectious_transmissible_etiology || evalRes.noul?.infectious_transmissible_etiology;
  const pathoNoul = evalRes.pathognomonic_cluster_verified || evalRes.noul?.pathognomonic_cluster_verified;

  const nextChoices = {
    ...(classification.primitives?.choices || {}),
    ...(primDiag ? { primary_diagnosis: primDiag } : {}),
    ...(orgSys ? { organ_system: orgSys } : {}),
    ...(esiTier ? { esi_triage_tier: esiTier } : {}),
    ...(workup ? { diagnostic_workup_pathway: workup } : {})
  };
  const nextScores = {
    ...(classification.primitives?.scores || {}),
    ...(acuityScore ? { acuity_severity_score: acuityScore } : {}),
    ...(specScore ? { evidence_specificity_score: specScore } : {})
  };
  const nextNouls = {
    ...(classification.primitives?.nouls || {}),
    ...(redFlagNoul ? { red_flag_emergency_present: redFlagNoul } : {}),
    ...(cpNoul ? { cardiopulmonary_instability_risk: cpNoul } : {}),
    ...(infNoul ? { infectious_transmissible_etiology: infNoul } : {}),
    ...(pathoNoul ? { pathognomonic_cluster_verified: pathoNoul } : {})
  };

  const rankedCandidates = (classification.rankedCandidates || [])
    .map((c) => {
      const pJev = Number(primDiag?.probabilities?.[c.id] ?? c.bayesianPosterior);
      const fused = Number((0.55 * pJev + 0.45 * c.bayesianPosterior).toFixed(4));
      const pSys = Number(orgSys?.probabilities?.[c.organSystem] ?? c.organSystemProbability);
      const beam = Number(Math.sqrt(Math.max(0, fused * pSys)).toFixed(4));
      return {
        ...c,
        jevProbability: pJev,
        probability: fused,
        organSystemProbability: pSys,
        hierarchicalBeamScore: beam
      };
    })
    .sort((a, b) => b.probability - a.probability || b.logQmr - a.logQmr);

  const winner = rankedCandidates[0] || classification.winner;
  const runnerUp = rankedCandidates[1] || winner;
  const cdrs = classification.telemetry?.clinicalDecisionRules;
  const primaryConfidence = Number((primDiag?.confidence ?? classification.routing?.primaryConfidence ?? 0.85).toFixed(3));
  const esiMap = {
    1: 'esi_1_resuscitation',
    2: 'esi_2_emergent',
    3: 'esi_3_urgent',
    4: 'esi_4_less_urgent',
    5: 'esi_5_non_urgent'
  };
  const esiLevel = computeClinicalEsiLevel(winner, cdrs);
  const esiChoice = esiMap[esiLevel] || esiTier?.choice || classification.routing?.esiChoice;
  const orderSet = resolveClinicalOrderSet({
    winner,
    cdrs,
    esiLevel,
    telemetry: classification.telemetry,
    evidences: classification.telemetry?.normalizedFeatures?.featureTokens || []
  });

  const syncedChoices = {
    ...nextChoices,
    esi_triage_tier: nextChoices.esi_triage_tier
      ? {
          ...nextChoices.esi_triage_tier,
          ...(nextChoices.esi_triage_tier.choice && nextChoices.esi_triage_tier.choice !== esiChoice
            ? { rawModelChoice: nextChoices.esi_triage_tier.choice }
            : {}),
          choice: esiChoice
        }
      : { type: 'choice', choice: esiChoice, confidence: 0.86 },
    diagnostic_workup_pathway: nextChoices.diagnostic_workup_pathway
      ? {
          ...nextChoices.diagnostic_workup_pathway,
          ...(nextChoices.diagnostic_workup_pathway.choice &&
          nextChoices.diagnostic_workup_pathway.choice !== orderSet.systemOnePathway
            ? { rawModelChoice: nextChoices.diagnostic_workup_pathway.choice }
            : {}),
          choice: orderSet.systemOnePathway
        }
      : { type: 'choice', choice: orderSet.systemOnePathway, confidence: 0.84 }
  };

  let routingGate = 'AUTO_VERIFIED_DIFFERENTIAL';
  if (
    esiLevel <= 2 ||
    winner?.ddxSeverity <= 2 ||
    cdrs?.hasCriticalRedFlag ||
    ((nextNouls.red_flag_emergency_present?.noul ?? 0) >= 0.7 && esiLevel <= 3)
  ) {
    routingGate = 'RED_FLAG_EMERGENCY_ESCALATION';
  } else if (primaryConfidence < 0.65 || (classification.telemetry?.activeInquiry?.differentialEntropyBits ?? 0) > 1.85) {
    routingGate = 'ACTIVE_INQUIRY_REQUIRED';
  }

  return {
    ...classification,
    engine: {
      provider: 'OpenJev In-Browser (openjev.com)',
      model: evalRes.model || classification.engine?.model,
      liveApi: true,
      keySource: 'openjev-browser-wllama',
      latencyMs: evalRes.latencyMs ?? classification.engine?.latencyMs ?? 0,
      usage: {
        input_tokens: evalRes.inputTokens ?? 0,
        output_tokens: evalRes.readouts ?? 10
      }
    },
    winner,
    runnerUp,
    rankedCandidates,
    routing: {
      ...classification.routing,
      gate: routingGate,
      esiLevel,
      esiChoice,
      workupPathway: orderSet.workupPathway,
      systemOnePathway: orderSet.systemOnePathway,
      primaryConfidence,
      hierarchicalBeamScore: winner?.hierarchicalBeamScore ?? classification.routing?.hierarchicalBeamScore,
      summary: `Evaluated locally in browser via OpenJev (${evalRes.model}) using ${evalRes.readouts ?? 10} direct 1-token option logit readouts (${evalRes.latencyMs}ms). Leading diagnosis: ${winner?.name} (${winner?.icd10}).`
    },
    orderSet,
    primitives: {
      choices: syncedChoices,
      scores: nextScores,
      nouls: nextNouls
    },
    systemOneInspector: {
      ...(classification.systemOneInspector || {}),
      rawAnswers: {
        ...(classification.systemOneInspector?.rawAnswers || {}),
        ...syncedChoices,
        ...nextScores,
        ...nextNouls
      }
    }
  };
}

export async function classifyEncounterWithOpenJev({
  narrative = '',
  evidences = [],
  absentEvidences = [],
  extractedFindings = null,
  age = 45,
  sex = 'F',
  caseId = 'live-encounter',
  modelId = DEFAULT_OPENJEV_MODEL_ID,
  onProgress = null,
  workerFactory = null
} = {}) {
  const cleanNarrative = String(narrative || '').trim();
  const resolvedFindings =
    extractedFindings ||
    (cleanNarrative
      ? await extractClinicalFindingsInBrowser({
          narrative: cleanNarrative,
          age,
          sex,
          modelId,
          onProgress,
          workerFactory
        })
      : null);

  const qmrBase = classifyInBrowserQmr(
    {
      evidences,
      absentEvidences,
      extractedFindings: resolvedFindings,
      narrative: cleanNarrative,
      age,
      sex
    },
    { caseId, narrative: cleanNarrative }
  );

  const evalRes = await evaluateClinicalStateInBrowser({
    state: qmrBase.systemOneInspector.state,
    candidates: qmrBase.rankedCandidates,
    organSystems: ORGAN_SYSTEM_FAMILIES,
    questions: qmrBase.systemOneInspector.questions,
    modelId,
    onProgress,
    workerFactory
  });

  const merged = mergeOpenJevEvaluation(qmrBase, evalRes);
  return {
    ...merged,
    extractedFindings: resolvedFindings,
    extraction: {
      method: resolvedFindings?.extractionMethod || (cleanNarrative ? 'openjev_system_one' : 'structured_only'),
      modelId: resolvedFindings?.modelId || evalRes.modelId || modelId,
      latencyMs: resolvedFindings?.latencyMs ?? 0,
      presentCount: (resolvedFindings?.present?.length || 0) + (resolvedFindings?.antecedents?.length || 0),
      absentCount: resolvedFindings?.absent?.length || 0
    }
  };
}

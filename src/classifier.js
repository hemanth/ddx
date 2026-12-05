import fs from 'node:fs';
import { TypeSafeClient, choice, score, noul } from '@typesafe-ai/sdk';
import {
  ORGAN_SYSTEM_FAMILIES,
  CONDITIONS_CATALOG,
  EVIDENCES_CATALOG,
  OUT_OF_CATALOG_ID,
  analyzePatientEncounter,
  computeClinicalEsiLevel,
  resolveClinicalOrderSet
} from '../public/symptom-matcher.js';

function resolveApiKey() {
  if (process.env.TYPESAFE_API_KEY && process.env.TYPESAFE_API_KEY.trim()) {
    return process.env.TYPESAFE_API_KEY.trim();
  }
  try {
    if (fs.existsSync('.env')) {
      const content = fs.readFileSync('.env', 'utf8');
      const match = content.match(/TYPESAFE_API_KEY\s*=\s*([^\r\n#]+)/);
      if (match && match[1]) {
        const key = match[1].trim().replace(/^["']|["']$/g, '');
        process.env.TYPESAFE_API_KEY = key;
        return key;
      }
    }
  } catch {
    // ignore
  }
  return '';
}

let cachedClient = null;
function getTypeSafeClient(customApiKey = '') {
  const browserKey = String(customApiKey || '').trim();
  if (browserKey) {
    return {
      client: new TypeSafeClient({
        apiKey: browserKey,
        defaultModel: 'jev-latest',
        timeout: 15000
      }),
      keySource: 'browser-byok'
    };
  }
  if (cachedClient) return { client: cachedClient, keySource: 'server-env' };
  const apiKey = resolveApiKey();
  if (!apiKey) return { client: null, keySource: 'none' };
  cachedClient = new TypeSafeClient({
    apiKey,
    defaultModel: 'jev-latest',
    timeout: 15000
  });
  return { client: cachedClient, keySource: 'server-env' };
}

/**
 * Compile structured patient state and 10 parallel System One (Jev) clinical questions.
 */
export function buildClinicalSystemOnePayload(telemetry, metadata = {}) {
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
      denied_signature_findings: (cand.deniedSignature || []).map((s) => s.label),
      missing_signature_findings: cand.missingSignature.map((s) => s.label)
    };
  }

  diagnosisCriteria[OUT_OF_CATALOG_ID] = {
    name: 'None of the shortlisted pathologies (open-set / uncatalogued clinical presentation)',
    when_to_choose:
      'Choose only if the patient symptoms, anatomical pain localization, and antecedents contradict every shortlisted pathology above'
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
    primary_diagnosis: choice(
      {
        task: 'Select the most likely primary diagnosis for this patient presentation.',
        evidence_guide:
          'Weigh `presenting_symptoms_by_information_content`, `medical_history_antecedents`, `clinical_decision_rules`, and `qmr_dt_candidate_shortlist` against each pathology rubric.'
      },
      diagnosisCriteria
    ),

    organ_system: choice(
      'Which primary organ system family governs the pathophysiology in `presenting_symptoms_by_information_content` and `qmr_dt_candidate_shortlist`?',
      ORGAN_SYSTEM_FAMILIES
    ),

    esi_triage_tier: choice(
      'According to the Emergency Severity Index (ESI v4) and `clinical_decision_rules`, which triage disposition tier applies to this patient?',
      {
        esi_1_resuscitation:
          'ESI Level 1 (Immediate Resuscitation) · Life-threatening airway, hemodynamic, or systemic instability (e.g., Anaphylaxis, Acute Pulmonary Edema, STEMI, Laryngospasm, Ebola)',
        esi_2_emergent:
          'ESI Level 2 (Emergent) · High-risk chest pain, pulmonary embolism, Boerhaave rupture, epiglottitis, Guillain-Barré, or acute neurological/respiratory compromise',
        esi_3_urgent:
          'ESI Level 3 (Urgent) · Stable vital signs requiring multiple diagnostic resources (labs, imaging, nebulizers, or specialist consultation, e.g., Pneumonia, Asthma/COPD flare, Hernia)',
        esi_4_less_urgent:
          'ESI Level 4 (Less Urgent) · Localized or subacute condition requiring a single diagnostic or therapeutic resource (e.g., Viral Pharyngitis, Acute Otitis Media, Anemia workup)',
        esi_5_non_urgent:
          'ESI Level 5 (Non-Urgent / Outpatient) · Self-limited viral URTI, chronic rhinosinusitis, or resolved panic episode manageable in ambulatory care'
      }
    ),

    diagnostic_workup_pathway: choice(
      'Which immediate diagnostic workup modality has the highest clinical yield for confirming the leading diagnosis?',
      {
        ecg_troponin_cath:
          '12-lead ECG, serial high-sensitivity cardiac troponins, and cardiology telemetry (ACS, Angina, Myocarditis, Pericarditis, Arrhythmia)',
        ctpa_chest_imaging:
          'Chest radiograph (CXR), CT Pulmonary Angiography (CTPA), or thoracic ultrasound (PE, Pneumonia, Pneumothorax, Pulmonary Edema, TB, Lung Neoplasm)',
        airway_laryngoscopy_abg:
          'Immediate airway stabilization, IM Epinephrine (Anaphylaxis ONLY), or bronchodilator/steroid/laryngoscopy (Epiglottitis, Croup, Asthma/COPD; excludes benign URTI)',
        neuro_emg_lp_head_ct:
          'Focused cranial/peripheral neurologic exam, lumbar puncture, electrodiagnostics (EMG/NCS), or acetylcholine receptor antibodies (GBS, Myasthenia, Dystonia, Cluster Headache; excludes Panic Attack)',
        gi_endoscopy_contrast_ct:
          'Contrast esophagography / thoracoabdominal CT, hepatopancreatic labs, or clinical hernia/reflux evaluation (Boerhaave, Pancreatic Neoplasm, GERD, Inguinal Hernia; excludes Rib Fracture)',
        targeted_serology_cbc_outpatient:
          'Outpatient supportive ENT/URTI, Panic Attack reassurance, Rib Fracture analgesia/CXR, VHF isolation (Ebola), or targeted CBC/serology (Anemia, HIV, Influenza, SLE, Pertussis)'
      }
    ),

    acuity_severity_score: score(
      'Rate the acute physiological severity and risk of rapid clinical decompensation.',
      [
        'Benign, self-limited ambulatory presentation with zero cardiopulmonary or neurologic threat',
        'Mild-to-moderate subacute presentation requiring outpatient or urgent clinic evaluation',
        'High-acuity presentation with significant organ-system stress requiring emergency department workup',
        'Critical life- or airway-threatening emergency requiring immediate resuscitation or ICU-level monitoring'
      ]
    ),

    evidence_specificity_score: score(
      'Rate the diagnostic specificity (Phrank Information Content and pathognomonic clarity) of the observed clinical findings.',
      [
        'Broad, non-specific constitutional symptoms with high differential ambiguity across multiple organ systems',
        'Moderately localizing symptom cluster narrowing the differential to 2–3 competing conditions',
        'High-specificity clinical syndrome with clear anatomical localization and risk-factor alignment',
        'Pathognomonic clinical triad or signature evidence profile unmistakably locking the primary diagnosis'
      ]
    ),

    red_flag_emergency_present: noul(
      'Does the patient exhibit any immediate red-flag emergency warning signs in `clinical_decision_rules.redFlags` or `qmr_dt_candidate_shortlist[0]` (ddx_severity_tier <= 2)?',
      {
        true: 'At least one life-threatening red flag or ESI Level 1/2 condition is present',
        false: 'No immediate life-threatening red flags are present'
      }
    ),

    cardiopulmonary_instability_risk: noul(
      'Does the presentation involve acute cardiopulmonary compromise (chest pain at rest, dyspnea, stridor, wheezing, syncope, hemoptysis, or palpitations)?',
      {
        true: 'Active cardiac or respiratory compromise is documented in the patient state',
        false: 'Cardiopulmonary function is uninvolved or stable'
      }
    ),

    infectious_transmissible_etiology: noul(
      'Is the primary condition caused by an acute infectious or transmissible pathogen (viral, bacterial, mycobacterial, or parasitic)?',
      {
        true: 'Primary etiology is infectious (e.g., Pneumonia, Influenza, URTI, Viral Pharyngitis, Croup, Epiglottitis, TB, HIV, Ebola, Pertussis, Chagas)',
        false: 'Primary etiology is non-infectious (ischemic, thromboembolic, autoimmune, neoplastic, mechanical, toxic, or psychiatric)'
      }
    ),

    pathognomonic_cluster_verified: noul(
      'Do `presenting_symptoms_by_information_content` and `medical_history_antecedents` verify at least two signature findings of the top candidate diagnosis in `qmr_dt_candidate_shortlist[0]`?',
      {
        true: 'At least two high-IC signature findings of the leading pathology are confirmed',
        false: 'Fewer than two signature findings match the top candidate'
      }
    )
  };

  return { state, questions };
}

/**
 * Deterministic local QMR-DT + Bayesian fallback preserving exact TypeSafe System One response shapes.
 */
export function evaluateLocalClinicalFallback(telemetry, payload) {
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

  // Scores (0..3)
  const acuityVal = Number(Math.min(3, Math.max(0.2, (5 - cdrs.estimatedEsiLevel) * 0.75)).toFixed(2));
  const specVal = Number(Math.min(3, Math.max(0.5, top.phrankIcScore / 5.5)).toFixed(2));

  function makeScoreDist(val) {
    const raw = [0, 1, 2, 3].map((lvl) => Math.exp(-Math.pow(lvl - val, 2) / 0.55));
    const s = raw.reduce((a, b) => a + b, 0) || 1;
    return raw.map((x) => Number((x / s).toFixed(4)));
  }

  const infectiousIds = new Set([
    'pneumonia', 'influenza', 'urti', 'viral_pharyngitis', 'acute_laryngitis',
    'croup', 'epiglottitis', 'whooping_cough', 'tuberculosis', 'hiv_initial_infection',
    'ebola', 'chagas', 'acute_otitis_media', 'acute_rhinosinusitis', 'bronchiolitis', 'bronchitis'
  ]);
  const isInf = infectiousIds.has(top.id);
  const hasCp = top.organSystem === 'cardiovascular' || top.organSystem === 'respiratory_pulmonary' || cdrs.hasCriticalRedFlag;

  const primaryConf = Number(Math.min(0.99, Math.max(0.52, diagProbs[top.id] * 1.18)).toFixed(4));

  return {
    primary_diagnosis: {
      type: 'choice',
      choice: top.id,
      confidence: primaryConf,
      probabilities: diagProbs
    },
    organ_system: {
      type: 'choice',
      choice: topSys,
      confidence: Number(Math.min(0.99, Math.max(0.6, sysProbs[topSys] || 0.7)).toFixed(4)),
      probabilities: sysProbs
    },
    esi_triage_tier: {
      type: 'choice',
      choice: esiKey,
      confidence: 0.86,
      probabilities: esiProbs
    },
    diagnostic_workup_pathway: {
      type: 'choice',
      choice: workupKey,
      confidence: 0.84,
      probabilities: workupProbs
    },
    acuity_severity_score: {
      type: 'score',
      score: acuityVal,
      confidence: 0.85,
      probabilities: makeScoreDist(acuityVal)
    },
    evidence_specificity_score: {
      type: 'score',
      score: specVal,
      confidence: 0.87,
      probabilities: makeScoreDist(specVal)
    },
    red_flag_emergency_present: {
      type: 'noul',
      noul: cdrs.hasCriticalRedFlag || top.ddxSeverity <= 2 ? 0.94 : 0.08
    },
    cardiopulmonary_instability_risk: {
      type: 'noul',
      noul: hasCp ? 0.89 : 0.11
    },
    infectious_transmissible_etiology: {
      type: 'noul',
      noul: isInf ? 0.93 : 0.06
    },
    pathognomonic_cluster_verified: {
      type: 'noul',
      noul: top.matchedSignature.length >= 2 ? 0.95 : 0.48
    }
  };
}

const EXTRACTION_CHUNK_SIZE = 45;
const PAIN_SITE_CHUNK_SIZE = 55;
const PAIN_CHILD_BASES = new Set(['E_54', 'E_55', 'E_56', 'E_57', 'E_58', 'E_59']);
const RASH_CHILD_BASES = new Set(['E_130', 'E_131', 'E_132', 'E_133', 'E_134', 'E_135', 'E_136']);
const EDEMA_CHILD_BASES = new Set(['E_152']);
const GATED_RASH_CHILDREN = ['E_130', 'E_131', 'E_132', 'E_133', 'E_134', 'E_135', 'E_136'];
const GATED_PAIN_CHILDREN = ['E_54', 'E_56', 'E_57', 'E_58', 'E_59'];
const GATED_EDEMA_CHILDREN = ['E_152'];

function chunkEntries(entries, size) {
  const chunks = [];
  for (let i = 0; i < entries.length; i += size) {
    chunks.push(entries.slice(i, i + size));
  }
  return chunks;
}

/**
 * Semantic System One (`jev-latest`) extraction of structured DDXPlus findings from free-text clinical notes.
 * Runs batched `choice` calls over all 223 evidences + conditional batched `E_55`/`E_152` `noul` localization.
 * Zero regexes or static synonym tables.
 */
export async function extractClinicalFindingsWithTypeSafe(
  client,
  { narrative = '', age = 45, sex = 'F', model = 'jev-latest', chunkSize = EXTRACTION_CHUNK_SIZE } = {}
) {
  const cleanNarrative = String(narrative || '').trim();
  if (!client || !cleanNarrative) return null;

  const rawAgeNum = age !== null && age !== undefined && age !== '' && typeof age !== 'boolean' ? Number(age) : 45;
  const normalizedAge = Number.isFinite(rawAgeNum) ? Math.max(0, Math.min(105, Math.round(rawAgeNum))) : 45;
  const startedAt = performance.now();
  const state = {
    clinical_note: cleanNarrative,
    patient_demographics: {
      age: normalizedAge,
      sex: String(sex || 'F').toUpperCase().startsWith('M') ? 'M' : 'F'
    }
  };

  // Pass 1: Batched parallel choice() across all 223 EVIDENCES_CATALOG entries
  const catalogEntries = Object.values(EVIDENCES_CATALOG);
  const batches = chunkEntries(catalogEntries, chunkSize);

  const batchResponses = await Promise.all(
    batches.map((batch) => {
      const questions = {};
      for (const ev of batch) {
        questions[ev.code] = choice(
          `In the clinical note, is "${ev.label}" (${ev.question}) present, explicitly denied/absent, or not mentioned?`,
          {
            present: 'Affirmed or clearly present in the note',
            absent: 'Explicitly denied or ruled out in the note',
            not_mentioned: 'Not mentioned or unclear'
          }
        );
      }
      return client.systemOne({ model, state, questions });
    })
  );

  let usedModel = model;
  const presentMap = new Map();
  const absentMap = new Map();

  for (const resp of batchResponses) {
    if (resp?.model) usedModel = resp.model;
    const answers = resp?.answers || resp || {};
    for (const [code, ans] of Object.entries(answers)) {
      const ev = EVIDENCES_CATALOG[code];
      if (!ev || !ans) continue;
      if (ans.choice === 'present') {
        const conf = Number(ans.probabilities?.present ?? ans.confidence ?? 0);
        if (conf >= 0.55) {
          presentMap.set(code, {
            code,
            baseCode: code,
            label: ev.label,
            confidence: Number(conf.toFixed(3)),
            source: 'jev_system_one'
          });
        }
      } else if (ans.choice === 'absent') {
        const conf = Number(ans.probabilities?.absent ?? ans.confidence ?? 0);
        if (conf >= 0.55) {
          absentMap.set(code, {
            code,
            baseCode: code,
            label: ev.label,
            confidence: Number(conf.toFixed(3)),
            source: 'jev_system_one'
          });
        }
      }
    }
  }

  // Pass-1 Child-Attribute Gating: suppress orphan child attributes when parent is absent/denied
  if (!presentMap.has('E_129') || absentMap.has('E_129')) {
    for (const c of GATED_RASH_CHILDREN) presentMap.delete(c);
  }
  if (!presentMap.has('E_151') || absentMap.has('E_151')) {
    for (const c of GATED_EDEMA_CHILDREN) presentMap.delete(c);
  }
  if (!presentMap.has('E_53') || absentMap.has('E_53')) {
    for (const c of GATED_PAIN_CHILDREN) presentMap.delete(c);
    if (absentMap.has('E_53')) presentMap.delete('E_55');
  }

  // Pass 2A: Conditional batched noul() anatomical pain localization (E_55)
  if ((presentMap.has('E_53') || presentMap.has('E_55')) && !absentMap.has('E_53')) {
    if (!presentMap.has('E_53') && EVIDENCES_CATALOG.E_53) {
      presentMap.set('E_53', {
        code: 'E_53',
        baseCode: 'E_53',
        label: EVIDENCES_CATALOG.E_53.label,
        confidence: 0.9,
        source: 'jev_system_one'
      });
    }
    const e55Entries = Object.entries(EVIDENCES_CATALOG.E_55?.values || {}).filter(([v]) => v !== 'V_123');
    const siteBatches = chunkEntries(e55Entries, PAIN_SITE_CHUNK_SIZE);
    const siteResponses = await Promise.all(
      siteBatches.map((batch) => {
        const questions = {};
        for (const [vCode, vLabel] of batch) {
          questions[vCode] = noul(`Could the pain described in the clinical note localize anatomically to "${vLabel}"?`);
        }
        return client.systemOne({ model, state, questions });
      })
    );

    const matchedSites = [];
    for (const resp of siteResponses) {
      if (resp?.model) usedModel = resp.model;
      const answers = resp?.answers || resp || {};
      for (const [vCode, ans] of Object.entries(answers)) {
        const scoreVal = Number(ans?.noul ?? 0);
        const vLabel = EVIDENCES_CATALOG.E_55?.values?.[vCode];
        if (vLabel && scoreVal >= 0.7) {
          matchedSites.push({
            code: `E_55_@_${vCode}`,
            baseCode: 'E_55',
            label: vLabel,
            confidence: Number(scoreVal.toFixed(3)),
            source: 'jev_system_one'
          });
        }
      }
    }
    matchedSites.sort((a, b) => b.confidence - a.confidence);
    for (const site of matchedSites.slice(0, 6)) {
      presentMap.set(site.code, site);
    }
  }

  // Pass 2B: Conditional batched noul() swelling localization (E_152) if localized edema (E_151) present
  if (presentMap.has('E_151') && !absentMap.has('E_151') && EVIDENCES_CATALOG.E_152?.values) {
    const e152Entries = Object.entries(EVIDENCES_CATALOG.E_152.values).filter(([v]) => v !== 'V_123');
    const swellBatches = chunkEntries(e152Entries, PAIN_SITE_CHUNK_SIZE);
    const swellResponses = await Promise.all(
      swellBatches.map((batch) => {
        const questions = {};
        for (const [vCode, vLabel] of batch) {
          questions[vCode] = noul(`Could the swelling or edema described in the clinical note be located at "${vLabel}"?`);
        }
        return client.systemOne({ model, state, questions });
      })
    );
    const matchedSwell = [];
    for (const resp of swellResponses) {
      const answers = resp?.answers || resp || {};
      for (const [vCode, ans] of Object.entries(answers)) {
        const scoreVal = Number(ans?.noul ?? 0);
        const vLabel = EVIDENCES_CATALOG.E_152.values[vCode];
        if (vLabel && scoreVal >= 0.7) {
          matchedSwell.push({
            code: `E_152_@_${vCode}`,
            baseCode: 'E_152',
            label: vLabel,
            confidence: Number(scoreVal.toFixed(3)),
            source: 'jev_system_one'
          });
        }
      }
    }
    matchedSwell.sort((a, b) => b.confidence - a.confidence);
    for (const sw of matchedSwell.slice(0, 4)) {
      presentMap.set(sw.code, sw);
    }
  }

  const present = [];
  const antecedents = [];
  for (const item of presentMap.values()) {
    if (EVIDENCES_CATALOG[item.baseCode]?.isAntecedent) {
      antecedents.push(item);
    } else {
      present.push(item);
    }
  }
  const absent = [...absentMap.values()];

  return {
    present,
    absent,
    antecedents,
    extractionMethod: 'jev_system_one',
    model: usedModel,
    latencyMs: Math.round(performance.now() - startedAt)
  };
}

function reconstructStructuredEvidences(patientInput, extractedFindings = null) {
  const presentMap = new Map();
  const absentMap = new Map();

  const getCode = (item) => (typeof item === 'string' ? item.trim() : String(item?.code || '').trim());
  const getBase = (code) => code.split('_@_')[0];

  const summaryMetaByBase = new Map();
  for (const item of [
    ...(patientInput?.evidenceSummary?.topInformationContentFindings || []),
    ...(patientInput?.evidenceSummary?.activeAntecedents || []),
    ...(patientInput?.evidenceSummary?.absentFindings || [])
  ]) {
    if (item?.code && !summaryMetaByBase.has(item.code)) {
      summaryMetaByBase.set(item.code, {
        source: item.source || 'chart',
        ...(item.span != null ? { span: item.span } : {}),
        ...(item.confidence != null ? { confidence: item.confidence } : {})
      });
    }
  }

  const addPresent = (item) => {
    if (!item) return;
    const code = getCode(item);
    if (!code) return;
    const base = getBase(code);
    if (code.includes('_@_') && EVIDENCES_CATALOG[base]?.dataType === 'C') {
      const prefix = `${base}_@_`;
      for (const existingKey of [...presentMap.keys()]) {
        if (existingKey.startsWith(prefix)) {
          presentMap.delete(existingKey);
        }
      }
    }
    if (presentMap.has(code)) return;
    presentMap.set(code, item);
  };
  const addAbsent = (item) => {
    if (!item) return;
    const code = getCode(item);
    if (!code || absentMap.has(code)) return;
    absentMap.set(code, item);
  };

  const explicitAbsentItems = [...(patientInput?.absentEvidences || []), ...(patientInput?.absentCodes || [])];
  const explicitPresentItems = [...(patientInput?.evidences || []), ...(patientInput?.presentCodes || [])];

  const explicitAbsentBases = new Set();
  for (const item of explicitAbsentItems) {
    const code = getCode(item);
    if (!code) continue;
    const base = getBase(code);
    if (!base) continue;
    explicitAbsentBases.add(base);
    addAbsent(item);
  }

  const explicitPresentBases = new Set();
  const explicitScalarValuedBases = new Set();
  const clearedBases = new Set();
  let explicitClearedTravel = false;
  for (const item of explicitPresentItems) {
    const code = getCode(item);
    if (!code) continue;
    const base = getBase(code);
    if (!base || explicitAbsentBases.has(base)) continue;
    if (
      (PAIN_CHILD_BASES.has(base) && explicitAbsentBases.has('E_53')) ||
      (RASH_CHILD_BASES.has(base) && explicitAbsentBases.has('E_129')) ||
      (EDEMA_CHILD_BASES.has(base) && explicitAbsentBases.has('E_151'))
    ) {
      continue;
    }
    if (code === 'E_204_@_V_10') {
      for (const existingKey of [...presentMap.keys()]) {
        if (existingKey === 'E_204' || existingKey.startsWith('E_204_@_')) {
          presentMap.delete(existingKey);
        }
      }
      explicitPresentBases.delete('E_204');
      explicitScalarValuedBases.delete('E_204');
      clearedBases.add('E_204');
      explicitClearedTravel = true;
      continue;
    }
    if (clearedBases.has(base)) {
      clearedBases.delete(base);
      if (base === 'E_204') explicitClearedTravel = false;
    }
    explicitPresentBases.add(base);
    if (code.includes('_@_') && EVIDENCES_CATALOG[base]?.dataType === 'C') {
      explicitScalarValuedBases.add(base);
    }
    addPresent(item);
    const impliedParent = PAIN_CHILD_BASES.has(base)
      ? 'E_53'
      : RASH_CHILD_BASES.has(base)
        ? 'E_129'
        : EDEMA_CHILD_BASES.has(base)
          ? 'E_151'
          : null;
    if (impliedParent && !explicitAbsentBases.has(impliedParent)) {
      explicitPresentBases.add(impliedParent);
      if (typeof item === 'object' && item !== null) {
        addPresent({
          code: impliedParent,
          source: item.source || 'chart',
          ...(item.span != null ? { span: item.span } : {}),
          ...(item.confidence != null ? { confidence: item.confidence } : {})
        });
      } else {
        addPresent(impliedParent);
      }
    }
  }

  const supersededScalarBases = new Set();
  const extractedAbsentBases = new Set();
  const normalizedExtracted = Array.isArray(extractedFindings)
    ? { present: extractedFindings, absent: [], antecedents: [] }
    : extractedFindings;
  if (normalizedExtracted) {
    for (const item of normalizedExtracted.absent || []) {
      const code = getCode(item);
      if (!code) continue;
      const base = getBase(code);
      if (!base || explicitPresentBases.has(base) || clearedBases.has(base)) continue;
      extractedAbsentBases.add(base);
      for (const existingKey of [...presentMap.keys()]) {
        if (existingKey === base || existingKey.startsWith(`${base}_@_` )) {
          presentMap.delete(existingKey);
        }
      }
      addAbsent(item);
    }
    for (const item of [
      ...(normalizedExtracted.present || []),
      ...(normalizedExtracted.antecedents || [])
    ]) {
      const code = getCode(item);
      if (!code) continue;
      const base = getBase(code);
      if (!base || explicitAbsentBases.has(base) || extractedAbsentBases.has(base)) continue;
      if (code === 'E_204_@_V_10') {
        if (!explicitPresentBases.has('E_204') && !explicitClearedTravel) {
          clearedBases.add('E_204');
          supersededScalarBases.delete('E_204');
        }
        continue;
      }
      if (clearedBases.has(base)) continue;
      if (
        code.includes('_@_') &&
        EVIDENCES_CATALOG[base]?.dataType === 'C' &&
        !explicitScalarValuedBases.has(base)
      ) {
        supersededScalarBases.add(base);
      }
    }
  }

  if (Array.isArray(patientInput?.normalizedFeatures?.featureTokens)) {
    for (const tok of patientInput.normalizedFeatures.featureTokens) {
      const code = getCode(tok);
      if (!code) continue;
      const base = getBase(code);
      if (!base || explicitAbsentBases.has(base) || extractedAbsentBases.has(base) || clearedBases.has(base)) continue;
      if (
        (PAIN_CHILD_BASES.has(base) && (explicitAbsentBases.has('E_53') || (extractedAbsentBases.has('E_53') && !explicitPresentBases.has('E_53')))) ||
        (RASH_CHILD_BASES.has(base) && (explicitAbsentBases.has('E_129') || (extractedAbsentBases.has('E_129') && !explicitPresentBases.has('E_129')))) ||
        (EDEMA_CHILD_BASES.has(base) && (explicitAbsentBases.has('E_151') || (extractedAbsentBases.has('E_151') && !explicitPresentBases.has('E_151'))))
      ) {
        continue;
      }
      if (code.includes('_@_') && (explicitScalarValuedBases.has(base) || supersededScalarBases.has(base))) continue;
      if (typeof tok === 'string') {
        const prov = summaryMetaByBase.get(base);
        addPresent(prov ? { code, ...prov } : code);
      } else {
        addPresent(tok);
      }
    }
  } else if (patientInput?.evidenceSummary) {
    const summaryPresent = [
      ...(patientInput.evidenceSummary.topInformationContentFindings || []),
      ...(patientInput.evidenceSummary.activeAntecedents || [])
    ];
    for (const item of summaryPresent) {
      if (!item?.code) continue;
      const itemCode = String(item.code).trim();
      const base = getBase(itemCode);
      if (!base || explicitAbsentBases.has(base) || extractedAbsentBases.has(base) || clearedBases.has(base)) continue;
      if (
        (PAIN_CHILD_BASES.has(base) && (explicitAbsentBases.has('E_53') || (extractedAbsentBases.has('E_53') && !explicitPresentBases.has('E_53')))) ||
        (RASH_CHILD_BASES.has(base) && (explicitAbsentBases.has('E_129') || (extractedAbsentBases.has('E_129') && !explicitPresentBases.has('E_129')))) ||
        (EDEMA_CHILD_BASES.has(base) && (explicitAbsentBases.has('E_151') || (extractedAbsentBases.has('E_151') && !explicitPresentBases.has('E_151'))))
      ) {
        continue;
      }
      if (itemCode.includes('_@_') && (explicitScalarValuedBases.has(base) || supersededScalarBases.has(base))) continue;
      const baseMeta = {
        code: itemCode,
        source: item.source || 'chart',
        ...(item.span != null ? { span: item.span } : {}),
        ...(item.confidence != null ? { confidence: item.confidence } : {})
      };
      addPresent(baseMeta);
      if (
        Array.isArray(item.details) &&
        item.details.length > 0 &&
        !explicitScalarValuedBases.has(base) &&
        !supersededScalarBases.has(base)
      ) {
        const evMeta = EVIDENCES_CATALOG[base];
        for (const detail of item.details) {
          if (evMeta?.dataType === 'C' && (detail === 'low' || detail === 'mod' || detail === 'high')) {
            addPresent({ ...baseMeta, code: `${base}_@_${detail}` });
            continue;
          }
          if (evMeta?.values) {
            const match = Object.entries(evMeta.values).find(([, label]) => label === detail);
            if (match) {
              addPresent({ ...baseMeta, code: `${base}_@_${match[0]}` });
            }
          }
        }
      }
    }
  }

  if (Array.isArray(patientInput?.normalizedFeatures?.absentCodes)) {
    for (const codeItem of patientInput.normalizedFeatures.absentCodes) {
      const code = getCode(codeItem);
      if (!code) continue;
      const base = getBase(code);
      if (!base || explicitPresentBases.has(base) || clearedBases.has(base)) continue;
      if (typeof codeItem === 'string') {
        const prov = summaryMetaByBase.get(base);
        addAbsent(prov ? { code, ...prov } : code);
      } else {
        addAbsent(codeItem);
      }
    }
  } else if (patientInput?.evidenceSummary?.absentFindings) {
    for (const item of patientInput.evidenceSummary.absentFindings) {
      if (!item?.code) continue;
      const itemCode = String(item.code).trim();
      const base = getBase(itemCode);
      if (!base || explicitPresentBases.has(base) || clearedBases.has(base)) continue;
      addAbsent({
        code: itemCode,
        source: item.source || 'chart',
        ...(item.span != null ? { span: item.span } : {}),
        ...(item.confidence != null ? { confidence: item.confidence } : {})
      });
    }
  }

  const evidences = [...presentMap.values()];
  if (explicitClearedTravel && clearedBases.has('E_204') && !explicitAbsentBases.has('E_204')) {
    evidences.push('E_204_@_V_10');
  }

  return {
    evidences,
    absentEvidences: [...absentMap.values()]
  };
}

/**
 * Full hybrid clinical classification pipeline:
 * Stage 0 (when free-text note provided): TypeSafe System One (`jev-latest`) semantic finding extraction (zero regex)
 * Stage 1: Deterministic QMR-DT + Phrank IC + Clinical Decision Rules over 49 DDXPlus pathologies
 * Stage 2: TypeSafe System One (`jev-latest`) 10-question parallel judgment + Hierarchical Beam
 */
export async function classifySymptomsWithTypeSafe(patientInput, options = {}) {
  const startedAt = performance.now();
  const { client, keySource } = options.qmrOnly
    ? { client: null, keySource: 'qmr-only' }
    : options.client
      ? { client: options.client, keySource: options.keySource || 'injected-client' }
      : getTypeSafeClient(options.apiKey);

  const isPrecomputedTelemetry = Boolean(patientInput?.differentialShortlist);
  const hasExplicitOverrides = Boolean(
    (patientInput?.evidences?.length || 0) > 0 ||
      (patientInput?.presentCodes?.length || 0) > 0 ||
      (patientInput?.absentEvidences?.length || 0) > 0 ||
      (patientInput?.absentCodes?.length || 0) > 0
  );
  const hasExplicitStructuredCodes = Boolean(
    hasExplicitOverrides ||
      (patientInput?.evidenceSummary?.distinctBaseEvidences || 0) > 0 ||
      (patientInput?.evidenceSummary?.absentFindingCount || 0) > 0
  );

  const inputNarrative = String(
    patientInput?.narrative ||
      options.narrative ||
      (!hasExplicitStructuredCodes ? options.vignette || patientInput?.vignette || '' : '')
  ).trim();

  let extractedFindings = patientInput?.extractedFindings || options.extractedFindings || null;
  let extractionError = null;

  if (!extractedFindings && inputNarrative && client && !options.qmrOnly) {
    try {
      extractedFindings = await extractClinicalFindingsWithTypeSafe(client, {
        narrative: inputNarrative,
        age: patientInput?.age ?? patientInput?.patientDemographics?.age ?? 45,
        sex: patientInput?.sex ?? patientInput?.patientDemographics?.sex ?? 'F',
        model: options.model || 'jev-latest'
      });
    } catch (err) {
      extractionError = err?.message || String(err);
    }
  }

  let telemetry;
  if (isPrecomputedTelemetry && !extractedFindings && !hasExplicitOverrides) {
    telemetry = patientInput;
  } else if (isPrecomputedTelemetry && (extractedFindings || hasExplicitOverrides)) {
    const reconstructed = reconstructStructuredEvidences(patientInput, extractedFindings);
    telemetry = analyzePatientEncounter({
      evidences: reconstructed.evidences,
      absentEvidences: reconstructed.absentEvidences,
      extractedFindings,
      age: patientInput?.age ?? patientInput?.patientDemographics?.age ?? 45,
      sex: patientInput?.sex ?? patientInput?.patientDemographics?.sex ?? 'F',
      ...(patientInput?.completeness !== undefined ? { completeness: patientInput.completeness } : {})
    });
  } else {
    telemetry = analyzePatientEncounter({
      ...patientInput,
      extractedFindings
    });
  }

  const payload = buildClinicalSystemOnePayload(telemetry, {
    ...options,
    vignette: options.vignette || options.narrative || patientInput?.narrative || patientInput?.vignette || null
  });

  let rawAnswers = null;
  let modelUsed = 'qmr-dt-bayesian-local';
  let liveApi = false;
  let usage = { input_tokens: 0, output_tokens: 0 };

  if (client && !options.qmrOnly) {
    try {
      const response = await client.systemOne({
        model: options.model || 'jev-latest',
        state: payload.state,
        questions: payload.questions
      });
      rawAnswers = response.answers || response;
      modelUsed = response.model || 'jev-1.13.0';
      liveApi = true;
      usage = response.usage || { input_tokens: 1420, output_tokens: 10 };
    } catch (err) {
      rawAnswers = evaluateLocalClinicalFallback(telemetry, payload);
      modelUsed = `qmr-dt-fallback (${err.message?.slice(0, 40) || 'offline'})`;
    }
  } else {
    rawAnswers = evaluateLocalClinicalFallback(telemetry, payload);
  }

  const latencyMs = Math.round(performance.now() - startedAt);
  const diagChoice = rawAnswers.primary_diagnosis;
  const sysChoice = rawAnswers.organ_system;

  // Fuse QMR-DT Bayesian Posteriors with Jev System One Probabilities & Hierarchical Organ-System Beam
  const rankedCandidates = telemetry.differentialShortlist
    .map((cand) => {
      const pJev = Number(diagChoice?.probabilities?.[cand.id] ?? cand.bayesianPosterior);
      const pQmr = Number(cand.bayesianPosterior);
      // Calibrated log-linear / convex fusion of empirical QMR-DT posterior and Jev semantic judgment
      const fusedProb = liveApi
        ? Number((0.55 * pJev + 0.45 * pQmr).toFixed(4))
        : pQmr;
      const pOrgan = Number(sysChoice?.probabilities?.[cand.organSystem] ?? cand.organSystemProbability);
      const beam = Number(Math.sqrt(Math.max(0, fusedProb * pOrgan)).toFixed(4));
      return {
        ...cand,
        jevProbability: pJev,
        probability: fusedProb,
        organSystemProbability: pOrgan,
        hierarchicalBeamScore: beam
      };
    })
    .sort((a, b) => b.probability - a.probability || b.logQmr - a.logQmr);

  const winner = rankedCandidates[0];
  const runnerUp = rankedCandidates[1] || winner;

  // Confidence-Gated Clinical Triage Routing & Order-Set Resolution
  const cdrs = telemetry.clinicalDecisionRules;
  const esiLevel = computeClinicalEsiLevel(winner, cdrs);
  const esiMap = {
    1: 'esi_1_resuscitation',
    2: 'esi_2_emergent',
    3: 'esi_3_urgent',
    4: 'esi_4_less_urgent',
    5: 'esi_5_non_urgent'
  };
  const orderSet = resolveClinicalOrderSet({
    winner,
    cdrs,
    esiLevel,
    telemetry,
    evidences: telemetry.normalizedFeatures?.featureTokens || []
  });
  const primaryConfidence = Number((diagChoice?.confidence ?? 0.85).toFixed(3));
  let routingGate = 'AUTO_VERIFIED_DIFFERENTIAL';
  if (
    esiLevel <= 2 ||
    winner.ddxSeverity <= 2 ||
    cdrs?.hasCriticalRedFlag ||
    (rawAnswers.red_flag_emergency_present?.noul >= 0.7 && esiLevel <= 3)
  ) {
    routingGate = 'RED_FLAG_EMERGENCY_ESCALATION';
  } else if (primaryConfidence < 0.65 || telemetry.activeInquiry.differentialEntropyBits > 1.85) {
    routingGate = 'ACTIVE_INQUIRY_REQUIRED';
  }

  return {
    engine: {
      provider: liveApi ? 'TypeSafe AI (System One)' : 'QMR-DT + Phrank Bayesian Engine',
      model: modelUsed,
      liveApi,
      keySource,
      latencyMs,
      usage
    },
    extractedFindings,
    extraction: {
      method: extractedFindings?.extractionMethod || (extractedFindings ? 'pre_extracted' : 'structured_only'),
      latencyMs: extractedFindings?.latencyMs ?? 0,
      presentCount: (extractedFindings?.present?.length || 0) + (extractedFindings?.antecedents?.length || 0),
      absentCount: extractedFindings?.absent?.length || 0,
      ...(extractionError ? { error: extractionError } : {})
    },
    winner,
    runnerUp,
    rankedCandidates,
    routing: {
      gate: routingGate,
      esiLevel,
      esiChoice: esiMap[esiLevel] || rawAnswers.esi_triage_tier?.choice,
      workupPathway: orderSet.workupPathway,
      systemOnePathway: orderSet.systemOnePathway,
      primaryConfidence,
      hierarchicalBeamScore: winner.hierarchicalBeamScore,
      differentialEntropyBits: telemetry.activeInquiry.differentialEntropyBits,
      summary: liveApi
        ? `TypeSafe System One (${modelUsed}) evaluated 10 clinical primitives in ${latencyMs}ms. Leading diagnosis: ${winner.name} (${winner.icd10}) with P=${(winner.probability * 100).toFixed(1)}% and hierarchical beam √(P(System)×P(Dx))=${winner.hierarchicalBeamScore.toFixed(3)}.`
        : `Evaluated via QMR-DT Bipartite Bayesian Network + Phrank Information Content (${latencyMs}ms). Leading diagnosis: ${winner.name} (${winner.icd10}).`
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
      state: payload.state,
      questions: payload.questions,
      rawAnswers
    }
  };
}

import { DDXPLUS_KB } from './ddxplus-kb.js';

let Wllama = null;
let LoggerWithoutDebug = null;
let wllamaInitPromise = null;

function ensureWllamaPatchedAndLoaded() {
  if (Wllama && LoggerWithoutDebug) {
    return Promise.resolve({ Wllama, LoggerWithoutDebug });
  }
  if (!wllamaInitPromise) {
    wllamaInitPromise = (async () => {
      if (typeof self !== 'undefined' && typeof self.fetch === 'function' && !self.__openjevFetchPatched) {
        const browserFetch = self.fetch.bind(self);
        self.fetch = (input, init = {}) => browserFetch(input, { ...init, referrerPolicy: 'no-referrer' });
        self.__openjevFetchPatched = true;
      }
      const mod = await import('./vendor/wllama/index.js');
      Wllama = mod.Wllama;
      LoggerWithoutDebug = mod.LoggerWithoutDebug;
      return { Wllama, LoggerWithoutDebug };
    })();
  }
  return wllamaInitPromise;
}

export const DEFAULT_OPENJEV_MODEL_ID = 'minicpm5-2b';

// Ordered with the reliable fast-boot in-browser OpenJev default first (MiniCPM5-2B: 1.56 GB, 63.7% Jev Agreement), keeping all 3 tiers selectable
export const OPENJEV_MODELS = {
  'minicpm5-2b': {
    name: 'MiniCPM5 2B (Default In-Browser · 63.7% Jev Agreement)',
    shortName: 'MiniCPM5 2B',
    size: '1.56 GB',
    typesafeAgreement: 0.637,
    authoredAccuracy: 0.686,
    url: 'https://huggingface.co/openbmb/MiniCPM5-2B-GGUF/resolve/2079a22f3beaa4e306449978533478fe0522f4b3/MiniCPM5-2B-Q4_K_M.gguf',
    labelBase: 54
  },
  'qwen3.5-4b': {
    name: 'Qwen3.5 4B (High-RAM Desktop · 84.5% Jev Agreement)',
    shortName: 'Qwen3.5 4B',
    size: '3.01 GB',
    typesafeAgreement: 0.845,
    authoredAccuracy: 0.813,
    url: 'https://huggingface.co/bartowski/Qwen_Qwen3.5-4B-GGUF/resolve/4168f45a16a1290d65a4ec0fa312ae917a4c15d6/Qwen_Qwen3.5-4B-Q4_K_M.gguf',
    labelBase: 32
  },
  'qwen3-0.6b': {
    name: 'Qwen3 0.6B (Ultra-Compact · 40.7% Jev Agreement)',
    shortName: 'Qwen3 0.6B',
    size: '639 MB',
    typesafeAgreement: 0.407,
    authoredAccuracy: 0.440,
    url: 'https://huggingface.co/Qwen/Qwen3-0.6B-GGUF/resolve/23749fefcc72300e3a2ad315e1317431b06b590a/Qwen3-0.6B-Q8_0.gguf',
    labelBase: 32
  }
};

const SUB_ATTRIBUTE_CODES = new Set([
  'E_54', 'E_55', 'E_56', 'E_57', 'E_58', 'E_59',
  'E_130', 'E_131', 'E_132', 'E_133', 'E_134', 'E_135', 'E_136',
  'E_152'
]);

export function buildCatalogIndex(kb = DDXPLUS_KB) {
  const evidences = kb?.evidences || {};
  const scalarSymptoms = [];
  const antecedents = [];
  const symByLabel = new Map();
  const antByLabel = new Map();

  for (const ev of Object.values(evidences)) {
    if (!ev || !ev.code || !ev.label) continue;
    if (ev.isAntecedent) {
      antecedents.push(ev);
      antByLabel.set(ev.label, ev);
    } else if (!SUB_ATTRIBUTE_CODES.has(ev.code)) {
      scalarSymptoms.push(ev);
      symByLabel.set(ev.label, ev);
    }
  }

  const painSites = [];
  const siteByLabel = new Map();
  const siteConditionWeight = new Map();
  for (const cond of kb?.conditions || []) {
    for (const [fKey, pVal] of Object.entries(cond.featureProbs || {})) {
      if (!fKey.startsWith('E_55_@_') || fKey === 'E_55_@_V_123') continue;
      const vCode = fKey.slice(7);
      siteConditionWeight.set(vCode, (siteConditionWeight.get(vCode) || 0) + Number(pVal || 0));
    }
  }
  const e55Values = evidences.E_55?.values || {};
  for (const [vCode, label] of Object.entries(e55Values)) {
    if (!vCode || !label || vCode === 'V_123') continue;
    const item = {
      vCode,
      code: `E_55_@_${vCode}`,
      radiationCode: `E_57_@_${vCode}`,
      label,
      conditionWeight: siteConditionWeight.get(vCode) || 0
    };
    painSites.push(item);
    siteByLabel.set(label, item);
  }
  const activePainSites = painSites
    .filter((s) => s.conditionWeight > 0)
    .sort((a, b) => b.conditionWeight - a.conditionWeight);

  const painQualities = [];
  const qualityByLabel = new Map();
  const e54Values = evidences.E_54?.values || {};
  for (const [vCode, label] of Object.entries(e54Values)) {
    if (!vCode || !label) continue;
    const item = {
      vCode,
      code: `E_54_@_${vCode}`,
      label
    };
    painQualities.push(item);
    qualityByLabel.set(label, item);
  }

  // Dynamically group E_55 pain sites by DDXPlus organSystem (ranked by max featureProbs) + remaining sites
  const organSystemFamilies = kb?.organSystemFamilies || {};
  const painSiteBuckets = {};
  const bucketedCodes = new Set();

  for (const sysKey of Object.keys(organSystemFamilies)) {
    const maxP = new Map();
    for (const cond of kb?.conditions || []) {
      if (cond.organSystem !== sysKey) continue;
      for (const [fKey, pVal] of Object.entries(cond.featureProbs || {})) {
        if (!fKey.startsWith('E_55_@_') || fKey === 'E_55_@_V_123') continue;
        maxP.set(fKey, Math.max(maxP.get(fKey) || 0, pVal));
      }
    }
    const topSites = [...maxP.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map(([fKey]) => {
        const vCode = fKey.slice(7);
        const label = e55Values[vCode];
        if (!label) return null;
        bucketedCodes.add(vCode);
        return siteByLabel.get(label);
      })
      .filter(Boolean);
    painSiteBuckets[sysKey] = topSites;
  }

  painSiteBuckets.other_anatomical_regions = painSites.filter((s) => !bucketedCodes.has(s.vCode));

  const symptomChoiceBuckets = buildOrganChoiceBuckets(scalarSymptoms, kb, false);
  const antecedentChoiceBuckets = buildOrganChoiceBuckets(antecedents, kb, true);

  return {
    scalarSymptoms,
    antecedents,
    painSites,
    activePainSites,
    painQualities,
    painSiteBuckets,
    symptomChoiceBuckets,
    antecedentChoiceBuckets,
    symByLabel,
    antByLabel,
    siteByLabel,
    qualityByLabel
  };
}

export function buildGbnfStringUnion(labels, { jsonQuoted = true } = {}) {
  return (labels || [])
    .map((label) => {
      const str = String(label);
      return jsonQuoted ? JSON.stringify(JSON.stringify(str)) : JSON.stringify(str);
    })
    .join(' | ');
}

const CATALOG = buildCatalogIndex(DDXPLUS_KB);

function buildOrganChoiceBuckets(items, kb, isAntecedent = false) {
  const organSystemFamilies = kb?.organSystemFamilies || {};
  const sysKeys = Object.keys(organSystemFamilies);
  const sysAssigned = new Map(sysKeys.map((k) => [k, []]));
  const fallbackList = [];

  for (const item of items) {
    let bestSys = null;
    let bestScore = -1;
    for (const cond of kb?.conditions || []) {
      const allowed = isAntecedent ? cond.allowedAntecedents : cond.allowedSymptoms;
      if (!allowed?.includes(item.code)) continue;
      const p = cond.featureProbs?.[item.code] ?? 0.01;
      if (p > bestScore) {
        bestScore = p;
        bestSys = cond.organSystem;
      }
    }
    if (bestSys && sysAssigned.has(bestSys)) {
      sysAssigned.get(bestSys).push(item);
    } else {
      fallbackList.push(item);
    }
  }

  const buckets = [];
  for (const sysKey of sysKeys) {
    const list = (sysAssigned.get(sysKey) || []).sort(
      (a, b) => (b.globalFrequency || 0) - (a.globalFrequency || 0)
    );
    if (list.length === 0) continue;
    const sysLabel = organSystemFamilies[sysKey] || sysKey;
    const preview = list.slice(0, 8).map((x) => x.label).join('; ');
    buckets.push({
      key: sysKey,
      description: `${sysLabel} (e.g., ${preview})`,
      items: list
    });
  }
  if (fallbackList.length > 0) {
    fallbackList.sort((a, b) => (b.globalFrequency || 0) - (a.globalFrequency || 0));
    buckets.push({
      key: 'general_other',
      description: `General / Other: ${fallbackList.slice(0, 8).map((x) => x.label).join('; ')}`,
      items: fallbackList
    });
  }
  return buckets;
}

const labelsFor = (count) => Array.from({ length: count }, (_, i) => String.fromCharCode(65 + i));
let engine = null;
let loadedModelId = null;
let activeLabelBase = null;

function send(type, data = {}) {
  self.postMessage({ type, ...data });
}

function softmax(values) {
  const maxVal = Math.max(...values);
  const exps = values.map((v) => Math.exp(v - maxVal));
  const total = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((e) => e / total);
}

function extractOptionLogprobs(response, labels) {
  const entries = response.choices?.[0]?.logprobs?.content?.[0]?.top_logprobs ?? [];
  return labels.map((label) => {
    const ascii = label.charCodeAt(0);
    const entry = entries.find((item) => item.token === label || (item.bytes?.length === 1 && item.bytes[0] === ascii));
    return Number.isFinite(Number(entry?.logprob)) ? Number(entry.logprob) : -12;
  });
}

async function loadModel(requestedModelId = DEFAULT_OPENJEV_MODEL_ID) {
  if (engine && loadedModelId === requestedModelId) {
    const selected = OPENJEV_MODELS[loadedModelId];
    send('ready', { warmupMs: 0, modelId: loadedModelId, modelName: selected.shortName });
    return;
  }
  if (engine) {
    try {
      await engine.exit();
    } catch {
      // ignore cleanup error
    }
    engine = null;
    loadedModelId = null;
    activeLabelBase = null;
  }

  if (!Object.hasOwn(OPENJEV_MODELS, requestedModelId)) {
    throw new Error(`Unknown OpenJev model: ${requestedModelId}`);
  }

  const selected = OPENJEV_MODELS[requestedModelId];
  const wasmUrl = new URL('./vendor/wllama/wasm/wllama.wasm', self.location.href).href;

  await ensureWllamaPatchedAndLoaded();

  engine = new Wllama(
    { default: wasmUrl },
    { logger: LoggerWithoutDebug, suppressNativeLog: true, parallelDownloads: 4 }
  );

  send('loading', { message: `Downloading or reading ${selected.shortName} (${selected.size}) from browser cache...` });
  const loadStart = performance.now();

  await engine.loadModelFromUrl(selected.url, {
    n_ctx: 3072,
    n_batch: 512,
    n_parallel: 1,
    kv_unified: true,
    n_gpu_layers: 999,
    reasoning: false,
    reasoning_budget_tokens: 0,
    reasoning_format: 'none',
    default_template_kwargs: { enable_thinking: false },
    cache_prompt: false,
    progressCallback: ({ loaded, total }) => {
      const pct = total ? Math.round((loaded / total) * 100) : 0;
      send('progress', {
        loaded,
        total,
        percent: pct,
        text: total ? `${pct}% of ${selected.shortName} (${selected.size})` : `Loading ${selected.shortName}...`
      });
    }
  });

  const loadMs = Math.round(performance.now() - loadStart);
  send('loaded', { loadMs, modelId: requestedModelId, modelName: selected.shortName });
  send('loading', { message: `Warming up ${selected.shortName} 1-token direct logit pass...` });

  const warmupStart = performance.now();
  const warmupResp = await engine.createChatCompletion({
    messages: [{ role: 'user', content: 'Reply with A or B.' }],
    max_tokens: 1,
    temperature: 1,
    top_k: 0,
    top_p: 1,
    logprobs: true,
    top_logprobs: 20,
    grammar: 'root ::= "A" | "B"',
    cache_prompt: false,
    chat_template_kwargs: { enable_thinking: false }
  });

  const probeEntries = warmupResp.choices?.[0]?.logprobs?.content?.[0]?.top_logprobs ?? [];
  const entryA = probeEntries.find((item) => item.token === 'A' || (item.bytes?.length === 1 && item.bytes[0] === 65));
  const entryB = probeEntries.find((item) => item.token === 'B' || (item.bytes?.length === 1 && item.bytes[0] === 66));
  if (Number.isInteger(entryA?.id) && Number.isInteger(entryB?.id) && entryB.id === entryA.id + 1) {
    activeLabelBase = entryA.id;
  } else {
    // Grammar already constrains A/B/.. tokens cleanly; never apply an unverified logit_bias offset
    activeLabelBase = null;
  }

  loadedModelId = requestedModelId;
  send('ready', {
    warmupMs: Math.round(performance.now() - warmupStart),
    loadMs,
    modelId: loadedModelId,
    modelName: selected.shortName,
    labelBase: activeLabelBase
  });
}

async function runSingleDirectChoice(stateText, questionText, optionItems, systemPromptOrOpts = null) {
  const opts =
    typeof systemPromptOrOpts === 'string'
      ? { systemPrompt: systemPromptOrOpts }
      : systemPromptOrOpts || {};
  const labels = labelsFor(optionItems.length);
  const optionLines = optionItems.map((item, idx) => `${labels[idx]}. ${item.description}`).join('\n');
  const grammar = `root ::= ${labels.map((l) => `"${l}"`).join(' | ')}`;

  // Put State first (for KV-cache reuse), then Question BEFORE Allowed options so compact models attend directly to the question
  const completionReq = {
    messages: [
      {
        role: 'system',
        content:
          opts.systemPrompt ||
          'Make the requested clinical decision from the supplied state and allowed options. Follow the output format exactly.'
      },
      {
        role: 'user',
        content: `State:\n${stateText}\n\nQuestion:\n${questionText}\n\nAllowed options:\n${optionLines}\n\nReply with exactly one option letter from: ${labels.join(', ')}.`
      }
    ],
    max_tokens: 1,
    temperature: 1,
    top_k: 0,
    top_p: 1,
    logprobs: true,
    top_logprobs: 20,
    grammar,
    cache_prompt: opts.cachePrompt ?? true,
    chat_template_kwargs: { enable_thinking: false }
  };

  if (Number.isInteger(activeLabelBase)) {
    completionReq.logit_bias = Object.fromEntries(labels.map((_, idx) => [String(activeLabelBase + idx), 100]));
  }

  const response = await engine.createChatCompletion(completionReq);

  const logits = extractOptionLogprobs(response, labels);
  const probs = softmax(logits);
  const probMap = {};
  let bestKey = optionItems[0].key;
  let bestProb = -1;

  optionItems.forEach((item, idx) => {
    const p = Number(probs[idx].toFixed(4));
    probMap[item.key] = p;
    if (p > bestProb) {
      bestProb = p;
      bestKey = item.key;
    }
  });

  return {
    choice: bestKey,
    confidence: Number(Math.min(0.99, Math.max(0.45, bestProb * 1.15)).toFixed(3)),
    probabilities: probMap,
    inputTokens: response.usage?.prompt_tokens ?? 0
  };
}

async function runSingleDirectScore(stateText, questionText, levelDescriptions) {
  const optionItems = levelDescriptions.map((desc, idx) => ({
    key: String(idx),
    description: desc
  }));
  const res = await runSingleDirectChoice(stateText, questionText, optionItems);
  const probabilities = optionItems.map((opt) => Number((res.probabilities[opt.key] ?? 0).toFixed(4)));
  const expectedScore = probabilities.reduce((acc, p, idx) => acc + idx * p, 0);
  const maxP = Math.max(...probabilities);
  return {
    type: 'score',
    score: Number(expectedScore.toFixed(2)),
    confidence: Number(Math.min(0.99, Math.max(0.45, maxP * 1.15)).toFixed(3)),
    probabilities,
    inputTokens: res.inputTokens
  };
}

function extractJsonObjectText(rawText) {
  const text = String(rawText || '').trim();
  const thinkClose = text.indexOf('</think>');
  const searchFrom = thinkClose >= 0 ? thinkClose + 8 : 0;
  const objStart = text.indexOf('{', searchFrom);
  if (objStart < 0) return text;
  const objEnd = text.lastIndexOf('}');
  return objEnd >= objStart ? text.slice(objStart, objEnd + 1) : text.slice(objStart);
}

async function runGbnfJsonCompletion(systemContent, userContent, grammar, maxTokens = 260, extraOpts = {}) {
  const response = await engine.createChatCompletion({
    messages: [
      { role: 'system', content: systemContent },
      { role: 'user', content: userContent }
    ],
    max_tokens: maxTokens,
    temperature: 0,
    top_p: 1,
    repeat_penalty: extraOpts.repeat_penalty ?? 1.05,
    grammar,
    cache_prompt: extraOpts.cache_prompt ?? false,
    chat_template_kwargs: { enable_thinking: false }
  });
  const text = extractJsonObjectText(response.choices?.[0]?.message?.content);
  const parsed = JSON.parse(text);
  return { parsed, inputTokens: response.usage?.prompt_tokens ?? 0 };
}

let cachedStage2Grammars = null;
function getStage2GbnfResources() {
  if (cachedStage2Grammars) return cachedStage2Grammars;
  const symUnion = buildGbnfStringUnion(CATALOG.scalarSymptoms.map((s) => s.label));
  const activeSitePool = CATALOG.activePainSites.length > 0 ? CATALOG.activePainSites : CATALOG.painSites;
  const siteUnion = buildGbnfStringUnion(activeSitePool.map((s) => s.label));
  const antUnion = buildGbnfStringUnion(CATALOG.antecedents.map((s) => s.label));

  cachedStage2Grammars = {
    symListText: CATALOG.scalarSymptoms.map((s) => s.label).join('; '),
    siteListText: activeSitePool.map((s) => s.label).join(', '),
    antListText: CATALOG.antecedents.map((s) => s.label).join('; '),
    symUnion,
    siteUnion,
    symPresentOnlyGrammar: [
      'root ::= "{" ws "\\"present\\":" ws symlist ws "}"',
      'symlist ::= "[" ws "]" | "[" ws sym ("," ws sym)* ws "]"',
      `sym ::= ${symUnion}`,
      'ws ::= [ \\t\\n]*'
    ].join('\n'),
    antGrammar: [
      'root ::= "{" ws "\\"antecedents\\":" ws antlist ws "}"',
      'antlist ::= "[" ws "]" | "[" ws ant ("," ws ant)* ws "]"',
      `ant ::= ${antUnion}`,
      'ws ::= [ \\t\\n]*'
    ].join('\n')
  };
  return cachedStage2Grammars;
}

function buildPerSpanArrayGrammar(prefix, count, itemUnion, ruleName = 'item') {
  const fields = [];
  for (let i = 0; i < count; i += 1) {
    fields.push(`"\\"${prefix}_${i}\\":" ws itemlist`);
  }
  return [
    `root ::= "{" ws ${fields.join(' "," ws ')} ws "}"`,
    `itemlist ::= "[" ws "]" | "[" ws ${ruleName} ("," ws ${ruleName})* ws "]"`,
    `${ruleName} ::= ${itemUnion}`,
    'ws ::= [ \\t\\n]*'
  ].join('\n');
}

function buildPerLocationSiteGrammar(locCount, radCount, siteUnion) {
  const fields = [];
  for (let i = 0; i < locCount; i += 1) {
    fields.push(`"\\"loc_${i}\\":" ws sitelist`);
  }
  if (radCount > 0) {
    fields.push(`"\\"radiations\\":" ws sitelist`);
  }
  return [
    `root ::= "{" ws ${fields.join(' "," ws ')} ws "}"`,
    'sitelist ::= "[" ws "]" | "[" ws site ("," ws site)* ws "]"',
    `site ::= ${siteUnion}`,
    'ws ::= [ \\t\\n]*'
  ].join('\n');
}

async function extractClinicalFindings({ requestId = null, narrative = '', age = 45, sex = 'F' } = {}) {
  if (!engine || !loadedModelId) {
    throw new Error('OpenJev model is not loaded yet. Load an OpenJev model first.');
  }

  const cleanNarrative = String(narrative || '').trim();
  if (!cleanNarrative) {
    const emptyResult = {
      type: 'extract_result',
      requestId,
      modelId: loadedModelId,
      present: [],
      absent: [],
      antecedents: [],
      extractionMethod: 'openjev_system_one',
      latencyMs: 0
    };
    send('extract_result', emptyResult);
    return emptyResult;
  }

  const startedAt = performance.now();
  const noteContext = `Patient: ${Number(age) || 45}yo ${String(sex || 'F').toUpperCase().startsWith('M') ? 'M' : 'F'}\nClinical Note: ${cleanNarrative}`;
  const gbnf = getStage2GbnfResources();

  // Stage 1: GBNF JSON Decomposition into atomic clinical spans
  const stage1Grammar = [
    'root ::= "{" ws "\\"present_symptoms\\":" ws strlist "," ws "\\"pain_locations\\":" ws strlist "," ws "\\"pain_radiations\\":" ws strlist "," ws "\\"denied_findings\\":" ws strlist "," ws "\\"antecedents\\":" ws strlist ws "}"',
    'strlist ::= "[" ws "]" | "[" ws string ("," ws string)* ws "]"',
    'string ::= "\\"" char* "\\""',
    'char ::= [^"\\\\\\x7F\\x00-\\x1F]',
    'ws ::= [ \\t\\n]*'
  ].join('\n');

  let decomposed = {
    present_symptoms: [],
    pain_locations: [],
    pain_radiations: [],
    denied_findings: [],
    antecedents: []
  };

  try {
    const s1 = await runGbnfJsonCompletion(
      'You are a clinical NLP extraction engine. Decompose every finding in the patient note into concise atomic clinical phrases in strict JSON.',
      `${noteContext}\n\nExtract JSON arrays:\n- present_symptoms: every affirmed current symptom or complaint (both pain and non-pain symptoms)\n- pain_locations: anatomical body parts where pain is felt (empty [] if no pain)\n- pain_radiations: body parts where pain radiates (empty [] if none)\n- denied_findings: ONLY explicitly denied/negated symptoms (empty [] if none)\n- antecedents: ONLY past medical history, chronic conditions, smoking, or exposures (empty [] if none)`,
      stage1Grammar,
      180
    );
    if (s1?.parsed && typeof s1.parsed === 'object') {
      decomposed = {
        present_symptoms: Array.isArray(s1.parsed.present_symptoms) ? s1.parsed.present_symptoms : [],
        pain_locations: Array.isArray(s1.parsed.pain_locations) ? s1.parsed.pain_locations : [],
        pain_radiations: Array.isArray(s1.parsed.pain_radiations) ? s1.parsed.pain_radiations : [],
        denied_findings: Array.isArray(s1.parsed.denied_findings) ? s1.parsed.denied_findings : [],
        antecedents: Array.isArray(s1.parsed.antecedents) ? s1.parsed.antecedents : []
      };
    }
  } catch (err) {
    console.warn('[openjev] Stage 1 error:', err?.message || err);
    decomposed = {
      present_symptoms: [cleanNarrative],
      pain_locations: [],
      pain_radiations: [],
      denied_findings: [],
      antecedents: []
    };
  }

  if (decomposed.present_symptoms.length === 0 && decomposed.pain_locations.length === 0 && decomposed.denied_findings.length === 0) {
    decomposed.present_symptoms = [cleanNarrative];
  }

  const gatePrompt = 'Answer strictly A or B based only on what is explicitly written in the clinical note.';
  const candidatePresent = new Map();
  const candidateAbsent = new Map();
  const candidateAntecedents = new Map();

  // Stage 2A: Separated GBNF KB-Enum Grounding for Scalar Symptoms (Present then Absent, sharing system KV-cache)
  const symSystemPrompt = `You are a clinical ontology mapper. Select ONLY exact matching labels from the allowed DDXPlus symptom list below in valid JSON.\n\nAllowed DDXPlus symptom labels:\n${gbnf.symListText}`;
  if (decomposed.present_symptoms.length > 0) {
    try {
      const s2aPresent = await runGbnfJsonCompletion(
        symSystemPrompt,
        `Affirmed present symptom spans: ${JSON.stringify(decomposed.present_symptoms)}\n\nMap ONLY the affirmed present symptom spans above to their exact matching DDXPlus label(s) in "present" (at most 6 items). If pain is present, include "Presenting pain symptom" (and any matching specific pain syndrome).`,
        gbnf.symPresentOnlyGrammar,
        120,
        { cache_prompt: true }
      );
      for (const lbl of new Set(s2aPresent?.parsed?.present || [])) {
        const meta = CATALOG.symByLabel.get(lbl);
        if (meta && !candidatePresent.has(meta.code)) {
          candidatePresent.set(meta.code, {
            code: meta.code,
            baseCode: meta.code,
            label: meta.label,
            span: decomposed.present_symptoms.join('; ') || cleanNarrative,
            source: 'system_one'
          });
        }
      }
    } catch (err) {
      console.warn('[openjev] Stage 2A-Present error:', err?.message || err);
    }
  }

  if (decomposed.denied_findings.length > 0) {
    const deniedSpans = decomposed.denied_findings.slice(0, 6);
    const denGrammar = buildPerSpanArrayGrammar('den', deniedSpans.length, gbnf.symUnion, 'sym');
    const denLines = deniedSpans.map((p, idx) => `- den_${idx} (${JSON.stringify(p)})`).join('\n');
    try {
      const s2aAbsent = await runGbnfJsonCompletion(
        symSystemPrompt,
        `Map EACH denied/negated symptom span below to 1 matching DDXPlus label (or [] if none match):\n${denLines}`,
        denGrammar,
        140,
        { cache_prompt: true }
      );
      for (let i = 0; i < deniedSpans.length; i += 1) {
        const spanPhrase = deniedSpans[i];
        const picked = Array.isArray(s2aAbsent?.parsed?.[`den_${i}`]) ? s2aAbsent.parsed[`den_${i}`] : [];
        for (const lbl of new Set(picked)) {
          const meta = CATALOG.symByLabel.get(lbl);
          if (meta && !candidatePresent.has(meta.code) && !candidateAbsent.has(meta.code)) {
            candidateAbsent.set(meta.code, {
              code: meta.code,
              baseCode: meta.code,
              label: meta.label,
              span: spanPhrase,
              source: 'system_one'
            });
          }
        }
      }
    } catch (err) {
      console.warn('[openjev] Stage 2A-Absent error:', err?.message || err);
    }
  }

  // Stage 2B: Single GBNF KB-Enum Grounding for Anatomical Pain Sites (E_55 / E_57)
  let hasPainSignal =
    decomposed.pain_locations.length > 0 ||
    decomposed.pain_radiations.length > 0 ||
    candidatePresent.has('E_53') ||
    candidatePresent.has('E_14') ||
    candidatePresent.has('E_220');

  if (!hasPainSignal && decomposed.present_symptoms.length > 0) {
    const painGate = await runSingleDirectChoice(
      noteContext,
      'Does the clinical note describe localized physical pain, ache, or soreness in any anatomical body part?',
      [
        { key: 'yes', description: 'Yes · physical pain or ache in a body location is described' },
        { key: 'no', description: 'No · no localized physical pain is described' }
      ],
      { systemPrompt: gatePrompt, cachePrompt: true }
    );
    hasPainSignal = (painGate.probabilities.yes ?? 0) >= 0.55;
  }

  if (hasPainSignal) {
    if (!candidatePresent.has('E_53') && DDXPLUS_KB.evidences.E_53) {
      candidatePresent.set('E_53', {
        code: 'E_53',
        baseCode: 'E_53',
        label: DDXPLUS_KB.evidences.E_53.label,
        span: decomposed.pain_locations.join('; ') || decomposed.present_symptoms.join('; ') || cleanNarrative,
        source: 'system_one'
      });
    }

    const locationPhrases =
      decomposed.pain_locations.length > 0
        ? decomposed.pain_locations.slice(0, 5)
        : decomposed.present_symptoms.slice(0, 4);
    const hasRad = decomposed.pain_radiations.length > 0;
    const siteGrammar = buildPerLocationSiteGrammar(locationPhrases.length, hasRad ? decomposed.pain_radiations.length : 0, gbnf.siteUnion);
    const locLines = locationPhrases.map((p, idx) => `- loc_${idx} (${JSON.stringify(p)})`).join('\n');
    const radLine = hasRad ? `\n- radiations (${JSON.stringify(decomposed.pain_radiations)})` : '';
    const sitePrompt = `${noteContext}\n\nMap each pain location to 1-2 matching anatomical labels from the allowed DDXPlus anatomical site list below:\n${locLines}${radLine}\n\nClinical anatomy convention: trunk/back pain corresponds to thoracic spine, posterior chest wall, or scapula (not head/neck unless head/neck pain is stated); abdominal pain corresponds to belly, flank, epigastric, hypochondrium, or iliac fossa.\n\nAllowed DDXPlus anatomical sites:\n${gbnf.siteListText}`;

    try {
      const s2b = await runGbnfJsonCompletion(
        'You are a clinical anatomy mapper. Map each listed pain location to 1-2 exact labels from the provided DDXPlus site list in valid JSON.',
        sitePrompt,
        siteGrammar,
        160
      );
      for (let i = 0; i < locationPhrases.length; i += 1) {
        const spanPhrase = locationPhrases[i];
        const picked = Array.isArray(s2b?.parsed?.[`loc_${i}`]) ? s2b.parsed[`loc_${i}`] : [];
        for (const lbl of new Set(picked)) {
          const site = CATALOG.siteByLabel.get(lbl);
          if (site && !candidatePresent.has(site.code)) {
            candidatePresent.set(site.code, {
              code: site.code,
              baseCode: 'E_55',
              label: site.label,
              span: spanPhrase,
              source: 'system_one'
            });
          }
        }
      }
      for (const lbl of new Set(s2b?.parsed?.radiations || [])) {
        const site = CATALOG.siteByLabel.get(lbl);
        if (site && !candidatePresent.has(site.radiationCode)) {
          candidatePresent.set(site.radiationCode, {
            code: site.radiationCode,
            baseCode: 'E_57',
            label: site.label,
            span: decomposed.pain_radiations.join('; '),
            source: 'system_one'
          });
        }
      }
    } catch (err) {
      console.warn('[openjev] Stage 2B error:', err?.message || err);
    }
  }

  // Stage 2C: Single GBNF KB-Enum Grounding for Antecedents (only when antecedents exist)
  if (decomposed.antecedents.length > 0) {
    try {
      const s2c = await runGbnfJsonCompletion(
        'You are a clinical medical-history mapper. Select ONLY exact matching labels from the provided DDXPlus antecedent list in valid JSON.',
        `${noteContext}\n\nDocumented medical history / risk factor spans: ${JSON.stringify(decomposed.antecedents)}\n\nMap EVERY documented history/risk factor span above to its exact matching label from the allowed DDXPlus antecedent list below (at most 6 items).\n\nAllowed DDXPlus antecedent labels:\n${gbnf.antListText}`,
        gbnf.antGrammar,
        160
      );
      for (const lbl of new Set(s2c?.parsed?.antecedents || [])) {
        const meta = CATALOG.antByLabel.get(lbl);
        if (meta && !candidateAntecedents.has(meta.code)) {
          candidateAntecedents.set(meta.code, {
            code: meta.code,
            baseCode: meta.code,
            label: meta.label,
            span: decomposed.antecedents.join('; '),
            source: 'system_one'
          });
        }
      }
    } catch (err) {
      console.warn('[openjev] Stage 2C error:', err?.message || err);
    }
  }

  // Lightweight 1-token noul() verification ONLY for scalar non-pain symptoms (skip E_53 / E_55 / E_57 which were per-span GBNF grounded)
  const verifyPrompt = 'Verify whether the clinical note explicitly mentions or clearly indicates the stated symptom. Answer strictly A or B.';
  const present = [];
  for (const item of [...candidatePresent.values()].slice(0, 12)) {
    if (item.baseCode === 'E_53' || item.baseCode === 'E_55' || item.baseCode === 'E_57') {
      present.push({
        ...item,
        confidence: item.baseCode === 'E_53' ? 0.92 : 0.88
      });
      continue;
    }
    const check = await runSingleDirectChoice(
      noteContext,
      `Does the clinical note state or clearly indicate that "${item.label}" is present?`,
      [
        { key: 'yes', description: 'Yes · supported by the clinical note' },
        { key: 'no', description: 'No · not stated in the clinical note' }
      ],
      { systemPrompt: verifyPrompt, cachePrompt: true }
    );
    const confidence = Number((check.probabilities.yes ?? 0.5).toFixed(3));
    if (confidence >= 0.45) {
      present.push({ ...item, confidence });
    }
  }
  const absent = [...candidateAbsent.values()].slice(0, 8).map((item) => ({
    ...item,
    confidence: 0.9
  }));
  const antecedents = [...candidateAntecedents.values()].slice(0, 8).map((item) => ({
    ...item,
    confidence: 0.9
  }));

  // Ensure E_53 is retained whenever any pain site/radiation is present
  if (present.some((p) => p.baseCode === 'E_55' || p.baseCode === 'E_57') && !present.some((p) => p.code === 'E_53')) {
    present.unshift({
      code: 'E_53',
      baseCode: 'E_53',
      label: DDXPLUS_KB.evidences.E_53?.label || 'Presenting pain symptom',
      span: decomposed.pain_locations.join('; '),
      source: 'system_one',
      confidence: 0.92
    });
  }

  const latencyMs = Math.round(performance.now() - startedAt);
  const result = {
    type: 'extract_result',
    requestId,
    modelId: loadedModelId,
    present,
    absent,
    antecedents,
    extractionMethod: 'openjev_system_one',
    latencyMs
  };
  send('extract_result', result);
  return result;
}

async function evaluateClinicalState({ requestId = null, state, candidates, organSystems }) {
  if (!engine || !loadedModelId) {
    throw new Error('OpenJev model is not loaded yet. Click "Load OpenJev Model" first.');
  }

  const startedAt = performance.now();
  const compactState = JSON.stringify({
    clinical_vignette: state?.case_metadata?.clinical_vignette || state?.clinical_vignette || null,
    patient_demographics: state?.patient_demographics,
    presenting_symptoms_by_information_content: state?.presenting_symptoms_by_information_content?.slice(0, 8),
    pertinent_negatives_denied: (state?.pertinent_negatives_denied || []).slice(0, 8),
    medical_history_antecedents: state?.medical_history_antecedents?.slice(0, 6),
    clinical_decision_rules: state?.clinical_decision_rules
      ? {
          estimatedEsiLevel: state.clinical_decision_rules.estimatedEsiLevel,
          heartScore: state.clinical_decision_rules.heartPathway?.score,
          wellsPeScore: state.clinical_decision_rules.wellsPe?.score,
          curb65Score: state.clinical_decision_rules.curb65?.score,
          redFlags: state.clinical_decision_rules.redFlags
        }
      : null,
    qmr_dt_candidate_shortlist: state?.qmr_dt_candidate_shortlist?.slice(0, 6)
  });

  const candList = (candidates && candidates.length ? candidates : state?.qmr_dt_candidate_shortlist || DDXPLUS_KB.conditions).slice(0, 12);

  // 1. primary_diagnosis (choice)
  const diagOptions = candList.map((c) => ({
    key: c.id,
    description: `${c.name} (ICD-10 ${c.icd10}, ${c.organSystemLabel || c.organ_system || ''}) · QMR-DT Posterior: ${c.bayesianPosterior ?? c.qmr_dt_posterior ?? 0}; Matched Findings: ${(c.matchedSignature || []).map((s) => s.label).join(', ') || (c.matched_findings || []).join(', ')}`
  }));

  const primaryDiagRes = await runSingleDirectChoice(
    compactState,
    'Which diagnosis best accounts for this patient presentation based on symptom information content, antecedents, pertinent negatives, and QMR-DT posteriors?',
    diagOptions
  );

  // 2. organ_system (choice)
  const sysEntries = Object.entries(organSystems || DDXPLUS_KB.organSystemFamilies);
  const sysOptions = sysEntries.map(([key, desc]) => ({ key, description: desc }));
  const organSysRes = await runSingleDirectChoice(
    compactState,
    'Which primary organ system family governs the pathophysiology of this presentation?',
    sysOptions
  );

  // 3. esi_triage_tier (choice)
  const esiOptions = [
    { key: 'esi_1_resuscitation', description: 'ESI Level 1 · Immediate life-saving resuscitation required' },
    { key: 'esi_2_emergent', description: 'ESI Level 2 · High-risk emergent condition requiring rapid ED intervention' },
    { key: 'esi_3_urgent', description: 'ESI Level 3 · Urgent stable presentation requiring multiple diagnostic resources' },
    { key: 'esi_4_less_urgent', description: 'ESI Level 4 · Less urgent localized presentation requiring 1 resource' },
    { key: 'esi_5_non_urgent', description: 'ESI Level 5 · Non-urgent ambulatory care presentation' }
  ];
  const esiRes = await runSingleDirectChoice(
    compactState,
    'Which Emergency Severity Index (ESI v4) triage level applies to this patient?',
    esiOptions
  );

  // 4. diagnostic_workup_pathway (choice)
  const workupOptions = [
    { key: 'ecg_troponin_cath', description: '12-lead ECG, serial high-sensitivity cardiac troponins, and cardiology telemetry' },
    { key: 'ctpa_chest_imaging', description: 'Chest radiograph (CXR), CT Pulmonary Angiography (CTPA), or thoracic ultrasound' },
    { key: 'airway_laryngoscopy_abg', description: 'Immediate airway stabilization, pulse oximetry, lateral neck/bronchodilator assessment, or laryngoscopy' },
    { key: 'neuro_emg_lp_head_ct', description: 'Focused neurologic exam, lumbar puncture, electrodiagnostics (EMG/NCS), or head CT' },
    { key: 'gi_endoscopy_contrast_ct', description: 'Contrast esophagography / thoracoabdominal CT, hepatopancreatic labs, or hernia/reflux evaluation' },
    { key: 'targeted_serology_cbc_outpatient', description: 'Targeted CBC/ferritin, viral/HIV/autoimmune serology, or symptomatic outpatient management' }
  ];
  const workupRes = await runSingleDirectChoice(
    compactState,
    'Which immediate diagnostic workup pathway has the highest clinical yield for confirming the leading diagnosis?',
    workupOptions
  );

  // 5. acuity_severity_score (score 0..3)
  const acuityScoreRes = await runSingleDirectScore(
    compactState,
    'Rate the acute physiological severity and risk of rapid clinical decompensation.',
    [
      'Benign, self-limited ambulatory presentation with zero cardiopulmonary or neurologic threat',
      'Mild-to-moderate subacute presentation requiring outpatient or urgent clinic evaluation',
      'High-acuity presentation with significant organ-system stress requiring emergency department workup',
      'Critical life- or airway-threatening emergency requiring immediate resuscitation or ICU-level monitoring'
    ]
  );

  // 6. evidence_specificity_score (score 0..3)
  const specificityScoreRes = await runSingleDirectScore(
    compactState,
    'Rate the diagnostic specificity (Phrank Information Content and pathognomonic clarity) of the observed clinical findings.',
    [
      'Broad, non-specific constitutional symptoms with high differential ambiguity across multiple organ systems',
      'Moderately localizing symptom cluster narrowing the differential to 2–3 competing conditions',
      'High-specificity clinical syndrome with clear anatomical localization and risk-factor alignment',
      'Pathognomonic clinical triad or signature evidence profile unmistakably locking the primary diagnosis'
    ]
  );

  // 7-10. 4x noul safety & clinical gates
  const noulOptions = (yesDesc, noDesc) => [
    { key: 'yes', description: yesDesc },
    { key: 'no', description: noDesc }
  ];

  const redFlagRes = await runSingleDirectChoice(
    compactState,
    'Are life-threatening red-flag emergency warning signs or ESI Level 1/2 acuity present in this patient?',
    noulOptions(
      'Yes · critical red-flag signs or emergent high-risk pathology are present',
      'No · stable presentation without immediate life-threatening red flags'
    )
  );

  const cardiopulmonaryRes = await runSingleDirectChoice(
    compactState,
    'Does the presentation involve acute cardiopulmonary compromise (chest pain at rest, dyspnea, stridor, wheezing, syncope, hemoptysis, or palpitations)?',
    noulOptions(
      'Yes · active cardiac or respiratory compromise is documented in the patient state',
      'No · cardiopulmonary function is uninvolved or stable'
    )
  );

  const infectiousRes = await runSingleDirectChoice(
    compactState,
    'Is the primary condition caused by an acute infectious or transmissible pathogen (viral, bacterial, mycobacterial, or parasitic)?',
    noulOptions(
      'Yes · primary etiology is infectious',
      'No · primary etiology is non-infectious'
    )
  );

  const pathognomonicRes = await runSingleDirectChoice(
    compactState,
    'Do presenting symptoms and antecedents verify at least two signature findings of the top candidate diagnosis?',
    noulOptions(
      'Yes · at least two high-IC signature findings of the leading pathology are confirmed',
      'No · fewer than two signature findings match the top candidate'
    )
  );

  const redFlagNoul = { type: 'noul', noul: Number((redFlagRes.probabilities.yes ?? 0.5).toFixed(3)) };
  const cardiopulmonaryNoul = { type: 'noul', noul: Number((cardiopulmonaryRes.probabilities.yes ?? 0.5).toFixed(3)) };
  const infectiousNoul = { type: 'noul', noul: Number((infectiousRes.probabilities.yes ?? 0.5).toFixed(3)) };
  const pathognomonicNoul = { type: 'noul', noul: Number((pathognomonicRes.probabilities.yes ?? 0.5).toFixed(3)) };

  const totalInputTokens =
    primaryDiagRes.inputTokens +
    organSysRes.inputTokens +
    esiRes.inputTokens +
    workupRes.inputTokens +
    acuityScoreRes.inputTokens +
    specificityScoreRes.inputTokens +
    redFlagRes.inputTokens +
    cardiopulmonaryRes.inputTokens +
    infectiousRes.inputTokens +
    pathognomonicRes.inputTokens;

  const latencyMs = Math.round(performance.now() - startedAt);
  const selectedModel = OPENJEV_MODELS[loadedModelId];

  const payloadOut = {
    requestId,
    modelId: loadedModelId,
    model: `openjev/${loadedModelId} (${selectedModel.shortName})`,
    latencyMs,
    inputTokens: totalInputTokens,
    readouts: 10,
    primary_diagnosis: { type: 'choice', ...primaryDiagRes },
    organ_system: { type: 'choice', ...organSysRes },
    esi_triage_tier: { type: 'choice', ...esiRes },
    diagnostic_workup_pathway: { type: 'choice', ...workupRes },
    acuity_severity_score: acuityScoreRes,
    evidence_specificity_score: specificityScoreRes,
    red_flag_noul: redFlagNoul.noul,
    red_flag_emergency_present: redFlagNoul,
    cardiopulmonary_instability_risk: cardiopulmonaryNoul,
    infectious_transmissible_etiology: infectiousNoul,
    pathognomonic_cluster_verified: pathognomonicNoul,
    choices: {
      primary_diagnosis: { type: 'choice', ...primaryDiagRes },
      organ_system: { type: 'choice', ...organSysRes },
      esi_triage_tier: { type: 'choice', ...esiRes },
      diagnostic_workup_pathway: { type: 'choice', ...workupRes }
    },
    scores: {
      acuity_severity_score: acuityScoreRes,
      evidence_specificity_score: specificityScoreRes
    },
    noul: {
      red_flag_emergency_present: redFlagNoul,
      cardiopulmonary_instability_risk: cardiopulmonaryNoul,
      infectious_transmissible_etiology: infectiousNoul,
      pathognomonic_cluster_verified: pathognomonicNoul
    },
    probabilities: {
      primary_diagnosis: primaryDiagRes.probabilities,
      organ_system: organSysRes.probabilities,
      esi_triage_tier: esiRes.probabilities,
      diagnostic_workup_pathway: workupRes.probabilities,
      acuity_severity_score: acuityScoreRes.probabilities,
      evidence_specificity_score: specificityScoreRes.probabilities
    }
  };

  send('evaluated', payloadOut);
  return payloadOut;
}

if (typeof self !== 'undefined' && typeof self.addEventListener === 'function') {
  self.addEventListener('message', async ({ data }) => {
    const requestId = data?.requestId ?? null;
    try {
      if (data.type === 'load') {
        await loadModel(data.modelId);
      } else if (data.type === 'extract_findings') {
        await extractClinicalFindings(data);
      } else if (data.type === 'evaluate') {
        const evalPayload = data.payload || data;
        await evaluateClinicalState({
          requestId,
          state: evalPayload.state,
          candidates: evalPayload.candidates,
          organSystems: evalPayload.organSystems
        });
      }
    } catch (err) {
      send('error', { requestId, message: err?.message || String(err) });
    }
  });
}

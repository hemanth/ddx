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

export const OPENJEV_WLLAMA_DEFAULTS = Object.freeze({
  parallelDownloads: 2,
  n_ctx: 2048,
  n_batch: 256,
  n_ubatch: 256,
  cache_type_k: 'q8_0',
  cache_type_v: 'q8_0',
  maxWebGpuThreads: 2,
  maxCpuThreads: 4,
  n_parallel: 1,
  kv_unified: true
});

// Ordered with the reliable fast-boot in-browser OpenJev default first (MiniCPM5-2B: 1.56 GB, 63.7% Jev Agreement), keeping all 3 tiers selectable
export const OPENJEV_MODELS = {
  'minicpm5-2b': {
    name: 'MiniCPM5 2B (Default In-Browser · 63.7% Jev Agreement)',
    shortName: 'MiniCPM5 2B',
    size: '1.56 GB',
    requiresWebGPU: true,
    typesafeAgreement: 0.637,
    authoredAccuracy: 0.686,
    url: 'https://huggingface.co/openbmb/MiniCPM5-2B-GGUF/resolve/2079a22f3beaa4e306449978533478fe0522f4b3/MiniCPM5-2B-Q4_K_M.gguf',
    labelBase: 54
  },
  'qwen3.5-4b': {
    name: 'Qwen3.5 4B (High-RAM Desktop · 84.5% Jev Agreement)',
    shortName: 'Qwen3.5 4B',
    size: '3.01 GB',
    requiresWebGPU: true,
    typesafeAgreement: 0.845,
    authoredAccuracy: 0.813,
    url: 'https://huggingface.co/bartowski/Qwen_Qwen3.5-4B-GGUF/resolve/4168f45a16a1290d65a4ec0fa312ae917a4c15d6/Qwen_Qwen3.5-4B-Q4_K_M.gguf',
    labelBase: 32
  },
  'qwen3-0.6b': {
    name: 'Qwen3 0.6B (Ultra-Compact · 40.7% Jev Agreement)',
    shortName: 'Qwen3 0.6B',
    size: '639 MB',
    requiresWebGPU: false,
    typesafeAgreement: 0.407,
    authoredAccuracy: 0.440,
    url: 'https://huggingface.co/Qwen/Qwen3-0.6B-GGUF/resolve/23749fefcc72300e3a2ad315e1317431b06b590a/Qwen3-0.6B-Q8_0.gguf',
    labelBase: 32
  }
};

export function getWllamaLoadOptions(
  modelId = DEFAULT_OPENJEV_MODEL_ID,
  { hasWebGPU = true, hardwareConcurrency = null } = {}
) {
  const hw = Number.isFinite(Number(hardwareConcurrency))
    ? Number(hardwareConcurrency)
    : typeof self !== 'undefined' && Number.isFinite(Number(self.navigator?.hardwareConcurrency))
      ? Number(self.navigator.hardwareConcurrency)
      : 4;
  const n_threads = hasWebGPU
    ? OPENJEV_WLLAMA_DEFAULTS.maxWebGpuThreads
    : Math.min(OPENJEV_WLLAMA_DEFAULTS.maxCpuThreads, Math.max(1, Math.floor(hw / 2)));

  return {
    n_ctx: OPENJEV_WLLAMA_DEFAULTS.n_ctx,
    n_batch: OPENJEV_WLLAMA_DEFAULTS.n_batch,
    n_ubatch: OPENJEV_WLLAMA_DEFAULTS.n_ubatch,
    cache_type_k: OPENJEV_WLLAMA_DEFAULTS.cache_type_k,
    cache_type_v: OPENJEV_WLLAMA_DEFAULTS.cache_type_v,
    n_threads,
    n_parallel: OPENJEV_WLLAMA_DEFAULTS.n_parallel,
    kv_unified: OPENJEV_WLLAMA_DEFAULTS.kv_unified,
    n_gpu_layers: hasWebGPU ? 999 : 0,
    reasoning: false,
    reasoning_budget_tokens: 0,
    reasoning_format: 'none',
    default_template_kwargs: { enable_thinking: false },
    cache_prompt: false
  };
}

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

export const labelsFor = (count) => {
  const n = Number(count);
  if (!Number.isInteger(n) || n < 0 || n > 20) {
    throw new Error(`labelsFor(count) requires an integer between 0 and 20 (matching top_logprobs: 20), got ${count}`);
  }
  return Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));
};
const formatEvidenceOption = (ev) => {
  const lbl = String(ev?.label || '').trim();
  const q = String(ev?.question || '').trim();
  if (!q) return lbl;
  const lLow = lbl.toLowerCase();
  const qLow = q.toLowerCase();
  if (qLow.includes(lLow)) return q;
  if (lLow.includes(qLow.replaceAll('?', ''))) return lbl;
  return `${lbl} — ${q}`;
};
function chunkArray(items, chunkSize = 16) {
  const chunks = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
}
let engine = null;
let loadedModelId = null;
let activeLabelBase = null;
let lastExtractMemo = null;
let lastEvalMemo = null;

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

async function clearEngineState() {
  const activeEngine = engine;
  engine = null;
  loadedModelId = null;
  activeLabelBase = null;
  lastExtractMemo = null;
  lastEvalMemo = null;
  if (activeEngine && typeof activeEngine.exit === 'function') {
    await activeEngine.exit().catch(() => {});
  }
}

function isFatalWorkerRuntimeError(err) {
  if (!err) return false;
  if (err.fatal === true || err.name === 'RuntimeError' || err.constructor?.name === 'WllamaRuntimeError') {
    return true;
  }
  const msg = String(err?.message || err || '');
  return /WllamaRuntimeError|RuntimeError|wllama has crashed|device\.lost|device lost|out of memory|OOM|\babort(?:ed)?\b|WebAssembly\.Memory|Cannot allocate/i.test(
    msg
  );
}

async function probeWebGpuAdapter() {
  try {
    if (typeof self !== 'undefined' && typeof self.navigator?.gpu?.requestAdapter === 'function') {
      const adapter = await self.navigator.gpu.requestAdapter();
      return Boolean(adapter);
    }
  } catch {
    // ignore WebGPU probe errors
  }
  return false;
}

async function loadModel(requestedModelId = DEFAULT_OPENJEV_MODEL_ID, options = {}) {
  if (engine && loadedModelId === requestedModelId) {
    const selected = OPENJEV_MODELS[loadedModelId];
    send('ready', { warmupMs: 0, modelId: loadedModelId, modelName: selected.shortName });
    return;
  }
  if (engine) {
    await clearEngineState();
  }

  if (!Object.hasOwn(OPENJEV_MODELS, requestedModelId)) {
    throw new Error(`Unknown OpenJev model: ${requestedModelId}`);
  }

  const selected = OPENJEV_MODELS[requestedModelId];
  const hasWebGPU = await probeWebGpuAdapter();
  if (!hasWebGPU && selected.requiresWebGPU && !options?.allowCpuFallback) {
    const err = new Error(
      `${selected.shortName} (${selected.size}) requires WebGPU hardware acceleration to avoid browser renderer OOM.`
    );
    err.webgpuUnavailable = true;
    err.requiresWebGPU = true;
    err.modelId = requestedModelId;
    throw err;
  }

  const wasmUrl = new URL('./vendor/wllama/wasm/wllama.wasm', self.location.href).href;

  try {
    await ensureWllamaPatchedAndLoaded();

    engine = new Wllama(
      { default: wasmUrl },
      {
        logger: LoggerWithoutDebug,
        suppressNativeLog: true,
        parallelDownloads: OPENJEV_WLLAMA_DEFAULTS.parallelDownloads
      }
    );

    send('loading', { message: `Downloading or reading ${selected.shortName} (${selected.size}) from browser cache...` });
    const loadStart = performance.now();

    const loadOpts = getWllamaLoadOptions(requestedModelId, { hasWebGPU });
    await engine.loadModelFromUrl(selected.url, {
      ...loadOpts,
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
      labelBase: activeLabelBase,
      hasWebGPU
    });
  } catch (err) {
    await clearEngineState();
    throw err;
  }
}

async function runSingleDirectChoice(stateText, questionText, optionItems, systemPromptOrOpts = null) {
  const opts =
    typeof systemPromptOrOpts === 'string'
      ? { systemPrompt: systemPromptOrOpts }
      : systemPromptOrOpts || {};
  const labels = labelsFor(optionItems.length);
  const optionLines = optionItems.map((item, idx) => `${labels[idx]}. ${item.description}`).join('\n');
  const grammar = `root ::= ${labels.map((l) => `"${l}"`).join(' | ')}`;
  const baseSystem =
    opts.systemPrompt ||
    'Make the requested clinical decision from the supplied state and allowed options. Follow the output format exactly.';

  // When optionsInSystem is set, keep fixed chunk options in systemPrompt and State before Question so KV-cache spans reuse prefix
  const systemContent = opts.optionsInSystem
    ? `${baseSystem}\n\nAllowed options:\n${optionLines}`
    : baseSystem;
  const userContent = opts.optionsInSystem
    ? `State:\n${stateText}\n\nQuestion:\n${questionText}\n\nReply with exactly one option letter from: ${labels.join(', ')}.`
    : `State:\n${stateText}\n\nQuestion:\n${questionText}\n\nAllowed options:\n${optionLines}\n\nReply with exactly one option letter from: ${labels.join(', ')}.`;

  const completionReq = {
    messages: [
      {
        role: 'system',
        content: systemContent
      },
      {
        role: 'user',
        content: userContent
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
    repeat_penalty: extraOpts.repeat_penalty ?? 1.0,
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
    symChunks: chunkArray(CATALOG.scalarSymptoms, 16),
    antChunks: chunkArray(CATALOG.antecedents, 16),
    siteListText: activeSitePool.map((s) => s.label).join(', '),
    symUnion,
    siteUnion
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

export function normalizePatientAge(age) {
  if (age === null || age === undefined || typeof age === 'boolean') return 45;
  if (typeof age === 'string' && age.trim() === '') return 45;
  const num = Number(age);
  if (!Number.isFinite(num) || num < 0) return 45;
  return Math.min(105, Math.round(num));
}

const NON_SENTENCE_ABBREVS = new Set([
  'no', 'dr', 'mr', 'mrs', 'ms', 'prof', 'sr', 'jr', 'vs', 'st',
  'fig', 'vol', 'approx', 'etc', 'e.g', 'i.e', 'pt', 'hx', 'dx', 'rx', 'tx'
]);

function normalizeDedupeKey(seg) {
  let s = String(seg || '').trim();
  while (s.endsWith('.') || s.endsWith(';')) {
    s = s.slice(0, -1).trim();
  }
  return s;
}

function splitSentenceBoundariesSafe(text) {
  const parts = [];
  let start = 0;
  let i = 0;
  while (i < text.length - 1) {
    if (text[i] === '.' && text[i + 1] === ' ') {
      let wordStart = i - 1;
      while (wordStart >= 0 && text[wordStart] !== ' ' && text[wordStart] !== '\n' && text[wordStart] !== '\t') {
        wordStart -= 1;
      }
      const lastWord = text.slice(wordStart + 1, i);
      const lastWordLower = lastWord.toLowerCase();
      const nextChar = text[i + 2] || '';
      const isDigitAfter = nextChar >= '0' && nextChar <= '9';
      const isAbbrev =
        NON_SENTENCE_ABBREVS.has(lastWordLower) ||
        (lastWord.length > 0 && lastWord.length <= 3 && isDigitAfter) ||
        (lastWord.length === 1 && ((lastWord >= 'A' && lastWord <= 'Z') || (lastWord >= 'a' && lastWord <= 'z')));
      if (!isAbbrev) {
        parts.push(text.slice(start, i).trim());
        i += 2;
        while (i < text.length && text[i] === ' ') i += 1;
        start = i;
        continue;
      }
    }
    i += 1;
  }
  if (start < text.length) {
    parts.push(text.slice(start).trim());
  }
  return parts.filter(Boolean);
}

export function dedupeRepeatedSentences(text) {
  const raw = String(text || '').trim();
  if (raw.length <= 1000) return raw;
  const sentenceSeen = new Set();
  const clauseSeen = new Set();
  const outLines = [];

  for (const rawLine of raw.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    const sentences = splitSentenceBoundariesSafe(line);
    const outSentences = [];
    for (const sent of sentences) {
      const sentKey = normalizeDedupeKey(sent);
      if (sentKey.length >= 16) {
        if (sentenceSeen.has(sentKey)) continue;
        sentenceSeen.add(sentKey);
      }
      const clauses = sent.split('; ');
      if (clauses.length > 1) {
        const outClauses = [];
        for (const clause of clauses) {
          const cTrim = clause.trim();
          if (!cTrim) continue;
          const cKey = normalizeDedupeKey(cTrim);
          if (cKey.length >= 16) {
            if (clauseSeen.has(cKey)) continue;
            clauseSeen.add(cKey);
          }
          outClauses.push(cTrim);
        }
        if (outClauses.length > 0) {
          outSentences.push(outClauses.join('; '));
        }
      } else {
        outSentences.push(sent);
      }
    }
    if (outSentences.length > 0) {
      outLines.push(outSentences.join('. '));
    }
  }
  return outLines.join('\n');
}

function isSpaceChar(ch) {
  return ch === ' ' || ch === '\n' || ch === '\t' || ch === '\r';
}

export function boundNoteForContext(text, maxChars = 3200, headRatio = 0.68) {
  const s = String(text || '').trim();
  if (s.length <= maxChars) return s;
  const headLimit = Math.floor(maxChars * headRatio);
  const tailLimit = Math.max(0, maxChars - headLimit - 5);

  let headEnd = headLimit;
  if (headEnd > 0 && headEnd < s.length && !isSpaceChar(s[headEnd]) && !isSpaceChar(s[headEnd - 1])) {
    const minHead = Math.floor(headLimit * 0.5);
    let idx = headEnd;
    while (idx > minHead && !isSpaceChar(s[idx])) {
      idx -= 1;
    }
    if (idx > minHead && isSpaceChar(s[idx])) {
      headEnd = idx;
    }
  }
  const head = s.slice(0, headEnd).trimEnd();

  let tailStart = s.length - tailLimit;
  if (tailStart > 0 && tailStart < s.length && !isSpaceChar(s[tailStart - 1]) && !isSpaceChar(s[tailStart])) {
    const maxSkip = tailStart + Math.floor(tailLimit * 0.5);
    let idx = tailStart;
    while (idx < s.length && idx < maxSkip && !isSpaceChar(s[idx])) {
      idx += 1;
    }
    if (idx < maxSkip && idx < s.length && isSpaceChar(s[idx])) {
      tailStart = idx + 1;
    }
  }
  const tail = tailLimit > 0 ? s.slice(tailStart).trimStart() : '';
  return tail ? `${head} ... ${tail}` : head;
}

export function selectStage3Candidates(candidatePresent, maxScalar = 12) {
  const allValues = [...(candidatePresent?.values ? candidatePresent.values() : candidatePresent || [])];
  const scalarCandidates = allValues
    .filter((item) => item && item.baseCode !== 'E_53' && item.baseCode !== 'E_55' && item.baseCode !== 'E_57')
    .slice(0, maxScalar);
  const painCandidates = allValues.filter(
    (item) => item && (item.baseCode === 'E_53' || item.baseCode === 'E_55' || item.baseCode === 'E_57')
  );
  return [...scalarCandidates, ...painCandidates];
}

export function buildExtractMemoKey(modelId, age, sex, cleanNarrative) {
  const normalizedAge = normalizePatientAge(age);
  const normalizedSex = String(sex || 'F').toUpperCase().startsWith('M') ? 'M' : 'F';
  return `${modelId}::${normalizedAge}::${normalizedSex}::${cleanNarrative}`;
}

export function buildEvalMemoKey({
  modelId,
  rawVignette,
  dedupedVignette,
  compactState,
  candList,
  organSystems,
  questions
}) {
  const organSysKey = Object.entries(organSystems || DDXPLUS_KB.organSystemFamilies)
    .map(([k, v]) => `${k}:${v}`)
    .join('|');
  const questionsKey = questions && typeof questions === 'object' ? Object.keys(questions).join(',') : '';
  const candKey = (candList || []).map((c) => `${c.id}:${c.bayesianPosterior ?? c.qmr_dt_posterior ?? 0}`).join(',');
  return `${modelId}::${String(rawVignette ?? '')}::${String(dedupedVignette ?? '')}::${compactState}::${candKey}::${organSysKey}::${questionsKey}`;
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
  const EXTRACT_SOFT_BUDGET_MS = 35000;
  const isOverBudget = () => performance.now() - startedAt > EXTRACT_SOFT_BUDGET_MS;
  const yieldTurn = () => new Promise((r) => setTimeout(r, 0));
  const emitStage = (stage, label) => {
    send('extract_progress', { requestId, modelId: loadedModelId, stage, label });
  };

  const normalizedAge = normalizePatientAge(age);
  const normalizedSex = String(sex || 'F').toUpperCase().startsWith('M') ? 'M' : 'F';
  const memoKey = buildExtractMemoKey(loadedModelId, normalizedAge, normalizedSex, cleanNarrative);
  if (lastExtractMemo && lastExtractMemo.key === memoKey && Date.now() - lastExtractMemo.ts < 120000) {
    const cachedResult = {
      ...lastExtractMemo.result,
      requestId,
      latencyMs: Math.round(performance.now() - startedAt)
    };
    send('extract_result', cachedResult);
    return cachedResult;
  }

  const dedupedText = dedupeRepeatedSentences(cleanNarrative);
  const boundedNoteText = boundNoteForContext(dedupedText, 3200);
  const noteContext = `Patient: ${normalizedAge}yo ${normalizedSex}\nClinical Note: ${boundedNoteText}`;
  const verifyNoteContext = noteContext;
  const gbnf = getStage2GbnfResources();

  emitStage(1, 'Stage 1/4 · Decomposing HPI...');

  // Stage 1: GBNF JSON Decomposition into atomic clinical spans
  const stage1Grammar = [
    'root ::= "{" ws "\\"present_symptoms\\":" ws strlist "," ws "\\"pain_locations\\":" ws strlist "," ws "\\"pain_radiations\\":" ws strlist "," ws "\\"antecedents\\":" ws strlist "," ws "\\"exposures_or_triggers\\":" ws strlist "," ws "\\"denied_findings\\":" ws strlist ws "}"',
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
    antecedents: [],
    exposures_or_triggers: []
  };

  try {
    const s1 = await runGbnfJsonCompletion(
      'You are a clinical NLP extraction engine. Decompose every finding in the patient note into concise, deduplicated atomic clinical phrases in strict JSON (do not repeat identical phrases).',
      `${noteContext}\n\nExtract JSON arrays:\n- present_symptoms: every affirmed current symptom or complaint (both pain and non-pain symptoms)\n- pain_locations: anatomical body parts where pain or physical discomfort is felt ([] if none)\n- pain_radiations: body parts where pain radiates ([] if none)\n- antecedents: chronic conditions, past medical history, known allergies, smoking, or travel ([] if none)\n- exposures_or_triggers: any recent food/substance ingested, allergen contact, medication, or trigger right before symptom onset ([] if none)\n- denied_findings: every symptom explicitly denied, absent, or negated in the note, such as "denies X", "no X", or "without X" ([] if none)`,
      stage1Grammar,
      180
    );
    if (s1?.parsed && typeof s1.parsed === 'object') {
      decomposed = {
        present_symptoms: Array.isArray(s1.parsed.present_symptoms) ? s1.parsed.present_symptoms : [],
        pain_locations: Array.isArray(s1.parsed.pain_locations) ? s1.parsed.pain_locations : [],
        pain_radiations: Array.isArray(s1.parsed.pain_radiations) ? s1.parsed.pain_radiations : [],
        denied_findings: Array.isArray(s1.parsed.denied_findings) ? s1.parsed.denied_findings : [],
        antecedents: Array.isArray(s1.parsed.antecedents) ? s1.parsed.antecedents : [],
        exposures_or_triggers: Array.isArray(s1.parsed.exposures_or_triggers) ? s1.parsed.exposures_or_triggers : []
      };
    }
  } catch (err) {
    if (isFatalWorkerRuntimeError(err)) throw err;
    console.warn('[openjev] Stage 1 error:', err?.message || err);
    decomposed = {
      present_symptoms: [boundedNoteText],
      pain_locations: [],
      pain_radiations: [],
      denied_findings: [],
      antecedents: [],
      exposures_or_triggers: []
    };
  }

  if (
    decomposed.present_symptoms.length === 0 &&
    decomposed.pain_locations.length === 0 &&
    decomposed.denied_findings.length === 0 &&
    decomposed.exposures_or_triggers.length === 0
  ) {
    decomposed.present_symptoms = [boundedNoteText];
  }

  const gatePrompt = 'Answer strictly A or B based only on what is explicitly written in the clinical note.';
  const candidatePresent = new Map();
  const candidateAbsent = new Map();
  const candidateAntecedents = new Map();

  // Stage 2A: Coarse-to-Fine 1-token choice() grounding (1 cached router pass -> Top-1/Top-2 chunks per span)
  // Reduces 84+ brute-force calls down to ~14-22 calls while preserving KV-cache locality per chunk.
  const posSpans = decomposed.present_symptoms.slice(0, 7);
  const negSpans = decomposed.denied_findings.slice(0, 5);
  const antSpans = decomposed.antecedents.slice(0, 5);
  const triggerSpans = decomposed.exposures_or_triggers.slice(0, 2);
  const isFallbackFullNote = posSpans.length === 1 && (posSpans[0] === cleanNarrative || posSpans[0] === boundedNoteText);

  const buildRouterOpts = (chunks, noneDesc) => [
    ...chunks.map((ch, idx) => ({
      key: String(idx),
      description: ch.map((ev) => ev.label).join('; ')
    })),
    { key: 'NONE', description: noneDesc }
  ];

  const selectTopChunks = (routerProbs, numChunks, minTop = 1, maxTop = 2) => {
    const ranked = Array.from({ length: numChunks }, (_, idx) => ({
      idx,
      prob: routerProbs[String(idx)] ?? 0
    })).sort((a, b) => b.prob - a.prob);
    if (ranked.length <= minTop) return ranked.map((r) => r.idx);
    const k = ranked[0].prob >= 0.55 ? minTop : maxTop;
    return ranked.slice(0, k).map((r) => r.idx);
  };

  const symChunkSystemPrompt =
    'You are a clinical ontology mapper. Match the target clinical phrase (ignoring negation words like "no" or "denies") to the single best matching DDXPlus option below, or choose NONE if no option matches that specific phrase.';

  const posPrimaryBySpan = posSpans.map(() => []);
  const posRunnerUpBySpan = posSpans.map(() => []);
  const negPrimaryBySpan = negSpans.map(() => []);
  const negRunnerUpBySpan = negSpans.map(() => []);

  if (posSpans.length > 0 || negSpans.length > 0) {
    emitStage(2, `Stage 2/4 · Grounding ${posSpans.length + negSpans.length} clinical spans...`);
    await yieldTurn();
    try {
      const posChunkAssignments = new Map();
      const negChunkAssignments = new Map();

      if (isFallbackFullNote) {
        // Fallback single full note: scan all chunks once
        for (let ci = 0; ci < gbnf.symChunks.length; ci += 1) {
          posChunkAssignments.set(ci, [0]);
        }
      } else {
        const symRouterOpts = buildRouterOpts(gbnf.symChunks, 'None of these symptom groups match');
        const symRouterPrompt =
          'You are a clinical ontology router. Select which symptom group contains the best DDXPlus match for the target clinical phrase, or NONE if none match.';
        for (let si = 0; si < posSpans.length; si += 1) {
          const rRes = await runSingleDirectChoice(
            'Task: Route one affirmed clinical symptom phrase to the matching DDXPlus group.',
            `Affirmed phrase: ${JSON.stringify(posSpans[si])}\nWhich symptom group contains the matching concept?`,
            symRouterOpts,
            { systemPrompt: symRouterPrompt, optionsInSystem: true, cachePrompt: true }
          );
          for (const ci of selectTopChunks(rRes.probabilities, gbnf.symChunks.length, 1, 2)) {
            if (!posChunkAssignments.has(ci)) posChunkAssignments.set(ci, []);
            posChunkAssignments.get(ci).push(si);
          }
        }
        for (let si = 0; si < negSpans.length; si += 1) {
          const rRes = await runSingleDirectChoice(
            'Task: Route one denied clinical symptom phrase (ignoring negation words) to the matching DDXPlus group.',
            `Denied phrase: ${JSON.stringify(negSpans[si])}\nWhich symptom group contains the concept being denied?`,
            symRouterOpts,
            { systemPrompt: symRouterPrompt, optionsInSystem: true, cachePrompt: true }
          );
          for (const ci of selectTopChunks(rRes.probabilities, gbnf.symChunks.length, 1, 2)) {
            if (!negChunkAssignments.has(ci)) negChunkAssignments.set(ci, []);
            negChunkAssignments.get(ci).push(si);
          }
        }
      }

      for (let ci = 0; ci < gbnf.symChunks.length; ci += 1) {
        const posSIs = posChunkAssignments.get(ci) || [];
        const negSIs = negChunkAssignments.get(ci) || [];
        if (posSIs.length === 0 && negSIs.length === 0) continue;
        const chunk = gbnf.symChunks[ci];
        const chunkOptions = [
          ...chunk.map((ev) => ({ key: ev.code, description: formatEvidenceOption(ev) })),
          { key: 'NONE', description: 'None of the above match this phrase' }
        ];
        for (const si of posSIs) {
          const spanPhrase = posSpans[si];
          const res = await runSingleDirectChoice(
            'Task: Map one isolated affirmed symptom/exposure phrase to the best matching DDXPlus option.',
            `Affirmed phrase: ${JSON.stringify(spanPhrase)}\nSelect the single best matching DDXPlus option (or NONE).`,
            chunkOptions,
            { systemPrompt: symChunkSystemPrompt, optionsInSystem: true, cachePrompt: true }
          );
          const noneProb = res.probabilities.NONE ?? 0;
          const ranked = chunk
            .map((ev) => ({ code: ev.code, prob: res.probabilities[ev.code] ?? 0, span: spanPhrase, chunkIdx: ci }))
            .filter((x) => x.prob > noneProb && x.prob >= 0.04)
            .sort((a, b) => b.prob - a.prob);
          if (ranked[0] && ranked[0].prob >= 0.25) posPrimaryBySpan[si].push(ranked[0]);
          if (ranked[1]) posRunnerUpBySpan[si].push(ranked[1]);
        }
        for (const si of negSIs) {
          const spanPhrase = negSpans[si];
          const res = await runSingleDirectChoice(
            'Task: Map one isolated denied/ruled-out symptom phrase (ignoring negation words) to the DDXPlus concept being denied.',
            `Denied symptom explicitly ruled out: ${JSON.stringify(spanPhrase)}\nWhich DDXPlus concept is being denied/ruled out (or NONE)?`,
            chunkOptions,
            { systemPrompt: symChunkSystemPrompt, optionsInSystem: true, cachePrompt: true }
          );
          const noneProb = res.probabilities.NONE ?? 0;
          const ranked = chunk
            .map((ev) => ({ code: ev.code, prob: res.probabilities[ev.code] ?? 0, span: spanPhrase, chunkIdx: ci }))
            .filter((x) => x.prob > noneProb && x.prob >= 0.04)
            .sort((a, b) => b.prob - a.prob);
          if (ranked[0] && ranked[0].prob >= 0.25) negPrimaryBySpan[si].push(ranked[0]);
          if (ranked[1]) negRunnerUpBySpan[si].push(ranked[1]);
        }
      }

      for (let si = 0; si < posSpans.length; si += 1) {
        const matches = posPrimaryBySpan[si].sort((a, b) => b.prob - a.prob);
        if (matches.length === 0) continue;
        const selected = isFallbackFullNote
          ? matches.slice(0, 6)
          : matches[0].code === 'E_53' && matches[1] && matches[1].prob >= 0.35
            ? [matches[0], matches[1]]
            : matches[1] && matches[1].prob >= 0.5
              ? [matches[0], matches[1]]
              : [matches[0]];
        for (const m of selected) {
          const meta = DDXPLUS_KB.evidences[m.code];
          if (meta) {
            if (!candidatePresent.has(meta.code)) {
              candidatePresent.set(meta.code, {
                code: meta.code,
                baseCode: meta.code,
                label: meta.label,
                span: m.span,
                spanProb: m.prob,
                spanIndices: new Set([si]),
                source: 'system_one'
              });
            } else {
              const existing = candidatePresent.get(meta.code);
              if (meta.code === 'E_53') {
                existing.spanIndices?.add(si);
              } else if (m.prob > (existing.spanProb ?? -1)) {
                existing.span = m.span;
                existing.spanProb = m.prob;
                existing.spanIndices = new Set([si]);
              }
            }
          }
        }
      }

      for (let si = 0; si < negSpans.length; si += 1) {
        const matches = negPrimaryBySpan[si].sort((a, b) => b.prob - a.prob);
        if (matches.length === 0) continue;
        const selected = matches[1] && matches[1].prob >= 0.7 ? [matches[0], matches[1]] : [matches[0]];
        for (const m of selected) {
          const meta = DDXPLUS_KB.evidences[m.code];
          if (meta && !candidateAbsent.has(meta.code)) {
            candidateAbsent.set(meta.code, {
              code: meta.code,
              baseCode: meta.code,
              label: meta.label,
              span: m.span,
              spanIdx: si,
              source: 'system_one'
            });
          }
        }
      }
    } catch (err) {
      if (isFatalWorkerRuntimeError(err)) throw err;
      console.warn('[openjev] Stage 2A error:', err?.message || err);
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
      'Does the clinical note describe localized physical pain, ache, discomfort, or soreness in any anatomical body part?',
      [
        { key: 'yes', description: 'Yes · physical pain, ache, or discomfort in a body location is described' },
        { key: 'no', description: 'No · no localized physical pain or discomfort is described' }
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
        span: decomposed.pain_locations.join('; ') || decomposed.present_symptoms.join('; ') || boundedNoteText,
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
    const siteNoteContext =
      boundedNoteText.length > 1400
        ? `Patient: ${normalizedAge}yo ${normalizedSex}\nClinical Note: ${boundNoteForContext(boundedNoteText, 1205, 0.75)}`
        : verifyNoteContext;
    const sitePrompt = `${siteNoteContext}\n\nMap each pain location to 1-2 matching anatomical labels from the allowed DDXPlus anatomical site list below:\n${locLines}${radLine}\n\nClinical anatomy convention: trunk/back pain corresponds to thoracic spine, posterior chest wall, or scapula (not head/neck unless head/neck pain is stated); abdominal pain corresponds to belly, flank, epigastric, hypochondrium, or iliac fossa.\n\nAllowed DDXPlus anatomical sites:\n${gbnf.siteListText}`;

    emitStage(3, 'Stage 3/4 · Mapping anatomy & history...');
    await yieldTurn();
    try {
      const s2b = await runGbnfJsonCompletion(
        'You are a clinical anatomy mapper. Map each listed pain location to 1-2 exact labels from the provided DDXPlus site list in valid JSON.',
        sitePrompt,
        siteGrammar,
        120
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
      if (isFatalWorkerRuntimeError(err)) throw err;
      console.warn('[openjev] Stage 2B error:', err?.message || err);
    }
  }

  // Stage 2C: Coarse-to-Fine 1-token choice() grounding for Antecedents (ev.label router -> Top-2 chunks, fallback to remaining if unmapped)
  if (antSpans.length > 0) {
    const antRouterOpts = [
      ...gbnf.antChunks.map((ch, idx) => ({
        key: String(idx),
        description: ch.map((ev) => ev.label).join('; ')
      })),
      { key: 'NONE', description: 'None of these medical history groups match' }
    ];
    const antRouterPrompt =
      'You are a clinical medical-history router. Select which antecedent group contains the best DDXPlus match for the target phrase, or NONE if none match.';
    const antSystemPrompt =
      'You are a clinical medical-history mapper. Match the target medical history, chronic condition, risk factor, or exposure phrase to the single best matching DDXPlus antecedent option below, or choose NONE if no option matches.';
    const antPrimaryBySpan = antSpans.map(() => []);
    const antCheckedBySpan = antSpans.map(() => new Set());
    try {
      const antChunkAssignments = new Map();
      for (let si = 0; si < antSpans.length; si += 1) {
        const rRes = await runSingleDirectChoice(
          'Task: Route one medical history / risk factor phrase to the matching DDXPlus antecedent group.',
          `Target phrase: ${JSON.stringify(antSpans[si])}\nWhich antecedent group contains the matching concept?`,
          antRouterOpts,
          { systemPrompt: antRouterPrompt, optionsInSystem: true, cachePrompt: true }
        );
        for (const ci of selectTopChunks(rRes.probabilities, gbnf.antChunks.length, 1, 2)) {
          if (!antChunkAssignments.has(ci)) antChunkAssignments.set(ci, []);
          antChunkAssignments.get(ci).push(si);
          antCheckedBySpan[si].add(ci);
        }
      }
      for (let ci = 0; ci < gbnf.antChunks.length; ci += 1) {
        const sis = antChunkAssignments.get(ci) || [];
        if (sis.length === 0) continue;
        const chunk = gbnf.antChunks[ci];
        const chunkOptions = [
          ...chunk.map((ev) => ({ key: ev.code, description: formatEvidenceOption(ev) })),
          { key: 'NONE', description: 'None of the above match this medical history phrase' }
        ];
        for (const si of sis) {
          const spanPhrase = antSpans[si];
          const res = await runSingleDirectChoice(
            'Task: Map one isolated medical history / risk factor phrase to the best matching DDXPlus antecedent option.',
            `Target medical history / risk factor phrase: ${JSON.stringify(spanPhrase)}\nSelect the best matching DDXPlus antecedent option (or NONE).`,
            chunkOptions,
            { systemPrompt: antSystemPrompt, optionsInSystem: true, cachePrompt: true }
          );
          const noneProb = res.probabilities.NONE ?? 0;
          let bestCode = null;
          let bestProb = -1;
          for (const ev of chunk) {
            const p = res.probabilities[ev.code] ?? 0;
            if (p > bestProb) {
              bestProb = p;
              bestCode = ev.code;
            }
          }
          if (bestCode && bestProb > noneProb && bestProb >= 0.25) {
            antPrimaryBySpan[si].push({ code: bestCode, prob: bestProb, span: spanPhrase });
          }
        }
      }

      // Bounded fallback: check at most 1 additional top-ranked chunk for unmapped antecedent spans if within budget
      const unmappedAntSIs = antSpans.map((_, si) => si).filter((si) => antPrimaryBySpan[si].length === 0);
      if (unmappedAntSIs.length > 0 && !isOverBudget()) {
        for (let ci = 0; ci < gbnf.antChunks.length; ci += 1) {
          if (isOverBudget()) break;
          const sis = unmappedAntSIs.filter((si) => !antCheckedBySpan[si].has(ci) && antCheckedBySpan[si].size < 3);
          if (sis.length === 0) continue;
          const chunk = gbnf.antChunks[ci];
          const chunkOptions = [
            ...chunk.map((ev) => ({ key: ev.code, description: formatEvidenceOption(ev) })),
            { key: 'NONE', description: 'None of the above match this medical history phrase' }
          ];
          for (const si of sis) {
            antCheckedBySpan[si].add(ci);
            const spanPhrase = antSpans[si];
            const res = await runSingleDirectChoice(
              'Task: Map one isolated medical history / risk factor phrase to the best matching DDXPlus antecedent option.',
              `Target medical history / risk factor phrase: ${JSON.stringify(spanPhrase)}\nSelect the best matching DDXPlus antecedent option (or NONE).`,
              chunkOptions,
              { systemPrompt: antSystemPrompt, optionsInSystem: true, cachePrompt: true }
            );
            const noneProb = res.probabilities.NONE ?? 0;
            let bestCode = null;
            let bestProb = -1;
            for (const ev of chunk) {
              const p = res.probabilities[ev.code] ?? 0;
              if (p > bestProb) {
                bestProb = p;
                bestCode = ev.code;
              }
            }
            if (bestCode && bestProb > noneProb && bestProb >= 0.25) {
              antPrimaryBySpan[si].push({ code: bestCode, prob: bestProb, span: spanPhrase });
            }
          }
        }
      }

      for (let si = 0; si < antSpans.length; si += 1) {
        const matches = antPrimaryBySpan[si].sort((a, b) => b.prob - a.prob);
        if (matches.length === 0) continue;
        const m = matches[0];
        const meta = DDXPLUS_KB.evidences[m.code];
        if (meta && !candidateAntecedents.has(meta.code)) {
          candidateAntecedents.set(meta.code, {
            code: meta.code,
            baseCode: meta.code,
            label: meta.label,
            span: m.span,
            spanIdx: si,
            source: 'system_one'
          });
        }
      }
    } catch (err) {
      if (isFatalWorkerRuntimeError(err)) throw err;
      console.warn('[openjev] Stage 2C error:', err?.message || err);
    }
  }

  // Stage 3: 1-token noul() verification including DDXPLUS_KB ev.question + borderline label rescue
  emitStage(4, 'Stage 4/4 · Verifying clinical findings...');
  await yieldTurn();
  const verifyPresentPrompt =
    'Verify whether the clinical note explicitly states or clearly indicates the specified symptom or exposure (even using everyday phrasing). Answer strictly A or B.';
  const verifyNoulItem = async (item, sysPrompt, questionPrefix, allowLabelFallback = false) => {
    const qText = DDXPLUS_KB.evidences[item.code]?.question || '';
    const descText = qText || `"${item.label}"`;
    const check = await runSingleDirectChoice(
      verifyNoteContext,
      `${questionPrefix}: ${descText}`,
      [
        { key: 'yes', description: 'Yes · supported by the clinical note' },
        { key: 'no', description: 'No · not supported by the clinical note' }
      ],
      { systemPrompt: sysPrompt, optionsInSystem: true, cachePrompt: true }
    );
    const qConf = Number((check.probabilities.yes ?? 0.5).toFixed(3));
    if (qConf >= 0.45 || !qText || qText === item.label || qConf < (allowLabelFallback ? 0.15 : 0.22) || isOverBudget()) {
      return qConf;
    }
    // Secondary check using clinical label only for genuinely borderline scores
    const lblCheck = await runSingleDirectChoice(
      verifyNoteContext,
      `${questionPrefix} "${item.label}" (${qText}) for this patient?`,
      [
        { key: 'yes', description: 'Yes · supported by the clinical note' },
        { key: 'no', description: 'No · not supported by the clinical note' }
      ],
      { systemPrompt: sysPrompt, optionsInSystem: true, cachePrompt: true }
    );
    const lblConf = Number((lblCheck.probabilities.yes ?? 0.5).toFixed(3));
    return Math.max(qConf, lblConf);
  };

  const present = [];
  const verifiedPosSpanIndices = new Set();
  for (const item of selectStage3Candidates(candidatePresent, 10)) {
    const { spanIndices, spanProb: _omitProb, ...cleanItem } = item;
    if (item.baseCode === 'E_53' || item.baseCode === 'E_55' || item.baseCode === 'E_57') {
      present.push({
        ...cleanItem,
        confidence: item.baseCode === 'E_53' ? 0.92 : 0.88
      });
      if (spanIndices) spanIndices.forEach((si) => verifiedPosSpanIndices.add(si));
      continue;
    }
    if (isOverBudget()) {
      if ((item.spanProb ?? 0) >= 0.55) {
        present.push({ ...cleanItem, confidence: Number(Math.min(0.85, item.spanProb).toFixed(3)) });
        if (spanIndices) spanIndices.forEach((si) => verifiedPosSpanIndices.add(si));
      }
      continue;
    }
    const confidence = await verifyNoulItem(cleanItem, verifyPresentPrompt, 'Does the clinical note state or clearly indicate');
    if (confidence >= 0.45) {
      present.push({ ...cleanItem, confidence });
      if (spanIndices) spanIndices.forEach((si) => verifiedPosSpanIndices.add(si));
    }
  }

  // Bounded runner-up rescue: at most Top-1 strong runner per unverified span (within time budget)
  if (!isOverBudget()) {
    for (let si = 0; si < posSpans.length; si += 1) {
      if (verifiedPosSpanIndices.has(si) || isOverBudget()) continue;
      const topRunner = posRunnerUpBySpan[si]
        .filter((r) => r.prob >= 0.28)
        .sort((a, b) => b.prob - a.prob)[0];
      if (!topRunner) continue;
      const meta = DDXPLUS_KB.evidences[topRunner.code];
      if (!meta || present.some((p) => p.code === meta.code)) continue;
      const confidence = await verifyNoulItem(
        { code: meta.code, label: meta.label },
        verifyPresentPrompt,
        'Does the clinical note state or clearly indicate'
      );
      if (confidence >= 0.45) {
        present.push({
          code: meta.code,
          baseCode: meta.code,
          label: meta.label,
          span: topRunner.span,
          source: 'system_one',
          confidence
        });
        verifiedPosSpanIndices.add(si);
      }
    }
  }

  const verifyAbsentPrompt =
    'Verify whether the clinical note explicitly denies or rules out the specified symptom. Answer strictly A or B.';
  const absent = [];
  for (const item of [...candidateAbsent.values()].slice(0, 6)) {
    if (present.some((p) => p.code === item.code) || isOverBudget()) continue;
    const confidence = await verifyNoulItem(item, verifyAbsentPrompt, 'Does the clinical note explicitly deny or rule out', true);
    if (confidence >= 0.45) {
      absent.push({ ...item, confidence });
    }
  }

  const antecedents = [];
  const verifiedAntSpanIndices = new Set();
  for (const item of [...candidateAntecedents.values()].slice(0, 6)) {
    if (isOverBudget()) break;
    const confidence = await verifyNoulItem(item, verifyPresentPrompt, 'Does the clinical note state or clearly indicate');
    if (confidence >= 0.45) {
      antecedents.push({ ...item, confidence });
      if (Number.isInteger(item.spanIdx)) verifiedAntSpanIndices.add(item.spanIdx);
    }
  }

  // Context-disambiguated grounding for Stage 1 exposures_or_triggers (bounded to 2 triggers & Top-1/Top-2 chunks)
  const contextTriggers = [
    ...triggerSpans.map((phrase) => ({ phrase, isAntecedentFallback: false })),
    ...antSpans.filter((_, si) => !verifiedAntSpanIndices.has(si)).slice(0, 1).map((phrase) => ({ phrase, isAntecedentFallback: true }))
  ].slice(0, 2);
  if (contextTriggers.length > 0 && !isOverBudget()) {
    const triggerNoteContext =
      boundedNoteText.length > 900
        ? `Patient: ${normalizedAge}yo ${normalizedSex}\nClinical Note: ${boundNoteForContext(boundedNoteText, 855, 0.7)}`
        : verifyNoteContext;
    const symRouterOpts = buildRouterOpts(gbnf.symChunks, 'None of these symptom groups match');
    const symRouterPrompt =
      'You are a clinical ontology router. Select which symptom group contains the best DDXPlus match for the target clinical phrase, or NONE if none match.';
    for (const { phrase } of contextTriggers) {
      if (isOverBudget()) break;
      const rRes = await runSingleDirectChoice(
        triggerNoteContext,
        `Exposure or trigger phrase in note: ${JSON.stringify(phrase)}\nWhich symptom/exposure group could this correspond to?`,
        symRouterOpts,
        { systemPrompt: symRouterPrompt, optionsInSystem: true, cachePrompt: true }
      );
      for (const ci of selectTopChunks(rRes.probabilities, gbnf.symChunks.length, 1, 2)) {
        const chunk = gbnf.symChunks[ci];
        const chunkOptions = [
          ...chunk.map((ev) => ({ key: ev.code, description: formatEvidenceOption(ev) })),
          { key: 'NONE', description: 'None of the above match this phrase' }
        ];
        const res = await runSingleDirectChoice(
          triggerNoteContext,
          `Exposure/trigger phrase in context of note: ${JSON.stringify(phrase)}\nSelect the best matching DDXPlus option (or NONE).`,
          chunkOptions,
          { systemPrompt: symChunkSystemPrompt, optionsInSystem: true, cachePrompt: true }
        );
        const noneProb = res.probabilities.NONE ?? 0;
        const top = chunk
          .map((ev) => ({ code: ev.code, prob: res.probabilities[ev.code] ?? 0 }))
          .sort((a, b) => b.prob - a.prob)[0];
        if (top && top.prob > noneProb && top.prob >= 0.2) {
          const meta = DDXPLUS_KB.evidences[top.code];
          if (meta && !present.some((p) => p.code === meta.code) && !absent.some((a) => a.code === meta.code)) {
            const confidence = await verifyNoulItem(
              { code: meta.code, label: meta.label },
              verifyPresentPrompt,
              'Does the clinical note state or clearly indicate'
            );
            if (confidence >= 0.45) {
              present.push({
                code: meta.code,
                baseCode: meta.code,
                label: meta.label,
                span: phrase,
                source: 'system_one',
                confidence
              });
              break;
            }
          }
        }
      }
    }
  }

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
  lastExtractMemo = { key: memoKey, ts: Date.now(), result };
  send('extract_result', result);
  return result;
}

export function buildCompactEvaluationState(state) {
  const rawVignette = state?.case_metadata?.clinical_vignette || state?.clinical_vignette || null;
  const dedupedVignette = typeof rawVignette === 'string' ? dedupeRepeatedSentences(rawVignette) : rawVignette;
  const boundedVignette =
    typeof dedupedVignette === 'string' && dedupedVignette.length > 800
      ? boundNoteForContext(dedupedVignette, 805, 0.75)
      : dedupedVignette;
  return {
    rawVignette,
    dedupedVignette,
    compactState: JSON.stringify({
      clinical_vignette: boundedVignette,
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
      qmr_dt_candidate_shortlist: (state?.qmr_dt_candidate_shortlist || [])
        .slice(0, 6)
        .map((c) => ({
          id: c.id,
          name: c.name,
          icd10: c.icd10,
          organSystem: c.organSystem ?? c.organ_system,
          bayesianPosterior: c.bayesianPosterior ?? c.qmr_dt_posterior,
          ddxSeverity: c.ddxSeverity ?? c.ddx_severity_tier
        }))
    })
  };
}

async function evaluateClinicalState({ requestId = null, state, candidates, organSystems, questions }) {
  if (!engine || !loadedModelId) {
    throw new Error('OpenJev model is not loaded yet. Click "Load OpenJev Model" first.');
  }

  const startedAt = performance.now();
  const { rawVignette, dedupedVignette, compactState } = buildCompactEvaluationState(state);

  const candList = (candidates && candidates.length ? candidates : state?.qmr_dt_candidate_shortlist || DDXPLUS_KB.conditions).slice(0, 12);
  const evalMemoKey = buildEvalMemoKey({
    modelId: loadedModelId,
    rawVignette,
    dedupedVignette,
    compactState,
    candList,
    organSystems,
    questions
  });
  if (lastEvalMemo && lastEvalMemo.key === evalMemoKey && Date.now() - lastEvalMemo.ts < 120000) {
    const cachedEval = {
      ...lastEvalMemo.result,
      requestId,
      latencyMs: Math.round(performance.now() - startedAt)
    };
    send('evaluated', cachedEval);
    return cachedEval;
  }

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

  lastEvalMemo = { key: evalMemoKey, ts: Date.now(), result: payloadOut };
  send('evaluated', payloadOut);
  return payloadOut;
}

if (typeof self !== 'undefined' && typeof self.addEventListener === 'function') {
  let workerMessageQueue = Promise.resolve();
  self.addEventListener('message', ({ data }) => {
    const requestId = data?.requestId ?? null;
    workerMessageQueue = workerMessageQueue.then(async () => {
      try {
        if (data.type === 'load') {
          await loadModel(data.modelId, { allowCpuFallback: Boolean(data.allowCpuFallback) });
        } else if (data.type === 'extract_findings') {
          await extractClinicalFindings(data);
        } else if (data.type === 'evaluate') {
          const evalPayload = data.payload || data;
          await evaluateClinicalState({
            requestId,
            state: evalPayload.state,
            candidates: evalPayload.candidates,
            organSystems: evalPayload.organSystems,
            questions: evalPayload.questions
          });
        }
      } catch (err) {
        const fatal = Boolean(err?.fatal) || isFatalWorkerRuntimeError(err);
        if (fatal) {
          await clearEngineState();
        }
        send('error', {
          requestId,
          message: err?.message || String(err),
          fatal,
          webgpuUnavailable: Boolean(err?.webgpuUnavailable),
          requiresWebGPU: Boolean(err?.requiresWebGPU),
          modelId: err?.modelId || data?.modelId || null
        });
      }
    });
  });
}

import {
  DDXPLUS_KB,
  ORGAN_SYSTEM_FAMILIES,
  CONDITIONS_CATALOG,
  EVIDENCES_CATALOG,
  DOCTOR_ROS_GROUPS,
  CLINICAL_ORDER_SETS,
  getClinicianLabel,
  classifyInBrowserQmr,
  DEFAULT_OPENJEV_MODEL_ID,
  loadOpenJevModel,
  extractClinicalFindingsInBrowser,
  evaluateClinicalStateInBrowser,
  mergeOpenJevEvaluation,
  getLoadedOpenJevModelId,
  isOpenJevWorkerActive,
  resetOpenJevWorker,
  computeClinicalEsiLevel,
  resolveClinicalOrderSet
} from './clinical-browser-engine.js?v=5';

let currentClassification = null;
let activeEvidences = [];
let absentEvidences = [];
let activeCaseId = 'ddx-01-anaphylaxis';
let activeRosTab = 'charted';
let hasLocalBackend = false;
let revealTimers = [];
let narrativeDebounceTimer = null;
let chartOpenJevTimer = null;

// Parent-child evidence dependency map (pain, rash, edema attributes)
const CHILD_TO_PARENT_EVIDENCE = {
  E_54: 'E_53',
  E_55: 'E_53',
  E_56: 'E_53',
  E_57: 'E_53',
  E_58: 'E_53',
  E_59: 'E_53',
  E_130: 'E_129',
  E_131: 'E_129',
  E_132: 'E_129',
  E_133: 'E_129',
  E_134: 'E_129',
  E_135: 'E_129',
  E_136: 'E_129',
  E_152: 'E_151'
};

// Provenance, Clinician Overrides & Order Checklist State
const evidenceSources = new Map(); // baseCode -> 'hpi_system_one' | 'manual' | 'preset'
const tokenSources = new Map(); // exactToken -> 'hpi_system_one' | 'manual' | 'preset'
const manualOverrides = new Map(); // baseCode -> 'present' | 'absent' | 'removed'
const checkedOrderState = new Map(); // orderText -> boolean

// Single-flight OpenJev In-Browser System One Queue State (Default: qwen3-0.6b)
let openjevLoadingModelId = null;
let openjevLoadPromise = null;
let openjevQueueRunning = false;
let openjevQueuedTask = null;
let openjevLastError = null;
let openjevReleasedForActiveTab = false;
let suppressNarrativeFocusAutoLoad = false;
let encounterRunSeq = 0;
let lastExtractedSignature = null;
let lastExtractedNarrative = null;
let lastExtractedFindings = null;
let activePresetVignette = null;
let encounterIsInitialBootPreset = false;
let userInteractedWithEngineMode = false;

const OPENJEV_TAB_ID =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `tab-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const openjevLifecycleChannel =
  typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('ddx-openjev-lifecycle') : null;

function getDeviceMemoryGb() {
  if (typeof navigator === 'undefined') return null;
  const mem = Number(navigator.deviceMemory);
  return Number.isFinite(mem) && mem > 0 ? mem : null;
}

function getPreferredDefaultOpenJevModelId() {
  const memGb = getDeviceMemoryGb();
  return memGb !== null && memGb < 4 ? 'qwen3-0.6b' : DEFAULT_OPENJEV_MODEL_ID;
}

function getOpenJevModelShortLabel(modelId) {
  if (modelId === 'qwen3.5-4b') return 'Qwen3.5-4B (3.01 GB)';
  if (modelId === 'minicpm5-2b') return 'MiniCPM5-2B (1.56 GB)';
  return 'Qwen3-0.6B (639 MB)';
}

function broadcastOpenJevClaim(modelId) {
  if (!openjevLifecycleChannel || !modelId) return;
  try {
    openjevLifecycleChannel.postMessage({
      type: 'openjev_claiming_gpu',
      tabId: OPENJEV_TAB_ID,
      modelId,
      ts: Date.now()
    });
  } catch {
    // ignore BroadcastChannel errors
  }
}

const presetPillsEl = document.getElementById('preset-pills');
const activeCaseBadge = document.getElementById('active-case-id-badge');
const btnNewPatient = document.getElementById('btn-new-patient');
const narrativeInput = document.getElementById('clinical-narrative-input');
const nlpStatusBadge = document.getElementById('nlp-parse-status-badge');
const ageInput = document.getElementById('patient-age-input');
const sexSelect = document.getElementById('patient-sex-select');
const btnRunDiagnosis = document.getElementById('btn-run-diagnosis');
const runBtnLabel = document.getElementById('run-btn-label');

const evidenceSearchInput = document.getElementById('evidence-search-input');
const evidenceSearchResults = document.getElementById('evidence-search-results');
const rosTabsBar = document.getElementById('ros-tabs-bar');
const rosQuickGrid = document.getElementById('ros-quick-grid');
const activeEvidenceChips = document.getElementById('active-evidence-chips');
const activePosCountEl = document.getElementById('active-pos-count');
const activeNegCountEl = document.getElementById('active-neg-count');
const btnClearEvidences = document.getElementById('btn-clear-evidences');

const engineModeSelect = document.getElementById('engine-mode-select');
const byokKeyGroup = document.getElementById('byok-key-group');
const jevApiKeyInput = document.getElementById('jev-api-key-input');
const btnSaveApiKey = document.getElementById('btn-save-api-key');
const btnClearApiKey = document.getElementById('btn-clear-api-key');
const btnToggleKeyVis = document.getElementById('btn-toggle-key-vis');
const apiKeyStatusBadge = document.getElementById('api-key-status-badge');
const openjevControls = document.getElementById('openjev-controls');
const openjevStatusText = document.getElementById('openjev-status-text');
const btnLoadOpenjev = document.getElementById('btn-load-openjev');
const loadOpenjevLabel = document.getElementById('load-openjev-label');
const btnModeCloud = document.getElementById('btn-mode-cloud');
const btnModeOpenjev = document.getElementById('btn-mode-openjev');

const ESI_LABELS = {
  1: 'ESI Level 1 · Immediate Resuscitation',
  2: 'ESI Level 2 · Emergent High-Risk',
  3: 'ESI Level 3 · Urgent Multi-Resource',
  4: 'ESI Level 4 · Less Urgent (1 Resource)',
  5: 'ESI Level 5 · Non-Urgent Outpatient'
};

const ESI_SHORT_BADGE = {
  1: 'ESI 1 · IMMEDIATE RESUSCITATION',
  2: 'ESI 2 · EMERGENT RULE-OUT',
  3: 'ESI 3 · URGENT WORKUP',
  4: 'ESI 4 · LESS URGENT',
  5: 'ESI 5 · OUTPATIENT'
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function readNormalizedAgeInput() {
  const rawStr = String(ageInput?.value ?? '').trim();
  if (rawStr === '') return 45;
  const num = Number(rawStr);
  if (!Number.isFinite(num)) return 45;
  return Math.max(0, Math.min(105, Math.round(num)));
}

function getBrowserApiKey() {
  try {
    return (jevApiKeyInput?.value || localStorage.getItem('typesafe_jev_api_key') || '').trim();
  } catch {
    return (jevApiKeyInput?.value || '').trim();
  }
}

function isOpenJevSelected() {
  return String(engineModeSelect?.value || '').startsWith('openjev:');
}

function getSelectedOpenJevModelId() {
  const val = String(engineModeSelect?.value || '');
  return val.startsWith('openjev:') ? val.slice('openjev:'.length) : DEFAULT_OPENJEV_MODEL_ID;
}

function updateApiKeyBadge() {
  const k = getBrowserApiKey();
  if (apiKeyStatusBadge) {
    apiKeyStatusBadge.textContent = k
      ? 'BROWSER KEY ACTIVE'
      : hasLocalBackend
        ? 'SERVER .ENV'
        : 'OPENJEV LOCAL (NO KEY)';
  }
}

try {
  const savedKey = localStorage.getItem('typesafe_jev_api_key') || '';
  if (savedKey && jevApiKeyInput) {
    jevApiKeyInput.value = savedKey;
  }
} catch {
  // ignore storage errors
}
updateApiKeyBadge();

function setOpenJevStandbyStatus({ releasedForActiveTab = false } = {}) {
  if (!isOpenJevSelected()) return;
  const mid = getSelectedOpenJevModelId();
  if (getLoadedOpenJevModelId() === mid || openjevLoadingModelId === mid) return;
  const label = getOpenJevModelShortLabel(mid);
  const memGb = getDeviceMemoryGb();
  const lowRamPrefix =
    memGb !== null && memGb < 4
      ? mid === 'qwen3-0.6b'
        ? `Low RAM (${memGb} GB < 4 GB detected) · `
        : `Low RAM warning (${memGb} GB < 4 GB; Qwen3-0.6B recommended) · `
      : '';

  const headerStatusEl = document.getElementById('engine-status-text');
  if (releasedForActiveTab) {
    openjevReleasedForActiveTab = true;
    if (openjevStatusText) {
      openjevStatusText.textContent = 'GPU memory released for active tab · Submit HPI or click Load to resume';
    }
    if (nlpStatusBadge) {
      nlpStatusBadge.textContent = `${mid.toUpperCase()} Standby · GPU memory released for active tab`;
    }
    if (headerStatusEl) {
      headerStatusEl.textContent = `OPENJEV ${mid.toUpperCase()} · STANDBY`;
    }
  } else if (!openjevLastError && !openjevReleasedForActiveTab) {
    if (openjevStatusText) {
      openjevStatusText.textContent = `${lowRamPrefix}${label} Standby · Auto-loads on HPI focus/submit or Load click`;
    }
    if (nlpStatusBadge && !openjevQueuedTask) {
      nlpStatusBadge.textContent = `${mid.toUpperCase()} Standby · Auto-loads on HPI focus/submit`;
    }
    if (headerStatusEl && !currentClassification?.engine?.liveApi) {
      headerStatusEl.textContent = `OPENJEV ${mid.toUpperCase()} · STANDBY`;
    }
  }
  if (loadOpenjevLabel) {
    loadOpenjevLabel.textContent = openjevLastError
      ? `Retry Load ${mid.toUpperCase()}`
      : `Load & Run ${mid.toUpperCase()} In-Browser`;
  }
}

function syncEngineModeUI() {
  const openJev = isOpenJevSelected();
  if (btnModeCloud) btnModeCloud.classList.toggle('active', !openJev);
  if (btnModeOpenjev) btnModeOpenjev.classList.toggle('active', openJev);
  if (byokKeyGroup) byokKeyGroup.style.display = openJev ? 'none' : 'flex';
  if (openjevControls) openjevControls.style.display = openJev ? 'flex' : 'none';
  if (openJev) {
    const mid = getSelectedOpenJevModelId();
    if (loadOpenjevLabel) {
      if (getLoadedOpenJevModelId() === mid) {
        loadOpenjevLabel.textContent = `${mid.toUpperCase()} Ready`;
      } else if (openjevLoadingModelId === mid) {
        loadOpenjevLabel.textContent = `Loading ${mid.toUpperCase()}...`;
      } else if (openjevLastError) {
        loadOpenjevLabel.textContent = `Retry Load ${mid.toUpperCase()}`;
      } else {
        loadOpenjevLabel.textContent = `Load & Run ${mid.toUpperCase()} In-Browser`;
      }
    }
    if (!getLoadedOpenJevModelId() && openjevLoadingModelId !== mid && !openjevLastError) {
      setOpenJevStandbyStatus({ releasedForActiveTab: openjevReleasedForActiveTab });
    }
  }
  if (!openJev) {
    if (runBtnLabel && /System One|OpenJev/i.test(runBtnLabel.textContent || '')) {
      runBtnLabel.textContent = 'Update Differential & Triage';
    }
    const headerStatusEl = document.getElementById('engine-status-text');
    if (headerStatusEl && /OPENJEV/i.test(headerStatusEl.textContent || '')) {
      headerStatusEl.textContent =
        hasLocalBackend || getBrowserApiKey()
          ? 'TYPESAFE CLOUD · READY'
          : currentClassification && !currentClassification.engine?.liveApi
            ? `QMR-DT + PHRANK · ${currentClassification.engine.latencyMs}MS`
            : 'QMR-DT + PHRANK · READY';
    }
    if (
      nlpStatusBadge &&
      /Extracting|Queued · Loading|Standby/i.test(nlpStatusBadge.textContent || '') &&
      currentClassification
    ) {
      updateNlpBadgeFromClassification(currentClassification);
    }
  }
}

btnModeCloud?.addEventListener('click', () => {
  userInteractedWithEngineMode = true;
  openjevLastError = null;
  openjevReleasedForActiveTab = false;
  const wasOpenJev = isOpenJevSelected();
  if (engineModeSelect) engineModeSelect.value = 'typesafe-cloud';
  if (wasOpenJev || openjevLoadingModelId || getLoadedOpenJevModelId() || isOpenJevWorkerActive()) {
    encounterRunSeq += 1;
    openjevQueuedTask = null;
    if (chartOpenJevTimer) {
      clearTimeout(chartOpenJevTimer);
      chartOpenJevTimer = null;
    }
    if (openjevLoadingModelId || getLoadedOpenJevModelId() || isOpenJevWorkerActive()) {
      resetOpenJevWorker();
      openjevLoadingModelId = null;
      openjevLoadPromise = null;
    }
  }
  syncEngineModeUI();
});

btnModeOpenjev?.addEventListener('click', () => {
  userInteractedWithEngineMode = true;
  openjevLastError = null;
  openjevReleasedForActiveTab = false;
  if (engineModeSelect && !isOpenJevSelected()) {
    engineModeSelect.value = `openjev:${getPreferredDefaultOpenJevModelId()}`;
    encounterRunSeq += 1;
  }
  syncEngineModeUI();
});

engineModeSelect?.addEventListener('change', () => {
  userInteractedWithEngineMode = true;
  openjevLastError = null;
  openjevReleasedForActiveTab = false;
  encounterRunSeq += 1;
  openjevQueuedTask = null;
  if (chartOpenJevTimer) {
    clearTimeout(chartOpenJevTimer);
    chartOpenJevTimer = null;
  }
  if (
    (openjevLoadingModelId && (!isOpenJevSelected() || openjevLoadingModelId !== getSelectedOpenJevModelId())) ||
    (getLoadedOpenJevModelId() && (!isOpenJevSelected() || getLoadedOpenJevModelId() !== getSelectedOpenJevModelId())) ||
    (isOpenJevWorkerActive() && !isOpenJevSelected())
  ) {
    resetOpenJevWorker();
    openjevLoadingModelId = null;
    openjevLoadPromise = null;
  }
  syncEngineModeUI();
  if (isOpenJevSelected() && !hasLocalBackend && !getBrowserApiKey()) {
    triggerOpenJevLoad(getSelectedOpenJevModelId(), { supersede: true }).catch(() => {});
  }
});

btnToggleKeyVis?.addEventListener('click', () => {
  if (!jevApiKeyInput) return;
  const isPass = jevApiKeyInput.type === 'password';
  jevApiKeyInput.type = isPass ? 'text' : 'password';
  btnToggleKeyVis.textContent = isPass ? 'Hide' : 'Show';
});

btnSaveApiKey?.addEventListener('click', () => {
  try {
    const val = (jevApiKeyInput?.value || '').trim();
    if (val) localStorage.setItem('typesafe_jev_api_key', val);
    else localStorage.removeItem('typesafe_jev_api_key');
  } catch {
    // ignore
  }
  updateApiKeyBadge();
  runCurrentEncounter();
});

btnClearApiKey?.addEventListener('click', () => {
  if (jevApiKeyInput) jevApiKeyInput.value = '';
  try {
    localStorage.removeItem('typesafe_jev_api_key');
  } catch {
    // ignore
  }
  updateApiKeyBadge();
});

async function triggerOpenJevLoad(
  modelId = getSelectedOpenJevModelId(),
  { supersede = false, noAutoFallback = false } = {}
) {
  if (getLoadedOpenJevModelId() === modelId) {
    openjevLastError = null;
    openjevReleasedForActiveTab = false;
    broadcastOpenJevClaim(modelId);
    syncEngineModeUI();
    return { modelId, cached: true, warmupMs: 0 };
  }
  if (supersede && openjevLoadingModelId && openjevLoadingModelId !== modelId) {
    resetOpenJevWorker();
    openjevLoadingModelId = null;
    openjevLoadPromise = null;
  }
  if (openjevLoadingModelId === modelId && openjevLoadPromise) {
    return openjevLoadPromise;
  }
  if (openjevLoadPromise && !supersede) {
    await openjevLoadPromise.catch(() => null);
    if (getLoadedOpenJevModelId() === modelId) {
      return { modelId, cached: true, warmupMs: 0 };
    }
  }

  let thisLoadPromise = null;
  const runLoad = async () => {
    openjevLastError = null;
    openjevReleasedForActiveTab = false;
    openjevLoadingModelId = modelId;
    broadcastOpenJevClaim(modelId);

    const headerStatusEl = document.getElementById('engine-status-text');
    if (openjevStatusText) openjevStatusText.textContent = `Initializing ${modelId.toUpperCase()} in WebAssembly...`;
    if (loadOpenjevLabel) loadOpenjevLabel.textContent = `Loading ${modelId.toUpperCase()}...`;
    if (headerStatusEl && isOpenJevSelected()) {
      headerStatusEl.textContent = `OPENJEV · LOADING ${modelId.toUpperCase()}`;
    }

    try {
      const info = await loadOpenJevModel(modelId, (evt) => {
        if (openjevLoadingModelId !== modelId) return;
        if (evt.type === 'loading' && openjevStatusText) openjevStatusText.textContent = evt.message;
        if (evt.type === 'progress') {
          if (openjevStatusText && evt.text) openjevStatusText.textContent = evt.text;
          if (headerStatusEl && isOpenJevSelected() && typeof evt.percent === 'number') {
            headerStatusEl.textContent = `OPENJEV · ${evt.percent}%`;
          }
        }
      });
      if (openjevLoadingModelId === modelId) {
        openjevLoadingModelId = null;
      }
      if (getLoadedOpenJevModelId() === modelId) {
        if (openjevStatusText) {
          openjevStatusText.textContent = `${info.modelName || modelId} Ready (warmup ${info.warmupMs ?? 0}ms · System One ready)`;
        }
        if (headerStatusEl && isOpenJevSelected()) {
          headerStatusEl.textContent = `OPENJEV ${modelId.toUpperCase()} · READY`;
        }
        syncEngineModeUI();
        if (nlpStatusBadge && !openjevQueuedTask && isOpenJevSelected()) {
          if (currentClassification) {
            updateNlpBadgeFromClassification(currentClassification);
          } else {
            nlpStatusBadge.textContent = `${modelId.toUpperCase()} Ready · System One active`;
          }
        }
      }
      return info;
    } catch (err) {
      if (openjevLoadingModelId === modelId) {
        openjevLoadingModelId = null;
      }
      if (err?.superseded || /superseded/i.test(err?.message || '')) {
        return null;
      }
      resetOpenJevWorker();

      if (err?.webgpuUnavailable && modelId !== 'qwen3-0.6b' && !noAutoFallback && isOpenJevSelected()) {
        if (engineModeSelect) engineModeSelect.value = 'openjev:qwen3-0.6b';
        syncEngineModeUI();
        if (openjevStatusText) {
          openjevStatusText.textContent = `WebGPU unavailable for ${modelId.toUpperCase()} · Auto-falling back to Qwen3-0.6B (639 MB)...`;
        }
        if (nlpStatusBadge) {
          nlpStatusBadge.textContent = `WebGPU Unavailable · Falling back to Qwen3-0.6B...`;
        }
        return triggerOpenJevLoad('qwen3-0.6b', { supersede: true, noAutoFallback: true });
      }

      openjevLastError = err?.message || String(err);
      if (openjevStatusText) {
        openjevStatusText.textContent = `OpenJev Error (${modelId.toUpperCase()}): ${openjevLastError} · QMR-DT Active · Retry or switch to Qwen3-0.6B`;
      }
      if (loadOpenjevLabel) loadOpenjevLabel.textContent = `Retry Load ${modelId.toUpperCase()}`;
      if (headerStatusEl && isOpenJevSelected()) {
        headerStatusEl.textContent = `OPENJEV LOAD FAILED · QMR-DT ACTIVE`;
      }
      if (nlpStatusBadge && isOpenJevSelected()) {
        nlpStatusBadge.textContent = `OpenJev Load Failed (${modelId.toUpperCase()}) · QMR-DT Active`;
      }
      if (runBtnLabel && isOpenJevSelected()) {
        runBtnLabel.textContent = 'Update Differential & Triage';
      }
      return null;
    } finally {
      if (openjevLoadPromise === thisLoadPromise) {
        openjevLoadPromise = null;
      }
    }
  };

  thisLoadPromise = runLoad();
  openjevLoadPromise = thisLoadPromise;
  return thisLoadPromise;
}

btnLoadOpenjev?.addEventListener('click', async () => {
  const mid = getSelectedOpenJevModelId();
  const wasLoaded = getLoadedOpenJevModelId() === mid;
  const info = await triggerOpenJevLoad(mid, { supersede: true });
  if (
    (wasLoaded || info) &&
    isOpenJevSelected() &&
    currentClassification &&
    !encounterIsInitialBootPreset &&
    getLoadedOpenJevModelId() === mid
  ) {
    const cleanNarrative = (narrativeInput?.value || '').trim();
    const age = readNormalizedAgeInput();
    const sex = sexSelect?.value || 'F';
    const hasAnyInput =
      activeEvidences.some((e) => e !== 'E_204_@_V_10') ||
      absentEvidences.length > 0 ||
      Boolean(cleanNarrative);
    if (!hasAnyInput) return;
    const sig = `${cleanNarrative}::${age}::${sex}`;
    openjevQueuedTask = {
      seq: encounterRunSeq,
      narrative: cleanNarrative,
      age,
      sex,
      caseId: activeCaseId,
      needsExtract: Boolean(cleanNarrative) && sig !== lastExtractedSignature
    };
    drainOpenJevQueue();
  }
});

async function applyOpenJevToClassification(
  data,
  targetModelId = getSelectedOpenJevModelId(),
  expectedSeq = encounterRunSeq
) {
  if (!data) return currentClassification || data;
  if (
    expectedSeq !== encounterRunSeq ||
    openjevQueuedTask ||
    !isOpenJevSelected() ||
    getLoadedOpenJevModelId() !== targetModelId
  ) {
    return currentClassification || data;
  }

  if (openjevStatusText) {
    openjevStatusText.textContent = `Running ${targetModelId} 10-primitive direct logit readout over ${data.rankedCandidates.length} candidates...`;
  }

  const evalRes = await evaluateClinicalStateInBrowser({
    state: data.systemOneInspector.state,
    candidates: data.rankedCandidates,
    organSystems: ORGAN_SYSTEM_FAMILIES,
    questions: data.systemOneInspector.questions,
    modelId: targetModelId
  });

  if (
    !evalRes ||
    expectedSeq !== encounterRunSeq ||
    openjevQueuedTask ||
    !isOpenJevSelected() ||
    getLoadedOpenJevModelId() !== targetModelId
  ) {
    return currentClassification || data;
  }
  const merged = mergeOpenJevEvaluation(data, evalRes);
  currentClassification = merged;
  renderClassification(merged, { animate: false });
  return merged;
}

// Top Drawers Toggle Logic
const btnToggleEngine = document.getElementById('btn-toggle-engine');
const btnCloseEngine = document.getElementById('btn-close-engine');
const drawerEngine = document.getElementById('drawer-engine');

const btnToggleEval = document.getElementById('btn-toggle-eval');
const btnCloseEval = document.getElementById('btn-close-eval');
const drawerEval = document.getElementById('drawer-eval');

const btnToggleArch = document.getElementById('btn-toggle-arch');
const btnCloseArch = document.getElementById('btn-close-arch');
const drawerArch = document.getElementById('drawer-arch');

function toggleDrawer(targetDrawer, targetBtn) {
  const isHidden = targetDrawer.hasAttribute('hidden');
  [drawerEngine, drawerEval, drawerArch].forEach((d) => d?.setAttribute('hidden', ''));
  [btnToggleEngine, btnToggleEval, btnToggleArch].forEach((b) => b?.setAttribute('aria-expanded', 'false'));
  if (isHidden) {
    targetDrawer.removeAttribute('hidden');
    targetBtn?.setAttribute('aria-expanded', 'true');
  }
}

btnToggleEngine?.addEventListener('click', () => toggleDrawer(drawerEngine, btnToggleEngine));
btnCloseEngine?.addEventListener('click', () => toggleDrawer(drawerEngine, btnToggleEngine));

btnToggleEval?.addEventListener('click', () => toggleDrawer(drawerEval, btnToggleEval));
btnCloseEval?.addEventListener('click', () => toggleDrawer(drawerEval, btnToggleEval));

btnToggleArch?.addEventListener('click', () => toggleDrawer(drawerArch, btnToggleArch));
btnCloseArch?.addEventListener('click', () => toggleDrawer(drawerArch, btnToggleArch));

// Evidence State Helpers (+ Present vs - Denies vs Clear)
function getActiveBaseSet() {
  return new Set(activeEvidences.filter((e) => e !== 'E_204_@_V_10').map((e) => e.split('_@_')[0]));
}

function getAbsentBaseSet() {
  return new Set(absentEvidences.map((e) => e.split('_@_')[0]));
}

function isValidSubTokenValue(meta, val) {
  if (!val || val.includes('<') || val.includes('>') || val.includes('"') || val.includes("'")) {
    return false;
  }
  if (meta?.values && Object.keys(meta.values).length > 0) {
    return Object.prototype.hasOwnProperty.call(meta.values, val);
  }
  if (meta?.dataType === 'C') {
    if (val === 'low' || val === 'mod' || val === 'high') return true;
    const num = Number(val);
    return Number.isFinite(num);
  }
  return false;
}

function markEvidencePresent(code, { source = 'manual', skipRun = false, implied = false } = {}) {
  const raw = String(code || '').trim();
  const sepIdx = raw.indexOf('_@_');
  const base = sepIdx >= 0 ? raw.slice(0, sepIdx) : raw;
  const subVal = sepIdx >= 0 ? raw.slice(sepIdx + 3) : null;
  if (!base || !EVIDENCES_CATALOG[base]) return;
  const meta = EVIDENCES_CATALOG[base];
  if (sepIdx >= 0 && !isValidSubTokenValue(meta, subVal)) {
    return;
  }

  const parentCode = CHILD_TO_PARENT_EVIDENCE[base] || null;
  if (parentCode) {
    const pOverride = manualOverrides.get(parentCode);
    const parentIsDenied = absentEvidences.includes(parentCode) || pOverride === 'absent';
    if (source === 'manual') {
      if (parentIsDenied || !getActiveBaseSet().has(parentCode)) {
        markEvidencePresent(parentCode, { source: 'manual', skipRun: true, implied: true });
      }
    } else if (parentIsDenied || pOverride === 'removed') {
      return;
    }
  }

  if (source === 'manual') {
    if (implied) {
      if (manualOverrides.get(base) === 'absent' || manualOverrides.get(base) === 'removed') {
        manualOverrides.delete(base);
      }
    } else {
      manualOverrides.set(base, 'present');
    }
  }
  absentEvidences = absentEvidences.filter((e) => e.split('_@_')[0] !== base);

  if (raw === 'E_204_@_V_10') {
    activeEvidences = activeEvidences.filter((e) => e.split('_@_')[0] !== 'E_204');
    for (const k of [...tokenSources.keys()]) {
      if (k === 'E_204' || k.startsWith('E_204_@_')) tokenSources.delete(k);
    }
    evidenceSources.delete('E_204');
  } else {
    if (raw.includes('_@_')) {
      if (meta?.dataType === 'C') {
        activeEvidences = activeEvidences.filter((e) => e.split('_@_')[0] !== base);
        for (const k of [...tokenSources.keys()]) {
          if (k === base || k.startsWith(`${base}_@_` )) tokenSources.delete(k);
        }
      } else {
        activeEvidences = activeEvidences.filter((e) => e !== base);
      }
      if (!activeEvidences.includes(raw)) {
        activeEvidences.push(raw);
      }
    } else if (!activeEvidences.some((e) => e === raw || e.split('_@_')[0] === base)) {
      activeEvidences.push(raw);
    }
    const effectiveSrc = implied && source === 'manual' ? 'implied_manual' : source;
    evidenceSources.set(base, effectiveSrc);
    tokenSources.set(raw, effectiveSrc);
  }

  if (!skipRun) {
    scheduleChartRun();
  }
}

function scheduleChartRun() {
  renderRosTabsAndChart();
  runCurrentEncounter({ animate: false, skipOpenJev: true });
  if (isOpenJevSelected()) {
    if (chartOpenJevTimer) clearTimeout(chartOpenJevTimer);
    chartOpenJevTimer = setTimeout(() => {
      chartOpenJevTimer = null;
      runCurrentEncounter({ animate: false });
    }, 350);
  }
}

function pruneChildrenForParent(parentBase) {
  if (parentBase !== 'E_53' && parentBase !== 'E_129' && parentBase !== 'E_151') return;
  const prunedChildBases = new Set();
  activeEvidences = activeEvidences.filter((tok) => {
    const childBase = tok.split('_@_')[0];
    if (CHILD_TO_PARENT_EVIDENCE[childBase] === parentBase) {
      tokenSources.delete(tok);
      prunedChildBases.add(childBase);
      return false;
    }
    return true;
  });
  for (const childBase of prunedChildBases) {
    evidenceSources.delete(childBase);
    if (manualOverrides.get(childBase) === 'present') {
      manualOverrides.delete(childBase);
    }
  }
}

function markEvidenceAbsent(code, { source = 'manual', skipRun = false } = {}) {
  const base = String(code || '').split('_@_')[0];
  if (!base || !EVIDENCES_CATALOG[base]) return;
  if (source === 'manual') {
    manualOverrides.set(base, 'absent');
  }
  pruneChildrenForParent(base);
  activeEvidences = activeEvidences.filter((e) => e.split('_@_')[0] !== base);
  for (const k of [...tokenSources.keys()]) {
    if (k === base || k.startsWith(`${base}_@_` )) tokenSources.delete(k);
  }
  if (!absentEvidences.includes(base)) {
    absentEvidences.push(base);
  }
  evidenceSources.set(base, source);
  if (!skipRun) {
    scheduleChartRun();
  }
}

function removeEvidenceCompletely(code) {
  const base = String(code || '').split('_@_')[0];
  manualOverrides.set(base, 'removed');
  pruneChildrenForParent(base);
  activeEvidences = activeEvidences.filter((e) => e.split('_@_')[0] !== base);
  absentEvidences = absentEvidences.filter((e) => e.split('_@_')[0] !== base);
  evidenceSources.delete(base);
  for (const k of [...tokenSources.keys()]) {
    if (k === base || k.startsWith(`${base}_@_` )) tokenSources.delete(k);
  }
  scheduleChartRun();
}

function pruneHpiOnlyFindings() {
  activeEvidences = activeEvidences.filter((tok) => {
    const base = tok.split('_@_')[0];
    if (manualOverrides.get(base) === 'present') return true;
    return tokenSources.get(tok) !== 'hpi_system_one';
  });
  for (const [tok, src] of [...tokenSources.entries()]) {
    const base = tok.split('_@_')[0];
    if (src === 'hpi_system_one' && manualOverrides.get(base) !== 'present') {
      tokenSources.delete(tok);
    }
  }
  absentEvidences = absentEvidences.filter((base) => {
    if (manualOverrides.get(base) === 'absent') return true;
    return evidenceSources.get(base) !== 'hpi_system_one';
  });
  for (const [base, src] of [...evidenceSources.entries()]) {
    if (src === 'hpi_system_one' && !manualOverrides.has(base)) {
      if (!activeEvidences.some((e) => e.split('_@_')[0] === base) && !absentEvidences.includes(base)) {
        evidenceSources.delete(base);
      }
    }
  }
}

function prunePresetFindings() {
  activeEvidences = activeEvidences.filter((tok) => {
    const base = tok.split('_@_')[0];
    if (manualOverrides.get(base) === 'present') return true;
    return tokenSources.get(tok) !== 'preset';
  });
  for (const [tok, src] of [...tokenSources.entries()]) {
    const base = tok.split('_@_')[0];
    if (src === 'preset' && manualOverrides.get(base) !== 'present') {
      tokenSources.delete(tok);
    }
  }
  absentEvidences = absentEvidences.filter((base) => {
    if (manualOverrides.get(base) === 'absent') return true;
    return evidenceSources.get(base) !== 'preset';
  });
  for (const [base, src] of [...evidenceSources.entries()]) {
    if (src === 'preset' && !manualOverrides.has(base)) {
      if (!activeEvidences.some((e) => e.split('_@_')[0] === base) && !absentEvidences.includes(base)) {
        evidenceSources.delete(base);
      }
    }
  }
}

function detachActivePresetIfNarrativeChanged(cleanNarrative) {
  if (activePresetVignette === null) return false;
  if (cleanNarrative === activePresetVignette) return false;
  activePresetVignette = null;
  encounterIsInitialBootPreset = false;
  activeCaseId = 'custom-bedside-encounter';
  prunePresetFindings();
  lastExtractedSignature = null;
  lastExtractedNarrative = null;
  lastExtractedFindings = null;
  if (activeCaseBadge) activeCaseBadge.textContent = 'CASE: CUSTOM PATIENT CHART';
  presetPillsEl?.querySelectorAll('.sample-pill').forEach((btn) => btn.classList.remove('active'));
  renderRosTabsAndChart();
  return true;
}

function syncExtractedFindingsToChart(extracted) {
  pruneHpiOnlyFindings();
  if (!extracted) {
    renderRosTabsAndChart();
    return;
  }

  const normalized = Array.isArray(extracted)
    ? { present: extracted, absent: [], antecedents: [] }
    : extracted;

  for (const rawAbs of normalized.absent || []) {
    const code = typeof rawAbs === 'string' ? rawAbs.trim() : String(rawAbs?.code || '').trim();
    const base = (typeof rawAbs === 'object' && rawAbs?.baseCode) || code.split('_@_')[0];
    if (!base || !EVIDENCES_CATALOG[base]) continue;
    const override = manualOverrides.get(base);
    if (override === 'present' || override === 'removed' || evidenceSources.get(base) === 'manual') {
      continue;
    }
    markEvidenceAbsent(base, { source: 'hpi_system_one', skipRun: true });
  }

  const positives = [...(normalized.present || []), ...(normalized.antecedents || [])];
  for (const rawPos of positives) {
    const code = typeof rawPos === 'string' ? rawPos.trim() : String(rawPos?.code || '').trim();
    const base = (typeof rawPos === 'object' && rawPos?.baseCode) || code.split('_@_')[0];
    if (!code || !base || !EVIDENCES_CATALOG[base]) continue;
    const override = manualOverrides.get(base);
    if (override === 'absent' || override === 'removed' || absentEvidences.includes(base)) {
      continue;
    }
    if (code === 'E_204_@_V_10') {
      if (override !== 'present') {
        markEvidencePresent('E_204_@_V_10', { source: 'hpi_system_one', skipRun: true });
      }
      continue;
    }
    if (
      code.includes('_@_') &&
      EVIDENCES_CATALOG[base]?.dataType === 'C' &&
      [...tokenSources.entries()].some(([tok, src]) => tok.startsWith(`${base}_@_`) && src === 'manual')
    ) {
      continue;
    }
    // Gate compound child attributes if their parent symptom is denied or removed
    const parentCode = CHILD_TO_PARENT_EVIDENCE[base] || null;
    if (parentCode) {
      const pOverride = manualOverrides.get(parentCode);
      if (pOverride === 'absent' || pOverride === 'removed' || absentEvidences.includes(parentCode)) {
        continue;
      }
    }

    markEvidencePresent(code, { source: 'hpi_system_one', skipRun: true });

    if (parentCode && !getActiveBaseSet().has(parentCode)) {
      markEvidencePresent(parentCode, { source: 'hpi_system_one', skipRun: true });
    }
  }

  renderRosTabsAndChart();
}

// Render ROS Organ-System Tabs + Active Chart Buckets
function renderRosTabsAndChart() {
  const posBases = [...getActiveBaseSet()];
  const negBases = [...getAbsentBaseSet()];
  if (activePosCountEl) activePosCountEl.textContent = String(posBases.length);
  if (activeNegCountEl) activeNegCountEl.textContent = String(negBases.length);

  if (rosTabsBar) {
    const tabs = [
      { id: 'charted', label: `Active Patient Chart (${posBases.length} + / ${negBases.length} −)` },
      ...DOCTOR_ROS_GROUPS.map((g) => ({ id: g.id, label: g.label }))
    ];
    rosTabsBar.setAttribute('role', 'tablist');
    const existingBtns = rosTabsBar.querySelectorAll('[data-ros-tab]');
    if (existingBtns.length === tabs.length) {
      tabs.forEach((t, idx) => {
        const btn = existingBtns[idx];
        const isActive = activeRosTab === t.id;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('role', 'tab');
        btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
        btn.textContent = t.label;
      });
    } else {
      rosTabsBar.innerHTML = tabs
        .map(
          (t) => `
          <button type="button" role="tab" aria-selected="${activeRosTab === t.id ? 'true' : 'false'}" class="ros-tab-btn ${activeRosTab === t.id ? 'active' : ''}" data-ros-tab="${escapeHtml(t.id)}">
            ${escapeHtml(t.label)}
          </button>
        `
        )
        .join('');

      rosTabsBar.querySelectorAll('[data-ros-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeRosTab = btn.getAttribute('data-ros-tab') || 'charted';
          renderRosTabsAndChart();
        });
      });
    }
  }

  // Render Quick-Toggle Grid if an organ system tab is selected
  if (rosQuickGrid) {
    if (activeRosTab === 'charted') {
      rosQuickGrid.setAttribute('hidden', '');
    } else {
      const group = DOCTOR_ROS_GROUPS.find((g) => g.id === activeRosTab);
      if (group) {
        rosQuickGrid.removeAttribute('hidden');
        const posSet = getActiveBaseSet();
        const negSet = getAbsentBaseSet();
        rosQuickGrid.innerHTML = group.items
          .map((item) => {
            const isPos = posSet.has(item.code);
            const isNeg = negSet.has(item.code);
            const stateClass = isPos ? 'is-pos' : isNeg ? 'is-neg' : '';
            return `
              <div class="ros-item-card ${stateClass}" data-ros-card="${escapeHtml(item.code)}">
                <div class="ros-item-label">
                  <strong>${escapeHtml(item.shortLabel)}</strong>
                  <small>${escapeHtml(item.code)}</small>
                </div>
                <div class="ros-item-actions">
                  <button type="button" class="ros-toggle-btn pos ${isPos ? 'active' : ''}" data-ros-pos="${escapeHtml(item.code)}" title="Mark Present (+)">+ Yes</button>
                  <button type="button" class="ros-toggle-btn neg ${isNeg ? 'active' : ''}" data-ros-neg="${escapeHtml(item.code)}" title="Mark Denied / Pertinent Negative (−)">− No</button>
                </div>
              </div>
            `;
          })
          .join('');

        rosQuickGrid.querySelectorAll('[data-ros-card]').forEach((card) => {
          card.addEventListener('click', (e) => {
            if (e.target.closest('button')) return;
            const code = card.getAttribute('data-ros-card');
            if (getActiveBaseSet().has(code)) removeEvidenceCompletely(code);
            else markEvidencePresent(code);
          });
        });

        rosQuickGrid.querySelectorAll('[data-ros-pos]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const code = btn.getAttribute('data-ros-pos');
            if (getActiveBaseSet().has(code)) removeEvidenceCompletely(code);
            else markEvidencePresent(code);
          });
        });

        rosQuickGrid.querySelectorAll('[data-ros-neg]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const code = btn.getAttribute('data-ros-neg');
            if (getAbsentBaseSet().has(code)) removeEvidenceCompletely(code);
            else markEvidenceAbsent(code);
          });
        });
      }
    }
  }

  // Always render the Patient Chart Buckets (Pertinent Positives, Pertinent Negatives, PMH)
  if (!activeEvidenceChips) return;

  const posSymptoms = [];
  const pmhItems = [];
  for (const code of posBases) {
    const meta = EVIDENCES_CATALOG[code];
    if (!meta) continue;
    const details = activeEvidences
      .filter((e) => e.startsWith(`${code}_@_` ))
      .map((e) => {
        const v = e.split('_@_')[1];
        return meta.values?.[v] || v;
      });
    const obj = {
      code,
      clinicianLabel: getClinicianLabel(code),
      fullLabel: meta.label,
      ic: meta.informationContent,
      details
    };
    if (meta.isAntecedent) pmhItems.push(obj);
    else posSymptoms.push(obj);
  }

  const negItems = negBases
    .map((code) => {
      const meta = EVIDENCES_CATALOG[code];
      if (!meta) return null;
      return {
        code,
        clinicianLabel: getClinicianLabel(code),
        fullLabel: meta.label,
        ic: meta.informationContent
      };
    })
    .filter(Boolean);

  posSymptoms.sort((a, b) => b.ic - a.ic);
  pmhItems.sort((a, b) => b.ic - a.ic);
  negItems.sort((a, b) => b.ic - a.ic);

  const renderChip = (item, mode) => {
    const detStr = item.details?.length ? ` (${item.details.slice(0, 4).join(', ')})` : '';
    const prefix = mode === 'neg' ? '− Denies: ' : mode === 'pmh' ? 'Hx: ' : '+ ';
    const flipAttr =
      mode === 'neg'
        ? `data-flip-pos="${escapeHtml(item.code)}"`
        : `data-flip-neg="${escapeHtml(item.code)}"`;
    const flipTitle = mode === 'neg' ? 'Click to switch to + Present' : 'Click to switch to − Denies (Pertinent Negative)';
    const rawSrc = evidenceSources.get(item.code) || 'manual';
    const srcLabel =
      rawSrc === 'hpi_system_one' || rawSrc === 'system_one' || rawSrc === 'jev_system_one'
        ? 'HPI · System One'
        : rawSrc === 'preset'
          ? 'Preset'
          : 'Manual';
    return `
      <div class="evidence-chip ${mode === 'neg' ? 'denied-chip' : mode === 'pmh' ? 'antecedent' : 'positive-chip'}" title="${escapeHtml(item.fullLabel)} (${escapeHtml(item.code)} · IC ${item.ic.toFixed(1)} nats · ${escapeHtml(srcLabel)})">
        <button type="button" class="chip-flip-btn" ${flipAttr} title="${escapeHtml(flipTitle)}">
          ${escapeHtml(prefix)}${escapeHtml(item.clinicianLabel)}${escapeHtml(detStr)}
        </button>
        <button type="button" class="chip-remove" data-remove-code="${escapeHtml(item.code)}" aria-label="Remove ${escapeHtml(item.clinicianLabel)}">×</button>
      </div>
    `;
  };

  activeEvidenceChips.innerHTML = `
    <div class="chart-bucket">
      <div class="chart-bucket-header">
        <span class="mono-label">+ PRESENT (${posSymptoms.length})</span>
      </div>
      <div class="chart-chip-row">
        ${posSymptoms.length ? posSymptoms.map((x) => renderChip(x, 'pos')).join('') : '<span class="empty-chart-hint">None charted.</span>'}
      </div>
    </div>

    <div class="chart-bucket">
      <div class="chart-bucket-header">
        <span class="mono-label">− DENIED (${negItems.length})</span>
      </div>
      <div class="chart-chip-row">
        ${negItems.length ? negItems.map((x) => renderChip(x, 'neg')).join('') : '<span class="empty-chart-hint">None charted.</span>'}
      </div>
    </div>

    <div class="chart-bucket">
      <div class="chart-bucket-header">
        <span class="mono-label">HX / RISK FACTORS (${pmhItems.length})</span>
      </div>
      <div class="chart-chip-row">
        ${pmhItems.length ? pmhItems.map((x) => renderChip(x, 'pmh')).join('') : '<span class="empty-chart-hint">None charted.</span>'}
      </div>
    </div>
  `;

  activeEvidenceChips.querySelectorAll('[data-remove-code]').forEach((btn) => {
    btn.addEventListener('click', () => {
      removeEvidenceCompletely(btn.getAttribute('data-remove-code'));
    });
  });

  activeEvidenceChips.querySelectorAll('[data-flip-neg]').forEach((btn) => {
    btn.addEventListener('click', () => {
      markEvidenceAbsent(btn.getAttribute('data-flip-neg'));
    });
  });

  activeEvidenceChips.querySelectorAll('[data-flip-pos]').forEach((btn) => {
    btn.addEventListener('click', () => {
      markEvidencePresent(btn.getAttribute('data-flip-pos'));
    });
  });
}

// Search & Add Evidence from 223 DDXPlus Evidences with [+ Present] and [- Denies] buttons
evidenceSearchInput?.addEventListener('input', () => {
  const q = evidenceSearchInput.value.trim().toLowerCase();
  if (!q) {
    evidenceSearchResults?.setAttribute('hidden', '');
    return;
  }
  const matches = Object.values(EVIDENCES_CATALOG)
    .filter(
      (ev) =>
        getClinicianLabel(ev.code).toLowerCase().includes(q) ||
        ev.label.toLowerCase().includes(q) ||
        ev.question.toLowerCase().includes(q) ||
        ev.code.toLowerCase().includes(q)
    )
    .sort((a, b) => b.informationContent - a.informationContent)
    .slice(0, 10);

  if (!matches.length) {
    evidenceSearchResults?.setAttribute('hidden', '');
    return;
  }

  evidenceSearchResults.removeAttribute('hidden');
  evidenceSearchResults.innerHTML = matches
    .map(
      (m) => `
      <div class="evidence-result-item" data-search-row="${escapeHtml(m.code)}">
        <div>
          <strong>${escapeHtml(getClinicianLabel(m.code))}</strong>
          <div style="font-size:0.76rem; color:var(--card-muted);">${escapeHtml(m.label)} (${escapeHtml(m.code)} · ${m.isAntecedent ? 'PMH / Risk Factor' : 'Symptom'})</div>
        </div>
        <div class="search-item-actions">
          <button type="button" class="ros-toggle-btn pos" data-search-pos="${escapeHtml(m.code)}">+ Present</button>
          <button type="button" class="ros-toggle-btn neg" data-search-neg="${escapeHtml(m.code)}">− Denies</button>
        </div>
      </div>
    `
    )
    .join('');

  evidenceSearchResults.querySelectorAll('[data-search-row]').forEach((row) => {
    row.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      const code = row.getAttribute('data-search-row');
      evidenceSearchInput.value = '';
      evidenceSearchResults.setAttribute('hidden', '');
      markEvidencePresent(code);
    });
  });

  evidenceSearchResults.querySelectorAll('[data-search-pos]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const code = btn.getAttribute('data-search-pos');
      evidenceSearchInput.value = '';
      evidenceSearchResults.setAttribute('hidden', '');
      markEvidencePresent(code);
    });
  });

  evidenceSearchResults.querySelectorAll('[data-search-neg]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const code = btn.getAttribute('data-search-neg');
      evidenceSearchInput.value = '';
      evidenceSearchResults.setAttribute('hidden', '');
      markEvidenceAbsent(code);
    });
  });
});

function resetBlankPatient() {
  encounterIsInitialBootPreset = false;
  activeCaseId = 'custom-bedside-encounter';
  activeEvidences = [];
  absentEvidences = [];
  evidenceSources.clear();
  tokenSources.clear();
  manualOverrides.clear();
  checkedOrderState.clear();
  activePresetVignette = null;
  lastExtractedSignature = null;
  lastExtractedNarrative = null;
  lastExtractedFindings = null;
  openjevQueuedTask = null;
  if (narrativeDebounceTimer) {
    clearTimeout(narrativeDebounceTimer);
    narrativeDebounceTimer = null;
  }
  if (chartOpenJevTimer) {
    clearTimeout(chartOpenJevTimer);
    chartOpenJevTimer = null;
  }
  if (narrativeInput) narrativeInput.value = '';
  if (ageInput) ageInput.value = '45';
  if (sexSelect) sexSelect.value = 'F';
  if (activeCaseBadge) activeCaseBadge.textContent = 'CASE: CUSTOM PATIENT CHART';
  presetPillsEl?.querySelectorAll('.sample-pill').forEach((btn) => btn.classList.remove('active'));
  renderRosTabsAndChart();
  runCurrentEncounter();
}

function maybeTriggerIntentOpenJevLoad() {
  if (hasLocalBackend || getBrowserApiKey() || !isOpenJevSelected()) return;
  if (openjevLastError) return;
  const mid = getSelectedOpenJevModelId();
  if (getLoadedOpenJevModelId() === mid || openjevLoadingModelId === mid) return;
  triggerOpenJevLoad(mid).catch(() => {});
}

btnClearEvidences?.addEventListener('click', resetBlankPatient);
btnNewPatient?.addEventListener('click', () => {
  resetBlankPatient();
  suppressNarrativeFocusAutoLoad = true;
  try {
    narrativeInput?.focus();
  } finally {
    suppressNarrativeFocusAutoLoad = false;
  }
});

// Intent-triggered lazy OpenJev warm-up on HPI focus / input
narrativeInput?.addEventListener('focus', () => {
  if (!suppressNarrativeFocusAutoLoad) {
    maybeTriggerIntentOpenJevLoad();
  }
});

// Live debounced HPI narrative typing -> real-time clinical update
narrativeInput?.addEventListener('input', () => {
  const cleanNarr = (narrativeInput?.value || '').trim();
  detachActivePresetIfNarrativeChanged(cleanNarr);
  maybeTriggerIntentOpenJevLoad();
  if (chartOpenJevTimer) {
    clearTimeout(chartOpenJevTimer);
    chartOpenJevTimer = null;
  }
  if (narrativeDebounceTimer) clearTimeout(narrativeDebounceTimer);
  narrativeDebounceTimer = setTimeout(() => {
    narrativeDebounceTimer = null;
    runCurrentEncounter({ animate: false });
  }, 700);
});

let pointerDownInsideWorkbench = false;
let pendingDemographicRun = false;
let pendingDemographicTimer = null;

function flushPendingDemographicRun() {
  if (pendingDemographicTimer) {
    clearTimeout(pendingDemographicTimer);
    pendingDemographicTimer = null;
  }
  if (pendingDemographicRun) {
    pendingDemographicRun = false;
    runCurrentEncounter({ animate: false, skipOpenJev: Boolean(narrativeDebounceTimer) });
  }
}

document.addEventListener(
  'pointerdown',
  () => {
    pointerDownInsideWorkbench = true;
    setTimeout(() => {
      pointerDownInsideWorkbench = false;
      flushPendingDemographicRun();
    }, 400);
  },
  true
);

document.addEventListener(
  'pointerup',
  () => {
    setTimeout(() => {
      pointerDownInsideWorkbench = false;
      flushPendingDemographicRun();
    }, 25);
  },
  true
);

function handleDemographicChange() {
  if (pointerDownInsideWorkbench) {
    pendingDemographicRun = true;
    if (pendingDemographicTimer) clearTimeout(pendingDemographicTimer);
    pendingDemographicTimer = setTimeout(() => {
      pointerDownInsideWorkbench = false;
      flushPendingDemographicRun();
    }, 350);
    return;
  }
  runCurrentEncounter({ animate: false, skipOpenJev: Boolean(narrativeDebounceTimer) });
}

ageInput?.addEventListener('change', handleDemographicChange);
sexSelect?.addEventListener('change', handleDemographicChange);

// Load Preset Clinical Case
function loadPresetCase(preset, { skipOpenJev = false, isInitialBoot = false } = {}) {
  encounterIsInitialBootPreset = Boolean(isInitialBoot);
  activeCaseId = preset.caseId;
  activeEvidences = [...preset.evidences];
  absentEvidences = [];
  evidenceSources.clear();
  tokenSources.clear();
  manualOverrides.clear();
  checkedOrderState.clear();
  for (const tok of activeEvidences) {
    const base = String(tok).split('_@_')[0];
    evidenceSources.set(base, 'preset');
    tokenSources.set(tok, 'preset');
  }
  if (narrativeDebounceTimer) {
    clearTimeout(narrativeDebounceTimer);
    narrativeDebounceTimer = null;
  }
  if (chartOpenJevTimer) {
    clearTimeout(chartOpenJevTimer);
    chartOpenJevTimer = null;
  }
  if (ageInput) ageInput.value = String(preset.age);
  if (sexSelect) sexSelect.value = preset.sex;
  if (narrativeInput) narrativeInput.value = preset.vignette;
  activePresetVignette = String(preset.vignette || '').trim();
  lastExtractedSignature = `${activePresetVignette}::${preset.age}::${preset.sex}`;
  lastExtractedNarrative = activePresetVignette;
  lastExtractedFindings = null;
  if (activeCaseBadge) activeCaseBadge.textContent = `CASE: ${preset.groundTruthName.toUpperCase()} (${preset.icd10})`;

  presetPillsEl?.querySelectorAll('.sample-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-case-id') === preset.caseId);
  });

  renderRosTabsAndChart();
  runCurrentEncounter({ animate: true, skipOpenJev });
}

function initPresetPills() {
  if (!presetPillsEl) return;
  const presets = DDXPLUS_KB.featuredPresets || [];
  presetPillsEl.innerHTML = presets
    .map(
      (p, idx) => `
      <button type="button" class="sample-pill ${idx === 0 ? 'active' : ''}" data-case-id="${escapeHtml(p.caseId)}">
        <span class="pill-dot"></span>
        <span>${escapeHtml(p.groundTruthName)} (${escapeHtml(p.age)}${escapeHtml(p.sex)} · ${escapeHtml(p.icd10)})</span>
      </button>
    `
    )
    .join('');

  presetPillsEl.querySelectorAll('.sample-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cid = btn.getAttribute('data-case-id');
      const found = presets.find((p) => p.caseId === cid);
      if (found) loadPresetCase(found);
    });
  });
}

function getResolvedOrderSet(data) {
  if (data?.orderSet) return data.orderSet;
  return resolveClinicalOrderSet({
    winner: data?.winner,
    cdrs: data?.telemetry?.clinicalDecisionRules,
    esiLevel: data?.routing?.esiLevel,
    telemetry: data?.telemetry,
    evidences: activeEvidences
  });
}

// Build EHR-Ready SOAP / Medical Decision Making (MDM) Note
function buildClinicalMdmNote(data) {
  const demo = data.telemetry.patientDemographics;
  const evSum = data.telemetry.evidenceSummary;
  const cdrs = data.telemetry.clinicalDecisionRules;
  const top5 = data.rankedCandidates.slice(0, 5);
  const orderSet = getResolvedOrderSet(data);
  const orderTitle = orderSet.orderSetTitle || orderSet.title || 'Clinical Order Set';

  const formatMdmFinding = (f) => {
    const lbl = f.clinicianLabel || getClinicianLabel(f.code);
    const meta = EVIDENCES_CATALOG[f.code];
    const chartDetails = activeEvidences
      .filter((e) => e.startsWith(`${f.code}_@_` ))
      .map((e) => {
        const v = e.slice(f.code.length + 3);
        return meta?.values?.[v] || v;
      });
    const detArr = chartDetails.length ? chartDetails : Array.isArray(f.details) ? f.details : [];
    const det = detArr.length ? ` (${detArr.join(', ')})` : '';
    return `${lbl}${det}`;
  };
  const posList = (evSum.allActiveSymptoms || evSum.topInformationContentFindings || []).map(formatMdmFinding);
  const negList = (evSum.allAbsentFindings || evSum.absentFindings || []).map((f) => f.clinicianLabel || getClinicianLabel(f.code));
  const pmhList = (evSum.allActiveAntecedents || evSum.activeAntecedents || []).map(formatMdmFinding);
  const hpiText = (narrativeInput?.value || '').trim() || `${demo.age}yo ${demo.sex} presenting for acute clinical evaluation.`;

  const lines = [
    `CLINICAL ASSESSMENT & MEDICAL DECISION MAKING (MDM)`,
    `===================================================`,
    `PATIENT: ${demo.age}yo ${demo.sex === 'M' ? 'Male' : 'Female'} | TRIAGE ACUITY: ${ESI_LABELS[data.routing.esiLevel] || 'ESI Level 3'}`,
    ``,
    `1. SUBJECTIVE / HPI SUMMARY:`,
    `   ${hpiText}`,
    `   • Pertinent Positives (+): ${posList.length ? posList.join(', ') : 'None documented'}`,
    `   • Pertinent Negatives (−): ${negList.length ? negList.join(', ') : 'None documented'}`,
    `   • PMH / Risk Factors (Hx): ${pmhList.length ? pmhList.join(', ') : 'None documented'}`,
    ``,
    `2. BEDSIDE CLINICAL DECISION RULES & RED FLAGS:`,
    `   • Modified HEART Score: ${cdrs.heartPathway.score}/${cdrs.heartPathway.maxScore} (${cdrs.heartPathway.tier})`,
    `   • Wells PE Criteria:    ${cdrs.wellsPe.score.toFixed(1)} pts (${cdrs.wellsPe.tier})`,
    `   • CURB-65 Severity:     ${cdrs.curb65.score}/${cdrs.curb65.maxScore} (${cdrs.curb65.tier})`,
    `   • Active Red Flags:     ${cdrs.redFlags.length ? cdrs.redFlags.join(' | ') : 'No immediate red flag triggers identified'}`,
    ``,
    `3. DIFFERENTIAL DIAGNOSIS (QMR-DT BAYESIAN + TYPESAFE SYSTEM ONE):`,
    ...top5.map(
      (c, i) =>
        `   ${i + 1}. ${c.name} [ICD-10 ${c.icd10}] · Posterior P = ${(c.probability * 100).toFixed(1)}%${c.ddxSeverity <= 2 ? ' [CRITICAL RULE-OUT]' : ''}\n` +
        `      Supporting: ${c.matchedSignature.map((s) => getClinicianLabel(s.code)).join(', ') || 'Clinical presentation'}`
    ),
    ``,
    `4. DIAGNOSTIC WORKUP & DISPOSITION PLAN (${orderTitle}):`,
    `   • Disposition: ${orderSet.disposition}`,
    ...(orderSet.orders || []).map((o) => `   [${checkedOrderState.get(o) ? 'x' : ' '}] ${o}`)
  ];

  if (orderSet.returnPrecautions?.length) {
    lines.push(`   • Return Precautions: ${orderSet.returnPrecautions.join(' | ')}`);
  }

  return lines.join('\n');
}

function updateNlpBadgeFromClassification(data) {
  const modelStr = String(data?.engine?.model || '');
  const fallbackMatch = modelStr.match(/fallback\s*\(([^)]+)\)/i);
  const extErr = data?.extraction?.error || '';
  const hasApiError = Boolean(extErr || fallbackMatch);

  if (hasApiError && !isOpenJevSelected()) {
    const httpMatch = `${extErr} ${modelStr}`.match(/HTTP\s*(\d+)/i);
    const codeLabel = httpMatch ? `HTTP ${httpMatch[1]}` : fallbackMatch?.[1] || 'ERROR';
    if (apiKeyStatusBadge) {
      apiKeyStatusBadge.textContent = `KEY REJECTED (${codeLabel})`;
    }
  } else if (data?.engine?.liveApi && !isOpenJevSelected()) {
    updateApiKeyBadge();
  }

  if (nlpStatusBadge && data?.telemetry?.evidenceSummary) {
    const posCnt =
      data.telemetry.evidenceSummary.activeSymptomCount + data.telemetry.evidenceSummary.activeAntecedentCount;
    const negCnt = data.telemetry.evidenceSummary.absentFindingCount || 0;
    const baseText = `System One Chart: ${posCnt} Present (+) · ${negCnt} Denied (−)`;
    if (hasApiError && !isOpenJevSelected()) {
      const errLabel = extErr || `API Fallback (${fallbackMatch?.[1] || 'Error'})`;
      nlpStatusBadge.textContent = `API Warning (${errLabel}) · ${baseText}`;
    } else if (
      isOpenJevSelected() &&
      !getLoadedOpenJevModelId() &&
      !openjevLoadingModelId &&
      !openjevQueuedTask
    ) {
      if (openjevLastError) {
        nlpStatusBadge.textContent = `OpenJev Error (${getSelectedOpenJevModelId().toUpperCase()}) · QMR-DT Active`;
      } else if (openjevReleasedForActiveTab) {
        nlpStatusBadge.textContent = `${getSelectedOpenJevModelId().toUpperCase()} Standby · GPU memory released for active tab`;
      } else {
        nlpStatusBadge.textContent = `${getSelectedOpenJevModelId().toUpperCase()} Standby · Auto-loads on HPI focus/submit (${posCnt} + / ${negCnt} −)`;
      }
    } else {
      nlpStatusBadge.textContent = baseText;
    }
  }
}

async function drainOpenJevQueue() {
  if (openjevQueueRunning) return;
  openjevQueueRunning = true;
  try {
    while (openjevQueuedTask) {
      const task = openjevQueuedTask;
      openjevQueuedTask = null;
      const targetModelId = getSelectedOpenJevModelId();
      const loadedBefore = getLoadedOpenJevModelId() === targetModelId;

      if (task.seq !== encounterRunSeq || !isOpenJevSelected()) {
        continue;
      }

      openjevLastError = null;
      openjevReleasedForActiveTab = false;
      broadcastOpenJevClaim(targetModelId);

      if (!loadedBefore) {
        if (nlpStatusBadge) {
          nlpStatusBadge.textContent = `Queued · Loading ${targetModelId.toUpperCase()}...`;
        }
        if (runBtnLabel) runBtnLabel.textContent = 'Queued for OpenJev...';
        await triggerOpenJevLoad(targetModelId, { supersede: true });
      }

      const activeModelId = getSelectedOpenJevModelId();
      if (
        (openjevQueuedTask && openjevQueuedTask.seq >= task.seq) ||
        task.seq !== encounterRunSeq ||
        getLoadedOpenJevModelId() !== activeModelId ||
        !isOpenJevSelected()
      ) {
        continue;
      }

      if (task.needsExtract && task.narrative) {
        if (nlpStatusBadge) nlpStatusBadge.textContent = `System One Extracting (${activeModelId})...`;
        if (runBtnLabel) runBtnLabel.textContent = 'Analyzing HPI (System One)...';

        const extracted = await extractClinicalFindingsInBrowser({
          narrative: task.narrative,
          age: task.age,
          sex: task.sex,
          modelId: activeModelId,
          onProgress: (ev) => {
            if (task.seq !== encounterRunSeq || !isOpenJevSelected()) return;
            if (ev?.label) {
              if (nlpStatusBadge) nlpStatusBadge.textContent = `${ev.label} (${activeModelId})`;
              if (runBtnLabel) runBtnLabel.textContent = ev.label;
            }
          }
        });

        if (
          task.seq !== encounterRunSeq ||
          (openjevQueuedTask && openjevQueuedTask.seq >= task.seq) ||
          getLoadedOpenJevModelId() !== activeModelId ||
          !isOpenJevSelected()
        ) {
          continue;
        }

        lastExtractedSignature = `${task.narrative}::${task.age}::${task.sex}`;
        lastExtractedNarrative = task.narrative;
        lastExtractedFindings = extracted;
        syncExtractedFindingsToChart(extracted);
      }

      if (
        task.seq !== encounterRunSeq ||
        (openjevQueuedTask && openjevQueuedTask.seq >= task.seq) ||
        getLoadedOpenJevModelId() !== activeModelId ||
        !isOpenJevSelected()
      ) {
        continue;
      }

      if (runBtnLabel) runBtnLabel.textContent = 'Evaluating System One...';

      const baseData = classifyInBrowserQmr(
        {
          evidences: activeEvidences,
          absentEvidences,
          extractedFindings: lastExtractedFindings,
          narrative: task.narrative,
          age: task.age,
          sex: task.sex
        },
        { caseId: task.caseId, narrative: task.narrative }
      );
      currentClassification = baseData;
      renderClassification(baseData, { animate: false });

      await applyOpenJevToClassification(baseData, activeModelId, task.seq);

      if (
        task.seq === encounterRunSeq &&
        !openjevQueuedTask &&
        isOpenJevSelected() &&
        getLoadedOpenJevModelId() === activeModelId
      ) {
        if (runBtnLabel) runBtnLabel.textContent = 'Update Differential & Triage';
        updateNlpBadgeFromClassification(currentClassification);
      }
    }
  } catch (err) {
    if (isOpenJevSelected()) {
      if (!err?.superseded && !/superseded/i.test(err?.message || '')) {
        resetOpenJevWorker();
        openjevQueuedTask = null;
        openjevLoadingModelId = null;
        openjevLoadPromise = null;
        openjevLastError = err?.message || String(err);
        const mid = getSelectedOpenJevModelId();
        if (nlpStatusBadge) {
          nlpStatusBadge.textContent = `OpenJev Error (${mid.toUpperCase()}) · QMR-DT Active · Retry or switch to Qwen3-0.6B`;
        }
        if (openjevStatusText) {
          openjevStatusText.textContent = `OpenJev Error: ${openjevLastError} · QMR-DT Active · Retry or switch to Qwen3-0.6B`;
        }
        if (loadOpenjevLabel) {
          loadOpenjevLabel.textContent = `Retry Load ${mid.toUpperCase()}`;
        }
        const headerStatusEl = document.getElementById('engine-status-text');
        if (headerStatusEl) {
          headerStatusEl.textContent = 'OPENJEV ERROR · QMR-DT ACTIVE';
        }
      }
      if (runBtnLabel && !openjevQueuedTask) runBtnLabel.textContent = 'Update Differential & Triage';
    }
  } finally {
    openjevQueueRunning = false;
    if (openjevQueuedTask && isOpenJevSelected()) {
      drainOpenJevQueue();
    } else if (runBtnLabel && !openjevQueuedTask && isOpenJevSelected()) {
      runBtnLabel.textContent = 'Update Differential & Triage';
    }
  }
}

async function runCurrentEncounter({ animate = false, forceExtract = false, skipOpenJev = false } = {}) {
  pendingDemographicRun = false;
  if (pendingDemographicTimer) {
    clearTimeout(pendingDemographicTimer);
    pendingDemographicTimer = null;
  }
  if (!skipOpenJev) {
    encounterIsInitialBootPreset = false;
    if (narrativeDebounceTimer) {
      clearTimeout(narrativeDebounceTimer);
      narrativeDebounceTimer = null;
    }
    if (chartOpenJevTimer) {
      clearTimeout(chartOpenJevTimer);
      chartOpenJevTimer = null;
    }
  }

  encounterRunSeq += 1;
  const mySeq = encounterRunSeq;

  const age = readNormalizedAgeInput();
  const sex = sexSelect?.value || 'F';
  const narrative = narrativeInput?.value || '';
  const cleanNarrative = narrative.trim();
  const sig = `${cleanNarrative}::${age}::${sex}`;

  detachActivePresetIfNarrativeChanged(cleanNarrative);

  if (!cleanNarrative || (lastExtractedNarrative !== null && cleanNarrative !== lastExtractedNarrative)) {
    pruneHpiOnlyFindings();
    lastExtractedSignature = null;
    lastExtractedNarrative = null;
    lastExtractedFindings = null;
    renderRosTabsAndChart();
  }

  // Instantaneous deterministic QMR-DT + Phrank pass over current chart codes (zero narrative regex)
  let data = classifyInBrowserQmr(
    {
      evidences: activeEvidences,
      absentEvidences,
      extractedFindings: lastExtractedFindings,
      narrative,
      age,
      sex
    },
    { caseId: activeCaseId, narrative }
  );

  currentClassification = data;
  renderClassification(data, { animate });
  updateNlpBadgeFromClassification(data);

  // Cloud TypeSafe API path
  if (!isOpenJevSelected() && (hasLocalBackend || getBrowserApiKey())) {
    if (runBtnLabel) runBtnLabel.textContent = 'Analyzing via TypeSafe Cloud...';
    try {
      const resp = await fetch('./api/classify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          caseId: activeCaseId,
          age,
          sex,
          narrative,
          evidences: activeEvidences,
          absentEvidences,
          apiKey: getBrowserApiKey()
        })
      });
      if (resp.ok && mySeq === encounterRunSeq && !isOpenJevSelected()) {
        data = await resp.json();
        if (data.extractedFindings) {
          lastExtractedFindings = data.extractedFindings;
          lastExtractedSignature = sig;
          lastExtractedNarrative = cleanNarrative;
          syncExtractedFindingsToChart(data.extractedFindings);
        }
        currentClassification = data;
        renderClassification(data, { animate: false });
        updateNlpBadgeFromClassification(data);
      } else if (!resp.ok && mySeq === encounterRunSeq && !isOpenJevSelected()) {
        if (apiKeyStatusBadge) apiKeyStatusBadge.textContent = `API ERROR (HTTP ${resp.status})`;
        if (nlpStatusBadge) nlpStatusBadge.textContent = `API Error (HTTP ${resp.status}) · QMR-DT Fallback Active`;
      }
    } catch {
      // keep browser QMR-DT result
    }
    if (runBtnLabel && mySeq === encounterRunSeq && !isOpenJevSelected()) {
      runBtnLabel.textContent = 'Update Differential & Triage';
    }
    return;
  }

  const hasAnyInput =
    activeEvidences.some((e) => e !== 'E_204_@_V_10') ||
    absentEvidences.length > 0 ||
    Boolean(cleanNarrative);

  if (isOpenJevSelected() && !skipOpenJev && !hasAnyInput) {
    openjevQueuedTask = null;
  }

  if (isOpenJevSelected() && !skipOpenJev && hasAnyInput) {
    const needsExtract = Boolean(cleanNarrative) && (forceExtract || sig !== lastExtractedSignature);
    const targetModelId = getSelectedOpenJevModelId();
    const isLoaded = getLoadedOpenJevModelId() === targetModelId;

    if (runBtnLabel) {
      runBtnLabel.textContent = isLoaded
        ? needsExtract
          ? 'Analyzing HPI (System One)...'
          : 'Evaluating System One...'
        : 'Queued for OpenJev...';
    }
    if (nlpStatusBadge && needsExtract) {
      nlpStatusBadge.textContent = isLoaded
        ? `System One Extracting (${targetModelId})...`
        : `Queued · Loading ${targetModelId.toUpperCase()}...`;
    }

    openjevQueuedTask = {
      seq: mySeq,
      narrative: cleanNarrative,
      age,
      sex,
      caseId: activeCaseId,
      needsExtract
    };
    drainOpenJevQueue();
    return;
  }

  if (runBtnLabel) runBtnLabel.textContent = 'Update Differential & Triage';
}

btnRunDiagnosis?.addEventListener('click', () => {
  const hasNarr = Boolean((narrativeInput?.value || '').trim());
  runCurrentEncounter({ animate: true, forceExtract: hasNarr });
});

function renderClassification(data, { animate = true } = {}) {
  const streamEl = document.getElementById('progressive-results');
  if (!streamEl) return;
  streamEl.removeAttribute('hidden');

  const headerStatusEl = document.getElementById('engine-status-text');
  if (headerStatusEl) {
    headerStatusEl.textContent = data.engine.liveApi
      ? `${data.engine.model.toUpperCase()} · ${data.engine.latencyMs}MS`
      : `QMR-DT + PHRANK · ${data.engine.latencyMs}MS`;
  }

  const w = data.winner;
  const cdrs = data.telemetry.clinicalDecisionRules;
  const esiLvl = data.routing.esiLevel || 3;

  const gateBadge = document.getElementById('routing-gate-badge');
  if (gateBadge) {
    gateBadge.textContent = ESI_SHORT_BADGE[esiLvl] || `ESI LEVEL ${esiLvl}`;
    gateBadge.className = `gate-badge ${esiLvl <= 2 ? 'esi-critical' : ''}`;
  }

  const sysEl = document.getElementById('winner-organ-system');
  if (sysEl) sysEl.textContent = `${w.organSystemLabel.toUpperCase()} · ICD-10 ${w.icd10}`;

  const nameEl = document.getElementById('winner-diag-name');
  if (nameEl) nameEl.textContent = w.name;

  const pearlEl = document.getElementById('winner-icd-pearl');
  if (pearlEl) pearlEl.textContent = w.clinicalPearl;

  const probEl = document.getElementById('winner-prob');
  if (probEl) probEl.textContent = `${(w.probability * 100).toFixed(1)}%`;

  const confEl = document.getElementById('winner-conf');
  if (confEl) confEl.textContent = `${(data.routing.primaryConfidence * 100).toFixed(1)}%`;

  const beamEl = document.getElementById('winner-beam');
  if (beamEl) beamEl.textContent = `ESI ${esiLvl} · Sev ${w.ddxSeverity}/5`;

  // Cannot-Miss Red Flags & Supporting Clinical Signature Banner
  const alertBox = document.getElementById('red-flag-alert-box');
  const alertTitle = document.getElementById('red-flag-alert-title');
  const sigEl = document.getElementById('winner-matched-sigs');
  if (alertBox && sigEl) {
    const hasRedFlags = cdrs.redFlags && cdrs.redFlags.length > 0;
    alertBox.classList.toggle('has-red-flags', hasRedFlags);
    if (alertTitle) {
      alertTitle.textContent = hasRedFlags
        ? `⚠ ACTIVE EMERGENCY RED FLAGS (${cdrs.redFlags.length}) & CONFIRMED FINDINGS:`
        : `CONFIRMED CLINICAL FINDINGS SUPPORTING ${w.name.toUpperCase()}:`;
    }
    const distinctBases =
      data.telemetry?.evidenceSummary?.distinctBaseEvidences ??
      data.telemetry?.distinctBaseEvidences ??
      activeEvidences.length;
    const isSparse = distinctBases > 0 && distinctBases <= 3 && !hasRedFlags;
    const matchedStr = w.matchedSignature.length
      ? w.matchedSignature.map((s) => `✓ ${escapeHtml(getClinicianLabel(s.code))}`).join(' · ')
      : 'Evaluated from presenting HPI and demographic profile';
    const sparseNoteHtml = isSparse
      ? `<div class="sparse-uncertainty-cue" style="margin-top:6px;font-size:11.5px;color:var(--muted,#52525b);">Sparse input (${distinctBases} finding${distinctBases === 1 ? '' : 's'}) · Limited to 49 DDXPlus conditions; answer follow-up questions to narrow.</div>`
      : '';
    const redFlagHtml = hasRedFlags
      ? `<div class="red-flag-items">${cdrs.redFlags.map((rf) => `<span class="red-flag-pill">⚠ ${escapeHtml(rf)}</span>`).join('')}</div>`
      : '';
    sigEl.innerHTML = `${redFlagHtml}<div class="matched-sig-line">${matchedStr}</div>${sparseNoteHtml}`;
  }

  // Actionable Bedside Order Set & Disposition
  const orderSet = getResolvedOrderSet(data);
  const ordersTitleEl = document.getElementById('orders-panel-title');
  const ordersDispEl = document.getElementById('orders-disposition-badge');
  const ordersListEl = document.getElementById('orders-checklist');
  const ordersReturnEl = document.getElementById('orders-return-precautions');
  const ordersAvoidEl = document.getElementById('orders-avoid-list');

  if (ordersTitleEl) ordersTitleEl.textContent = orderSet.orderSetTitle || orderSet.title || 'Clinical Order Set';
  if (ordersDispEl) ordersDispEl.textContent = orderSet.disposition || '';

  const categorizedOrders = [];
  for (const ord of orderSet.urgentOrders || []) {
    categorizedOrders.push({ cat: 'URGENT', isUrgent: true, text: ord });
  }
  for (const ord of orderSet.diagnosticWorkup || []) {
    categorizedOrders.push({ cat: 'WORKUP', isUrgent: false, text: ord });
  }
  for (const ord of orderSet.therapeutics || []) {
    categorizedOrders.push({ cat: 'RX / TX', isUrgent: false, text: ord });
  }
  if (!categorizedOrders.length) {
    for (const ord of orderSet.orders || []) {
      categorizedOrders.push({ cat: 'ORDER', isUrgent: false, text: ord });
    }
  }

  if (ordersListEl) {
    ordersListEl.innerHTML = categorizedOrders
      .map((item, idx) => {
        const isChecked = Boolean(checkedOrderState.get(item.text));
        return `
        <li class="order-check-item">
          <label class="order-check-label">
            <input type="checkbox" class="order-checkbox" data-order-idx="${idx}" ${isChecked ? 'checked' : ''} />
            <span><span class="order-cat-tag ${item.isUrgent ? 'urgent' : ''}">${escapeHtml(item.cat)}</span>${escapeHtml(item.text)}</span>
          </label>
        </li>
      `;
      })
      .join('');

    ordersListEl.querySelectorAll('.order-checkbox').forEach((cb) => {
      cb.addEventListener('change', () => {
        const idx = Number(cb.getAttribute('data-order-idx'));
        const item = categorizedOrders[idx];
        if (item) {
          checkedOrderState.set(item.text, cb.checked);
          const mdmEl = document.getElementById('mdm-note-preview-text');
          if (mdmEl && currentClassification) {
            mdmEl.textContent = buildClinicalMdmNote(currentClassification);
          }
        }
      });
    });
  }

  if (ordersReturnEl) {
    if (orderSet.returnPrecautions?.length) {
      ordersReturnEl.removeAttribute('hidden');
      ordersReturnEl.innerHTML = `<strong>RETURN PRECAUTIONS:</strong> ${orderSet.returnPrecautions.map(escapeHtml).join(' · ')}`;
    } else {
      ordersReturnEl.setAttribute('hidden', '');
      ordersReturnEl.textContent = '';
    }
  }
  if (ordersAvoidEl) {
    if (orderSet.contraindicatedOrAvoid?.length) {
      ordersAvoidEl.removeAttribute('hidden');
      ordersAvoidEl.innerHTML = `<strong>AVOID / LOW-VALUE:</strong> ${orderSet.contraindicatedOrAvoid.map(escapeHtml).join(' · ')}`;
    } else {
      ordersAvoidEl.setAttribute('hidden', '');
      ordersAvoidEl.textContent = '';
    }
  }

  // MDM / SOAP Note Preview
  const mdmPre = document.getElementById('mdm-note-preview-text');
  if (mdmPre) {
    mdmPre.textContent = buildClinicalMdmNote(data);
  }

  const sumEl = document.getElementById('routing-summary');
  if (sumEl) sumEl.textContent = data.routing.summary;

  // Card 02: Interactive Bedside History Questions (Binary + Multi-Choice M + Ordinal/Categorical C)
  const entropyBadge = document.getElementById('entropy-stats-badge');
  if (entropyBadge) {
    entropyBadge.textContent = `Diagnostic Uncertainty: ${data.telemetry.activeInquiry.differentialEntropyBits.toFixed(2)} bits`;
  }

  const voiContainer = document.getElementById('voi-questions-container');
  if (voiContainer) {
    const nextQs = data.telemetry.activeInquiry.nextBestQuestions || [];
    const renderVoiActionsHtml = (q) => {
      const evMeta = EVIDENCES_CATALOG[q.code];
      const dType = q.dataType || evMeta?.dataType || 'B';
      const valMap = evMeta?.values || {};
      const valKeys = Object.keys(valMap);

      if (dType === 'C' && valKeys.length === 0) {
        const minV = q.scaleMin ?? 0;
        const maxV = q.scaleMax ?? 10;
        return `
          <div class="voi-q-value-pills">
            <button type="button" class="voi-value-pill" data-voi-value="2">Mild (2/10)</button>
            <button type="button" class="voi-value-pill" data-voi-value="5">Moderate (5/10)</button>
            <button type="button" class="voi-value-pill" data-voi-value="8">Severe (8/10)</button>
          </div>
          <div class="voi-q-range-row">
            <input type="range" min="${minV}" max="${maxV}" value="5" data-voi-code="${escapeHtml(q.code)}" aria-label="${escapeHtml(getClinicianLabel(q.code))} scale" />
            <span class="voi-range-val">5/${maxV}</span>
            <button type="button" class="voi-apply-btn" data-voi-apply="${escapeHtml(q.code)}">Apply</button>
          </div>
          <div class="voi-q-actions">
            <button type="button" class="voi-action-btn no" data-voi-no="${escapeHtml(q.code)}">− None / Denies</button>
          </div>
        `;
      }

      if (dType === 'C' || dType === 'M') {
        if (valKeys.length === 2 && valKeys.includes('V_12') && valKeys.includes('V_10')) {
          return `
            <div class="voi-q-actions">
              <button type="button" class="voi-action-btn yes" data-voi-value="V_12">+ Yes</button>
              <button type="button" class="voi-action-btn no" data-voi-no="${escapeHtml(q.code)}">− No</button>
            </div>
          `;
        }

        const topChoices = (
          Array.isArray(q.choices) && q.choices.length
            ? q.choices
            : valKeys
                .filter((v) => v !== 'V_11' && v !== 'V_123')
                .slice(0, 8)
                .map((vCode) => ({ vCode, label: valMap[vCode] || vCode }))
        ).filter((ch) => ch?.vCode && ch.vCode !== 'V_11' && ch.vCode !== 'V_123');

        const allOptions = [];
        const seenOpts = new Set();
        for (const ch of topChoices) {
          if (ch.vCode && !seenOpts.has(ch.vCode)) {
            seenOpts.add(ch.vCode);
            allOptions.push({ vCode: ch.vCode, label: ch.label });
          }
        }
        for (const vCode of valKeys) {
          if (vCode !== 'V_11' && vCode !== 'V_123' && !seenOpts.has(vCode)) {
            seenOpts.add(vCode);
            allOptions.push({ vCode, label: valMap[vCode] || vCode });
          }
        }

        return `
          <div class="voi-q-value-pills">
            ${topChoices
              .slice(0, 4)
              .map((c) => `<button type="button" class="voi-value-pill" data-voi-value="${escapeHtml(c.vCode)}">${escapeHtml(c.label)}</button>`)
              .join('')}
          </div>
          <div class="voi-q-select-row">
            <select class="studio-select" data-voi-code="${escapeHtml(q.code)}" aria-label="${escapeHtml(getClinicianLabel(q.code))} options">
              <option value="">Select finding...</option>
              ${allOptions.map((o) => `<option value="${escapeHtml(o.vCode)}">${escapeHtml(o.label)}</option>`).join('')}
            </select>
            <button type="button" class="voi-apply-btn" data-voi-apply="${escapeHtml(q.code)}">Apply</button>
          </div>
          <div class="voi-q-actions">
            <button type="button" class="voi-action-btn no" data-voi-no="${escapeHtml(q.code)}">− No / Denies</button>
          </div>
        `;
      }

      return `
        <div class="voi-q-actions">
          <button type="button" class="voi-action-btn yes" data-voi-yes="${escapeHtml(q.code)}">
            + Yes (Present)
          </button>
          <button type="button" class="voi-action-btn no" data-voi-no="${escapeHtml(q.code)}">
            − No (Denies)
          </button>
        </div>
      `;
    };

    voiContainer.innerHTML = nextQs.length
      ? nextQs
          .map(
            (q) => `
          <div class="voi-question-card" data-voi-code="${escapeHtml(q.code)}">
            <div class="voi-q-top">
              <span class="voi-q-title">${escapeHtml(getClinicianLabel(q.code))}</span>
              <span class="voi-q-gain">ΔH −${q.informationGainBits.toFixed(2)} bits</span>
            </div>
            <div class="voi-q-prompt">“${escapeHtml(q.question)}”</div>
            <div class="voi-q-sub">
              Evaluates <strong>${escapeHtml(q.discriminatesFor)}</strong> (Sensitivity ${(q.sensitivityInTarget * 100).toFixed(0)}%)
            </div>
            ${renderVoiActionsHtml(q)}
          </div>
        `
          )
          .join('')
      : `<div class="mono-label">Differential uncertainty is fully resolved (H &lt; 0.05 bits).</div>`;

    voiContainer.querySelectorAll('.voi-question-card').forEach((card) => {
      const code = card.getAttribute('data-voi-code');
      const rangeInput = card.querySelector('input[type="range"][data-voi-code]');
      const rangeLabel = card.querySelector('.voi-range-val');
      if (rangeInput && rangeLabel) {
        rangeInput.addEventListener('input', () => {
          rangeLabel.textContent = `${rangeInput.value}/${rangeInput.max || 10}`;
        });
      }

      card.querySelectorAll('[data-voi-value]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const val = btn.getAttribute('data-voi-value');
          if (code && val) markEvidencePresent(`${code}_@_${val}`);
        });
      });

      card.querySelectorAll('[data-voi-apply]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const sel = card.querySelector(`select[data-voi-code="${code}"]`);
          const rng = card.querySelector(`input[type="range"][data-voi-code="${code}"]`);
          const chosen = sel?.value || rng?.value || '';
          if (code && chosen !== '') {
            markEvidencePresent(`${code}_@_${chosen}`);
          }
        });
      });
    });

    voiContainer.querySelectorAll('[data-voi-yes]').forEach((btn) => {
      btn.addEventListener('click', () => {
        markEvidencePresent(btn.getAttribute('data-voi-yes'));
      });
    });

    voiContainer.querySelectorAll('[data-voi-no]').forEach((btn) => {
      btn.addEventListener('click', () => {
        markEvidenceAbsent(btn.getAttribute('data-voi-no'));
      });
    });
  }

  // Card 03: Validated Bedside Risk Calculators (HEART, Wells PE, CURB-65, Red Flags)
  const esiSummaryBadge = document.getElementById('esi-summary-badge');
  if (esiSummaryBadge) {
    esiSummaryBadge.textContent = ESI_LABELS[esiLvl] || `ESI Level ${esiLvl}`;
  }

  const cdrContainer = document.getElementById('cdr-cards-container');
  if (cdrContainer) {
    cdrContainer.innerHTML = `
      <div class="cdr-card ${cdrs.heartPathway.score >= 4 ? 'alert' : ''}">
        <div class="cdr-card-top">
          <span class="mono-label">MODIFIED HEART PATHWAY</span>
          <span class="cdr-tier-pill ${cdrs.heartPathway.score >= 4 ? 'high' : ''}">${escapeHtml(cdrs.heartPathway.tier)}</span>
        </div>
        <span class="cdr-score-val">${cdrs.heartPathway.score} / ${cdrs.heartPathway.maxScore} pts</span>
        <p class="cdr-rec-text">${escapeHtml(cdrs.heartPathway.recommendation || '')}</p>
        <div class="cdr-criteria-list">
          ${(cdrs.heartPathway.matchedCriteria || []).map(escapeHtml).join(' · ') || 'No ACS criteria active'}
        </div>
      </div>

      <div class="cdr-card ${cdrs.wellsPe.score >= 4.5 ? 'alert' : ''}">
        <div class="cdr-card-top">
          <span class="mono-label">WELLS PE CRITERIA</span>
          <span class="cdr-tier-pill ${cdrs.wellsPe.score >= 4.5 ? 'high' : ''}">${escapeHtml(cdrs.wellsPe.tier)}</span>
        </div>
        <span class="cdr-score-val">${cdrs.wellsPe.score.toFixed(1)} pts</span>
        <p class="cdr-rec-text">${escapeHtml(cdrs.wellsPe.recommendation || '')}</p>
        <div class="cdr-criteria-list">
          ${(cdrs.wellsPe.matchedCriteria || []).map(escapeHtml).join(' · ') || 'No VTE/PE criteria active'}
        </div>
      </div>

      <div class="cdr-card ${cdrs.curb65.score >= 2 ? 'alert' : ''}">
        <div class="cdr-card-top">
          <span class="mono-label">CURB-65 PNEUMONIA</span>
          <span class="cdr-tier-pill ${cdrs.curb65.score >= 2 ? 'high' : ''}">${escapeHtml(cdrs.curb65.tier)}</span>
        </div>
        <span class="cdr-score-val">${cdrs.curb65.score} / ${cdrs.curb65.maxScore} pts</span>
        <p class="cdr-rec-text">${escapeHtml(cdrs.curb65.recommendation || '')}</p>
        <div class="cdr-criteria-list">
          ${(cdrs.curb65.matchedCriteria || []).map(escapeHtml).join(' · ') || 'Score 0 (Low mortality risk)'}
        </div>
      </div>

      <div class="cdr-card ${cdrs.hasCriticalRedFlag ? 'alert' : ''}">
        <div class="cdr-card-top">
          <span class="mono-label">EMERGENCY RED FLAGS</span>
          <span class="cdr-tier-pill ${cdrs.hasCriticalRedFlag ? 'high' : ''}">${cdrs.hasCriticalRedFlag ? 'ESCALATE NOW' : 'CLEAR'}</span>
        </div>
        <span class="cdr-score-val">${cdrs.redFlags.length} Active</span>
        <p class="cdr-rec-text">${escapeHtml(cdrs.redFlags[0] || 'No immediate life-threatening red flag triggers detected.')}</p>
        <div class="cdr-criteria-list">
          Triage: ${escapeHtml(ESI_LABELS[esiLvl])}
        </div>
      </div>
    `;
  }

  // Card 04: Ranked Differential Diagnosis with Rule-In / Rule-Out Clinical Reasoning
  const choiceList = document.getElementById('choice-candidates-list');
  if (choiceList) {
    choiceList.innerHTML = data.rankedCandidates
      .slice(0, 10)
      .map((c, idx) => {
        const pct = Math.max(2, Math.round(c.probability * 100));
        const isCriticalRuleOut = c.ddxSeverity <= 2;
        const matchedLine = c.matchedSignature.length
          ? `<div class="ddx-ev-line matched">✓ ${c.matchedSignature.map((s) => escapeHtml(getClinicianLabel(s.code))).join(' · ')}</div>`
          : '';
        const deniedList = c.deniedSignature || [];
        const deniedLine = deniedList.length
          ? `<div class="ddx-ev-line denied">✗ Denies: ${deniedList.map((s) => escapeHtml(getClinicianLabel(s.code))).join(' · ')}</div>`
          : '';
        const missingBtns = c.missingSignature
          .slice(0, 3)
          .map(
            (s) =>
              `<button type="button" class="ddx-ev-pill missing" data-add-missing="${escapeHtml(s.code)}" title="Click to mark ${escapeHtml(getClinicianLabel(s.code))} as Present (+)">+ ${escapeHtml(getClinicianLabel(s.code))}</button>`
          )
          .join('');
        const missingRow = missingBtns ? `<div class="ddx-ask-row"><span>Ask:</span>${missingBtns}</div>` : '';

        return `
          <div class="choice-row ${idx === 0 ? 'winner' : ''}">
            <div class="choice-row-top">
              <div class="choice-rank-title">
                <span class="choice-rank">#${idx + 1}</span>
                <span class="choice-name">${escapeHtml(c.name)}</span>
                <span class="choice-meta-inline">${escapeHtml(c.icd10)} · ${escapeHtml(c.organSystemLabel)}</span>
                ${isCriticalRuleOut ? '<span class="critical-ruleout-badge">CRITICAL RULE-OUT</span>' : ''}
              </div>
              <div class="choice-stats">
                <span class="choice-prob">${(c.probability * 100).toFixed(1)}%</span>
                <span class="choice-beam">Sev ${c.ddxSeverity}/5 · IC ${c.phrankIcScore.toFixed(1)}</span>
              </div>
            </div>
            <div class="choice-bar-track">
              <div class="choice-bar-fill" style="width: ${pct}%"></div>
            </div>
            <div class="ddx-reasoning-row">
              ${matchedLine}
              ${deniedLine}
              ${missingRow}
            </div>
          </div>
        `;
      })
      .join('');

    choiceList.querySelectorAll('[data-add-missing]').forEach((btn) => {
      btn.addEventListener('click', () => {
        markEvidencePresent(btn.getAttribute('data-add-missing'));
      });
    });
  }

  // Card 05: Phrank IC Bars + Organ System Posteriors + Score/Noul Primitives
  const topFindings = data.telemetry.evidenceSummary.topInformationContentFindings || [];
  const topIcBadge = document.getElementById('top-ic-badge');
  if (topIcBadge) {
    topIcBadge.textContent = topFindings.length
      ? `Peak Specificity: ${getClinicianLabel(topFindings[0].code)} (IC ${topFindings[0].informationContent.toFixed(2)} nats)`
      : 'Peak Specificity: -';
  }

  const icContainer = document.getElementById('ic-findings-container');
  if (icContainer) {
    icContainer.innerHTML = topFindings
      .slice(0, 6)
      .map((f) => {
        const pct = Math.min(100, Math.round((f.informationContent / 6.5) * 100));
        return `
          <div class="ic-bar-row">
            <div class="ic-bar-head">
              <span><strong>${escapeHtml(getClinicianLabel(f.code))}</strong> <small style="color:var(--card-muted);">(${escapeHtml(f.code)})</small></span>
              <span class="mono-badge">IC ${f.informationContent.toFixed(2)} nats</span>
            </div>
            <div class="ic-bar-track">
              <div class="ic-bar-fill" style="width:${pct}%"></div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  const sysBarsContainer = document.getElementById('organ-system-bars-container');
  if (sysBarsContainer) {
    const sysEntries = Object.entries(data.telemetry.organSystemPosteriors || {}).sort((a, b) => b[1] - a[1]);
    sysBarsContainer.innerHTML = sysEntries
      .map(([sysKey, prob]) => {
        const label = (ORGAN_SYSTEM_FAMILIES[sysKey] || sysKey).split(' (')[0];
        const pct = Math.max(2, Math.round(prob * 100));
        return `
          <div class="ic-bar-row">
            <div class="ic-bar-head">
              <span><strong>${escapeHtml(label)}</strong></span>
              <span class="mono-badge">${(prob * 100).toFixed(1)}%</span>
            </div>
            <div class="ic-bar-track">
              <div class="ic-bar-fill" style="width:${pct}%"></div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  const scoreContainer = document.getElementById('score-primitives-container');
  if (scoreContainer) {
    const scores = data.primitives.scores || {};
    const scoreMeta = [
      { key: 'acuity_severity_score', label: 'Acuity & Physiological Decompensation Risk' },
      { key: 'evidence_specificity_score', label: 'Phenotype Pathognomonic Specificity (Phrank IC)' }
    ];
    scoreContainer.innerHTML = scoreMeta
      .map((m) => {
        const s = scores[m.key] || { score: 1.5, confidence: 0.8 };
        const pct = Math.min(100, Math.round((s.score / 3) * 100));
        return `
          <div class="primitive-box">
            <div class="primitive-box-top">
              <span class="primitive-name">${m.label}</span>
              <span class="primitive-val">${Number(s.score).toFixed(2)} / 3.00</span>
            </div>
            <div class="choice-bar-track">
              <div class="choice-bar-fill" style="width:${pct}%"></div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  const noulContainer = document.getElementById('noul-primitives-container');
  if (noulContainer) {
    const nouls = data.primitives.nouls || {};
    const noulMeta = [
      { key: 'red_flag_emergency_present', label: 'Red-Flag Emergency Escalation Present' },
      { key: 'cardiopulmonary_instability_risk', label: 'Acute Cardiopulmonary Compromise Risk' },
      { key: 'infectious_transmissible_etiology', label: 'Infectious / Transmissible Pathogen Etiology' },
      { key: 'pathognomonic_cluster_verified', label: 'Pathognomonic Signature Cluster Verified' }
    ];
    noulContainer.innerHTML = noulMeta
      .map((m) => {
        const n = nouls[m.key] || { noul: 0.5 };
        const val = Number(n.noul ?? 0.5);
        const pct = Math.round(val * 100);
        return `
          <div class="primitive-box">
            <div class="primitive-box-top">
              <span class="primitive-name">${m.label}</span>
              <span class="primitive-val">P(Yes) = ${pct}%</span>
            </div>
            <div class="choice-bar-track">
              <div class="choice-bar-fill" style="width:${pct}%"></div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  // Card 06: System One JSON Inspector
  const reqPre = document.getElementById('inspector-request-json');
  const resPre = document.getElementById('inspector-response-json');
  if (reqPre) {
    reqPre.textContent = JSON.stringify(
      {
        model: 'jev-latest',
        state: data.systemOneInspector.state,
        questions: Object.keys(data.systemOneInspector.questions)
      },
      null,
      2
    );
  }
  if (resPre) {
    resPre.textContent = JSON.stringify(data.systemOneInspector.rawAnswers, null, 2);
  }

  // Progressive reveal animation
  const cards = streamEl.querySelectorAll('.reveal-card');
  revealTimers.forEach((t) => clearTimeout(t));
  revealTimers = [];
  if (animate) {
    cards.forEach((c) => c.classList.remove('is-visible'));
    cards.forEach((c, i) => {
      const t = setTimeout(() => c.classList.add('is-visible'), i * 70);
      revealTimers.push(t);
    });
  } else {
    cards.forEach((c) => c.classList.add('is-visible'));
  }
}

// Copy MDM / SOAP Note button
document.getElementById('btn-copy-mdm-note')?.addEventListener('click', async () => {
  if (!currentClassification) return;
  const noteText = buildClinicalMdmNote(currentClassification);
  try {
    await navigator.clipboard.writeText(noteText);
    const lbl = document.getElementById('copy-mdm-label');
    if (lbl) {
      lbl.textContent = 'Copied SOAP / MDM Note!';
      setTimeout(() => {
        lbl.textContent = 'Copy MDM / SOAP Note';
      }, 1800);
    }
  } catch {
    // ignore
  }
});

// Copy cURL button
document.getElementById('btn-copy-curl')?.addEventListener('click', async () => {
  if (!currentClassification) return;
  const payload = {
    model: 'jev-latest',
    state: currentClassification.systemOneInspector.state,
    questions: currentClassification.systemOneInspector.questions
  };
  const curlStr = `curl https://api.typesafe.ai/v1/systemone \\\n  -H "Authorization: Bearer $TYPESAFE_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '${JSON.stringify(payload)}'`;
  try {
    await navigator.clipboard.writeText(curlStr);
    const lbl = document.getElementById('copy-curl-label');
    if (lbl) {
      lbl.textContent = 'Copied!';
      setTimeout(() => {
        lbl.textContent = 'Copy curl';
      }, 1500);
    }
  } catch {
    // ignore
  }
});

// Render 49-Pathology Catalog in Card 06
function renderCatalog(filterText = '') {
  const grid = document.getElementById('catalog-grid');
  const countEl = document.getElementById('catalog-count');
  if (!grid) return;
  const q = filterText.trim().toLowerCase();
  const filtered = CONDITIONS_CATALOG.filter(
    (c) =>
      !q ||
      c.name.toLowerCase().includes(q) ||
      c.icd10.toLowerCase().includes(q) ||
      c.organSystemLabel.toLowerCase().includes(q) ||
      c.clinicalPearl.toLowerCase().includes(q)
  );
  if (countEl) {
    countEl.textContent = `Showing ${filtered.length} of ${CONDITIONS_CATALOG.length} ICD-10 Pathologies`;
  }
  grid.innerHTML = filtered
    .map(
      (c) => `
      <div class="catalog-item">
        <div style="display:flex; justify-content:space-between; gap:8px; align-items:center;">
          <strong>${escapeHtml(c.name)}</strong>
          <span class="mono-badge">ICD-10 ${escapeHtml(c.icd10)} · Sev ${escapeHtml(c.ddxSeverity)}</span>
        </div>
        <div class="mono-label" style="margin:4px 0;">${escapeHtml(c.organSystemLabel)}</div>
        <p style="font-size:0.8rem; color:var(--card-muted); margin-bottom:6px;">${escapeHtml(c.clinicalPearl)}</p>
        <div class="mono-label" style="font-size:0.72rem;">
          Key Findings: ${c.signatureFindings.slice(0, 3).map((s) => escapeHtml(getClinicianLabel(s.code))).join(' · ')}
        </div>
      </div>
    `
    )
    .join('');
}

document.getElementById('catalog-search')?.addEventListener('input', (e) => {
  renderCatalog(e.target.value);
});

// Load Eval Results & Populate Benchmark Tables
async function loadEvalResults() {
  try {
    const resp = await fetch('./eval-results.json');
    if (!resp.ok) return;
    const evalData = await resp.json();

    const tbody = document.getElementById('eval-matrix-tbody');
    if (tbody && evalData.methods) {
      tbody.innerHTML = evalData.methods
        .map(
          (m, idx) => `
          <tr class="${idx === 0 ? 'eval-row-winner' : ''}">
            <td><strong>${m.name}</strong></td>
            <td class="mono-cell">${m.params}</td>
            <td class="mono-cell"><strong>${m.top1FullPct.toFixed(1)}%</strong> <small>[${m.top1Ci95[0]}–${m.top1Ci95[1]}%]</small></td>
            <td class="mono-cell">${m.top3FullPct.toFixed(1)}%</td>
            <td class="mono-cell">${m.top1Partial50Pct.toFixed(1)}%</td>
            <td class="mono-cell"><strong>${m.top1Sparse35Pct.toFixed(1)}%</strong></td>
            <td class="mono-cell">${m.sparseDropDeltaPct.toFixed(1)}%</td>
            <td class="mono-cell">${m.emergencyRecallPct.toFixed(1)}%</td>
            <td class="mono-cell">${m.mrr.toFixed(3)}</td>
            <td class="mono-cell">${m.latencyP50Ms} ms</td>
          </tr>
        `
        )
        .join('');
    }

    const ojBody = document.getElementById('openjev-leaderboard-tbody');
    if (ojBody && evalData.openJevBrowserBenchmarks) {
      ojBody.innerHTML = evalData.openJevBrowserBenchmarks
        .map(
          (b, idx) => `
          <tr class="${idx === 0 ? 'eval-row-winner' : ''}">
            <td><strong>${b.name}</strong></td>
            <td class="mono-cell">${b.downloadSize}</td>
            <td class="mono-cell">${b.authoredBalancedAccuracyPct != null ? `${b.authoredBalancedAccuracyPct}%` : '-'}</td>
            <td class="mono-cell">${b.perturbedBalancedAccuracyPct != null ? `${b.perturbedBalancedAccuracyPct}%` : '-'}</td>
            <td class="mono-cell"><strong>${b.typesafeEqualCaseAgreementPct}%</strong></td>
            <td class="mono-cell">${b.recommendedTier}</td>
          </tr>
        `
        )
        .join('');
    }

    const probePills = document.getElementById('eval-probe-pills');
    const probeStage = document.getElementById('eval-probe-stage');
    if (probePills && probeStage && evalData.probes?.length) {
      const renderProbe = (p) => {
        probeStage.innerHTML = `
          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:12px; margin-top:12px;">
            <div class="cdr-card">
              <span class="mono-label">PATIENT VIGNETTE (${p.age}${p.sex} · ICD-10 ${p.icd10})</span>
              <p style="font-size:0.82rem; color:var(--card-text); margin-top:4px;">${p.vignette}</p>
            </div>
            <div class="cdr-card">
              <span class="mono-label">TYPESAFE JEV SYSTEM ONE (${p.jevModel || 'jev-1.13.0'})</span>
              <span class="cdr-score-val" style="font-size:1.05rem;">${p.jevWinner || p.groundTruthName}</span>
              <span class="cdr-tier-badge">P = ${((p.jevProbability || 0.95) * 100).toFixed(1)}% · Conf ${((p.jevConfidence || 0.95) * 100).toFixed(1)}% · ${p.jevLatencyMs || 126}ms</span>
            </div>
            <div class="cdr-card">
              <span class="mono-label">QMR-DT BAYESIAN TOP-3</span>
              <div class="mono-cell" style="font-size:0.78rem; line-height:1.5;">
                ${p.qmrTop3.map((x, i) => `${i + 1}. ${x.name} (${(x.posterior * 100).toFixed(1)}%)`).join('<br/>')}
              </div>
            </div>
            <div class="cdr-card">
              <span class="mono-label">35% SPARSE TRIAGE ROBUSTNESS</span>
              <div class="mono-cell" style="font-size:0.78rem; line-height:1.6;">
                <strong>QMR-DT + IC:</strong> ${p.sparse35QmrWinner}<br/>
                <strong>Raw Jaccard:</strong> ${p.sparse35JaccardWinner}
              </div>
            </div>
          </div>
        `;
      };

      probePills.innerHTML = evalData.probes
        .map(
          (p, i) => `
          <button type="button" class="sample-pill ${i === 0 ? 'active' : ''}" data-probe-case="${p.caseId}">
            ${p.groundTruthName} (${p.icd10})
          </button>
        `
        )
        .join('');

      renderProbe(evalData.probes[0]);
      probePills.querySelectorAll('[data-probe-case]').forEach((btn) => {
        btn.addEventListener('click', () => {
          probePills.querySelectorAll('.sample-pill').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          const found = evalData.probes.find((x) => x.caseId === btn.getAttribute('data-probe-case'));
          if (found) renderProbe(found);
        });
      });
    }
  } catch {
    // ignore
  }
}

function teardownOpenJevOnPageHide() {
  encounterRunSeq += 1;
  openjevQueuedTask = null;
  openjevLoadingModelId = null;
  openjevLoadPromise = null;
  if (narrativeDebounceTimer) {
    clearTimeout(narrativeDebounceTimer);
    narrativeDebounceTimer = null;
  }
  if (chartOpenJevTimer) {
    clearTimeout(chartOpenJevTimer);
    chartOpenJevTimer = null;
  }
  if (pendingDemographicTimer) {
    clearTimeout(pendingDemographicTimer);
    pendingDemographicTimer = null;
  }
  resetOpenJevWorker();
  setOpenJevStandbyStatus();
}

function setupOpenJevLifecycleCoordination() {
  window.addEventListener('pagehide', teardownOpenJevOnPageHide);
  window.addEventListener('beforeunload', teardownOpenJevOnPageHide);
  window.addEventListener('pageshow', (event) => {
    if (event?.persisted) {
      setOpenJevStandbyStatus();
    }
  });

  if (openjevLifecycleChannel) {
    openjevLifecycleChannel.addEventListener('message', ({ data }) => {
      if (!data || typeof data !== 'object' || data.tabId === OPENJEV_TAB_ID) return;
      const heldModel = getLoadedOpenJevModelId() || openjevLoadingModelId;
      if (data.type === 'openjev_claiming_gpu' && heldModel) {
        if (document.hidden) {
          encounterRunSeq += 1;
          openjevQueuedTask = null;
          openjevLoadingModelId = null;
          openjevLoadPromise = null;
          openjevLastError = null;
          resetOpenJevWorker();
          setOpenJevStandbyStatus({ releasedForActiveTab: true });
        } else {
          try {
            openjevLifecycleChannel.postMessage({
              type: 'openjev_active_in_tab',
              tabId: OPENJEV_TAB_ID,
              modelId: heldModel
            });
          } catch {
            // ignore
          }
          if (openjevStatusText && (heldModel !== 'qwen3-0.6b' || data.modelId !== 'qwen3-0.6b')) {
            openjevStatusText.textContent = `Multi-tab GPU contention (${data.modelId} active in another tab) · Close unused tabs or switch to Qwen3-0.6B if slow.`;
          }
        }
      } else if (data.type === 'openjev_active_in_tab' && !document.hidden && heldModel) {
        if (openjevStatusText && (heldModel !== 'qwen3-0.6b' || data.modelId !== 'qwen3-0.6b')) {
          openjevStatusText.textContent = `Multi-tab GPU contention (${data.modelId} active in another tab) · Close unused tabs or switch to Qwen3-0.6B if slow.`;
        }
      }
    });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      const heldModel = getLoadedOpenJevModelId();
      if (heldModel) {
        broadcastOpenJevClaim(heldModel);
      } else if (openjevReleasedForActiveTab) {
        setOpenJevStandbyStatus({ releasedForActiveTab: true });
      }
    }
  });
}

async function initApp() {
  setupOpenJevLifecycleCoordination();
  initPresetPills();
  renderCatalog('');
  loadEvalResults();

  if (!getBrowserApiKey() && engineModeSelect && !userInteractedWithEngineMode) {
    engineModeSelect.value = `openjev:${getPreferredDefaultOpenJevModelId()}`;
    syncEngineModeUI();
  }

  const firstPreset = DDXPLUS_KB.featuredPresets?.[0];
  if (firstPreset) {
    loadPresetCase(firstPreset, { skipOpenJev: true, isInitialBoot: true });
  }

  try {
    const resp = await fetch('./api/catalog');
    if (resp.ok) {
      const cat = await resp.json();
      hasLocalBackend = Boolean(cat.engine?.liveJevReady);
      updateApiKeyBadge();
    }
  } catch {
    hasLocalBackend = false;
  }

  if (hasLocalBackend && !getBrowserApiKey() && engineModeSelect && !userInteractedWithEngineMode) {
    engineModeSelect.value = 'typesafe-cloud';
    openjevQueuedTask = null;
    if (chartOpenJevTimer) {
      clearTimeout(chartOpenJevTimer);
      chartOpenJevTimer = null;
    }
    if (openjevLoadingModelId || getLoadedOpenJevModelId() || isOpenJevWorkerActive()) {
      resetOpenJevWorker();
      openjevLoadingModelId = null;
      openjevLoadPromise = null;
    }
    syncEngineModeUI();
    if (currentClassification) {
      updateNlpBadgeFromClassification(currentClassification);
    }
  } else if (!hasLocalBackend && !getBrowserApiKey() && isOpenJevSelected()) {
    setOpenJevStandbyStatus();
  }
}

initApp();

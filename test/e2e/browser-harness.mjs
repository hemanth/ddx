import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DDXPLUS_KB } from '../../public/ddxplus-kb.js';

const PLAYWRIGHT_CANDIDATES = [
  process.env.PLAYWRIGHT_PATH,
  '/Users/lika/labs/emotion-wiki/node_modules/playwright/index.mjs',
  '/Users/lika/labs/llm-locally/node_modules/playwright/index.mjs'
].filter(Boolean);

const CHROMIUM_CANDIDATES = [
  process.env.CHROMIUM_EXECUTABLE_PATH,
  '/Users/lika/Library/Caches/ms-playwright/chromium-1255/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].filter(Boolean);

export async function resolvePlaywright() {
  for (const candidate of PLAYWRIGHT_CANDIDATES) {
    if (fs.existsSync(candidate)) {
      const mod = await import(pathToFileURL(candidate).href);
      if (mod?.chromium) return mod;
    }
  }
  try {
    const mod = await import('playwright');
    if (mod?.chromium) return mod;
  } catch {
    // fall through
  }
  throw new Error(
    `Playwright could not be resolved from candidates: ${PLAYWRIGHT_CANDIDATES.join(', ')}. Set PLAYWRIGHT_PATH.`
  );
}

export function resolveChromiumExecutable() {
  for (const candidate of CHROMIUM_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return undefined;
}

export function getTempBaseDir() {
  return process.env.DDX_TMP_DIR || os.tmpdir();
}

export function getPersistentProfileDir() {
  return process.env.DDX_BROWSER_PROFILE_DIR || path.join(os.homedir(), '.cache', 'ddx-e2e-opfs-profile');
}

const WORKER_SPY_INIT_SCRIPT = () => {
  if (window.__ddxWorkerSpyInstalled) return;
  window.__ddxWorkerSpyInstalled = true;
  window.__ddxWorkerEvents = [];
  window.__ddxWorkerErrors = [];
  window.__ddxWorkerTestHook = window.__ddxWorkerTestHook || {
    blockExtract: false,
    delayExtractMs: 0
  };

  const safeClone = (val) => {
    try {
      return JSON.parse(JSON.stringify(val));
    } catch {
      return { unserializable: true, type: typeof val };
    }
  };

  const NativeWorker = window.Worker;
  if (!NativeWorker) return;

  window.Worker = class SpyWorker extends NativeWorker {
    constructor(scriptURL, options) {
      super(scriptURL, options);
      const urlStr = String(scriptURL);

      this.addEventListener('message', (ev) => {
        window.__ddxWorkerEvents.push({
          url: urlStr,
          dir: 'in',
          ts: Date.now(),
          data: safeClone(ev.data)
        });
      });

      this.addEventListener('error', (ev) => {
        window.__ddxWorkerErrors.push({
          url: urlStr,
          ts: Date.now(),
          message: ev?.message || 'Worker error event'
        });
      });

      this.addEventListener('messageerror', () => {
        window.__ddxWorkerErrors.push({
          url: urlStr,
          ts: Date.now(),
          message: 'Worker messageerror event'
        });
      });

      const origPost = this.postMessage.bind(this);
      this.postMessage = (message, transfer) => {
        window.__ddxWorkerEvents.push({
          url: urlStr,
          dir: 'out',
          ts: Date.now(),
          data: safeClone(message)
        });

        const hook = window.__ddxWorkerTestHook || {};
        if (message && message.type === 'extract_findings' && hook.blockExtract) {
          // Controlled test hook: hold extract_findings without delivering it to verify zero regex fallback
          return;
        }
        if (message && message.type === 'extract_findings' && hook.delayExtractMs > 0) {
          setTimeout(() => origPost(message, transfer), hook.delayExtractMs);
          return;
        }
        return origPost(message, transfer);
      };

      const origTerminate = this.terminate.bind(this);
      this.terminate = () => {
        window.__ddxWorkerEvents.push({
          url: urlStr,
          dir: 'ctrl',
          ts: Date.now(),
          data: { type: 'terminated' }
        });
        return origTerminate();
      };
    }
  };
};

export async function launchBrowserSession({
  baseUrl,
  isolated = false,
  profileDir,
  viewport = { width: 1440, height: 960 },
  permissions = []
} = {}) {
  const { chromium } = await resolvePlaywright();
  const executablePath = resolveChromiumExecutable();

  let usedProfileDir = profileDir;
  let cleanupProfileDir = false;

  if (isolated) {
    const tmpBase = getTempBaseDir();
    fs.mkdirSync(tmpBase, { recursive: true });
    usedProfileDir = fs.mkdtempSync(path.join(tmpBase, 'ddx-e2e-iso-'));
    cleanupProfileDir = true;
  } else {
    usedProfileDir = usedProfileDir || getPersistentProfileDir();
    fs.mkdirSync(usedProfileDir, { recursive: true });
  }

  const context = await chromium.launchPersistentContext(usedProfileDir, {
    headless: true,
    executablePath,
    viewport,
    args: ['--enable-unsafe-webgpu', '--use-angle=metal']
  });

  if (permissions.length && baseUrl) {
    try {
      const origin = new URL(baseUrl).origin;
      await context.grantPermissions(permissions, { origin });
    } catch {
      // ignore if origin invalid
    }
  }

  await context.addInitScript(WORKER_SPY_INIT_SCRIPT);

  const page = context.pages()[0] || (await context.newPage());
  const baseOrigin = baseUrl ? new URL(baseUrl).origin : null;

  const collectors = {
    pageErrors: [],
    consoleErrors: [],
    httpErrors: [],
    requestFailures: [],
    dialogs: []
  };

  page.on('pageerror', (err) => {
    collectors.pageErrors.push(err?.stack || err?.message || String(err));
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      collectors.consoleErrors.push(msg.text());
    }
  });

  page.on('requestfailed', (req) => {
    collectors.requestFailures.push({
      url: req.url(),
      resourceType: req.resourceType(),
      errorText: req.failure()?.errorText || 'unknown'
    });
  });

  page.on('response', (res) => {
    const status = res.status();
    if (status >= 400) {
      const url = res.url();
      let sameOrigin = true;
      try {
        sameOrigin = baseOrigin ? new URL(url).origin === baseOrigin : true;
      } catch {
        sameOrigin = true;
      }
      collectors.httpErrors.push({ url, status, sameOrigin });
    }
  });

  page.on('dialog', async (dialog) => {
    collectors.dialogs.push({ type: dialog.type(), message: dialog.message() });
    await dialog.dismiss().catch(() => {});
  });

  const resetCollectors = async () => {
    collectors.pageErrors.length = 0;
    collectors.consoleErrors.length = 0;
    collectors.httpErrors.length = 0;
    collectors.requestFailures.length = 0;
    collectors.dialogs.length = 0;
    await page
      .evaluate(() => {
        if (Array.isArray(window.__ddxWorkerErrors)) window.__ddxWorkerErrors.length = 0;
      })
      .catch(() => {});
  };

  const getRuntimeErrors = async ({ allowConsoleError = false, allowLocalHttp4xx = false } = {}) => {
    const workerErrors = await page
      .evaluate(() => window.__ddxWorkerErrors || [])
      .catch(() => []);
    const localHttp = collectors.httpErrors.filter((e) => e.sameOrigin);
    return {
      pageErrors: [...collectors.pageErrors],
      consoleErrors: allowConsoleError ? [] : [...collectors.consoleErrors],
      localHttpErrors: allowLocalHttp4xx ? [] : localHttp,
      requestFailures: [...collectors.requestFailures],
      workerErrors,
      dialogs: [...collectors.dialogs]
    };
  };

  const assertNoRuntimeErrors = async (opts = {}) => {
    const errs = await getRuntimeErrors(opts);
    const problems = [];
    if (errs.pageErrors.length) problems.push(`pageErrors: ${errs.pageErrors.join(' | ')}`);
    if (errs.consoleErrors.length) {
      let consoleDetail = `consoleErrors: ${errs.consoleErrors.join(' | ')}`;
      if (
        errs.consoleErrors.some((msg) => /Failed to load resource/i.test(msg)) &&
        errs.requestFailures.length
      ) {
        const reqSummary = errs.requestFailures
          .map((f) => `${f.errorText} [${f.resourceType}] ${f.url}`)
          .join(' | ');
        consoleDetail += ` (requestFailures: ${reqSummary})`;
      }
      problems.push(consoleDetail);
    }
    if (errs.localHttpErrors.length) {
      problems.push(`localHttpErrors: ${errs.localHttpErrors.map((e) => `${e.status} ${e.url}`).join(' | ')}`);
    }
    if (errs.workerErrors.length) {
      problems.push(`workerErrors: ${errs.workerErrors.map((e) => e.message).join(' | ')}`);
    }
    if (errs.dialogs.length) {
      problems.push(`unexpectedDialogs: ${errs.dialogs.map((d) => d.message).join(' | ')}`);
    }
    if (problems.length) {
      throw new Error(`Browser runtime errors detected: ${problems.join('; ')}`);
    }
  };

  const close = async () => {
    await context.close().catch(() => {});
    if (cleanupProfileDir && usedProfileDir) {
      fs.rmSync(usedProfileDir, { recursive: true, force: true });
    }
  };

  return {
    context,
    page,
    profileDir: usedProfileDir,
    collectors,
    resetCollectors,
    getRuntimeErrors,
    assertNoRuntimeErrors,
    close
  };
}

export async function openApp(page, baseUrl) {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('#clinical-narrative-input', { timeout: 15000 });
  await page.waitForSelector('#preset-pills .sample-pill', { timeout: 15000 });
}

export async function getRuntimeCapabilities(page) {
  return page.evaluate(async () => {
    let hasGpuAdapter = false;
    let adapterInfo = null;
    try {
      if (navigator.gpu?.requestAdapter) {
        const adapter = await navigator.gpu.requestAdapter();
        hasGpuAdapter = Boolean(adapter);
        adapterInfo = adapter?.info
          ? { vendor: adapter.info.vendor || null, architecture: adapter.info.architecture || null }
          : null;
      }
    } catch {
      hasGpuAdapter = false;
    }
    return {
      crossOriginIsolated: Boolean(window.crossOriginIsolated),
      hasSharedArrayBuffer: typeof SharedArrayBuffer === 'function',
      hasWebAssembly: typeof WebAssembly === 'object',
      hasGpu: Boolean(navigator.gpu),
      hasGpuAdapter,
      adapterInfo
    };
  });
}

export async function getWorkerEvents(page) {
  return page.evaluate(() => window.__ddxWorkerEvents || []);
}

export async function selectOpenJevModel(page, modelId = 'qwen3-0.6b') {
  const drawerHidden = await page.locator('#drawer-engine').evaluate((el) => el.hasAttribute('hidden'));
  if (drawerHidden) {
    await page.click('#btn-toggle-engine');
  }
  await page.click('#btn-mode-openjev');
  await page.selectOption('#engine-mode-select', `openjev:${modelId}`);
  const stillHidden = await page.locator('#drawer-engine').evaluate((el) => el.hasAttribute('hidden'));
  if (!stillHidden) {
    await page.click('#btn-close-engine');
  }
}

export async function ensureOpenJevReady(page, modelId = 'qwen3-0.6b', { timeoutMs = 240000 } = {}) {
  const startEvCount = await page.evaluate(() => (window.__ddxWorkerEvents || []).length);
  await selectOpenJevModel(page, modelId);

  const alreadyReady = await page.evaluate((mid) => {
    const evs = window.__ddxWorkerEvents || [];
    for (let i = evs.length - 1; i >= 0; i--) {
      const d = evs[i]?.data;
      if (d?.type === 'terminated' || d?.type === 'error') return false;
      if (d?.type === 'ready' && d?.modelId === mid) return true;
      if (d?.type === 'load' && d?.modelId !== mid) return false;
    }
    return false;
  }, modelId);

  if (!alreadyReady) {
    const drawerHidden = await page.locator('#drawer-engine').evaluate((el) => el.hasAttribute('hidden'));
    if (drawerHidden) {
      await page.click('#btn-toggle-engine');
    }
    await page.click('#btn-load-openjev');

    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const state = await page.evaluate(
        ({ mid, sinceIdx }) => {
          const evs = (window.__ddxWorkerEvents || []).slice(sinceIdx);
          let ready = false;
          let err = null;
          for (let i = evs.length - 1; i >= 0; i--) {
            const d = evs[i]?.data;
            if (evs[i]?.dir === 'in' && d?.type === 'error') {
              err = d.message || 'Unknown worker error';
              break;
            }
            if (evs[i]?.dir === 'in' && d?.type === 'ready' && d?.modelId === mid) {
              ready = true;
              break;
            }
          }
          const statusText = document.getElementById('openjev-status-text')?.textContent || '';
          return { ready, err, statusText };
        },
        { mid: modelId, sinceIdx: startEvCount }
      );

      if (state.err) {
        throw new Error(`OpenJev worker failed while loading ${modelId}: ${state.err}`);
      }
      if (state.ready) break;
      await page.waitForTimeout(350);
    }

    const finalReady = await page.evaluate(
      ({ mid, sinceIdx }) => {
        const evs = (window.__ddxWorkerEvents || []).slice(sinceIdx);
        return evs.some((e) => e.dir === 'in' && e.data?.type === 'ready' && e.data?.modelId === mid);
      },
      { mid: modelId, sinceIdx: startEvCount }
    );
    if (!finalReady) {
      throw new Error(`Timed out after ${timeoutMs}ms waiting for OpenJev model ${modelId} ready`);
    }

    const stillHidden = await page.locator('#drawer-engine').evaluate((el) => el.hasAttribute('hidden'));
    if (!stillHidden) {
      await page.click('#btn-close-engine');
    }
  }
}

export async function waitForOpenJevIdle(page, { settleDelayMs = 450, timeoutMs = 120000 } = {}) {
  if (settleDelayMs > 0) {
    await page.waitForTimeout(settleDelayMs);
  }
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const state = await page.evaluate(() => {
      const evs = window.__ddxWorkerEvents || [];
      let lastTermIdx = -1;
      for (let i = evs.length - 1; i >= 0; i--) {
        if (evs[i]?.dir === 'ctrl' && evs[i]?.data?.type === 'terminated') {
          lastTermIdx = i;
          break;
        }
      }
      const activeEvs = lastTermIdx >= 0 ? evs.slice(lastTermIdx + 1) : evs;
      const sentExtract = activeEvs
        .filter((e) => e.dir === 'out' && e.data?.type === 'extract_findings')
        .map((e) => e.data?.requestId)
        .filter(Boolean);
      const doneExtract = new Set(
        activeEvs
          .filter((e) => e.dir === 'in' && (e.data?.type === 'extract_result' || e.data?.type === 'error'))
          .map((e) => e.data?.requestId)
          .filter(Boolean)
      );
      const sentEval = activeEvs
        .filter((e) => e.dir === 'out' && e.data?.type === 'evaluate')
        .map((e) => e.data?.requestId)
        .filter(Boolean);
      const doneEval = new Set(
        activeEvs
          .filter((e) => e.dir === 'in' && (e.data?.type === 'evaluated' || e.data?.type === 'error'))
          .map((e) => e.data?.requestId)
          .filter(Boolean)
      );
      const extractPending = sentExtract.some((id) => !doneExtract.has(id));
      const evalPending = sentEval.some((id) => !doneEval.has(id));
      const btnLabel = document.getElementById('run-btn-label')?.textContent?.trim() || '';
      const uiBusy = /Analyzing|Evaluating|Queued/i.test(btnLabel);
      return { extractPending, evalPending, uiBusy };
    });
    if (!state.extractPending && !state.evalPending && !state.uiBusy) {
      return;
    }
    await page.waitForTimeout(250);
  }
  throw new Error(`Timed out after ${timeoutMs}ms waiting for pending OpenJev evaluation to become idle`);
}

export async function waitForRevealCards(page, timeoutMs = 15000) {
  await page.waitForFunction(
    () => {
      const stream = document.getElementById('progressive-results');
      if (!stream || stream.hasAttribute('hidden')) return false;
      const visibleCards = stream.querySelectorAll('.reveal-card.is-visible');
      return visibleCards.length >= 6;
    },
    null,
    { timeout: timeoutMs }
  );
}

export async function startBlankPatient(page) {
  await page.click('#btn-new-patient');
  await page.waitForFunction(() => {
    const pos = document.getElementById('active-pos-count')?.textContent?.trim();
    const neg = document.getElementById('active-neg-count')?.textContent?.trim();
    const narr = document.getElementById('clinical-narrative-input')?.value || '';
    return pos === '0' && neg === '0' && narr === '';
  });
}

export async function submitHpiNote(
  page,
  { narrative, age, sex, waitForSystemOne = true, requireExtract = null, timeoutMs = 180000 } = {}
) {
  const startEvCount = await page.evaluate(() => (window.__ddxWorkerEvents || []).length);

  if (age !== undefined) {
    await page.fill('#patient-age-input', String(age));
  }
  if (sex !== undefined) {
    await page.selectOption('#patient-sex-select', String(sex));
  }
  if (narrative !== undefined) {
    await page.fill('#clinical-narrative-input', narrative);
  }

  const effectiveNarrative = narrative !== undefined ? narrative : await page.inputValue('#clinical-narrative-input');
  const hasNarrative = Boolean(String(effectiveNarrative || '').trim());
  const mustWaitForExtract = requireExtract !== null ? Boolean(requireExtract) : Boolean(waitForSystemOne && hasNarrative);

  await page.click('#btn-run-diagnosis');
  await waitForRevealCards(page, 20000);

  if (waitForSystemOne) {
    const deadline = Date.now() + timeoutMs;
    let settled = false;
    while (Date.now() < deadline) {
      const status = await page.evaluate((sinceIdx) => {
        const evs = (window.__ddxWorkerEvents || []).slice(sinceIdx);
        const sentExtractIds = evs
          .filter((e) => e.dir === 'out' && e.data?.type === 'extract_findings')
          .map((e) => e.data?.requestId)
          .filter(Boolean);
        const gotExtractIds = new Set(
          evs
            .filter((e) => e.dir === 'in' && e.data?.type === 'extract_result')
            .map((e) => e.data?.requestId)
            .filter(Boolean)
        );
        const sentEvalIds = evs
          .filter((e) => e.dir === 'out' && e.data?.type === 'evaluate')
          .map((e) => e.data?.requestId)
          .filter(Boolean);
        const gotEvalIds = new Set(
          evs
            .filter((e) => e.dir === 'in' && e.data?.type === 'evaluated')
            .map((e) => e.data?.requestId)
            .filter(Boolean)
        );
        const sentExtract = sentExtractIds.length > 0 || evs.some((e) => e.dir === 'out' && e.data?.type === 'extract_findings');
        const gotExtract =
          sentExtractIds.length > 0
            ? sentExtractIds.every((id) => gotExtractIds.has(id))
            : evs.some((e) => e.dir === 'in' && e.data?.type === 'extract_result');
        const sentEval = sentEvalIds.length > 0 || evs.some((e) => e.dir === 'out' && e.data?.type === 'evaluate');
        const gotEval =
          sentEvalIds.length > 0
            ? sentEvalIds.every((id) => gotEvalIds.has(id))
            : evs.some((e) => e.dir === 'in' && e.data?.type === 'evaluated');
        const workerErr = evs.find((e) => e.dir === 'in' && e.data?.type === 'error')?.data?.message || null;
        const btnLabel = document.getElementById('run-btn-label')?.textContent?.trim() || '';
        const mode = document.getElementById('engine-mode-select')?.value || '';
        return { sentExtract, gotExtract, sentEval, gotEval, workerErr, btnLabel, mode };
      }, startEvCount);

      if (status.workerErr) {
        throw new Error(`OpenJev worker error during note submission: ${status.workerErr}`);
      }
      const isOpenJevMode = status.mode.startsWith('openjev:');
      if (mustWaitForExtract && isOpenJevMode && !status.sentExtract) {
        await page.waitForTimeout(250);
        continue;
      }
      if (status.sentExtract && !status.gotExtract) {
        await page.waitForTimeout(250);
        continue;
      }
      if (status.sentEval && !status.gotEval) {
        await page.waitForTimeout(250);
        continue;
      }
      if (/Analyzing|Evaluating|Queued/i.test(status.btnLabel)) {
        await page.waitForTimeout(250);
        continue;
      }
      if (status.gotExtract && !status.sentEval && isOpenJevMode) {
        await page.waitForTimeout(200);
        const postExtractEval = await page.evaluate(
          (sinceIdx) =>
            (window.__ddxWorkerEvents || [])
              .slice(sinceIdx)
              .some((e) => e.dir === 'out' && e.data?.type === 'evaluate'),
          startEvCount
        );
        if (postExtractEval) continue;
      }
      if (!status.sentExtract && !status.sentEval && status.btnLabel.includes('Update Differential')) {
        await page.waitForTimeout(400);
        const recheck = await page.evaluate(
          (sinceIdx) =>
            (window.__ddxWorkerEvents || [])
              .slice(sinceIdx)
              .some((e) => e.dir === 'out' && (e.data?.type === 'extract_findings' || e.data?.type === 'evaluate')),
          startEvCount
        );
        if (recheck) continue;
      }
      settled = true;
      break;
    }
    if (!settled) {
      throw new Error(`Timed out after ${timeoutMs}ms waiting for System One worker inference to settle`);
    }
  }

  return page.evaluate((sinceIdx) => (window.__ddxWorkerEvents || []).slice(sinceIdx), startEvCount);
}

export async function selectPreset(page, caseId, { waitForEval = false, timeoutMs = 60000 } = {}) {
  const startEvCount = await page.evaluate(() => (window.__ddxWorkerEvents || []).length);
  await page.click(`#preset-pills .sample-pill[data-case-id="${caseId}"]`);
  await waitForRevealCards(page, 20000);

  if (waitForEval) {
    const deadline = Date.now() + timeoutMs;
    let settled = false;
    while (Date.now() < deadline) {
      const status = await page.evaluate((sinceIdx) => {
        const evs = (window.__ddxWorkerEvents || []).slice(sinceIdx);
        const sentEvalIds = evs
          .filter((e) => e.dir === 'out' && e.data?.type === 'evaluate')
          .map((e) => e.data?.requestId)
          .filter(Boolean);
        const gotEvalIds = new Set(
          evs
            .filter((e) => e.dir === 'in' && e.data?.type === 'evaluated')
            .map((e) => e.data?.requestId)
            .filter(Boolean)
        );
        const sentEval = sentEvalIds.length > 0 || evs.some((e) => e.dir === 'out' && e.data?.type === 'evaluate');
        const gotEval =
          sentEvalIds.length > 0
            ? sentEvalIds.every((id) => gotEvalIds.has(id))
            : evs.some((e) => e.dir === 'in' && e.data?.type === 'evaluated');
        const errEv = evs.find(
          (e) =>
            e.dir === 'in' &&
            e.data?.type === 'error' &&
            (!e.data?.requestId || sentEvalIds.length === 0 || sentEvalIds.includes(e.data.requestId))
        );
        const workerErr = errEv?.data?.message || null;
        const btnLabel = document.getElementById('run-btn-label')?.textContent?.trim() || '';
        const mode = document.getElementById('engine-mode-select')?.value || '';
        return { sentEval, gotEval, workerErr, btnLabel, mode };
      }, startEvCount);

      if (status.workerErr) {
        throw new Error(`OpenJev worker error during preset evaluation: ${status.workerErr}`);
      }
      if (/Analyzing|Evaluating|Queued/i.test(status.btnLabel)) {
        await page.waitForTimeout(250);
        continue;
      }
      if (status.mode.startsWith('openjev:') && (!status.sentEval || !status.gotEval)) {
        await page.waitForTimeout(250);
        continue;
      }
      if (status.sentEval && !status.gotEval) {
        await page.waitForTimeout(250);
        continue;
      }
      settled = true;
      break;
    }
    if (!settled) {
      throw new Error(`Timed out after ${timeoutMs}ms waiting for preset evaluation to settle`);
    }
  }
}

export async function readChartBuckets(page) {
  return page.evaluate(() => {
    const posCount = Number(document.getElementById('active-pos-count')?.textContent?.trim() || '0');
    const negCount = Number(document.getElementById('active-neg-count')?.textContent?.trim() || '0');
    const buckets = Array.from(document.querySelectorAll('#active-evidence-chips .chart-bucket'));
    const parseChips = (bucket) => {
      if (!bucket) return [];
      return Array.from(bucket.querySelectorAll('.evidence-chip')).map((chip) => {
        const text = chip.querySelector('.chip-flip-btn')?.textContent?.trim() || chip.textContent?.trim() || '';
        const title = chip.getAttribute('title') || '';
        const flipAttr =
          chip.querySelector('[data-flip-neg]')?.getAttribute('data-flip-neg') ||
          chip.querySelector('[data-flip-pos]')?.getAttribute('data-flip-pos') ||
          chip.querySelector('[data-remove-code]')?.getAttribute('data-remove-code') ||
          '';
        return { code: flipAttr, text, title };
      });
    };

    const posBucket = buckets.find((b) => /\+\s*PERTINENT POSITIVES/i.test(b.textContent || ''));
    const negBucket = buckets.find((b) => /PERTINENT NEGATIVES/i.test(b.textContent || ''));
    const hxBucket = buckets.find((b) => /\bHX\b/i.test(b.textContent || ''));

    return {
      posCount,
      negCount,
      positives: parseChips(posBucket),
      negatives: parseChips(negBucket),
      antecedents: parseChips(hxBucket),
      allText: document.getElementById('active-evidence-chips')?.textContent || ''
    };
  });
}

export async function readWinnerAndTriage(page) {
  return page.evaluate(() => {
    const badge = document.getElementById('routing-gate-badge');
    const badgeText = badge?.textContent?.trim() || '';
    const esiMatch = badgeText.match(/ESI\s*(?:LEVEL\s*)?(\d)/i);
    const ordersList = Array.from(document.querySelectorAll('#orders-checklist li, #orders-checklist .order-check-item')).map(
      (el) => el.textContent?.trim() || ''
    );
    const alertBox = document.getElementById('red-flag-alert-box');
    return {
      name: document.getElementById('winner-diag-name')?.textContent?.trim() || '',
      organSystem: document.getElementById('winner-organ-system')?.textContent?.trim() || '',
      icdPearl: document.getElementById('winner-icd-pearl')?.textContent?.trim() || '',
      probText: document.getElementById('winner-prob')?.textContent?.trim() || '',
      confText: document.getElementById('winner-conf')?.textContent?.trim() || '',
      beamText: document.getElementById('winner-beam')?.textContent?.trim() || '',
      esiBadgeText: badgeText,
      esiCritical: Boolean(badge?.classList.contains('esi-critical')),
      esiLevel: esiMatch ? Number(esiMatch[1]) : null,
      hasRedFlags: Boolean(alertBox?.classList.contains('has-red-flags')),
      redFlagTitle: document.getElementById('red-flag-alert-title')?.textContent?.trim() || '',
      redFlagText: document.getElementById('winner-matched-sigs')?.textContent?.trim() || '',
      ordersTitle: document.getElementById('orders-panel-title')?.textContent?.trim() || '',
      ordersDisposition: document.getElementById('orders-disposition-badge')?.textContent?.trim() || '',
      ordersItems: ordersList,
      ordersText: document.getElementById('clinical-orders-panel')?.textContent || '',
      routingSummary: document.getElementById('routing-summary')?.textContent?.trim() || '',
      mdmText: document.getElementById('mdm-note-preview-text')?.textContent || ''
    };
  });
}

export async function readDifferentials(page) {
  return page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll('#choice-candidates-list .choice-row'));
    return rows.map((row) => {
      const rankText = row.querySelector('.choice-rank')?.textContent?.trim() || '';
      const name = row.querySelector('.choice-name')?.textContent?.trim() || '';
      const probText = row.querySelector('.choice-prob')?.textContent?.trim() || '';
      const badges = Array.from(row.querySelectorAll('.mono-badge')).map((b) => b.textContent?.trim() || '');
      const icdBadge = badges.find((b) => b.startsWith('ICD-10')) || '';
      return {
        rank: Number(rankText.replace('#', '')) || 0,
        name,
        icd10: icdBadge.replace('ICD-10', '').trim(),
        organSystem: badges[1] || '',
        probPct: parseFloat(probText.replace('%', '')) || 0,
        probText,
        criticalRuleOut: Boolean(row.querySelector('.critical-ruleout-badge')),
        matched: Array.from(row.querySelectorAll('.ddx-ev-pill.matched')).map((x) => x.textContent?.trim() || ''),
        denied: Array.from(row.querySelectorAll('.ddx-ev-pill.denied')).map((x) => x.textContent?.trim() || ''),
        missing: Array.from(row.querySelectorAll('.ddx-ev-pill.missing')).map((x) => ({
          code: x.getAttribute('data-add-missing') || '',
          text: x.textContent?.trim() || ''
        }))
      };
    });
  });
}

export async function readCdrCards(page) {
  return page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll('#cdr-cards-container .cdr-card'));
    return cards.map((card) => ({
      title: card.querySelector('.mono-label')?.textContent?.trim() || '',
      tier: card.querySelector('.cdr-tier-pill')?.textContent?.trim() || '',
      scoreText: card.querySelector('.cdr-score-val')?.textContent?.trim() || '',
      recommendation: card.querySelector('.cdr-rec-text')?.textContent?.trim() || '',
      criteria: card.querySelector('.cdr-criteria-list')?.textContent?.trim() || '',
      isAlert: card.classList.contains('alert')
    }));
  });
}

export async function readVoiQuestions(page) {
  return page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll('#voi-questions-container .voi-question-card'));
    return cards.map((card, index) => {
      const yesBtn = card.querySelector('[data-voi-yes]');
      const noBtn = card.querySelector('[data-voi-no]');
      const selectEl = card.querySelector('select');
      const valueBtns = Array.from(card.querySelectorAll('[data-voi-value]'));
      const rangeInput = card.querySelector('input[type="range"], input[type="number"]');
      const gainText = card.querySelector('.voi-q-gain')?.textContent?.trim() || '';
      const gainMatch = gainText.match(/([\d.]+)/);
      const code =
        yesBtn?.getAttribute('data-voi-yes') ||
        noBtn?.getAttribute('data-voi-no') ||
        selectEl?.getAttribute('data-voi-code') ||
        card.getAttribute('data-voi-code') ||
        '';
      return {
        index,
        code,
        title: card.querySelector('.voi-q-title')?.textContent?.trim() || '',
        gainText,
        gainBits: gainMatch ? parseFloat(gainMatch[1]) : 0,
        prompt: card.querySelector('.voi-q-prompt')?.textContent?.trim() || '',
        text: card.textContent || '',
        hasYes: Boolean(yesBtn),
        hasNo: Boolean(noBtn),
        hasSelect: Boolean(selectEl),
        selectOptions: selectEl
          ? Array.from(selectEl.options).map((o) => ({ value: o.value, text: o.textContent?.trim() || '' }))
          : [],
        valueButtons: valueBtns.map((b) => ({
          value: b.getAttribute('data-voi-value') || '',
          text: b.textContent?.trim() || ''
        })),
        hasRangeOrNumber: Boolean(rangeInput)
      };
    });
  });
}

export async function answerVoiQuestion(page, index = 0, polarityOrValue = 'yes') {
  const card = page.locator('#voi-questions-container .voi-question-card').nth(index);
  if (polarityOrValue === 'yes') {
    await card.locator('[data-voi-yes]').click();
  } else if (polarityOrValue === 'no') {
    await card.locator('[data-voi-no]').click();
  } else {
    const valBtn = card.locator(`[data-voi-value="${polarityOrValue}"]`);
    if ((await valBtn.count()) > 0) {
      await valBtn.first().click();
    } else {
      const sel = card.locator('select');
      if ((await sel.count()) > 0) {
        await sel.selectOption(String(polarityOrValue));
        const applyBtn = card.locator('[data-voi-apply], button[type="submit"]');
        if ((await applyBtn.count()) > 0) await applyBtn.first().click();
      } else {
        const rangeInput = card.locator('input[type="range"], input[type="number"]');
        if ((await rangeInput.count()) > 0) {
          await rangeInput.first().fill(String(polarityOrValue));
          await rangeInput.first().dispatchEvent('change');
          const applyBtn = card.locator('[data-voi-apply], button[type="submit"]');
          if ((await applyBtn.count()) > 0) await applyBtn.first().click();
        } else {
          throw new Error(`No matching VOI control for value "${polarityOrValue}" on card ${index}`);
        }
      }
    }
  }
  await page.waitForTimeout(150);
}

export async function addEvidenceViaSearch(page, query, { code, polarity = 'pos' } = {}) {
  await page.fill('#evidence-search-input', query);
  await page.waitForSelector('#evidence-search-results:not([hidden]) .evidence-result-item', { timeout: 5000 });
  const attr = polarity === 'neg' ? 'data-search-neg' : 'data-search-pos';
  const selector = code
    ? `#evidence-search-results [${attr}="${code}"]`
    : `#evidence-search-results [${attr}]`;
  await page.locator(selector).first().click();
  await page.waitForTimeout(150);
}

export async function chartEvidenceByCode(page, code, polarity = 'pos') {
  const base = String(code).split('_@_')[0];
  const meta = DDXPLUS_KB.evidences[base];
  const queries = [base, meta?.label].filter(Boolean);
  const attr = polarity === 'neg' ? 'data-search-neg' : 'data-search-pos';
  for (const q of queries) {
    await page.fill('#evidence-search-input', q);
    await page.waitForTimeout(100);
    const btn = page.locator(`#evidence-search-results [${attr}="${base}"]`);
    if ((await btn.count()) > 0) {
      await btn.first().click();
      await page.waitForTimeout(150);
      return;
    }
  }
  throw new Error(`Could not locate evidence code ${base} in #evidence-search-results`);
}

export function assertSystemOneExtractionEvents(events, contextLabel = 'HPI analysis') {
  const outExtract = [...events].reverse().find((e) => e.dir === 'out' && e.data?.type === 'extract_findings');
  const outReqId = outExtract?.data?.requestId;
  const inExtract = outReqId
    ? [...events]
        .reverse()
        .find((e) => e.dir === 'in' && e.data?.type === 'extract_result' && e.data?.requestId === outReqId)
    : [...events].reverse().find((e) => e.dir === 'in' && e.data?.type === 'extract_result');
  if (!outExtract) {
    throw new Error(`${contextLabel}: Expected worker postMessage { type: 'extract_findings' }, but none was sent`);
  }
  if (!inExtract) {
    const errEv = outReqId
      ? [...events]
          .reverse()
          .find((e) => e.dir === 'in' && e.data?.type === 'error' && e.data?.requestId === outReqId)
      : [...events].reverse().find((e) => e.dir === 'in' && e.data?.type === 'error');
    const errSuffix = errEv?.data?.message ? ` (worker error: ${errEv.data.message})` : '';
    throw new Error(
      `${contextLabel}: Expected worker { type: 'extract_result' } response${outReqId ? ` for ${outReqId}` : ''}, but none was received${errSuffix}`
    );
  }
  if (inExtract.data?.extractionMethod !== 'openjev_system_one') {
    throw new Error(
      `${contextLabel}: Expected extractionMethod='openjev_system_one', got ${JSON.stringify(inExtract.data?.extractionMethod)}`
    );
  }
  return inExtract.data;
}

export async function toggleEvidenceViaRos(page, tabId, code, polarity = 'pos') {
  await page.click(`#ros-tabs-bar [data-ros-tab="${tabId}"]`);
  await page.waitForSelector('#ros-quick-grid:not([hidden])', { timeout: 5000 });
  const attr = polarity === 'neg' ? 'data-ros-neg' : 'data-ros-pos';
  await page.click(`#ros-quick-grid [${attr}="${code}"]`);
  await page.waitForTimeout(150);
}

export async function openMdmNote(page) {
  const isOpen = await page.locator('#mdm-note-details').evaluate((el) => el.hasAttribute('open'));
  if (!isOpen) {
    await page.click('#mdm-note-details > summary');
  }
  return page.locator('#mdm-note-preview-text').textContent();
}

export async function readInspectorJson(page) {
  const details = page.locator('details.details-card[data-reveal-step="6"]');
  const isOpen = await details.evaluate((el) => el.hasAttribute('open'));
  if (!isOpen) {
    await details.locator('summary').click();
  }
  const reqRaw = await page.locator('#inspector-request-json').textContent();
  const resRaw = await page.locator('#inspector-response-json').textContent();
  return {
    request: JSON.parse(reqRaw || '{}'),
    response: JSON.parse(resRaw || '{}')
  };
}

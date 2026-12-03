import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { normalizePatientFeatures } from '../../public/symptom-matcher.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '../..');
export const H3MANTH_APPS_ROOT = path.resolve(REPO_ROOT, '../h3manth-apps');

export const MONITORED_SOURCE_FILES = [
  { id: 'public/symptom-matcher.js', path: path.join(REPO_ROOT, 'public/symptom-matcher.js') },
  { id: 'public/clinical-browser-engine.js', path: path.join(REPO_ROOT, 'public/clinical-browser-engine.js') },
  { id: 'public/openjev-worker.js', path: path.join(REPO_ROOT, 'public/openjev-worker.js') },
  { id: 'public/app.js', path: path.join(REPO_ROOT, 'public/app.js') },
  { id: 'src/classifier.js', path: path.join(REPO_ROOT, 'src/classifier.js') },
  {
    id: 'h3manth-apps/functions/ai/ddx/api/classify.js',
    path: path.join(H3MANTH_APPS_ROOT, 'functions/ai/ddx/api/classify.js')
  }
];

function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

function sha256(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

export function checkZeroSynonymLexicon(files = MONITORED_SOURCE_FILES) {
  const violations = [];
  for (const f of files) {
    if (!fs.existsSync(f.path)) {
      violations.push({ file: f.id, reason: 'File missing on disk' });
      continue;
    }
    const content = fs.readFileSync(f.path, 'utf8');
    if (content.includes('CLINICAL_SYNONYM_LEXICON')) {
      violations.push({ file: f.id, reason: 'Contains forbidden CLINICAL_SYNONYM_LEXICON identifier' });
    }
  }
  return {
    name: 'zero_clinical_synonym_lexicon',
    ok: violations.length === 0,
    violations
  };
}

export function checkNoRegexToEvidenceTables(files = MONITORED_SOURCE_FILES) {
  const violations = [];
  // Matches objects/entries pairing a regex literal with evidence code strings like ['E_201'] or "E_55_@_V_84"
  const patternPairRe =
    /(?:pattern|regex|re)\s*:\s*(?:\/[^/\n]+\/[gimsuy]*|new\s+RegExp\s*\([^)\n]+\))[\s\S]{0,160}?(?:codes|evidence|evidences|code)\s*:\s*(?:\[\s*)?['"]E_\d+/g;
  const reversedPairRe =
    /(?:codes|evidence|evidences|code)\s*:\s*(?:\[\s*)?['"]E_\d+[^}\n]{0,160}?(?:pattern|regex|re)\s*:\s*(?:\/[^/\n]+\/[gimsuy]*|new\s+RegExp\s*\([^)\n]+\))/g;
  const arrayTupleRe = /\[\s*\/[^/\n]+\/[gimsuy]*\s*,\s*(?:\[\s*)?['"]E_\d+/g;
  const reversedTupleRe = /\[\s*(?:\[\s*)?['"]E_\d+['"][^\]]*\]?\s*,\s*\/[^/\n]+\/[gimsuy]*/g;
  const regexHelperToCodeRe =
    /(?:\/(?!\^?E_)[^/\n]+\/[gimsuy]*\s*\.test\s*\([^)\n]*\)|new\s+RegExp\s*\([^)\n]+\)\s*\.test\s*\([^)\n]*\)|[a-zA-Z_$][\w$]*\.match\s*\(\s*\/(?!\^?E_)[^/\n]+\/[gimsuy]*\s*\))[\s\S]{0,120}?(?:\breturn\b|\bpush\b|\badd\b|=|\?)[\s\S]{0,40}?(?:\[\s*)?['"]E_\d+/g;

  const patterns = [
    { re: patternPairRe, label: 'pattern-to-E_* object entry' },
    { re: reversedPairRe, label: 'reversed E_*-to-pattern object entry' },
    { re: arrayTupleRe, label: 'regex-to-E_* array tuple' },
    { re: reversedTupleRe, label: 'reversed E_*-to-regex array tuple' },
    { re: regexHelperToCodeRe, label: 'regex-helper mapping text to E_* code' }
  ];

  for (const f of files) {
    if (!fs.existsSync(f.path)) continue;
    const code = stripComments(fs.readFileSync(f.path, 'utf8'));
    for (const p of patterns) {
      p.re.lastIndex = 0;
      if (p.re.test(code)) {
        violations.push({ file: f.id, reason: `Contains ${p.label}` });
      }
      p.re.lastIndex = 0;
    }
  }
  return {
    name: 'zero_regex_to_evidence_tables',
    ok: violations.length === 0,
    violations
  };
}

export function checkNoNarrativeRegexParsing(files = MONITORED_SOURCE_FILES) {
  const violations = [];
  const forbiddenConstructs = [
    { re: /\bisNegatedClause\b/, label: 'isNegatedClause' },
    { re: /\.test\s*\(\s*clause\s*\)/, label: '.test(clause)' },
    { re: /\.test\s*\(\s*narrative\s*\)/, label: '.test(narrative)' },
    { re: /narrative\.split\s*\(/, label: 'narrative.split(...)' }
  ];

  for (const f of files) {
    if (!fs.existsSync(f.path)) continue;
    const code = stripComments(fs.readFileSync(f.path, 'utf8'));
    for (const item of forbiddenConstructs) {
      if (item.re.test(code)) {
        violations.push({ file: f.id, reason: `Forbidden narrative regex construct: ${item.label}` });
      }
    }
  }

  return {
    name: 'zero_narrative_regex_parsing',
    ok: violations.length === 0,
    violations
  };
}

export function checkWorkerImplementsExtractFindings() {
  const workerFile = path.join(REPO_ROOT, 'public/openjev-worker.js');
  const violations = [];
  if (!fs.existsSync(workerFile)) {
    violations.push({ file: 'public/openjev-worker.js', reason: 'File missing' });
  } else {
    const code = fs.readFileSync(workerFile, 'utf8');
    if (!code.includes('extract_findings')) {
      violations.push({ file: 'public/openjev-worker.js', reason: 'Missing extract_findings message handler' });
    }
    if (!code.includes('openjev_system_one')) {
      violations.push({ file: 'public/openjev-worker.js', reason: "Missing extractionMethod: 'openjev_system_one'" });
    }
    if (!code.includes('Wllama') || !code.includes('createChatCompletion')) {
      violations.push({ file: 'public/openjev-worker.js', reason: 'Missing Wllama createChatCompletion inference path' });
    }
  }
  return {
    name: 'worker_implements_extract_findings',
    ok: violations.length === 0,
    violations
  };
}

export function checkStructuredNormalizePatientFeatures() {
  const violations = [];
  const result = normalizePatientFeatures({
    narrative: 'chest pain fever cough right side abdomen pain back pain',
    evidences: [],
    absentEvidences: []
  });
  if (!Array.isArray(result.baseCodes) || result.baseCodes.length !== 0) {
    violations.push({
      file: 'public/symptom-matcher.js',
      reason: `normalizePatientFeatures parsed narrative without structured codes: baseCodes=${JSON.stringify(result.baseCodes)}`
    });
  }
  if (!Array.isArray(result.absentCodes) || result.absentCodes.length !== 0) {
    violations.push({
      file: 'public/symptom-matcher.js',
      reason: `normalizePatientFeatures produced absentCodes from raw narrative: absentCodes=${JSON.stringify(result.absentCodes)}`
    });
  }
  return {
    name: 'structured_normalize_no_narrative_regex',
    ok: violations.length === 0,
    violations
  };
}

export function checkMirrorSyncParity() {
  const violations = [];
  const srcPublic = path.join(REPO_ROOT, 'public');
  const dstPublic = path.join(H3MANTH_APPS_ROOT, 'public/ai/ddx');
  const filesToCompare = [
    'app.js',
    'index.html',
    'styles.css',
    'symptom-matcher.js',
    'clinical-browser-engine.js',
    'openjev-worker.js',
    'ddxplus-kb.js'
  ];

  for (const rel of filesToCompare) {
    const a = path.join(srcPublic, rel);
    const b = path.join(dstPublic, rel);
    if (!fs.existsSync(a)) {
      violations.push({ file: rel, reason: `Missing in source public/: ${a}` });
      continue;
    }
    if (!fs.existsSync(b)) {
      violations.push({ file: rel, reason: `Missing in mirror public/ai/ddx/: ${b}` });
      continue;
    }
    if (sha256(a) !== sha256(b)) {
      violations.push({ file: rel, reason: 'SHA-256 mismatch between symptoms-classifer/public and h3manth-apps/public/ai/ddx' });
    }
  }

  // Also check mirror public/ai/ddx files pass zero-lexicon/zero-regex checks
  const mirrorMonitored = [
    { id: 'h3manth-apps/public/ai/ddx/symptom-matcher.js', path: path.join(dstPublic, 'symptom-matcher.js') },
    { id: 'h3manth-apps/public/ai/ddx/clinical-browser-engine.js', path: path.join(dstPublic, 'clinical-browser-engine.js') },
    { id: 'h3manth-apps/public/ai/ddx/openjev-worker.js', path: path.join(dstPublic, 'openjev-worker.js') },
    { id: 'h3manth-apps/public/ai/ddx/app.js', path: path.join(dstPublic, 'app.js') }
  ];
  const lexCheck = checkZeroSynonymLexicon(mirrorMonitored);
  if (!lexCheck.ok) {
    violations.push(...lexCheck.violations);
  }
  const tableCheck = checkNoRegexToEvidenceTables(mirrorMonitored);
  if (!tableCheck.ok) {
    violations.push(...tableCheck.violations);
  }
  const narCheck = checkNoNarrativeRegexParsing(mirrorMonitored);
  if (!narCheck.ok) {
    violations.push(...narCheck.violations);
  }

  return {
    name: 'mirror_sync_parity',
    ok: violations.length === 0,
    violations
  };
}

export function runContractChecks({ checkSync = process.env.DDX_CHECK_SYNC === '1' } = {}) {
  const checks = [
    checkZeroSynonymLexicon(),
    checkNoRegexToEvidenceTables(),
    checkNoNarrativeRegexParsing(),
    checkWorkerImplementsExtractFindings(),
    checkStructuredNormalizePatientFeatures()
  ];
  if (checkSync) {
    checks.push(checkMirrorSyncParity());
  }
  const failures = checks.filter((c) => !c.ok);
  return {
    ok: failures.length === 0,
    checks,
    failures
  };
}

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { finalize, mergeRecords } from './merge.js';
import * as chargenet from './sources/chargenet.js';
import * as evroam from './sources/evroam.js';
import * as ocm from './sources/ocm.js';
import * as tesla from './sources/tesla.js';
import * as z from './sources/z.js';
import * as zero from './sources/zero.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const DATA_DIR = path.join(ROOT, 'data');
export const RAW_DIR = path.join(DATA_DIR, 'cache', 'raw');
export const CHARGERS_FILE = path.join(DATA_DIR, 'chargers.json');

export const SOURCES = [tesla, chargenet, zero, z, evroam, ocm];

async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return null;
  }
}

async function loadSource(src, { offline }) {
  const cacheFile = path.join(RAW_DIR, `${src.id}.json`);
  if (!offline) {
    try {
      const raw = await src.fetchRaw();
      const fetchedAt = new Date().toISOString();
      await writeFile(cacheFile, JSON.stringify({ fetchedAt, data: raw }));
      return { raw, fetchedAt, stale: false };
    } catch (err) {
      const cached = await readJson(cacheFile);
      if (!cached) throw err;
      console.warn(`  ${src.id}: fetch failed (${err.message}); using cached copy from ${cached.fetchedAt}`);
      return { raw: cached.data, fetchedAt: cached.fetchedAt, stale: true, error: err.message };
    }
  }
  const cached = await readJson(cacheFile);
  if (!cached) throw new Error('no cached copy (run without --offline first)');
  return { raw: cached.data, fetchedAt: cached.fetchedAt, stale: true };
}

export async function scrape({ offline = false, log = console.log } = {}) {
  await mkdir(RAW_DIR, { recursive: true });
  const bySource = {};
  const sourceMeta = {};
  for (const src of SOURCES) {
    if (src.enabled && !src.enabled()) {
      sourceMeta[src.id] = { label: src.label, ok: false, skipped: true, count: 0 };
      log(`- ${src.label}: skipped`);
      continue;
    }
    const t0 = Date.now();
    try {
      const { raw, fetchedAt, stale, error } = await loadSource(src, { offline });
      const recs = src.normalize(raw, { fetchedAt });
      bySource[src.id] = recs;
      sourceMeta[src.id] = { label: src.label, attribution: src.attribution, ok: true, stale, error, fetchedAt, count: recs.length };
      log(`- ${src.label}: ${recs.length} sites${stale ? ' (cached)' : ''} in ${Date.now() - t0}ms`);
    } catch (err) {
      sourceMeta[src.id] = { label: src.label, ok: false, error: err.message, count: 0 };
      log(`- ${src.label}: FAILED – ${err.message}`);
    }
  }

  const chargers = finalize(mergeRecords(bySource));
  const out = { generatedAt: new Date().toISOString(), sources: sourceMeta, count: chargers.length, chargers };
  await writeFile(CHARGERS_FILE, JSON.stringify(out));
  return out;
}

function summarise(result) {
  const south = result.chargers.filter((c) => c.island !== 'North');
  const byNet = {};
  for (const c of south) byNet[c.network] = (byNet[c.network] ?? 0) + 1;
  const usable = south.filter((c) => c.status === 'operational' || c.status === 'partial');
  return [
    `\nCached ${result.count} CCS sites nationwide → ${path.relative(process.cwd(), CHARGERS_FILE)}`,
    `South Island: ${south.length} sites (${usable.length} currently operational)`,
    ...Object.entries(byNet)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `  ${k.padEnd(28)} ${v}`),
  ].join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const offline = process.argv.includes('--offline');
  console.log(`Scraping NZ CCS chargers${offline ? ' (offline: re-merging cached raw data)' : ''}…`);
  scrape({ offline })
    .then((r) => {
      console.log(summarise(r));
      if (!Object.values(r.sources).some((s) => s.ok)) process.exitCode = 1;
    })
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    });
}

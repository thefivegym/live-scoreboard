#!/usr/bin/env node
// Tell Bing/Yandex (IndexNow) that URLs changed. Non-fatal: never fails the deploy.
//   node scripts/indexnow.mjs <urls.json>   (JSON array of absolute URLs, written by build-seo.mjs via SEO_FRESH_OUT)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOST = 'thefivethatscore.com';
try {
  const keyFile = fs.readdirSync(ROOT).find(f => /^[0-9a-f]{32}\.txt$/.test(f));
  if (!keyFile) throw new Error('no IndexNow key file in repo root');
  const key = keyFile.replace('.txt', '');
  const urls = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')).filter(u => u.startsWith(`https://${HOST}/`)).slice(0, 9000);
  if (!urls.length) { console.log('IndexNow: nothing to submit'); process.exit(0); }
  const res = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host: HOST, key, keyLocation: `https://${HOST}/${key}.txt`, urlList: urls }),
  });
  console.log(`IndexNow: submitted ${urls.length} URLs -> HTTP ${res.status}`);
} catch (e) { console.log('IndexNow skipped:', e.message); }

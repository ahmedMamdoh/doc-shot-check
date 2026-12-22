#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import pixelmatch from 'pixelmatch';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';

const usage = `Usage: doc-shot-check --before URL --after URL --flow FILE [options]

  --before URL        Page to capture in the earlier version.
  --after URL         Page to capture in the newer version.
  --flow FILE         JavaScript module exporting an async run(page) function.
  --output FILE       Write a standalone HTML report (default: report.html).
  --channel NAME      Use an installed browser channel, such as chrome.
  --fail-on-change    Write the report and return exit code 1 if pixels differ.
  -h, --help          Show help.

Exit status: 0 report written, 1 visual change with --fail-on-change, 2 error.`;

function appUrl(value, option) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${option} must be an absolute HTTP or HTTPS URL.`);
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error(`${option} must be an absolute HTTP or HTTPS URL.`);
  }
  return url.href;
}

function escapeHtml(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

export function compareImages(before, after) {
  const left = PNG.sync.read(before);
  const right = PNG.sync.read(after);
  const { width, height } = left;
  if (width !== right.width || height !== right.height) {
    throw new Error('The screenshots must have the same dimensions.');
  }
  const diff = new PNG({ width, height });
  const changedPixels = pixelmatch(left.data, right.data, diff.data, width, height);
  return { changedPixels, totalPixels: width * height, diff: changedPixels ? PNG.sync.write(diff) : null };
}

async function capture(browser, url, label, run) {
  const context = await browser.newContext({
    viewport: { width: 1120, height: 700 },
    deviceScaleFactor: 1,
    colorScheme: 'light',
    locale: 'en-US',
    timezoneId: 'UTC',
    reducedMotion: 'reduce'
  });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    page.setDefaultNavigationTimeout(25_000);
    const response = await page.goto(url);
    if (!response?.ok()) throw new Error(`The page returned HTTP ${response?.status() ?? 'no response'}.`);
    await run(page);
    return await page.screenshot({ type: 'png', animations: 'disabled', caret: 'hide' });
  } catch (error) {
    throw new Error(`Could not capture the ${label} page. ${error.message}`, { cause: error });
  } finally {
    await context.close();
  }
}

function screenshotCard(label, png) {
  return `<figure><figcaption>${label}</figcaption>
  <img alt="${label}" src="data:image/png;base64,${png.toString('base64')}"></figure>`;
}

export function renderReport({ name, before, after, diff, changedPixels, totalPixels }) {
  const changed = changedPixels > 0;
  const headline = changed ? 'Screenshot changed' : 'No screenshot changes';
  const percent = changed ? (100 * changedPixels / totalPixels).toPrecision(3) : '0';
  const count = changedPixels.toLocaleString('en-US');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(name)} · Screenshot comparison</title>
  <style>
    :root { color-scheme: light; font: 16px/1.5 system-ui, sans-serif; color: #172332; background: #f2f5f9; }
    * { box-sizing: border-box; }
    body { margin: 0; }
    main { max-width: 96rem; margin: auto; padding: clamp(1rem, 3vw, 3rem); }
    header { margin-bottom: 1.4rem; }
    h1 { font-size: clamp(1.8rem, 3.2vw, 2.7rem); line-height: 1.1; margin: 0 0 .45rem; }
    p { margin: .25rem 0; color: #425670; }
    strong { color: #172332; }
    .comparison { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
    figure { margin: 0; min-width: 0; background: white; border: 1px solid #ccd7e6; border-radius: .7rem; overflow: hidden; }
    figcaption { padding: .65rem .9rem; font-weight: 650; border-bottom: 1px solid #ccd7e6; }
    img { display: block; width: 100%; height: auto; }
    details { margin-top: 1rem; max-width: 58rem; }
    summary { padding: .5rem .25rem; cursor: pointer; font-weight: 650; }
    @media (max-width: 700px) { .comparison { grid-template-columns: 1fr; } }
  </style>
</head>
<body>
<main>
  <header>
    <h1>${escapeHtml(name)}</h1>
    <p><strong>${headline}</strong> · ${count} changed pixels (${percent}%)</p>
  </header>
  <div class="comparison">
    ${screenshotCard('Before', before)}
    ${screenshotCard('After', after)}
  </div>
  ${diff ? `<details><summary>Show pixel differences</summary>
    ${screenshotCard('Changed pixels highlighted in red', diff)}
  </details>` : ''}
</main>
</body>
</html>
`;
}

export async function compareScreenshots({ before, after, flow, channel }) {
  const beforeUrl = appUrl(before, '--before');
  const afterUrl = appUrl(after, '--after');
  const { name = path.basename(flow), run } = await import(pathToFileURL(path.resolve(flow)).href);
  if (typeof run !== 'function' || typeof name !== 'string' || !name.trim()) {
    throw new Error('The flow must export run(page) and may export a non-empty name.');
  }
  const browser = await chromium.launch({ channel });
  try {
    const baseline = await capture(browser, beforeUrl, 'before', run);
    const candidate = await capture(browser, afterUrl, 'after', run);
    return { name, before: baseline, after: candidate, ...compareImages(baseline, candidate) };
  } finally {
    await browser.close();
  }
}

export async function writeComparison(options) {
  const result = await compareScreenshots(options);
  await writeFile(options.output, renderReport(result), 'utf8');
  console.log(`Wrote ${options.output} (${result.changedPixels.toLocaleString('en-US')} changed pixels).`);
  return result;
}

async function main() {
  try {
    const { values } = parseArgs({
      options: {
        before: { type: 'string' },
        after: { type: 'string' },
        flow: { type: 'string' },
        output: { type: 'string', default: 'report.html' },
        channel: { type: 'string' },
        'fail-on-change': { type: 'boolean' },
        help: { type: 'boolean', short: 'h' }
      }
    });
    if (values.help) {
      console.log(usage);
      return;
    }
    if (!values.before || !values.after || !values.flow) {
      throw new Error('Pass --before, --after, and --flow.');
    }
    const result = await writeComparison(values);
    if (values['fail-on-change'] && result.changedPixels > 0) process.exitCode = 1;
  } catch (error) {
    console.error(`doc-shot-check: ${error.message}`);
    process.exitCode = 2;
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}

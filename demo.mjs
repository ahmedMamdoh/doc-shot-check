import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { writeComparison } from './doc-shot-check.mjs';

const { values } = parseArgs({
  options: {
    baseline: { type: 'string' },
    channel: { type: 'string' },
    output: { type: 'string', default: 'report.html' }
  }
});

const demoFile = new URL('./demo.html', import.meta.url);
const afterHtml = await readFile(demoFile);
const beforeHtml = values.baseline ? await readFile(values.baseline) : afterHtml;
const server = createServer((request, response) => {
  const { pathname } = new URL(request.url, 'http://127.0.0.1');
  if (request.method !== 'GET' || !['/before', '/after'].includes(pathname)) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  response.end(pathname === '/before' ? beforeHtml : afterHtml);
});

await once(server.listen(0, '127.0.0.1'), 'listening');
try {
  const origin = `http://127.0.0.1:${server.address().port}`;
  const before = values.baseline ? `${origin}/before` : `${origin}/before?edition=previous`;
  await writeComparison({
    before,
    after: `${origin}/after`,
    flow: fileURLToPath(new URL('./demo-flow.mjs', import.meta.url)),
    channel: values.channel,
    output: values.output
  });
} finally {
  server.close();
}

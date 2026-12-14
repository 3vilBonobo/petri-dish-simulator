import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const files = new Map([
  ['/', ['index.html', 'text/html']],
  ['/index.html', ['index.html', 'text/html']],
  ['/study.js', ['study.js', 'text/javascript']],
  ['/shader.js', ['shader.js', 'text/javascript']],
  ['/culture.js', ['culture.js', 'text/javascript']],
  ['/microscope.js', ['microscope.js', 'text/javascript']],
]);
const port = Number(process.env.PETRI_PORT ?? 4173);

createServer(async (request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  const entry = files.get(path);
  if (!entry) {
    response.writeHead(path === '/favicon.ico' ? 204 : 404).end();
    return;
  }
  try {
    const source = await readFile(new URL(entry[0], import.meta.url));
    response.writeHead(200, { 'Content-Type': `${entry[1]}; charset=utf-8`, 'Cache-Control': 'no-store' }).end(source);
  } catch {
    response.writeHead(500).end('Could not read the study.');
  }
}).listen(port, 'localhost', () => console.log(`Study available at http://localhost:${port}/`));

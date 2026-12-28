// `npm run dev`: the site on this computer, with the real script writing to a pretend Sheet in memory.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

import { fakeGoogle } from './fake-google.mjs';

const root = fileURLToPath(new URL('../docs', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

/** `base` is the folder GitHub Pages serves a repository from. A custom domain has none. */
export async function startServer({ port = 0, base = '/', files = {} } = {}) {
  const google = fakeGoogle();
  google.setup();
  /** Tests put a function here to break the connection in a certain way. */
  const control = { intercept: null, posts: 0 };

  const server = createServer(async (request, response) => {
    let path = new URL(request.url, 'http://localhost').pathname;
    if (request.method === 'POST' && path === `${base}test-endpoint`) {
      let body = '';
      for await (const part of request) body += part;
      control.posts++;
      const answer = () => google.post(body);
      if (control.intercept) return control.intercept({ response, answer });
      return response.end(answer());
    }
    if (!path.startsWith(base)) return response.writeHead(404).end();
    path = path.slice(base.length - 1);
    if (path.endsWith('/')) path += 'index.html';
    try {
      const body =
        files[path] ??
        (path === '/config.js' ? `export const ENDPOINT = '${base}test-endpoint';` : await readFile(join(root, normalize(path))));
      response.writeHead(200, { 'Content-Type': types[extname(path)] ?? 'text/plain', 'Cache-Control': 'no-store' }).end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  return { url: `http://localhost:${server.address().port}${base}`, google, control, close: () => server.close() };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { url } = await startServer({ port: 8080 });
  console.log(`Open ${url}\nAnswers go to a pretend Sheet and are gone when you stop this.`);
}

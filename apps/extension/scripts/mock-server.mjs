import process from 'node:process';
import console from 'node:console';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
export function mockServer() {
  return createServer((req, res) => {
    // Deliberately no CORS headers: extension host permissions must permit this.
    if (req.url !== '/echo') {
      res.writeHead(404).end();
      return;
    }
    const role = { 'Bearer synthetic-admin': 'admin', 'Bearer synthetic-customer': 'customer' }[
      req.headers.authorization
    ];
    res.writeHead(role ? 200 : 401, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        role: role ?? null,
        authorization: req.headers.authorization,
        custom: req.headers['x-callio-spike'],
        pre: req.headers['x-callio-script'],
      }),
    );
  });
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  mockServer().listen(4317, '127.0.0.1', () =>
    console.log('Synthetic echo endpoint: http://127.0.0.1:4317/echo'),
  );
}

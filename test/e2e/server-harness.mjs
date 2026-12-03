import http from 'node:http';
import { createAppServer } from '../../server.mjs';

/**
 * Wraps `createAppServer()` on `127.0.0.1:<port>` with:
 * 1. `Cross-Origin-Opener-Policy: same-origin`
 * 2. `Cross-Origin-Embedder-Policy: credentialless`
 * 3. Optional `DDX_FORCE_NO_CLOUD` (default `'1'`) override of `GET /api/catalog` -> `engine.liveJevReady = false`
 *    so local `.env` does not mask pure in-browser OpenJev E2E testing.
 */
export async function startLocalServer({
  port = Number(process.env.DDX_PORT || 0),
  forceNoCloud = process.env.DDX_FORCE_NO_CLOUD !== '0'
} = {}) {
  const innerServer = createAppServer();
  await new Promise((resolve, reject) => {
    innerServer.once('error', reject);
    innerServer.listen(0, '127.0.0.1', resolve);
  });
  const innerAddr = innerServer.address();
  const innerPort = innerAddr.port;

  let forceNoCloudFlag = Boolean(forceNoCloud);

  const outerServer = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${innerPort}`);
    const isCatalog = req.method === 'GET' && reqUrl.pathname === '/api/catalog';

    const proxyReq = http.request(
      {
        hostname: '127.0.0.1',
        port: innerPort,
        path: req.url || '/',
        method: req.method,
        headers: {
          ...req.headers,
          host: req.headers.host || `127.0.0.1:${innerPort}`
        }
      },
      (proxyRes) => {
        const headers = { ...proxyRes.headers };
        headers['cross-origin-opener-policy'] = 'same-origin';
        headers['cross-origin-embedder-policy'] = 'credentialless';

        if (isCatalog && forceNoCloudFlag && proxyRes.statusCode === 200) {
          const chunks = [];
          proxyRes.on('data', (c) => chunks.push(c));
          proxyRes.on('end', () => {
            try {
              const raw = Buffer.concat(chunks).toString('utf8');
              const parsed = JSON.parse(raw);
              if (parsed && typeof parsed === 'object') {
                parsed.engine = {
                  ...(parsed.engine || {}),
                  liveJevReady: false
                };
              }
              const body = Buffer.from(JSON.stringify(parsed), 'utf8');
              delete headers['content-length'];
              delete headers['transfer-encoding'];
              headers['content-type'] = 'application/json; charset=utf-8';
              headers['content-length'] = String(body.length);
              res.writeHead(200, headers);
              res.end(body);
            } catch {
              res.writeHead(proxyRes.statusCode || 500, headers);
              res.end(Buffer.concat(chunks));
            }
          });
          return;
        }

        res.writeHead(proxyRes.statusCode || 200, headers);
        proxyRes.pipe(res);
      }
    );

    proxyReq.on('error', (err) => {
      if (!res.headersSent) {
        res.writeHead(502, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cross-Origin-Opener-Policy': 'same-origin',
          'Cross-Origin-Embedder-Policy': 'credentialless'
        });
      }
      res.end(JSON.stringify({ error: `Harness proxy error: ${err.message}` }));
    });

    req.pipe(proxyReq);
  });

  await new Promise((resolve, reject) => {
    outerServer.once('error', reject);
    outerServer.listen(port, '127.0.0.1', resolve);
  });

  const addr = outerServer.address();
  const baseUrl = `http://127.0.0.1:${addr.port}/`;

  return {
    baseUrl,
    port: addr.port,
    setForceNoCloud(val) {
      forceNoCloudFlag = Boolean(val);
    },
    async close() {
      await Promise.all([
        new Promise((resolve) => outerServer.close(() => resolve())),
        new Promise((resolve) => innerServer.close(() => resolve()))
      ]);
    }
  };
}

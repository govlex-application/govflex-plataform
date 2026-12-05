// R² Solutions Group – Tech & Consulting
// Servidor local: entrega o front e passa /api para o mesmo handler da Lambda.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { handler } from '../backend/src/handler.mjs';

const RAIZ = new URL('../frontend', import.meta.url).pathname;
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const porta = Number(process.env.PORT || 5173);

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${porta}`);
  if (url.pathname.startsWith('/api/')) {
    let body = '';
    for await (const parte of req) body += parte;
    const r = await handler({
      rawPath: url.pathname,
      requestContext: { http: { method: req.method } },
      queryStringParameters: Object.fromEntries(url.searchParams),
      body
    });
    res.writeHead(r.statusCode, r.headers);
    return res.end(r.body);
  }
  const arquivo = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  try {
    const conteudo = await readFile(join(RAIZ, arquivo));
    res.writeHead(200, { 'content-type': TIPOS[extname(arquivo)] || 'application/octet-stream' });
    res.end(conteudo);
  } catch {
    res.writeHead(404);
    res.end('não encontrado');
  }
}).listen(porta, () => console.log(`GovFlex local em http://localhost:${porta}`));

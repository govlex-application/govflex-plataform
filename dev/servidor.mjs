import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
process.env.DEMO_MODE ??= "true";
const { handler } = await import("../backend/src/handler.mjs");
const RAIZ = resolve(new URL("../frontend", import.meta.url).pathname);
const TIPOS = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};
const porta = Number(process.env.PORT || 5173);
createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://localhost:${porta}`);
    if (url.pathname.startsWith("/api/")) {
      let body = "",
        size = 0;
      for await (const part of req) {
        size += part.length;
        if (size > 3000000) {
          res.writeHead(413);
          res.end("Arquivo maior que o limite.");
          return;
        }
        body += part;
      }
      const r = await handler({
        rawPath: url.pathname,
        headers: req.headers,
        requestContext: { http: { method: req.method } },
        queryStringParameters: Object.fromEntries(url.searchParams),
        body,
      });
      res.writeHead(r.statusCode, {
        ...r.headers,
        ...(r.cookies ? { "set-cookie": r.cookies } : {}),
      });
      return res.end(r.body);
    }
    const file = resolve(
      RAIZ,
      "." +
        decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname),
    );
    if (!file.startsWith(RAIZ + sep) || !TIPOS[extname(file)]) {
      res.writeHead(404);
      return res.end("Arquivo não encontrado.");
    }
    const content = await readFile(file);
    res.writeHead(200, {
      "content-type": TIPOS[extname(file)],
      "x-content-type-options": "nosniff",
      "content-security-policy":
        "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    });
    res.end(content);
  } catch {
    res.writeHead(404);
    res.end("Arquivo não encontrado.");
  }
}).listen(porta, "127.0.0.1", () =>
  console.log(`GovFlex: http://localhost:${porta}`),
);

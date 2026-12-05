import {
  autenticar,
  iniciarDemo,
  perfis,
  modoDemo,
  checarOrigem,
  erro,
} from "./auth.mjs";
import { disco, s3 } from "./repositorio.mjs";
import { operar, carregarExemplo } from "./workspace.mjs";
import { handler as demoHandler } from "./demo.mjs";

let repo;
export function configurarRepositorio(value) {
  repo = value;
}
const resposta = (statusCode, data, cookies) => ({
  statusCode,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "same-origin",
  },
  ...(cookies ? { cookies } : {}),
  body: JSON.stringify(data),
});
const limits = new Map();
function limitar(user, expensive) {
  const key = user.organizacao + ":" + user.id;
  const slot = Math.floor(Date.now() / 60000);
  const entry = limits.get(key) || { slot, count: 0 };
  if (entry.slot !== slot) Object.assign(entry, { slot, count: 0 });
  entry.count += expensive ? 10 : 1;
  limits.set(key, entry);
  if (limits.size > 5000) limits.clear();
  if (entry.count > 100)
    throw erro(
      429,
      "Limite de operações por minuto. Aguarde antes de tentar novamente.",
    );
}
export async function handler(input) {
  const event = {
    ...input,
    headers: Object.fromEntries(
      Object.entries(input.headers || {}).map(([k, v]) => [k.toLowerCase(), v]),
    ),
  };
  const method = event.requestContext?.http?.method || "GET";
  const path = (event.rawPath || "").replace(/\/+$/, "");
  try {
    if (!["GET", "POST"].includes(method))
      throw erro(405, "Método não permitido.");
    if (method === "POST") checarOrigem(event);
    let body = {};
    if (event.body) {
      if (event.body.length > 3000000)
        throw erro(413, "Requisição maior que o limite de upload.");
      try {
        body = JSON.parse(
          event.isBase64Encoded
            ? Buffer.from(event.body, "base64").toString("utf8")
            : event.body,
        );
      } catch {
        throw erro(400, "Envie um JSON válido.");
      }
      if (!body || Array.isArray(body) || typeof body !== "object")
        throw erro(400, "Corpo inválido.");
    }
    if (path === "/api/config" && method === "GET")
      return resposta(200, {
        demo: modoDemo(),
        perfis: modoDemo() ? perfis : [],
        iaSimulada: modoDemo() && process.env.IA_SIMULADA === "true",
        limites: { arquivoMB: 2, paginas: 80, caracteres: 100000 },
      });
    if (path === "/api/sessao" && method === "POST") {
      const token = iniciarDemo(body.perfil);
      const secure =
        event.headers["x-forwarded-proto"] === "https" ||
        Boolean(event.requestContext?.domainName);
      return resposta(200, { ok: true }, [
        `govflex_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=14400${secure ? "; Secure" : ""}`,
      ]);
    }
    const user = await autenticar(event);
    limitar(user, path.endsWith("/comparar") || path === "/api/consultar");
    if (path === "/api/eu" && method === "GET") return resposta(200, user);
    if (path.startsWith("/api/demo/")) {
      if (!modoDemo()) throw erro(404, "Demonstração desativada.");
      // Demo identity also comes from the session. Restrict legacy raw sources to known evidence.
      const query = {
        ...(event.queryStringParameters || {}),
        usuarioId: user.id,
      };
      if (path.endsWith("/fonte")) {
        const { consultarContrato } = await import("./camada.mjs");
        const { fontesEmMemoria } = await import("./fontes.mjs");
        const fontes = fontesEmMemoria(
          new URL("../../fontes", import.meta.url).pathname,
        );
        const r = await consultarContrato({
          fontes,
          usuarioId: user.id,
          contratoId: "CTR-2026-0147",
        });
        if (!r.evidencias.some((e) => e.chave === query.chave))
          throw erro(403, "Fonte fora do contexto autorizado.");
      }
      if (
        path.endsWith("/trilha") &&
        !user.carteiras.includes("Fornecedores TI")
      )
        throw erro(403, "Sem acesso à trilha desta carteira.");
      if (method === "POST" && !["revisor", "aprovador"].includes(user.papel))
        throw erro(403, "Perfil sem permissão para alterar a demonstração.");
      return demoHandler({
        ...event,
        rawPath: path.replace("/api/demo/", "/api/"),
        queryStringParameters: query,
        body: JSON.stringify({ ...body, usuarioId: user.id }),
        isBase64Encoded: false,
      });
    }
    repo ||= process.env.FONTES_BUCKET
      ? await s3(process.env.FONTES_BUCKET)
      : disco(
          process.env.DATA_DIR ||
            new URL("../../.data", import.meta.url).pathname,
        );
    if (path === "/api/exemplo" && method === "POST")
      return resposta(201, await carregarExemplo(repo, user));
    if (path === "/api/contratos" && method === "GET")
      return resposta(
        200,
        await operar({ repo, user, acao: "listar", body: {} }),
      );
    if (path === "/api/documento" && method === "GET")
      return resposta(
        200,
        await operar({
          repo,
          user,
          acao: "documento",
          body: event.queryStringParameters || {},
        }),
      );
    if (
      method === "POST" &&
      /^\/api\/(criar|anexar|politica|comparar|revisar|solicitar|aprovar|revogar|encaminhar|consultar)$/.test(
        path,
      )
    ) {
      return resposta(
        200,
        await operar({ repo, user, acao: path.split("/").at(-1), body }),
      );
    }
    throw erro(404, "Rota não encontrada.");
  } catch (e) {
    if (!e.status) console.error("govflex_request_failed", e.name);
    return resposta(e.status || 500, {
      erro: e.status
        ? e.message
        : "Não foi possível concluir a operação. Tente novamente.",
    });
  }
}

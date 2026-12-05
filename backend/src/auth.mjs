import { randomBytes, createHmac, timingSafeEqual } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";

const secret =
  process.env.DEMO_SESSION_SECRET || randomBytes(32).toString("hex");
const sign = (s) => createHmac("sha256", secret).update(s).digest("base64url");
const demo = () => process.env.DEMO_MODE === "true";
let jwks;
export const perfis = [
  {
    id: "ana.souza",
    nome: "Ana Souza",
    organizacao: "nimbus",
    carteiras: ["Fornecedores TI", "Logística"],
    papel: "revisor",
    limite: 0,
  },
  {
    id: "marina.castro",
    nome: "Marina Castro",
    organizacao: "nimbus",
    carteiras: ["Fornecedores TI", "Agências", "Logística"],
    papel: "aprovador",
    limite: 2000000,
  },
  {
    id: "joao.prado",
    nome: "João Prado",
    organizacao: "nimbus",
    carteiras: ["Fornecedores TI", "Logística"],
    papel: "solicitante",
    limite: 0,
  },
  {
    id: "carla.mendes",
    nome: "Carla Mendes",
    organizacao: "nimbus",
    carteiras: ["Agências"],
    papel: "solicitante",
    limite: 0,
  },
  {
    id: "bruno.lima",
    nome: "Bruno Lima",
    organizacao: "nimbus",
    carteiras: ["Fornecedores TI", "Agências", "Logística"],
    papel: "revisor",
    limite: 0,
  },
];
export function erro(status, message) {
  return Object.assign(new Error(message), { status });
}
export function iniciarDemo(id) {
  if (!demo()) throw erro(404, "Modo de demonstração desativado.");
  if (!perfis.some((p) => p.id === id)) throw erro(400, "Perfil inválido.");
  const payload = Buffer.from(
    JSON.stringify({ id, exp: Date.now() + 4 * 3600000 }),
  ).toString("base64url");
  return `${payload}.${sign(payload)}`;
}
export async function autenticar(event) {
  if (demo()) {
    const cookie = [...(event.cookies || []), event.headers?.cookie || ""].join(
      ";",
    );
    const token = cookie.match(/(?:^|;\s*)govflex_session=([^;]+)/)?.[1];
    const [payload, sig] = (token || "").split(".");
    if (!payload || !sig) throw erro(401, "Escolha um perfil de demonstração.");
    const expected = sign(payload);
    if (
      !/^[A-Za-z0-9_-]{43}$/.test(sig) ||
      sig.length !== expected.length ||
      !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
    )
      throw erro(401, "Sessão inválida.");
    let value;
    try {
      value = JSON.parse(Buffer.from(payload, "base64url"));
    } catch {
      throw erro(401, "Sessão inválida.");
    }
    if (value.exp < Date.now()) throw erro(401, "Sessão expirada.");
    const user = perfis.find((p) => p.id === value.id);
    if (!user) throw erro(401, "Perfil não encontrado.");
    return { ...user, simulado: true };
  }
  if (
    !process.env.AUTH_ISSUER ||
    !process.env.AUTH_AUDIENCE ||
    !process.env.AUTH_JWKS_URL ||
    !process.env.AUTH_PROFILES_JSON
  ) {
    throw erro(
      503,
      "Autenticação corporativa não configurada. Dados reais indisponíveis.",
    );
  }
  const token = event.headers?.authorization?.replace(/^Bearer\s+/i, "");
  if (!token) throw erro(401, "Autenticação necessária.");
  try {
    const jwksUrl = new URL(process.env.AUTH_JWKS_URL);
    if (jwksUrl.protocol !== "https:") throw new Error("jwks_requires_https");
    jwks ||= createRemoteJWKSet(jwksUrl);
    const { payload } = await jwtVerify(token, jwks, {
      issuer: process.env.AUTH_ISSUER,
      audience: process.env.AUTH_AUDIENCE,
      algorithms: ["RS256", "ES256"],
    });
    const profile = JSON.parse(process.env.AUTH_PROFILES_JSON)[payload.sub];
    if (
      !profile ||
      !profile.id ||
      !profile.organizacao ||
      !Array.isArray(profile.carteiras)
    )
      throw new Error("profile");
    return { ...profile, simulado: false };
  } catch {
    throw erro(401, "Identidade não autorizada.");
  }
}
export function checarOrigem(event) {
  // Custom header + no CORS: browser forms and cross-origin simple requests cannot mutate state.
  if (
    event.headers?.["x-govflex-request"] !== "1" ||
    event.headers?.["sec-fetch-site"] === "cross-site"
  )
    throw erro(403, "Origem da operação não permitida.");
}
export const modoDemo = demo;

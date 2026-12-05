import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { erro } from "./auth.mjs";

export const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const empty = () => ({ revisao: 0, contratos: [], eventos: [] });
// One aggregate per organization; all updates use optimistic concurrency. Files are immutable records.
export function memoria() {
  const items = new Map();
  return {
    async ler(org) {
      return structuredClone(items.get(org) || empty());
    },
    async salvar(org, state, expected) {
      if ((items.get(org)?.revisao || 0) !== expected)
        throw erro(
          409,
          "Dados alterados por outra operação. Atualize e tente novamente.",
        );
      items.set(org, structuredClone({ ...state, revisao: expected + 1 }));
    },
  };
}
export function disco(dir) {
  const locks = new Set();
  const path = (org) => `${dir}/${hash(org)}.json`;
  const repo = {
    async ler(org) {
      try {
        return JSON.parse(await readFile(path(org), "utf8"));
      } catch (e) {
        if (e.code === "ENOENT") return empty();
        throw e;
      }
    },
    async salvar(org, state, expected) {
      if (locks.has(org)) throw erro(409, "Outra operação em andamento.");
      locks.add(org);
      try {
        if ((await repo.ler(org)).revisao !== expected)
          throw erro(409, "Dados alterados. Atualize e tente novamente.");
        await mkdir(dir, { recursive: true, mode: 0o700 });
        const temp = `${path(org)}.${randomUUID()}.tmp`;
        await writeFile(
          temp,
          JSON.stringify({ ...state, revisao: expected + 1 }),
          { mode: 0o600 },
        );
        await rename(temp, path(org));
      } finally {
        locks.delete(org);
      }
    },
  };
  return repo;
}
export async function s3(bucket) {
  const { S3Client, GetObjectCommand, PutObjectCommand } =
    await import("@aws-sdk/client-s3");
  const client = new S3Client({});
  const etags = new Map();
  return {
    async ler(org) {
      try {
        const r = await client.send(
          new GetObjectCommand({
            Bucket: bucket,
            Key: `workspace/${hash(org)}.json`,
          }),
        );
        const value = JSON.parse(await r.Body.transformToString());
        etags.set(`${org}:${value.revisao}`, r.ETag);
        return value;
      } catch (e) {
        if (e.name === "NoSuchKey") return empty();
        throw e;
      }
    },
    async salvar(org, state, expected) {
      try {
        const etag = etags.get(`${org}:${expected}`);
        if (expected && !etag) throw erro(409, "Estado desatualizado.");
        await client.send(
          new PutObjectCommand({
            Bucket: bucket,
            Key: `workspace/${hash(org)}.json`,
            Body: JSON.stringify({ ...state, revisao: expected + 1 }),
            ContentType: "application/json",
            ServerSideEncryption: "AES256",
            ...(expected ? { IfMatch: etag } : { IfNoneMatch: "*" }),
          }),
        );
      } catch (e) {
        if (
          ["PreconditionFailed", "ConditionalRequestConflict"].includes(e.name)
        )
          throw erro(409, "Dados alterados. Atualize e tente novamente.");
        throw e;
      }
    },
  };
}

import { Worker } from "node:worker_threads";
import { erro } from "./auth.mjs";
import { hash } from "./repositorio.mjs";
export const LIMITE_ARQUIVO = 2 * 1024 * 1024;
const MAX_TEXT = 100000;
export async function extrairLocal({ nome, base64 }) {
  if (
    typeof nome !== "string" ||
    nome.length > 180 ||
    typeof base64 !== "string" ||
    base64.length > Math.ceil(LIMITE_ARQUIVO / 3) * 4 + 4 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(base64)
  )
    throw erro(400, "Arquivo inválido ou maior que 2 MB.");
  const bytes = Buffer.from(base64, "base64");
  if (!bytes.length || bytes.length > LIMITE_ARQUIVO)
    throw erro(400, "Arquivo vazio ou maior que 2 MB.");
  const ext = nome.toLowerCase().split(".").pop();
  let text = "",
    segmentos = [],
    parser,
    docxDetalhes = null;
  try {
    if (ext === "pdf") {
      if (!bytes.subarray(0, 5).equals(Buffer.from("%PDF-")))
        throw erro(400, "Conteúdo não é um PDF.");
      // Text extraction needs matrix math, but does not render to native canvas.
      const { default: DOMMatrix } = await import("@thednp/dommatrix");
      globalThis.DOMMatrix ||= DOMMatrix;
      const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
      const task = getDocument({
        data: new Uint8Array(bytes),
        isEvalSupported: false,
        useSystemFonts: true,
      });
      const doc = await task.promise;
      try {
        if (doc.numPages > 80) throw erro(400, "Limite de 80 páginas.");
        for (let page = 1; page <= doc.numPages; page++) {
          const p = await doc.getPage(page);
          const c = await p.getTextContent();
          const trecho = c.items
            .map((i) => i.str + (i.hasEOL ? "\n" : " "))
            .join("");
          segmentos.push({ local: `Página ${page}`, texto: trecho });
          text += trecho + "\n";
          if (text.length > MAX_TEXT)
            throw erro(400, "Limite de 100 mil caracteres extraídos.");
        }
      } finally {
        await task.destroy();
      }
      parser = "pdfjs";
    } else if (ext === "docx") {
      if (bytes.readUInt16LE(0) !== 0x4b50)
        throw erro(400, "Conteúdo não é um DOCX.");
      // Bound expanded ZIP size before handing the archive to the parser.
      const { default: JSZip } = await import("jszip");
      const zip = await JSZip.loadAsync(bytes);
      const entries = Object.values(zip.files);
      if (
        !zip.file("word/document.xml") ||
        entries.length > 1000 ||
        entries.reduce((n, f) => n + (f._data?.uncompressedSize || 0), 0) >
          10 * 1024 * 1024
      )
        throw erro(400, "DOCX inválido ou descompactação excede o limite.");
      const docXml = await zip.file("word/document.xml").async("string");
      const commentsFile = zip.file("word/comments.xml");
      const commentsXml = commentsFile ? await commentsFile.async("string") : "";
      const insercoesControladas = (docXml.match(/<w:ins(?:\s|>)/g) || []).length;
      const exclusoesControladas = (docXml.match(/<w:del(?:\s|>)/g) || []).length;
      const tabelas = (docXml.match(/<w:tbl(?:\s|>)/g) || []).length;
      const comentarios = (commentsXml.match(/<w:comment(?:\s|>)/g) || []).length;
      docxDetalhes = {
        insercoesControladas,
        exclusoesControladas,
        tabelas,
        comentarios,
      };
      const { default: mammoth } = await import("mammoth");
      const r = await mammoth.extractRawText({ buffer: bytes });
      text = r.value;
      parser = "mammoth";
    } else if (["txt", "md"].includes(ext)) {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      if (text.includes("\0") || bytes.subarray(0, 4).toString() === "%PDF")
        throw erro(400, "Conteúdo não é texto.");
      parser = "utf8";
    } else throw erro(400, "Use PDF com texto, DOCX, TXT ou Markdown.");
  } catch (e) {
    if (e.status) throw e;
    throw erro(
      422,
      "Não foi possível extrair o documento. Verifique se está íntegro e sem senha.",
    );
  }
  if (text.length > MAX_TEXT)
    throw erro(400, "Limite de 100 mil caracteres extraídos.");
  if (!segmentos.length)
    segmentos = text
      .split(/\n\s*\n/)
      .map((t, i) => ({ local: `Parágrafo ${i + 1}`, texto: t }));
  const incompleta =
    text.trim().length < 40 ||
    segmentos.some((s) => s.texto.trim().length < 10);
  return {
    nome: nome.replace(/[/\\\x00-\x1f]/g, "_"),
    base64,
    hash: hash(bytes),
    texto: text,
    segmentos,
    extracao: {
      parser,
      status: incompleta ? "incompleta" : "concluida",
      ...(docxDetalhes ? { docxDetalhes } : {}),
      avisos: [
        ...(incompleta
          ? [
              "Extração insuficiente em uma ou mais páginas. Revisão do original obrigatória; aprovação bloqueada.",
            ]
          : []),
        ...(ext === "docx"
          ? [
              "Comentários, tabelas e alterações controladas exigem conferência no original.",
              ...(docxDetalhes &&
              (docxDetalhes.insercoesControladas ||
                docxDetalhes.exclusoesControladas ||
                docxDetalhes.tabelas ||
                docxDetalhes.comentarios)
                ? [
                    `Detectados no DOCX: ${[
                      docxDetalhes.insercoesControladas &&
                        `${docxDetalhes.insercoesControladas} inserção(ões) controlada(s)`,
                      docxDetalhes.exclusoesControladas &&
                        `${docxDetalhes.exclusoesControladas} exclusão(ões) controlada(s)`,
                      docxDetalhes.comentarios &&
                        `${docxDetalhes.comentarios} comentário(s)`,
                      docxDetalhes.tabelas &&
                        `${docxDetalhes.tabelas} tabela(s)`,
                    ]
                      .filter(Boolean)
                      .join(", ")}.`,
                  ]
                : []),
            ]
          : []),
      ],
    },
  };
}
const norm = (t) => t.normalize("NFKC").replace(/\s+/g, " ").trim();
function blocos(v) {
  const text = v.texto.replace(/\r/g, "");
  const parts = text
    .split(/(?=^\s*(?:#{1,4}\s*)?(?:Cl[áa]usula\s+\d+|\d+[.)]\s+))/gim)
    .filter((s) => s.trim());
  const list =
    parts.length > 1 ? parts : text.split(/\n\s*\n/).filter((s) => s.trim());
  return list.slice(0, 500).map((s, i) => {
    const heading = s.trim().split("\n")[0];
    const title = heading
      .replace(/^#+\s*/, "")
      .replace(/^Cl[áa]usula\s+\d+[ªº.]?\s*[-–—:]?\s*/i, "")
      .replace(/^\d+[.)]\s*/, "");
    const local =
      v.segmentos.find((p) => p.texto.includes(s.trim().slice(0, 40)))?.local ||
      `Bloco ${i + 1}`;
    return {
      texto: s.trim(),
      normal: norm(s),
      titulo: norm(title).toLowerCase(),
      local,
      corpo: norm(s.split("\n").slice(1).join("\n")),
    };
  });
}
export function diffPalavras(antesTexto = "", depoisTexto = "") {
  const a = String(antesTexto).match(/\S+|\s+/g) || [];
  const b = String(depoisTexto).match(/\S+|\s+/g) || [];
  if (!a.length && !b.length) return [];
  if (a.length > 260 || b.length > 260) {
    return [
      ...(antesTexto ? [{ tipo: "removido", texto: antesTexto }] : []),
      ...(depoisTexto ? [{ tipo: "incluido", texto: depoisTexto }] : []),
    ];
  }
  const n = a.length,
    m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] =
        a[i] === b[j]
          ? dp[i + 1][j + 1] + 1
          : dp[i + 1][j] >= dp[i][j + 1]
            ? dp[i + 1][j]
            : dp[i][j + 1];
    }
  }
  const tokens = [];
  let i = 0,
    j = 0;
  const push = (tipo, texto) => {
    const prev = tokens.at(-1);
    if (prev && prev.tipo === tipo) prev.texto += texto;
    else tokens.push({ tipo, texto });
  };
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      push("igual", a[i]);
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      push("removido", a[i]);
      i++;
    } else {
      push("incluido", b[j]);
      j++;
    }
  }
  while (i < n) push("removido", a[i++]);
  while (j < m) push("incluido", b[j++]);
  return tokens;
}
export function comparar(antes, depois) {
  const a = blocos(antes),
    b = blocos(depois),
    used = new Set(),
    changes = [];
  for (const next of b) {
    let i = a.findIndex((old, j) => !used.has(j) && old.normal === next.normal);
    if (i >= 0) {
      used.add(i);
      continue;
    }
    i = a.findIndex(
      (old, j) => !used.has(j) && old.titulo === next.titulo && next.titulo,
    );
    if (i < 0 && next.corpo)
      i = a.findIndex((old, j) => !used.has(j) && old.corpo === next.corpo);
    if (i >= 0) {
      used.add(i);
      changes.push({
        tipo:
          a[i].corpo &&
          a[i].corpo === next.corpo &&
          /^(?:#+\s*)?(?:Cl[áa]usula\s+\d+|\d+[.)])/i.test(a[i].texto)
            ? "renumeracao"
            : "alteracao",
        antes: a[i],
        depois: next,
      });
    } else
      changes.push({
        tipo: "inclusao",
        antes: null,
        depois: next,
        conferirCorrespondencia: true,
      });
  }
  a.forEach((old, j) => {
    if (!used.has(j))
      changes.push({
        tipo: "remocao",
        antes: old,
        depois: null,
        conferirCorrespondencia: true,
      });
  });
  // Even normalized-only changes invalidate approval of the exact file.
  if (!changes.length && antes.hash !== depois.hash)
    changes.push({
      tipo: "apresentacao",
      antes: { texto: "Arquivo de referência", local: "Documento" },
      depois: {
        texto:
          "Bytes diferentes; confira apresentação e metadados nos originais.",
        local: "Documento",
      },
    });
  return changes.map((c, i) => ({
    id: `D${i + 1}`,
    ...c,
    ...(c.antes?.texto && c.depois?.texto
      ? { redline: diffPalavras(c.antes.texto, c.depois.texto) }
      : {}),
    decisao: null,
    comentario: "",
    responsavel: null,
  }));
}

// Parsing runs outside the request thread, with bounded heap and elapsed time.
export async function extrair(input) {
  if (typeof input.base64 !== "string" || input.base64.length > 2800000)
    throw erro(400, "Arquivo maior que 2 MB.");
  return new Promise((resolve, reject) => {
    const worker = new Worker(
      new URL("./extracao-worker.mjs", import.meta.url),
      {
        workerData: input,
        resourceLimits: { maxOldGenerationSizeMb: 192 },
        execArgv: [],
      },
    );
    const timeout = setTimeout(() => {
      worker.terminate();
      reject(
        erro(422, "O processamento excedeu 20 segundos. Use um arquivo menor."),
      );
    }, 20000);
    worker.once("message", (message) => {
      clearTimeout(timeout);
      if (message.error) reject(erro(message.status || 422, message.error));
      else resolve(message.result);
    });
    worker.once("error", () => {
      clearTimeout(timeout);
      reject(
        erro(422, "Não foi possível processar o arquivo dentro dos limites."),
      );
    });
    worker.once("exit", (code) => {
      clearTimeout(timeout);
      if (code)
        reject(erro(422, "O processamento do documento foi interrompido."));
    });
  });
}

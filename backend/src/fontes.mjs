// R² Solutions Group – Tech & Consulting
// Acesso às fontes. Na AWS lê do S3 versionado; local e nos testes usa memória.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

export const CHAVE_REGISTRO = (id) => `sistema-contratos/${id}.json`;
export const PREFIXO_CENARIO = (n) => `cenarios/${n}/`;

export const ORIGENS = {
  'sistema-contratos/': 'Sistema de contratos (simulado)',
  'drive/': 'Google Drive (simulado)',
  'email/': 'E-mail corporativo (export simulado)',
  'slack/': 'Slack (export simulado)',
  'politicas/': 'Política interna (simulada)',
  'acesso/': 'Cadastro de acesso (simulado)',
  'aprovacoes/juridico/': 'Fluxo de aprovações do sistema de contratos (simulado)',
  'aprovacoes/negocio/': 'Sistema de compras (simulado)',
  'contraparte/': 'E-mail da contraparte (simulado)',
  'poderes/': 'Documentos societários (simulados)'
};

export function origemDe(chave) {
  const prefixo = Object.keys(ORIGENS).find((p) => chave.startsWith(p));
  return prefixo ? ORIGENS[prefixo] : 'Desconhecida';
}

function listarArquivos(dir) {
  return readdirSync(dir).flatMap((nome) => {
    const caminho = join(dir, nome);
    return statSync(caminho).isDirectory() ? listarArquivos(caminho) : [caminho];
  });
}

// cada escrita gera uma "versão" nova, igual ao S3 versionado
export function fontesEmMemoria(dirBase, cenarioInicial = 1) {
  const objetos = new Map();
  let contador = 0;
  const gravar = (chave, conteudo) => {
    contador += 1;
    objetos.set(chave, {
      conteudo,
      versaoObjeto: `mem-${contador}`,
      gravadoEm: new Date(Date.UTC(2026, 11, 5, 12, 0, contador)).toISOString()
    });
  };
  for (const arq of listarArquivos(dirBase)) {
    gravar(relative(dirBase, arq).split('\\').join('/'), readFileSync(arq, 'utf8'));
  }
  const prefixo = PREFIXO_CENARIO(cenarioInicial);
  for (const chave of [...objetos.keys()].filter((k) => k.startsWith(prefixo))) {
    gravar(chave.slice(prefixo.length), objetos.get(chave).conteudo);
  }

  return {
    async ler(chave) {
      const obj = objetos.get(chave);
      if (!obj) return null;
      return { chave, conteudo: obj.conteudo, versaoObjeto: obj.versaoObjeto, gravadoEm: obj.gravadoEm };
    },
    async listar(prefixo) {
      return [...objetos.keys()].filter((k) => k.startsWith(prefixo)).sort();
    },
    async escrever(chave, conteudo) {
      gravar(chave, conteudo);
      return { chave, versaoObjeto: objetos.get(chave).versaoObjeto };
    }
  };
}

export async function fontesS3(bucket) {
  const { S3Client, GetObjectCommand, ListObjectsV2Command, PutObjectCommand } = await import('@aws-sdk/client-s3');
  const s3 = new S3Client({});
  return {
    async ler(chave) {
      try {
        const r = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: chave }));
        return {
          chave,
          conteudo: await r.Body.transformToString('utf-8'),
          versaoObjeto: r.VersionId || null,
          gravadoEm: r.LastModified ? r.LastModified.toISOString() : null
        };
      } catch (erro) {
        if (erro.name === 'NoSuchKey') return null;
        throw erro;
      }
    },
    async listar(prefixo) {
      const keys = []; let token;
      do {
        const r = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefixo, ContinuationToken: token }));
        keys.push(...(r.Contents || []).map(o => o.Key));
        token = r.IsTruncated ? r.NextContinuationToken : undefined;
      } while (token);
      return keys.sort();
    },
    async escrever(chave, conteudo) {
      const r = await s3.send(new PutObjectCommand({
        Bucket: bucket, Key: chave, Body: conteudo, ContentType: 'application/json; charset=utf-8'
      }));
      return { chave, versaoObjeto: r.VersionId || null };
    }
  };
}

// troca de uma vez todas as fontes que variam com o cenário
export async function aplicarCenario(fontes, n) {
  const prefixo = PREFIXO_CENARIO(n);
  const chaves = await fontes.listar(prefixo);
  if (!chaves.length) return false;
  for (const chave of chaves) {
    const obj = await fontes.ler(chave);
    await fontes.escrever(chave.slice(prefixo.length), obj.conteudo);
  }
  return true;
}

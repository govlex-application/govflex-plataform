#!/usr/bin/env bash
# R² Solutions Group – Tech & Consulting
# Sobe a demo na conta AWS da sessão: fontes no S3, API na Lambda, front no S3 + CloudFront.
# Credenciais vêm do ambiente (AWS_*). Pode rodar de novo: atualiza o que já existe.
set -euo pipefail
cd "$(dirname "$0")/.."

REGIAO=${AWS_DEFAULT_REGION:-us-east-1}
CONTA=$(aws sts get-caller-identity --query Account --output text)
# PILHA separa uma publicação da outra na mesma conta: cada pilha tem papel, tabela, buckets, Lambda e link próprios
PILHA=${PILHA:-govflex}
if [ "$PILHA" = "govflex" ]; then
  FONTES=${FONTES_BUCKET:-govflex-fontes-$CONTA}
  FRONT=${FRONT_BUCKET:-govflex-plataform-front-$CONTA}
  TABELA=${TRILHA_TABLE:-govflex-trilha}
  FUNCAO=${FUNCAO:-govflex-api}
  COMENTARIO=govflex-demo
else
  # esse nome cairia no bucket do front da pilha padrão
  if [ "$PILHA" = "govflex-plataform" ]; then
    echo "PILHA=govflex-plataform colide com o bucket da pilha padrão. Use outro nome." >&2
    exit 1
  fi
  FONTES=$PILHA-fontes-$CONTA
  FRONT=$PILHA-front-$CONTA
  TABELA=$PILHA-trilha
  FUNCAO=$PILHA-api
  COMENTARIO=$PILHA-demo
fi
NOME_PAPEL=$PILHA-lambda-role
PAPEL=arn:aws:iam::$CONTA:role/$NOME_PAPEL

# valida a configuração antes de tocar em qualquer recurso publicado
# Deploy is demo by default; corporate identity must be configured separately.
export DEMO_MODE=${DEMO_MODE:-true}
export IA_SIMULADA=${IA_SIMULADA:-false}
if [ "$DEMO_MODE" = "true" ] && [ -z "${DEMO_SESSION_SECRET:-}" ]; then
  echo "Defina DEMO_SESSION_SECRET antes de publicar a demo em várias instâncias." >&2
  exit 1
fi

# pilha nova: cria o que ainda não existe
for B in "$FONTES" "$FRONT"; do
  # só vale bucket desta conta: nome igual em conta de terceiro não serve de origem
  if ! aws s3api head-bucket --bucket "$B" --expected-bucket-owner "$CONTA" >/dev/null 2>&1; then
    echo "> criando bucket $B"
    if [ "$REGIAO" = "us-east-1" ]; then
      aws s3api create-bucket --bucket "$B" >/dev/null
    else
      aws s3api create-bucket --bucket "$B" --create-bucket-configuration "LocationConstraint=$REGIAO" >/dev/null
    fi
    aws s3api put-public-access-block --bucket "$B" --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
  fi
done
# a trilha cita a versão do objeto de cada fonte
aws s3api put-bucket-versioning --bucket "$FONTES" --versioning-configuration Status=Enabled
if ! aws dynamodb describe-table --table-name "$TABELA" >/dev/null 2>&1; then
  echo "> criando tabela $TABELA"
  aws dynamodb create-table --table-name "$TABELA" --billing-mode PAY_PER_REQUEST \
    --attribute-definitions AttributeName=pk,AttributeType=S AttributeName=sk,AttributeType=S \
    --key-schema AttributeName=pk,KeyType=HASH AttributeName=sk,KeyType=RANGE >/dev/null
  aws dynamodb wait table-exists --table-name "$TABELA"
fi
if ! aws iam get-role --role-name "$NOME_PAPEL" >/dev/null 2>&1; then
  echo "> criando papel $NOME_PAPEL"
  aws iam create-role --role-name "$NOME_PAPEL" --assume-role-policy-document \
    '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]}' >/dev/null
  aws iam attach-role-policy --role-name "$NOME_PAPEL" --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
  aws iam put-role-policy --role-name "$NOME_PAPEL" --policy-name runtime --policy-document "{\"Version\":\"2012-10-17\",\"Statement\":[
    {\"Effect\":\"Allow\",\"Action\":[\"s3:GetObject\",\"s3:PutObject\",\"s3:GetObjectVersion\"],\"Resource\":\"arn:aws:s3:::$FONTES/*\"},
    {\"Effect\":\"Allow\",\"Action\":[\"s3:ListBucket\",\"s3:ListBucketVersions\"],\"Resource\":\"arn:aws:s3:::$FONTES\"},
    {\"Effect\":\"Allow\",\"Action\":[\"dynamodb:PutItem\",\"dynamodb:Query\"],\"Resource\":\"arn:aws:dynamodb:$REGIAO:$CONTA:table/$TABELA\"},
    {\"Effect\":\"Allow\",\"Action\":[\"bedrock:InvokeModel\"],\"Resource\":\"*\"}]}"
  # o IAM demora alguns segundos para liberar o papel para a Lambda
  sleep 12
fi

echo "> fontes em s3://$FONTES"
# as fontes que mudam com o cenário ficam em cenarios/N e são copiadas para a chave ativa
aws s3 sync fontes "s3://$FONTES" --only-show-errors
# o cenário 1 só é aplicado na primeira vez: um novo deploy não pode apagar um envio já registrado,
# e quando a minuta publicada mudou: o cadastro ativo antigo teria outro código de integridade
ATIVO=$(aws s3 cp "s3://$FONTES/sistema-contratos/CTR-2026-0147.json" - 2>/dev/null || true)
HASH_V3=$(sha256sum fontes/drive/CTR-2026-0147_v3.md | cut -d' ' -f1)
if [ -z "$ATIVO" ] || ! printf '%s' "$ATIVO" | grep -q "$HASH_V3"; then
  echo "> cenário 1 aplicado (primeira vez ou minuta alterada)"
  aws s3 cp fontes/cenarios/1 "s3://$FONTES/" --recursive --only-show-errors
fi

echo "> lambda $FUNCAO"
mkdir -p .dist/lambda
rm -f .dist/lambda.zip
cp package.json package-lock.json .dist/lambda/
cp -R backend fontes .dist/lambda/
npm ci --omit=dev --prefix .dist/lambda
(cd .dist/lambda && zip -qr ../lambda.zip backend fontes node_modules package.json)
export FONTES_BUCKET="$FONTES" TRILHA_TABLE="$TABELA"
AMBIENTE=$(python3 - <<'PYENV'
import json, os
names = ['FONTES_BUCKET','TRILHA_TABLE','DEMO_MODE','IA_SIMULADA','DEMO_SESSION_SECRET','BEDROCK_MODEL_ID','AUTH_ISSUER','AUTH_AUDIENCE','AUTH_JWKS_URL','AUTH_PROFILES_JSON']
print(json.dumps({'Variables': {key: os.environ[key] for key in names if key in os.environ}}))
PYENV
)
if aws lambda get-function --function-name "$FUNCAO" >/dev/null 2>&1; then
  aws lambda update-function-code --function-name "$FUNCAO" --zip-file fileb://.dist/lambda.zip >/dev/null
  aws lambda wait function-updated --function-name "$FUNCAO"
  aws lambda update-function-configuration --function-name "$FUNCAO" --handler backend/src/handler.handler --environment "$AMBIENTE" --timeout 60 --memory-size 1024 >/dev/null
else
  aws lambda create-function --function-name "$FUNCAO" --runtime nodejs22.x --handler backend/src/handler.handler \
    --role "$PAPEL" --zip-file fileb://.dist/lambda.zip --timeout 60 --memory-size 1024 --environment "$AMBIENTE" >/dev/null
fi
aws lambda wait function-updated --function-name "$FUNCAO"

URL=$(aws lambda get-function-url-config --function-name "$FUNCAO" --query FunctionUrl --output text 2>/dev/null || true)
if [ -z "$URL" ] || [ "$URL" = "None" ]; then
  URL=$(aws lambda create-function-url-config --function-name "$FUNCAO" --auth-type NONE --query FunctionUrl --output text)
  aws lambda add-permission --function-name "$FUNCAO" --statement-id url-publica --action lambda:InvokeFunctionUrl \
    --principal '*' --function-url-auth-type NONE >/dev/null
  aws lambda add-permission --function-name "$FUNCAO" --statement-id url-publica-invoke --action lambda:InvokeFunction \
    --principal '*' --invoked-via-function-url >/dev/null 2>&1 || true
fi
DOMINIO_API=$(echo "$URL" | sed -E 's#https://([^/]+)/?#\1#')

echo "> front em s3://$FRONT"
aws s3 sync frontend "s3://$FRONT" --delete --cache-control "no-cache" --only-show-errors

DIST=$(aws cloudfront list-distributions --query "DistributionList.Items[?Comment=='$COMENTARIO'].Id | [0]" --output text)
if [ "$DIST" = "None" ] || [ -z "$DIST" ]; then
  echo "> criando CloudFront"
  OAI=$(aws cloudfront list-cloud-front-origin-access-identities --query "CloudFrontOriginAccessIdentityList.Items[?Comment=='$PILHA-front'].Id | [0]" --output text)
  if [ "$OAI" = "None" ] || [ -z "$OAI" ]; then
    OAI=$(aws cloudfront create-cloud-front-origin-access-identity --cloud-front-origin-access-identity-config "CallerReference=$PILHA-$(date +%s),Comment=$PILHA-front" --query CloudFrontOriginAccessIdentity.Id --output text)
  fi
  # a identidade recém-criada leva alguns segundos para ser aceita na política do bucket
  POLITICA_OK=
  for _ in 1 2 3 4 5 6; do
    aws s3api put-bucket-policy --bucket "$FRONT" --policy "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Principal\":{\"AWS\":\"arn:aws:iam::cloudfront:user/CloudFront Origin Access Identity $OAI\"},\"Action\":\"s3:GetObject\",\"Resource\":\"arn:aws:s3:::$FRONT/*\"}]}" 2>/dev/null && { POLITICA_OK=1; break; }
    sleep 5
  done
  if [ -z "$POLITICA_OK" ]; then
    echo "Não consegui liberar o bucket $FRONT para o CloudFront. Rode o deploy de novo." >&2
    exit 1
  fi
  cat > .dist/cf.json <<JSON
{
  "CallerReference": "$PILHA-$(date +%s)",
  "Comment": "$COMENTARIO",
  "Enabled": true,
  "DefaultRootObject": "index.html",
  "PriceClass": "PriceClass_100",
  "Origins": { "Quantity": 2, "Items": [
    { "Id": "front", "DomainName": "$FRONT.s3.amazonaws.com",
      "S3OriginConfig": { "OriginAccessIdentity": "origin-access-identity/cloudfront/$OAI" } },
    { "Id": "api", "DomainName": "$DOMINIO_API",
      "CustomOriginConfig": { "HTTPPort": 80, "HTTPSPort": 443, "OriginProtocolPolicy": "https-only",
        "OriginReadTimeout": 60, "OriginSslProtocols": { "Quantity": 1, "Items": ["TLSv1.2"] } } }
  ]},
  "DefaultCacheBehavior": {
    "TargetOriginId": "front", "ViewerProtocolPolicy": "redirect-to-https",
    "CachePolicyId": "4135ea2d-6df8-44a3-9df3-4b5a84be39ad",
    "AllowedMethods": { "Quantity": 2, "Items": ["GET", "HEAD"] }
  },
  "CacheBehaviors": { "Quantity": 1, "Items": [{
    "PathPattern": "/api/*", "TargetOriginId": "api", "ViewerProtocolPolicy": "redirect-to-https",
    "CachePolicyId": "4135ea2d-6df8-44a3-9df3-4b5a84be39ad",
    "OriginRequestPolicyId": "b689b0a8-53d0-40ab-baf2-68738e2966ac",
    "AllowedMethods": { "Quantity": 7, "Items": ["GET", "HEAD", "OPTIONS", "PUT", "PATCH", "POST", "DELETE"],
      "CachedMethods": { "Quantity": 2, "Items": ["GET", "HEAD"] } }
  }]}
}
JSON
  DIST=$(aws cloudfront create-distribution --distribution-config file://.dist/cf.json --query Distribution.Id --output text)
fi
DOMINIO=$(aws cloudfront get-distribution --id "$DIST" --query Distribution.DomainName --output text)
echo "API direta: $URL"
echo "Demo: https://$DOMINIO"

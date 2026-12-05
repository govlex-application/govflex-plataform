#!/usr/bin/env bash
# R² Solutions Group – Tech & Consulting
# Sobe a demo na conta AWS da sessão: fontes no S3, API na Lambda, front no S3 + CloudFront.
# Credenciais vêm do ambiente (AWS_*). Pode rodar de novo: atualiza o que já existe.
set -euo pipefail
cd "$(dirname "$0")/.."

REGIAO=${AWS_DEFAULT_REGION:-us-east-1}
CONTA=$(aws sts get-caller-identity --query Account --output text)
FONTES=${FONTES_BUCKET:-govflex-fontes-$CONTA}
FRONT=${FRONT_BUCKET:-govflex-plataform-front-$CONTA}
TABELA=${TRILHA_TABLE:-govflex-trilha}
FUNCAO=${FUNCAO:-govflex-api}
PAPEL=arn:aws:iam::$CONTA:role/govflex-lambda-role

# valida a configuração antes de tocar em qualquer recurso publicado
# Deploy is demo by default; corporate identity must be configured separately.
export DEMO_MODE=${DEMO_MODE:-true}
export IA_SIMULADA=${IA_SIMULADA:-false}
if [ "$DEMO_MODE" = "true" ] && [ -z "${DEMO_SESSION_SECRET:-}" ]; then
  echo "Defina DEMO_SESSION_SECRET antes de publicar a demo em várias instâncias." >&2
  exit 1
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

DIST=$(aws cloudfront list-distributions --query "DistributionList.Items[?Comment=='govflex-demo'].Id | [0]" --output text)
if [ "$DIST" = "None" ] || [ -z "$DIST" ]; then
  echo "> criando CloudFront"
  OAI=$(aws cloudfront list-cloud-front-origin-access-identities --query 'CloudFrontOriginAccessIdentityList.Items[0].Id' --output text)
  cat > .dist/cf.json <<JSON
{
  "CallerReference": "govflex-$(date +%s)",
  "Comment": "govflex-demo",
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

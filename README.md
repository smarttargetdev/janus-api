# Janus WebAPI

Backend (Hono + TypeScript) rodando em **Cloudflare Workers**, com **D1**
(metadados de dispositivos/comandos) e **R2** (arquivos de áudio, vídeo e
foto). Serve de ponte entre o app Android (Janus Agent) e o frontend React.

## Setup

```bash
npm install

# Cria o banco D1 e cola o database_id retornado em wrangler.toml
npx wrangler d1 create janus-db

# Cria o bucket R2
npx wrangler r2 bucket create janus-recordings

# Aplica o schema
npm run db:migrate:remote   # ou db:migrate:local para dev

# Segredos (NÃO usar os valores placeholder do wrangler.toml em produção)
npx wrangler secret put AGENT_SHARED_KEY
npx wrangler secret put FRONTEND_API_KEY

npm run deploy
```

Para desenvolvimento local: copie `.dev.vars.example` para `.dev.vars` e
rode `npm run dev` (usa `wrangler dev`, com D1/R2 locais).

## Autenticação

Duas chaves compartilhadas simples (ver `source/middleware/auth.ts`):

- **Rotas do agente** (`/api/devices/...`, usadas pelo app Android): exigem
  header `X-Agent-Key: <AGENT_SHARED_KEY>`.
  > O app Android entregue anteriormente **ainda não envia esse header** —
  > é preciso adicionar um `Interceptor` no `RetrofitClient` do app para
  > incluir `X-Agent-Key` antes de usar esta API em produção.
- **Rotas do frontend** (`/api/frontend/...`): exigem
  `Authorization: Bearer <FRONTEND_API_KEY>`.

Isso é um MVP (chave única, sem escopo por dispositivo/usuário) —
suficiente para validar o fluxo, mas vale evoluir para tokens individuais
antes de expor a API com dados reais.

## Contrato da API

### Agente (app Android) — todas exigem `X-Agent-Key`

```
POST /api/devices/register
{ "deviceId": "...", "deviceModel": "...", "appVersion": "..." }
→ { "accepted": true, "pollIntervalSeconds": 15 }
```

```
GET /api/devices/{deviceId}/commands
→ { "commands": [ { "id", "type", "durationSeconds", "camera" } ] }
```
Retorna apenas comandos `pending` e os marca como `dispatched` (não são
reentregues no próximo poll).

```
POST /api/devices/{deviceId}/commands/{commandId}/status
{ "status": "started" | "failed", "message": "opcional" }
```

```
POST /api/devices/{deviceId}/commands/{commandId}/upload?mimeType=...
Multipart: file=<binário>
```
Salva o arquivo no R2 e marca o comando como `completed`.

### Frontend (React) — todas exigem `Authorization: Bearer <FRONTEND_API_KEY>`

```
GET /api/frontend/devices
→ { "devices": [ { "id", "deviceModel", "appVersion", "registeredAt", "lastSeenAt" } ] }
```

```
POST /api/frontend/devices/{deviceId}/commands
{ "type": "AUDIO"|"VIDEO"|"PHOTO", "durationSeconds": 10, "camera": "FRONT"|"BACK" }
→ { "id", "status": "pending" }
```

```
GET /api/frontend/devices/{deviceId}/commands?limit=50
→ { "commands": [ { "id", "deviceId", "type", "durationSeconds", "camera",
                     "status", "message", "mimeType", "createdAt",
                     "dispatchedAt", "startedAt", "completedAt", "hasFile" } ] }
```

```
GET /api/frontend/commands/{commandId}/file
```
Faz streaming do arquivo (áudio/vídeo/foto) com o `Content-Type` correto,
para o frontend tocar/exibir ou baixar diretamente.

## Ciclo de vida de um comando

`pending` → (poll do agente) → `dispatched` → (agente inicia captura) →
`started` → (upload concluído) → `completed`, ou `failed` se o agente
reportar erro.

## Pontos em aberto / próximos passos

- Adicionar o header `X-Agent-Key` no app Android (ver nota acima).
- CORS em `source/index.ts` está liberado para `*`; restrinja ao domínio real
  do frontend (Cloudflare Pages) em produção.
- Sem limpeza automática de comandos antigos travados em `dispatched`/
  `started` (ex.: dispositivo morreu no meio da captura) — considerar um
  Cron Trigger que marque como `failed` comandos parados há muito tempo.
- Sem paginação por cursor no histórico de comandos, apenas `limit`.

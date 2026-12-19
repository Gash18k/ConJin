# Deploying ConJin Anywhere

ConJin builds into a single standalone Node.js 22+ app (`dist/` + `dist-server/server.mjs`) backed by built-in SQLite (`node:sqlite`) and zero-setup **ntfy** mobile OTP/notifications. You can deploy it on any platform that runs **Docker** or **Node.js 22.5+**.

## Important: Locked Admin Password
- The moderation admin password is **write-once and permanently locked**:
  - **Option A (Recommended):** Set `ADMIN_PASSCODE` in your host's environment variables/secrets before starting. It cannot be changed or deleted through the app.
  - **Option B (First-run setup):** Leave `ADMIN_PASSCODE` blank, open **Moderation**, and set an 8+ character password once. It is hashed with `scrypt` and locked by database triggers so it can never be updated or deleted.
- All password-change and reset endpoints are permanently blocked (`403`).

## Environment Variables
| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `PORT` | No | `3000` | HTTP & WebSocket port |
| `DATA_DIR` | No | `./instance` | Persistent folder for `conjin.db` and uploaded avatars |
| `ADMIN_PASSCODE` | Recommended | *(first-run claim)* | Permanent moderation passcode |
| `SESSION_SECRET` | Recommended | *(random per boot)* | 32+ char secret so sessions stay valid across restarts |
| `NTFY_TOPIC_PREFIX` | No | `conjin` | Prefix used to hash each member's private `ntfy.sh` topic |
| `SMS_PROVIDER` | No | `ntfy` | Delivery provider (`ntfy` is free and needs no API key) |

## 1. Docker Compose (VPS, Coolify, Dokploy, local server)
```bash
ADMIN_PASSCODE="your-permanent-strong-pass" \
SESSION_SECRET="$(openssl rand -hex 32)" \
docker compose up -d --build
```
Your data persists in the `conjin_data` Docker volume.

## 2. Plain Docker (any container cloud)
```bash
docker build -t conjin .
docker run -d \
  --name conjin \
  -p 3000:3000 \
  -v conjin_data:/data \
  -e ADMIN_PASSCODE="your-permanent-strong-pass" \
  -e SESSION_SECRET="$(openssl rand -hex 32)" \
  conjin
```

## 3. Render
Connect this repository and choose **Blueprint** — `render.yaml` automatically configures the Docker build, `/api/health` check, generated `SESSION_SECRET`, and persistent `/var/data` disk. Set `ADMIN_PASSCODE` when prompted.

## 4. Railway / Fly.io / Any PaaS
1. Use the included `Dockerfile`.
2. Mount a persistent volume at `/data` and set `DATA_DIR=/data`.
3. Set `ADMIN_PASSCODE` and `SESSION_SECRET` in the platform's secret variables.
4. Set the health check path to `/api/health`.

## 5. Bare Node.js 22.5+
```bash
npm install
npm run build
export NODE_ENV=production
export DATA_DIR=/var/lib/conjin
export ADMIN_PASSCODE="your-permanent-strong-pass"
export SESSION_SECRET="$(openssl rand -hex 32)"
npm start
```

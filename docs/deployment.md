# Deployment

StudyBuddy can be deployed on a Linux VM with Docker Engine and Compose. The provided production stack uses a public Caddy gateway, a private Express API, a BullMQ worker, and ClamAV. MongoDB Atlas, managed Redis, Firebase and Cloudinary are external services. The API and worker share a persistent staging volume, so deploy them on the same host unless a shared filesystem is supplied.

## Configuration

1. Provision a domain and point its DNS records at the host. Allow inbound TCP 80 and 443. Keep MongoDB, Redis, ClamAV and the API's internal port 5000 private.
2. Configure a MongoDB replica set or sharded cluster (Atlas is suitable). Configure a durable managed Redis instance with no eviction for BullMQ, TLS and sufficient connection and command capacity. Upstash connection URLs require `rediss://`.
3. Create a Firebase project with Google sign-in enabled. Add the public domain to Firebase Authentication's authorized domains. Obtain service-account credentials for the backend and the web app configuration for the frontend.
4. Configure Cloudinary for authenticated originals and previews. Confirm that the account permits PDF delivery.
5. Copy the environment templates on the deployment host.

```bash
cp backend/.env.example backend/.env
cp .env.deploy.example .env.deploy
chmod 600 backend/.env .env.deploy
```

Populate `backend/.env` with the real database, Redis, Firebase Admin and Cloudinary settings. Populate `.env.deploy` with the real public domain and Firebase **web** client configuration. Compose sets `NODE_ENV`, `FRONTEND_URL`, the private proxy trust boundary, and the shared upload directory. Firebase web configuration is embedded in the public JavaScript bundle; never use a service-account key or backend secret in these fields.

| Variable | Purpose |
|---|---|
| `MONGODB_URI` | Managed MongoDB replica set or sharded cluster |
| `REDIS_URL` | Managed Redis TCP URL with TLS as appropriate |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Backend Firebase Admin credentials |
| `CLOUD_NAME`, `CLOUD_KEY`, `CLOUD_SECRET` | Backend Cloudinary credentials |
| `AUTO_APPROVE_SAFE_POSTS` | Defaults to true; false sends clean uploads for review |
| `UPLOAD_WORKER_CONCURRENCY` | Worker concurrency, default 2 |
| `UPLOAD_JOBS_PER_MINUTE` | Global upload worker limit, default 5 |
| `APP_DOMAIN` | Public DNS hostname, without a scheme |
| `VITE_FIREBASE_*` | Public Firebase web application configuration |

## Build and launch

On a fresh database and storage environment:

```bash
docker compose --env-file .env.deploy -f compose.production.yml config --quiet
docker compose --env-file .env.deploy -f compose.production.yml up -d --build --wait --wait-timeout 300
docker compose --env-file .env.deploy -f compose.production.yml ps
```

The application is served at `https://<APP_DOMAIN>`. Caddy obtains and renews certificates automatically when DNS and inbound connectivity are correct. The browser talks to the API through the same HTTPS origin at `/api`.

The scanner takes time to initialize and load signature databases. Its volume persists the signatures across container restarts. Size the host for ClamAV and TensorFlow.js memory usage, and monitor the queue backlog and storage limits.

## First administrator

Sign in with Google through the web application and complete the academic registration. Then run the bootstrap command on the deployment host, replacing the database name and registered email.

```bash
docker compose --env-file .env.deploy -f compose.production.yml exec api node scripts/bootstrap-admin.js --database=studybuddy --email=admin@example.com
```

The script requires an existing registered account whose academic profile is complete, checks the target database, and configures the first verified administrator. Once an active administrator exists, subsequent administrative changes are made through the dashboard.

## Upgrade an existing installation

Before the first production rollout of the hardened application, back up MongoDB, media metadata and staged files. Pause writes and drain or preserve pending jobs. The academic grouping change preserves existing posts; users who lack a semester must select one, and older posts without a semester remain in Global.

Legacy media needs authenticated delivery and malware scan metadata. The production API withholds delivery links for assets that have not completed this migration.

Start the private scanner and run the inventory and repair commands against the explicitly named database. Repeat the dry runs after applying changes. Replace `studybuddy` with the actual database name.

```bash
docker compose --env-file .env.deploy -f compose.production.yml up -d --wait clamav

docker compose --env-file .env.deploy -f compose.production.yml run --rm --no-deps api node scripts/reconcile-thanks.js --database=studybuddy
docker compose --env-file .env.deploy -f compose.production.yml run --rm --no-deps api node scripts/reconcile-thanks.js --database=studybuddy --apply

docker compose --env-file .env.deploy -f compose.production.yml run --rm --no-deps -e CLAMAV_HOST=clamav -e CLAMAV_PORT=3310 api node scripts/protect-legacy-media.js --database=studybuddy
docker compose --env-file .env.deploy -f compose.production.yml run --rm --no-deps -e CLAMAV_HOST=clamav -e CLAMAV_PORT=3310 api node scripts/protect-legacy-media.js --database=studybuddy --apply
```

Resolve missing provider assets, unexpected counts and any infected files before resuming publication. Provider rename changes the delivery type, and previous public URLs may persist in caches briefly. The migration and protected delivery were tested with synthetic Cloudinary assets; perform a staging pilot and verify the specific account configuration before applying to real data.

## Verification

From a machine outside the host, confirm:

```bash
curl --fail https://studybuddy.example.com/api/health
curl --fail https://studybuddy.example.com/api/ready
curl --fail https://studybuddy.example.com/api/auth/semesters
```

Use your real hostname. Verify Google sign-in, registration, verification via the admin dashboard, a benign PDF or image upload, automatic publication, a Thanks action, and signed media access. Test an unverified account's upload denial. Check worker logs and scanner health.

The repository also includes an isolated deployment smoke test using the actual Compose topology with a local HTTPS certificate and synthetic credentials. It checks SPA direct navigation, hashed asset caching, API routing, readiness, academic catalog and unauthorized access. See [deployment smoke evidence](../benchmarks/deployment-smoke-results.json). The local certificate trust exception exists only in the smoke script. The seven gateway checks passed, and the [first-admin bootstrap checks](../benchmarks/bootstrap-admin-results.json) passed all three cases.

## Operation and rollback

- Inspect service logs with `docker compose --env-file .env.deploy -f compose.production.yml logs --tail=100 api worker clamav web`.
- Monitor API latency/error rate and readiness, worker failed jobs/queue age, Redis memory and quota, staging volume capacity and ClamAV signature age. Configure alerts with your hosting platform.
- Back up MongoDB and shared staging and maintain provider recovery procedures. Preserve named volumes across upgrades.
- Tag each known-good deployment commit. To revert application code, restore that revision and rebuild against compatible database schemas. Migration rollback may require restoring backups and reviewing Cloudinary delivery changes.
- Run backups and failover drills in staging. Confirm real Firebase and Cloudinary integration in the intended deployment environment before public launch.

## References

- [Caddy HTTPS and SPA reverse proxy](https://caddyserver.com/docs/caddyfile/patterns)
- [Docker Compose environment interpolation](https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/)
- [Production readiness evidence](../benchmarks/production-readiness.md)

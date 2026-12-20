# StudyBuddy production readiness

## Status

The audited application has been hardened and exercised against isolated services. The historical performance baseline remains in [report.md](report.md). The measurements below use the revised code and Node.js 24.12.0. The deployment configuration is available in [compose.production.yml](../compose.production.yml).

The production rollout still requires a maintenance window for existing data and media, a staging environment with real Firebase authentication, and operational sign-off on backups, alerts and infrastructure capacity. No production database migrations or deployment were performed.

## Changes

| Area | Implementation |
|---|---|
| Thanks integrity | Transactional updates keep the post membership, count, unique Thanks relation, author counter and notification consistent. PUT and DELETE express an idempotent desired state. POST toggle remains available. |
| Feed performance | Compound indexes cover visibility, status, section and deterministic sort order. Cache keys use randomized generations, with a generation reset after Redis reconnect. |
| Leaderboard | Atomic replacement of the snapshot, distributed cron lock and deterministic ranking. Author counters are no longer overwritten during leaderboard computation. |
| Authentication | Production rejects Firebase emulator configuration, evaluates token revocation, and requires a verified administrator. Account changes verify the actor within the transaction and store persistent administrative audit records. |
| Abuse prevention | Shared Redis rate limiting in production, bounded pagination and multipart fields, request validation, explicit proxy configuration and bounded search execution. |
| Media protection | New originals and previews use authenticated Cloudinary delivery. API responses create a 15-minute signed URL after authorization. The frontend refreshes file links when opening them. |
| Upload safety | Content signatures and image decoding are checked before dispatch. Production workers scan originals with ClamAV before upload. This benchmark originally used manual production approval. The current policy automatically publishes validated, clean uploads by verified accounts; flagged images still require review. Animated images are rejected. |
| Upload reliability | The job intent and staging paths are persisted before dispatch. Workers recover undispatched jobs, use deterministic job IDs and retry transient failures. Upload request keys prevent repeat submissions and reject conflicting content. Hourly cleanup removes old unreferenced staging files. Terminal failures remain hidden. Storage cleanup errors are surfaced. |
| Deployment | Separate API and worker, Node 24.12.0 container, npm lockfile installation, non-root runtime, persistent shared staged uploads, private malware scanner, readiness and liveness endpoints, graceful shutdown. |
| Frontend | Admin post pagination, review filter, link to the post detail, idempotent Thanks actions and lazy-loaded page bundles. |

## Verification

| Check | Result |
|---|---|
| Backend unit tests | 4/4 passed |
| Isolated Firebase emulator API tests | 14/14 passed |
| Chromium administrator tests (desktop and mobile) | 17/17 passed |
| Concurrent Thanks, five users in each of three attempts | 3/3 passed, all five membership values and relation rows persisted |
| Missing worker input | Failed after three attempts, remained hidden |
| Durable queue dispatch recovery | HTTP 201, two nonempty media files verified, malware scan recorded, staging removed |
| Concurrent upload request replay | 201 and 200 for the same persisted post; mismatched content returned 409 |
| Concurrent admin suspension | One active administrator remained, one persisted audit record, and the conflicting request returned 403 |
| Staged file cleanup | 3/3 passed; only the old unreferenced file was removed |
| Production configuration smoke test | 4/4 passed across two API replicas |
| Distributed rate limit | First 200 anonymous requests reached authentication, request 201 returned 429 across two replicas |
| Redis outage | Readiness and request both returned 503. Requests resumed after Redis restart. |
| Real Cloudinary media | Four protected assets tested, unsigned delivery 401 and signed delivery 200 for each. All four removed and verified absent. |
| Real legacy media migration | 3/3 checks passed using two synthetic previously public assets; original scanned, signed delivery verified, all provider assets removed |
| Actual ClamAV 1.5.5 | Benign fixture passed; scanner container detected the standard EICAR antivirus test signature; unavailable scanner rejected processing |
| Dependency audit | Root, backend runtime and frontend reported zero known vulnerabilities after upgrades |
| Backend Docker image | Built successfully, Node 24.12.0 and Sharp 0.35.6 loaded with UID 1000 |
| Frontend production build | Passed; main bundle 411.06 kB (132.92 kB gzip) following route splitting |

Evidence files:

- [API test data](production-tests.json)
- [Browser admin test data](production-ui-results.json)
- [Queue and concurrency retest](production-extra-results.json)
- [Production smoke test](production-smoke-results.json)
- [Staged file cleanup test](production-cleanup-results.json)
- [Protected media test](production-media-results.json)
- [Malware scanner test](production-malware-results.json)
- [Performance retest](production-performance.json)
- [Queue performance retest](production-queue-results.json)
- [Legacy media migration pilot](production-legacy-media-results.json)

The initial regression attempts exposed a Redis startup race and a Firebase SDK import incompatibility. Both were corrected, successful test runs were recorded separately, and the abandoned benchmark process was stopped. The EICAR fixture was evaluated inside the isolated scanner container because the Windows host's antivirus prevented writing it locally. The actual Node scanner client was exercised on a benign file and with an unavailable scanner. The earlier NSFWJS dataset showed poor recall for the defined policy sample. The production review requirement remains in force for flagged images or unavailable image moderation.

## Performance retest

Workload: 100,000 synthetic academic posts, 5,000 synthetic user records, 90,000 published posts, 20 sections, 16 simulated concurrent users, eight seconds per run, three runs per mode. The same workload alternated between warm Redis and forced MongoDB fallback. The Firebase emulator was used, and the generic rate limiter was omitted only from this isolated load harness. The machine details and actual versions are in the JSON evidence.

| Feed metric | Redis disabled | Redis enabled |
|---|---:|---:|
| Median requests/sec (three runs) | 139.5 | 519.7 |
| Median of P95 latencies | 189.5 ms | 44.6 ms |
| HTTP errors across six runs | 0% | 0% |
| Median MongoDB feed reads/request | 2.957 | 0 |
| Median overall MongoDB reads/request | 3.957 | 1 |
| Warm cache hit ratio | N/A | 100% |

The measured P95 improvement is 76.5%, feed read reduction is 100%, overall read reduction is 74.7%, and throughput improvement is 272.5%. The tests measure a first-page workload and do not establish maximum capacity. Firebase production revocation checks introduce an external call excluded from these isolated latency measurements.

| Query | Natural scan median P50 | Indexed median P50 | Docs examined, natural/indexed |
|---|---:|---:|---:|
| Global feed page of 20 | 146.49 ms | 3.00 ms | 100,000 / 20 |
| Section feed page of 20 | 71.15 ms | 2.44 ms | 100,000 / 20 |

Leaderboard median computation time was 605.0 ms. Median P50 on-demand aggregation was 551.57 ms, precomputed MongoDB lookup 6.44 ms, and cached lookup 1.32 ms.

### Upload queue comparison

Three comparisons processed six images per run using the real BullMQ processor, NSFWJS, an actual ClamAV daemon and the same local Cloudinary-boundary filesystem adapter. The inline baseline awaited the processor. The queue comparator used two workers without the production limiter, solely for this isolated measurement.

| Metric (median of three run medians) | Inline | BullMQ |
|---|---:|---:|
| HTTP acknowledgement P50 | 2,062.0 ms | 38.1 ms |
| Queue wait P50 | 0 ms | 3 ms |
| Worker execution P50 | 2,031 ms | 1,952 ms |
| End-to-end P50 | 2,060 ms | 1,985 ms |
| Jobs per minute (median) | 54.5 | 58.4 |
| Verified successful jobs | 18/18 | 18/18 |
| Verified successful files | 18/18 | 18/18 |

The HTTP acknowledgement reduction was 98.2%. The worker retains a default global limit of five jobs per minute; the experimental throughput above omits that limit. Actual Cloudinary delivery and the legacy media migration were verified separately using synthetic assets.

![Production hardening comparison graph](graphs/production-retest.png)

### Updated measured resume bullets

**StudyBuddy ? Academic Resource Sharing Platform**

Node.js | Express.js | MongoDB | Redis | BullMQ | React | Cloudinary | TensorFlow.js

- Engineered an academic resource-sharing platform with 32 application REST API endpoints, Firebase JWT authentication and role-based publishing controls, achieving **520 requests/sec across 16 concurrent simulated users** on a 100K-post local warm-cache workload (median of three runs).
- Reduced median P95 feed latency by **76.5% (189.5 ms to 44.6 ms)** and MongoDB feed-related read commands per request by **100%** using Redis cache-aside caching; added compound indexes that reduced the documents examined for a 20-post page to 20.
- Decoupled media processing using BullMQ and Redis, reducing median upload acknowledgement latency by **98.2% (2,062.0 ms to 38.1 ms)** with a local storage adapter and real malware scanning, with **100% (18/18)** verified asynchronous job completions; validated authenticated Cloudinary delivery separately.

The earlier capacity and upload tests remain recorded in the historical report. These figures apply only to the newly measured synthetic workloads, and they exclude real Firebase request latency.

## Deployment

Use Node.js 24.12.0 or newer. The local Compose deployment uses a single-node replica set for transactions. Use a managed multi-member replica set or sharded cluster for production, working TLS connections and a dedicated durable Redis instance with append-only persistence or equivalent managed durability and no eviction. The default worker concurrency is two, and the global processing limiter remains five jobs per minute. Adjust these only after representative measurements. A single host Compose deployment shares a named volume; a multi-host deployment needs a shared persistent filesystem or an object-storage staging design.

### Maintenance and migration

1. Back up MongoDB and Cloudinary metadata, verify restore procedures, and pause API writes and drain existing upload jobs before upgrading.
2. Install the locked dependencies. Run the Thanks reconciliation script against the explicitly named database, first in dry-run mode. It treats the distinct post Thanks array as authoritative and repairs the relation rows and author counters. The apply and second dry-run were verified on isolated synthetic data.
3. Inventory and migrate legacy assets. The media migration script defaults to dry-run. The apply operation converts existing originals and previews to authenticated delivery, scans original bytes with configured ClamAV, updates metadata, and hides infected posts. It rejects unknown or missing asset IDs for manual remediation. Verify the inventory reaches zero outstanding files and that the legacy CDN URLs have been invalidated. Provider rename and the legacy scan apply passed a low-volume synthetic pilot. Repeat against the intended staging configuration before production. The user-facing production API withholds delivery links for legacy or unscanned assets until migration completes.
4. Configure Firebase service credentials, Cloudinary credentials, MongoDB URI, Redis URL, exact HTTPS frontend origin, and the reverse proxy trust boundary through the backend environment or secret manager. Configure a shared persistent upload path and a private ClamAV daemon. Never publish its unauthenticated TCP interface.
5. Deploy the API and worker using the production Compose configuration. Build the frontend with the real Firebase client configuration and either a same-origin reverse proxy for /api or the HTTPS API URL. Configure SPA path fallback to index.html. Terminate TLS at the trusted reverse proxy. Verify /api/health and /api/ready, then sign in and test one approved synthetic upload end-to-end.

From the backend directory, with the intended database configured:

```powershell
node scripts/reconcile-thanks.js --database=<database-name>
node scripts/reconcile-thanks.js --database=<database-name> --apply
node scripts/protect-legacy-media.js --database=<database-name>
node scripts/protect-legacy-media.js --database=<database-name> --apply
```

From the repository root, after configuration and successful migration (see the [deployment guide](../docs/deployment.md) for the HTTPS gateway and deployment environment):

```powershell
docker compose --env-file .env.deploy -f compose.production.yml up -d --build --wait
npm ci --prefix frontend
npm run build --prefix frontend
```

## Remaining production validation

- Full production-like load with real Firebase revocation checks, the trusted reverse proxy, multi-instance Redis and MongoDB, real Cloudinary and the malware scanner. The load suite and rate-limit integration were independently verified.
- Restore and failover drills, durable staging volume capacity, queue age and failed job alerts, storage deletion reconciliation, scanner signature freshness and periodic dependency scans. The hourly orphan-file cleanup removes staged files older than 24 hours when no persisted staging intent references them; monitor volume capacity and cleanup errors.
- Existing public Cloudinary links require the maintenance migration above. Signed links can be shared during their 15-minute lifespan.
- Search remains case-insensitive substring matching with a bounded execution time. A dedicated search index is needed for substantially larger datasets or high search traffic. Thanks and bookmarks arrays still grow with use and need a normalized or paginated representation for unusually popular posts and very large bookmark collections.
- Full security assessment and larger labelled moderation evaluation remain required to improve the accuracy of automated image moderation. No production user count, availability SLA or unrestricted throughput is implied by synthetic benchmark data.

## Technical references

- [MongoDB transactions in Mongoose](https://mongoosejs.com/docs/transactions.html)
- [Firebase token revocation](https://firebase.google.com/docs/auth/admin/manage-sessions)
- [Cloudinary authenticated delivery](https://cloudinary.com/documentation/control_access_to_media)
- [ClamAV streaming protocol](https://docs.clamav.net/manual/Usage/ClamdProtocol.html)
- [Redis-backed express rate limiting](https://github.com/express-rate-limit/rate-limit-redis)

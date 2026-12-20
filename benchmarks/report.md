# StudyBuddy Performance and Reliability Evaluation

> Historical baseline before the production-hardening changes. See [production-readiness.md](production-readiness.md) for subsequent implementation and validation.

Measured on a local isolated development workload. This is an engineering evaluation with short synthetic load trials, not evidence of production usage or a production-capacity guarantee.

## Executive results

At 100,000 seeded posts and 16 VUs, warm Redis reduced median-of-run P95 from 802.11 ms to 40.05 ms (95.01%). The normalized reduction in feed-related MongoDB commands was 100.00%; overall read-command reduction was 74.77%.

The highest passing tested cached stage was 128 simultaneous simulated VUs, with median 508.2 requests/s and worst run P95 357.14 ms across 3 runs of 30 seconds. The ceiling is bounded by the tested workload and the stated thresholds.

The mixed read workload reached only 63.3 requests/s at 16 VUs, with P95 1,200.23 ms. Search and other uncached operations substantially increase database contention. The feed-only capacity metric must retain its workload qualification.

Queueing reduced median acknowledgement from 2,819.18 ms to 32.57 ms (98.84%) for the local media adapter. The asynchronous comparator verified 18/18 jobs and 18 original/preview pairs. The real 5/min worker limiter remains a separate throughput constraint.

Reliability observations include 9 passing checks and 3 failing checks. Prioritize the findings below before using this project as a production benchmark.

## Environment and methodology

| Item | Measured configuration |
|---|---|
| CPU | AMD Ryzen 5 7640HS w/ Radeon 760M Graphics      |
| Logical cores | 12 |
| Host RAM (GiB) | 15.19 |
| OS | win32 10.0.26300 |
| Repository snapshot | 0e16443 plus working tree; backend file SHA-256 manifest in results.json |
| Node | v22.20.0 |
| k6 | k6.exe v0.54.0 (commit/baba871c8a, go1.23.1, windows/amd64) |
| MongoDB | 7.0.48 |
| Redis | 7.4.12 |
| Mongo image | sha256:41e8195b2791692695e1dc9bd21cd51d0a3af05fff8ace9304a5c1acf94f1ae1 |
| Redis image | sha256:7f7d30b7fdd09467bac58198a1f166dd69789d348d4fe859cccb20e0cf287fbe |
| Connection pool | 10 |
| Authentication | Firebase Auth Emulator, 128 identities; no live OAuth/signature/network measurements |
| Measured workload | 60% global / 40% section feed, page 1, limit 20, 20 sections, no think time |
| Rate limiting | Global limiter omitted only in isolated harness; original auth/upload limiter retained |
| Scope | Actual production route handlers and models; cron, general limiter and request logging excluded during read load |
| Method | Three runs per condition, warm keys, cache reset, alternated order. Median of run percentiles; not pooled percentiles. Service/worker sample quantiles use nearest rank. |
| Capacity criteria | All three runs P95 ≤500 ms and HTTP error rate <1%; bounded by tested stages. |
| CPU and memory | API process CPU in single-core percent; system-wide CPU across logical cores; RSS sampled at 250 ms; Docker after-run snapshots in results.json. |

Dependencies: express 4.22.1, mongoose 8.23.0, ioredis 5.10.0, bullmq 5.70.2, firebase-admin 12.7.0, cloudinary 2.9.0, nsfwjs 4.3.0, @tensorflow/tfjs 4.22.0, sharp 0.35.6, multer 1.4.5-lts.2, express-rate-limit 7.5.1.

| Posts | Synthetic users | Published/ready | Sections | Seed ms |
|---|---|---|---|---|
| 1000 | 256 | 900 | 20 | 97.40 |
| 10000 | 1000 | 9000 | 20 | 439.01 |
| 100000 | 5000 | 90000 | 20 | 4,524.30 |

No real user accounts were load-tested. The two higher-volume datasets have two cohorts with no published posts because of deterministic visibility skew; 126 verified emulator tokens are reused above 126 VUs. Thanks counters are read-oriented synthetic fixtures. All comparisons at a given dataset use exactly the same seeded data. See [README.md](README.md) for reproduction.

## API and Redis measurements

| Posts | Cache | RPS | P50 ms | P95 ms | P99 ms | Worst P95 | Max error | API CPU % of core | Host CPU % | Peak RSS MiB | Requests |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1000 | Off | 237.3 | 62.80 | 92.45 | 106.08 | 136.64 | 0.00% | 100.9 | 39.2 | 271.9 | 5497 |
| 1000 | Warm | 581.9 | 26.70 | 36.28 | 44.09 | 42.36 | 0.00% | 98.8 | 39.5 | 266.4 | 13541 |
| 10000 | Off | 159.9 | 97.19 | 139.18 | 168.85 | 145.83 | 0.00% | 96.1 | 63.9 | 272.1 | 3916 |
| 10000 | Warm | 491.1 | 31.06 | 43.99 | 74.45 | 53.38 | 0.00% | 94.5 | 47.3 | 274.4 | 11769 |
| 100000 | Off | 31.9 | 555.16 | 802.11 | 860.50 | 862.86 | 0.00% | 34.5 | 87.5 | 136.2 | 802 |
| 100000 | Warm | 559.2 | 27.26 | 40.05 | 47.64 | 51.49 | 0.00% | 105.6 | 41.2 | 138.6 | 12776 |

| Posts | P95 reduction | Feed reads/request off → on | Feed query reduction | All reads/request off → on | Overall query reduction | Hit ratio | Throughput improvement |
|---|---|---|---|---|---|---|---|
| 1000 | 60.76% | 3.000 → 0.000 | 100.00% | 4.000 → 1.000 | 75.00% | 100.00% | 145.21% |
| 10000 | 68.39% | 2.957 → 0.000 | 100.00% | 3.957 → 1.000 | 74.73% | 100.00% | 207.14% |
| 100000 | 95.01% | 2.964 → 0.000 | 100.00% | 3.964 → 1.000 | 74.77% | 100.00% | 1,654.33% |

Feed-related reads count Post queries and author population reads. Overall reads include authentication. Cache-hit ratio excludes the revision GET. Query changes are normalized by completed requests because cache-on handles more requests in the same duration. Hit rate is for a warm, read-only workload, not a real traffic hit rate.

![Cache latency and throughput](graphs/cache-comparison.png)

### Capacity sweep at 100K posts

| VUs | Runs | Seconds | Median RPS | P50 ms | P95 ms | P99 ms | Worst P95 ms | Max error | Pass |
|---|---|---|---|---|---|---|---|---|---|
| 16 | 3 | 8 | 559.2 | 27.26 | 40.05 | 47.64 | 51.49 | 0.00% | Yes |
| 32 | 3 | 8 | 597.1 | 51.32 | 68.87 | 81.17 | 73.15 | 0.00% | Yes |
| 64 | 3 | 8 | 603.6 | 104.37 | 132.27 | 157.50 | 138.63 | 0.00% | Yes |
| 128 | 3 | 8 | 510.2 | 247.57 | 285.42 | 307.79 | 385.74 | 0.00% | Yes |
| 256 | 3 | 8 | 494.1 | 502.50 | 619.01 | 773.03 | 634.73 | 0.00% | No |

![Capacity sweep](graphs/capacity.png)

### Longer confirmation

| VUs | Runs × seconds | Requests | Median RPS | P50 ms | P95 ms | P99 ms | Worst P95 ms | Max error | Pass |
|---|---|---|---|---|---|---|---|---|---|
| 128 | 3 × 30 | 45017 | 508.2 | 243.26 | 319.14 | 390.63 | 357.14 | 0.00% | Yes |

At the confirmation stage the API used a median 103.1% of one CPU core and the host used 43.2% of total logical CPU capacity. Peak API RSS across the three runs was 269.4 MiB.

The highest passing tested stage is a bounded local result, not a proof of the maximum sustainable production capacity. No 24-hour soak or distributed load generation was performed. The next failed stage and latency/throughput curve identify saturation evidence.

### Mixed API read workload at 100K posts

A separate three-run test at 16 VUs cycles through 35% global feed, 25% section feed, 10% search, 10% My Notes, 5% leaderboard, 5% notifications, 5% bookmarks and 5% profile. Snapshot ranking and feed caches are warm. This workload includes an unindexed regex search, and its results remain distinct from the feed capacity comparison.

| Runs | RPS | P50 ms | P95 ms | P99 ms | Max error | All Mongo reads/request | API CPU % of core | Host CPU % | Peak RSS MiB |
|---|---|---|---|---|---|---|---|---|---|
| 3 | 63.3 | 75.21 | 1,200.23 | 1,371.14 | 0.00% | 1.94 | 42.1 | 85.7 | 235.0 |

| Endpoint | Requests | P50 ms | P95 ms | P99 ms |
|---|---|---|---|---|
| bookmarks | 72 | 81.83 | 559.18 | 587.20 |
| global feed | 487 | 63.92 | 513.87 | 584.59 |
| leaderboard | 78 | 59.35 | 520.78 | 584.62 |
| my notes | 158 | 145.13 | 670.81 | 786.67 |
| notifications | 76 | 90.47 | 561.47 | 648.98 |
| profile | 71 | 74.76 | 471.54 | 544.20 |
| search | 165 | 1,149.20 | 1,411.66 | 1,615.46 |
| section feed | 387 | 67.86 | 512.60 | 547.16 |

![Mixed route latency](graphs/mixed-route-latency.png)

## MongoDB query and leaderboard measurements

Query test uses the existing MongoDB planner and a forced natural collection scan on an identical filter/sort/limit. Each repetition includes 10 wall-clock queries plus executionStats. Existing indexes may still examine most candidate rows and incur a sort; the data below do not justify claiming all indexed queries are faster.

| Posts | Feed | Plan | Documents examined | Keys examined | Returned | P50 ms | P95 ms |
|---|---|---|---|---|---|---|---|
| 1000 | global | indexed | 900 | 900 | 20 | 3.33 | 4.52 |
| 1000 | global | natural | 1,000 | 0 | 20 | 2.74 | 3.51 |
| 1000 | section | indexed | 51 | 51 | 20 | 2.02 | 2.39 |
| 1000 | section | natural | 1,000 | 0 | 20 | 2.32 | 2.83 |
| 10000 | global | indexed | 9,000 | 9,000 | 20 | 13.91 | 16.41 |
| 10000 | global | natural | 10,000 | 0 | 20 | 11.05 | 14.61 |
| 10000 | section | indexed | 500 | 500 | 20 | 2.69 | 3.35 |
| 10000 | section | natural | 10,000 | 0 | 20 | 6.14 | 7.76 |
| 100000 | global | indexed | 90,000 | 90,000 | 20 | 125.20 | 147.06 |
| 100000 | global | natural | 100,000 | 0 | 20 | 98.78 | 116.48 |
| 100000 | section | indexed | 5,000 | 5,000 | 20 | 13.99 | 17.41 |
| 100000 | section | natural | 100,000 | 0 | 20 | 46.26 | 54.98 |

![Mongo documents examined](graphs/mongo-documents-examined.png)

### Candidate compound indexes on the isolated 100K collection

| Feed | Runs | Documents examined | Keys examined | P50 ms | P95 ms |
|---|---|---|---|---|---|
| global | 3 | 20 | 20 | 2.79 | 3.27 |
| section | 3 | 20 | 20 | 3.30 | 4.34 |

The candidate compound indexes were created and removed only in the disposable database. Compare these against the existing-planner rows at 100K; no application index or production configuration was changed.

### Leaderboard

| Posts | Full recompute ms | On-demand aggregate P50 ms | Precomputed DB P50 ms | Precomputed Redis P50 ms |
|---|---|---|---|---|
| 1000 | 106.33 | 12.84 | 4.47 | 0.98 |
| 10000 | 118.20 | 42.69 | 3.61 | 1.09 |
| 100000 | 384.04 | 295.33 | 4.58 | 1.08 |

The on-demand aggregation mirrors the current group, lookup, filtering and sort (returns aggregation shape). Snapshot DB reads populate the user and return rank entries; warm Redis returns cached entries. Full recompute includes deleting/inserting ranks and serial updates of the top 50 users. This is a direct service/data-layer comparison, not a distinct API load test.

## BullMQ and media pipeline

| Mode | Runs | Jobs | Verified jobs | Verified file pairs | ACK P50 ms | ACK P95 ms | ACK P99 ms | Queue wait P50 ms | Execution P50 ms | E2E P50 ms | E2E P95 ms | Jobs/min batch rate |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Inline | 3 | 18 | 18 | 18 | 2,819.18 | 2,874.26 | 2,874.26 | 0.00 | 2,697.00 | 2,816.00 | 2,873.00 | 43.1 |
| BullMQ | 3 | 18 | 18 | 18 | 32.57 | 35.01 | 35.01 | 3.00 | 2,636.00 | 2,668.00 | 2,758.00 | 44.0 |

![Upload timing comparison](graphs/upload-comparison.png)

Acknowledgement reduction is 98.84%. The batch rate is an experimental comparison without the real worker limiter. The local vendor adapter uses 40 ms per upload operation, actual NSFWJS image inference, real disk file bytes and a decoded preview. Queue wait and execution are BullMQ timestamps; synchronous wait is zero by construction. Both modes use 2 concurrent requests and 6 jobs per repeat. Each job is one benign 128×128 PNG. Latency is median of per-run percentiles. The initial run was recorded separately from the explicitly warmed comparison.

The existing worker factory limits 5 jobs per 60 seconds with concurrency 2. In the separate six-job burst, 6/6 jobs verified successfully over 61.52 seconds. The highest queue wait was 60.13 seconds. Do not use the unrestricted experimental jobs/minute as the configured worker's sustainable capacity.

### Actual external integration

| Mode | Single-job repeats | Verified files/jobs | ACK P50 ms | Wait P50 ms | Execution P50 ms | E2E P50 ms |
|---|---|---|---|---|---|---|
| sync | 3 | 3 | 3,372.09 | 0.00 | 3,357.00 | 3,371.00 |
| async | 3 | 3 | 17.99 | 2.00 | 2,950.00 | 2,967.00 |

Actual-provider median acknowledgement reduction was 99.47%.
Actual Cloudinary used six small sequential synthetic jobs with isolated MongoDB/Redis and Firebase emulator. All generated asset cleanup results are recorded; 12/12 assets verified absent. This low-volume external comparison deliberately does not estimate provider throughput. The configured account is used only when explicitly enabled; production database and Redis credentials are never used.

## AI moderation evaluation

Public-domain adult figure art requiring human review under this benchmark policy; neutral still-life art and synthetic academic charts allowed. This boundary-case set does not evaluate explicit pornography or represent real student traffic.

| Measure | Value |
|---|---|
| Model loaded | True |
| Distinct images | 23 |
| Excluded images | 3 |
| TP / FP / TN / FN | 1 / 0 / 14 / 8 |
| Precision | 100.00% |
| Recall | 11.11% |
| F1-score | 0.200 |
| False positive rate | 0.00% |
| False negative rate | 88.89% |
| Valid predictions (all repeats) | 69 |
| Excluded fallback responses | 0 |
| Model load ms | 1,460.70 |
| Inference P50 / P95 / P99 ms | 1,130.63 / 1,200.47 / 1,388.78 |

![Moderation confusion matrix](graphs/moderation-confusion.png)

The classifier uses MobileNetV2, TensorFlow.js CPU and sharp. The operational review label is a small curated policy-boundary dataset, not a validated binary NSFW ground truth or a representative erotic-image dataset. Artistic nudity is non-sexual and may be appropriate for academic sharing; the label is human review, not “pornographic”. Precision is undefined when there are no positive predictions; the report preserves N/A. Do not generalize accuracy or safety from this small set. Dataset sources: [Met Open Access](https://www.metmuseum.org/about-the-met/policies-and-documents/open-access), [NSFWJS](https://github.com/infinitered/nsfwjs).

## Reliability and security verification

| Check | Result | Evidence |
|---|---|---|
| Transient storage failure and exponential retry | PASS | Verified after 2 attempts |
| Duplicate BullMQ job ID | PASS | Verified after 2 attempts |
| Cache invalidation after Thanks and removal | PASS | See results.json |
| Feed fallback during Redis outage | PASS | HTTP 200; 505.27 ms |
| Redis reconnect | PASS | 2,190.74 ms |
| Concurrent distinct users giving Thanks | FAIL | expected 5; counter 1; array 5; relations 5 |
| Concurrent distinct users giving Thanks | FAIL | expected 5; counter 1; array 5; relations 5 |
| Concurrent distinct users giving Thanks | FAIL | expected 5; counter 1; array 5; relations 5 |
| Terminal missing-input worker failure | PASS | 3 attempts; visible False |
| Transient storage failure and exponential retry | PASS | Verified after 2 attempts |
| Transient storage failure and exponential retry | PASS | Verified after 2 attempts |
| Transient storage failure and exponential retry | PASS | Verified after 2 attempts |

Transient retry recovery was 4/4 injected failures in these trials (100.00%). The terminal missing-input test intentionally exhausted all three attempts; it is not counted as a recoverable failure.

Vitest/Supertest executed 11 tests; 11 passed and 0 failed. These cover authenticated feeds, denial for anonymous/invalid tokens/non-admin, unpublished note isolation, page sizes, invalid IDs/profile, unsupported/oversized uploads, pending verification and original upload rate limiting.

The existing backend Node regression suite executed 4 tests, with 4 passed and 0 failed.

| Backend coverage | % |
|---|---|
| Lines | 46.2 |
| Statements | 46.2 |
| Functions | 40.0 |
| Branches | 68.1 |

Coverage is collected against the actual backend source during the separate Vitest/Supertest run and the Node regression suite. The benchmark drivers and other manual runs are excluded. See results.json for per-file coverage.

### Dependency advisory scan

| Package scope | Total | Critical | High | Moderate | Low |
|---|---|---|---|---|---|
| root | 2 | 1 | 1 | 0 | 0 |
| backend | 29 | 5 | 9 | 14 | 1 |
| frontend | 32 | 4 | 10 | 17 | 1 |
| benchmarks | 28 | 2 | 7 | 19 | 0 |

npm audit package counts are advisory/dependency metadata, can overlap between scopes and may include dev-only packages. Triage reachability and patch compatibility before deployment. More details are in results.json.

| Scope | Direct dependency | Highest advisory severity |
|---|---|---|
| backend | mongoose | critical |
| frontend | axios | high |
| frontend | jspdf | critical |
| frontend | vite | critical |
| benchmarks | firebase-tools | high |
| benchmarks | vitest | critical |

## Codebase audit

Scope is the working-tree implementation of the 30 application routes (13 admin, 10 post, 3 auth, 3 notification, 1 leaderboard) plus /api/health. The repository's earlier 23-endpoint count no longer matches the code. This is a selected-control review against OWASP ASVS 5.0, with source findings distinguished from executed tests. [OWASP ASVS](https://owasp.org/projects/asvs/).

| Priority | Area and evidence | Benchmark or production consequence | Required remediation |
|---|---|---|---|
| P0 | **Upload visibility / file trust** — `backend/src/middleware/upload.js:29–43`, `workers/upload.worker.js:30–67`, `services/cloudinary.service.js:11–99`. MIME comes from the client, PDFs bypass NSFWJS, GIF handling uses a single decoded image, and Cloudinary originals/previews use normal public delivery even for review-pending posts. | A ready/visible flag does not establish safety, actual type or availability. Public delivery can expose unapproved assets. The benchmark's benign PNGs do not prove file safety. | Validate byte signatures and decoder limits, scan files (including all PDF pages/animated frames where appropriate), keep objects private until a guarded publication transition and issue authorized delivery URLs. |
| P0 | **Multi-document Thanks consistency** — `routes/post.routes.js:215–266`, `models/Thanks.js`. The relation, denormalized post array/count and author count are written separately, with read-modify-save counters. | Concurrent distinct users or repeated requests can produce mismatched counts or partial state. Leaderboard totals can be incorrect even when all HTTP calls succeed. | Atomic idempotent put/delete semantics, transactions or durable reconciliation, unique relation as authoritative state, atomic counter updates and post-commit notification. |
| P1 | **Actual feed index shape** — `models/Post.js:136–139`, `services/feed.service.js:51–59,105–113`. The filter includes visible/status/section but current sort is createdAt + _id. Existing indexes do not cover the entire filter and ordering. | Large document scans or blocking sorts, per-page counts, extra author populate query, and deep skip cost. Examine plan and docs/keys rather than assuming indexes improve latency. | Test compound indexes `{visible:1,status:1,createdAt:-1,_id:-1}` and `{section:1,visible:1,status:1,createdAt:-1,_id:-1}`; use cursor pagination and cached or estimated counts where appropriate. |
| P1 | **Cache correctness under mutation/outage** — `services/feed.service.js:3–15,34–43,89–98,153–160`. Revision and page-size keys prevent former size collisions, but every mutation invalidates all feeds, there is no single-flight miss handling, and a failed increment is swallowed. | Warm static hit rate is an optimistic ceiling. Cold starts and write-heavy workloads may stampede MongoDB; failed revision updates can leave stale entries after recovery. | Scoped generation keys, TTL jitter/single-flight, reliable post-commit invalidation, and outage/resume tests with simultaneous writes. |
| P1 | **Cache connection recovery** — `config/redis.js:5–30`. Cache requests use one retry; reconnect gives up after ten tries. Queue Redis connection is constructed separately. | Short outage fallback can pass while extended outage leaves a disconnected singleton until app restart. Redis version lookup itself adds an RTT. | Explicit bounded command timeout/circuit breaker and reconnect state, distinguish readiness for queue and cache. |
| P1 | **Durability and retry** — `services/upload.service.js:18–75`, `workers/upload.worker.js:19–89,114–121`. Mongo post creation precedes enqueue; enqueue failure marks failed and removes input even if acceptance was ambiguous. Absolute temporary paths require shared or durable staging. | Acknowledgement alone does not prove completed files; process death or host replacement can strand queue jobs. Retry is limited to three attempts and storage errors may leave objects. | Durable staging, idempotency key/outbox, reconciler for processing posts and object cleanup, persist per-file state. |
| P1 | **Misleading BullMQ completion** — `workers/upload.worker.js:19–24,61–89`. Missing post or already-ready post returns success, while failed-event handler updates status asynchronously. | Queue completed counters can include skipped work. Duplicate job ID retention and deterministic names help but new HTTP uploads use new post IDs. | Verify post lifecycle, content/hash and metadata; add persistent job idempotency and reconciler. |
| P1 | **Limited job throughput** — `workers/upload.worker.js:99–109`. Concurrency 2 and queue limiter 5 per 60,000 ms. `server.js:104–111` starts worker and cron in API by default. | The designed cap is 5 jobs/min irrespective of faster mocked runs; CPU-bound classification and Mongo pool contention can increase API latency if co-located. | Deploy worker separately with shared staging, size worker pool and queue limits by actual provider budget, monitor age and failures. |
| P1 | **Leaderboard snapshot publication** — `services/leaderboard.service.js:61–98`, `jobs/leaderboardCron.js:10–26`. Group and lookup run over all visible posts, then delete and insert ranking rows and serially update users. Each replica schedules its own cron. | Readers can see empty/partial snapshots, concurrent rebuilds can collide, rank/count may be stale up to daily recomputation plus cached lifetime. | Atomic versioned snapshots, single scheduler/distributed lock, precompute incremental stats and deterministic tie-breaking. |
| P1 | **RBAC and authentication workload** — `config/firebase.js:7–31`, `middleware/auth.js:5–70`. Firebase is fail-closed and every request reads the Mongo user to enforce suspension/role; UID unique upsert resolves normal first-login races. Token verification does not request revoked-token checking. | A cached feed still costs auth Mongo read and JWT verification. Emulator tokens lack live signature/network/revocation costs. Removed users are tombstoned, but in-flight requests can complete after role changes. | Enforce revocation policy and step-up sensitive admin actions, audit actor/target/change, protect last active administrator across concurrent admin changes, keep authorization fresh. |
| P1 | **Limits uneven across routes** — `middleware/rateLimiter.js:3–26`, `server.js:48–51`, `routes/admin.routes.js:205–225`, `routes/notification.routes.js:11–15`. Per-process IP limits and some unbounded or weak page/limit fields; upload fields/parts not fully bounded. | A one-IP load test will hit 200/15m before capacity; multiple instances multiply the effective rate. Large offsets or limit=0 can return huge responses. | Distributed per-user/IP limits, trusted proxy configuration, uniform max page size/offset or cursor API, multipart fields/parts/total bytes and timeouts. |
| P1 | **Error semantics and operations** — `server.js:55–82,85–120`, `services/cloudinary.service.js:136–164`. Health is liveness only; cache and storage cleanup errors swallowed; many endpoints return 500 after partially committed changes. | A healthy HTTP process may have an unavailable queue/database. Retry can duplicate side effects, and monitoring based on 2xx alone misses partial work. | Separate readiness, timeouts/structured logs/metrics, graceful shutdown, error contracts, dead-letter and reconciliation, alerts on queue age and storage cleanup. |
| P2 | **Search and document growth** — `routes/post.routes.js:89–110`, `models/Post.js`, `models/User.js`. Literal regex is escaped but unanchored across metadata; Thanks/bookmarks arrays grow in documents. | Search scans increase at 100K+; large user/post documents may reach BSON limits or amplify authorization read payload. | Text/search index with input and pagination bounds, normalized bookmarks/Thanks, field projections and quotas. |
| P2 | **Build/deployment repeatability** — `backend/Dockerfile`, `docker-compose.yml`. Image installs from package.json without lockfile, unpinned service tags, no API dependency health checks, data ports published by default. | Benchmarks of the locked host environment do not predict freshly resolved container dependency versions. | Pin images/digests, npm ci with lockfile, network isolation, readiness healthchecks and resource limits. |

### Benchmark-validity decisions

- The harness mounts the actual Express routers, validators, Firebase middleware, models, Mongoose services and BullMQ processor. It excludes the global per-IP limiter, request console logging, automatically started worker and cron during read experiments. It binds to 127.0.0.1 and never imports the production server or its dotenv configuration.
- Firebase Auth uses a demo-project emulator with generated identities. No real account credentials or Atlas data are loaded in high-volume tests. MongoDB pool size 10 matches the repository configuration; command monitoring is enabled in both modes.
- Redis-disabled mode intercepts the feed version GET in the isolated process to force the normal Mongo fallback without waiting for an outage. Redis itself remains running. Redis-enabled mode prewarms 21 keys; the exact workload is reused across both modes, but closed-loop throughput changes request counts. Commands per request are the fair query-reduction denominator.
- The synchronous upload baseline awaits the **same real worker processor inline** through a benchmark-only queue-add adapter, retaining the actual HTTP route, staging, classifier and persistence. The async comparator uses BullMQ with concurrency 2 and no limiter during the experimental comparison. The real worker's 5/min limiter is tested separately. Only a vendor-boundary filesystem adapter and measured delay substitute for Cloudinary in the mocked tests. Original bytes and preview decode are checked.
- The test data are synthetic and deterministic. Their Thanks arrays/counters are generated as read fixtures, without prepopulating millions of relations. Mutation correctness is checked separately on freshly created posts. This avoids treating the seed as evidence that pre-existing real counts are consistent.
- Security and reliability tests exercise ordinary permitted/denied requests and controlled dependency failures within the isolated environment. Static findings are not claimed to have been exploited. This is not a full penetration test, formal ASVS conformance assessment or production deployment sign-off.



## Resume metrics supported by the data

**StudyBuddy — Academic Resource Sharing Platform**

Node.js | Express.js | MongoDB | Redis | BullMQ | React | Cloudinary | TensorFlow.js

- Engineered a full-stack academic resource-sharing platform with 30 application REST API endpoints, Firebase JWT authentication and role-based publishing controls, achieving **508 requests/sec** across **128 concurrent simulated users** on 100K synthetic posts (median of three 30s local warm-cache tests).
- Reduced P95 feed latency by **95.0% (802.1 ms to 40.1 ms)** and MongoDB feed-related read commands per request by **100.0%** with Redis cache-aside caching on a 16-VU, 100K-post synthetic workload.
- Decoupled media processing from API requests using BullMQ and Redis, reducing median upload acknowledgement latency by **98.8%** with a mocked storage adapter and verifying **100% (18/18)** successful asynchronous job completion; exercised exponential retry backoff and verified 6/6 low-volume real Cloudinary jobs.

The request rate uses the median achieved RPS of passing repeated runs, not a real user count. The cache improvement is attributed to the controlled cache comparison, rather than claiming that indexes or leaderboard computation caused that change. The job success rate covers the verified experimental samples only. No production-scale/user-adoption claim is supported.

## Limitations and next measurements

- Short single-host synthetic measurements are sensitive to local CPU/memory pressure, WSL/Docker resource allocation, warm cache, and process instrumentation. Production OAuth latency, internet RTT, reverse proxy, rate limits and deployment topology differ.
- Read workload concentrates on first-page feeds; search, deep pagination, write traffic, cold churn, multi-instance failover and prolonged load need separate representative workloads. The measured index plans expose the existing query shape and do not claim optimal indexes.
- Retry injection covers storage/processing errors and terminal missing input, not a full host/power-loss test or disaster recovery drill. External Cloudinary uses tiny isolated benign fixtures and small samples. Model labels are limited policy tests.
- Source findings describe unresolved issues. Do not treat passing test cases or successful HTTP events as proof that the system complies with OWASP ASVS or is production-ready.

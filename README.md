# StudyBuddy

**A full-stack academic resource-sharing platform with personalized feeds, secure uploads and live contributor rankings.**

[![CI](https://github.com/saikatmaji2006/Study-Buddy/actions/workflows/ci.yml/badge.svg)](https://github.com/saikatmaji2006/Study-Buddy/actions/workflows/ci.yml)
![Node.js](https://img.shields.io/badge/Node.js-24-339933?logo=nodedotjs&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![MongoDB](https://img.shields.io/badge/MongoDB-7-47A248?logo=mongodb&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-BullMQ-DC382D?logo=redis&logoColor=white)

StudyBuddy centralizes lecture notes, PDFs and academic resources that students otherwise exchange through fragmented messaging groups. Students discover resources for their course and semester, search across the platform, save bookmarks and thank contributors. Administrators manage account verification, publishing moderation and permissions.

**Benchmark snapshot:** 100K synthetic posts, 520 requests/sec, 76.5% lower feed P95, and 98.2% lower upload acknowledgement latency. [Measurement conditions](#measured-performance).

[Engineering highlights](#engineering-highlights) · [Architecture](#architecture) · [Benchmarks](#measured-performance) · [Local setup](#local-development) · [Deployment](docs/deployment.md)

## Product preview

![StudyBuddy personalized feed with academic notes](docs/screenshots/feed.png)

*Actual application screenshots captured with synthetic accounts and academic notes.*

[Registration](docs/screenshots/registration.png) ? [Administrator dashboard](docs/screenshots/admin.png)

## Engineering highlights

| Challenge | Implementation |
|---|---|
| Read-heavy feeds | Redis cache-aside with generation-based invalidation, compound MongoDB indexes and deterministic pagination |
| Responsive uploads | BullMQ background processing, persistent staging, deterministic job IDs, idempotent requests, exponential retries and recovery |
| Concurrent engagement | MongoDB transactions maintain Thanks membership, per-post counts, author totals and notifications; leaderboard snapshots refresh on each change |
| Secure publishing | Firebase JWT authentication, verified-account publishing, RBAC, distributed rate limiting, file validation, ClamAV scanning, NSFWJS image moderation and authenticated Cloudinary delivery |
| Operational reliability | Separate API and worker processes, readiness checks, graceful shutdown, persistent volumes, HTTPS reverse proxy and CI regression tests |

The application exposes authenticated REST APIs for profiles, academic catalog, personalized and global feeds, uploads, bookmarks, Thanks, notifications, rankings and administrator management.

## Product features

- Registration with Btech CSE and eight semesters seeded in MongoDB.
- Course-and-semester personalization alongside a global feed.
- Verified students publish clean PDFs and images after asynchronous processing. Pending accounts can browse published notes.
- Bookmarks, search, shareable note links, contributor notifications and live leaderboard updates.
- Administrator dashboard for verifying, suspending, restoring, promoting and removing accounts, reviewing flagged uploads, and inspecting the semester catalog.
- Responsive React interface with dark and light themes.

## Architecture

```mermaid
flowchart LR
    Client["React / Vite"]
    Edge["Caddy HTTPS"]
    Auth["Firebase Auth"]
    API["Express REST API"]
    Mongo[("MongoDB Atlas")]
    Redis[("Managed Redis")]
    Worker["BullMQ worker"]
    Stage[("Persistent staging")]
    Scan["ClamAV + NSFWJS"]
    Cloud["Cloudinary"]

    Client -->|"Google sign-in"| Auth
    Client -->|"JWT + HTTPS /api"| Edge
    Edge --> API
    API -->|"Verify token"| Auth
    API -->|"Queries + transactions"| Mongo
    API <-->|"Cache + rate limits"| Redis
    API -->|"Persist input"| Stage
    API -->|"Job ID + payload"| Redis
    Redis --> Worker
    Stage --> Worker
    Worker --> Scan
    Worker -->|"Authenticated assets"| Cloud
    Worker -->|"Persist metadata"| Mongo
    Worker -->|"Invalidate feed"| Redis
    API -->|"Signed asset URLs"| Client
    Client -->|"Authorized download"| Cloud
```

**Upload lifecycle**

```mermaid
sequenceDiagram
    participant C as Client
    participant A as REST API
    participant M as MongoDB
    participant Q as BullMQ / Redis
    participant W as Worker
    participant S as Cloudinary

    C->>A: Verified multipart upload + idempotency key
    A->>M: Persist upload intent and processing status
    A->>Q: Enqueue unique job
    A-->>C: 201 Created post ID
    Q->>W: Process staged content
    W->>W: Validate, malware scan, image moderation
    W->>S: Store original and preview
    W->>M: Persist ready metadata and visibility
    W->>Q: Invalidate cached feeds
    C->>A: Fetch post / download link
    A-->>C: Authorized, expiring signed URL
```

If dispatch fails, the persisted intent remains available to the recovery worker. File processing retries use exponential backoff. A terminal failure remains hidden; unsafe or unclassifiable images require review.

## Measured performance

The project includes k6 workloads, deterministic datasets, MongoDB execution statistics, queue timing instrumentation and reproducible test scripts. The following results come from the December 2026 isolated production-hardening benchmark, before the academic-feed and immediate-leaderboard changes.

| Metric | Measured result |
|---|---:|
| Warm-cache API throughput | **520 requests/sec** |
| Feed P95 latency with and without Redis | **44.6 ms vs 189.5 ms** (76.5% reduction) |
| Feed-related MongoDB reads per request | **100% reduction** when warm |
| Indexed 20-post feed | **20 documents examined** vs 100,000 in natural scan |
| Upload acknowledgement P50 | **38.1 ms vs 2,062 ms** (98.2% reduction) |
| Successful asynchronous processing | **18/18 jobs**, with stored file verification |

![Measured feed, index and queue comparisons](benchmarks/graphs/production-retest.png)

Conditions: 100,000 synthetic posts, 5,000 synthetic user records, 16 concurrent simulated clients, three eight-second feed trials per mode. Queue measurements used a local storage adapter and an actual malware scanner, with the production worker limiter excluded from the comparison. Actual Cloudinary PNG/PDF protected delivery was tested separately. These are controlled experiments; live infrastructure latency and subsequent changes can affect results.

The earlier capacity sweep also measured 508 requests/sec at 128 concurrent simulated clients for 30-second warm-cache runs. See the [historical report](benchmarks/report.md) and [hardening retest](benchmarks/production-readiness.md) for workload definitions, raw evidence, CPU/memory measurements, limitations and moderation evaluation.

## Testing and quality

| Verification | Result |
|---|---:|
| Backend unit regression tests | 4/4 |
| Isolated API integration tests | 17/17 |
| Publishing policy checks | 6/6 |
| Browser administrator workflow (earlier isolated run) | 17/17 |
| Production-mode rate-limiting and readiness checks | 4/4 |
| Concurrent Thanks, duplicate upload and queue recovery checks | 7/7 |
| Real Cloudinary protected delivery | 4/4 assets verified |
| Malware scanner integration | Benign fixture, EICAR detection and outage rejection passed |
| Containerized HTTPS deployment smoke | 7/7 |
| First administrator bootstrap | 3/3 |

GitHub Actions runs unit tests, a Vite production build, application dependency audits and Firebase-emulated integration tests backed by isolated MongoDB and Redis containers. [API test evidence](benchmarks/academic-policy-results.json) · [Publishing tests](benchmarks/publishing-policy-results.json) · [Reproduce benchmarks](benchmarks/README.md).

## Technology stack

| Layer | Technologies |
|---|---|
| Frontend | React, Vite, React Router, Axios |
| Backend | Node.js, Express, Mongoose, Firebase Admin |
| Persistence | MongoDB replica set / Atlas, Redis |
| Async processing | BullMQ, ClamAV, sharp, TensorFlow.js, NSFWJS, Cloudinary |
| Testing and operations | Node test runner, Vitest, Supertest, k6, Docker Compose, Caddy, GitHub Actions |

## Repository layout

```text
Study-Buddy/
├── backend/
│   ├── src/
│   │   ├── config/        # Database, Redis, Firebase and storage clients
│   │   ├── middleware/    # Authentication, validation and rate limiting
│   │   ├── models/        # MongoDB schemas and indexes
│   │   ├── routes/        # REST API endpoints
│   │   ├── services/      # Caching, ranking, media and upload orchestration
│   │   ├── workers/       # Background job processing
│   │   └── jobs/          # Scheduled leaderboard reconciliation
│   ├── scripts/           # Bootstrap and data migrations
│   └── test/              # Backend regression tests
├── frontend/
│   ├── src/               # React pages, components, contexts and API client
│   ├── Dockerfile         # Vite build and Caddy runtime
│   └── Caddyfile          # HTTPS, API proxy and SPA routing
├── benchmarks/
│   ├── scripts/           # k6, test fixtures, reliability and performance tooling
│   ├── tests/             # Isolated HTTP integration tests
│   ├── graphs/            # Measured performance visualizations
│   └── report.md          # Baseline research and evidence
├── docs/                  # Deployment and API reference
├── .github/               # CI, dependency updates and contribution templates
├── docker-compose.yml     # Local database services
└── compose.production.yml # HTTPS web gateway, API, worker, scanner
```

## Local development

**Prerequisites**: Node.js 24.12.0, npm, Docker Compose, and configured Firebase, Cloudinary, MongoDB and Redis services.

```bash
git clone https://github.com/saikatmaji2006/Study-Buddy.git
cd Study-Buddy
npm run install:all
```

1. Copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env`.
2. Configure Firebase Google authentication, Firebase Admin credentials, Cloudinary, MongoDB and Redis. Managed Redis TLS URLs use `rediss://`.
3. For local databases, run `docker compose up -d --wait mongodb redis`. MongoDB is configured as a single-node replica set so transactions work.
4. Start the application using the command below.

```bash
npm run dev
```

| Service | URL |
|---|---|
| React frontend | http://localhost:5173 |
| API health | http://localhost:5000/api/health |
| API readiness | http://localhost:5000/api/ready |

For a new installation, complete registration with your administrator account, then follow the [first-admin bootstrap procedure](docs/deployment.md#first-administrator). Use the dashboard for subsequent account management.

### Run tests locally

```bash
npm test
npm run build
npm ci --prefix benchmarks
docker compose -f benchmarks/compose.yml up -d --wait
```

Run the integration profile using `BENCH_PROFILE=academic node benchmarks/scripts/run.mjs` on macOS/Linux or `$env:BENCH_PROFILE='academic'; node benchmarks/scripts/run.mjs` in PowerShell. The runner refuses production endpoints and uses Firebase Auth Emulator. Stop the dedicated test services afterward with `docker compose -f benchmarks/compose.yml down`.

## Deployment

The production Compose configuration builds the frontend, serves it over HTTPS with Caddy, and proxies `/api` to a private Express service. A separate worker shares a persistent staging volume with the API, and ClamAV runs on the internal network.

See the **[deployment guide](docs/deployment.md)** for the required domain, environment configuration, first-admin provisioning, migrations, health verification and rollback. No public deployment URL is recorded in this repository.

## Further reading

- [REST API reference](docs/api.md)
- [Production readiness and measurements](benchmarks/production-readiness.md)
- [Complete performance audit](benchmarks/report.md)
- [Contribution guide](CONTRIBUTING.md)
- [Security reporting](SECURITY.md)

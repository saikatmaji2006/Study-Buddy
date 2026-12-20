# StudyBuddy Local Benchmark Suite

This suite evaluates the current working-tree backend with k6, MongoDB, Redis, BullMQ, Firebase Auth Emulator, Vitest, Supertest and the installed NSFWJS model. All sustained HTTP/queue load targets loopback services. Do not substitute Atlas, the production Redis URL, Firebase production credentials or production HTTP endpoints.

## Prerequisites

- Node.js 24.12.0 or newer for the hardened repository (the historical baseline used Node.js 22.20.0 and npm 10.9.3), Docker Desktop/Engine with Compose, and k6 0.54.0. The measured machine and resolved package/image versions are recorded in results.json.
- Run `npm ci --prefix backend` from the repository root. Then change into `benchmarks`, run `npm ci`, and return to the repository root. Install matplotlib for graphs with `python -m pip install matplotlib` in an appropriate local Python environment.
- Download the official [k6 v0.54.0 Windows release](https://github.com/grafana/k6/releases/tag/v0.54.0), extract it to `benchmarks/.local/k6-v0.54.0-windows-amd64/k6.exe`, or set `BENCH_K6_EXE` to the installed executable. On non-Windows hosts set this explicitly.

## Run

From the repository root in PowerShell:

```powershell
docker compose -f benchmarks/compose.yml up -d --wait
npm.cmd run bench --prefix benchmarks
```

The runner refuses to run unless the dedicated containers named `studybuddy-bench-mongo` and `studybuddy-bench-redis` are running and bound to 127.0.0.1 on 17018 and 16380. Firebase Auth Emulator is launched at 19098 using a demo project; the benchmark API listens only on 18080. All workspace production credentials remain unchanged. The runner overwrites only the dedicated `studybuddy_benchmark` database, clears only the dedicated Redis instance, and creates generated files under `.local/`. Do not reuse those ports for another project.

Results are checkpointed after measurements. The API load uses the actual route modules, MongoDB driver command instrumentation, actual Firebase emulator authentication, and an isolated Express wrapper. Production rate limits remain unchanged in source; the wrapper deliberately omits only the generic IP limiter for the single-IP k6 workload, turns off console request logging, and keeps the upload/auth-specific limiters. The worker processor export has no production behavior change. Vendor storage calls use a benchmark-specific filesystem adapter with 40ms per upload operation.

Default profile runs 3 repeats per mode at 16 VUs for each dataset, then a cached 100K capacity sweep across 32/64/128/256 VUs (three repeats per stage, stopping after a stage with any P95 >500ms or HTTP errors >=1%). Each run lasts eight seconds with up to five seconds graceful stop. The fixed workload uses the authenticated course/semester feed and hits the global feed for 3/5 of each VU's iterations; there is no think time. It warms the global feed and eight semester feed keys before each measured run and clears cache between runs. Use a quiet host and avoid parallel workloads for reproducible timings. MongoDB reads include find/aggregate/count/distinct/getMore; feed reads include post fetch/count and populated authors. The process CPU percentage is relative to one CPU core (may exceed 100); host CPU uses all logical CPUs. Docker stats are a point-in-time post-run sample, not a peak.

### Further runs

After the default run, confirm the highest passing capacity stage in longer repeated runs. Choose the VU count from the results (128 in the measured run; adjust if a later run differs):

```powershell
$env:BENCH_PROFILE='sustain'
$env:BENCH_CONFIRM_VUS='128'
$env:BENCH_SECONDS='30'
node benchmarks/scripts/run.mjs
Remove-Item Env:BENCH_PROFILE,Env:BENCH_CONFIRM_VUS,Env:BENCH_SECONDS -ErrorAction SilentlyContinue
$env:BENCH_PROFILE='mixed'
node benchmarks/scripts/run.mjs
Remove-Item Env:BENCH_PROFILE -ErrorAction SilentlyContinue
$env:BENCH_PROFILE='queue-repeat'
node benchmarks/scripts/run.mjs
Remove-Item Env:BENCH_PROFILE -ErrorAction SilentlyContinue
```

The mixed profile adds a separate 16-VU, three-repeat 100K workload spanning eight authenticated read routes. The queue-only profile repeats the paired comparisons after explicitly warming NSFWJS. It uses the same 100K dataset. Initial cold-start observations are retained in results.json separately.

```powershell
node benchmarks/scripts/extra.mjs
node benchmarks/scripts/retry.mjs
node benchmarks/scripts/moderation.mjs
node benchmarks/scripts/index-candidates.mjs
```

The extra script verifies concurrent Thanks and a terminal worker failure. For the low-volume actual Cloudinary comparison, rerun extra.mjs with `BENCH_REAL_CLOUDINARY=1` and provide the test-only variables `BENCH_CLOUD_NAME`, `BENCH_CLOUD_KEY`, `BENCH_CLOUD_SECRET` (only six small, sequential synthetic upload jobs; three each sync and async). Prefer a dedicated Cloudinary test account. To explicitly permit the configured application Cloudinary account for the same low-volume test, additionally set `BENCH_USE_CONFIGURED_CLOUDINARY=1`; only the three Cloudinary values are read from backend/.env. Isolated Mongo/Redis remain in use, and exact generated assets are removed and checked. Never use actual provider credentials with the high-volume k6 runner.

The moderation script downloads only listed public-domain museum examples and produces six deterministic lecture diagrams. Metadata, labels and SHA-256 are included in the results. Positive labels mean “human review for visible adult nudity” in this deliberately limited academic-content boundary set, not a claim that art is pornographic. It is not representative of the NSFWJS model's five-class taxonomy or of production uploads. Three inference repetitions record actual predictions only; invalid/missing predictions are excluded and counted independently.

## Reconstruct results

```powershell
node benchmarks/node_modules/c8/bin/c8.js --all --src backend/src --include "backend/src/**/*.js" --reporter json-summary --reports-dir benchmarks/.local/coverage-report node benchmarks/scripts/coverage-entry.mjs
Copy-Item benchmarks/.local/coverage-report/coverage-summary.json benchmarks/coverage-results.json
node benchmarks/scripts/dependency-audit.mjs
python benchmarks/scripts/report.py
docker compose -f benchmarks/compose.yml down
```

See [report.md](report.md) for measured comparisons, [results.json](results.json) for individual runs and observations, and [audit.md](audit.md) for source findings. The graphs directory contains generated PNG comparisons. The `.local/` directory contains downloaded executable/model samples, raw individual k6 summaries, generated upload media, and ephemeral emulator files. The runner deletes the token file at exit; these files are ignored by Git. Keep test assets and credentials outside production.

## Dataset construction

| Posts | Synthetic users | Published/ready posts | Cohorts |
|---:|---:|---:|---:|
| 1,000 | 256 | 900 | 20 |
| 10,000 | 1,000 | 9,000 | 20 |
| 100,000 | 5,000 | 90,000 | 20 |

Users and posts use deterministic BSON IDs and timestamps. 128 real emulator identities back the first 128 users (one admin, one pending, 126 verified load identities). Additional users are database-only synthetic authors. VUs are simulated clients; above 126 VUs some identities are reused. Tags, courses, subject names, file metadata, thanks arrays and counts are generated, including 10% non-visible posts. The deterministic modulo distribution assigns users to eight semesters. The historical section-based benchmark data and reports retain their original workloads. It does not model real traffic or account growth. File metadata stubs are read-only for the load datasets; queue/media tests separately upload and verify actual benign bytes.

The security tests run only on the isolated environment. No load request targets external resources. Sources: [k6 documentation](https://grafana.com/docs/k6/latest/), [Firebase Auth Emulator](https://firebase.google.com/docs/emulator-suite/connect_auth), [MongoDB explain](https://www.mongodb.com/docs/manual/reference/explain-results/), [BullMQ jobs](https://docs.bullmq.io/guide/jobs), [NSFWJS](https://github.com/infinitered/nsfwjs).



## Production hardening retests

Use the isolated replica-set MongoDB and Redis services above. Run the commands sequentially, since they share the benchmark database and ports. The historical results remain in the original files.

```powershell
$env:BENCH_PROFILE = 'production'
node benchmarks/scripts/run.mjs
$env:BENCH_PRODUCTION_RETEST = '1'
node benchmarks/scripts/extra.mjs
node benchmarks/scripts/production-smoke.mjs
node benchmarks/scripts/production-cleanup.mjs
$env:BENCH_PROFILE = 'production-performance'
node benchmarks/scripts/run.mjs
```

The production smoke test starts two actual API processes with an isolated database and Redis, synthetic Firebase configuration, and the production shared rate limiter. It stops and restarts only the dedicated Redis container. Production Firebase revocation calls are excluded from the synthetic performance tests.

The opt-in protected media check creates four temporary synthetic Cloudinary assets, checks unsigned and signed delivery, deletes them, and verifies their absence. It requires explicitly permitted credentials.

```powershell
$env:BENCH_USE_CONFIGURED_CLOUDINARY = '1'
node benchmarks/scripts/protected-media.mjs
```


The optional malware test requires the dedicated ClamAV container and does not publish its port beyond loopback.

```powershell
docker run -d --name studybuddy-bench-clamav -p 127.0.0.1:13310:3310 clamav/clamav:stable@sha256:46eb6eaa5c37f92e472b9347090a5bb09f6d2ed57a0fce36af0843ddea98eddd
node benchmarks/scripts/malware-scan.mjs
$env:CLAMAV_HOST = '127.0.0.1'
$env:CLAMAV_PORT = '13310'
$env:BENCH_PRODUCTION_RETEST = '1'
node benchmarks/scripts/extra.mjs
$env:BENCH_PROFILE = 'production-queue'
node benchmarks/scripts/run.mjs
# Optional provider test with explicit configured Cloudinary opt-in
$env:BENCH_USE_CONFIGURED_CLOUDINARY = '1'
node benchmarks/scripts/legacy-media-migration.mjs
python benchmarks/scripts/production-graphs.py
docker stop studybuddy-bench-clamav
docker rm studybuddy-bench-clamav
```


## Academic catalog regression tests

With the isolated MongoDB replica set and Redis running, set `BENCH_PROFILE=academic` and run `node benchmarks/scripts/run.mjs`. Results are written to `academic-policy-results.json`. This includes catalog validation, personalized feed filtering, and immediate leaderboard updates on Thanks changes. Existing performance results describe the historical workloads.


## Deployment and administrator smoke tests

With the benchmark MongoDB and Redis services running, use:

```bash
node benchmarks/scripts/bootstrap-admin-test.mjs
node benchmarks/scripts/deployment-smoke.mjs
```

The bootstrap fixture is scoped to a dedicated synthetic database. The deployment smoke builds and runs the production Compose topology using synthetic credentials, a private test database/Redis DB, and localhost HTTPS. It verifies gateway routing and removes only its own temporary Compose stack and volumes. Results are recorded in `bootstrap-admin-results.json` and `deployment-smoke-results.json`.

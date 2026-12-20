# REST API reference

Base path: `/api`. Protected endpoints require `Authorization: Bearer <Firebase ID token>`. All IDs in routes are MongoDB ObjectIds. List endpoints accept `page` and `limit` where supported, with a maximum limit of 50.

## Health and authentication

| Method | Route | Access |
|---|---|---|
| GET | /health | Public |
| GET | /ready | Public |
| GET | /auth/semesters | Public academic catalog |
| POST | /auth/register | Authenticated |
| GET | /auth/me | Authenticated profile |
| PUT | /auth/profile | Authenticated |

Register with JSON `{ "name": "Student", "course": "Btech CSE", "semester": "4" }`. The academic pair must exist in the seeded catalog. Accounts begin pending verification.

## Notes and engagement

| Method | Route | Access |
|---|---|---|
| GET | /posts/for-you | Authenticated, account course and semester |
| GET | /posts/global | Authenticated |
| GET | /posts/my | Authenticated |
| GET | /posts/search?q=... | Authenticated |
| GET | /posts/bookmarks | Authenticated |
| GET | /posts/:id | Published post, owner or administrator |
| POST | /posts/upload | Verified account |
| PUT, DELETE | /posts/:id/bookmark | Authenticated |
| PUT, DELETE | /posts/:id/thanks | Authenticated |
| POST | /posts/:id/thanks | Authenticated, legacy toggle |

An upload accepts multipart fields `course`, `semester`, `subject`, optional `year`, `session`, `teacher`, `description`, `tags`, and up to ten `files` (10 MiB each by default). PDF, JPEG, PNG and WebP are accepted subject to content validation. The UI supplies an `Idempotency-Key` for safe retries. The first accepted request returns HTTP 201 and a post ID; identical replays return 200, conflicting content returns 409.

Posts move from processing to ready or failed. Clean files from verified users are published automatically unless automatic approval is disabled. Flagged content remains hidden until review. Any file links for new production media use expiring Cloudinary signatures.

The legacy section route delegates to the authenticated personalized feed for older clients.

## Notifications and rankings

| Method | Route | Access |
|---|---|---|
| GET | /leaderboard | Authenticated |
| GET | /notifications | Authenticated |
| PUT | /notifications/:id/read | Recipient |
| PUT | /notifications/read-all | Recipient |

The leaderboard is a precomputed snapshot refreshed after Thanks mutations, publication and relevant removal operations. The daily reconciliation also rebuilds the ranks.

## Administration

All routes below require a verified administrator.

| Method | Route | Purpose |
|---|---|---|
| GET | /admin/users | List, search and filter accounts |
| PUT | /admin/users/:id/verify | Verify |
| PUT | /admin/users/:id/unverify | Revoke verification |
| PUT | /admin/users/:id/ban | Suspend |
| PUT | /admin/users/:id/restore | Restore |
| PUT | /admin/users/:id/role | Set `role` to student or admin |
| DELETE | /admin/users/:id | Remove account |
| GET | /admin/posts | Filter and paginate posts |
| PUT | /admin/posts/:id/approve | Approve completed content |
| DELETE | /admin/posts/:id | Delete post and its resources |
| GET | /admin/semesters | View academic catalog |
| GET | /admin/stats | Dashboard counts |

Administrative account mutations are audited. The API prevents administrators from disabling their own access and protects against conflicting administrative changes. Removed identities are tombstoned to prevent re-registration with the same Firebase identity.

## Errors

Typical responses use `{ "error": "..." }` with HTTP 400 for validation, 401 for missing/invalid authentication, 403 for insufficient privileges, 404 for unavailable resources, 409 for conflicts, 429 for rate limits and 503 for temporarily unavailable dependencies.

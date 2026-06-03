# 🚀 NotesShare — Enterprise-Grade Academic Knowledge Base

A highly scalable, full-stack MERN application engineered for universities and colleges. NotesShare provides a seamless, **Twitter/X-style feed** for students to share academic resources, featuring a robust, asynchronous backend architecture built to handle high throughput and ensure content safety.

## 🌟 Why This is a "Startup-Level" Product

Unlike typical CRUD applications, NotesShare is architected with industry-standard scalability and resilience patterns used by modern tech startups:

*   **⚡ Asynchronous Event-Driven Architecture (BullMQ + Redis):** File uploads are memory-intensive. Instead of blocking the main Node.js event loop, uploads are immediately offloaded to a background worker process via BullMQ. This ensures the API remains lightning-fast and responsive under heavy concurrent load.
*   **🧠 AI-Powered Content Moderation (TensorFlow.js):** Proactive safety measures using `nsfwjs` to run on-the-fly image analysis. Inappropriate content is instantly flagged and sent to an Admin moderation queue, keeping the platform safe without human intervention bottlenecks.
*   **🚀 Aggressive Caching Strategy (Redis):** Heavy read paths—like the Global Feed, Section Feeds, and Leaderboards—are cached in Redis with intelligent TTLs. This drastically reduces MongoDB read operations, lowering latency to mere milliseconds.
*   **🔄 Pre-computed Aggregations (Cron Jobs):** Complex aggregations (like the Top Contributor Leaderboard) are not calculated on the fly. A dedicated Node-Cron job pre-computes these metrics during off-peak hours and caches them, ensuring $O(1)$ read performance.
*   **☁️ Resilient Cloud Asset Pipeline:** Integration with Cloudinary for highly available edge delivery. PDF documents are automatically processed to generate optimized first-page image thumbnails dynamically, saving client-side rendering time.
*   **🛡️ Enterprise Security Posture:** 
    *   **Auth:** Firebase JWT-based stateless authentication.
    *   **Protection:** Strict Rate Limiting (DDoS protection), Helmet (HTTP headers), and robust payload sanitization (`express-validator`).
    *   **Access Control:** Strict Role-Based Access Control (RBAC) separating `student` and `admin` scopes.

---

## 🏗 System Architecture

```mermaid
graph TD
    Client["Client App (React + Vite)"]
    
    subgraph "Edge & Auth"
        Firebase["Firebase Auth"]
        Gateway["Express App / API Gateway"]
    end
    
    subgraph "Core Backend Services"
        AuthSvc["Auth Service"]
        FeedSvc["Feed Service"]
        UploadSvc["Upload Service"]
        AdminSvc["Admin & Moderation"]
        NotificationSvc["Notification Service"]
    end
    
    subgraph "Async Worker Pipeline"
        RedisQ[("Redis Queue")]
        Worker["BullMQ Worker Node"]
        TFJS["TensorFlow.js / NSFWjs"]
    end
    
    subgraph "Data & Storage Layer"
        MongoDB[("MongoDB Atlas")]
        RedisCache[("Redis Cache")]
        Cloudinary[("Cloudinary Edge CDN")]
    end

    Client -- "JWT Auth" --> Firebase
    Client -- "REST API (Rate Limited)" --> Gateway
    
    Gateway --> AuthSvc
    Gateway --> FeedSvc
    Gateway --> UploadSvc
    Gateway --> AdminSvc
    Gateway --> NotificationSvc
    
    %% Caching Layer
    FeedSvc -- "Check Cache (O(1))" --> RedisCache
    RedisCache -. "Miss" .-> MongoDB
    
    %% Async Upload Flow
    UploadSvc -- "Enqueue Job" --> RedisQ
    RedisQ -- "Consume Job" --> Worker
    Worker -- "Validate Content" --> TFJS
    Worker -- "Upload & Transform" --> Cloudinary
    Worker -- "Persist Metadata" --> MongoDB
    
    %% Cron Jobs
    Cron[Leaderboard Cron Job] -. "Pre-compute Aggregations" .-> MongoDB
    Cron -. "Update Cache" .-> RedisCache
```

---

## 📁 Clean Architecture (Project Structure)

The backend strictly adheres to a **Controller-Service-Model** pattern, ensuring absolute separation of concerns, testability, and modularity.

```text
notes-share/
├── backend/
│   ├── src/
│   │   ├── config/         # DB, Redis, Firebase, Cloudinary singletons
│   │   ├── middleware/     # Auth, Multer, Rate Limiting, Validation (express-validator)
│   │   ├── models/         # Mongoose Schemas (User, Post, Notification, Leaderboard)
│   │   ├── routes/         # Express Routers (Controllers)
│   │   ├── services/       # Core Business Logic (Fat Models, Skinny Controllers)
│   │   ├── workers/        # BullMQ Background Processors
│   │   ├── jobs/           # Scheduled Tasks (Cron)
│   │   └── server.js       # Express entry point
├── frontend/
│   ├── src/
│   │   ├── api/            # Axios singleton with interceptors
│   │   ├── components/     # Reusable UI components
│   │   ├── pages/          # View layer
│   │   ├── context/        # React Context (Auth, Theme)
│   │   └── index.css       # Custom Design System
```

## 🚀 Quick Start

### Prerequisites
- Node.js 18+
- MongoDB (local or Atlas)
- Redis (local or Upstash Cloud)

### 1. Install Dependencies
```bash
npm run install:all
```

### 2. Configure Environment
```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
# Edit both .env files with your credentials (Firebase, Cloudinary, MongoDB, Redis)
```

### 3. Run Development Server
```bash
npm run dev
```
Starts both backend (`:5000`) and frontend (`:5173`) concurrently.

## 📡 Core API Capabilities

| Method | Endpoint | Auth Level | Description |
|--------|----------|------------|-------------|
| GET | `/api/posts/section/:section` | `Verified` | Highly cached feed for specific college sections. |
| GET | `/api/posts/global` | `Verified` | Global feed powered by Redis cache. |
| POST | `/api/posts/upload` | `Verified` | Async endpoint. Enqueues files, returns immediate 202 Ack. |
| GET | `/api/leaderboard` | `Any` | Fetches pre-computed $O(1)$ top contributors list. |
| PUT | `/api/admin/posts/:id/approve` | `Admin` | Moderation endpoint for flagged/NSFW content. |

## 🔒 Security Posture
- **Identity:** Stateless JWT verification via Firebase Admin SDK.
- **DDoS Mitigation:** strict IP-based rate limiting (`express-rate-limit`).
- **Data Integrity:** Schema validation via `express-validator` prevents NoSQL injection and malformed payloads.
- **Resource Protection:** Payload size limits (10MB) and strict MIME type filtering at the multer layer.

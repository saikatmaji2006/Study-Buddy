# 🚀 StudyBuddy — Scalable Full-Stack Academic Knowledge Sharing Platform

> A production-oriented, full-stack platform engineered to solve academic resource fragmentation through secure content sharing, intelligent moderation, asynchronous processing, and high-performance data delivery.

StudyBuddy is far more than a CRUD-based notes-sharing application. It is designed using backend engineering principles commonly found in modern web platforms, including event-driven processing, distributed caching, AI-powered moderation, role-based access control, cloud-native asset management, and performance-focused architecture.

The platform enables students to discover, share, and manage academic resources through a Twitter/X-style feed while ensuring content quality, platform safety, and system scalability.

---

# 🎯 Problem Statement

Academic resources are often scattered across WhatsApp groups, Telegram channels, personal drives, and classroom chats.

This creates several challenges:

- Difficulty discovering quality resources
- Duplicate content sharing
- No moderation or verification mechanisms
- Spam and inappropriate uploads
- Slow retrieval as content volume grows

StudyBuddy addresses these challenges through:

- Centralized academic resource sharing
- Controlled publishing workflows
- AI-assisted moderation
- Fast content discovery
- Scalable backend infrastructure

---

# ✨ Core Highlights

### Architecture & Scalability

- ⚡ Asynchronous file processing using BullMQ + Redis
- ⚡ Event-driven upload pipeline
- ⚡ Redis-backed feed caching
- ⚡ Precomputed leaderboard aggregations
- ⚡ Cloud-native media delivery via Cloudinary
- ⚡ Queue-based workload isolation

### Trust & Safety

- 🛡 Admin-controlled user verification workflow
- 🛡 AI-powered NSFW content detection
- 🛡 Role-Based Access Control (RBAC)
- 🛡 Automated content flagging
- 🛡 Secure publishing pipeline

### Security

- 🔒 Firebase JWT Authentication
- 🔒 Express Validator request validation
- 🔒 Helmet security headers
- 🔒 Rate limiting & abuse prevention
- 🔒 Secure file upload validation

### Engineering Practices

- 📦 Controller-Service-Model architecture
- 📦 Separation of concerns
- 📦 Background worker processing
- 📦 Cached read-heavy endpoints
- 📦 Modular backend design

---

# 🏗 System Architecture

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

# ⚡ High-Performance Upload Pipeline

Traditional upload systems often perform all processing during the request lifecycle:

```text
Upload Request
      ↓
File Processing
      ↓
Image Analysis
      ↓
Cloud Upload
      ↓
Database Write
      ↓
Response
```

This blocks the request thread and increases latency.

StudyBuddy adopts an asynchronous architecture:

```text
Upload Request
      ↓
Enqueue Job
      ↓
202 Accepted
      ↓

Background Worker
      ↓
NSFW Analysis
      ↓
Cloudinary Upload
      ↓
Database Persistence
```

Benefits:

- Fast API responses
- Improved concurrency
- Non-blocking Node.js execution
- Better scalability under load
- Worker isolation for heavy workloads

---

# 🛡 Trust & Safety Architecture

A major design goal of StudyBuddy is ensuring resource quality and platform safety.

Unlike traditional resource-sharing systems where any registered user can immediately publish content, StudyBuddy implements a controlled publishing workflow.

---

## Stage 1 — User Verification

Every newly registered user enters a pending state.

```text
Student Registration
         ↓
Pending User
         ↓
Admin Review
         ↓
Verified User
```

Only verified users can publish academic resources.

Benefits:

- Prevents spam accounts
- Controls platform access
- Ensures accountability
- Maintains content quality

---

## Stage 2 — AI-Powered Content Moderation

Every uploaded image is automatically analyzed before publication.

```text
Upload
   ↓
BullMQ Worker
   ↓
TensorFlow.js
   ↓
NSFW Classification
   ↓
Safe / Flagged
```

Flagged content is routed for administrator review.

Benefits:

- Automated moderation
- Reduced manual review workload
- Safer platform environment
- Prevention of inappropriate uploads

---

# 📊 Redis Caching Strategy

Read-heavy endpoints are aggressively cached.

### Cached Endpoints

- Global Feed
- Section Feed
- Leaderboard
- Frequently accessed metadata

Workflow:

```text
Client Request
       ↓

    Redis

 Cache Hit?
   ↓     ↓

 YES     NO
  ↓       ↓

Response MongoDB
            ↓

        Store Cache
            ↓

         Response
```

Benefits:

- Reduced database load
- Faster response times
- Improved scalability
- Better user experience

---

# 🏆 Precomputed Leaderboards

Leaderboard generation is computationally expensive when performed on every request.

Instead of:

```text
Request
   ↓
Aggregation Query
   ↓
Response
```

StudyBuddy uses scheduled computation:

```text
Cron Job
    ↓
Compute Rankings
    ↓
Store in Redis
    ↓

Request
    ↓
O(1) Retrieval
```

Benefits:

- Consistent performance
- Reduced aggregation overhead
- Faster response delivery

---

# ☁️ Cloud Asset Pipeline

Media assets are managed through Cloudinary.

Features:

- Global CDN delivery
- Automatic asset optimization
- Image transformations
- PDF thumbnail generation
- Reduced frontend processing

Pipeline:

```text
Upload
   ↓
Worker
   ↓
Cloudinary
   ↓
Thumbnail Generation
   ↓
Metadata Storage
```

---

# 🔒 Security Architecture

Security is integrated throughout the platform.

## Authentication

- Firebase Authentication
- JWT Verification
- Stateless request validation

## Authorization

Role-based access control:

```text
Guest
   ↓

Student
   ↓

Verified Student
   ↓

Administrator
```

Permissions are enforced at route and service layers.

---

## API Protection

Implemented safeguards include:

- Rate limiting
- Request validation
- Payload size restrictions
- MIME type validation
- Helmet security headers

---

# 📡 Feature Overview

## Student Features

- Academic resource sharing
- Twitter/X-style feed
- Section-specific feeds
- Resource discovery
- Search functionality
- Personal profile
- Notifications
- Leaderboards

---

## Administrator Features

- User verification
- User management
- Post moderation
- Content approval
- Flag review system
- Dashboard analytics

---

## Platform Features

- Async processing
- AI moderation
- Redis caching
- Queue architecture
- Cloud storage
- Secure authentication
- Role-based authorization

---

# 📂 Project Structure

The backend follows a Controller-Service-Model architecture.

```text
study-buddy/

├── backend/
│
├── src/
│   ├── config/
│   ├── middleware/
│   ├── models/
│   ├── routes/
│   ├── services/
│   ├── workers/
│   ├── jobs/
│   └── server.js
│
├── frontend/
│
├── src/
│   ├── api/
│   ├── components/
│   ├── pages/
│   ├── context/
│   └── styles/
```

### Architectural Principles

- Thin Controllers
- Service-Oriented Business Logic
- Background Worker Isolation
- Separation of Concerns
- Reusable Middleware
- Modular Design

---

# 🛠 Technology Stack

| Layer | Technology |
|---------|------------|
| Frontend | React.js |
| Build Tool | Vite |
| Backend | Node.js |
| API Framework | Express.js |
| Database | MongoDB Atlas |
| Cache | Redis |
| Queue System | BullMQ |
| Authentication | Firebase Auth |
| Authorization | RBAC |
| AI Moderation | TensorFlow.js |
| NSFW Detection | NSFWJS |
| Media Storage | Cloudinary |
| Scheduling | Node-Cron |
| Validation | Express Validator |
| Security | Helmet |
| Rate Limiting | Express Rate Limit |

---

# 💡 Engineering Decisions

## Why BullMQ?

Heavy uploads should not block the request lifecycle.

BullMQ allows expensive tasks such as:

- NSFW analysis
- Image processing
- Cloud uploads

to execute asynchronously.

---

## Why Redis?

Feed retrieval is significantly more frequent than content creation.

Redis reduces database pressure and improves latency.

---

## Why Precomputed Aggregations?

Leaderboards are read frequently but change relatively slowly.

Computing rankings ahead of time shifts expensive work away from user requests.

---

## Why Verification-Based Publishing?

Educational platforms require trust.

Verification ensures:

- Higher content quality
- Reduced abuse
- Controlled platform growth

---

# 🚀 Future Improvements

- Dockerized deployment
- CI/CD pipelines using GitHub Actions
- Automated testing suite
- Real-time notifications via WebSockets
- Distributed worker scaling
- Analytics dashboard
- Recommendation engine
- Search indexing with Elasticsearch
- AI Powered Tutor

---

# 🚀 Local Development

## Prerequisites

- Node.js 18+
- MongoDB Atlas / Local MongoDB
- Redis
- Firebase Project
- Cloudinary Account

---

## Installation

```bash
npm run install:all
```

---

## Environment Setup

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Configure:

- MongoDB URI
- Redis URL
- Firebase Credentials
- Cloudinary Credentials

---

## Start Development

```bash
npm run dev
```

Runs:

Frontend → http://localhost:5173

Backend → http://localhost:5000

---

# 👨‍💻 Key Engineering Concepts Demonstrated

- Distributed Caching
- Event-Driven Processing
- Queue-Based Architectures
- AI-Assisted Moderation
- Role-Based Access Control
- Secure Authentication
- Background Workers
- Cloud Asset Management
- System Scalability
- Backend Performance Optimization

---

## If you found this project interesting, feel free to explore the architecture, open issues, or contribute.

Built with a focus on scalable backend engineering, platform safety, and production-oriented system design.

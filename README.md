
# FlagDeck

FlagDeck is a real-time feature flag management platform that enables controlled feature releases without application redeployment. It provides a centralized dashboard, isolated project environments, deterministic percentage rollouts, and a custom server-side Node.js SDK.

![React](https://img.shields.io/badge/React-20232A?logo=react&logoColor=61DAFB)
![Node.js](https://img.shields.io/badge/Node.js-339933?logo=nodedotjs&logoColor=white)
![GraphQL](https://img.shields.io/badge/GraphQL-E10098?logo=graphql&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-010101?logo=socketdotio&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white)
![Tests](https://img.shields.io/badge/Tests-25%20passing-brightgreen)

## Features

- **Feature Flags:** Boolean flags, kill switches, percentage rollouts and user allowlists.
- **Multi-Project Management:** Independent Development, Staging and Production environments.
- **Deterministic Rollouts:** Stable user assignments using SHA-256 hashing.
- **Rollout Visualization:** Interactive eligibility previews for 40 simulated users.
- **User Eligibility Checker:** Inspect user buckets and minimum rollout requirements before saving changes.
- **Real-Time Synchronization:** Socket.IO notifications with ETag-based polling fallback.
- **Custom Node.js SDK:** In-memory evaluation with zero network requests per flag check.
- **Fault Tolerance:** Last-known configuration fallback during backend outages.
- **Optimistic Locking:** Version-based concurrency control.
- **Audit Logs:** Transactional change history with pagination.
- **SDK Security:** Environment-scoped keys, hashed storage and revocation.
- **Dashboard:** Custom dropdowns, live connection status and persistent light/dark themes.

## Tech Stack

| Component | Technology |
|---|---|
| Frontend | React, Vite, CSS |
| Backend | Node.js, Express |
| Admin API | Apollo Server, GraphQL |
| SDK API | REST |
| Database | PostgreSQL |
| Real-Time Communication | Socket.IO |
| Authentication | JWT |
| Feature Evaluation | SHA-256 |
| Testing | Vitest |
| Infrastructure | Docker, GitHub Actions |
| Package Management | npm Workspaces |

## Architecture

```mermaid
flowchart TD
    A[React Dashboard]
    B[FlagDeck Backend]
    C[(PostgreSQL)]
    D[Node.js SDK]
    E[Demo Shop Server]
    F[Demo Shop Browser]

    A -->|GraphQL| B
    B -->|SQL Transactions| C
    B -->|Socket.IO| A
    B -->|Change Notifications| D
    D -->|REST Snapshot Requests| B
    E -->|Local Flag Evaluation| D
    F -->|HTTP Polling| E
```

The backend stores feature configurations in PostgreSQL. SDK clients retrieve environment-specific snapshots and evaluate flags locally.

Socket.IO announces configuration changes, while conditional polling and reconnection provide synchronization recovery.

## Getting Started

### Prerequisites

- Node.js 20+
- npm
- Docker and Docker Compose

### Installation

```bash
git clone https://github.com/ybuisbuevap/FlagDeck.git
cd FlagDeck
npm install
docker compose up -d
```

Create `backend/.env` using `backend/.env.example` as a reference.

```env
PORT=4000
DATABASE_URL=postgres://postgres:postgres@localhost:5433/flagdeck
JWT_SECRET=replace-with-development-secret
CORS_ORIGINS=http://localhost:5173
TRUST_PROXY=0
```

The Docker container exposes PostgreSQL on host port `5433`.

### Database Initialization

```bash
npm run migrate
npm run seed
```

The seed script creates an administrator, initial feature flags and a local demo SDK key.

### Run Locally

Run each command in a separate terminal:

```bash
npm run dev:backend
npm run dev:frontend
npm run dev:shop
```

| Service | URL |
|---|---|
| Dashboard | http://localhost:5173 |
| Backend | http://localhost:4000 |
| GraphQL | http://localhost:4000/graphql |
| Demo Shop | http://localhost:3000 |

Default local credentials: `admin / admin12345`.

Use secure credentials for production deployments.

## Demo Shop

The demo shop demonstrates how applications consume feature flags without redeployment.

| Flag | Behaviour |
|---|---|
| `holiday-banner` | Controls the promotional banner |
| `new-buy-button` | Switches between Add to cart and Buy now |
| `checkout-enabled` | Controls checkout availability |

Adjust a flag in the dashboard and save the configuration. The demo shop receives updated rules through its server-side SDK.

The dashboard includes an interactive rollout visualization and user eligibility checker. Unsaved changes can be previewed without affecting the consumer application.

## Deterministic Rollouts

Feature evaluation follows this order:

1. Missing flag returns the configured default.
2. Disabled flag returns false.
3. Allowlisted user returns true.
4. User bucket below the rollout percentage returns true.
5. Otherwise, return false.

Each user receives a deterministic bucket between 0 and 99:

```text
hash = SHA-256(flagKey + ":" + userId)
bucket = unsigned integer from first 4 hash bytes % 100
eligible = bucket < rolloutPercentage
```

The minimum rollout required by hashing is `bucket + 1`.

Identical inputs always produce identical buckets. Increasing a rollout percentage adds eligible users without removing previously eligible users, provided other rules remain unchanged.

The visualization uses 40 simulated users, not actual customer analytics.

## Configuration Synchronization

```mermaid
sequenceDiagram
    participant Dashboard
    participant Backend
    participant PostgreSQL
    participant SDK

    Dashboard->>Backend: Update flag with expected version
    Backend->>PostgreSQL: Update flag, version and audit log
    PostgreSQL-->>Backend: Commit transaction
    Backend-->>SDK: flags:changed
    SDK->>Backend: GET /sdk/flags
    Backend-->>SDK: Snapshot and ETag
    SDK->>SDK: Replace in-memory snapshot
```

Notifications are emitted only after a successful database commit.

SDK clients fetch updated snapshots when notified. Missed notifications are recovered through periodic polling or reconnection. Unchanged snapshots return HTTP `304 Not Modified`.

The SDK continues evaluating flags using its last-known snapshot during backend outages.

## SDK Usage

The SDK is available as a local npm workspace package, `@flagdeck/sdk`.

```javascript
import { FlagClient } from "@flagdeck/sdk";

const flags = new FlagClient({
  url: process.env.FLAGDECK_URL,
  sdkKey: process.env.FLAGDECK_SDK_KEY,
  pollIntervalMs: 30000,
});

await flags.init();

if (flags.isEnabled("new-buy-button", "user42")) {
  // Enable the new feature.
}

const checkoutEnabled = flags.isEnabled(
  "checkout-enabled",
  "user42",
  true
);

flags.on("change", ({ version }) => {
  console.log("Configuration updated:", version);
});
```

The third argument of `isEnabled()` specifies the fallback value.

The SDK is designed for server-side applications to keep configuration rules and credentials away from browsers.

## Projects and Environments

Each project contains Development, Staging and Production environments with independent flags, SDK keys, configuration versions and audit histories.

Environment scopes follow the format `projectId:environment`.

Examples: `default:production` and `shop-app:development`.

SDK access is determined by the scope associated with its authenticated key. Identical flag keys can have different configurations across environments.

## API

### GraphQL Administration API

Endpoint: `POST /graphql`

Authenticated requests require `Authorization: Bearer <admin-jwt>`.

**Queries**

- `me`, `projects`
- `flags(scope)`, `flag(key, scope)`
- `sdkKeys(scope)`
- `evaluate(key, entityKey, scope)`
- `auditLogs(scope, limit, beforeId)`

**Mutations**

- `login`, `createProject`, `renameProject`
- `createFlag`, `updateFlag`, `deleteFlag`
- `createSdkKey`, `revokeSdkKey`

### SDK REST API

```http
GET /sdk/flags
Authorization: Bearer <sdk-key>
If-None-Match: <previous-etag>
```

Socket.IO event: `flags:changed`.

SDK clients receive notifications for their assigned environment only.

## Engineering Decisions

- **Local Evaluation:** In-memory SDK snapshots eliminate network requests for individual evaluations.
- **Transactional Writes:** Flag mutations, environment version increments and audit records commit atomically.
- **Optimistic Locking:** Expected flag versions prevent concurrent updates from silently overwriting each other.
- **Consistent Lock Ordering:** Reduces deadlock risks during concurrent mutations.
- **Environment Versioning:** Independent counters isolate configuration changes.
- **Notification-Based Synchronization:** Sockets announce changes instead of transmitting complete configurations.
- **Security:** JWT authentication, rate-limited login, hashed SDK keys and scoped authorization.

## Testing

FlagDeck includes 25 automated unit and integration tests.

| Test Suite | Tests |
|---|---:|
| Feature Evaluation | 7 |
| Projects and Environments | 4 |
| SDK | 8 |
| Flag Operations | 4 |
| GraphQL API | 2 |
| **Total** | **25** |

Tests cover deterministic distribution across 100,000 users, concurrent mutations, environment isolation, optimistic locking, SDK synchronization, authentication, key revocation and outage recovery.

```bash
docker compose up -d
npm test
npm run build
```

Backend integration tests use an isolated PostgreSQL database named `flagdeck_test`. Override its connection using `DATABASE_URL_TEST` when necessary.

GitHub Actions runs the tests and production build on pushes to `main` and pull requests.

## Deployment

| Component | Platform |
|---|---|
| Dashboard | Vercel |
| Backend | Render |
| Demo Shop | Render |
| Database | Neon / Render PostgreSQL |

### Backend

Deploy from the repository root with `npm ci` and start using `npm run start -w backend`.

Configure `DATABASE_URL`, `JWT_SECRET`, `CORS_ORIGINS`, `NODE_ENV=production` and `TRUST_PROXY=1`.

Apply migrations before startup and initialize the administrator with secure credentials.

### Dashboard

Deploy the `frontend` workspace as a Vite application. Set `VITE_API_URL` to the deployed backend URL.

### Demo Shop

Deploy from the repository root using `npm run start -w demo-shop`. Configure `FLAGDECK_URL` and an environment-scoped `FLAGDECK_SDK_KEY`.

Never commit production credentials or SDK keys.

## Project Structure

```text
FlagDeck/
├── backend/
│   ├── src/
│   ├── migrations/
│   ├── scripts/
│   └── tests/
├── frontend/
│   └── src/
│       ├── components/
│       ├── hooks/
│       └── pages/
├── demo-shop/
│   ├── public/
│   └── server.js
├── packages/
│   ├── sdk/
│   └── shared/
├── .github/workflows/
├── docker-compose.yml
├── package.json
└── README.md
```

## Current Limitations

- Boolean flags only, with percentage and allowlist targeting.
- Single trusted administrator team without RBAC or organization tenancy.
- Socket.IO coordination is limited to a single backend instance.
- SDK snapshots are not persisted across application restarts.
- No automatic environment promotion or project deletion.
- Simulated rollout coverage rather than production usage analytics.

## Future Improvements

- Role-based access control.
- Advanced targeting and multivariate flags.
- Scheduled feature releases.
- Environment promotion.
- Persistent SDK snapshot caching.
- Distributed Socket.IO coordination using Redis.
- Feature usage analytics.


## Live Demo

| Service | URL |
|---|---|
| Admin Dashboard | [Open Dashboard](https://flagdeck-app.vercel.app) |
| Demo Shop | [Open Demo Shop](https://flagdeck-demo-shop.onrender.com) |
| Backend Health | [API Status](https://flagdeck.onrender.com/health) |

The dashboard requires administrator authentication.
The demo shop is publicly accessible.

Note: Render free-tier services may experience cold starts
after periods of inactivity.

# CampusGenie — Smart AI-Powered Campus Assistant

CampusGenie is a full-stack student web application providing general academic AI chat, college-specific Retrieval-Augmented Generation (RAG) from approved college documents, an AI Study Planner, a trusted College Events Assistant, a Notice Scanner & OCR assistant, voice input/speech output, and multilingual support (English, Hindi, and Kannada).

CampusGenie is designed strictly for the **Student** interactive user role and preserves clean separation between student workflows and administrative/ERP systems.

---

## 1. Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite 8, Tailwind CSS v4 |
| Backend | Node.js 22+, Express 4, TypeScript |
| AI & Embeddings | `@google/genai` (`gemini-helium` / `gemini-4-hydrogen` / `gemini-3.5-flash-lite`, `gemini-embedding-2`) |
| Application Database | MongoDB Atlas (`mongodb@^8.0.0`) with JSON Schema validation and indexes |
| Vector Database | Pinecone (`@pinecone-database/pinecone@^10.1.0`) with per-college namespaces |
| Frontend Hosting Target | Vercel |
| Backend Hosting Target | Render (or unified Node + Express service) |

---

## 2. Installation & Local Setup

### Prerequisites
- Node.js 22+
- npm or Bun

### Install Dependencies
```bash
npm install
```

### Run Development Server
```bash
npm run dev
```
The unified Express + Vite middleware server listens on `http://localhost:3000`.

### Production Build & Start
```bash
npm run build
NODE_ENV=production npm start
```

---

## 3. Environment Variables

Configure secrets strictly in server-side environment variables (never prefix private keys with `VITE_`). See `.env.example` for defaults.

### Server-Only Variables
| Variable | Required | Default | Description |
|---|---|---|---|
| `GEMINI_API_KEY` | Required for AI & embeddings | — | Google Gemini API key (`@google/genai`) |
| `MONGODB_URI` | Required for live persistence | — | MongoDB Atlas connection string (`mongodb+srv://...`) |
| `MONGODB_DB_NAME` | Optional | `campusgenie` | MongoDB database name |
| `PINECONE_API_KEY` | Required for live vector RAG | — | Pinecone API key |
| `PINECONE_INDEX` | Optional | `campusgenie-knowledge` | Pinecone index name (cosine metric, matching dimensions) |
| `PINECONE_INDEX_HOST` | Optional | — | Direct Pinecone index host URL |
| `PINECONE_EMBEDDING_DIMENSION` | Optional | `768` | Vector dimension (`64`–`3072`) |
| `GEMINI_EMBEDDING_MODEL` | Optional | `gemini-embedding-2` | Embedding model alias |
| `AUTH_SESSION_SECRET` | Recommended in production | Ephemeral CSPRNG | HMAC-SHA256 signing secret (min 16 chars) for student session tokens |
| `GEMINI_MODEL` | Optional | `gemini-helium` | Allowlisted text generation model (`gemini-helium`, `gemini-4-hydrogen`, `gemini-3.5-flash-lite`) |
| `GEMINI_TIMEOUT_MS` | Optional | `20000` | AI request timeout in ms |
| `PINECONE_TIMEOUT_MS` | Optional | `15000` | Vector operation timeout in ms |
| `AI_RATE_LIMIT_MAX` | Optional | `20` | Max requests per IP window |
| `AI_RATE_LIMIT_WINDOW_MS` | Optional | `60000` | Rate-limit window in ms |
| `RAG_TOP_K` | Optional | `4` | Max chunks retrieved per query |
| `RAG_MIN_SCORE` | Optional | `0.15` | Minimum similarity threshold |
| `CORS_ALLOWED_ORIGINS` | Split-hosting only | — | Comma-separated frontend origins allowed for cross-origin API access (e.g. Vercel URL) |
| `APP_URL` | Optional | — | Public application URL automatically included in CORS allowlist |
| `PORT` | Optional | `3000` | HTTP port |

### Client Build Variables (Public Only)
| Variable | Default | Description |
|---|---|---|
| `VITE_API_BASE_URL` | `/api` | Backend API base URL (set to Render API URL when hosting frontend separately on Vercel) |
| `VITE_DATA_SOURCE` | `mock` | Set to `api` to connect all auth, profile, conversations, study plans, and events to Express + MongoDB |
| `VITE_CHAT_MODE` | `api` | Chat completion transport (`api` or `mock`) |
| `VITE_API_TIMEOUT_MS` | `10000` | Client fetch timeout in ms |

---

## 4. Architecture Overview

- **Frontend (`src/`)**: Feature-organized React SPA (`pages/`, `components/`, `context/`, `hooks/`, `services/`, `api/`, `repositories/`, `types/`, `utils/`). Holds bearer tokens strictly in React/JS memory (never `localStorage` or `sessionStorage`).
- **Backend (`server/`)**:
  - `server/app.ts` & `server/routes/*`: REST endpoints with origin-allowlist CORS, rate limiting, bearer token verification, and centralized error handling.
  - `server/auth/*`: `scrypt` password hashing, HMAC-SHA256 bearer session tokens, essential-fields-only registration.
  - `server/ai/*`: Gemini orchestration (`@google/genai`), prompt-injection boundaries, language detection (`en`, `hi`, `kn`), and student-facing citation stripping.
  - `server/documents/*`, `server/embeddings/*`, `server/pinecone/*`, `server/rag/*`: Document validation/chunking, `gemini-embedding-2` generation/L2 normalization, college-namespaced Pinecone storage/retrieval, and MongoDB `approved` document verification.
  - `server/db/*`: MongoDB Atlas connection lifecycle, schema validators, indexes, and tenant/user-scoped repositories.
  - `server/studyPlanner/*`, `server/events/*`, `server/notices/*`, `server/profile/*`, `server/conversations/*`: Domain validation and orchestration services.

---

## 5. REST API Reference

| Group | Endpoints | Auth | Purpose |
|---|---|---|---|
| Health | `GET /api/health` | Public | Non-secret status for Gemini, MongoDB, and Pinecone |
| Auth | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/session`, `POST /api/auth/recover` | Public / Bearer | Student sign-up, sign-in, session lookup, password recovery |
| Profile | `GET/PATCH /api/profile`, `GET/PATCH /api/profile/preferences`, `POST /api/profile/delete-request` | Bearer | Student profile, language preference, deletion status |
| Assistant & RAG | `POST /api/assistant/ask`, `POST /api/knowledge/ask` | Optional / Bearer | General chat, multilingual Q&A, college-scoped RAG |
| Documents | `GET /api/documents`, `GET /api/documents/:id`, `POST /api/documents/ingest`, `PUT /api/documents/:id`, `DELETE /api/documents/:id` | Bearer | Trusted college document ingestion and Pinecone lifecycle |
| Conversations | `GET/POST /api/conversations`, `GET/PATCH/DELETE /api/conversations/:id`, `GET/POST /api/conversations/:id/messages` | Bearer | Saved conversation threads and messages |
| Study Planner | `POST /api/study-plans/generate`, `GET/POST /api/study-plans`, `PATCH/DELETE /api/study-plans/:id` | Optional / Bearer | Conflict-checked AI timetable generation and persistence |
| Events | `GET /api/events`, `GET /api/events/:id`, `POST /api/events/ask`, `GET/POST /api/saved-events`, `DELETE /api/saved-events/:eventId` | Optional / Bearer | College-scoped event lookup, grounded Q&A, and bookmarks |
| Notice Scanner | `POST /api/notices/scan` | Public (rate-limited) | OCR extraction and structured notice summary |
| Feedback | `GET/POST /api/feedback` | Bearer | Student response ratings and comments |

---

## 6. Database & Vector Index Design

- **MongoDB Atlas Collections (`server/db/schemas.ts`)**: `users`, `student_profiles`, `colleges`, `college_memberships`, `conversations`, `messages`, `documents`, `study_plans`, `events`, `saved_events`, `feedback`.
- All collections apply `$jsonSchema` validation (`moderate`) and query indexes on `email`, `userId`, `collegeId`, `updatedAt`, `startAt`, and `status`.
- **Pinecone**: One namespace per college (`college-<collegeId>`), cosine similarity metric, metadata fields (`collegeId`, `documentId`, `documentTitle`, `sourceFilename`, `category`, `version`, `chunkIndex`, `page`, `section`, `text`).

---

## 7. Deployment Instructions

### Option A: Split Hosting (Vercel Frontend + Render Backend)
1. **MongoDB Atlas**: Create a cluster, restrict network access, create database user, and copy `MONGODB_URI`.
2. **Pinecone**: Create a cosine index (`dimension: 768` for `gemini-embedding-2`) and copy `PINECONE_API_KEY` + `PINECONE_INDEX`.
3. **Render (Backend)**:
   - Build command: `npm install && npm run build`
   - Start command: `NODE_ENV=production npm start`
   - Environment variables: `NODE_ENV=production`, `GEMINI_API_KEY`, `MONGODB_URI`, `MONGODB_DB_NAME`, `PINECONE_API_KEY`, `PINECONE_INDEX`, `AUTH_SESSION_SECRET`, `CORS_ALLOWED_ORIGINS=https://<your-vercel-domain>`.
   - Health check path: `/api/health`.
4. **Vercel (Frontend)**:
   - Build command: `npm run build`
   - Output directory: `dist`
   - Environment variables: `VITE_API_BASE_URL=https://<your-render-service>/api`, `VITE_DATA_SOURCE=api`, `VITE_CHAT_MODE=api`.

### Option B: Unified Full-Stack Service
Run `npm run build` followed by `NODE_ENV=production npm start`. Express serves `/api/*` and the compiled `dist/` SPA bundle on `PORT` (default `3000`).

---

## 8. Testing & Verification

```bash
# Type check & production bundle
npm run lint
npm run build

# Stage-by-stage automated test suite
npx tsx --test tests/stage*.test.ts
```

---

## 9. Known Limitations

- **Live External Credentials**: In environments where `MONGODB_URI` or `PINECONE_API_KEY` are unset, the server falls back to in-memory mock repositories/retrieval and surfaces safe non-configured states in `/api/health`.
- **College Membership Assignment**: Newly self-registered student accounts start unassigned to a college until linked via `college_memberships`; unassigned accounts receive safe fallbacks on college-specific RAG and event queries.
- **Document & OAuth Scope**: Document ingestion extracts `txt`/`md` text directly (PDF/DOCX binary extraction and private object-storage integration remain external operational tasks). Google OAuth UI displays a configuration notice until Google client credentials are connected.
- **Notice OCR & Voice Support**: Voice input/output relies on browser Web Speech APIs (`SpeechRecognition` / `speechSynthesis`), and Notice Scanner requires `GEMINI_API_KEY` on the server.
- **Rate Limiting**: In-memory fixed-window rate limiting applies per server instance; horizontal multi-instance scaling should use a shared Redis store.

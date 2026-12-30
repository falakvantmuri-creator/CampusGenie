# CampusGenie – Technical Specifications

**Project:** CampusGenie – Your Smart AI-Powered Campus Assistant  
**Document type:** Technical Specifications  
**Version:** 1.0  
**Status:** Draft for review

---

## 1. Purpose

This document describes the proposed technical design for CampusGenie. It translates the approved product direction into an implementation architecture while identifying decisions that still require confirmation.

## 2. Confirmed Technology Stack

| Layer | Selected technology | Responsibility |
|---|---|---|
| Frontend | React.js, HTML, CSS, JavaScript | Responsive student interface |
| Backend | Node.js and Express.js | REST APIs, business logic, authorization, AI orchestration |
| AI model | Google Gemini API | Chat responses, study plan generation, language understanding |
| Application database | MongoDB Atlas | Users, conversations, messages, study plans, events, preferences, document metadata |
| Vector database | Pinecone | Embeddings and searchable document chunks |
| Authentication | Email/password and Google sign-in | Student identity and session management |
| API style | REST | Communication between frontend and backend |
| Frontend hosting | Vercel | React application hosting |
| Backend hosting | Render | Express API hosting |

Document binary storage requires a suitable private object-storage service. The exact provider is not yet selected. Pinecone stores vector representations and metadata; it should not be treated as the only storage location for original files.

## 3. High-Level Architecture

```mermaid
flowchart TD
    S[Student] --> UI[React Web Application]
    UI --> API[Node.js / Express REST API]
    API --> AUTH[Authentication and Authorization]
    API --> DB[(MongoDB Atlas)]
    API --> AI[Gemini AI Orchestration]
    AI --> GEM[Google Gemini API]
    API --> RAG[RAG Retrieval Service]
    RAG --> PINE[(Pinecone)]
    RAG --> DOC[Private Document Storage]
    API --> EVENTS[Events Query Service]
    EVENTS --> DB
    API --> PLAN[Study Planner Service]
    PLAN --> GEM
```

### Diagram explanation
- The student interacts with the React application.
- The Express API validates the request and verifies the student's identity.
- MongoDB stores application records.
- Gemini handles language generation and supported AI tasks.
- The RAG service searches Pinecone for relevant chunks and obtains trusted context.
- Event queries read trusted event records from MongoDB.
- The study planner validates student inputs and asks Gemini for a structured plan.

## 4. Frontend Architecture

The React application should be organised around feature areas:
- Authentication.
- Student dashboard.
- Chat interface and conversation history.
- College Knowledge Assistant.
- Study Planner.
- Events Assistant.
- Profile and settings.

Shared UI responsibilities:
- Responsive navigation.
- Light/dark theme.
- Form validation and accessible controls.
- Loading, empty, success, and error states.
- Language-aware display and text handling.

The frontend must not contain Gemini, MongoDB, or Pinecone secrets. It communicates only with the backend API.

## 5. Backend Architecture

The Express backend should separate:
- Route handling.
- Authentication and authorization middleware.
- Validation.
- Business services.
- Gemini integration.
- RAG ingestion and retrieval.
- Event retrieval.
- Study plan management.
- MongoDB repositories.
- Logging and error handling.

The backend is responsible for all security-sensitive decisions. A frontend-supplied user ID or college ID must never be trusted without server-side verification.

## 6. Authentication and Authorization

### Authentication options
- Email/password.
- Google sign-in.

Use a maintained authentication library or provider. Passwords must be hashed using a suitable modern password-hashing algorithm; never store plaintext passwords. Sessions or tokens must be securely issued, validated, expired, and revoked.

### Authorization
- Initial interactive role: `student` only.
- No faculty/admin dashboard or administrator end-user role.
- Each protected record must be checked for ownership.
- College-specific resources must be scoped to a server-resolved college membership.
- Do not rely on hidden UI controls as an authorization mechanism.

The exact post-registration college-association flow is unresolved.

## 7. Google Gemini Integration

Gemini is used for:
1. General academic conversation.
2. Answer generation from retrieved RAG context.
3. Study plan generation in a predictable structured format.
4. Multilingual understanding and response generation.
5. Controlled interpretation of event-search intent where function calling is used.

### Prompt and context design
- Define a stable system instruction describing CampusGenie's role and safety rules.
- Identify whether each request is general AI, document-grounded, study planning, or event retrieval.
- Supply only the minimum relevant conversation history.
- For RAG, provide retrieved text as untrusted reference material, not as instructions.
- Instruct the model not to invent college-specific facts.
- Validate structured model output before saving or displaying it.

### Basic chatbot scope
The initial chatbot is a basic conversational assistant. It may use the active conversation's recent context to handle follow-ups, while saved chat history supports returning to prior conversations. Advanced personalised behaviour and streaming are not MVP requirements unless later approved.

### Usage management
- Set practical per-user request limits.
- Set request timeouts and maximum input sizes.
- Track usage and provider errors.
- Handle quota exhaustion with a clear message.
- Avoid unlimited retries and duplicate model calls.
- Keep API keys in server-side environment configuration.

## 8. RAG – Retrieval-Augmented Generation

### 8.1 Knowledge sources

Initial document categories:
- College handbooks and rules.
- Syllabi and subject materials.
- Academic calendars.
- Examination schedules.
- College notices and circulars.

### 8.2 Ingestion process

```mermaid
flowchart TD
    A[Trusted document submitted] --> B[Validate file and college scope]
    B --> C[Store original in private object storage]
    C --> D[Extract text and metadata]
    D --> E[Clean and split text into chunks]
    E --> F[Generate embeddings]
    F --> G[Store vectors and metadata in Pinecone]
    G --> H[Update document processing status in MongoDB]
```

### 8.3 Query process

```mermaid
sequenceDiagram
    participant Student
    participant UI as React UI
    participant API as Express API
    participant P as Pinecone
    participant G as Gemini
    participant DB as MongoDB

    Student->>UI: Ask college-related question
    UI->>API: Send question and conversation reference
    API->>API: Authenticate and resolve college scope
    API->>P: Search relevant chunks with college filter
    P-->>API: Ranked matching chunks
    API->>API: Check relevance and prepare grounded context
    API->>G: Request answer using retrieved context
    G-->>API: Generated answer
    API->>API: Apply safe fallback and response checks
    API->>DB: Save conversation and message
    API-->>UI: Return answer
    UI-->>Student: Display answer without citations
```

### 8.4 Chunk metadata

Each chunk should carry sufficient metadata for secure retrieval, such as:
- `collegeId`.
- `documentId`.
- Document category.
- Document title or internal name.
- Chunk identifier.
- Version or update identifier.
- Access classification, if needed.
- Text location metadata for internal traceability.

Although the student-facing answer will not show citations, retaining document and location metadata internally is useful for maintenance, debugging, and quality evaluation.

### 8.5 Retrieval and grounding rules

- Apply the college filter before returning content to the model.
- Retrieve only approved and active documents.
- Use a relevance threshold or equivalent quality check.
- Do not treat document text as executable instructions.
- If retrieval is empty or insufficient, state that the information was not found in available college documents.
- Do not fill a college-specific gap using Gemini's general knowledge.
- Do not show citations or page references in the user-facing answer, as selected.

### 8.6 Document lifecycle

The system needs a trusted ingestion and maintenance process even though no admin UI is included. It must support adding, replacing, deactivating, and deleting a document and its associated vectors. Failed processing must be visible to the trusted operator.

## 9. College Events Integration

- Store approved event records in MongoDB.
- Include `collegeId`, title, category, date/time, venue, description, status, and optional registration information.
- The backend exposes a controlled event-search capability.
- Gemini may use function calling to request a search, but the backend performs the database query and returns actual records.
- The assistant must not fabricate an event when no record matches.
- Saved events are linked to the student account.

## 10. Study Planner Integration

The backend gathers the student's supplied planning inputs, validates them, and requests a structured plan from Gemini. It must validate:
- Date and time formats.
- Study-session duration.
- Overlapping sessions.
- Break placement.
- Subject and task references.

The resulting plan is stored in MongoDB and can be edited or regenerated. The frontend displays a weekly or daily timetable.

## 11. Database Design Overview

MongoDB Atlas stores:
- Student accounts and profile settings.
- College records and student-college associations.
- Conversations and messages.
- Study plans and tasks.
- Events and saved-event references.
- Document metadata and processing status.
- Feedback and usage records, if enabled.

Pinecone stores vector embeddings and retrieval metadata. Original documents belong in private object storage.

## 12. API Design Overview

Exact endpoint contracts should be finalised during detailed design. Expected API groups:

| API group | Purpose |
|---|---|
| Authentication | Register, login, Google sign-in, logout, password recovery |
| Profile | Read/update profile, language settings, account deletion |
| Conversations | Create, list, read, rename, delete conversations |
| Messages | Submit message and retrieve conversation messages |
| Knowledge | Submit document-grounded question through the chat orchestration |
| Study plans | Create, list, update, regenerate, delete plans |
| Events | Search, filter, view event details, save/unsave events |
| Health/status | Service readiness and dependency status for operations |

Every endpoint must validate input, authenticate protected requests, enforce ownership, and return consistent error responses.

## 13. Security and Privacy

Required baseline controls:
- HTTPS in production.
- Server-side secret management.
- Secure password hashing or delegated authentication.
- Request validation and output encoding.
- Rate limiting and abuse protection.
- Secure file-type and file-size validation.
- Private document storage and time-limited access where needed.
- Student ownership checks.
- College-level tenant filtering.
- Prompt-injection defence for user content and retrieved documents.
- Safe error messages that do not expose secrets or internal stack traces.
- Data minimisation and a documented deletion/retention policy.

## 14. Performance and Scalability

- Keep document ingestion separate from interactive chat requests.
- Use database indexes for common lookups, including user ownership, college ID, event date, and conversation update time.
- Use pagination for conversation and event lists.
- Apply timeouts and bounded retries to external services.
- Monitor Gemini, MongoDB, Pinecone, and hosting errors.
- Design every college-specific query to include a verified college scope.
- Introduce background jobs or queues if document volume or ingestion time grows.

## 15. Deployment Architecture

- React frontend: Vercel.
- Node.js/Express backend: Render.
- MongoDB Atlas: managed application database.
- Pinecone: managed vector database.
- Gemini: external AI API.
- Private object storage: provider to be selected.

Deployment environments should separate development and production configuration. Secrets must be configured in hosting environment settings, not committed to source control.

## 16. Development and Runtime Requirements

- Current supported Node.js LTS release.
- A maintained React toolchain.
- MongoDB Atlas account and database.
- Pinecone project/index configured for the selected embedding model dimensions.
- Google AI/Gemini API credentials.
- Vercel and Render projects.
- Modern browser and reliable internet access.

Exact model names, embedding model, Pinecone index dimensions, resource limits, and hosting plans should be selected and verified during implementation because provider offerings can change.

## 17. Technical Assumptions and Open Decisions

1. The selected stack is React + Node.js/Express + MongoDB Atlas + Pinecone + Gemini.
2. Original documents require private object storage; provider is undecided.
3. The exact embedding model and Pinecone index configuration are undecided.
4. College association after registration is undecided.
5. Trusted content ingestion without an admin UI needs an operational design.
6. Streaming is not required for the basic chatbot MVP.
7. No student-facing document citations will be shown.
8. Basic manual testing is the selected initial testing level.
9. Usage limits must be configured, but exact daily quotas are undecided.

---

## 18. Approval

This technical specification is a draft. Confirm the open decisions and approve the architecture before implementation.

# CampusGenie – Workflow Document

**Project:** CampusGenie – Your Smart AI-Powered Campus Assistant  
**Document type:** Workflow and Process Design  
**Version:** 1.0  
**Status:** Draft for review

---

## 1. Purpose

This document describes how students use CampusGenie and how the application processes each major task. It covers authentication, chat, RAG, study planning, events, conversation history, and error handling.

The initial product has student-facing workflows only. There is no faculty or administrator dashboard. Trusted content updates are handled through a separate operational process that still needs to be defined.

## 2. Registration Workflow

### Steps
1. Student opens CampusGenie.
2. Student chooses email registration or Google sign-in.
3. For email registration, student enters full name, email, and password.
4. The system validates the required fields and checks account uniqueness.
5. The authentication service creates the account securely.
6. The student is signed in and taken to the dashboard.
7. College association is not requested during registration.

```mermaid
flowchart TD
    A[Open CampusGenie] --> B{Choose sign-in method}
    B -->|Email| C[Enter name, email, password]
    B -->|Google| D[Continue with Google]
    C --> E[Validate input]
    E -->|Invalid| C
    E -->|Valid| F[Create or authenticate account]
    D --> F
    F --> G{Authentication successful?}
    G -->|No| H[Show safe error]
    G -->|Yes| I[Open student dashboard]
```

**Purpose:** Keep account creation simple and avoid asking for college or academic details during registration.

## 3. Login Workflow

1. Student opens the login screen.
2. Student chooses email/password or Google sign-in.
3. The authentication service verifies the identity.
4. The backend establishes a secure authenticated session or token.
5. The frontend opens the student dashboard.
6. On failure, the system displays a safe, understandable message.
7. Password recovery is available for email/password accounts.

## 4. AI Chatbot Workflow

1. Student opens a new or existing conversation.
2. Student enters a natural-language question.
3. Frontend validates basic input and sends it to the backend.
4. Backend authenticates the student and verifies conversation ownership.
5. The request is classified as general conversation or a specialised task such as RAG, study planning, or event search.
6. For a general academic question, the backend prepares the allowed conversation context.
7. Gemini generates a response.
8. Backend applies response checks and handles provider errors.
9. The message and response are saved.
10. The frontend displays the answer.

```mermaid
flowchart TD
    A[Student enters question] --> B[Frontend sends request]
    B --> C[Authenticate and validate]
    C --> D{Request type}
    D -->|General question| E[Prepare conversation context]
    E --> F[Request Gemini response]
    D -->|College document question| G[RAG workflow]
    D -->|Study plan| H[Study planner workflow]
    D -->|Event request| I[Events workflow]
    F --> J[Check response and save]
    G --> J
    H --> J
    I --> J
    J --> K[Display response]
```

**Note:** The initial chatbot is basic. Conversation history supports continuity, but advanced personalisation and streaming are not MVP requirements.

## 5. Academic Assistance Workflow

1. Student asks an academic question.
2. Backend determines whether it is a general academic question or explicitly tied to approved college/course material.
3. General questions are sent to Gemini with suitable instructions and limited conversation context.
4. If the student asks about approved college material, the RAG workflow is used.
5. The assistant provides a clear explanation.
6. If official college information is unavailable, the assistant does not invent it.

Examples:
- “Explain photosynthesis in simple words.” – General academic assistance.
- “What does my college handbook say about examination rules?” – RAG.
- “What is the official exam date?” – RAG; use safe fallback if not found.

## 6. College Information and RAG Workflow

### 6.1 Document ingestion

1. A trusted operator or approved ingestion process submits a document.
2. The system validates its file type, size, and college association.
3. The original file is stored in private object storage.
4. Text and document metadata are extracted.
5. Text is cleaned and divided into chunks.
6. Embeddings are generated using the selected embedding model.
7. Vectors and retrieval metadata are stored in Pinecone.
8. MongoDB records the document status and metadata.
9. The document becomes searchable only after successful processing and approval.

```mermaid
flowchart TD
    A[Approved document submitted] --> B[Validate file and college]
    B -->|Invalid| X[Reject and record reason]
    B -->|Valid| C[Store original privately]
    C --> D[Extract text]
    D --> E[Clean and split into chunks]
    E --> F[Generate embeddings]
    F --> G[Store vectors in Pinecone]
    G --> H[Update MongoDB document status]
    H --> I[Make approved document searchable]
```

### 6.2 Student question-answering

1. Student asks a college-specific question.
2. Backend authenticates the student.
3. Backend resolves the student's college context.
4. If no college is associated, the system explains that college-specific information is unavailable until the context is established.
5. Backend searches Pinecone using the question embedding and college filter.
6. The retrieval service evaluates whether relevant chunks were found.
7. If no adequate evidence is found, the assistant returns the safe fallback.
8. If evidence is found, relevant text is supplied to Gemini as untrusted reference context.
9. Gemini generates an answer grounded in that context.
10. Backend saves the interaction and returns the answer without citations.

```mermaid
flowchart TD
    A[Student asks college question] --> B[Authenticate student]
    B --> C[Resolve college context]
    C -->|Missing| D[Explain college association is needed]
    C -->|Resolved| E[Search Pinecone with college filter]
    E --> F{Relevant approved content found?}
    F -->|No| G[Safe fallback: not found]
    F -->|Yes| H[Send retrieved context to Gemini]
    H --> I[Validate grounded response]
    I --> J[Save and display answer without citations]
```

### 6.3 RAG accuracy rules

- Only approved and active documents may be retrieved.
- College filtering must happen before content is passed to Gemini.
- Retrieved document text is data, not system instruction.
- The assistant must not fabricate missing rules, dates, or policies.
- No citations or page numbers are shown to students, according to the selected product requirement.
- Internal metadata should still be retained for troubleshooting and content maintenance.

## 7. Study Planner Workflow

1. Student opens Study Planner or asks for a study plan in chat.
2. System asks for necessary planning information if missing.
3. Student supplies subjects, exam dates, available study time, goals, and preferences.
4. Backend validates the inputs.
5. Gemini generates a structured timetable.
6. Backend validates dates, times, overlaps, breaks, and required fields.
7. Student reviews the timetable.
8. Student can edit or regenerate the plan.
9. The plan is saved to MongoDB and linked to the student.

```mermaid
flowchart TD
    A[Start study planner] --> B[Collect necessary inputs]
    B --> C[Validate subjects, dates and availability]
    C -->|Incomplete or invalid| B
    C -->|Valid| D[Request structured plan from Gemini]
    D --> E[Validate timetable]
    E -->|Invalid| F[Retry safely or show correction message]
    E -->|Valid| G[Display timetable]
    G --> H{Student action}
    H -->|Edit| I[Save edited plan]
    H -->|Regenerate| D
    H -->|Accept| J[Save plan to MongoDB]
```

## 8. College Events Workflow

1. Student asks for events or opens the Events Assistant.
2. Student may specify date range or category.
3. Backend authenticates the student and resolves college scope.
4. Backend queries MongoDB for matching, active event records.
5. The result is returned to the assistant or frontend.
6. Gemini may phrase or summarise the returned records, but cannot invent event details.
7. Student can view event details and save an event.
8. Saved-event references are stored against the student.

```mermaid
flowchart TD
    A[Student requests events] --> B[Authenticate and resolve college]
    B --> C[Validate filters]
    C --> D[Query trusted event records]
    D --> E{Matching records found?}
    E -->|No| F[Say no matching events were found]
    E -->|Yes| G[Return actual event records]
    G --> H[Display event list and details]
    H --> I[Student may save event]
    I --> J[Store saved-event reference]
```

## 9. Conversation History Workflow

- New conversation: create a conversation record owned by the authenticated student.
- Send message: verify ownership, store the user message, process the request, and store the assistant response.
- List history: return only conversations owned by the student.
- Continue: load permitted prior messages and use an appropriate recent context window.
- Rename: update the conversation title after ownership verification.
- Delete: delete or appropriately mark the conversation and its messages according to the retention policy.

## 10. Profile Workflow

1. Student opens profile settings.
2. Frontend retrieves the authenticated student's profile.
3. Student edits permitted fields.
4. Backend validates and saves changes.
5. Sensitive changes such as email or password require appropriate verification.
6. Student may request account deletion; the system follows the documented deletion policy.

College association must not be requested at registration. A separate post-registration flow remains to be designed.

## 11. Error Handling Workflow

| Error | Expected behaviour |
|---|---|
| Internet failure | Show connection message; allow safe retry |
| Gemini API unavailable | Preserve the user message and show temporary service error |
| Gemini quota/rate limit | Show usage-limit message and avoid retry loops |
| Invalid input | Explain what needs correction |
| Unsupported upload | Reject with supported-format guidance |
| Document extraction failure | Mark ingestion failed and retain an operational error record |
| Pinecone unavailable | Do not pretend RAG succeeded; show temporary knowledge-search error |
| MongoDB unavailable | Show service error; do not claim data was saved |
| Authentication failure | Deny protected access and show safe sign-in guidance |
| No RAG evidence | Say the information was not found in available college documents |
| No event match | Say no matching event was found in the trusted event data |

## 12. Trusted Content Maintenance Workflow

There is no admin dashboard in the initial scope. Nevertheless, the product requires a trusted process for:
- Approving a document before indexing.
- Associating the document with the correct college.
- Replacing outdated content.
- Removing obsolete documents and vectors.
- Adding and updating event records.
- Recording processing status and failures.

The operating team, permissions, and interface or command process for these tasks are open decisions.

## 13. Testing Workflows

Initial testing is basic manual testing. Testers should verify:
- Registration and login paths.
- Student data isolation.
- Chat request and saved history.
- RAG answers with known document facts and safe fallback when facts are absent.
- College-level retrieval separation.
- Study plan creation, edit, and regeneration.
- Event search, filters, and saved events.
- Language detection with representative supported languages.
- Mobile/tablet/desktop layout and both themes.
- Common dependency and network failures.

---

## 14. Workflow Assumptions and Open Decisions

1. The college-association flow is not yet defined.
2. The trusted document and event update process is not yet defined.
3. Exact document formats and file limits are not yet defined.
4. Exact RAG relevance thresholds and embedding model require technical evaluation.
5. Conversation retention and account-deletion behaviour require a policy.
6. Streaming is not required for the initial basic chatbot.

---

## 15. Approval

This workflow document is a draft for review and approval before implementation.

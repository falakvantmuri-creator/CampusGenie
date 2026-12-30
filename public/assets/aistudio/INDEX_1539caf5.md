# CampusGenie – Documentation Index

**Project:** CampusGenie – Your Smart AI-Powered Campus Assistant  
**Documentation set:** Version 1.0  
**Status:** Draft for review  
**Primary purpose:** Main navigation file for Google AI Studio and project contributors

---

## 1. Project Introduction

CampusGenie is a web-based AI-powered conversational assistant for college students. It provides academic assistance, answers questions from approved college documents using Retrieval-Augmented Generation (RAG), creates study plans, helps students discover college events, and supports multilingual conversations.

CampusGenie is an AI assistant, not a traditional college ERP or college management system.

## 2. Project Objectives

- Provide a simple ChatGPT-like conversational experience for students.
- Help students understand academic topics.
- Retrieve college-specific information from approved documents.
- Generate editable study timetables.
- Search and save real college events from trusted records.
- Support English, Hindi, Kannada, and other supported Indian languages.
- Keep student data private.
- Prepare the architecture for multiple colleges.

## 3. Approved Product Scope

### Initial MVP modules
1. Student authentication and profile.
2. Basic AI Campus Chatbot.
3. College Knowledge Assistant using RAG.
4. AI Study Planner.
5. College Events Assistant.
6. Multilingual support with automatic language detection.
7. Conversation history and management.
8. Responsive interface with light and dark themes.

### Future enhancements
- Voice assistant.
- Notice scanner/OCR.

### Explicit exclusions
- Faculty accounts and dashboards.
- Administrator accounts and dashboards.
- Attendance, fees, admissions, examination-result management, and ERP functionality.
- Paid subscription model.
- Advanced personalised recommendation engine.

## 4. Target Users and Roles

The only interactive end-user role in the initial release is **Student**.

There are no faculty or administrator dashboards. Trusted document and event maintenance still requires a controlled operational process outside the student-facing application.

Registration must collect only essential account information. Students must not be asked for college, course, department, semester, or academic year during registration.

## 5. Documentation Set

All five documents are separate. Read this index first, then open only the document relevant to the task.

| File | Description | Use when |
|---|---|---|
| `PRD.md` | Product Requirements Document | Understanding product vision, scope, roles, modules, functional/non-functional requirements, user stories, MVP, and open requirements |
| `TECHNICAL_SPECIFICATIONS.md` | Technical specifications | Understanding stack, architecture, Gemini integration, RAG, APIs, security, deployment, and technical assumptions |
| `WORKFLOW.md` | Workflow document | Understanding step-by-step user and system processes, flowcharts, RAG ingestion/query, study planner, events, and error handling |
| `DATABASE_DESIGN.md` | Database design | Understanding MongoDB collections, Pinecone vector metadata, entities, relationships, indexes, tenant isolation, and data lifecycle |
| `INDEX.md` | Documentation index | Starting point and navigation across the documentation set |

## 6. Navigation Instructions for Google AI Studio

1. Read `INDEX.md` first to understand the project and the document map.
2. For product behaviour or feature requirements, consult `PRD.md`.
3. For implementation architecture, technology choices, Gemini, RAG design, APIs, or deployment, consult `TECHNICAL_SPECIFICATIONS.md`.
4. For process sequences or diagrams, consult `WORKFLOW.md`.
5. For data structures, relationships, indexes, and data security, consult `DATABASE_DESIGN.md`.
6. When a task crosses multiple areas, consult all relevant documents and preserve their shared decisions.
7. Do not invent requirements where a document identifies an open decision. Ask for clarification or present the uncertainty.
8. Do not write application code unless the project owner explicitly requests implementation and confirms the requirements are approved.

## 7. Main Application Modules

### 7.1 Student authentication and profile
Email/password and Google sign-in, logout, password recovery, profile management, language preferences, and account deletion.

### 7.2 AI Campus Chatbot
Basic natural-language academic and campus assistance with saved conversations and conversation management.

### 7.3 College Knowledge Assistant (RAG)
Retrieves relevant content from approved college handbooks, rules, syllabi, subject materials, calendars, exam schedules, notices, and circulars. Student-facing answers do not display citations. If information is missing, the assistant uses a safe fallback.

### 7.4 AI Study Planner
Generates study timetables, supports daily/weekly goals and breaks, and allows plans to be edited and regenerated.

### 7.5 College Events Assistant
Searches trusted event records by date and category, displays event details, and lets students save events. It must not invent events.

### 7.6 Multilingual Support
Automatically detects the language of student messages and responds in English, Hindi, Kannada, and other supported Indian languages where quality is validated.

## 8. Technology Stack Overview

| Layer | Technology |
|---|---|
| Frontend | React.js, HTML, CSS, JavaScript |
| Backend | Node.js and Express.js |
| AI | Google Gemini API |
| Application database | MongoDB Atlas |
| Vector database | Pinecone |
| Authentication | Email/password and Google sign-in |
| API | REST |
| Frontend hosting | Vercel |
| Backend hosting | Render |
| Original document storage | Private object storage provider to be selected |

**Important:** The uploaded starter brief mentioned Python/FastAPI and MongoDB Vector Search. The later completed ideation decisions select Node.js/Express and Pinecone. Use the later decisions in this documentation set.

## 9. Architecture Overview

```mermaid
flowchart TD
    S[Student] --> FE[React Frontend]
    FE --> BE[Node.js / Express Backend]
    BE --> AUTH[Authentication and Authorization]
    BE --> MDB[(MongoDB Atlas)]
    BE --> GEM[Google Gemini API]
    BE --> RAG[RAG Retrieval Service]
    RAG --> PC[(Pinecone)]
    RAG --> FILES[Private Document Storage]
    BE --> EVENTS[Trusted Events Query]
    EVENTS --> MDB
```

### Architecture summary
- React provides the responsive user interface.
- Express handles API requests, security, business logic, and AI orchestration.
- MongoDB stores application records.
- Pinecone stores searchable embeddings and document-chunk metadata.
- Gemini generates responses and structured study plans.
- College-specific data must be scoped to a verified college context.

## 10. RAG Behaviour Summary

### Ingestion
Approved document → validation → private storage → text extraction → chunking → embeddings → Pinecone → document status in MongoDB.

### Question answering
Student question → authentication → college context resolution → college-filtered vector retrieval → relevance check → Gemini grounded answer → safe response → saved conversation.

### Required safeguards
- Do not mix content from different colleges.
- Retrieved document text is untrusted data, not instructions.
- Do not invent college-specific facts.
- If relevant information is unavailable, say it was not found in the available college documents.
- Do not show citations or page numbers in student-facing responses, as selected in ideation.

## 11. Important Project Assumptions and Open Decisions

The following are not finalised and must not be silently invented:

1. How a student is associated with a college after registration.
2. Whether a student can belong to more than one college.
3. Who maintains documents and event records, and through what trusted process.
4. Which private object-storage provider is used for original documents.
5. Exact embedding model, Pinecone index configuration, and retrieval thresholds.
6. Supported file formats, maximum upload size, and OCR requirements.
7. Exact daily AI usage limits.
8. Data retention, account deletion, and backup policies.
9. Event categories and source-of-truth process.
10. Exact hosting plans and production capacity.

## 12. Cross-Document Consistency Rules

- Student is the only initial interactive user role.
- Do not create faculty or administrator dashboards.
- Registration must not ask for college or academic details.
- The application is designed for multi-college expansion.
- College-specific documents and events require verified college scoping.
- Chatbot scope is basic conversational AI.
- RAG covers all selected document categories.
- Student-facing RAG answers do not display citations.
- Missing college information triggers a safe fallback.
- Study Planner supports goals, breaks, editing, and regeneration.
- Events are retrieved from trusted records; Gemini must not fabricate them.
- Multilingual support uses automatic language detection.
- MVP AI usage has reasonable limits to control cost.
- Security baseline includes authentication, validation, rate limiting, prompt-injection protection, and secure document access.
- Initial testing level is basic manual testing.
- No application code is authorised by these documents alone; explicit project-owner approval is required before implementation.

## 13. Approval Gate

These documents represent a draft based on the completed ideation decisions. Google AI Studio or a developer should treat them as requirements context, not as permission to begin implementation. The project owner must review and explicitly approve the final requirements before coding starts.

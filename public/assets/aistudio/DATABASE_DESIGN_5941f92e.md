# CampusGenie – Database Design Document

**Project:** CampusGenie – Your Smart AI-Powered Campus Assistant  
**Document type:** Database Design  
**Version:** 1.0  
**Status:** Draft for review

---

## 1. Purpose

This document defines the proposed data model for CampusGenie. The design supports a conversational AI assistant rather than a traditional college ERP system.

The application database is MongoDB Atlas. Pinecone is used for vector search over approved college documents. Original files are stored in a separate private object-storage service, which remains to be selected.

## 2. Design Principles

1. Store only data needed for the product.
2. Keep student-owned data private to its owner.
3. Add `collegeId` to college-specific records to support multi-college separation.
4. Do not require college details during registration.
5. Do not create faculty or administrator profile collections for the initial release.
6. Keep original documents separate from vector embeddings.
7. Keep enough document metadata for trusted ingestion, updates, and troubleshooting.
8. Use timestamps and status fields to support maintenance.

## 3. Proposed Collections

| Collection | Purpose |
|---|---|
| `users` | Student authentication identity and account status |
| `student_profiles` | Student-editable profile and preferences |
| `colleges` | College tenant records |
| `college_memberships` | Optional post-registration association between a student and a college |
| `conversations` | Conversation metadata and ownership |
| `messages` | Individual user and assistant messages |
| `documents` | Approved document metadata and ingestion status |
| `study_plans` | Student study plans and timetable information |
| `events` | Trusted college event records |
| `saved_events` | Events saved by students |
| `feedback` | Optional feedback about responses or product experience |

Pinecone contains vector records for document chunks. The private object-storage service contains original files.

## 4. Collection Design

### 4.1 `users`

Purpose: authentication identity and account status.

| Field | Type | Notes |
|---|---|---|
| `_id` | ObjectId | Primary identifier |
| `email` | String | Unique, normalised |
| `authProvider` | String | Email/password or Google |
| `passwordHash` | String, optional | Only for password-based accounts |
| `googleSubject` | String, optional | Provider identity reference |
| `accountStatus` | String | Active, pending verification, disabled, deletion pending |
| `createdAt` | Date | Creation timestamp |
| `updatedAt` | Date | Last update |

Do not store plaintext passwords. Password hashing should be handled by a secure authentication implementation.

### 4.2 `student_profiles`

Purpose: profile information that students can manage.

| Field | Type | Notes |
|---|---|---|
| `_id` | ObjectId | Primary identifier |
| `userId` | ObjectId | Reference to `users` |
| `fullName` | String | Required |
| `profileImageUrl` | String, optional | Private or controlled image URL |
| `preferredLanguage` | String, optional | Preference; message language is also auto-detected |
| `createdAt` | Date | Creation timestamp |
| `updatedAt` | Date | Last update |

Do not require college, course, department, semester, or year during registration. Additional academic profile fields should not be introduced without a clear requirement and consent.

### 4.3 `colleges`

Purpose: represent each college supported by the multi-college platform.

| Field | Type | Notes |
|---|---|---|
| `_id` | ObjectId | College identifier |
| `name` | String | Display name |
| `slug` | String | Unique short identifier |
| `status` | String | Active or inactive |
| `createdAt` | Date | Creation timestamp |
| `updatedAt` | Date | Last update |

### 4.4 `college_memberships`

Purpose: associate a registered student with a college after registration.

| Field | Type | Notes |
|---|---|---|
| `_id` | ObjectId | Primary identifier |
| `userId` | ObjectId | Student reference |
| `collegeId` | ObjectId | College reference |
| `status` | String | Pending, active, revoked |
| `associationMethod` | String | To be defined |
| `createdAt` | Date | Creation timestamp |
| `updatedAt` | Date | Last update |

The association method is unresolved. It may involve optional profile selection, an invitation, a verified institutional email, or another approved process. No college question is added to registration.

### 4.5 `conversations`

Purpose: conversation list and ownership.

| Field | Type | Notes |
|---|---|---|
| `_id` | ObjectId | Conversation identifier |
| `userId` | ObjectId | Owner |
| `title` | String | User-editable title |
| `createdAt` | Date | Creation timestamp |
| `updatedAt` | Date | Last activity |
| `status` | String | Active or deleted/archived according to policy |

### 4.6 `messages`

Purpose: store individual chat messages.

| Field | Type | Notes |
|---|---|---|
| `_id` | ObjectId | Message identifier |
| `conversationId` | ObjectId | Parent conversation |
| `userId` | ObjectId | Owner for authorization and query scoping |
| `sender` | String | User or assistant |
| `content` | String | Message text |
| `messageType` | String | General, RAG, study-plan, event, or other approved type |
| `language` | String, optional | Detected language |
| `createdAt` | Date | Timestamp |
| `status` | String | Pending, completed, failed |

Avoid storing unnecessary hidden reasoning or internal model content. Store only conversation information needed for product operation.

### 4.7 `documents`

Purpose: metadata for trusted college knowledge documents.

| Field | Type | Notes |
|---|---|---|
| `_id` | ObjectId | Document identifier |
| `collegeId` | ObjectId | Tenant boundary |
| `documentName` | String | Display/internal name |
| `category` | String | Handbook, syllabus, calendar, exam schedule, notice, circular, subject material |
| `fileType` | String | Validated file type |
| `storageKey` | String | Private object-storage reference |
| `version` | String or Number | Document version |
| `status` | String | Pending, processing, approved, failed, inactive |
| `uploadedAt` | Date | Submission time |
| `processedAt` | Date, optional | Successful processing time |
| `updatedAt` | Date | Last update |

`uploadedBy` or operator identity may be recorded when the trusted content workflow is defined. The initial product does not expose an admin UI.

### 4.8 Pinecone vector records

Pinecone stores chunk vectors and metadata rather than acting as the source of truth for the original document.

Suggested metadata:
- `collegeId`.
- `documentId`.
- `chunkId`.
- `category`.
- `documentVersion`.
- `status` or active-version marker.
- Internal location metadata such as page or section where available.

Each vector must be searchable with a college filter. The vector identifier should be traceable to its document and chunk.

### 4.9 `study_plans`

Purpose: save student-generated timetables.

| Field | Type | Notes |
|---|---|---|
| `_id` | ObjectId | Study plan identifier |
| `userId` | ObjectId | Owner |
| `title` | String | Plan title |
| `subjects` | Array | Student-supplied subjects |
| `examDates` | Array | Subject/date pairs when provided |
| `availability` | Object/Array | Available study time |
| `goals` | Array | Daily or weekly goals |
| `schedule` | Array | Sessions, tasks, and breaks |
| `status` | String | Active, completed, archived |
| `createdAt` | Date | Creation timestamp |
| `updatedAt` | Date | Last update |

The schedule should be validated before saving. Avoid trusting unvalidated model-generated data.

### 4.10 `events`

Purpose: trusted event data used by the Events Assistant.

| Field | Type | Notes |
|---|---|---|
| `_id` | ObjectId | Event identifier |
| `collegeId` | ObjectId | Tenant boundary |
| `title` | String | Event title |
| `category` | String | Event category |
| `description` | String | Event description |
| `startAt` | Date | Start date/time |
| `endAt` | Date, optional | End date/time |
| `venue` | String, optional | Location |
| `status` | String | Draft, published, cancelled, completed |
| `registrationUrl` | String, optional | Verified link, if applicable |
| `createdAt` | Date | Creation timestamp |
| `updatedAt` | Date | Last update |

Only trusted event records should be presented as actual college events.

### 4.11 `saved_events`

Purpose: record events saved by students.

| Field | Type | Notes |
|---|---|---|
| `_id` | ObjectId | Record identifier |
| `userId` | ObjectId | Student owner |
| `eventId` | ObjectId | Event reference |
| `savedAt` | Date | Save timestamp |

Add a unique compound constraint for the student/event pair to avoid duplicate saves.

### 4.12 `feedback`

Purpose: optional student feedback.

| Field | Type | Notes |
|---|---|---|
| `_id` | ObjectId | Feedback identifier |
| `userId` | ObjectId | Student |
| `conversationId` | ObjectId, optional | Related conversation |
| `messageId` | ObjectId, optional | Related response |
| `rating` | Number, optional | Defined rating scale |
| `comment` | String, optional | Feedback text |
| `createdAt` | Date | Submission time |

---

## 5. Entity Relationship Diagram

```mermaid
erDiagram
    USERS ||--|| STUDENT_PROFILES : has
    USERS ||--o{ COLLEGE_MEMBERSHIPS : joins
    COLLEGES ||--o{ COLLEGE_MEMBERSHIPS : includes
    USERS ||--o{ CONVERSATIONS : owns
    CONVERSATIONS ||--o{ MESSAGES : contains
    USERS ||--o{ STUDY_PLANS : owns
    COLLEGES ||--o{ DOCUMENTS : scopes
    COLLEGES ||--o{ EVENTS : publishes
    USERS ||--o{ SAVED_EVENTS : saves
    EVENTS ||--o{ SAVED_EVENTS : referenced_by
    USERS ||--o{ FEEDBACK : submits
    CONVERSATIONS ||--o{ FEEDBACK : relates_to
```

### ERD explanation

- One student has one profile.
- A student may have one or more college membership records over time, subject to the final association policy.
- A student owns multiple conversations; each conversation contains messages.
- A student may own multiple study plans.
- A college scopes many documents and events.
- Students can save multiple events, and an event can be saved by many students.
- Feedback may be associated with a student and, optionally, a conversation or message.

MongoDB is document-oriented, so some small nested structures may be embedded where access patterns justify it. The diagram expresses logical relationships, not a requirement to use relational joins.

## 6. Data Relationships and Tenant Isolation

### Student-owned data
Every conversation, message, study plan, saved event, and feedback record must be checked against the authenticated student identity.

### College-owned data
Documents and events must include a verified `collegeId`. A college ID sent by the browser is not sufficient proof of membership. The backend must resolve and verify the student's permitted college context.

### Multi-college isolation
- Every RAG query must include a college filter.
- Every event query must include a college filter.
- Document ingestion must assign a trusted college ID.
- Do not mix chunks from different colleges in a single unfiltered retrieval set.

## 7. Recommended Indexes

Candidate indexes to validate against actual query patterns:
- `users.email` – unique.
- `student_profiles.userId` – unique.
- `college_memberships.userId` and `college_memberships.collegeId`.
- `conversations.userId` plus `updatedAt`.
- `messages.conversationId` plus `createdAt`.
- `documents.collegeId` plus `status` and `category`.
- `events.collegeId` plus `startAt` and `status`.
- `saved_events.userId` plus `eventId` – unique.
- `study_plans.userId` plus `updatedAt`.

## 8. Data Validation Rules

- Normalise email addresses before uniqueness checks.
- Validate all IDs and references.
- Enforce allowed status and category values.
- Validate event date ranges.
- Validate study-plan times and prevent invalid overlaps where appropriate.
- Validate document type, size, and processing state.
- Enforce required `collegeId` on college-specific records.
- Enforce message and title length limits.
- Reject client attempts to set protected ownership fields.

## 9. Security and Privacy

- Use least-privilege database credentials.
- Keep database connection strings server-side.
- Enforce ownership checks in backend services.
- Use secure password hashing or a trusted authentication provider.
- Encrypt network traffic.
- Restrict document storage to private access.
- Do not expose Pinecone credentials to the browser.
- Apply college-level retrieval filters.
- Define retention and deletion policies for accounts, messages, documents, and backups.
- Log security-relevant events without unnecessarily logging sensitive message contents.

## 10. Backup and Recovery

- Enable managed database backup features appropriate to the chosen MongoDB Atlas plan.
- Define recovery-point and recovery-time objectives before production launch.
- Test restoration rather than assuming backups are usable.
- Maintain a document-to-vector mapping so vectors can be rebuilt from approved source documents.
- Keep original documents in durable private storage.
- Document recovery steps for MongoDB, object storage, and Pinecone index recreation.

## 11. Data Lifecycle

### Student account deletion
The system must define how profile, conversations, messages, study plans, saved events, and feedback are deleted or anonymised. The policy must also explain backup retention.

### Document update
When a document is replaced:
1. Store a new version.
2. Process and validate it.
3. Mark the new version active only after successful ingestion.
4. Deactivate or remove old vectors according to the versioning strategy.
5. Preserve internal metadata needed for audit and troubleshooting.

### Event update
Only trusted event records should be updated. Cancelled or expired events should not be presented as upcoming events.

## 12. Open Decisions

1. Post-registration college association method.
2. Whether a student can be associated with more than one college.
3. Trusted content operator and ingestion interface.
4. Private object-storage provider.
5. Exact Pinecone namespace and metadata-filter strategy.
6. Embedding model and vector dimensions.
7. Retention and deletion policy.
8. Whether feedback is part of the first MVP.
9. Exact event categories and event data entry process.

---

## 13. Approval

This database design is a logical draft. Validate access patterns, indexes, tenancy, and retention rules before implementation.

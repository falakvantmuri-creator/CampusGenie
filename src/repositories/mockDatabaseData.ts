import type {
  CampusEvent,
  ChatMessage,
  College,
  CollegeMembership,
  Conversation,
  DocumentRecord,
  PineconeChunkMetadata,
  SavedEvent,
  StudentProfile,
  StudyPlan,
  UserRecord,
} from '@/src/types';

/**
 * Representative mock seed data aligned with DATABASE_DESIGN.md (v1.0).
 * Used strictly until MongoDB Atlas and Pinecone are integrated in later stages.
 */
export const DEMO_USER_ID = 'user-student-1';
export const DEMO_COLLEGE_ID = 'college-north-1';
export const OTHER_COLLEGE_ID = 'college-south-2';

export const MOCK_USERS: UserRecord[] = [
  {
    id: DEMO_USER_ID,
    email: 'student@campus.edu',
    authProvider: 'password',
    accountStatus: 'active',
    createdAt: '2026-09-01T08:00:00.000Z',
    updatedAt: '2026-12-20T10:00:00.000Z',
  },
];

export const MOCK_STUDENT_PROFILES: StudentProfile[] = [
  {
    id: 'profile-1',
    userId: DEMO_USER_ID,
    fullName: 'Aarav Sharma',
    preferredLanguage: 'en',
    createdAt: '2026-09-01T08:00:00.000Z',
    updatedAt: '2026-12-20T10:00:00.000Z',
  },
];

export const MOCK_COLLEGES: College[] = [
  {
    id: DEMO_COLLEGE_ID,
    name: 'Northridge Institute of Technology',
    slug: 'northridge-tech',
    status: 'active',
    createdAt: '2026-08-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: OTHER_COLLEGE_ID,
    name: 'Southfield College of Science',
    slug: 'southfield-science',
    status: 'active',
    createdAt: '2026-08-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

export const MOCK_COLLEGE_MEMBERSHIPS: CollegeMembership[] = [
  {
    id: 'mem-1',
    userId: DEMO_USER_ID,
    collegeId: DEMO_COLLEGE_ID,
    status: 'active',
    associationMethod: 'mock_demo_assignment',
    createdAt: '2026-09-02T09:00:00.000Z',
    updatedAt: '2026-09-02T09:00:00.000Z',
  },
];

export const MOCK_CONVERSATIONS: Conversation[] = [
  {
    id: 'conv-1',
    userId: DEMO_USER_ID,
    title: 'Understanding DBMS normalization',
    status: 'active',
    createdAt: '2026-12-27T11:00:00.000Z',
    updatedAt: '2026-12-27T11:15:00.000Z',
  },
  {
    id: 'conv-2',
    userId: DEMO_USER_ID,
    title: 'Exam preparation timetable',
    status: 'active',
    createdAt: '2026-12-28T09:00:00.000Z',
    updatedAt: '2026-12-28T09:20:00.000Z',
  },
];

export const MOCK_MESSAGES: ChatMessage[] = [
  {
    id: 'cmsg-1',
    conversationId: 'conv-1',
    userId: DEMO_USER_ID,
    sender: 'user',
    content: 'Can you summarize 1NF, 2NF, and 3NF simply?',
    messageType: 'general',
    language: 'en',
    status: 'completed',
    createdAt: '2026-12-27T11:00:00.000Z',
  },
  {
    id: 'cmsg-2',
    conversationId: 'conv-1',
    userId: DEMO_USER_ID,
    sender: 'assistant',
    content:
      '1NF keeps each table cell atomic, 2NF removes partial dependencies on a composite key, and 3NF removes transitive dependencies so non-key columns depend only on the primary key.',
    messageType: 'general',
    language: 'en',
    status: 'completed',
    createdAt: '2026-12-27T11:01:00.000Z',
  },
];

export const MOCK_DOCUMENTS: DocumentRecord[] = [
  {
    id: 'doc-handbook-1',
    collegeId: DEMO_COLLEGE_ID,
    documentName: 'Student Handbook 2026',
    category: 'handbook',
    fileType: 'application/pdf',
    storageKey: 'private/northridge/handbook-2026.pdf',
    version: '1.0',
    status: 'approved',
    uploadedAt: '2026-08-15T10:00:00.000Z',
    processedAt: '2026-08-15T10:05:00.000Z',
    updatedAt: '2026-08-15T10:05:00.000Z',
  },
  {
    id: 'doc-exam-1',
    collegeId: DEMO_COLLEGE_ID,
    documentName: 'Winter Examination Schedule',
    category: 'exam_schedule',
    fileType: 'application/pdf',
    storageKey: 'private/northridge/winter-exams.pdf',
    version: '2.0',
    status: 'approved',
    uploadedAt: '2026-11-20T09:00:00.000Z',
    processedAt: '2026-11-20T09:04:00.000Z',
    updatedAt: '2026-11-20T09:04:00.000Z',
  },
  {
    id: 'doc-other-college',
    collegeId: OTHER_COLLEGE_ID,
    documentName: 'Southfield Private Policy',
    category: 'handbook',
    fileType: 'application/pdf',
    storageKey: 'private/southfield/policy.pdf',
    version: '1.0',
    status: 'approved',
    uploadedAt: '2026-08-20T10:00:00.000Z',
    processedAt: '2026-08-20T10:05:00.000Z',
    updatedAt: '2026-08-20T10:05:00.000Z',
  },
];

export interface MockVectorChunk {
  id: string;
  text: string;
  metadata: PineconeChunkMetadata;
}

export const MOCK_VECTOR_CHUNKS: MockVectorChunk[] = [
  {
    id: 'vec-hb-1',
    text: 'Students must carry their college ID card during examinations and report to the exam hall 15 minutes before the scheduled start time.',
    metadata: {
      collegeId: DEMO_COLLEGE_ID,
      documentId: 'doc-handbook-1',
      chunkId: 'hb-c1',
      category: 'handbook',
      documentVersion: '1.0',
      status: 'active',
      page: 12,
      section: 'Examination Conduct',
    },
  },
  {
    id: 'vec-ex-1',
    text: 'Library reading rooms extend evening hours until 11:00 PM during the examination preparation week.',
    metadata: {
      collegeId: DEMO_COLLEGE_ID,
      documentId: 'doc-exam-1',
      chunkId: 'ex-c1',
      category: 'exam_schedule',
      documentVersion: '2.0',
      status: 'active',
      page: 3,
      section: 'Study Facilities',
    },
  },
  {
    id: 'vec-other-1',
    text: 'Southfield confidential policy text that must never be returned to Northridge students.',
    metadata: {
      collegeId: OTHER_COLLEGE_ID,
      documentId: 'doc-other-college',
      chunkId: 'sf-c1',
      category: 'handbook',
      documentVersion: '1.0',
      status: 'active',
      page: 1,
      section: 'Tenant Isolation Check',
    },
  },
];

export const MOCK_STUDY_PLANS: StudyPlan[] = [
  {
    id: 'plan-1',
    userId: DEMO_USER_ID,
    title: 'Semester Revision Week',
    subjects: ['Data Structures', 'DBMS', 'Operating Systems'],
    examDates: [
      { subject: 'Data Structures', date: '2027-01-10' },
      { subject: 'DBMS', date: '2027-01-14' },
    ],
    availability: [
      { dayOfWeek: 'Mon–Fri', startTime: '18:00', endTime: '21:00' },
      { dayOfWeek: 'Sat–Sun', startTime: '09:30', endTime: '13:00' },
    ],
    goals: ['Complete 2 practice sets per subject', 'Review weak topics before weekend mock'],
    schedule: [
      {
        id: 'sess-1',
        day: 'Monday',
        startTime: '18:00',
        endTime: '19:15',
        subject: 'Data Structures',
        task: 'Trees and graph traversal revision',
        isBreak: false,
      },
      {
        id: 'sess-2',
        day: 'Monday',
        startTime: '19:15',
        endTime: '19:30',
        subject: 'Break',
        task: 'Short stretch and hydration break',
        isBreak: true,
      },
      {
        id: 'sess-3',
        day: 'Monday',
        startTime: '19:30',
        endTime: '20:45',
        subject: 'DBMS',
        task: 'SQL joins and normalization practice',
        isBreak: false,
      },
    ],
    status: 'active',
    createdAt: '2026-12-26T08:00:00.000Z',
    updatedAt: '2026-12-28T09:00:00.000Z',
  },
];

export const MOCK_EVENTS: CampusEvent[] = [
  {
    id: 'evt-1',
    collegeId: DEMO_COLLEGE_ID,
    title: 'Winter Internship Info Session',
    category: 'Career',
    description: 'Overview of summer internship timelines, resume tips, and recruiter Q&A.',
    startAt: '2026-12-31T15:00:00.000Z',
    endAt: '2026-12-31T16:15:00.000Z',
    venue: 'Commons Suite 305',
    status: 'published',
    createdAt: '2026-12-10T09:00:00.000Z',
    updatedAt: '2026-12-15T12:00:00.000Z',
  },
  {
    id: 'evt-2',
    collegeId: DEMO_COLLEGE_ID,
    title: 'Annual Tech Symposium',
    category: 'Academic',
    description: 'Student project demos, lightning talks, and engineering club showcases.',
    startAt: '2027-01-08T10:00:00.000Z',
    endAt: '2027-01-08T17:00:00.000Z',
    venue: 'Main Auditorium',
    status: 'published',
    createdAt: '2026-12-12T09:00:00.000Z',
    updatedAt: '2026-12-18T12:00:00.000Z',
  },
  {
    id: 'evt-3',
    collegeId: DEMO_COLLEGE_ID,
    title: 'Cultural Night Rehearsals',
    category: 'Cultural',
    description: 'Open stage check-in for music, dance, and theatre student groups.',
    startAt: '2027-01-12T17:30:00.000Z',
    venue: 'Student Union Hall',
    status: 'published',
    createdAt: '2026-12-14T09:00:00.000Z',
    updatedAt: '2026-12-19T12:00:00.000Z',
  },
  {
    id: 'evt-other-1',
    collegeId: OTHER_COLLEGE_ID,
    title: 'Southfield Orientation Day',
    category: 'Academic',
    description: 'Event belonging strictly to Southfield College.',
    startAt: '2027-01-05T09:00:00.000Z',
    venue: 'Southfield Hall',
    status: 'published',
    createdAt: '2026-12-14T09:00:00.000Z',
    updatedAt: '2026-12-14T09:00:00.000Z',
  },
];

export const MOCK_SAVED_EVENTS: SavedEvent[] = [
  {
    id: 'saved-1',
    userId: DEMO_USER_ID,
    eventId: 'evt-1',
    savedAt: '2026-12-21T14:00:00.000Z',
  },
];

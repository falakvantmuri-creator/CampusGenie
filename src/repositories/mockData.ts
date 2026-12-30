import type {
  AssistantMessage,
  CampusResource,
  ScheduleItem,
} from '@/src/types';

/**
 * Representative sample data for Stage 2 mock repositories.
 * Replace with MongoDB and Pinecone backed repositories in final database stages.
 */
export const MOCK_RESOURCES: CampusResource[] = [
  {
    id: 'res-library',
    title: 'Main Campus Library',
    category: 'Library',
    location: 'North Quad, Building A',
    hours: 'Mon–Fri 7:30 AM – 11:00 PM',
    summary: 'Quiet study floors, reservable group rooms, printing, and research desk support.',
    contact: 'library@campus.edu',
  },
  {
    id: 'res-advising',
    title: 'Academic Advising Center',
    category: 'Academic',
    location: 'Student Union, Room 210',
    hours: 'Mon–Fri 8:30 AM – 5:00 PM',
    summary: 'Course registration help, degree audits, major declarations, and transfer credit reviews.',
    contact: 'advising@campus.edu',
  },
  {
    id: 'res-housing',
    title: 'Housing & Residence Life',
    category: 'Housing',
    location: 'West Hall, Ground Floor',
    hours: 'Mon–Fri 9:00 AM – 4:30 PM',
    summary: 'Room assignments, maintenance requests, meal plan changes, and off-campus listings.',
    contact: 'housing@campus.edu',
  },
  {
    id: 'res-health',
    title: 'Student Health & Counseling',
    category: 'Health',
    location: 'Wellness Center, 2nd Floor',
    hours: 'Mon–Fri 8:00 AM – 6:00 PM',
    summary: 'Primary care appointments, immunization records, and confidential counseling sessions.',
    contact: 'health@campus.edu',
  },
  {
    id: 'res-it',
    title: 'Campus IT Help Desk',
    category: 'Student Services',
    location: 'Engineering Hall, Room 104',
    hours: 'Mon–Sat 8:00 AM – 8:00 PM',
    summary: 'Wi-Fi setup, student email access, LMS troubleshooting, and laptop loaner requests.',
    contact: 'helpdesk@campus.edu',
  },
  {
    id: 'res-career',
    title: 'Career Services Office',
    category: 'Student Services',
    location: 'Commons Building, Suite 305',
    hours: 'Mon–Fri 9:00 AM – 5:00 PM',
    summary: 'Resume feedback, internship fairs, mock interviews, and alumni networking.',
    contact: 'careers@campus.edu',
  },
];

export const MOCK_SCHEDULE: ScheduleItem[] = [
  {
    id: 'sch-1',
    title: 'Data Structures Lecture',
    type: 'Class',
    date: '2026-12-29',
    timeRange: '9:30 AM – 10:45 AM',
    location: 'Science Hall 204',
  },
  {
    id: 'sch-2',
    title: 'Academic Advising Walk-in',
    type: 'Office Hours',
    date: '2026-12-29',
    timeRange: '1:00 PM – 2:30 PM',
    location: 'Student Union 210',
  },
  {
    id: 'sch-3',
    title: 'Course Add/Drop Deadline',
    type: 'Deadline',
    date: '2026-12-30',
    timeRange: '5:00 PM',
    location: 'Student Portal',
  },
  {
    id: 'sch-4',
    title: 'Winter Internship Info Session',
    type: 'Event',
    date: '2026-12-31',
    timeRange: '3:00 PM – 4:15 PM',
    location: 'Commons Suite 305',
  },
];

export const INITIAL_ASSISTANT_MESSAGES: AssistantMessage[] = [
  {
    id: 'msg-welcome',
    role: 'assistant',
    content:
      'Welcome to CampusGenie. Ask about library hours, academic advising, housing support, health services, or upcoming deadlines.',
    createdAt: '2026-12-29T09:00:00.000Z',
  },
];

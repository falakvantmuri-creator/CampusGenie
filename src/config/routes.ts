export type RoutePath =
  | '/'
  | '/dashboard'
  | '/assistant'
  | '/study-planner'
  | '/events'
  | '/notice-scanner'
  | '/resources'
  | '/schedule'
  | '/profile';

export interface RouteDefinition {
  path: RoutePath;
  label: string;
  title: string;
  description: string;
  showInNav: boolean;
}

export const APP_ROUTES: readonly RouteDefinition[] = [
  {
    path: '/',
    label: 'Home',
    title: 'AI Chatbot',
    description: 'Your smart campus companion — everything starts here.',
    showInNav: false,
  },
  {
    path: '/dashboard',
    label: 'Dashboard',
    title: 'Student Dashboard',
    description: 'Overview of your conversations, study plan, and upcoming college events.',
    showInNav: true,
  },
  {
    path: '/assistant',
    label: 'AI Chatbot',
    title: 'Campus Assistant',
    description: 'Ask questions about academics, study planning, events, and college information.',
    showInNav: true,
  },
  {
    path: '/study-planner',
    label: 'Study Planner',
    title: 'Study Planner',
    description: 'Review and organize structured study timetables and breaks.',
    showInNav: true,
  },
  {
    path: '/events',
    label: 'Events',
    title: 'College Events',
    description: 'Browse, filter, and save trusted college events.',
    showInNav: true,
  },
  {
    path: '/notice-scanner',
    label: 'Notice Scanner',
    title: 'Notice Scanner',
    description: 'Scan college notice images with OCR and review key dates, deadlines, and instructions.',
    showInNav: true,
  },
  {
    path: '/resources',
    label: 'Resources',
    title: 'Campus Resources',
    description: 'Browse library, academic, housing, and student support directories.',
    showInNav: true,
  },
  {
    path: '/schedule',
    label: 'Schedule',
    title: 'Upcoming Schedule',
    description: 'Review classes, office hours, and campus events.',
    showInNav: true,
  },
  {
    path: '/profile',
    label: 'Profile',
    title: 'Student Profile',
    description: 'Manage essential account details and language preference.',
    showInNav: true,
  },
];

export function findRouteDefinition(pathname: string): RouteDefinition | undefined {
  return APP_ROUTES.find((route) => route.path === pathname);
}

import { ProtectedRoute } from '@/src/components/auth/ProtectedRoute';
import { ErrorBoundary } from '@/src/components/ui';
import { findRouteDefinition } from '@/src/config/routes';
import { AppProvider } from '@/src/context/AppContext';
import { AuthProvider, useAuth } from '@/src/context/AuthContext';
import { useRouter } from '@/src/hooks';
import { AppLayout } from '@/src/layouts/AppLayout';
import {
  AssistantPage,
  DashboardPage,
  EventsPage,
  HomePage,
  LoginPage,
  NotFoundPage,
  NoticeScannerPage,
  ProfilePage,
  ResourcesPage,
  SchedulePage,
  StudyPlannerPage,
} from '@/src/pages';

function AppShell() {
  const { isAuthenticated } = useAuth();
  const { pathname, navigate } = useRouter();

  if (!isAuthenticated) {
    return <LoginPage />;
  }

  const route = findRouteDefinition(pathname);

  const renderPage = () => {
    switch (pathname) {
      case '/':
      case '/assistant':
        return <AssistantPage onNavigate={navigate} />;
      case '/dashboard':
        return <DashboardPage onNavigate={navigate} />;
      case '/study-planner':
        return <StudyPlannerPage />;
      case '/events':
        return <EventsPage />;
      case '/notice-scanner':
        return <NoticeScannerPage onNavigate={navigate} />;
      case '/resources':
        return <ResourcesPage />;
      case '/schedule':
        return <SchedulePage />;
      case '/profile':
        return (
          <ProtectedRoute
            title="Student Profile"
            description="Sign in with your student account to view and update your profile preferences."
          >
            <ProfilePage />
          </ProtectedRoute>
        );
      default:
        return <NotFoundPage onNavigate={navigate} />;
    }
  };

  return (
    <AppLayout
      pathname={pathname}
      currentTitle={route?.title ?? 'Not Found'}
      onNavigate={navigate}
    >
      {renderPage()}
    </AppLayout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <AuthProvider>
          <AppShell />
        </AuthProvider>
      </AppProvider>
    </ErrorBoundary>
  );
}

import { useEffect, useState, type ReactNode } from 'react';
import { AuthModal } from '@/src/components/auth/AuthModal';
import { MobileDrawer, TopNav } from '@/src/components/navigation';
import { Toast } from '@/src/components/ui';
import { APP_ROUTES } from '@/src/config/routes';
import { useAppState } from '@/src/context/AppContext';
import { useAuth } from '@/src/context/AuthContext';

export interface AppLayoutProps {
  pathname: string;
  currentTitle: string;
  onNavigate: (to: string) => void;
  children: ReactNode;
}

const NAV_LINKS = APP_ROUTES.filter((route) => route.showInNav);

export function AppLayout({
  pathname,
  onNavigate,
  children,
}: AppLayoutProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const {
    state,
    openAuthModal,
    closeAuthModal,
    setAuthMode,
    showToast,
  } = useAppState();
  const { isAuthenticated, profile, logout } = useAuth();

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  const handleOpenAuth = (mode: 'login' | 'signup') => {
    openAuthModal(mode);
    setMobileMenuOpen(false);
  };

  const handleLogout = () => {
    void logout().then(() => {
      setMobileMenuOpen(false);
      showToast('Signed out of your student session.');
    });
  };

  const handleNav = (path: string) => {
    onNavigate(path);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-soft-lavender text-dark-plum">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-[11px] focus:bg-dark-plum focus:px-4 focus:py-2.5 focus:text-[12px] focus:font-semibold focus:text-white focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-soft-lavender"
      >
        Skip to main content
      </a>
      <TopNav
        pathname={pathname}
        links={NAV_LINKS}
        mobileMenuOpen={mobileMenuOpen}
        isAuthenticated={isAuthenticated}
        studentName={profile?.fullName}
        onToggleMobileMenu={() => setMobileMenuOpen((prev) => !prev)}
        onNavigate={handleNav}
        onOpenAuth={handleOpenAuth}
        onLogout={handleLogout}
      />

      <MobileDrawer
        open={mobileMenuOpen}
        pathname={pathname}
        links={NAV_LINKS}
        isAuthenticated={isAuthenticated}
        onClose={() => setMobileMenuOpen(false)}
        onNavigate={handleNav}
        onOpenAuth={handleOpenAuth}
        onLogout={handleLogout}
      />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-[1370px] px-[5.2%] pb-[70px] pt-[36px] focus:outline-none animate-campus-fade"
      >
        {children}
      </main>

      <AuthModal
        open={state.authModalOpen}
        mode={state.authModalMode}
        onModeChange={setAuthMode}
        onClose={closeAuthModal}
        onNotify={showToast}
      />

      <Toast message={state.toastMessage} />
    </div>
  );
}

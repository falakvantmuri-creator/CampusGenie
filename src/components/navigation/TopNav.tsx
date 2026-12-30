import { LogOut, Menu, User, X } from 'lucide-react';
import { BrandMark, Button } from '@/src/components/ui';
import type { RouteDefinition } from '@/src/config/routes';
import { cn } from '@/src/utils';

export function isNavRouteActive(pathname: string, routePath: string): boolean {
  if (routePath === '/assistant' && pathname === '/') {
    return true;
  }
  return pathname === routePath;
}

export interface TopNavProps {
  pathname: string;
  links: readonly RouteDefinition[];
  mobileMenuOpen: boolean;
  isAuthenticated?: boolean;
  studentName?: string;
  onToggleMobileMenu: () => void;
  onNavigate: (path: string) => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onLogout?: () => void;
}

export function TopNav({
  pathname,
  links,
  mobileMenuOpen,
  isAuthenticated = false,
  studentName,
  onToggleMobileMenu,
  onNavigate,
  onOpenAuth,
  onLogout,
}: TopNavProps) {
  return (
    <header className="sticky top-0 z-30 flex h-[66px] items-center justify-between gap-4 bg-dark-plum px-[5.2%] text-soft-lavender shadow-[0_8px_24px_rgba(50,17,61,0.15)] md:h-[76px]">
      <a
        href="/"
        onClick={(event) => {
          event.preventDefault();
          onNavigate('/');
        }}
        className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-lavender"
      >
        <BrandMark />
      </a>

      <nav
        aria-label="Primary navigation"
        className="hidden items-center text-[12px] font-medium text-[rgba(242,234,244,0.82)] lg:flex lg:gap-[12px] xl:gap-[18px]"
      >
        {links.map((route) => {
          const active = isNavRouteActive(pathname, route.path);
          return (
            <a
              key={route.path}
              href={route.path}
              onClick={(event) => {
                event.preventDefault();
                onNavigate(route.path);
              }}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'whitespace-nowrap shrink-0 rounded px-1 py-1 transition-colors duration-150 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-lavender',
                active
                  ? 'font-semibold text-white underline decoration-soft-lavender/70 decoration-2 underline-offset-8'
                  : '',
              )}
            >
              {route.path === '/assistant' ? 'AI Chatbot' : route.label}
            </a>
          );
        })}
      </nav>

      <div className="flex shrink-0 items-center gap-[10px]">
        {isAuthenticated ? (
          <>
            <button
              type="button"
              onClick={() => onNavigate('/profile')}
              className="hidden max-w-[140px] truncate rounded-[12px] bg-[rgba(242,234,244,0.12)] px-3 py-2 text-[11px] font-medium text-soft-lavender hover:bg-[rgba(242,234,244,0.2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-lavender lg:inline-block"
            >
              {studentName || 'Profile'}
            </button>
            <Button
              variant="outline"
              className="hidden lg:inline-flex"
              onClick={onLogout}
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Logout
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="outline"
              className="hidden lg:inline-flex"
              onClick={() => onOpenAuth('login')}
            >
              Login
            </Button>
            <Button
              variant="primary"
              className="hidden lg:inline-flex"
              onClick={() => onOpenAuth('signup')}
            >
              Sign Up
            </Button>
          </>
        )}

        <button
          type="button"
          title={isAuthenticated ? 'Profile' : 'Sign in'}
          aria-label={isAuthenticated ? 'Open student profile' : 'Open login dialog'}
          onClick={() => (isAuthenticated ? onNavigate('/profile') : onOpenAuth('login'))}
          className="grid h-[38px] w-[38px] place-items-center rounded-[12px] bg-[rgba(242,234,244,0.12)] text-soft-lavender transition-colors hover:bg-[rgba(242,234,244,0.22)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-lavender"
        >
          <User className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onToggleMobileMenu}
          aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={mobileMenuOpen}
          className="grid h-[38px] w-[38px] place-items-center rounded-[12px] bg-[rgba(242,234,244,0.12)] text-soft-lavender transition-colors hover:bg-[rgba(242,234,244,0.22)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-lavender lg:hidden"
        >
          {mobileMenuOpen ? (
            <X className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Menu className="h-5 w-5" aria-hidden="true" />
          )}
        </button>
      </div>
    </header>
  );
}

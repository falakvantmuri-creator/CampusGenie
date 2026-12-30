import { useEffect } from 'react';
import { Button } from '@/src/components/ui';
import type { RouteDefinition } from '@/src/config/routes';
import { cn } from '@/src/utils';
import { isNavRouteActive } from './TopNav';

export interface MobileDrawerProps {
  open: boolean;
  pathname: string;
  links: readonly RouteDefinition[];
  isAuthenticated?: boolean;
  onClose: () => void;
  onNavigate: (path: string) => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onLogout?: () => void;
}

export function MobileDrawer({
  open,
  pathname,
  links,
  isAuthenticated = false,
  onClose,
  onNavigate,
  onOpenAuth,
  onLogout,
}: MobileDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-20 lg:hidden">
      <div
        className="fixed inset-0 bg-[rgba(50,17,61,0.45)]"
        onClick={onClose}
        aria-hidden="true"
      />
      <nav
        aria-label="Mobile navigation"
        className="fixed left-0 right-0 top-[66px] border-t border-[rgba(242,234,244,0.12)] bg-dark-plum px-[5.2%] py-5 text-soft-lavender shadow-[0_18px_40px_rgba(50,17,61,0.28)] animate-campus-fade md:top-[76px]"
      >
        <div className="flex flex-col gap-1">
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
                  'min-h-[44px] flex items-center rounded-[11px] px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-lavender',
                  active
                    ? 'bg-ripe-plum font-semibold text-white'
                    : 'text-[rgba(242,234,244,0.86)] hover:bg-[rgba(242,234,244,0.12)] hover:text-white',
                )}
              >
                {route.path === '/assistant' ? 'AI Chatbot' : route.label}
              </a>
            );
          })}
        </div>

        <div className="mt-4 flex gap-2.5 border-t border-[rgba(242,234,244,0.15)] pt-4">
          {isAuthenticated ? (
            <Button variant="outline" className="flex-1" onClick={onLogout}>
              Logout
            </Button>
          ) : (
            <>
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => onOpenAuth('login')}
              >
                Login
              </Button>
              <Button
                variant="primary"
                className="flex-1"
                onClick={() => onOpenAuth('signup')}
              >
                Sign Up
              </Button>
            </>
          )}
        </div>
      </nav>
    </div>
  );
}

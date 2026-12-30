import { Lock } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button, Surface } from '@/src/components/ui';
import { useAppState } from '@/src/context/AppContext';
import { useAuth } from '@/src/context/AuthContext';

export interface ProtectedRouteProps {
  children: ReactNode;
  title?: string;
  description?: string;
}

export function ProtectedRoute({
  children,
  title = 'Sign in required',
  description = 'Please sign in with your student account to view and update this section.',
}: ProtectedRouteProps) {
  const { isAuthenticated, isLoading } = useAuth();
  const { openAuthModal } = useAppState();

  if (isLoading) {
    return (
      <Surface className="mx-auto max-w-md p-8 text-center">
        <p className="text-[12px] text-[rgba(50,17,61,0.72)]">
          Checking your session…
        </p>
      </Surface>
    );
  }

  if (!isAuthenticated) {
    return (
      <Surface className="mx-auto max-w-md p-8 text-center">
        <div
          aria-hidden="true"
          className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-[14px] bg-soft-lavender text-ripe-plum"
        >
          <Lock className="h-5 w-5" />
        </div>
        <h1 className="font-display text-[24px] font-bold text-luxury-purple">
          {title}
        </h1>
        <p className="mt-2 text-[12px] leading-relaxed text-[rgba(50,17,61,0.68)]">
          {description}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button variant="primary" onClick={() => openAuthModal('login')}>
            Login
          </Button>
          <Button variant="secondary" onClick={() => openAuthModal('signup')}>
            Create account
          </Button>
        </div>
        <p className="mt-4 text-[10px] text-[rgba(50,17,61,0.6)]">
          Demo account: student@campus.edu (any 6+ character password)
        </p>
      </Surface>
    );
  }

  return <>{children}</>;
}

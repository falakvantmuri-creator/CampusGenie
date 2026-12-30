import { useCallback, useEffect, useState } from 'react';
import { appConfig } from '@/src/config/app.config';

function readCurrentPath(): string {
  const path = window.location.pathname;
  return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
}

export interface RouterState {
  pathname: string;
  navigate: (to: string) => void;
}

export function useRouter(): RouterState {
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? readCurrentPath() : appConfig.defaultRoute,
  );

  useEffect(() => {
    const handlePopState = () => {
      setPathname(readCurrentPath());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = useCallback((to: string) => {
    const normalized = to.startsWith('/') ? to : `/${to}`;
    if (window.location.pathname !== normalized) {
      window.history.pushState({}, '', normalized);
    }
    setPathname(normalized);
  }, []);

  return { pathname, navigate };
}

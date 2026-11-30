import { useLocation, useRouter, useRouterState } from '@tanstack/react-router';
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { HeaderSearchPreset } from './types';

type Registration = { pathname: string; preset: HeaderSearchPreset };

const HeaderSearchPresetContext = createContext<HeaderSearchPreset | undefined>(undefined);
const RegisterHeaderSearchPreset = createContext<((preset: HeaderSearchPreset) => () => void) | undefined>(undefined);

function routePath(pathname: string) {
  return pathname.replace(/\/+$/, '') || '/';
}

export function HeaderSearchPresetProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = useLocation({ select: (location) => location.pathname });
  // During a pending route load the live pathname and the mounted match can differ.
  const ownerPathname = useRouterState({
    select: (state) => state.matches.at(-1)?.pathname ?? state.location.pathname,
  });
  const installed = useRef<Registration | undefined>(undefined);
  const [current, setCurrent] = useState<Registration>();
  const register = useCallback(
    (preset: HeaderSearchPreset) => {
      const registration = { pathname: ownerPathname, preset };
      installed.current = registration;
      setCurrent(registration);
      return () => {
        if (installed.current !== registration) return;
        installed.current = undefined;
        setCurrent(undefined);
      };
    },
    [ownerPathname],
  );
  const activePreset = useMemo(() => {
    if (!current || routePath(current.pathname) !== routePath(pathname)) return undefined;
    return {
      ...current.preset,
      isCurrent: () =>
        installed.current === current &&
        routePath(router.state.location.pathname) === routePath(current.pathname) &&
        current.preset.isCurrent?.() !== false,
    };
  }, [current, pathname, router]);

  return (
    <RegisterHeaderSearchPreset.Provider value={register}>
      <HeaderSearchPresetContext.Provider value={activePreset}>{children}</HeaderSearchPresetContext.Provider>
    </RegisterHeaderSearchPreset.Provider>
  );
}

/** Register only from the route view that owns the currently admitted data. */
export function useRegisterHeaderSearchPreset(preset: HeaderSearchPreset | null) {
  const register = useContext(RegisterHeaderSearchPreset);
  useLayoutEffect(() => {
    if (preset && register) return register(preset);
  }, [preset, register]);
}

export function useHeaderSearchPreset() {
  return useContext(HeaderSearchPresetContext);
}

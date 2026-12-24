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
import type { HeaderSearchPreset, ListSearch } from './types';

type Registration = { pathname: string; preset: HeaderSearchPreset };

const MountedList = createContext<ListSearch | undefined>(undefined);
const ReportList = createContext<((list?: ListSearch) => void) | undefined>(undefined);

export function useMountedListSearch(list?: ListSearch) {
  const report = useContext(ReportList);
  useLayoutEffect(() => {
    if (!list || !report) return;
    report(list);
    return () => report(undefined);
  }, [list, report]);
}

const HeaderSearchPresetContext = createContext<HeaderSearchPreset | undefined>(undefined);
const RegisterHeaderSearchPreset = createContext<((preset: HeaderSearchPreset) => () => void) | undefined>(undefined);

function routePath(pathname: string) {
  return pathname.replace(/\/+$/, '') || '/';
}

export function HeaderSearchPresetProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = useLocation({ select: (location) => location.pathname });
  // Compare two router locations. A match may retain an encoded slug while the location has Unicode.
  // The resolved location still names the mounted owner during navigation.
  const ownerPathname = useRouterState({
    select: (state) => state.resolvedLocation?.pathname ?? state.location.pathname,
  });
  const installed = useRef<Registration | undefined>(undefined);
  const [mounted, report] = useState<ListSearch>();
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
      <ReportList.Provider value={report}>
        <MountedList.Provider value={mounted}>
          <HeaderSearchPresetContext.Provider value={activePreset}>{children}</HeaderSearchPresetContext.Provider>
        </MountedList.Provider>
      </ReportList.Provider>
    </RegisterHeaderSearchPreset.Provider>
  );
}

/** Register only from the route view that owns the currently admitted data. */
export function useRegisterHeaderSearchPreset(preset: HeaderSearchPreset | null) {
  const mounted = useContext(MountedList);
  const register = useContext(RegisterHeaderSearchPreset);
  useLayoutEffect(() => {
    if (preset && register) return register(preset);
  }, [preset, register]);
  return Boolean(preset?.list && mounted === preset.list);
}

export function useHeaderSearchPreset() {
  return useContext(HeaderSearchPresetContext);
}

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

export type HeaderSearchFilterRegion = {
  activeCount: number;
  expanded?: boolean;
  controls?: string;
  open(): void;
};

type Registration = {
  owner: object;
  region: HeaderSearchFilterRegion;
};

type HeaderSearchFilterContextValue = {
  region: HeaderSearchFilterRegion | null;
  overlayRegion: HeaderSearchFilterRegion | null;
  register(owner: object, region: HeaderSearchFilterRegion | null, overlay: boolean): () => void;
};

const HeaderSearchFilterContext = createContext<HeaderSearchFilterContextValue | null>(null);

export function useHasShellSearch() {
  return useContext(HeaderSearchFilterContext) !== null;
}

/** Connect the single header Filters action to the route's existing filter controls. */
export function HeaderSearchFilterProvider({ children }: { children: ReactNode }) {
  const [registrations, setRegistrations] = useState<{ page?: Registration; overlay?: Registration }>({});
  const current = useRef(registrations);
  const register = useCallback((owner: object, region: HeaderSearchFilterRegion | null, overlay: boolean) => {
    const slot = overlay ? 'overlay' : 'page';
    const retire = (registration: Registration) => {
      if (current.current[slot] !== registration) return;
      const next = { ...current.current };
      delete next[slot];
      current.current = next;
      setRegistrations(next);
    };
    if (!region) {
      const bound = current.current[slot];
      if (bound?.owner === owner) retire(bound);
      return () => undefined;
    }

    const next = { owner, region };
    current.current = { ...current.current, [slot]: next };
    setRegistrations(current.current);
    return () => retire(next);
  }, []);

  return (
    <HeaderSearchFilterContext.Provider
      value={{
        region: registrations.page?.region ?? null,
        overlayRegion: registrations.overlay?.region ?? null,
        register,
      }}
    >
      {children}
    </HeaderSearchFilterContext.Provider>
  );
}

/** Register the route's actual current filter surface with the shared header owner. */
export function useRegisterHeaderSearchFilters(available: boolean, region: HeaderSearchFilterRegion, overlay = false) {
  const context = useContext(HeaderSearchFilterContext);
  const register = context?.register;
  const owner = useRef<object>({});
  useEffect(() => {
    if (!register) return;
    return register(owner.current, available ? region : null, overlay);
  }, [available, register, region, overlay]);
}

export function useHeaderSearchFilterRegion(overlay = false): HeaderSearchFilterRegion | null {
  const context = useContext(HeaderSearchFilterContext);
  return (overlay ? context?.overlayRegion : context?.region) ?? null;
}

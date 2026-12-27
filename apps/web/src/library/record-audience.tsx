import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { GlobeIcon, LockKeyholeIcon } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { browserObservation } from '../reader/lifetime/index';
import { useSession } from '../session/query';
import type { ShelfPreferences } from './settings-contract';

export const recordAudiences = ['private', 'public'] as const;
export type RecordAudience = (typeof recordAudiences)[number];
export type AudienceDefaults = NonNullable<ShelfPreferences['recordAudiences']>;
export type RecordAction = keyof AudienceDefaults;
export const defaultAudienceQuery = ['library-record-defaults'] as const;

export function audienceLabel(value: RecordAudience, options?: { locale: Locale }) {
  return value === 'public' ? m.library_visibility_public({}, options) : m.library_visibility_private({}, options);
}

export function followAudienceHelp(locale: Locale, collections: boolean | null = null) {
  const options = { locale };
  const settings = {
    collections: m.settings_public_collections({}, options),
    activity: m.settings_public_activity_heading({}, options),
  };
  return {
    private: m.library_follow_private_help({}, options),
    public:
      collections === null
        ? m.library_follow_public_help(settings, options)
        : collections
          ? m.library_follow_profile_enabled(settings, options)
          : m.library_follow_hidden(settings, options),
  };
}

export function RecordAudienceField({
  value,
  onChange,
  disabled = false,
  label,
  descriptions,
}: {
  value: RecordAudience;
  onChange: (value: RecordAudience) => void;
  disabled?: boolean;
  label?: string;
  descriptions?: Record<RecordAudience, string>;
}) {
  return (
    <Select
      value={value}
      disabled={disabled}
      onValueChange={(next) => {
        if (next === 'private' || next === 'public') onChange(next);
      }}
    >
      <SelectTrigger aria-label={label ?? m.library_record_visibility()} className="w-fit max-w-full">
        {value === 'public' ? (
          <GlobeIcon aria-hidden className="size-4" />
        ) : (
          <LockKeyholeIcon aria-hidden className="size-4" />
        )}
        <SelectValue>{audienceLabel(value)}</SelectValue>
      </SelectTrigger>
      <SelectContent
        alignItemWithTrigger={false}
        className={descriptions ? 'w-72 max-w-[calc(100vw-2rem)]' : undefined}
      >
        {recordAudiences.map((option) => (
          <SelectItem key={option} value={option}>
            {descriptions ? (
              <span className="grid min-w-0 gap-1 whitespace-normal">
                <span className="font-medium">{audienceLabel(option)}</span>
                <span className="text-muted-foreground">{descriptions[option]}</span>
              </span>
            ) : (
              audienceLabel(option)
            )}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** A default is only a starting choice for a new record. An existing receipt always wins. */
const Defaults = createContext<{
  choices: AudienceDefaults;
  request: () => void;
  owner: number | undefined;
  loading: boolean;
}>({ choices: {}, request: () => {}, owner: undefined, loading: false });
export function useRecordDefault(kind: RecordAction): RecordAudience {
  const { choices, request } = useContext(Defaults);
  useEffect(request, [request]);
  return choices[kind] === 'public' ? 'public' : 'private';
}

export function useLikeDefault() {
  const preferred = useRecordDefault('like');
  return useContext(Defaults).loading ? undefined : preferred;
}

/** Resolve once per draft. A background refresh must never change the audience being reviewed. */
export function useInitialRecordDefault(kind: 'collection'): RecordAudience | undefined {
  const { owner, loading } = useContext(Defaults);
  const preferred = useRecordDefault(kind);
  const [initial, setInitial] = useState<{ owner: number | undefined; value: RecordAudience }>();
  if (initial && initial.owner === owner) return initial.value;
  if (loading) return undefined;
  setInitial({ owner, value: preferred });
  return preferred;
}

export function RecordDefaultsProvider({ children }: { children: ReactNode }) {
  const [requested, setRequested] = useState(false);
  const [request] = useState(() => () => setRequested(true));
  const session = useSession();
  const source = browserObservation(useQueryClient());
  const snapshot = useSyncExternalStore(source.subscribe, source.getSnapshot, source.getServerSnapshot);
  const owner =
    snapshot.state === 'signed-in' && session.state === 'signed-in' && session.subject === snapshot.observation.subject
      ? snapshot.observation
      : null;
  const defaults = useQuery({
    queryKey: [...defaultAudienceQuery, owner?.id, owner?.subject],
    enabled: requested && !!owner,
    queryFn: async ({ signal }) => {
      const { readRecordDefaults } = await import('./record-defaults-server');
      return readRecordDefaults({ signal });
    },
    retry: false,
    gcTime: 0,
    staleTime: 30_000,
  });
  const choices =
    owner && defaults.isSuccess && !defaults.isFetching && defaults.data?.accountId === owner.subject
      ? defaults.data.choices
      : {};
  const loading = session.state === 'signed-in' && (!owner || defaults.isPending || defaults.isFetching);
  return <Defaults value={{ choices, request, owner: owner?.id, loading }}>{children}</Defaults>;
}

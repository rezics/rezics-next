import { useQueryClient } from '@tanstack/react-query';
import {
  BadgeCheck,
  BookOpenCheck,
  ChevronRight,
  ClipboardList,
  FileUp,
  Globe,
  Layers,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ListRow, ListRowLink } from '@rezics/ui/list-row';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { Button } from '@rezics/ui/shadcn/button';
import { privateReaderSessionSource } from '../../moderation/private-reader-lifetime';
import { privateReaderFingerprint, samePrivateReader } from '../../moderation/private-reader-origin';
import { m } from '../../paraglide/messages.js';
import { localizeHref } from '../../paraglide/runtime.js';
import { PageHeading } from '../../shell/page-heading';
import { PlatformReturn } from '../return-link';
import type { StaffRead } from './actions';
import type { StaffDuties, StaffDuty } from './eligibility';

type StaffSession = ReturnType<typeof privateReaderSessionSource>;
type StaffObservation = {
  source: StaffSession;
  revision: number;
  attempt: number;
  duties: StaffDuties | null;
};

type Permission = Extract<StaffDuty, { state: 'permitted' }>;
const destinations: Record<
  Permission['destination'],
  {
    href: string;
    label(): string;
    description(): string;
    icon: LucideIcon;
  }
> = {
  workbench: {
    href: '/moderation/workbench',
    label: m.moderation_workbench_heading,
    description: m.rw_staff_workbench,
    icon: ShieldCheck,
  },
  directory: {
    href: '/moderation/workbench',
    label: m.moderation_directory_heading,
    description: m.rw_staff_directory,
    icon: Layers,
  },
  catalogue: {
    href: '/moderation/catalogue',
    label: m.moderation_manual_catalogue,
    description: m.rw_staff_catalogue,
    icon: BookOpenCheck,
  },
  verification: {
    href: '/review/account-verifications',
    label: m.av_review_title,
    description: m.rw_staff_verification,
    icon: BadgeCheck,
  },
  imports: { href: '/imports/review', label: m.prq_title, description: m.rw_staff_imports, icon: ClipboardList },
  publication: {
    href: '/catalogue/definitions/publish',
    label: m.definition_publication_title,
    description: m.rw_staff_publication,
    icon: FileUp,
  },
  exposure: { href: '/platform/exposure', label: m.exposure_title, description: m.rw_staff_exposure, icon: Globe },
};

const sections = [
  { title: m.rw_staff_reviews, duties: ['moderation', 'catalogue', 'verification', 'imports'] },
  { title: m.rw_staff_platform, duties: ['publication', 'exposure'] },
] as const;

function needsRetry(duties: StaffDuties | null | undefined, now: number) {
  return (
    !duties ||
    Object.values(duties).some(
      (duty) => duty.state === 'unavailable' || (duty.state === 'permitted' && duty.validUntil <= now),
    )
  );
}

export function StaffToolsPage({ read }: { read: (signal: AbortSignal) => Promise<StaffRead> }) {
  const source = privateReaderSessionSource(useQueryClient());
  const revision = useSyncExternalStore(source.subscribe, source.snapshot, () => -1);
  const session = source.read();
  const subject = session?.state === 'signed-in' && source.query()?.state.status === 'success' ? session.subject : null;
  const csrf = session?.csrfToken ?? null;
  const [observation, setObservation] = useState<StaffObservation | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [now, setNow] = useState(Date.now);
  const heading = useRef<HTMLHeadingElement>(null);
  const retry = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!subject || source.snapshot() !== revision) return;
    const controller = new AbortController();
    const current = () => !controller.signal.aborted && source.snapshot() === revision;
    const publish = (duties: StaffDuties | null) => {
      if (!current()) return;
      if (retry.current === document.activeElement && !needsRetry(duties, Date.now())) heading.current?.focus();
      setObservation({ source, revision, attempt, duties });
      setNow(Date.now());
    };
    void (async () => {
      try {
        const csrfFingerprint = await privateReaderFingerprint(csrf);
        if (!current()) return;
        const response = await read(controller.signal);
        publish(response && samePrivateReader({ subject, csrfFingerprint }, response.origin) ? response.duties : null);
      } catch {
        publish(null);
      }
    })();
    return () => controller.abort();
  }, [attempt, csrf, read, revision, source, subject]);

  const current = observation?.source === source && observation.revision === revision ? observation : null;
  const duties = current?.duties;

  useEffect(() => {
    if (!duties) return;
    const deadlines = Object.values(duties).flatMap((duty) =>
      duty.state === 'permitted' && duty.validUntil > now ? [duty.validUntil] : [],
    );
    if (!deadlines.length) return;
    const checkExpiry = () => setNow(Date.now());
    const timer = setTimeout(checkExpiry, Math.max(1, Math.min(...deadlines) - Date.now()));
    window.addEventListener('pageshow', checkExpiry);
    document.addEventListener('visibilitychange', checkExpiry);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pageshow', checkExpiry);
      document.removeEventListener('visibilitychange', checkExpiry);
    };
  }, [duties, now]);

  const loading = !!subject && !current;
  const refreshing = !!subject && !!current && current.attempt !== attempt;
  useLoadingFeedback(refreshing);
  const groups = sections.flatMap(({ title, duties: keys }) => {
    const links = keys.flatMap((key): Permission[] => {
      const duty = duties?.[key];
      return duty?.state === 'permitted' && duty.validUntil > now ? [duty] : [];
    });
    return links.length ? [{ title, links }] : [];
  });
  const unavailable = !loading && needsRetry(duties, now);

  return (
    <div className="@container mx-auto w-full min-w-0 max-w-4xl space-y-3 pb-8 wrap-anywhere">
      <PlatformReturn to="accounts" />
      <section aria-labelledby="staff-tools-heading" className="space-y-6">
        <PageHeading ref={heading} tabIndex={-1} id="staff-tools-heading">
          {m.staff_tools_title()}
        </PageHeading>
        {loading && (
          <div role="status" className="space-y-3 text-sm text-muted-foreground">
            {m.staff_tools_loading()}
            <Skeleton aria-hidden className="mt-4 h-5 w-2/5 motion-reduce:animate-none" />
            <Skeleton aria-hidden className="h-4 w-3/5 motion-reduce:animate-none" />
          </div>
        )}
        {groups.map(({ title, links }) => (
          <div
            key={title()}
            className="grid min-w-0 gap-x-6 border-t pt-3 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,3fr)]"
          >
            <h2 className="pt-2 text-sm font-semibold text-muted-foreground @2xl:pt-4">{title()}</h2>
            <ul className="min-w-0">
              {links.map(({ destination, validUntil }) => {
                const { href, label, description, icon: Icon } = destinations[destination];
                const detail = `staff-${destination}`;
                return (
                  <ListRow key={destination} className="flex items-start gap-3 py-3.5 @2xl:gap-4">
                    <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1 space-y-1">
                      <h3 className="text-base leading-snug font-semibold @2xl:text-lg">{label()}</h3>
                      <p id={detail} className="text-sm leading-relaxed text-muted-foreground">
                        {description()}
                      </p>
                    </div>
                    <ChevronRight
                      aria-hidden
                      className="size-4 shrink-0 self-center text-muted-foreground rtl:rotate-180"
                    />
                    <ListRowLink
                      href={localizeHref(href)}
                      aria-describedby={detail}
                      onClick={(event) => {
                        if (source.snapshot() !== revision || validUntil <= Date.now()) event.preventDefault();
                      }}
                    >
                      {label()}
                    </ListRowLink>
                  </ListRow>
                );
              })}
            </ul>
          </div>
        ))}
        {unavailable && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <p role="status" className="text-sm">
              {refreshing ? m.staff_tools_loading() : m.staff_tools_unavailable()}
            </p>
            {subject && (
              <Button
                ref={retry}
                variant="outline"
                className="h-auto min-h-11 max-w-full whitespace-normal"
                disabled={refreshing}
                focusableWhenDisabled
                onClick={() => setAttempt((value) => value + 1)}
              >
                {m.editorial_retry()}
              </Button>
            )}
          </div>
        )}
        {!loading && !unavailable && !groups.length && <p role="status">{m.staff_tools_empty()}</p>}
      </section>
    </div>
  );
}

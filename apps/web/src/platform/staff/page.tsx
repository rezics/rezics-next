import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { privateReaderSessionSource } from '../../moderation/private-reader-lifetime';
import { privateReaderFingerprint, samePrivateReader } from '../../moderation/private-reader-origin';
import { m } from '../../paraglide/messages.js';
import { localizeHref } from '../../paraglide/runtime.js';
import { PageHeading } from '../../shell/page-heading';
import type { StaffRead } from './actions';
import type { StaffDuties, StaffDuty } from './eligibility';

type StaffSession = ReturnType<typeof privateReaderSessionSource>;
type StaffObservation = {
  source: StaffSession;
  revision: number;
  attempt: number;
  duties: StaffDuties | null;
};

const destinations: Record<
  Extract<StaffDuty, { state: 'permitted' }>['destination'],
  { href: string; label(): string }
> = {
  workbench: { href: '/moderation/workbench', label: m.moderation_workbench_heading },
  directory: { href: '/moderation/workbench', label: m.moderation_directory_heading },
  catalogue: { href: '/moderation/catalogue', label: m.moderation_manual_catalogue },
  verification: { href: '/review/account-verifications', label: m.av_review_title },
  imports: { href: '/imports/review', label: m.prq_title },
  publication: { href: '/catalogue/definitions/publish', label: m.definition_publication_title },
  exposure: { href: '/platform/exposure', label: m.exposure_title },
};

export function StaffToolsPage({ read }: { read: (signal: AbortSignal) => Promise<StaffRead> }) {
  const source = privateReaderSessionSource(useQueryClient());
  const revision = useSyncExternalStore(source.subscribe, source.snapshot, () => -1);
  const session = source.read();
  const subject = session?.state === 'signed-in' && source.query()?.state.status === 'success' ? session.subject : null;
  const csrf = session?.csrfToken ?? null;
  const [observation, setObservation] = useState<StaffObservation | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!subject || source.snapshot() !== revision) return;
    const controller = new AbortController();
    const current = () => !controller.signal.aborted && source.snapshot() === revision;
    const publish = (duties: StaffDuties | null) => {
      if (!current()) return;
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

  const current =
    observation?.source === source && observation.revision === revision && observation.attempt === attempt
      ? observation
      : null;
  const duties = current?.duties;
  useEffect(() => {
    if (!duties) return;
    const deadlines = Object.values(duties).flatMap((duty) =>
      duty.state === 'permitted' && duty.validUntil > now ? [duty.validUntil] : [],
    );
    if (!deadlines.length) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(1, Math.min(...deadlines) - Date.now()));
    return () => clearTimeout(timer);
  }, [duties, now]);

  const loading = !!subject && !current;
  const observed: StaffDuty[] = duties ? Object.values(duties) : [];
  const available = observed.flatMap((duty) => (duty.state === 'permitted' && duty.validUntil > now ? [duty] : []));
  const unavailable =
    !loading &&
    (!duties ||
      observed.some((duty) => duty.state === 'unavailable' || (duty.state === 'permitted' && duty.validUntil <= now)));
  return (
    <section aria-labelledby="staff-tools-heading" className="mx-auto grid w-full min-w-0 max-w-3xl gap-6">
      <PageHeading id="staff-tools-heading">{m.staff_tools_title()}</PageHeading>
      {available.length ? (
        <ul className="min-w-0 divide-y divide-border border-y border-border">
          {available.map(({ destination, validUntil }) => {
            const { href, label } = destinations[destination];
            return (
              <li key={destination}>
                <a
                  className="block px-2 py-3 font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
                  href={localizeHref(href)}
                  onClick={(event) => {
                    if (source.snapshot() !== revision || validUntil <= Date.now()) event.preventDefault();
                  }}
                >
                  {label()}
                </a>
              </li>
            );
          })}
        </ul>
      ) : null}
      {loading ? <p role="status">{m.staff_tools_loading()}</p> : null}
      {unavailable ? (
        <div className="space-y-3">
          <p role="status">{m.staff_tools_unavailable()}</p>
          {subject ? <Button onClick={() => setAttempt((value) => value + 1)}>{m.editorial_retry()}</Button> : null}
        </div>
      ) : null}
      {!loading && !unavailable && !available.length ? <p role="status">{m.staff_tools_empty()}</p> : null}
    </section>
  );
}

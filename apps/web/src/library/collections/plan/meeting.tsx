import { Button } from '@rezics/ui/shadcn/button';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { RealmPicker, type RealmChoice } from '../../../community/realm-picker';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { browserObservation, type BrowserReader } from '../../../reader/lifetime/index';
import type { ComparisonPlan } from './append';
import { planCopy } from './copy';

type Offer = {
  key: string;
  realmId: string;
  locale: string;
  assignment: string;
  editions: { id: string; label: string }[];
};

// History carries only a random handle. One offer survives the route transition for this reader.
const offers = new WeakMap<BrowserReader, Offer>();

export function useMeetingPlan(realmId: string, viewer: string | null | undefined, locale: string) {
  const router = useRouter();
  const session = browserObservation(useQueryClient());
  const [offer] = useState(() => {
    const reader = session.getSnapshot();
    if (reader.state !== 'signed-in' || reader.observation.subject !== viewer) return;
    const plan = offers.get(reader.observation);
    const state = router.state.location.state;
    if (
      !plan ||
      !('clubPlan' in state) ||
      state.clubPlan !== plan.key ||
      plan.realmId !== realmId ||
      plan.locale !== locale
    )
      return;
    return { reader: reader.observation, plan };
  });
  useEffect(() => {
    if (offer && offers.get(offer.reader) === offer.plan) offers.delete(offer.reader);
  }, [offer]);
  const reader = session.getSnapshot();
  return offer && reader.state === 'signed-in' && reader.observation === offer.reader ? offer.plan : undefined;
}

export function PlanMeeting({
  viewer,
  comparison,
  current,
}: {
  viewer: string;
  comparison: ComparisonPlan;
  current: () => boolean;
}) {
  const router = useRouter();
  const session = browserObservation(useQueryClient());
  const [realm, choose] = useState<RealmChoice | null>(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const locale = getLocale();

  async function open() {
    if (!realm || realm.viewer !== viewer || picking || busy || !current()) return;
    setBusy(true);
    setError('');
    try {
      const verified = await comparison.verify();
      if (!mounted.current || !current()) return;
      const reader = session.getSnapshot();
      if (!verified || reader.state !== 'signed-in' || reader.observation.subject !== viewer) {
        setError(planCopy[locale].changed);
        return;
      }
      const { realmId } = realm;
      const key = crypto.randomUUID();
      const { editions, assignment } = comparison;
      offers.set(reader.observation, { key, realmId, locale, editions, assignment });
      await router.navigate({
        to: '/realms/$id/manage',
        params: { id: realmId },
        search: { section: 'schedule' },
        state: (previous) => ({ ...previous, clubPlan: key }),
      });
    } catch {
      if (mounted.current && current()) setError(m.subject_section_failed());
    } finally {
      if (mounted.current && current()) setBusy(false);
    }
  }

  return (
    <div className="mt-3 grid min-w-0 gap-2 border-t pt-3">
      <RealmPicker
        label={m.realm_reading_schedule_heading()}
        viewer={viewer}
        value={realm}
        onEditingChange={setPicking}
        onValueChange={choose}
        disabled={busy}
      />
      {realm && (
        <Button
          type="button"
          className="ui-control h-auto max-w-full justify-self-start py-2 whitespace-normal"
          onClick={() => void open()}
          disabled={busy || picking}
        >
          {m.realm_reading_schedule_edit()}
        </Button>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

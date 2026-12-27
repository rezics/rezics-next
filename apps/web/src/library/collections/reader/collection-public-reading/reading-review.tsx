import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Download } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { m } from '../../../../paraglide/messages.js';
import { collectionSharedMemberAddress } from '../../../../subject/collection-return';
import { ReadingChoices, type Selection } from './reading-choices';
import { downloadReadings } from './reading-download';
import { checkPlan, planLimit, storePlan, type Review, type SavedPlan } from './reading-plan';

export function ReadingReview({
  collectionId, pageHref, choices, onChange, previous, onSaved, back,
}: Selection & {
  collectionId: string;
  previous: SavedPlan | undefined;
  onSaved: (plan: SavedPlan) => void;
  back: () => void;
}) {
  const [request, setRequest] = useState({ choices, previous });
  const [result, setResult] = useState<Review>();
  const [busy, setBusy] = useState(true);
  const [remember, setRemember] = useState(false);
  const [message, setMessage] = useState('');
  const download = useRef<AbortController | null>(null);
  const start = useRef<HTMLButtonElement>(null);
  function focusStart() {
    start.current?.focus();
    start.current?.scrollIntoView({ block: 'nearest' });
  }
  useEffect(() => {
    focusStart();
    const controller = new AbortController();
    checkPlan(collectionId, request.choices, request.previous, controller.signal).then(
      value => {
        if (controller.signal.aborted) return;
        setResult(value);
        setBusy(false);
      },
      () => { if (!controller.signal.aborted) setBusy(false) },
    );
    return () => {
      controller.abort();
      download.current?.abort();
    };
  }, [collectionId, request]);

  const selected = (result ? [...result.plan.entries, ...result.additions] : [])
    .filter(row => choices.some(choice => choice.id === row.id))
    .sort((a,b) => a.day.localeCompare(b.day));

  async function save() {
    const controller = new AbortController();
    download.current = controller;
    setBusy(true);
    setMessage('');
    try {
      const fresh = await checkPlan(collectionId, choices, previous, controller.signal);
      if (controller.signal.aborted) return;
      const entries = fresh.plan.entries;
      if (fresh.missing.length || selected.some(({ id, day, title, chapter }) =>
        !entries.some(row => row.id === id && row.day === day && row.title === title && row.chapter === chapter)
      )) {
        setResult(fresh);
        setMessage(m.collection_plan_changed());
        focusStart();
        return;
      }
      try {
        downloadReadings(entries.map(row => {
          const href = collectionSharedMemberAddress(pageHref, row.id);
          if (!href) throw new Error('Missing reading address');
          return { ...row, href, collectionId, memberId: row.id };
        }));
      } catch {
        setMessage(m.library_export_save_failed());
        return;
      }
      if (remember) {
        if (!storePlan(collectionId, fresh.plan)) {
          setMessage(m.collection_plan_storage_error());
          return;
        }
        onSaved(fresh.plan);
        setRemember(false);
        setMessage(m.collection_plan_saved());
      } else setMessage(m.collection_plan_downloaded());
    } catch {
      if (!controller.signal.aborted) setMessage(m.collection_lists_agenda_error());
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  const controls = { choices, pageHref, disabled: busy, onChange: (next: Selection['choices']) => {
    setMessage('');
    onChange(next);
  }};
  return (
    <div className="space-y-3">
      <Button ref={start} className="ui-control" type="button" variant="outline" onClick={back}>
        {m.collection_plan_back()}
      </Button>
      {!result && !busy && (
        <div>
          <p role="alert">{m.collection_lists_agenda_error()}</p>
          <Button className="ui-control" type="button" onClick={() => { setBusy(true); setRequest({choices,previous}); }}>
            {m.library_collections_retry()}
          </Button>
        </div>
      )}
      {result && <>
        <ReadingChoices {...controls} rows={result.plan.entries} missing={result.missing} />
        {result.additions.length > 0 && (
          <>
            <h3 className="font-semibold">{m.collection_plan_new()}</h3>
            <ReadingChoices {...controls} rows={result.additions} />
          </>
        )}
        {(result.partial || (previous && !previous.through)) && <p>{m.collection_plan_partial()}</p>}
        {choices.length >= planLimit && <p>{m.collection_plan_limit()}</p>}
        <p className="text-muted-foreground">{m.collection_plan_file()}</p>
        <label className="ui-control flex cursor-pointer items-center gap-3">
          <Checkbox disabled={busy} checked={remember} onCheckedChange={setRemember} />
          {previous ? m.collection_plan_replace() : m.collection_plan_remember()}
        </label>
        <Button type="button" className="ui-control h-auto max-w-full whitespace-normal" disabled={busy || !selected.length || selected.length !== choices.length} onClick={save}>
          <Download aria-hidden />
          {m.collection_plan_download({ count: selected.length })}
        </Button>
      </>}
      {(busy || message) && <p role="status">{busy ? m.collection_lists_agenda_loading() : message}</p>}
    </div>
  );
}

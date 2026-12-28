import { collectionTextLimits, collectionTextIssue } from '../editor/collection-text-input';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { BookMarked, Download, LockKeyhole } from 'lucide-react';
import { useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { downloadLocalBlob } from '../../../shell/local-download';
import { useSession } from '../../../session/query';
import { ReadingTextPreview } from '../../reading-text-preview';
import { useCollectionCurrentAdmission, type CollectionAdmission } from '../reader/collection-current-admission';
import type { CollectionWriteResult } from '../collection-records';
import { AppendPlan, type ComparisonPlan } from './append';
import { PlanMeeting } from './meeting';
import { savePlan } from './commands';
import { entries, planLimit, type PlanEntry, type ReadingStop } from './contract';
import { planCopy } from './copy';

type Props = {
  plan: PlanEntry[];
  comparison?: ComparisonPlan | undefined;
  viewer: string | null;
  title?: string | undefined;
  beforeHandoff?: (() => Promise<boolean>) | undefined;
};
export function PlanActions(props: Props) {
  // Reordering the same stops keeps the private title but retires the old handoff and command.
  const stops = props.plan.length <= planLimit ? props.plan.map((entry) => JSON.stringify(entry)) : [];
  const order = JSON.stringify(stops);
  const admission = useCollectionCurrentAdmission(JSON.stringify([props.viewer, stops.sort()]), order);
  if (!stops.length) return null;
  return <TitleDraft key={admission.owner} {...props} admission={admission} order={order} />;
}

function TitleDraft({ order, ...props }: Props & { admission: CollectionAdmission; order: string }) {
  const [draft, setDraft] = useState<string>();
  const title =
    draft ??
    Array.from(props.title?.trim() || planCopy[getLocale()].plan)
      .slice(0, collectionTextLimits.title)
      .join('');
  return <Actions key={order} {...props} title={title} setTitle={setDraft} />;
}

function Actions({
  plan,
  viewer,
  admission,
  title,
  setTitle,
  beforeHandoff,
  comparison,
}: Props & { admission: CollectionAdmission; title: string; setTitle: (value: string) => void }) {
  const locale = getLocale();
  const copy = planCopy[locale];
  const session = useSession();
  const [result, setResult] = useState<CollectionWriteResult>();
  const [handoffError, setHandoffError] = useState<string>();
  const opener = useRef<HTMLButtonElement>(null);
  const preview = useRef<HTMLTextAreaElement>(null);
  const [review, setReview] = useState<{ text: string; episode: number }>();
  const assignment = comparison?.assignment;
  const open = !!review && review.episode === admission.episode && review.text === assignment;
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const intent = useRef<{ title: string; idempotencyKey: string } | null>(null);
  const canSave =
    viewer && session.state === 'signed-in' && session.subject === viewer && admission.current('collection.create');
  async function prepare(action: 'file' | 'assignment') {
    if (beforeHandoff && pending.current) return;
    setHandoffError(undefined);
    if (beforeHandoff) {
      pending.current = true;
      setBusy(true);
      try {
        // A different order, route or viewer retires the original action during the read.
        if (!(await beforeHandoff()) || !admission.observed()) return;
      } catch {
        if (admission.retained()) setHandoffError(m.subject_section_failed());
        return;
      } finally {
        pending.current = false;
        if (admission.retained()) setBusy(false);
      }
    }
    if (action === 'assignment') {
      if (assignment) setReview({ text: assignment, episode: admission.episode });
      return;
    }
    try {
      downloadLocalBlob(
        new Blob([JSON.stringify({ format: 'rezics.reading-plan/1', plan })], { type: 'application/json' }),
        'rezics-reading-plan.json',
      );
    } catch {
      setHandoffError(copy.downloadFailed);
    }
  }

  async function save() {
    if (!viewer || !canSave || pending.current || !!collectionTextIssue('title', title.trim()) || result?.ok) return;
    pending.current = true;
    setBusy(true);
    try {
      if (beforeHandoff && !(await beforeHandoff())) return;
      const csrf = admission.csrf('collection.create');
      if (!csrf) return;
      if (intent.current?.title !== title.trim())
        intent.current = { title: title.trim(), idempotencyKey: crypto.randomUUID() };
      const response = await savePlan({ data: { ...intent.current, viewer, plan }, headers: { 'X-CSRF-Token': csrf } });
      if (admission.retained()) setResult(response);
    } catch {
      if (admission.retained()) setResult({ ok: false, reason: 'unavailable' });
    } finally {
      pending.current = false;
      if (admission.retained()) setBusy(false);
    }
  }
  return (
    <div data-reading-plan="" className="min-w-0 space-y-2 text-sm">
      {canSave && !result?.ok && (
        <label className="grid min-w-0 gap-1 sm:max-w-md">
          <span className="font-medium">{m.library_collection_title()}</span>
          <Input
            className="ui-control"
            value={title}
            maxLength={collectionTextLimits.title}
            disabled={busy}
            onChange={(event) => {
              setTitle(event.currentTarget.value);
              setResult(undefined);
            }}
          />
        </label>
      )}
      <p className="text-muted-foreground">{viewer ? (canSave ? copy.scope : copy.blocked) : copy.guest}</p>
      <div className="flex flex-wrap items-center gap-2" aria-busy={busy}>
        {canSave &&
          (result?.ok ? (
            <a
              href={'/' + locale + '/collections/' + encodeURIComponent(result.id)}
              className={buttonVariants({ className: 'ui-control' })}
            >
              <BookMarked aria-hidden />
              {copy.open}
            </a>
          ) : (
            <Button
              className="ui-control"
              type="button"
              disabled={busy || !!collectionTextIssue('title', title.trim())}
              onClick={save}
            >
              <LockKeyhole aria-hidden />
              {copy.save}
            </Button>
          ))}
        {comparison && viewer && session.state === 'signed-in' && session.subject === viewer && (
          <AppendPlan viewer={viewer} plan={plan} comparison={comparison} admission={admission} disabled={busy} />
        )}
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          disabled={!!beforeHandoff && busy}
          onClick={() => void prepare('file')}
        >
          <Download aria-hidden />
          {copy.file}
        </Button>
        {assignment && (
          <Button
            ref={opener}
            type="button"
            variant="outline"
            className="ui-control max-w-full whitespace-normal"
            aria-haspopup="dialog"
            aria-expanded={open}
            disabled={busy}
            onClick={() => void prepare('assignment')}
          >
            {m.subject_compare_chapter_plan_club()}
          </Button>
        )}
      </div>
      {assignment && (
        <ResponsiveDialog
          open={open}
          onOpenChange={(visible) => {
            if (!visible) setReview(undefined);
          }}
          title={m.subject_compare_chapter_plan_club()}
          description={m.subject_compare_chapter_plan_club_help()}
          closeLabel={m.library_entry_reading_close()}
          finalFocus={() => opener.current ?? false}
        >
          {open && (
            <ReadingTextPreview
              text={assignment}
              preview={preview}
              current={admission.observed}
              label={m.subject_compare_chapter_selection()}
            />
          )}
          {open && comparison && viewer && session.state === 'signed-in' && session.subject === viewer && (
            <PlanMeeting comparison={comparison} viewer={viewer} current={admission.observed} />
          )}
        </ResponsiveDialog>
      )}
      {handoffError && <p role="alert">{handoffError}</p>}
      <div role="status">
        {result &&
          (result.ok
            ? m.collection_reading_saved()
            : result.reason === 'unavailable'
              ? copy.unknown
              : result.reason === 'invalid' || result.reason === 'conflict'
                ? copy.changed
                : copy.blocked)}
      </div>
    </div>
  );
}

export function SaveReadingPlan({
  stops,
  context,
  title,
  viewer,
  locale,
  beforeHandoff,
  comparison,
}: {
  stops: readonly ReadingStop[];
  context: string;
  title?: string | undefined;
  viewer: string | null;
  locale: string;
  beforeHandoff?: Props['beforeHandoff'];
  comparison?: ComparisonPlan | undefined;
}) {
  if (locale !== getLocale() || !stops.length) return null;
  const first = stops[0]!;
  return (
    <PlanActions
      plan={entries(stops, context)}
      viewer={viewer}
      title={title || first.label}
      beforeHandoff={beforeHandoff}
      comparison={comparison}
    />
  );
}

import { directorySelectionLimit } from '@rezics/auth-contract';
import { ListRow } from '@rezics/ui/list-row';
import { Button } from '@rezics/ui/shadcn/button';
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { useAuthoringDeparture } from '../../threads/authoring-departure';
import { saveRealmApps } from './apps-action';
import { sameApps, type RealmAppsCommand, type RealmAppsResult } from './apps-command';
import { DirectoryLabel, DirectoryPicker, useDirectory, type Listing } from './apps-directory';
import { useRealmEditorCheck, RealmEditorComparison } from './editor-recovery';
import { appCopy } from './apps-messages';

type Props = {
  active: boolean;
  isCurrent: () => boolean;
  subject: string;
  csrfToken: string;
  realmId: string;
  head: string;
  appIds: string[];
};

export function RealmAppsEditor({ active, isCurrent, subject, csrfToken, realmId, head, appIds }: Props) {
  const label = appCopy();
  const heading = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const reviewTitle = useRef<HTMLHeadingElement>(null);
  const [saved, setSaved] = useState({ head, appIds });
  const [draft, setDraft] = useState(appIds);
  const [additions, setAdditions] = useState<Listing[]>([]);
  const [choose, setChoose] = useState(false);
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<RealmAppsResult['kind']>();
  const pending = useRef<RealmAppsCommand | null>(null);
  const writing = useRef(false);
  const mounted = useRef(false);
  const recovery = useRealmEditorCheck('apps', realmId, subject, active, isCurrent);
  const observed = recovery.observation;
  const latest = observed?.kind === 'apps' ? observed : undefined;
  const denied = result === 'denied' || observed?.kind === 'denied';
  const changed = !sameApps(saved.appIds, draft);
  const removed = saved.appIds.filter((id) => !draft.includes(id));
  const full = draft.length >= directorySelectionLimit;
  const locked = result === 'unknown' || denied || result === 'conflict' || busy;
  const editing = !locked && !review;
  const query = useMemo(() => ({ appIds: saved.appIds }), [saved.appIds]);
  const { page, retry } = useDirectory(!denied && active && saved.appIds.length > 0, query);
  const extra = useMemo(
    () => ({
      appIds:
        latest?.appIds.filter(
          (id) => !saved.appIds.includes(id) && !additions.some((item) => item.app.app_id === id),
        ) ?? [],
    }),
    [latest, saved.appIds, additions],
  );
  const comparison = useDirectory(!denied && active && extra.appIds.length > 0, extra);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useLayoutEffect(() => {
    if (review) reviewTitle.current?.focus();
  }, [review]);
  useAuthoringDeparture(
    changed && !denied,
    !denied && (busy || result === 'unknown'),
    JSON.stringify([realmId, saved.head, subject]),
    undefined,
    () => {
      mounted.current = false;
    },
    undefined,
    { title: label.leave, unsaved: m.realm_setup_leave_unsaved(), pending: label.pending },
  );

  function change(ids: string[], addition?: Listing) {
    if (
      !active ||
      !isCurrent() ||
      !editing ||
      pending.current ||
      ids.length > directorySelectionLimit ||
      new Set(ids).size !== ids.length
    )
      return;
    setDraft(ids);
    const kept = additions.filter((item) => ids.includes(item.app.app_id));
    setAdditions(addition ? [...kept, addition] : kept);
    setResult(undefined);
    if (ids.length === directorySelectionLimit) {
      setChoose(false);
      title.current?.focus();
    }
  }

  async function save() {
    if (
      !active ||
      !mounted.current ||
      !isCurrent() ||
      writing.current ||
      !review ||
      !changed ||
      (locked && result !== 'unknown')
    )
      return;
    const command = pending.current ?? { realmId, subject, head: saved.head, key: crypto.randomUUID(), appIds: draft };
    recovery.reset();
    pending.current = command;
    writing.current = true;
    setBusy(true);
    let outcome: RealmAppsResult;
    try {
      outcome = await saveRealmApps({ data: command, headers: { 'X-CSRF-Token': csrfToken } });
    } catch {
      outcome = { kind: 'unknown' };
    }
    if (!mounted.current || !isCurrent()) return;
    writing.current = false;
    setBusy(false);
    // A directory outage on a retry says nothing about the previous delivery.
    if (result === 'unknown' && (outcome.kind === 'unavailable' || outcome.kind === 'invalid')) {
      recovery.check();
      return;
    }
    if (outcome.kind === 'unknown' || outcome.kind === 'conflict') recovery.check();
    if (outcome.kind !== 'unknown') pending.current = null;
    setResult(outcome.kind);
    if (outcome.kind === 'saved') {
      setSaved({ head: outcome.head, appIds: command.appIds });
      setAdditions([]);
    }
    if (outcome.kind !== 'unknown') setReview(false);
  }

  function resolve(keep: boolean) {
    if (
      !latest ||
      !active ||
      !mounted.current ||
      !isCurrent() ||
      pending.current ||
      writing.current ||
      result !== 'conflict'
    )
      return;
    setSaved({ head: latest.head, appIds: latest.appIds });
    if (!keep) {
      setDraft(latest.appIds);
      setAdditions([]);
    }
    setResult(undefined);
    recovery.reset();
    title.current?.focus();
  }

  if (denied) return <p role="alert">{m.access_denied()}</p>;

  function name(id: string) {
    const added = additions.find((item) => item.app.app_id === id);
    const directory = extra.appIds.includes(id) ? comparison.page : page;
    const app = directory?.apps.find((item) => item.app_id === id);
    if (added) return <DirectoryLabel {...added} />;
    if (app && directory) return <DirectoryLabel app={app} issuer={directory.issuer} />;
    return (
      <div className="min-w-0 flex-1 basis-44 wrap-anywhere">
        {directory && <p className="font-medium">{label.unlisted}</p>}
        <bdi className="font-mono text-sm">{id}</bdi>
      </div>
    );
  }

  return (
    <section aria-labelledby={heading} className="min-w-0 space-y-3 border-t pt-4">
      <h2 id={heading} ref={title} tabIndex={-1} className="font-semibold">
        {label.title}
      </h2>
      <p className="text-sm text-muted-foreground">{label.intro}</p>
      {saved.appIds.length > 0 && !page && (
        <p role="status" className="text-sm">
          {page === undefined ? (
            label.loading
          ) : (
            <>
              {label.offline}{' '}
              <Button type="button" variant="outline" className="ui-control-sm" onClick={retry}>
                {m.realm_setup_retry()}
              </Button>
            </>
          )}
        </p>
      )}
      {review && (
        <h3 ref={reviewTitle} tabIndex={-1} className="font-medium">
          {label.review}
        </h3>
      )}
      <p role="status" className="text-sm">
        {draft.length ? draft.length + ' / ' + directorySelectionLimit : label.none}
      </p>
      <ol className="space-y-1">
        {draft.map((id, index) => (
          <ListRow key={id} className="flex flex-wrap items-center gap-3 py-2">
            <span className="text-muted-foreground tabular-nums">{index + 1}</span>
            {name(id)}
            {editing && (
              <div className="flex flex-wrap gap-2">
                {index > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    className="ui-control-sm"
                    onClick={() => {
                      const order = [...draft];
                      order.splice(index - 1, 2, id, draft[index - 1]!);
                      change(order);
                    }}
                  >
                    {label.up}
                    <span className="sr-only"> {index + 1}</span>
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  className="ui-control-sm"
                  onClick={() => change(draft.filter((value) => value !== id))}
                >
                  {label.remove}
                  <span className="sr-only"> {index + 1}</span>
                </Button>
              </div>
            )}
          </ListRow>
        ))}
      </ol>
      {review && removed.length > 0 && (
        <div className="space-y-2">
          <h3 className="font-medium">{label.removed}</h3>
          {removed.map((id) => (
            <div key={id}>{name(id)}</div>
          ))}
        </div>
      )}
      <p role="status" className="text-sm">
        {busy ? label.saving : result === 'conflict' ? m.realm_appearance_conflict() : result ? label[result] : null}
      </p>
      <RealmEditorComparison
        state={observed}
        check={recovery.check}
        matches={!!latest && sameApps(latest.appIds, draft)}
        resolve={result === 'conflict' ? resolve : undefined}
      >
        {latest &&
          (latest.appIds.length ? (
            <ol className="space-y-1">
              {latest.appIds.map((id, index) => (
                <ListRow key={id} className="flex flex-wrap items-center gap-3 py-2">
                  <span className="text-muted-foreground tabular-nums">{index + 1}</span>
                  {name(id)}
                </ListRow>
              ))}
            </ol>
          ) : (
            <p>{label.none}</p>
          ))}
        {extra.appIds.length > 0 && !comparison.page && (
          <p role="status">
            {comparison.page === undefined ? (
              label.loading
            ) : (
              <>
                {label.offline}{' '}
                <Button type="button" variant="outline" className="ui-control-sm" onClick={comparison.retry}>
                  {m.realm_setup_retry()}
                </Button>
              </>
            )}
          </p>
        )}
      </RealmEditorComparison>
      {editing && !full && (
        <div className="min-w-0 space-y-3">
          <Button
            type="button"
            className="ui-control w-full justify-between"
            variant="outline"
            aria-expanded={choose}
            onClick={() => setChoose(!choose)}
          >
            {choose ? label.close : label.browse}
          </Button>
          {choose && (
            <DirectoryPicker
              active={active}
              chosen={draft}
              onAdd={(listing) => change([...draft, listing.app.app_id], listing)}
            />
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-2 empty:hidden">
        {editing && changed && (
          <>
            <Button
              type="button"
              className="ui-control"
              onClick={() => {
                setChoose(false);
                setReview(true);
                setResult(undefined);
              }}
            >
              {label.review}
            </Button>
            <Button type="button" className="ui-control" variant="ghost" onClick={() => change(saved.appIds)}>
              {label.reset}
            </Button>
          </>
        )}
        {review && (
          <>
            <Button type="button" className="ui-control" disabled={busy} onClick={() => void save()}>
              {result === 'unknown' ? m.realm_setup_retry() : label.confirm}
            </Button>
            {!locked && (
              <Button
                type="button"
                className="ui-control"
                variant="outline"
                onClick={() => {
                  setReview(false);
                  title.current?.focus();
                }}
              >
                {m.action_cancel()}
              </Button>
            )}
          </>
        )}
      </div>
    </section>
  );
}

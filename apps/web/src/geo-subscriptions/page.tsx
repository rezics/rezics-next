import { useId, useRef, useState, type FormEvent } from 'react';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@rezics/ui/shadcn/alert-dialog';
import * as v from 'valibot';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useSession } from '../session';
import { subjectHref } from '../subject/subject-href';
import {
  GEO_SUBSCRIPTION_LIMIT,
  GEO_SUBSCRIPTION_RADIUS_LIMIT_METERS,
  geoSubscriptionCondition,
  type GeoSubscription,
  type GeoSubscriptionCommand,
  type GeoSubscriptionCondition,
} from './contract';
import { readGeoSubscription, readGeoSubscriptions, writeGeoSubscription, type GeoSubscriptionRead } from './server';

type Intent = { command: GeoSubscriptionCommand; key: string };
type Notice = 'saved' | 'conflict' | 'invalid' | 'uncertain' | 'detail' | 'gone' | 'area_unavailable' | null;

function conditionLabel(condition: GeoSubscriptionCondition) {
  if (condition.kind === 'area') return m.geo_subscription_fixed_area();
  const format = new Intl.NumberFormat(getLocale(), { maximumSignificantDigits: 21 });
  return m.geo_subscription_distance_from({
    distance: format.format(condition.radiusMeters),
    latitude: format.format(condition.center[1]),
    longitude: format.format(condition.center[0]),
  });
}

function ConditionEditor({
  area,
  record,
  disabled,
  onSave,
  onCancel,
}: {
  area?: string | undefined;
  record?: GeoSubscription | undefined;
  disabled: boolean;
  onSave: (condition: GeoSubscriptionCondition) => void;
  onCancel: () => void;
}) {
  const original = record?.condition;
  const [kind, setKind] = useState<GeoSubscriptionCondition['kind']>(original?.kind ?? 'area');
  const [invalid, setInvalid] = useState(false);
  const id = useId();
  const areaId = original?.kind === 'area' ? original.areaSubjectId : area;
  const radius = original?.kind === 'radius' ? original : undefined;
  const field = (name: string) => `${id}-${name}`;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const condition =
      kind === 'area'
        ? { kind, areaSubjectId: String(values.get('area') ?? '').trim() }
        : {
            kind,
            center: [Number(values.get('longitude')), Number(values.get('latitude'))],
            radiusMeters: Number(values.get('distance')),
          };
    const parsed = v.safeParse(geoSubscriptionCondition, condition);
    setInvalid(!parsed.success);
    if (parsed.success) onSave(parsed.output);
  }

  return (
    <form className="space-y-4" onSubmit={submit}>
      <fieldset className="space-y-4" disabled={disabled}>
        <div className="space-y-2">
          <Label htmlFor={field('kind')}>{m.geo_subscription_condition()}</Label>
          <NativeSelect
            id={field('kind')}
            value={kind}
            onChange={(event) => {
              setInvalid(false);
              setKind(event.target.value === 'radius' ? 'radius' : 'area');
            }}
          >
            <NativeSelectOption value="area">{m.geo_subscription_fixed_area()}</NativeSelectOption>
            <NativeSelectOption value="radius">{m.geo_subscription_fixed_radius()}</NativeSelectOption>
          </NativeSelect>
        </div>
        {kind === 'area' ? (
          <div className="space-y-2">
            <Label htmlFor={field('area')}>{m.geo_subscription_area_id()}</Label>
            <Input
              id={field('area')}
              name="area"
              defaultValue={areaId}
              required
              maxLength={36}
              spellCheck={false}
              autoComplete="off"
            />
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor={field('latitude')}>{m.geo_subscription_latitude()}</Label>
              <Input
                id={field('latitude')}
                name="latitude"
                type="number"
                required
                step="any"
                min={-90}
                max={90}
                defaultValue={radius?.center[1]}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={field('longitude')}>{m.geo_subscription_longitude()}</Label>
              <Input
                id={field('longitude')}
                name="longitude"
                type="number"
                required
                step="any"
                min={-180}
                max={180}
                defaultValue={radius?.center[0]}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={field('distance')}>{m.geo_subscription_radius_meters()}</Label>
              <Input
                id={field('distance')}
                name="distance"
                type="number"
                required
                step="any"
                min={1}
                max={GEO_SUBSCRIPTION_RADIUS_LIMIT_METERS}
                defaultValue={radius?.radiusMeters}
              />
            </div>
          </div>
        )}
        {invalid ? <p role="alert">{m.geo_subscription_invalid()}</p> : null}
        <div className="flex flex-wrap gap-2">
          <Button type="submit">{m.settings_notification_save()}</Button>
          {record ? (
            <Button type="button" variant="outline" onClick={onCancel}>
              {m.action_cancel()}
            </Button>
          ) : null}
        </div>
      </fieldset>
    </form>
  );
}

export function GeoSubscriptionsPage({ initial, area }: { initial: GeoSubscriptionRead; area?: string | undefined }) {
  const session = useSession();
  const [page, setPage] = useState(initial);
  const [edit, setEdit] = useState<GeoSubscription | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<GeoSubscription | null>(null);
  const [pending, setPending] = useState<Intent | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const [resetForm, setResetForm] = useState(0);
  const occupied = useRef(false);
  const editor = useRef<HTMLHeadingElement>(null);
  const initialAccount = initial.kind === 'ready' ? initial.accountId : undefined;
  const accountId = page.kind === 'ready' ? page.accountId : initialAccount;
  const viewerChanged =
    session.state === 'signed-out' ||
    session.state === 'unavailable' ||
    (session.state === 'signed-in' && accountId !== undefined && session.subject !== accountId);
  const disabled = busy || pending !== null;

  async function run(action: () => Promise<void>) {
    if (occupied.current || viewerChanged) return;
    occupied.current = true;
    setBusy(true);
    try {
      await action();
    } finally {
      occupied.current = false;
      setBusy(false);
    }
  }

  function reload() {
    void run(async () => {
      try {
        const result = await readGeoSubscriptions({ data: accountId === undefined ? {} : { accountId } });
        setPage(result);
      } catch {
        setPage({ kind: 'unavailable' });
      }
      setEdit(null);
      setNotice(null);
    });
  }

  function open(id: string) {
    if (page.kind !== 'ready') return;
    const accountId = page.accountId;
    void run(async () => {
      try {
        const result = await readGeoSubscription({ data: { accountId, id } });
        if (result.kind === 'ready') {
          setEdit(result.subscription);
          editor.current?.focus();
          setNotice(null);
          return;
        }
        if (result.kind === 'denied') {
          setPage({ kind: 'denied' });
          setEdit(null);
          setNotice(null);
          return;
        }
      } catch {
        // Keep the current list and let the reader reopen or refresh it.
      }
      setNotice('detail');
    });
  }

  function submit(intent: Intent) {
    if (page.kind !== 'ready') return;
    const { accountId, csrfToken } = page;
    void run(async () => {
      setPending(intent);
      setNotice(null);
      try {
        const result = await writeGeoSubscription({
          data: { accountId, ...intent },
          headers: { 'x-csrf-token': csrfToken },
        });
        if (result.kind === 'uncertain') {
          setNotice('uncertain');
          return;
        }
        setPending(null);
        if (result.kind === 'saved') {
          setPage(result.observation);
          setEdit(null);
          setResetForm((previous) => previous + 1);
          setNotice('saved');
        } else if (result.kind === 'denied') {
          setPage({ kind: 'denied' });
          setEdit(null);
        } else {
          setNotice(result.kind);
        }
      } catch {
        setNotice('uncertain');
      }
    });
  }

  function write(command: GeoSubscriptionCommand) {
    submit({ command, key: crypto.randomUUID() });
  }

  const noticeText =
    notice === null
      ? null
      : {
          saved: m.settings_saved,
          conflict: m.geo_subscription_conflict,
          invalid: m.geo_subscription_invalid,
          uncertain: m.geo_subscription_uncertain,
          detail: m.geo_subscription_unavailable,
          gone: m.geo_subscription_unavailable,
          area_unavailable: m.geo_subscription_area_unavailable,
        }[notice]();

  return (
    <main className="mx-auto max-w-4xl space-y-8 px-4 py-8 sm:px-6 sm:py-12" aria-busy={busy}>
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">{m.geo_subscription_heading()}</h1>
        <p className="text-muted-foreground">{m.geo_subscription_description()}</p>
      </header>
      {viewerChanged ? (
        <p role="status">{m.geo_subscription_unavailable()}</p>
      ) : (
        <>
          {noticeText ? <p role={notice === 'saved' ? 'status' : 'alert'}>{noticeText}</p> : null}
          {pending && notice === 'uncertain' ? (
            <Button type="button" disabled={busy} onClick={() => submit(pending)}>
              {m.guide_retry()}
            </Button>
          ) : null}
          {page.kind !== 'ready' ? (
            <div className="space-y-3">
              <p role="status">
                {page.kind === 'denied' ? m.geo_subscription_denied() : m.geo_subscription_unavailable()}
              </p>
              <Button type="button" variant="outline" disabled={busy} onClick={reload}>
                {m.guide_retry()}
              </Button>
            </div>
          ) : (
            <>
              <section aria-labelledby="geo-current-heading" className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 id="geo-current-heading" className="text-xl font-semibold">
                    {m.geo_subscription_saved_heading()}
                  </h2>
                  <Button type="button" variant="outline" disabled={disabled} onClick={reload}>
                    {m.settings_reload()}
                  </Button>
                </div>
                {page.subscriptions.length === 0 ? (
                  <p className="text-muted-foreground">{m.geo_subscription_empty()}</p>
                ) : (
                  <ul className="divide-y rounded-xl border">
                    {page.subscriptions.map((row) => (
                      <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                        <div className="min-w-0 space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium">{conditionLabel(row.condition)}</span>
                            <Badge variant={row.state === 'active' ? 'secondary' : 'outline'}>
                              {row.state === 'active' ? m.access_active() : m.library_state_paused()}
                            </Badge>
                          </div>
                          {row.condition.kind === 'area' ? (
                            <a
                              href={subjectHref({ id: row.condition.areaSubjectId, label: '' }, getLocale()).href}
                              className="text-sm text-primary underline break-all"
                            >
                              {row.condition.areaSubjectId}
                            </a>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button type="button" variant="outline" disabled={disabled} onClick={() => open(row.id)}>
                            {m.library_collection_edit()}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            disabled={disabled}
                            onClick={() =>
                              write({
                                kind: 'state',
                                id: row.id,
                                expectedRevision: row.revision,
                                state: row.state === 'active' ? 'paused' : 'active',
                              })
                            }
                          >
                            {row.state === 'active' ? m.geo_subscription_pause() : m.geo_subscription_resume()}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            disabled={disabled}
                            onClick={() => setDeleteTarget(row)}
                          >
                            {m.library_collection_delete()}
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section aria-labelledby="geo-editor-heading" className="space-y-4 rounded-xl border p-4 sm:p-6">
                <h2 id="geo-editor-heading" ref={editor} tabIndex={-1} className="text-xl font-semibold">
                  {edit ? m.geo_subscription_edit_heading() : m.geo_subscription_new_heading()}
                </h2>
                {!edit && page.subscriptions.length === GEO_SUBSCRIPTION_LIMIT ? (
                  <p>{m.geo_subscription_limit()}</p>
                ) : (
                  <ConditionEditor
                    key={edit ? `${edit.id}:${edit.revision}` : resetForm}
                    area={area}
                    record={edit ?? undefined}
                    disabled={disabled}
                    onSave={(condition) =>
                      write(
                        edit
                          ? { kind: 'edit', id: edit.id, expectedRevision: edit.revision, condition }
                          : { kind: 'create', condition },
                      )
                    }
                    onCancel={() => setEdit(null)}
                  />
                )}
              </section>
              <AlertDialog open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>{m.geo_subscription_delete_heading()}</AlertDialogTitle>
                    <AlertDialogDescription>{m.geo_subscription_delete_description()}</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>{m.action_cancel()}</AlertDialogCancel>
                    <AlertDialogAction
                      variant="destructive"
                      onClick={() => {
                        if (!deleteTarget) return;
                        write({ kind: 'delete', id: deleteTarget.id, expectedRevision: deleteTarget.revision });
                        setDeleteTarget(null);
                      }}
                    >
                      {m.library_collection_delete()}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </>
          )}
        </>
      )}
    </main>
  );
}

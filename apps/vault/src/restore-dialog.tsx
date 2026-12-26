import { useEffect, useState } from 'react';
import type { RestorePreview, RestoreRequest, View } from '@rezics/vault';
import { discloses } from '@rezics/vault/view';
import { FormActions } from '@rezics/ui/form-layout';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Label } from '@rezics/ui/shadcn/label';
import { CancelPrompt, Failure, Prompt, useClient, useTask } from './ui';
import { items, timeline, kinds } from './messages';

export const fieldNames = {
  title: items.title,
  notes: items.notes,
  links: items.links,
  fields: items.fields,
  file: kinds.attachment,
  secret: 'Password',
};

function audience(preview: RestorePreview) {
  const receiving = new Map<string, string[]>();
  const standby = new Map<string, string[]>();
  for (const row of preview.changes) {
    for (const [profiles, map] of [
      [row.readers, receiving],
      [row.standby, standby],
    ] as const) {
      for (const profile of profiles) {
        const labels = map.get(profile) ?? [];
        labels.push(row.title + ' · ' + kinds[row.kind]);
        map.set(profile, labels);
      }
    }
  }
  return { receiving, standby };
}

function Readers({ preview }: { preview: RestorePreview }) {
  const { receiving, standby } = audience(preview);
  return (
    <section className="grid min-w-0 gap-2">
      <h3 className="font-semibold">Who can read the restored values</h3>
      <p>These people may receive a value they could not read in history.</p>
      {[[...receiving], [...standby]].map(
        (group, index) =>
          group.length > 0 && (
            <div className="grid gap-2" key={index}>
              <p className="text-xs text-muted-foreground">
                {index ? 'After emergency access is granted' : 'After sync'}
              </p>
              {group.map(([id, titles]) => (
                <div key={id} className="min-w-0 rounded-lg bg-muted p-3 text-sm">
                  <bdi className="font-mono text-xs wrap-anywhere">{id}</bdi>
                  <p className="mt-1 wrap-anywhere">
                    {titles.slice(0, 3).join(', ')}
                    {titles.length > 3 && ' and ' + (titles.length - 3) + ' more'}
                  </p>
                </div>
              ))}
            </div>
          ),
      )}
    </section>
  );
}

const actions = { restore: 'Restore', trash: 'Move to trash', password: 'Restore password' };
const reasons = {
  conflict: 'Resolve conflicting versions first',
  unavailable: 'Earlier version unavailable',
  passkey: 'Passkeys stay unchanged',
  'read-only': 'Read only',
};

export function RestoreDialog({
  view,
  request,
  when,
  close,
  done,
}: {
  view: View;
  request: RestoreRequest;
  when?: string;
  close: () => void;
  done: () => void;
}) {
  const client = useClient();
  const { pending, error, run, clearError } = useTask();
  const [removeLater, remove] = useState(false);
  const [share, confirm] = useState(false);
  const [attempt, retry] = useState(0);
  const [failure, fail] = useState('');
  const [loaded, show] = useState<{ preview: RestorePreview; checkpoint: string }>();
  const whole = request.mode === 'point' && !request.items;
  const title =
    request.mode === 'undo'
      ? 'Undo this change'
      : request.mode === 'trash'
        ? items.restore
        : request.mode === 'password'
          ? 'Restore password'
          : request.mode === 'fields'
            ? 'Restore chosen fields'
            : whole
              ? timeline.all
              : timeline.restore;
  const checkpoint = JSON.stringify([view.directory.id, view.directory.epoch, view.heads.map((e) => e.id).sort()]);
  const preview = loaded?.preview;
  const stale = !!loaded && checkpoint !== loaded.checkpoint;
  const shared = preview && discloses(preview);
  const key = JSON.stringify(request);
  useEffect(() => {
    let canceled = false;
    show(undefined);
    fail('');
    confirm(false);
    clearError();
    const choice = whole ? { ...request, removeLater } : request;
    void client.previewRestore(view.directory.id, choice).then(
      (result) => {
        if (!canceled) show({ preview: result, checkpoint });
      },
      (reason) => {
        if (!canceled) fail(reason instanceof Error ? reason.message : 'Cannot read the selected version.');
      },
    );
    return () => {
      canceled = true;
    };
  }, [client, view.directory.id, key, attempt, removeLater]);
  const skipped = preview?.skipped ?? [];
  const later = skipped.some((row) => row.reason === 'later');
  return (
    <Prompt title={title} description={when ? view.name + ' · ' + when : view.name} close={close}>
      <div className="grid min-w-0 gap-4">
        {!preview && !failure && <p role="status">Checking current access and versions…</p>}
        {preview && (
          <>
            {request.mode === 'fields' && (
              <p>
                Only {request.fields.map((f) => fieldNames[f]).join(', ')} will return to the selected version. Other
                fields and sign-in methods stay as they are.
              </p>
            )}
            <section>
              <h3 className="font-semibold">
                {preview.changes.length ? 'Changes to save · ' + preview.changes.length : 'No changes to save'}
              </h3>
              <ul className="max-h-44 divide-y overflow-auto">
                {preview.changes.map((row) => (
                  <li key={row.item} className="flex items-baseline justify-between gap-3 py-2">
                    <bdi className="min-w-0 wrap-anywhere">
                      {row.title} · {kinds[row.kind]}
                    </bdi>
                    <span className="shrink-0 text-xs text-muted-foreground">{actions[row.action]}</span>
                  </li>
                ))}
              </ul>
            </section>
            {skipped.length > 0 && (
              <NativeDisclosure label={'Kept unchanged · ' + skipped.length}>
                <ul className="grid max-h-44 gap-2 overflow-auto text-sm">
                  {skipped.map((row) => (
                    <li key={row.item} className="wrap-anywhere">
                      <bdi>{row.title}</bdi> ·{' '}
                      {row.reason === 'later'
                        ? request.mode === 'undo'
                          ? 'Edited again later'
                          : 'Added later'
                        : reasons[row.reason]}
                    </li>
                  ))}
                </ul>
              </NativeDisclosure>
            )}
            {whole && (later || removeLater) && (
              <Label className="min-h-10 items-start leading-snug">
                <Checkbox
                  checked={removeLater}
                  disabled={pending || stale}
                  onCheckedChange={(v) => remove(v === true)}
                />
                Also move items added after this point to trash
              </Label>
            )}
            {shared && (
              <>
                <Readers preview={preview} />
                <Label className="min-h-10 items-start leading-snug">
                  <Checkbox checked={share} disabled={pending || stale} onCheckedChange={(v) => confirm(v === true)} />
                  Share the restored values with the listed profiles
                </Label>
              </>
            )}
            <p className="text-sm text-muted-foreground">{timeline.confirm}</p>
          </>
        )}
        <Failure
          message={stale ? 'Access or items changed. Review the latest version before saving.' : failure || error}
        />
        <FormActions>
          <CancelPrompt />
          {stale || failure || error ? (
            <Button disabled={pending} onClick={() => retry((n) => n + 1)}>
              Review again
            </Button>
          ) : (
            <Button
              disabled={pending || !preview?.changes.length || (shared && !share)}
              onClick={() =>
                preview &&
                run(async () => {
                  await client.restore(view.directory.id, preview, share);
                  done();
                })
              }
            >
              {title}
            </Button>
          )}
        </FormActions>
      </div>
    </Prompt>
  );
}

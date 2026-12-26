import { useEffect, useMemo, useState } from 'react';
import type { RestorePreview, RestoreRequest, View } from '@rezics/vault';
import { discloses, relatedMethods } from '@rezics/vault/view';
import { FormActions } from '@rezics/ui/form-layout';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Label } from '@rezics/ui/shadcn/label';
import { CancelPrompt, Failure, Prompt, useClient, useTask } from './ui';
import { items, timeline, kinds } from './messages';
import { choiceLabels, Reference } from './references';
import { itemAddress } from './item-list';

export const fieldNames = {
  title: items.title,
  notes: items.notes,
  links: items.links,
  fields: items.fields,
  file: kinds.attachment,
  secret: 'Password',
};

function restoreLabels(view: View, preview: RestorePreview | undefined) {
  if (!preview) return new Map<string, string>();
  const current = new Map(view.heads.map((row) => [row.item, row.value]));
  function label(value: View['heads'][number]['value']) {
    const site = ['login', 'password', 'passkey', 'website'].includes(value.kind) && itemAddress(value);
    return [value.title, kinds[value.kind], value.username, site].filter(Boolean).join(' · ');
  }
  return choiceLabels(
    [...preview.changes, ...preview.skipped],
    (row) => row.item,
    (row) => {
      if ('versions' in row) {
        if (row.versions.length === 1) return label(row.versions[0]!);
        const versions = row.versions.map((v) => label(v) + (v.deleted ? ' · ' + items.deleted : ''));
        return row.versions.length + ' versions · ' + versions.join(' / ');
      }
      const value = current.get(row.item);
      return value ? label(value) : row.title;
    },
  );
}

function audience(preview: RestorePreview, names: Map<string, string>) {
  const receiving = new Map<string, string[]>();
  const standby = new Map<string, string[]>();
  for (const row of preview.changes) {
    for (const [profiles, map] of [
      [row.readers, receiving],
      [row.standby, standby],
    ] as const) {
      for (const profile of profiles) {
        const labels = map.get(profile) ?? [];
        labels.push(names.get(row.item)!);
        map.set(profile, labels);
      }
    }
  }
  return { receiving, standby };
}

function Readers({ preview, names }: { preview: RestorePreview; names: Map<string, string> }) {
  const { receiving, standby } = audience(preview, names);
  const profiles = [...receiving.keys(), ...standby.keys()];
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
                  Profile <Reference label="Recipient profile" value={id} peers={profiles} />
                  <ul className="mt-1 max-h-44 space-y-1 overflow-auto wrap-anywhere">
                    {titles.map((title, i) => (
                      <li key={i}>
                        <bdi>{title}</bdi>
                      </li>
                    ))}
                  </ul>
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
  const [includeMethods, include] = useState(true);
  const [keyRemoval, acknowledge] = useState(false);
  const [share, confirm] = useState(false);
  const [attempt, retry] = useState(0);
  const [failure, fail] = useState('');
  const [loaded, show] = useState<{ preview: RestorePreview; checkpoint: string }>();
  const whole = request.mode === 'point' && !request.items;
  const trashing = request.mode === 'discard';
  const root = trashing || request.mode === 'trash' ? view.heads.find((row) => row.id === request.source) : undefined;
  const removingKey = trashing && root?.value.kind === 'passkey';
  const methods = root ? relatedMethods(view, root) : [];
  const optional = methods.some((row) => row.value.kind !== 'passkey');
  const title = trashing
    ? removingKey
      ? 'Remove passkey'
      : items.delete
    : request.mode === 'undo'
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
  const choice = whole ? { ...request, removeLater } : root ? { ...request, includeMethods } : request;
  const key = JSON.stringify(choice);
  const preview = loaded && JSON.stringify(loaded.preview.request) === key ? loaded.preview : undefined;
  const names = useMemo(() => restoreLabels(view, preview), [view, preview]);
  const stale = !!loaded && checkpoint !== loaded.checkpoint;
  const shared = preview && discloses(preview);
  useEffect(() => {
    let canceled = false;
    show(undefined);
    fail('');
    confirm(false);
    acknowledge(false);
    clearError();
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
  }, [client, view.directory.id, key, attempt]);
  const skipped = preview?.skipped ?? [];
  const sharedTrash =
    trashing &&
    preview?.changes.some((change) =>
      view.directory.members.some(
        (member) => member.id !== client.snapshot().profileId && (!member.item || member.item === change.item),
      ),
    );
  const later = skipped.some((row) => row.reason === 'later');
  return (
    <Prompt title={title} description={when ? view.name + ' · ' + when : view.name} close={close}>
      <div className="grid min-w-0 gap-4">
        {optional && (
          <Label className="min-h-10 items-start leading-snug">
            <Checkbox
              checked={includeMethods}
              disabled={pending || stale}
              onCheckedChange={(v) => include(v === true)}
            />
            {trashing
              ? 'Include linked methods you can edit, except passkeys'
              : 'Restore methods moved to trash with this login'}
          </Label>
        )}
        {trashing && methods.some((row) => row.value.kind === 'passkey') && (
          <p>Linked passkeys stay active. Remove each one separately after checking access on the website.</p>
        )}
        {trashing && optional && !includeMethods && <p>Kept methods stay in Vault with their own sharing settings.</p>}
        {removingKey && (
          <Label className="min-h-10 items-start leading-snug">
            <Checkbox
              checked={keyRemoval}
              disabled={pending || stale}
              onCheckedChange={(v) => acknowledge(v === true)}
            />
            I have another way to sign in. Vault cannot restore this passkey from trash or history.
          </Label>
        )}
        {!preview && !failure && <p role="status">Checking current access and versions…</p>}
        {preview && (
          <>
            {request.mode === 'fields' && (
              <p>
                Restore {new Intl.ListFormat('en').format(request.fields.map((f) => fieldNames[f]))} from this version.
                Other fields and sign-in methods stay as they are.
              </p>
            )}
            <section>
              <h3 className="font-semibold">
                {preview.changes.length ? 'Changes to save · ' + preview.changes.length : 'No changes to save'}
              </h3>
              <ul className="max-h-44 divide-y overflow-auto">
                {preview.changes.map((row) => (
                  <li key={row.item} className="flex items-baseline justify-between gap-3 py-2">
                    <bdi className="min-w-0 wrap-anywhere">{names.get(row.item)}</bdi>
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
                      <bdi>{names.get(row.item)}</bdi> ·{' '}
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
                <Readers preview={preview} names={names} />
                <Label className="min-h-10 items-start leading-snug">
                  <Checkbox checked={share} disabled={pending || stale} onCheckedChange={(v) => confirm(v === true)} />
                  Share the restored values with the listed profiles
                </Label>
              </>
            )}
            {sharedTrash && <p role="alert">Shared items will move to trash for everyone who has access.</p>}
            <p className="text-sm text-muted-foreground">
              {trashing
                ? removingKey
                  ? 'Remove the registration on the website too. Other copies may still work.'
                  : 'The website account stays open. You can restore the listed items from trash.'
                : timeline.confirm}
            </p>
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
              variant={trashing ? 'destructive' : 'default'}
              disabled={pending || !preview?.changes.length || (shared && !share) || (removingKey && !keyRemoval)}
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

import { Reference } from './references';
import { useState } from 'react';
import type { AuditPage, View } from '@rezics/vault';
import { FormSection } from '@rezics/ui/form-layout';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Label } from '@rezics/ui/shadcn/label';
import { date, Failure, Field, Prompt, useClient, useTask } from './ui';
import { Sharing } from './sharing';
import { access, text } from './messages';

type Destruction = {
  view: View;
  kind: 'vault' | 'item' | 'revision';
  target: string;
  name: string;
};

export function Destroy({ view, kind, target, name }: Destruction) {
  const client = useClient();
  const { pending, error, run } = useTask();
  const [preview, setPreview] = useState<
    Pick<Destruction, 'target' | 'name'> & { head: number; latest?: string; epoch: number }
  >();
  const close = () => setPreview(undefined);
  const title = { vault: access.destroyVault, item: access.destroyItem, revision: access.destroyRevision }[kind];
  return (
    <>
      <Button
        variant="destructive"
        className="ui-control justify-self-start"
        onClick={() =>
          setPreview({
            target,
            name,
            head: view.directory.head,
            latest: view.latest,
            epoch: view.directory.epoch,
          })
        }
      >
        {title}
      </Button>
      {preview && (
        <Prompt title={title} description={access.destroyDetail} close={close}>
          <form
            className="grid gap-4"
            autoComplete="off"
            onSubmit={(event) => {
              event.preventDefault();
              const code = String(new FormData(event.currentTarget).get('code')).trim();
              run(async () => {
                if (
                  preview.head !== view.directory.head ||
                  preview.target !== target ||
                  preview.latest !== view.latest ||
                  preview.epoch !== view.directory.epoch
                )
                  throw Error(access.targetChanged);
                await client.destroy(view.directory.id, kind, target, code);
                close();
              });
            }}
          >
            <div className="rounded-xl bg-muted p-4">
              <strong>{preview.name}</strong>
              <p className="text-xs">{preview.target}</p>
            </div>
            {kind === 'item' && view.heads.some((e) => e.value.account === target) && (
              <p>
                Linked sign-in methods and their shares will remain. To remove them, destroy each method separately.
              </p>
            )}
            {kind === 'item' && view.heads.some((e) => e.item === target && e.value.kind === 'passkey') && (
              <p>Make sure you have another way to sign in. Remove this passkey on the website as well.</p>
            )}
            <Field label={text.destructionCode} type="password" name="code" required />
            <Label className="ui-touch-target">
              <Checkbox required />
              {access.understood}
            </Label>
            <Failure message={error} />
            <Button variant="destructive" type="submit" disabled={pending}>
              {access.destroy}
            </Button>
          </form>
        </Prompt>
      )}
    </>
  );
}

function Activity({ vault }: { vault: string }) {
  const client = useClient();
  const [page, setPage] = useState<AuditPage>();
  const [finished, setFinished] = useState(false);
  const { run, pending, error } = useTask();
  return (
    <FormSection title={access.activity}>
      <ol className="grid gap-3">
        {page?.events.map((event) => (
          <li key={event.seq}>
            <strong>
              #{event.seq} · {event.action}
            </strong>
            <p>{date(event.recorded)}</p>
            <NativeDisclosure label="Activity details">
              <p>
                {access.actor} <Reference label={access.actor} value={event.actor} full />
              </p>
              <p>
                {access.device} <Reference label={access.device} value={event.device} full />
              </p>
              {event.target && (
                <p>
                  {access.target} <Reference label={access.target} value={event.target} full />
                </p>
              )}
              {event.item && (
                <p>
                  {access.item} <Reference label={access.item} value={event.item} full />
                </p>
              )}
            </NativeDisclosure>
          </li>
        ))}
      </ol>
      <Failure message={error} />
      {finished && <p role="status">{access.end}</p>}
      <Button
        disabled={pending}
        variant="outline"
        className="justify-self-start"
        onClick={() =>
          run(async () => {
            const previous = finished ? undefined : page;
            const next = await client.audit(vault, previous?.next ?? 0);
            setPage({ next: next.next, events: [...(previous?.events ?? []), ...next.events] });
            setFinished(!next.events.length);
          })
        }
      >
        {!page ? access.load : finished ? access.reload : access.more}
      </Button>
    </FormSection>
  );
}

export function Access({ view, connected }: { view: View; connected: boolean }) {
  const dir = view.directory;
  return (
    <article className="mx-auto grid max-w-2xl gap-8 px-5 py-6 sm:p-8">
      <header>
        <bdi className="text-sm text-muted-foreground">{view.name}</bdi>
        <h1 className="text-2xl font-bold tracking-tight">{access.manage}</h1>
      </header>
      <Sharing view={view} connected={connected} />
      {connected && <Activity vault={dir.id} />}
      <FormSection title={access.destroy} description={access.destroyDetail}>
        <Destroy view={view} kind="vault" target={dir.id} name={view.name} />
      </FormSection>
    </article>
  );
}

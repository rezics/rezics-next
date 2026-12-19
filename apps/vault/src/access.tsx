import { useState } from 'react';
import type { AuditPage, Member, View } from '@rezics/vault';
import { FormActions, FormSection } from '@rezics/ui/form-layout';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Label } from '@rezics/ui/shadcn/label';
import { NativeSelect } from '@rezics/ui/shadcn/native-select';
import { date, Failure, Field, Prompt, useClient, useTask, Value } from './ui';
import { Revoke } from './settings';
import { access, emergency, security, text } from './messages';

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
            latest: view.history.at(-1)?.id,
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
                  preview.latest !== view.history.at(-1)?.id ||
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

function Scope({ view, member }: { view: View; member: Member }) {
  const title = view.heads.find((entry) => entry.item === member.item)?.value.title;
  return (
    <div className="grid gap-1">
      <strong>{member.item ? (title ?? member.item) : access.whole}</strong>
      <p>
        {member.write ? access.write : access.read} · {member.history ? access.history : access.future}
      </p>
      <p className="font-mono text-xs text-muted-foreground">{member.id}</p>
      {member.item && <p className="font-mono text-xs text-muted-foreground">{member.item}</p>}
    </div>
  );
}

function Share({ view }: { view: View }) {
  const client = useClient();
  const [member, setMember] = useState<Member>();
  const [write, setWrite] = useState(false);
  const [history, setHistory] = useState(false);
  const [item, setItem] = useState('');
  const [verified, setVerified] = useState(false);
  const { run, pending, error } = useTask();
  const options = new Map(view.heads.filter((row) => !row.deleted).map((row) => [row.item, row.value.title]));
  return (
    <FormSection title={access.sharing} description={access.help}>
      <form
        autoComplete="off"
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const id = String(new FormData(form).get('id')).trim();
          run(async () => {
            const recipient = await client.person(id);
            if (recipient.id !== id.toLowerCase()) throw Error(access.mismatch);
            setVerified(false);
            setMember({ ...recipient, item: item === 'vault' ? null : item, history, write });
          });
        }}
      >
        <Field label={access.recipient} name="id" required />
        <Label className="grid gap-2">
          {access.scope}
          <NativeSelect required className="w-full" value={item} onChange={(e) => setItem(e.target.value)}>
            <option value="" disabled>
              {access.select}
            </option>
            <option value="vault">{access.whole}</option>
            {[...options].map(([id, title]) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </NativeSelect>
        </Label>
        <Label className="ui-touch-target">
          <Checkbox checked={write} onCheckedChange={setWrite} />
          {access.allowWrite}
        </Label>
        <Label className="ui-touch-target">
          <Checkbox checked={history} onCheckedChange={setHistory} />
          {access.includeHistory}
        </Label>
        {!member && <Failure message={error} />}
        <Button
          type="submit"
          className="justify-self-start"
          disabled={pending || (item !== 'vault' && !options.has(item))}
        >
          {access.review}
        </Button>
      </form>
      {member && (
        <Prompt title={access.grant} description={access.verify} close={() => setMember(undefined)}>
          <div className="grid gap-4">
            <Scope view={view} member={member} />
            <Value label={text.key} value={member.publicKey} />
            <Value label={security.key} value={member.signingKey} />
            <Label className="ui-touch-target">
              <Checkbox checked={verified} onCheckedChange={setVerified} />
              {access.verified}
            </Label>
            <Failure message={error} />
            <FormActions>
              <Button
                disabled={!verified || pending || (member.item !== null && !options.has(member.item))}
                onClick={() =>
                  run(async () => {
                    await client.grant(view.directory.id, member);
                    setMember(undefined);
                    setItem('');
                    setHistory(false);
                    setWrite(false);
                  })
                }
              >
                {access.grant}
              </Button>
            </FormActions>
          </div>
        </Prompt>
      )}
    </FormSection>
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
            <NativeDisclosure label={access.actor}>
              <p>
                {access.actor} · {event.actor}
              </p>
              <p>
                {access.device} · {event.device}
              </p>
              {event.target && (
                <p>
                  {access.target} · {event.target}
                </p>
              )}
              {event.item && (
                <p>
                  {access.item} · {event.item}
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
  const client = useClient();
  const dir = view.directory;
  const others = dir.members.filter((row) => row.id !== dir.owner);
  return (
    <article className="mx-auto grid max-w-2xl gap-8 px-5 py-6 sm:p-8">
      <h1 className="text-2xl font-bold tracking-tight">{access.manage}</h1>
      {connected ? <Share view={view} /> : <p>{access.help}</p>}
      {others.length > 0 && (
        <FormSection title={access.members}>
          {others.map((member) => (
            <div
              className="flex flex-wrap items-center justify-between gap-3"
              key={member.emergency ?? member.id + member.item}
            >
              <Scope view={view} member={member} />
              {member.emergency ? (
                <p>{emergency.settings}</p>
              ) : (
                connected && <Revoke label={member.id} action={() => client.revoke(dir.id, member.id, member.item)} />
              )}
            </div>
          ))}
        </FormSection>
      )}
      {connected && <Activity vault={dir.id} />}
      <FormSection title={access.destroy} description={access.destroyDetail}>
        <Destroy view={view} kind="vault" target={dir.id} name={view.name} />
      </FormSection>
    </article>
  );
}

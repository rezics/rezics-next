import { RestoreDialog } from './restore-dialog';
import type { Draft } from './editor';
import { LinkedAccount, SignInMethods } from './sign-in-methods';
import { SavedPasswords } from './password-history';
import { passwordItem } from '@rezics/vault/view';
import { ChoiceHint } from './references';
import { ItemOrganization, type ItemChoice } from './organization';
import { AttachmentName } from './attachment-field';
import { ManagePassword, type PasswordAction } from './login-password';
import { useId, useRef, useState } from 'react';
import { CertificateDetails } from './certificates';
import { AuthenticatorCode } from './authenticator-code';
import { ArrowDown, ArrowUpRight, CircleCheck, Download, Pencil, Trash2, Undo2 } from 'lucide-react';
import type { Attachment, Entry, RestoreRequest, Scope, View } from '@rezics/vault';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { date, Failure, kinds, useClient, useTask, Value } from './ui';
import { Destroy } from './access';
import { downloadAttachment } from './files';
import { references, type Groups } from './model';
import { items, setup, text } from './messages';

function RecoveryCodes({ view, row, canSpend }: { view: View; row: Entry; canSpend: boolean }) {
  const client = useClient();
  const { pending, error, run } = useTask();
  const spent = new Set(row.value.spent ?? []);
  const codes = new Set(
    row.value.secret
      ?.split(/\r?\n/)
      .map((code) => code.trim())
      .filter(Boolean),
  );
  const available = [...codes].filter((code) => !spent.has(code)).length;
  return (
    <div className="grid">
      <div className="grid gap-1 pb-2">
        <p role="status" className="font-semibold">
          {available ? items.availableCodes(available, codes.size) : items.exhausted}
        </p>
        <p className="text-xs text-muted-foreground">{items.usedHelp}</p>
      </div>
      {[...codes].map((code, index) => (
        <div className="grid gap-2 border-t py-3 last:pb-0" key={index}>
          {spent.has(code) ? (
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              <CircleCheck className="size-4" aria-hidden />
              {items.recoveryNumber(index + 1)} · {items.spent}
            </span>
          ) : (
            <>
              <Value label={items.recoveryNumber(index + 1)} value={code} secret />
              {canSpend && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pending}
                  className="ui-control-sm justify-self-start"
                  onClick={() =>
                    run(() =>
                      client.save(view.directory.id, [
                        { item: row.item, parents: [row.id], value: { ...row.value, spent: [...spent, code] } },
                      ]),
                    )
                  }
                >
                  {items.spend}
                </Button>
              )}
            </>
          )}
        </div>
      ))}
      <Failure message={error} />
    </div>
  );
}

function LinkList({
  label,
  ids,
  groups,
  follow,
}: {
  label: string;
  ids: string[];
  groups: Groups;
  follow?: (id: string) => void;
}) {
  if (!ids.length) return null;
  return (
    <section className="grid gap-1">
      <h3 className="text-xs text-muted-foreground">{label}</h3>
      <div className="flex flex-wrap gap-2">
        {[...new Set(ids)].map((id) => {
          const related = groups.get(id);
          if (!related) return <span key={id}>{items.missing}</span>;
          const title = related.map((e) => e.value.title + (e.deleted ? ' · ' + items.deleted : '')).join(' / ');
          return follow ? (
            <Button key={id} variant="outline" size="sm" className="ui-control-sm" onClick={() => follow(id)}>
              {title}
              <ArrowUpRight />
            </Button>
          ) : (
            <span key={id}>{title}</span>
          );
        })}
      </div>
    </section>
  );
}

function AttachmentExport({ file }: { file: Attachment }) {
  const client = useClient();
  const { pending, error, run } = useTask();
  const [notice, setNotice] = useState('');
  const warning = useId();
  return (
    <div className="grid min-w-0 gap-2">
      <AttachmentName file={file} />
      <p id={warning} className="text-sm text-muted-foreground">
        Anyone with access to the saved copy can read it, even when Vault is locked.
      </p>
      <Button
        type="button"
        variant="outline"
        disabled={pending}
        aria-describedby={warning}
        className="ui-control justify-self-start"
        onClick={() =>
          run(async () => {
            setNotice('');
            setNotice(await downloadAttachment(file, client.attachment(file)));
          })
        }
      >
        <Download />
        {pending ? 'Saving…' : items.download}
      </Button>
      {notice && (
        <p role="status" className="text-sm wrap-anywhere">
          {notice}
        </p>
      )}
      <Failure message={error} />
    </div>
  );
}

type FieldsProps = {
  children?: import('react').ReactNode;
  view: View;
  row: Entry;
  groups: Groups;
  follow?: (id: string) => void;
  canSpend?: boolean;
  historical?: boolean;
};

export function Fields({ view, row, groups, follow, canSpend = false, historical = false, children }: FieldsProps) {
  if (row.redacted || row.destroyed) return <p>{items.redacted}</p>;
  const v = row.value;
  const file = v.file;
  const backlinks: string[] = [];
  if (!historical)
    for (const [id, entries] of groups) {
      if (entries.some((entry) => !entry.deleted && references(entry.value).includes(row.item))) backlinks.push(id);
    }
  return (
    <div className="grid min-w-0 gap-4">
      {v.username && <Value label={items.account} value={v.username} />}
      {v.url && <Value label={items.address} value={v.url} />}
      {children}
      {(v.kind === 'totp' || v.otpSecret || v.localOtp) && (
        <>
          <p className="text-sm text-muted-foreground">
            {v.localOtp ? (v.localOtp.seed ? setup.localDetail : setup.missing) : setup.shared}
          </p>
          {!historical && !row.deleted && (!v.localOtp || v.localOtp.seed) && <AuthenticatorCode value={v} />}
          {v.otpSecret && <Value secret label={items.seed} value={v.otpSecret} />}
          {v.otp && (
            <p className="text-xs text-muted-foreground">
              {v.otp.algorithm} · {items.digits} {v.otp.digits} · {items.remaining(v.otp.period)}
            </p>
          )}
        </>
      )}
      {v.kind === 'passkey' && (
        <div className="grid gap-2">
          {row.credential && <Value label="Relying party" value={row.credential.rpId} />}
          <p className="text-sm text-muted-foreground">
            Remove this passkey on the website before deleting it here. A deleted passkey cannot be restored from
            history.
          </p>
        </div>
      )}
      {v.kind === 'certificate' && <CertificateDetails value={v} groups={groups} />}
      {v.secret &&
        (v.kind === 'recovery' ? (
          <RecoveryCodes view={view} row={row} canSpend={canSpend} />
        ) : (
          <Value
            secret
            label={v.kind === 'totp' ? items.seed : v.kind === 'certificate' ? items.pem : items.secret}
            value={v.secret}
          />
        ))}
      {v.fields?.map((field, index) => (
        <Value key={index} secret label={field.name} value={field.value} />
      ))}
      {v.notes && <Value secret label={items.notes} value={v.notes} />}
      {file && <AttachmentExport key={file.id} file={file} />}
      <LinkList groups={groups} follow={follow} label={items.links} ids={v.links ?? []} />
      <LinkList groups={groups} follow={follow} label={items.backLinks} ids={backlinks} />
    </div>
  );
}

export function Details({
  add,
  choice,
  view,
  rows,
  manage,
  organize,
  groups,
  writable,
  owner,
  edit,
  follow,
}: {
  add: (draft: Draft) => void;
  choice?: ItemChoice;
  view: View;
  rows: Entry[];
  manage: (action: PasswordAction) => void;
  organize: (scope: Scope) => void;
  groups: Groups;
  writable: boolean;
  owner: boolean;
  edit: (row: Entry) => void;
  follow: (id: string) => void;
}) {
  const client = useClient();
  const { pending, error, run } = useTask();
  const [restore, selectRestore] = useState<RestoreRequest>();
  const sections = useRef(new Map<string, HTMLElement>());
  const conflict = rows.length > 1;
  const first = rows[0]!;
  const organizable = rows.find((row) => !row.deleted && !row.redacted && !row.invalid);

  return (
    <div className="grid min-w-0 gap-6">
      {conflict && (
        <div className="grid gap-2">
          <h2 className="text-lg font-bold">{items.currentVersions}</h2>
          {writable && <p className="text-sm text-muted-foreground">{items.mergeHelp}</p>}
          <div className="divide-y border-y">
            {rows.map((row, index) => (
              <Button
                key={row.id}
                variant="ghost"
                className="h-auto w-full justify-start gap-3 rounded-none px-1 py-3 text-left whitespace-normal"
                onClick={() => {
                  const section = sections.current.get(row.id);
                  section?.focus({ preventScroll: true });
                  section?.scrollIntoView({ block: 'start' });
                }}
              >
                <span className="shrink-0 text-xs text-muted-foreground">{items.version(index + 1)}</span>
                <span className="min-w-0 flex-1 wrap-anywhere">
                  <bdi>{row.value.title}</bdi>
                  {row.deleted && ' · ' + items.deleted}
                  {row.moment && (
                    <span className="block text-xs text-muted-foreground">{date(row.moment.recorded)}</span>
                  )}
                </span>
                <ArrowDown />
              </Button>
            ))}
          </div>
        </div>
      )}
      {rows.map((row, index) => {
        const m = row.moment;
        const organization = row === organizable && <ItemOrganization view={view} row={row} open={organize} />;
        return (
          <section
            key={row.id}
            tabIndex={conflict ? -1 : undefined}
            ref={(node) => {
              if (node) sections.current.set(row.id, node);
              else sections.current.delete(row.id);
            }}
            className="grid min-w-0 scroll-mt-4 gap-5 border-b pb-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <header>
                {conflict && <p className="text-xs text-muted-foreground">{items.version(index + 1)}</p>}
                <h2 className="flex flex-wrap items-baseline gap-x-2 text-xl font-bold tracking-tight">
                  <bdi>{row.value.title}</bdi>
                  {choice?.hint && <ChoiceHint item={choice.hint} />}
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  {kinds[row.value.kind]}
                  {row.deleted && ' · ' + items.deleted}
                  {m && ' · ' + date(m.recorded)}
                </p>
              </header>
              {writable && row.value.kind !== 'passkey' && !row.redacted && (!row.deleted || conflict) && (
                <Button className="ui-control" onClick={() => edit(row)}>
                  <Pencil />
                  {conflict ? items.merge : items.edit}
                </Button>
              )}
            </div>
            {choice && organization}
            {!conflict && !row.deleted && row.value.account && <LinkedAccount view={view} row={row} follow={follow} />}
            <Fields
              view={view}
              row={row}
              groups={groups}
              follow={follow}
              canSpend={writable && !row.deleted && !conflict}
            >
              {!conflict && !row.deleted && row.value.kind === 'login' && (
                <SignInMethods root={row} view={view} groups={groups} follow={follow} edit={add} manage={manage} />
              )}
            </Fields>
            {!conflict &&
              !row.deleted &&
              row.value.kind === 'password' &&
              view.heads.find((e) => e.id === row.id)?.previousVersion && (
                <SavedPasswords key={row.id} view={view} current={row} writable={writable} />
              )}
            {!choice && organization}
            {writable && !conflict && !row.deleted && passwordItem(row.value) && (
              <ManagePassword view={view} row={row} manage={manage} />
            )}
            <NativeDisclosure label={items.details}>
              <Value label={items.id} value={row.item} />
              <Value label={items.revision} value={row.id} />
              {m && <Value label={text.profile} value={m.actor} />}
            </NativeDisclosure>
            {writable &&
              !(row.deleted && row.value.kind === 'passkey' && !conflict) &&
              !row.redacted &&
              (!conflict || row.deleted) && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    disabled={pending}
                    onClick={() =>
                      row.deleted && !conflict
                        ? selectRestore({ mode: 'trash', source: row.id })
                        : !conflict && (row.value.kind === 'login' || row.value.kind === 'passkey')
                          ? selectRestore({ mode: 'discard', source: row.id })
                          : run(() =>
                              client.save(view.directory.id, [
                                {
                                  item: row.item,
                                  parents: rows.map((e) => e.id),
                                  value: row.value,
                                  deleted: conflict || !row.deleted,
                                },
                              ]),
                            )
                    }
                  >
                    {row.deleted && !conflict ? <Undo2 /> : <Trash2 />}
                    {conflict ? items.deleteBoth : row.deleted ? items.restore : items.delete}
                  </Button>
                </div>
              )}
          </section>
        );
      })}
      <Failure message={error} />
      {restore && (
        <RestoreDialog
          view={view}
          request={restore}
          close={() => selectRestore(undefined)}
          done={() => selectRestore(undefined)}
        />
      )}
      {owner && (
        <NativeDisclosure label={items.trash}>
          <Destroy view={view} kind="item" target={first.item} name={first.value.title} />
        </NativeDisclosure>
      )}
    </div>
  );
}

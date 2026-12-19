import { CertificateEditor, certificatePem } from './certificates';
import { useRef, useState } from 'react';
import { defaultOtp } from './authenticator';
import { SetupPreview } from './authenticator-setup';
import type { Content, Entry, Kind, View } from '@rezics/vault';
import { FormActions, FormFields, FormSection } from '@rezics/ui/form-layout';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { NativeSelect } from '@rezics/ui/shadcn/native-select';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Plus, X } from 'lucide-react';
import { Field, Failure, Prompt, kinds, useClient, useReveal, useTask } from './ui';
import { readAttachment } from './files';
import { Fields } from './details';
import { password, type Groups } from './model';
import { items, setup, text } from './messages';

export type Draft = { item: string; value: Content; parents: string[] };

function Relations({
  options,
  selected,
  change,
  label,
}: {
  options: Entry[];
  selected: string[];
  change: (ids: string[]) => void;
  label: string;
}) {
  const [query, setQuery] = useState('');
  const names = new Map(options.map((e) => [e.item, e.value.title]));
  const ids = new Set([...selected, ...names.keys()]);
  return (
    <NativeDisclosure label={label + ' · ' + selected.length.toLocaleString()}>
      {ids.size === 0 ? (
        items.noLinks
      ) : (
        <>
          <Input
            type="search"
            aria-label={items.search}
            placeholder={items.search}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="mt-2 max-h-48 overflow-y-auto px-2">
            {[...ids].map((id) => {
              const title = names.get(id) ?? items.missing;
              if (!title.toLocaleLowerCase().includes(query.toLocaleLowerCase())) return null;
              return (
                <Label key={id} className="min-h-10 leading-snug">
                  <Checkbox
                    checked={selected.includes(id)}
                    onCheckedChange={(checked) =>
                      change(checked ? [...selected, id] : selected.filter((value) => value !== id))
                    }
                  />
                  {title}
                </Label>
              );
            })}
          </div>
        </>
      )}
    </NativeDisclosure>
  );
}

type Otp = NonNullable<Content['otp']>;

type EditorProps = {
  view: View;
  groups: Groups;
  draft: Draft;
  done: (id: string) => void;
  close: () => void;
};

function sameVersions(rows: Entry[], ids: string[]) {
  return rows.length === ids.length && rows.every((row) => ids.includes(row.id));
}

function SaveOptions({
  view,
  groups,
  draft,
  close,
  disabled,
  review,
}: Omit<EditorProps, 'done'> & { disabled: boolean; review?: Entry[] }) {
  const [choice, setChoice] = useState('');
  return (
    <>
      {review && (
        <FormSection title={items.currentVersions} description={<p role="alert">{items.changed}</p>}>
          {review.map((row, index) => (
            <section key={row.id} className="grid min-w-0 gap-3 rounded-xl border p-4">
              <header>
                <p className="text-xs text-muted-foreground">
                  {items.version(index + 1)} · {draft.parents.includes(row.id) ? items.original : items.arrived}
                </p>
                <h3 className="font-semibold">{row.value.title}</h3>
                <p className="text-xs text-muted-foreground">
                  {kinds[row.value.kind]}
                  {row.deleted && ' · ' + items.deleted}
                </p>
              </header>
              <Fields view={view} row={row} groups={groups} historical />
            </section>
          ))}
          <Label className="grid gap-2">
            {items.resolution}
            <NativeSelect
              className="w-full"
              name="resolution"
              required
              value={choice}
              onChange={(event) => setChoice(event.target.value)}
            >
              <option disabled value="">
                {items.chooseResolution}
              </option>
              <option value="separate">{items.separate}</option>
              {!review.some((row) => row.redacted) && <option value="merge">{items.mergeAll}</option>}
            </NativeSelect>
          </Label>
          {choice && <p className="text-sm">{choice === 'merge' ? items.mergeAllHelp : items.separateHelp}</p>}
        </FormSection>
      )}
      <FormActions>
        <Button type="submit" disabled={disabled || (!!review && !choice)}>
          {review ? items.saveDraft : draft.parents.length > 1 ? items.resolve : text.save}
        </Button>
        <Button variant="ghost" type="button" onClick={close}>
          {text.cancel}
        </Button>
      </FormActions>
    </>
  );
}

export function Editor({ view, groups, draft, done, close }: EditorProps) {
  const client = useClient();
  const [value, setValue] = useState(draft.value);
  const [show, setShow] = useReveal();
  const [link, setLink] = useState<string | null>(null);
  const seed = useRef<HTMLInputElement>(null);
  const importing = link !== null;
  function preview(raw: string | null) {
    setShow(false);
    setLink(raw);
    if (raw === null) requestAnimationFrame(() => seed.current?.focus());
  }
  const { pending, error, run } = useTask();
  const change = (patch: Partial<Content>) => setValue((current) => ({ ...current, ...patch }));
  const { kind, fields = [], otp = defaultOtp } = value;
  const options = view.heads.filter((row) => !row.deleted && row.item !== draft.item);
  const folders = new Map(options.filter((e) => e.value.kind === 'folder').map((e) => [e.item, e.value.title]));
  const simple = ['folder', 'tag', 'collection', 'binding', 'attachment', 'note'].includes(kind);
  const multiline = ['recovery', 'ssh', 'key'].includes(kind);
  const secretLabel = kind === 'totp' ? items.seed : kind === 'recovery' ? items.multi : items.secret;
  const merging = draft.parents.length > 1;
  const title = merging ? items.merge : draft.parents.length ? items.editItem : items.new;
  const current = groups.get(draft.item) ?? [];
  const changed = !sameVersions(current, draft.parents);
  const versions = current.map((row) => row.id);
  return (
    <Prompt title={title} description={merging ? items.mergeHelp : items.warning} close={close}>
      <form
        className="grid gap-4"
        autoComplete="off"
        spellCheck={false}
        onSubmit={(event) => {
          event.preventDefault();
          if (importing) return;
          const data = new FormData(event.currentTarget);
          const file = data.get('file');
          const choice = data.get('resolution');
          run(async () => {
            if (changed && ((choice !== 'merge' && choice !== 'separate') || !draft.parents.length || !current.length))
              throw Error(items.changed);
            // Keeping a late edit separate names only the original parents, even if they are now historical.
            const parents = choice === 'merge' ? versions : draft.parents;
            const content = { ...value, title: value.title.trim(), otp: kind === 'totp' ? otp : undefined };
            if (simple && !draft.parents.length) {
              delete content.secret;
              delete content.username;
              delete content.url;
            }
            if (file instanceof File && file.name) content.file = await readAttachment(file);
            if (content.kind === 'certificate') content.secret = certificatePem(content.secret);
            if (content.kind === 'totp') await client.otp(content);
            const heads = client
              .snapshot()
              .vaults.find((v) => v.directory.id === view.directory.id)
              ?.heads.filter((row) => row.item === draft.item);
            if (!heads || !sameVersions(heads, versions)) throw Error(items.changed);
            await client.save(view.directory.id, [{ item: draft.item, parents, value: content }]);
            done(draft.item);
          });
        }}
      >
        {kind === 'totp' &&
          (link === null ? (
            <Button
              type="button"
              className="ui-control justify-self-start"
              variant="outline"
              disabled={pending}
              onClick={() => preview('')}
            >
              {setup.open}
            </Button>
          ) : (
            <SetupPreview
              link={link}
              update={preview}
              value={value}
              apply={(patch) => {
                change(patch);
                preview(null);
              }}
            />
          ))}
        <FormFields>
          <Field
            label={items.title}
            disabled={importing}
            required
            value={value.title}
            onChange={(e) => change({ title: e.target.value })}
          />
          <Label className="grid gap-2">
            {items.type}
            <NativeSelect
              value={kind}
              className="w-full"
              disabled={importing || draft.parents.length > 0}
              onChange={(e) => change({ kind: e.target.value as Kind })}
            >
              {Object.entries(kinds).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </NativeSelect>
          </Label>
        </FormFields>
        {!simple && (
          <>
            <Field
              label={items.account}
              disabled={importing}
              value={value.username ?? ''}
              onChange={(e) => change({ username: e.target.value })}
            />
            <Field label={items.address} value={value.url ?? ''} onChange={(e) => change({ url: e.target.value })} />
            {kind === 'certificate' ? (
              <CertificateEditor value={value} options={options} change={change} replacing={draft.parents.length > 0} />
            ) : multiline ? (
              <Label className="grid gap-2">
                {secretLabel}
                <Textarea
                  className="font-mono"
                  autoComplete="off"
                  value={value.secret ?? ''}
                  onChange={(e) => change({ secret: e.target.value })}
                />
              </Label>
            ) : (
              <>
                <Field
                  ref={seed}
                  disabled={importing}
                  label={secretLabel}
                  type={show ? 'text' : 'password'}
                  required={kind === 'totp'}
                  value={value.secret ?? ''}
                  onPaste={(event) => {
                    if (kind !== 'totp') return;
                    const input = event.clipboardData.getData('text/plain');
                    if (!/^otpauth:/i.test(input.trimStart())) return;
                    event.preventDefault();
                    preview(input);
                  }}
                  onChange={(event) => {
                    const secret = event.currentTarget.value;
                    if (kind === 'totp' && /^otpauth:\/\//i.test(secret.trimStart())) preview(secret);
                    else change({ secret });
                  }}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="ui-control-sm"
                    disabled={importing}
                    onClick={() => setShow(!show)}
                  >
                    {show ? items.hide : items.reveal}
                  </Button>
                  {(kind === 'login' || kind === 'password') && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="ui-control-sm"
                      onClick={() => change({ secret: password() })}
                    >
                      {items.generate}
                    </Button>
                  )}
                </div>
              </>
            )}
          </>
        )}
        {kind === 'totp' && (
          <FormFields>
            <Label className="grid gap-2">
              {items.algorithm}
              <NativeSelect
                className="w-full"
                disabled={importing}
                value={otp.algorithm}
                onChange={(e) => change({ otp: { ...otp, algorithm: e.target.value as Otp['algorithm'] } })}
              >
                {['SHA1', 'SHA256', 'SHA512'].map((id) => (
                  <option key={id}>{id}</option>
                ))}
              </NativeSelect>
            </Label>
            <Label className="grid gap-2">
              {items.digits}
              <NativeSelect
                className="w-full"
                disabled={importing}
                value={otp.digits}
                onChange={(e) => change({ otp: { ...otp, digits: Number(e.target.value) as Otp['digits'] } })}
              >
                <option>6</option>
                <option>8</option>
              </NativeSelect>
            </Label>
            <Field
              label={items.period}
              disabled={importing}
              required
              type="number"
              min={1}
              value={otp.period || ''}
              onChange={(e) => change({ otp: { ...otp, period: Number(e.target.value) } })}
            />
          </FormFields>
        )}
        <Label className="grid gap-2">
          {items.notes}
          <Textarea autoComplete="off" value={value.notes ?? ''} onChange={(e) => change({ notes: e.target.value })} />
        </Label>
        <Label className="grid gap-2">
          {items.folder}
          <NativeSelect
            className="w-full"
            value={value.folder ?? ''}
            onChange={(e) => change({ folder: e.target.value || undefined })}
          >
            <option value="">{items.noFolder}</option>
            {value.folder && !folders.has(value.folder) && <option value={value.folder}>{items.missing}</option>}
            {[...folders].map(([id, title]) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </NativeSelect>
        </Label>
        <Relations
          label={items.tags}
          options={options.filter((row) => row.value.kind === 'tag')}
          selected={value.tags ?? []}
          change={(tags) => change({ tags })}
        />
        <Relations
          label={items.links}
          options={options}
          selected={value.links ?? []}
          change={(links) => change({ links })}
        />
        <div className="grid gap-3">
          {fields.map((field, i) => (
            <div key={i} className="flex items-end gap-2">
              <Field
                label={items.key}
                required
                value={field.name}
                onChange={(e) =>
                  change({ fields: fields.map((f, n) => (n === i ? { ...f, name: e.target.value } : f)) })
                }
              />
              <Field
                label={items.value}
                type="password"
                value={field.value}
                onChange={(e) =>
                  change({ fields: fields.map((f, n) => (n === i ? { ...f, value: e.target.value } : f)) })
                }
              />
              <Button
                variant="ghost"
                type="button"
                size="icon"
                className="ui-touch-target"
                aria-label={items.remove + ' ' + field.name}
                onClick={() => change({ fields: fields.filter((_, n) => n !== i) })}
              >
                <X />
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            className="justify-self-start"
            onClick={() => change({ fields: [...fields, { name: '', value: '' }] })}
          >
            <Plus />
            {items.addField}
          </Button>
        </div>
        {value.file && (
          <div>
            {value.file.name}{' '}
            <Button type="button" variant="ghost" onClick={() => change({ file: undefined })}>
              {items.remove}
            </Button>
          </div>
        )}
        <Field
          type="file"
          label={value.file ? items.replace : items.attach}
          name="file"
          required={kind === 'attachment' && !value.file}
        />
        <Failure message={error} />
        {/* A new revision invalidates the choice and remasks the review without remounting the draft. */}
        <SaveOptions
          key={[...versions].sort().join(':')}
          view={view}
          groups={groups}
          draft={draft}
          close={close}
          disabled={pending || importing}
          review={changed ? current : undefined}
        />
      </form>
    </Prompt>
  );
}

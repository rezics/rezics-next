import { VaultOptions, Reference, choiceLabels } from './references';
import { useAttachment } from './attachment-field';
import { CertificateEditor, certificatePem } from './certificates';
import { IdleWarning, useEditorActivity } from './editor-activity';
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { defaultOtp } from './authenticator';
import { AuthenticatorFields } from './authenticator-setup';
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
import { CancelPrompt, Field, Failure, Prompt, kinds, useClient, useReveal, useTask } from './ui';
import { ReadStatus, useEntries } from './entries';
import { folderChoices, liveItem, matchesAccount, organization, passwordItem } from '@rezics/vault/view';
import { Fields } from './details';
import { itemAudience, writable, type Groups } from './model';
import { access, codes, items, text } from './messages';
import { loginFields, missingFields } from './site-origin';
import { blocked } from './site-exceptions';
import { useSiteDuplicates } from './site-login-conflict';
import type { Login } from './site-logins';
import { useProfileDestination } from './vault-profile';
import { PasswordGenerator } from './password-generator';
import { ItemAudience } from './item-audience';

export type Draft = {
  item: string;
  value: Content;
  parents: string[];
  initialFolder?: import('@rezics/vault').Edit['initialFolder'];
  startVersion?: number;
  site?: { origin: string; vault: string; epoch: number };
  showVaultId?: boolean;
};

function ExtraFields({ compact, children }: { compact: boolean; children: ReactNode }) {
  return compact ? (
    <NativeDisclosure label={items.moreFields}>
      <div className="grid min-w-0 gap-4">{children}</div>
    </NativeDisclosure>
  ) : (
    children
  );
}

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

type EditorProps = {
  editExisting?: (login: Login, signal: AbortSignal) => Promise<void>;
  view: View;
  groups: Groups;
  draft: Draft;
  destinations?: { views: View[]; choose: (id: string) => void };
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
  disabled,
  reviewMatches,
  review,
  audience,
}: Omit<EditorProps, 'done' | 'close'> & {
  disabled: boolean;
  reviewMatches?: () => void;
  review?: Entry[];
  audience: ReturnType<typeof itemAudience>;
}) {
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
      <FormActions className="justify-between">
        <div className="min-w-0 flex-auto">
          <ItemAudience view={view} audience={audience} />
        </div>
        <div className="ml-auto flex gap-2">
          <CancelPrompt />
          <Button
            className="ui-touch-target"
            type={reviewMatches ? 'button' : 'submit'}
            onClick={reviewMatches}
            disabled={disabled || (!!review && !choice)}
          >
            {reviewMatches
              ? 'Review matches'
              : review
                ? items.saveDraft
                : draft.parents.length > 1
                  ? items.resolve
                  : text.save}
          </Button>
        </div>
      </FormActions>
    </>
  );
}

export function Editor({ editExisting, view, groups, draft, done, close, destinations }: EditorProps) {
  const client = useClient();

  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [value, setValue] = useState(draft.value);
  const [show, setShow] = useReveal();
  const [generated, setGenerated] = useState(false);
  const [importing, setImporting] = useState(false);
  const { pending, error, run, clearError } = useTask();
  const profile = client.snapshot().profileId!;
  const audience = itemAudience(view, profile, draft.item);
  const identity = useProfileDestination(audience.key);
  const [chosen, setChosen] = useState(audience.key);
  const [confirmed, setConfirmed] = useState<string>();
  const review = useRef<HTMLSpanElement>(null);
  const readersChanged = audience.key !== chosen;
  const needsReview = readersChanged && confirmed !== audience.key;
  const change = (patch: Partial<Content>) => setValue((current) => ({ ...current, ...patch }));
  const { kind, fields = [], otp = defaultOtp } = value;
  const upload = useAttachment(value.file, kind === 'attachment', pending || importing);
  const options = view.heads.filter((row) => !row.deleted && !row.value.organization && row.item !== draft.item);
  const [location, setLocation] = useState(draft.initialFolder?.id ?? '');
  const scope = draft.initialFolder?.scope ?? 'personal';
  const folders = useMemo(() => folderChoices(organization(view, scope)), [view, scope]);
  const simple = ['attachment', 'note'].includes(kind);
  const multiline = ['recovery', 'ssh', 'key'].includes(kind);
  const secretLabel = kind === 'recovery' ? items.multi : items.secret;
  const standalone = kind === 'totp';
  const attached = !standalone && value.otp !== undefined;
  const accountEdit = kind === 'login' && !!draft.parents.length;
  const method = !!value.account && (kind === 'password' || standalone);
  const supportsOtp =
    !method && !accountEdit && (attached || ['login', 'password', 'server', 'website', 'database'].includes(kind));
  const { site } = draft;
  const login =
    !site && !accountEdit && (kind === 'login' || passwordItem(value)) && !!value.secret
      ? loginFields(value.url, value.username, !!value.secret)
      : undefined;
  const canGroup =
    !site &&
    !destinations &&
    ['password', 'totp', 'recovery', 'api', 'key', 'ssh', 'certificate'].includes(kind) &&
    (!(kind === 'password' || standalone) ||
      (!attached && !value.notes && !value.file && !upload.file && !value.links?.length && !fields.length));
  const accounts = canGroup
    ? options.filter((e) => liveItem(e) && e.value.kind === 'login' && groups.get(e.item)?.length === 1)
    : [];
  const labels = choiceLabels(
    accounts,
    (e) => e.item,
    (e) => [e.value.title, e.value.username, loginFields(e.value.url).site].filter(Boolean).join(' · '),
  );
  const parent = accounts.find((e) => e.item === value.account);
  const accountChanged = accountEdit && !matchesAccount(draft.value, value);
  const missing = login && missingFields(login);
  // Only a live site request can open another saved login from this draft.
  const ended = site && !editExisting;
  const addLogin = ended ? 'Add login to Vault' : 'Add login for this site';
  const editLogin = ended ? 'Edit saved login' : 'Edit login for this site';
  useEditorActivity(site ? 'site' : ['login', 'password', 'website'].includes(kind) ? 'login' : 'item');
  const duplicates = useSiteDuplicates(
    client.snapshot(),
    draft.parents.length ? undefined : site?.origin,
    value.username,
    editExisting,
  );
  const compact = Boolean(destinations || site);
  const chooseVault = destinations && destinations.views.length > 1 ? destinations : undefined;
  const chooseKind = !compact && !draft.parents.length && !draft.value.account;
  const merging = draft.parents.length > 1;
  const title = merging ? items.merge : draft.parents.length ? items.editItem : destinations ? codes.add : items.new;
  const current = groups.get(draft.item) ?? [];
  const changed = !sameVersions(current, draft.parents);
  const versions = current.map((row) => row.id);
  const reviewIds = current.filter((row) => !row.redacted && !row.destroyed).map((row) => row.id);
  const requested = changed ? [...new Set([...draft.parents, ...reviewIds])] : [];
  const { rows, failed, retry } = useEntries(view.directory.id, requested, view.heads);
  const incomplete = changed && (!rows || reviewIds.some((id) => !rows.has(id)));
  if (
    draft.parents.length &&
    (!current.length ||
      draft.parents.some(
        (id) =>
          current.some((row) => row.id === id && (row.destroyed || row.redacted)) ||
          (rows && (!rows.has(id) || rows.get(id)?.destroyed || rows.get(id)?.redacted)),
      ))
  )
    return (
      <Prompt title={title} description={items.redacted} close={close}>
        <Button onClick={close}>{text.close}</Button>
      </Prompt>
    );
  return (
    <Prompt
      title={site ? (draft.parents.length ? editLogin : addLogin) : title}
      description={
        <span role="status" className="block pb-2 sm:pb-0">
          <ItemAudience audience={audience} />
          {site
            ? ended
              ? 'The page request ended. You can still save this login in Vault.'
              : 'Saving a login does not fill or submit a form.'
            : merging
              ? changed
                ? items.changed
                : items.mergeDraft(draft.startVersion, draft.parents.length)
              : undefined}
        </span>
      }
      close={close}
    >
      <form
        className={compact ? 'grid gap-4 sm:gap-3' : 'grid gap-4'}
        autoComplete="off"
        spellCheck={false}
        onSubmit={(event) => {
          event.preventDefault();
          if (upload.blocked || importing || incomplete || needsReview || identity.blocked) return;
          if (duplicates.needsChoice) return duplicates.review();
          const trigger = document.activeElement;
          const data = new FormData(event.currentTarget);
          const choice = data.get('resolution');
          run(async () => {
            if (changed && ((choice !== 'merge' && choice !== 'separate') || !draft.parents.length || !current.length))
              throw Error(items.changed);
            // Keeping a late edit separate names only the original parents, even if they are now historical.
            const parents = choice === 'merge' ? versions : draft.parents;
            const content = { ...value, title: value.title.trim(), otp: standalone || attached ? otp : undefined };
            if (simple && !draft.parents.length) {
              delete content.secret;
              delete content.username;
              delete content.url;
            }
            if (upload.file === null) delete content.file;
            const attachment = upload.file ?? undefined;
            if (content.kind === 'certificate') content.secret = certificatePem(content.secret);
            if (content.otp && (!content.localOtp || content.localOtp.seed !== undefined)) await client.otp(content);
            if (site && !(await client.siteAllowed(site.origin)))
              throw Error('Site access changed. Review blocked sites in Vault.');
            if (!mounted.current) return;
            identity.check();
            const state = client.snapshot();
            const latest = state.vaults.find((v) => v.directory.id === view.directory.id);
            if (!latest || state.locked || state.profileId !== profile || !writable(latest, profile, draft.item))
              throw Error(access.lost);
            // A setup-key check can yield to a sync that changes this item's readers.
            if (itemAudience(latest, profile, draft.item).key !== audience.key) {
              requestAnimationFrame(() => {
                if (document.activeElement !== trigger && document.activeElement !== document.body) return;
                review.current?.focus({ preventScroll: true });
                review.current?.scrollIntoView({ block: 'center' });
              });
              return;
            }
            if (site) {
              if (
                blocked(state, site.origin) ||
                state.delegation ||
                latest.directory.id !== site.vault ||
                latest.directory.epoch !== site.epoch ||
                document.hidden ||
                document.documentElement.hasAttribute('data-vault-covered')
              )
                throw Error('Vault access changed. Open the site again to save a login.');
              if (
                (content.kind !== 'login' && !passwordItem(content)) ||
                content.url !== draft.value.url ||
                !content.username?.trim() ||
                !content.secret
              )
                throw Error('Enter a username and password for this site.');
              duplicates.check(state);
            }
            if (
              !sameVersions(
                latest.heads.filter((row) => row.item === draft.item),
                versions,
              )
            )
              throw Error(items.changed);
            const initialFolder = location && !parents.length ? { scope, id: location } : undefined;
            await client.save(view.directory.id, [
              { item: draft.item, parents, value: content, attachment, initialFolder },
            ]);
            if (mounted.current) done(draft.item);
          });
        }}
      >
        <IdleWarning />
        {identity.destination}
        {site && (
          <div className="grid gap-2 rounded-lg bg-muted p-3 text-sm">
            <p className="break-all font-semibold">
              <bdi>{site.origin}</bdi>
            </p>
          </div>
        )}
        {chooseVault ? (
          <Label className="grid gap-2">
            {codes.choose}
            <NativeSelect
              className="w-full"
              disabled={pending || importing}
              value={view.directory.id}
              onChange={(event) => {
                const destination = chooseVault.views.find(
                  (candidate) => candidate.directory.id === event.target.value,
                );
                if (!destination) return;
                setChosen(itemAudience(destination, profile, draft.item).key);
                setConfirmed(undefined);
                clearError();
                setLocation('');
                change({ links: undefined });
                chooseVault.choose(destination.directory.id);
              }}
            >
              <VaultOptions views={chooseVault.views} />
            </NativeSelect>
          </Label>
        ) : (
          <p className="text-sm text-muted-foreground">
            {text.vault} · <bdi className="font-semibold text-foreground">{view.name}</bdi>
            {draft.showVaultId && (
              <>
                {' '}
                <Reference
                  value={view.directory.id}
                  label={text.vault}
                  peers={client.snapshot().vaults.map((v) => v.directory.id)}
                />
              </>
            )}
            {!compact && !chooseKind && ' · ' + kinds[kind]}
          </p>
        )}
        <FormFields className={!chooseKind ? 'sm:grid-cols-1' : undefined}>
          <Field
            label={items.title}
            disabled={importing}
            required
            value={value.title}
            onChange={(e) => change({ title: e.target.value })}
          />
          {chooseKind && (
            <Label className="grid gap-2">
              {items.type}
              <NativeSelect
                value={kind}
                className="w-full"
                disabled={importing}
                onChange={(e) => {
                  const next = e.target.value as Kind;
                  // Never turn a password into a setup key or vice versa.
                  setShow(false);
                  change({
                    kind: next,
                    account: undefined,
                    secret: standalone || next === 'totp' ? undefined : value.secret,
                    otp: undefined,
                    otpSecret: undefined,
                    localOtp: undefined,
                  });
                }}
              >
                {Object.entries(kinds)
                  .filter(([id]) => id !== 'organization' && id !== 'passkey')
                  .map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
              </NativeSelect>
            </Label>
          )}
        </FormFields>
        {canGroup && (!!accounts.length || value.account) && (
          <div className="grid gap-2">
            <Label className="grid gap-2">
              Login account
              <NativeSelect
                className="w-full"
                value={value.account ?? ''}
                disabled={importing}
                onChange={(e) => {
                  const account = e.target.value || undefined;
                  change({
                    account,
                    ...(account && (kind === 'password' || standalone)
                      ? { notes: undefined, links: undefined, fields: undefined }
                      : {}),
                  });
                }}
              >
                <option value="">Standalone</option>
                {value.account && !parent && <option value={value.account}>Account unavailable</option>}
                {accounts.map((row) => (
                  <option key={row.id} value={row.item}>
                    {labels.get(row.item)}
                  </option>
                ))}
              </NativeSelect>
            </Label>
            {value.account && (
              <p className="text-sm text-muted-foreground">
                Linking keeps this item's own readers and website.
                {kind === 'password' &&
                  parent &&
                  !matchesAccount(value, parent.value) &&
                  ' Match the account username and HTTPS address to use this password on the site.'}
              </p>
            )}
          </div>
        )}
        {kind === 'attachment' && upload.field}
        {!simple && (
          <>
            <Field
              label={items.account}
              required={!!site}
              disabled={importing}
              value={value.username ?? ''}
              onChange={(e) => change({ username: e.target.value })}
            />
            {duplicates.notice}
            {!destinations && !site && (
              <Field
                label={items.address}
                hint={
                  method
                    ? 'This method saves only the HTTPS site and port. Keep private paths and query parameters on the login.'
                    : login
                      ? 'Use a full address like https://example.com/login. Keep your username and password out of the address.'
                      : undefined
                }
                value={value.url ?? ''}
                onChange={(e) => change({ url: e.target.value })}
              />
            )}
            {accountEdit ? (
              <p className="text-sm text-muted-foreground" role="status">
                {accountChanged
                  ? 'Existing methods keep their username and website. Review them separately before filling a password.'
                  : 'Manage passwords, passkeys and verification codes under Sign-in methods.'}
              </p>
            ) : standalone ? null : kind === 'certificate' ? (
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
                  label={secretLabel}
                  hint={!site ? items.warning : undefined}
                  type={show ? 'text' : 'password'}
                  required={!!site || passwordItem(value)}
                  value={value.secret ?? ''}
                  onChange={(event) => {
                    setGenerated(false);
                    change({ secret: event.target.value });
                  }}
                />
                <PasswordGenerator
                  generated={generated}
                  enabled={kind === 'login' || kind === 'password'}
                  disabled={pending || importing}
                  generate={(secret) => {
                    setShow(false);
                    change({ secret });
                    setGenerated(true);
                  }}
                >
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
                </PasswordGenerator>
                {site && !ended && !draft.parents.length && generated && (
                  <p role="status" className="text-sm text-muted-foreground">
                    Password generated. Save the login first. If you’re creating an account, choose Review sign-up while
                    the page request is active.
                  </p>
                )}
              </>
            )}
          </>
        )}
        {supportsOtp && (
          <Button
            variant="outline"
            className="ui-control justify-self-start"
            type="button"
            disabled={pending || importing}
            onClick={() =>
              change(attached ? { otp: undefined, otpSecret: undefined, localOtp: undefined } : { otp: defaultOtp })
            }
          >
            {attached ? <X /> : <Plus />}
            {attached ? codes.detach : codes.attach}
          </Button>
        )}
        {(attached || standalone) && (
          <AuthenticatorFields
            value={value}
            savedLocal={draft.value.localOtp}
            change={change}
            importing={importing}
            setImporting={setImporting}
            pending={pending}
          />
        )}
        {!draft.parents.length && !!folders.size && (
          <Label className="grid gap-2">
            {scope === 'personal' ? 'Personal folder' : 'Shared folder'}
            <NativeSelect className="w-full" value={location} onChange={(e) => setLocation(e.target.value)}>
              <option value="">{items.noFolder}</option>
              {location && !folders.has(location) && <option value={location}>{items.missing}</option>}
              {[...folders].map(([id, title]) => (
                <option key={id} value={id}>
                  {title}
                </option>
              ))}
            </NativeSelect>
          </Label>
        )}
        {!method && (
          <ExtraFields compact={compact}>
            {destinations && (
              <Field label={items.address} value={value.url ?? ''} onChange={(e) => change({ url: e.target.value })} />
            )}
            <Label className="grid gap-2">
              {items.notes}
              <Textarea
                autoComplete="off"
                value={value.notes ?? ''}
                onChange={(e) => change({ notes: e.target.value })}
              />
            </Label>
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
            {kind !== 'attachment' && upload.field}
          </ExtraFields>
        )}
        {identity.review}
        {readersChanged && (
          <div className="grid gap-2">
            {needsReview && <Failure message={chooseVault ? access.changeVault : access.changed} />}
            <Label className="ui-touch-target leading-snug">
              <Checkbox
                ref={review}
                checked={!needsReview}
                disabled={pending}
                onCheckedChange={(checked) => setConfirmed(checked ? audience.key : undefined)}
              />
              {access.reviewed}
            </Label>
          </div>
        )}
        {login && (
          <p role="status" className="wrap-anywhere text-sm text-muted-foreground">
            {missing ? (
              <>{missing} for website filling. You can save this item for manual use.</>
            ) : (
              <>
                Website matching uses <bdi className="font-semibold">{login.site}</bdi>. Saving does not fill a form.
              </>
            )}
          </p>
        )}
        {ended && (
          <p className="wrap-anywhere text-sm" role="status">
            Saving only changes Vault. Nothing will be sent to <bdi className="font-semibold">{site.origin}</bdi>.
          </p>
        )}
        <Failure message={error} />
        {incomplete && <ReadStatus retry={failed || rows ? retry : undefined} />}
        {/* A new revision invalidates the choice and remasks the review without remounting the draft. */}
        <SaveOptions
          key={[...versions].sort().join(':')}
          view={view}
          groups={groups}
          draft={draft}
          audience={audience}
          reviewMatches={duplicates.needsChoice ? duplicates.review : undefined}
          disabled={pending || upload.blocked || importing || incomplete || needsReview || identity.blocked}
          review={changed && !incomplete ? current.map((row) => rows?.get(row.id) ?? row) : undefined}
        />
      </form>
    </Prompt>
  );
}

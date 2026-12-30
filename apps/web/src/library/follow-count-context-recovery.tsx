import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ChoiceField } from '@rezics/ui/choice-field';
import { CatalogueField } from './library-identity-fields';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { cn } from '@rezics/ui/utils';
import { type Ref, useEffect, useId, useRef, useState } from 'react';
import { getLocale, locales } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { followCountsSearch, type FollowCountTarget } from './follow-count-address';

type Kind = 'subject' | 'collection' | 'realm';
type ScopedKind = Exclude<Kind, 'subject'>;
type Choices = { items: { id: string; name: string }[]; next: string | null };
function suppliedTarget(type: ScopedKind, text: string) {
  const value = text.trim();
  const exact = (id?: string) => followCountsSearch({ targetType: type, targetId: id }).targetId ?? '';
  if (exact(value)) return value;
  if (!value.startsWith('/') && !/^https?:\/\//i.test(value)) return '';
  try {
    const url = new URL(value, window.location.origin);
    if (
      (url.origin !== window.location.origin && url.origin !== 'https://rezics.com') ||
      url.username ||
      url.password ||
      value.startsWith('//')
    )
      return '';
    const path = url.pathname.slice(1).split('/');
    if (locales.some((locale) => locale === path[0])) path.shift();
    const prefix = type === 'realm' ? 'realms' : 'collections';
    return path[0] === prefix ? exact(path[1]) : '';
  } catch {
    return '';
  }
}
async function choices(
  type: ScopedKind,
  viewer: string,
  cursor: string | undefined,
  signal: AbortSignal,
): Promise<Choices> {
  const data = cursor ? { cursor } : {};
  if (type === 'realm') {
    const { readMyRealmsPage } = await import('../community/my-realms-actions');
    const result = await readMyRealmsPage({ data, signal });
    if (result.readerOrigin?.kind !== 'session' || result.readerOrigin.subject !== viewer)
      throw new Error('Changed Realm reader');
    return { items: result.realms.map((item) => ({ id: item.realmId, name: item.name })), next: result.next ?? null };
  }
  const { readMineCollectionsViewerPage } = await import('./collections/directory/mine-collections-route');
  const { sessionSubject, page } = await readMineCollectionsViewerPage({ data: { layout: 'rows', ...data }, signal });
  if (sessionSubject !== viewer || !page.signedIn || (page.state && page.state !== 'loaded'))
    throw new Error('Unavailable collection list');
  return {
    items: page.collections.map((item) => ({ id: item.id, name: item.title || m.subject_value_unlabelled() })),
    next: page.next,
  };
}
function OwnedTarget({
  type,
  viewer,
  label,
  ref,
  onEdit,
}: {
  type: ScopedKind;
  viewer?: string | undefined;
  label: string;
  ref: Ref<HTMLButtonElement>;
  onEdit: () => void;
}) {
  const id = useId();
  const [history, move] = useState<string[]>([]);
  const [current, select] = useState('');
  const [pasted, paste] = useState('');
  const [page, show] = useState<Choices | null>();
  const cursor = history.at(-1);
  useEffect(() => {
    if (!viewer) return;
    const controller = new AbortController();
    show(undefined);
    void choices(type, viewer, cursor, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) show(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) show(null);
      });
    return () => controller.abort();
  }, [type, viewer, cursor]);
  const peers = identityPeers(
    page?.items ?? [],
    (item) => item.id,
    (item) => [item.name],
  );
  const value = current || suppliedTarget(type, pasted);
  function changePage(next: string[]) {
    select('');
    move(next);
  }
  return (
    <div className="grid min-w-0 gap-2">
      {page && (
        <>
          <label htmlFor={id}>{label}</label>
          <ChoiceField
            id={id}
            ref={ref}
            value={current}
            onValueChange={(value) => {
              select(value);
              paste('');
              onEdit();
            }}
            items={[
              { value: '', label: m.library_follow_count_context_heading() },
              ...page.items.map((item) => ({
                value: item.id,
                label:
                  peers.has(item.id) || item.name === m.subject_value_unlabelled()
                    ? item.name + ' · ' + shortenIdentifier(item.id, peers.get(item.id))
                    : item.name,
              })),
            ]}
          />
          <div className="flex flex-wrap gap-2">
            {cursor && (
              <Button type="button" variant="outline" onClick={() => changePage(history.slice(0, -1))}>
                {m.buyer_history_previous()}
              </Button>
            )}
            {page.next && (
              <Button type="button" variant="outline" onClick={() => changePage([...history, page.next!])}>
                {m.buyer_history_next()}
              </Button>
            )}
          </div>
        </>
      )}
      {page === null && (
        <p role="status">{type === 'realm' ? m.home_realm_unavailable() : m.library_collections_unavailable()}</p>
      )}
      <NativeDisclosure label={m.library_follow_count_context_link()} open={pasted ? true : undefined}>
        <div className="space-y-2">
          <Input
            type="text"
            aria-label={m.library_follow_count_context_link()}
            value={pasted}
            autoComplete="off"
            dir="ltr"
            onChange={(event) => {
              paste(event.currentTarget.value);
              select('');
            }}
            aria-invalid={!!pasted && !value}
            pattern={pasted && !value ? '^$' : undefined}
          />
          {pasted && !value && <p role="alert">{m.rwcountfix_id()}</p>}
        </div>
      </NativeDisclosure>
      <input type="hidden" name="targetId" value={value} />
    </div>
  );
}
const recoveryLinkClass = cn(
  buttonVariants({ variant: 'link' }),
  'ui-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring px-0',
);
const wrapAction = 'ui-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

export function FollowCountContextRecovery({ viewer }: { viewer?: string | undefined } = {}) {
  const destination = `/${getLocale()}/library/follow-counts`;
  const id = useId();
  const typeTrigger = useRef<HTMLButtonElement>(null);
  const targetTrigger = useRef<HTMLButtonElement>(null);
  const [kind, choose] = useState<Kind | null>(null);
  const [issue, setIssue] = useState<'type' | 'id' | null>(null);
  const contextTypeOptions = [
    { value: null, label: m.library_follow_count_context_select_type(), disabled: true },
    { value: 'subject', label: m.library_follow_count_context_subject() },
    { value: 'collection', label: m.library_follow_count_context_collection() },
    { value: 'realm', label: m.library_following_kind_realm() },
  ] satisfies { value: FollowCountTarget['targetType'] | null; label: string; disabled?: boolean }[];

  function validate(form: HTMLFormElement) {
    const fields = new FormData(form);
    const targetType = fields.get('targetType');
    if (!targetType || !contextTypeOptions.some(({ value }) => value === targetType)) {
      setIssue('type');
      typeTrigger.current?.focus();
      return false;
    }
    if (followCountsSearch(Object.fromEntries(fields)).invalidContext) {
      const invalid = form.querySelector<HTMLElement>('input[aria-invalid=true]');
      setIssue(invalid ? null : 'id');
      const field =
        invalid ?? targetTrigger.current ?? form.querySelector<HTMLElement>('input[role=combobox],details>summary');
      field?.focus();
      return false;
    }
    return true;
  }

  return (
    <form
      action={destination}
      method="get"
      autoComplete="off"
      className="min-w-0 max-w-xl space-y-4"
      onChange={() => {
        if (issue === 'id') setIssue(null);
      }}
      onInvalidCapture={(event) => {
        // The Select's required form input is hidden. Direct correction to its visible trigger first.
        event.preventDefault();
        validate(event.currentTarget);
      }}
      onSubmit={(event) => {
        if (!validate(event.currentTarget)) event.preventDefault();
      }}
    >
      <div>
        <p role="status">{m.library_follow_counts_invalid_context()}</p>
        <a href={destination} className={recoveryLinkClass}>
          {m.library_follow_count_context_clear()}
        </a>
      </div>
      <h3 className="text-base font-semibold">{m.library_follow_count_context_heading()}</h3>
      <Field className="gap-2">
        <FieldLabel id={`${id}-type-label`} htmlFor={`${id}-type`}>
          {m.library_follow_count_context_type_label()}
        </FieldLabel>
        <Select<Kind, false>
          items={contextTypeOptions}
          name="targetType"
          required
          defaultValue={null}
          onValueChange={(value) => {
            choose(value);
            setIssue(null);
          }}
        >
          <SelectTrigger
            ref={typeTrigger}
            id={`${id}-type`}
            aria-labelledby={`${id}-type-label`}
            aria-invalid={issue === 'type'}
            aria-describedby={issue === 'type' ? `${id}-type-error` : undefined}
            className={cn(wrapAction, 'w-full data-[size=default]:h-auto *:data-[slot=select-value]:line-clamp-none')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            <SelectGroup>
              {contextTypeOptions.map(({ value, label, ...itemProps }) => (
                <SelectItem key={value ?? ''} value={value} {...itemProps}>
                  {label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        {issue === 'type' ? (
          <p role="alert" id={`${id}-type-error`} className="text-sm text-destructive">
            {m.rwcountfix_type()}
          </p>
        ) : null}
      </Field>
      {kind === 'subject' ? (
        <CatalogueField label={m.library_copy_edition()} name="targetId" />
      ) : kind ? (
        <OwnedTarget
          ref={targetTrigger}
          onEdit={() => setIssue(null)}
          key={kind}
          type={kind}
          label={contextTypeOptions.find((item) => item.value === kind)!.label}
          viewer={viewer}
        />
      ) : null}
      {kind && <p className="text-sm text-muted-foreground">{m.library_follow_count_context_id_help()}</p>}
      {issue === 'id' && <p role="alert">{m.library_follow_count_context_heading()}</p>}
      <Button type="submit" className={wrapAction}>
        {m.library_follow_count_context_submit()}
      </Button>
    </form>
  );
}

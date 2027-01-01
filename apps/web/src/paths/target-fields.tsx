import { ZONE_PAGE_ID_PATTERN } from '@rezics/composition';
import type { PathFamily, PathPolicy, PathTarget } from '@rezics/operations/paths';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { ChoiceField } from '@rezics/ui/choice-field';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { RealmPicker, type RealmChoice } from '../community/realm-picker';
import { CollectionPicker, type CollectionChoice } from '../library/collections/collection-picker';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ResourcePicker, suppliedReference, type ResourceChoice, type PickerSource } from '../resource-picker';
import { zonePageChoice } from '../zones/page-choice';
import { findPathChoice, readPathDirectory, readPathIdentity, readZonePathPages } from './server';
import { familyName, TargetIdentity } from './shared';
import {
  directoryQuery,
  targetFromLink,
  type DirectoryFamily,
  type LinkFamily,
  type PathChoice,
  type PathQuery,
} from './selection';

export function policyName(policy: PathPolicy) {
  return policy === 'npm' ? m.paths_npm() : policy === 'folded' ? m.paths_folded() : m.paths_exact();
}

const action = 'ui-control h-auto max-w-full whitespace-normal';
const field = 'grid min-w-0 gap-1.5 text-sm font-medium';
type Page = { items: PathChoice[]; next: string | null };
type DirectoryValue = ResourceChoice<PathChoice>;

function namedChoice(item: PathChoice): PathChoice {
  if (!item.policy) return item;
  return {
    ...item,
    detail: [
      item.visibility === 'public' ? m.settings_privacy_public() : m.settings_privacy_private(),
      policyName(item.policy),
    ].join(' · '),
  };
}

function PathDirectory({
  family,
  viewer,
  value,
  change,
  edit,
}: {
  family: DirectoryFamily;
  viewer: string;
  value: DirectoryValue | null;
  change: (value: DirectoryValue | null) => void;
  edit: (editing: boolean) => void;
}) {
  const locale = getLocale();
  const namespace = family === 'namespace';
  const label = namespace ? m.paths_namespace() : familyName('zone');
  const source = useMemo<PickerSource<PathChoice, Page, PathQuery>>(
    () => ({
      async page(viewer, cursor, signal) {
        if (!viewer) throw new Error('Missing Paths viewer');
        const page = await readPathDirectory({
          data: { viewer, family, locale, ...(cursor ? { cursor } : {}) },
          signal,
        });
        if (!page) throw new Error('Paths directory unavailable');
        return { ...page, items: page.items.map(namedChoice) };
      },
      async find(viewer, query, signal) {
        const item = viewer ? await findPathChoice({ data: { family, viewer, locale, query }, signal }) : null;
        return item ? namedChoice(item) : null;
      },
    }),
    [family, locale],
  );
  return (
    <ResourcePicker
      label={label}
      viewer={viewer}
      value={value}
      onValueChange={change}
      onEditingChange={edit}
      source={source}
      reference={(row) => row}
      items={(page) => page.items}
      parse={(input, origin) => directoryQuery(input, origin, family)}
      messages={{
        fallback: label,
        change: m.catalogue_terms_action(),
        choose: m.paths_choose(),
        clear: m.collection_workbench_clear_selection(),
        input: family === 'zone-page' ? m.paths_zone_page_link() : m.library_copy_link(),
        invalid: m.paths_invalid(),
        unavailable: m.paths_denied(),
        loading: m.candidate_loading(),
        failed: m.paths_unavailable(),
        retry: m.settings_retry(),
        directory: namespace ? m.paths_namespaces() : m.zones_owner_title(),
        emptyPage: m.paths_no_matches(),
        empty: namespace ? m.paths_empty() : m.zones_owner_empty(),
        looking: m.candidate_loading(),
        lookup: m.paths_find(),
        confirm: m.paths_use_target(),
      }}
    />
  );
}

export type EditorChoice = { disabled: boolean; onValueChange: () => void };

function ZonePages({
  zone,
  viewer,
  editing,
  choice,
}: {
  zone: DirectoryValue;
  viewer: string;
  editing: boolean;
  choice: EditorChoice;
}) {
  const [pages, show] = useState<{ id: string; route: string }[] | null>();
  const [manual, edit] = useState(false);
  const [retry, tryAgain] = useState(0);
  const locale = getLocale();
  useEffect(() => {
    if (zone.page) return;
    const request = new AbortController();
    show(undefined);
    void readZonePathPages({ data: { id: zone.id, viewer }, signal: request.signal }).then(
      (result) => {
        if (!request.signal.aborted) show(result);
      },
      () => {
        if (!request.signal.aborted) show(null);
      },
    );
    return () => request.abort();
  }, [zone.id, zone.page, viewer, retry]);
  if (zone.page) return <input name="targetId" type="hidden" value={editing ? '' : zone.page.id} />;
  return (
    <fieldset disabled={editing} className="grid min-w-0 gap-2">
      {pages === undefined ? (
        <p role="status">{m.candidate_loading()}</p>
      ) : !pages?.length ? (
        <p role="status">
          {m.paths_denied()}{' '}
          <Button type="button" variant="link" onClick={() => tryAgain(retry + 1)}>
            {m.settings_retry()}
          </Button>
        </p>
      ) : (
        <ChoiceField
          label={m.zone_editor_page()}
          name="targetId"
          required
          disabled={choice.disabled || editing}
          onValueChange={choice.onValueChange}
          defaultValue={zone.home ? pages.find((page) => !page.route)?.id || '' : ''}
          items={[{ value: '', label: m.paths_choose() }, ...pages.map((page) => zonePageChoice(page, locale))]}
        />
      )}
      {pages !== undefined && !pages?.length && (
        <details onToggle={(event) => edit(event.currentTarget.open)}>
          <NativeDisclosureSummary className="ui-control cursor-pointer content-center text-sm text-muted-foreground">
            {m.bd_names_ids()}
          </NativeDisclosureSummary>
          {manual && (
            <label className={field}>
              {m.paths_page_id()}
              <Input
                className="ui-control"
                name="targetId"
                required
                pattern={ZONE_PAGE_ID_PATTERN}
                dir="ltr"
                autoComplete="off"
              />
            </label>
          )}
        </details>
      )}
    </fieldset>
  );
}

/** A lookup is never a write. Typing another address retires both the candidate and its request. */
export function AddressLookup({
  viewer,
  family,
  open,
}: {
  viewer: string;
  family: LinkFamily | 'namespace';
  open?: (id: string) => void;
}) {
  const [text, change] = useState('');
  const [typed, schedule] = useState<string>();
  const fieldRef = useRef<HTMLInputElement>(null);
  const [busy, wait] = useState(false);
  const [error, report] = useState('');
  const [choice, choose] = useState<PathTarget & { detail?: string | null }>();
  const pending = useRef<AbortController | null>(null);
  const input = useId();
  useEffect(() => () => pending.current?.abort(), []);
  useVisibleRead(typed, typed && typed === text && !busy ? 240 : null, () => {
    if (!fieldRef.current?.closest('details:not([open])')) void lookup();
  });
  function edit(value: string, complete = false) {
    schedule(complete ? value : undefined);
    pending.current?.abort();
    wait(false);
    change(value);
    report('');
    choose(undefined);
  }
  async function lookup() {
    const origin = window.location.origin;
    const locale = getLocale();
    const request = new AbortController();
    edit(text);
    pending.current = request;
    wait(true);
    try {
      let selected: (PathTarget & { detail?: string | null }) | null;
      if (family === 'namespace') {
        const query = directoryQuery(text, origin, family);
        if (!query) return report(m.paths_invalid());
        const row = await findPathChoice({ data: { query, family, locale, viewer }, signal: request.signal });
        selected = row ? { family, id: row.id, title: row.title, detail: namedChoice(row).detail } : null;
      } else {
        const id = targetFromLink(text, origin, family);
        if (!id) return report(m.paths_invalid());
        selected = await readPathIdentity({ data: { viewer, family, id, locale }, signal: request.signal });
      }
      if (request.signal.aborted) return;
      if (!selected) return report(m.paths_denied());
      choose(selected);
    } catch {
      if (!request.signal.aborted) report(m.paths_unavailable());
    } finally {
      if (!request.signal.aborted) wait(false);
    }
  }
  return (
    <div className="grid min-w-0 gap-2 text-sm">
      <label className="font-medium" htmlFor={input}>
        {family === 'launcher-package' ? m.paths_package_name() : m.library_copy_link()}
      </label>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Input
          id={input}
          ref={fieldRef}
          type="text"
          dir="ltr"
          value={text}
          className="ui-control min-w-0 grow basis-48"
          autoComplete="off"
          autoCapitalize="none"
          maxLength={2048}
          onChange={(event) =>
            edit(
              event.target.value,
              suppliedReference(event, (value, origin) =>
                family === 'namespace' ? directoryQuery(value, origin, family) : targetFromLink(value, origin, family),
              ),
            )
          }
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              if (text.trim() && !busy) void lookup();
            }
          }}
        />
        <Button
          className={action}
          variant="outline"
          type="button"
          disabled={busy || !text.trim()}
          onClick={() => void lookup()}
        >
          {busy ? m.candidate_loading() : m.paths_find()}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {choice && (
        <div role="status" className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <div>
            <TargetIdentity target={choice} />
            {choice.detail && <p className="text-sm text-muted-foreground">{choice.detail}</p>}
          </div>
          {open ? (
            <Button className={action} type="button" onClick={() => open(choice.id)}>
              {m.exposure_open()}
            </Button>
          ) : (
            <input type="hidden" name="targetId" value={choice.id} />
          )}
        </div>
      )}
    </div>
  );
}

type OtherFamily = Exclude<PathFamily, 'subject' | 'account'>;
export function OtherTarget({ family, viewer, choice }: { family: OtherFamily; viewer: string; choice: EditorChoice }) {
  const [editing, edit] = useState(false);
  const [realm, selectRealm] = useState<RealmChoice | null>(null);
  const [collection, selectCollection] = useState<CollectionChoice | null>(null);
  const [directory, select] = useState<DirectoryValue | null>(null);
  switch (family) {
    case 'plugin':
      return (
        <label className={field}>
          {m.paths_plugin_name()}
          <Input
            className="ui-control"
            name="targetId"
            placeholder="aurora.components"
            required
            maxLength={256}
            dir="ltr"
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="none"
          />
        </label>
      );
    case 'realm':
      return (
        <>
          <RealmPicker
            label={familyName(family)}
            viewer={viewer}
            value={realm}
            onValueChange={selectRealm}
            onEditingChange={edit}
          />
          <input name="targetId" type="hidden" value={!editing && realm?.viewer === viewer ? realm.realmId : ''} />
        </>
      );
    case 'collection':
      return (
        <>
          <CollectionPicker
            label={familyName(family)}
            viewer={viewer}
            value={collection}
            onValueChange={selectCollection}
            onEditingChange={edit}
          />
          <input name="targetId" type="hidden" value={!editing && collection?.viewer === viewer ? collection.id : ''} />
        </>
      );
    case 'zone':
    case 'zone-page':
    case 'namespace':
      return (
        <>
          <PathDirectory family={family} viewer={viewer} value={directory} change={select} edit={edit} />
          {directory?.viewer === viewer && (
            <>
              <input
                name={family === 'zone-page' ? 'zoneId' : 'targetId'}
                type="hidden"
                value={editing ? '' : directory.id}
              />
              {family === 'zone-page' && (
                <ZonePages
                  key={JSON.stringify([directory.id, directory.home, directory.page?.id])}
                  choice={choice}
                  zone={directory}
                  viewer={viewer}
                  editing={editing}
                />
              )}
            </>
          )}
        </>
      );
    default:
      return (
        <>
          <AddressLookup key={JSON.stringify([viewer, family])} family={family} viewer={viewer} />
          <p className="text-sm text-muted-foreground">{m.paths_target_hint()}</p>
        </>
      );
  }
}

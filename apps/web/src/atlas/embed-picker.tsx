import {
  parseAtlasLink,
  type AtlasDetail,
  type AtlasQuery,
  type AtlasReference,
  type AtlasSelection,
} from '@rezics/document/atlas';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ArrowLeft, ChevronRight, Search } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { useGalleryWindow } from './gallery-parts';
import { m } from '../paraglide/messages.js';
import { browserPublicOrigin } from '../shell/origin';
import { Choice } from '../subject/artwork-controls';
import { inWindow, onTimeline, sheetPath } from './reader-model';
import { useAtlasSession } from './reader-session';
import { useAtlasDetail, useAtlasList } from './api';
import { EmbedStatus, EmbedView } from './embed-view';
import {
  concealed,
  makeReference,
  matchesRelease,
  openView,
  releaseQuery,
  startView,
  toggleLayer,
  type ViewDraft,
} from './embed-model';
import { useAtlasSource } from './sources';

type Picker = {
  initial?: AtlasReference;
  save: (view: AtlasReference) => boolean;
  cancel: () => void;
  remove?: () => boolean;
};

function Browse({
  active,
  choose,
  signedIn,
}: {
  active: boolean;
  choose: (view: AtlasReference) => void;
  signedIn: boolean;
}) {
  const [link, paste] = useState('');
  const [draft, edit] = useState('');
  const [query, change] = useState<AtlasQuery>({ scope: 'public' });
  const [returning, resume] = useState<AtlasReference | 'link'>();
  const linkInput = useRef<HTMLInputElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const row = useRef<HTMLButtonElement>(null);
  const remote = useAtlasList(active ? query : null);
  const items = remote.data?.items.filter((card) => card.published && !card.retired && card.visibility !== 'private');
  const { status, trail, offered } = useGalleryWindow(query, active ? remote : null, items?.length === 0, change);
  useLayoutEffect(() => {
    if (!active || !returning || (returning !== 'link' && status === 'loading')) return;
    resume(undefined);
    const focus = document.activeElement;
    if (focus !== document.body && focus?.getAttribute('role') !== 'dialog') return;
    const target = returning === 'link' ? linkInput.current : (row.current ?? searchInput.current);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest' });
  }, [active, returning, status]);
  if (!active) return null;
  function configure(target: AtlasReference, pasted = false) {
    resume(pasted ? 'link' : target);
    choose(target);
  }
  const address = link.trim()
    ? (parseAtlasLink(link, location.origin) ?? parseAtlasLink(link, browserPublicOrigin()))
    : null;
  function search(scope: AtlasQuery['scope']) {
    change({ scope: scope ?? 'public', ...(draft.trim() ? { q: draft.trim() } : {}) });
  }
  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex min-w-0 flex-wrap gap-2">
        <Input
          className="min-w-0 flex-1 basis-48"
          ref={linkInput}
          aria-label={m.atlas_embed_link()}
          placeholder={m.atlas_embed_link()}
          value={link}
          onChange={(event) => paste(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            if (address) configure(address, true);
          }}
        />
        <Button
          className="ui-control"
          type="button"
          variant="outline"
          disabled={!address}
          onClick={() => address && configure(address, true)}
        >
          {m.editor_formatting_open()}
        </Button>
      </div>
      {link.trim() && !address ? <p role="alert">{m.atlas_embed_invalid_link()}</p> : null}
      <div className="flex min-w-0 flex-wrap items-center gap-2 border-t pt-3">
        {signedIn ? (
          <Choice
            label={m.atlas_embed_title()}
            options={{ public: m.tpl_gallery_public(), mine: m.atlas_embed_mine() }}
            value={query.scope === 'mine' ? 'mine' : 'public'}
            onChange={(scope) => search(scope)}
          />
        ) : null}
        <Input
          type="search"
          maxLength={200}
          className="min-w-0 flex-1 basis-48"
          ref={searchInput}
          aria-label={m.atlas_embed_search()}
          placeholder={m.atlas_embed_search()}
          value={draft}
          onChange={(event) => edit(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            search(query.scope);
          }}
        />
        <Button className="ui-control" type="button" variant="outline" onClick={() => search(query.scope)}>
          <Search aria-hidden />
          {m.nav_search()}
        </Button>
      </div>
      {status !== 'ready' || !items ? (
        <EmbedStatus remote={{ status, retry: remote.retry }} />
      ) : !items.length ? (
        <p role="status">{offered ? m.search_recovery_sparse() : m.atlas_embed_empty()}</p>
      ) : (
        <ul className="divide-y">
          {items.map((card) => (
            <li key={card.id}>
              <Button
                type="button"
                variant="ghost"
                className="ui-control w-full justify-between gap-3 rounded-md text-start"
                ref={
                  returning !== 'link' && returning?.id === card.id && returning.revision === card.published
                    ? row
                    : undefined
                }
                onClick={() => configure({ id: card.id, revision: card.published! })}
              >
                <span dir="auto" className="min-w-0 wrap-anywhere">
                  {card.title}
                </span>
                <span className="text-xs text-muted-foreground">
                  {m.atlas_embed_revision({ revision: card.published! })}
                </span>
                <ChevronRight aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <VisitedPageNavigation
        current={query.cursor}
        offered={offered}
        trail={trail}
        section={m.atlas_gallery_title()}
        busy={status === 'loading'}
        onSelect={(target) => {
          const next = { ...query };
          if (target) next.cursor = target;
          else delete next.cursor;
          change(next);
        }}
      />
    </div>
  );
}

function Options({
  label,
  value,
  choices,
  change,
}: {
  label: string;
  value: string;
  choices: { key: string; label: string }[];
  change: (value: string) => void;
}) {
  return (
    <ChoiceField
      label={label}
      value={value}
      onValueChange={change}
      items={[
        { value: '', label: m.atlas_embed_default() },
        ...(value && !choices.some((item) => item.key === value)
          ? [{ value, label: m.atlas_embed_unavailable(), disabled: true }]
          : []),
        ...choices.map(({ key, label }) => ({ value: key, label })),
      ]}
    />
  );
}

function ViewFields({
  atlas,
  draft,
  change,
  follow,
  save,
}: {
  atlas: AtlasDetail;
  draft: ViewDraft;
  change: (draft: ViewDraft) => void;
  follow: boolean;
  save: Picker['save'];
}) {
  const [spoilers, reveal] = useState(false);
  const [preview, show] = useState(false);
  const { sheets, start, end, initial, branches, calendar } = atlas.definition;
  const visit = startView(atlas, draft);
  const index = new Map(sheets.map((item) => [item.key, item]));
  const sheet = index.get(visit.sheet);
  const gated = (key: string) => !spoilers && sheetPath(index, key).some(concealed);
  const active = sheet && !gated(sheet.key) && onTimeline(sheetPath(index, sheet.key), visit) ? sheet : null;
  const source = useAtlasSource(active?.source ?? null);
  const map = source.data?.map;
  const bindings = new Map(sheet?.bindings.map((binding) => [binding.marker, binding]));
  const layers = new Map(map?.layers.map((layer) => [layer.key, layer]));
  const markers = map?.markers.flatMap((marker, index) => {
    if (draft.layers && !draft.layers.includes(marker.layer)) return [];
    const binding = bindings.get(marker.key);
    if (binding && !inWindow(binding, visit)) return [];
    const mask = !spoilers && (layers.get(marker.layer)?.spoiler || (binding && concealed(binding)));
    const ordinal = m.atlas_embed_marker_number({ number: index + 1 });
    return [
      {
        key: marker.key,
        label: mask ? ordinal + ' · ' + m.editor_behavior_spoiler() : marker.label?.trim() || ordinal,
      },
    ];
  });
  const view = makeReference(atlas, draft, follow, map);
  const canReveal =
    sheets.some(concealed) || map?.layers.some((layer) => layer.spoiler) || sheet?.bindings.some(concealed);
  return (
    <>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <Options
          label={m.atlas_embed_sheet()}
          value={draft.sheet}
          choices={sheets.map((entry, index) => ({
            key: entry.key,
            label: gated(entry.key) ? m.editor_behavior_spoiler() + ' · ' + (index + 1) : entry.title,
          }))}
          change={(sheet) => {
            reveal(false);
            change({ ...draft, sheet, marker: '', layers: undefined });
          }}
        />
        <label className="grid min-w-0 gap-1 wrap-anywhere">
          {calendar} ({start} – {end})
          <Input
            type="number"
            min={start}
            max={end}
            step={1}
            placeholder={String(initial)}
            value={draft.at}
            onChange={(event) => change({ ...draft, at: event.target.value })}
          />
        </label>
        {branches.length || draft.branch ? (
          <Options
            label={m.atlas_embed_branch()}
            value={draft.branch}
            choices={branches.map((key) => ({ key, label: key }))}
            change={(branch) => change({ ...draft, branch })}
          />
        ) : null}
        {markers ? (
          <Options
            label={m.atlas_embed_marker()}
            value={draft.marker}
            choices={markers}
            change={(marker) => change({ ...draft, marker, sheet: visit.sheet })}
          />
        ) : null}
      </div>
      {canReveal ? (
        <label className="flex min-h-9 items-center gap-2">
          <NativeCheckbox checked={spoilers} onChange={(event) => reveal(event.target.checked)} />
          {m.atlas_embed_reveal()}
        </label>
      ) : null}
      {map ? (
        <fieldset
          className="flex min-w-0 flex-wrap gap-x-4 gap-y-1"
          hidden={map.layers.every((layer) => layer.spoiler)}
        >
          <legend className="font-medium">{m.subject_map_layers()}</legend>
          {map.layers
            .filter((layer) => !layer.spoiler)
            .map((layer) => (
              <label key={layer.key} className="flex min-h-9 min-w-0 items-center gap-2 wrap-anywhere">
                <NativeCheckbox
                  checked={draft.layers?.includes(layer.key) ?? true}
                  onChange={() => change(toggleLayer({ ...draft, sheet: visit.sheet }, map, layer.key))}
                />
                {layer.label}
              </label>
            ))}
        </fieldset>
      ) : active ? (
        <EmbedStatus remote={source} source />
      ) : null}
      <label className="grid min-w-0 gap-1">
        {m.atlas_embed_note()}
        <Textarea
          maxLength={500}
          rows={3}
          value={draft.note}
          onChange={(event) => change({ ...draft, note: event.target.value })}
        />
      </label>
      {!view ? <p role="status">{m.atlas_embed_invalid_view()}</p> : null}
      <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t bg-popover py-2">
        <Button
          type="button"
          variant="ghost"
          className="ui-control"
          onClick={() => {
            reveal(false);
            change({ ...openView({ id: atlas.id }), note: draft.note });
          }}
        >
          {m.book_reader_display_reset()}
        </Button>
        <Dialog open={preview && !!view} onOpenChange={show}>
          <DialogTrigger render={<Button type="button" variant="outline" className="ui-control" disabled={!view} />}>
            {m.editor_preferences_preview()}
          </DialogTrigger>
          <DialogContent className="sm:max-w-4xl">
            <DialogTitle>
              {m.editor_preferences_preview()} · <bdi>{atlas.title}</bdi>
            </DialogTitle>
            {view && <EmbedView atlas={atlas} view={view} editing />}
          </DialogContent>
        </Dialog>
        <Button type="button" className="ui-control" disabled={!view} onClick={() => view && save(view)}>
          {m.editor_apply()}
        </Button>
      </div>
    </>
  );
}

function Configure({ initial, editing, save }: { initial: AtlasReference; editing: boolean; save: Picker['save'] }) {
  const [draft, change] = useState(() => openView(initial));
  const [follow, setFollow] = useState(editing && initial.revision === undefined);
  const [selection, select] = useState<AtlasSelection>(initial);
  const remote = useAtlasDetail(releaseQuery(selection));
  const atlas = remote.data && matchesRelease(selection, remote.data) ? remote.data : null;
  if (!atlas) return <EmbedStatus remote={remote} />;
  return (
    <>
      <h3 dir="auto" className="font-semibold wrap-anywhere">
        {atlas.title}
      </h3>
      <Choice
        label={m.definition_publication_version()}
        options={{
          pin: m.atlas_embed_pin({ revision: initial.revision ?? atlas.revision }),
          follow: m.atlas_embed_follow(),
        }}
        value={follow ? 'follow' : 'pin'}
        onChange={(value) => {
          if ((value === 'follow') === follow) return;
          select(
            value === 'follow' ? { id: atlas.id } : { id: atlas.id, revision: initial.revision ?? atlas.revision },
          );
          setFollow(value === 'follow');
        }}
      />
      <p className="text-sm text-muted-foreground">{m.atlas_embed_disclosure()}</p>
      <ViewFields key={atlas.revision} atlas={atlas} draft={draft} change={change} follow={follow} save={save} />
    </>
  );
}

function PickerSession({ initial, save, cancel, remove, signedIn }: Picker & { signedIn: boolean }) {
  const [view, setView] = useState<AtlasReference | undefined>(initial);
  const [confirm, ask] = useState(false);
  const [error, fail] = useState(false);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) cancel();
      }}
    >
      <DialogContent
        className="max-h-[92dvh] min-w-0 overflow-auto overscroll-contain rounded-2xl p-4 text-sm sm:max-w-3xl sm:p-5"
        onKeyDown={(event) => event.stopPropagation()}
      >
        <DialogTitle className="pe-8">{m.atlas_embed_title()}</DialogTitle>
        <div className="flex flex-wrap items-center gap-2">
          {view && !confirm ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="ui-control-sm"
              onClick={() => {
                setView(undefined);
                fail(false);
              }}
            >
              <ArrowLeft aria-hidden />
              {m.atlas_embed_change()}
            </Button>
          ) : null}
          {remove ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="ui-control-sm ms-auto text-destructive"
              onClick={() => {
                if (!confirm) ask(true);
                else if (!remove()) fail(true);
              }}
            >
              {confirm ? m.atlas_embed_remove() : m.library_remove()}
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="ui-control-sm"
            onClick={confirm ? () => ask(false) : cancel}
          >
            {m.action_cancel()}
          </Button>
        </div>
        {error ? <p role="alert">{m.atlas_embed_changed()}</p> : null}
        <div className={confirm ? 'hidden' : 'grid min-w-0 gap-3'}>
          {view ? (
            <Configure
              initial={view}
              editing={view === initial}
              save={(next) => {
                const applied = save(next);
                fail(!applied);
                return applied;
              }}
            />
          ) : null}
          <Browse active={!view && !confirm} signedIn={signedIn} choose={setView} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function AtlasPicker(props: Picker) {
  const session = useAtlasSession();
  return <PickerSession key={session.identity} signedIn={!!session.reader} {...props} />;
}

import { catalogueWebUrl } from '@rezics/definitions/contract';
import { StatementReferenceGroups } from './statement-reference-groups';
import { pickText } from '@rezics/composition';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { Plus } from 'lucide-react';
import { useContext, useEffect, useId, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { useSession } from '../../session/query';
import { subjectHref, subjectViewHref } from '../../subject/subject-href';
import { OverviewContext } from '../pages/overview-context';
import { OverviewHeading } from '../pages/overview-section';
import type { WorkConnectionsProps } from '../pages/semantic-render-port';
import { fieldLabel, isRecord, pageText, spoilerLevel, type Snak } from '../pages/reading-values';
import { SpoilerBlur } from '../pages/values';
import { useSubjectRelationWindow, type RelationReview } from '../pages/subject-relation-window';
import { connectionReturn, type ConnectionRead } from '../pages/subject-connections-window';
import {
  connectionReturnWindow,
  connectionWindowFragment,
  subjectReadingOrigin,
  subjectVisitReturn,
  withSubjectVisitReturn,
  type ConnectionReturnWindow,
} from '../pages/subject-visit-navigation';
import { candidateContext } from './candidate-context';
import { childCreateHref } from './child-create';
import { workLists, type WorkList } from './work-lists';
import { workOccurrences, type WorkOccurrence } from './work-connection-model';
import { MusicCueList, sceneFragment, sceneUses } from './music-scenes';
import { recordingType } from './contract/media-types';
import { useCueSheet, cueFragment, type CuePoint } from './music-sheet';
import { CueSheet, KeepCue } from './music-sheet-view';
import { MusicCue } from './music-cue';
import { workRoles } from './work-roles';

type Props = WorkConnectionsProps & { read?: ConnectionRead };
const link =
  'ui-touch-target inline-flex items-center gap-1.5 text-destination hover:underline focus-visible:underline';

function address(props: Props, id: string, label: string) {
  const href = subjectHref({ id, label }, props.locale).href;
  const query: Record<string, string> | undefined = props.realm
    ? { realm: props.realm }
    : props.context !== candidateContext
      ? { context: props.context }
      : undefined;
  return query ? href + '?' + new URLSearchParams(query) : href;
}

function Occurrence({
  row,
  origin,
  profile,
  selected,
  keep,
  inSheet,
}: {
  row: WorkOccurrence;
  origin: string;
  profile: Props;
  selected?: boolean;
  inSheet?: boolean;
  keep?: { sheet: ReturnType<typeof useCueSheet>; point: CuePoint; read: RelationReview } | undefined;
}) {
  const { locale, release, spoiler = 0 } = profile;
  const o = { locale: locale as never };
  const internal = (id: string, title: string) => (
    <a className={link} href={withSubjectVisitReturn(address(profile, id, title), origin, locale)}>
      {title}
    </a>
  );
  const note = ({ property, value }: Snak, index: number) => {
    if (value.type !== 'value' || property.id === 'rezics:spoilerLevel') return null;
    const raw = value.content;
    const key = property.id + index;
    if (property.data_type === 'wikibase-item') {
      if (typeof raw !== 'string') return null;
      const item = row.related[raw];
      if (!isRecord(item) || item.id !== raw || !isRecord(item.label) || typeof item.label.value !== 'string')
        return null;
      return (
        <a
          className={link}
          key={key}
          href={withSubjectVisitReturn(address(profile, raw, item.label.value), origin, locale)}
        >
          {item.label.value}
        </a>
      );
    }
    const valueText = isRecord(raw) ? raw.text : raw;
    if (typeof valueText !== 'string') return null;
    const name = pickText(release?.properties[property.id]?.labels ?? {}, locale).text;
    if (property.id === 'schema:position')
      return (
        <span className="font-medium tabular-nums" key={key}>
          #{valueText}
        </span>
      );
    const role = workRoles(property.id, locale)?.find((r) => r.value === valueText);
    return <span key={key}>{role?.label ?? [name, valueText].filter(Boolean).join(' · ')}</span>;
  };
  const title = row.title || m.subject_value_unlabelled({}, o);
  const description = useId();
  const cue = row.statement.property.id === 'rezics:usesMusic';
  const placement =
    row.statement.property.id === 'rezics:galleryVideo' && row.holder === row.id && row.holder !== profile.id;
  const trace = cue && row.holder !== profile.id && profile.type === recordingType;
  const destinationHref = placement
    ? subjectViewHref(
        { id: row.id, label: row.title },
        locale,
        'gallery',
        profile.realm ? '?realm=' + encodeURIComponent(profile.realm) : '',
      ) +
      '#media-' +
      row.statement.id
    : address(profile, row.id, row.title) + (trace ? sceneFragment : '');
  const destination = (
    <a
      href={withSubjectVisitReturn(destinationHref, origin, locale)}
      aria-current={selected ? 'location' : undefined}
      aria-describedby={cue ? description + ' ' + description + '-kind' : undefined}
      lang={row.language}
      data-work-holder={row.holder}
      data-work-id={row.statement.id}
      className={link + ' font-medium'}
    >
      {title}
    </a>
  );
  const content = (
    <>
      {cue ? (
        <MusicCue
          row={row}
          profile={profile}
          description={description}
          title={destination}
          selected={!!selected}
          note={note}
        />
      ) : (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 wrap-anywhere">
          {destination}
          <span className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
            {row.statement.qualifiers.map(note)}
          </span>
        </div>
      )}
      <div className={keep ? 'grid min-w-0 gap-1' : undefined}>
        {keep && <KeepCue {...keep} locale={locale} description={description} />}
        {row.statement.references.length > 0 && (
          <details className={cue ? 'min-w-0 text-sm sm:ms-32' : 'min-w-0 text-sm'}>
            <NativeDisclosureSummary
              className={
                cue ? 'ui-touch-target cursor-pointer text-muted-foreground' : 'cursor-pointer text-muted-foreground'
              }
            >
              {m.correction_references({}, o)}
            </NativeDisclosureSummary>
            <StatementReferenceGroups
              references={row.statement.references}
              locale={locale}
              showPropertyIds={false}
              label={(key) => pickText(release?.properties[key]?.labels ?? {}, locale)}
              value={({ property, value }) => {
                const raw = value.type === 'value' ? value.content : undefined;
                if (property.data_type === 'wikibase-item' && typeof raw === 'string') {
                  if (raw === profile.id) return profile.label || m.subject_value_unlabelled({}, o);
                  if (raw === row.id) return internal(raw, title);
                  const source = row.related[raw];
                  return isRecord(source) &&
                    source.id === raw &&
                    isRecord(source.label) &&
                    typeof source.label.value === 'string'
                    ? internal(raw, source.label.value)
                    : m.subject_value_unlabelled({}, o);
                }
                if (property.data_type === 'url') {
                  const url = catalogueWebUrl(raw);
                  return url ? (
                    <a className={link} href={url.href} rel="noreferrer" target="_blank">
                      {url.hostname}
                    </a>
                  ) : (
                    m.subject_value_unlabelled({}, o)
                  );
                }
                return typeof raw === 'string'
                  ? raw
                  : isRecord(raw) && typeof raw.text === 'string'
                    ? raw.text
                    : m.subject_value_unlabelled({}, o);
              }}
            />
          </details>
        )}
      </div>
    </>
  );
  const Container = inSheet ? 'div' : 'li';
  return (
    <Container className="min-w-0 py-1">
      {spoilerLevel(row.statement) > spoiler ? (
        <SpoilerBlur
          defer
          resetKey={spoiler}
          label={m.subject_spoiler_show({}, o)}
          hideLabel={m.subject_spoiler_hide({}, o)}
        >
          {content}
        </SpoilerBlur>
      ) : (
        content
      )}
    </Container>
  );
}

type Scope = Props & {
  scenes?: boolean;
  choices: WorkList[];
  viewer?: string | undefined;
  resume?: ConnectionReturnWindow | undefined;
};
function Reading(props: Scope) {
  const { id, locale, context, realm, viewer, digest, label, choices, only, resume } = props;
  const o = { locale: locale as never };
  const [selected, setSelected] = useState(
    () =>
      choices.find((c) => c.key === resume?.stream) ??
      choices.find((c) => !c.inbound && props.populated?.includes(c.property)) ??
      choices[0]!,
  );
  const {
    visit,
    snapshot,
    current: here,
    page,
    failure: failed,
    recheck,
  } = useSubjectRelationWindow(() => ({
    address: {
      id,
      locale,
      context,
      realm,
      viewer,
      release: digest,
      only: 'relations',
      selection: {
        relations: {
          stream: selected.key,
          ...(resume?.cursor ? { cursor: resume.cursor } : {}),
          ...(resume?.reading ? { reading: resume.reading } : {}),
        },
      },
    },
    read: props.read,
    resume:
      resume?.history && resume.index !== undefined
        ? { group: 'relations', stream: resume.stream, history: resume.history, index: resume.index }
        : undefined,
  }));
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    void visit.load();
    return () => {
      mounted.current = false;
      queueMicrotask(() => {
        if (!mounted.current) visit.retire();
      });
    };
  }, [visit]);
  const busy = snapshot.pending.size > 0 || (!snapshot.failure && !snapshot.visit);
  const [retiredReading, retireReading] = useState<string>();
  const retired = !!here?.reading && here.reading === retiredReading;
  const rows = !retired && here?.stream.key === selected.key ? workOccurrences(id, here) : undefined;
  const region = useRef<HTMLDivElement>(null);
  const restore = useRef(resume);
  const retry = useRef<HTMLButtonElement>(null);
  const cue = selected.property === 'rezics:usesMusic' && (!selected.inbound || props.scenes);
  const sheet = useCueSheet(props, !!cue);
  const changed = retired || failed === 409 || failed === 400;
  const retryable = cue && !changed && !!page?.failed;
  const failedMove = retired && sheet.notice === 'failed';
  const restart = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!failedMove) return;
    restart.current?.focus({ preventScroll: true });
    restart.current?.scrollIntoView({ block: 'center' });
  }, [failedMove]);
  useEffect(() => {
    const target = restore.current;
    if (busy || !target || !region.current) return;
    if (retryable) {
      retry.current?.focus({ preventScroll: true });
      retry.current?.scrollIntoView({ block: 'center' });
      return;
    }
    restore.current = undefined;
    const row =
      target.reading === here?.reading && target.focus
        ? region.current.querySelector<HTMLElement>(
            `[data-work-holder="${target.holder}"][data-work-id="${target.focus}"]`,
          )
        : null;
    const match =
      !target.reading && cue
        ? region.current.querySelector<HTMLElement>('[aria-current="location"], [data-slot="missing-cue"]')
        : null;
    const focus = row ?? match ?? region.current;
    focus.focus({ preventScroll: true });
    focus.scrollIntoView({ block: focus === region.current ? 'start' : 'center' });
  }, [busy, cue, here, retryable]);
  const body = here?.section.ok ? here.section.body : undefined;
  const catchingUp = isRecord(body?.freshness) && body.freshness.caught_up === false;
  const cursor = page?.history[page.index]?.cursor;
  // A new disclosure decision also applies to the same visible window behind the sheet.
  const review: RelationReview = async (address, signal) => {
    const request = address.selection?.relations;
    const read = props.read ?? recheck;
    if (!here?.reading || address.id !== id || request?.stream !== here.stream.key || request.cursor !== cursor)
      return read(address, signal);
    let current: string | undefined;
    try {
      const result = await read(address, signal);
      const window = result.ok && result.id === id && result.sections.relations;
      if (window && window.section.ok) current = window.reading;
      return result;
    } finally {
      if (!signal.aborted && visit.snapshot().visit?.sections.relations === here)
        retireReading(current === here.reading ? undefined : here.reading);
    }
  };
  function keep(row: WorkOccurrence) {
    if (!here?.reading || catchingUp || spoilerLevel(row.statement) > (props.spoiler ?? 0)) return;
    const point = {
      holder: row.holder,
      statement: row.statement.id,
      inbound: selected.inbound,
      target: selected.inbound ? id : row.id,
      reading: here.reading,
      page: page?.page ?? 1,
      ...(cursor && { cursor }),
    };
    if (rows?.filter((other) => other.holder === row.holder && other.statement.id === row.statement.id).length !== 1)
      return;
    if (cueFragment(point) !== '#connections') return { sheet, point, read: review };
  }
  // Only omit an exhausted first window. Empty intermediate windows still own their navigation.
  if (
    props.preview &&
    !(cue && sheet.points.length) &&
    !resume &&
    !busy &&
    rows?.length === 0 &&
    body?.next === null &&
    !catchingUp &&
    !page?.index &&
    !page?.history[0]?.cursor
  )
    return null;
  const edit = !props.preview && context === candidateContext && !realm;
  const href = edit
    ? selected.inbound
      ? selected.child
        ? childCreateHref({ locale, parent: id, property: selected.property, type: selected.child })
        : undefined
      : subjectViewHref(
          { id, label: label ?? '' },
          locale,
          'relation-edit',
          new URLSearchParams({ property: selected.property }).toString(),
        )
    : undefined;
  let heading = props.scenes ? m.music_cue_scenes({}, o) : selected.label;
  if (
    only === 'rezics:gamePart' &&
    rows?.length &&
    rows.every(
      (row) =>
        spoilerLevel(row.statement) <= (props.spoiler ?? 0) &&
        (row.type === 'rezics:GameQuest' || row.type === 'rezics:GameLevel'),
    )
  ) {
    heading = rows.every((row) => row.type === 'rezics:GameQuest')
      ? m.game_quests({}, o)
      : rows.every((row) => row.type === 'rezics:GameLevel')
        ? m.game_levels({}, o)
        : m.game_quests_and_levels({}, o);
  }
  const order = props.release?.properties[selected.property]?.relation;
  const correction =
    edit && !selected.inbound && order?.order === 'position' && order.slotKey === 'wdt:P642' && rows?.length
      ? subjectViewHref(
          { id, label: label ?? '' },
          locale,
          'work-parts',
          new URLSearchParams({ stream: 'forward:' + selected.property }).toString(),
        )
      : undefined;
  const base = address(props, id, label ?? '');
  const pin = props.currentHref?.includes('#video?')
    ? subjectReadingOrigin(props.currentHref, base, locale)
    : undefined;
  const origin = (row: WorkOccurrence) => {
    // A reader following a credit from an exact video passage should land back on that passage.
    if (pin?.includes('#video?')) return pin;
    const point = here && connectionReturn(here, page, row.statement.id, row.holder);
    const current =
      typeof window !== 'undefined' && window.location.pathname.includes('/subjects/' + id + '/')
        ? window.location.pathname + window.location.search
        : base;
    const source = new URL(props.currentHref || current, 'https://rezics.invalid');
    const fragment = connectionWindowFragment(point ?? { stream: selected.key }).replace(
      '#connections?',
      '#work-parts?',
    );
    if (props.scenes) {
      const nested = subjectVisitReturn(source.pathname + source.search + fragment, locale);
      if (nested) return nested;
    }
    source.searchParams.delete('via');
    return subjectVisitReturn(source.pathname + source.search + fragment, locale) ?? base + fragment;
  };
  return (
    <div
      className="min-w-0 space-y-2 scroll-mt-32"
      data-slot={props.scenes ? 'recording-scenes' : undefined}
      ref={region}
      tabIndex={-1}
      aria-busy={busy}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        {props.scenes || props.preview ? (
          <OverviewHeading headingId={props.scenes ? 'recording-scenes' : 'work-parts'} title={heading} />
        ) : only || choices.length === 1 ? (
          <h3 className="font-semibold">{heading}</h3>
        ) : (
          <Select
            value={selected.key}
            items={choices.map((c) => ({ value: c.key, label: c.label }))}
            disabled={busy}
            onValueChange={(key) => {
              const next = choices.find((c) => c.key === key);
              if (next && key !== selected.key) {
                sheet.reset();
                setSelected(next);
                void visit.load('relations', { stream: next.key });
              }
            }}
          >
            <SelectTrigger className="max-w-full" aria-label={m.subject_connections_relation({}, o)}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {choices.map((c) => (
                  <SelectItem key={c.key} value={c.key}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        )}
        {cue && (
          <CueSheet
            scope={props}
            sheet={sheet}
            read={review}
            render={({ row, source }, point) => {
              const labels = props.release?.types[source.type]?.labels;
              const kind = labels && fieldLabel(pageText(labels, locale), locale);
              const origin = address(props, source.id, source.label) + cueFragment(point);
              return (
                <>
                  <div className="flex flex-wrap items-center gap-x-3 text-sm">
                    <a className={link} href={origin}>
                      {source.label || m.subject_value_unlabelled({}, o)}
                    </a>
                    {kind && (
                      <span className="text-muted-foreground" lang={kind.lang ?? undefined}>
                        {kind.text}
                      </span>
                    )}
                  </div>
                  <Occurrence inSheet row={row} profile={{ ...props, ...source }} origin={origin} />
                </>
              );
            }}
          />
        )}
        {href && (
          <a className={link + ' text-sm font-medium'} href={href}>
            <Plus className="size-4" aria-hidden />
            {selected.inbound ? m.catalogue_part_create({}, o) : m.work_parts_link({}, o)}
          </a>
        )}
      </div>
      {busy ? (
        <p role="status">{m.subject_relation_loading({}, o)}</p>
      ) : rows && cue ? (
        <>
          <MusicCueList
            profile={props}
            rows={rows}
            page={page}
            next={typeof body?.next === 'string' ? body.next : undefined}
            visit={visit}
            label={heading}
            inbound={selected.inbound}
            returning={!!resume?.focus && resume.reading === here?.reading}
            onMove={() => {
              sheet.reset();
              restore.current = { stream: selected.key };
            }}
            render={(row, selected) => (
              <Occurrence
                key={row.holder + row.statement.id}
                row={row}
                origin={origin(row)}
                profile={props}
                keep={keep(row)}
                selected={selected}
              />
            )}
          />
          {catchingUp && <p role="status">{m.work_parts_pending({}, o)}</p>}
          {correction && (
            <a className={link + ' text-sm'} href={correction}>
              {m.work_parts_title({}, o)}
            </a>
          )}
        </>
      ) : rows ? (
        <>
          {rows.length ? (
            <ol className="divide-y divide-border">
              {rows.map((row) => (
                <Occurrence key={row.holder + row.statement.id} row={row} origin={origin(row)} profile={props} />
              ))}
            </ol>
          ) : (
            <p className="py-1 text-sm text-muted-foreground" role="status">
              {m.subject_relation_empty_page({}, o)}
            </p>
          )}
          {catchingUp ? <p role="status">{m.subject_connections_truncated({}, o)}</p> : null}
          <div className="flex flex-wrap gap-2">
            {correction && (
              <a className={link + ' text-sm'} href={correction}>
                {m.work_parts_title({}, o)}
              </a>
            )}
            {page && page.index > 0 ? (
              <Button variant="outline" onClick={() => void visit.previous('relations')}>
                {m.subject_connections_previous({}, o)}
              </Button>
            ) : page?.history[0]?.cursor ? (
              <Button variant="outline" onClick={() => void visit.restartGroup('relations')}>
                {m.subject_relation_restart({}, o)}
              </Button>
            ) : null}
            {typeof body?.next === 'string' && (
              <Button variant="outline" onClick={() => void visit.next('relations')}>
                {m.subject_connections_next({}, o)}
              </Button>
            )}
          </div>
        </>
      ) : (
        <div role="alert" className="space-y-2">
          {!failedMove && (
            <p>{cue && changed ? m.subject_relation_changed({}, o) : m.subject_relation_unavailable({}, o)}</p>
          )}
          <div className="flex flex-wrap gap-2">
            {retryable && (
              <Button
                ref={retry}
                className="ui-control"
                variant="outline"
                onClick={() => void visit.retry('relations')}
              >
                {m.subject_section_retry({}, o)}
              </Button>
            )}
            <Button
              ref={restart}
              className="ui-control"
              variant="outline"
              onClick={() => {
                sheet.reset();
                if (cue) restore.current = { stream: selected.key };
                retireReading(undefined);
                void visit.load('relations', { stream: selected.key });
              }}
            >
              {m.subject_relation_restart({}, o)}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function workReturn({ id, currentHref, choices }: Scope) {
  if (!currentHref && typeof window === 'undefined') return;
  const { hash, pathname } = currentHref ? new URL(currentHref, 'https://rezics.invalid') : window.location;
  if (!hash.startsWith('#work-parts?') || !pathname.includes('/subjects/' + id + '/')) return;
  const target = connectionReturnWindow(hash.replace('#work-parts?', '#connections?'));
  return target && choices.some((c) => c.key === target.stream) ? target : undefined;
}

function ListRegion(props: Scope) {
  const { locale, choices, only } = props;
  const o = { locale: locale as never };
  const [resume, setResume] = useState(() => (props.currentHref ? workReturn(props) : undefined));
  const [open, setOpen] = useState(
    () =>
      !!props.scenes || !!resume || !!only || choices.some((c) => !c.inbound && props.populated?.includes(c.property)),
  );
  useEffect(() => {
    const restore = () => {
      const target = workReturn(props);
      if (target) {
        setResume(target);
        setOpen(true);
      }
    };
    restore();
    if (props.currentHref) return;
    window.addEventListener('hashchange', restore);
    return () => window.removeEventListener('hashchange', restore);
  }, [props.id, choices, props.currentHref]);
  const content = open && <Reading key={JSON.stringify(resume)} {...props} resume={resume} />;
  if (props.scenes || only || props.preview) return content;
  return (
    <details
      className="min-w-0 space-y-2 border-y border-border py-2"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <NativeDisclosureSummary className="ui-touch-target cursor-pointer font-semibold">
        {m.work_parts_overview({}, o)}
      </NativeDisclosureSummary>
      {content}
    </details>
  );
}

export function WorkConnections(props: Props) {
  const session = useSession();
  const overview = useContext(OverviewContext);
  if (!props.release) return null;
  const choices = workLists(props.release, props.type, props.locale, props.only);
  if (!choices.length) return null;
  const viewer = session.state === 'signed-in' ? (session.subject ?? undefined) : undefined;
  if (!props.read && session.state === 'unknown') return null;
  if (!props.read && (session.state === 'unavailable' || (session.state === 'signed-in' && !viewer)))
    return <p role="status">{m.subject_relation_unavailable({}, { locale: props.locale as never })}</p>;
  const scenes =
    props.type === recordingType && !props.only && !props.preview
      ? choices.find((c) => c.key === sceneUses)
      : undefined;
  const others = choices.filter((c) => c !== scenes);
  const list = (items: WorkList[], recordingScenes = false) => (
    <ListRegion
      key={JSON.stringify([
        recordingScenes,
        props.id,
        props.context,
        props.realm,
        props.locale,
        props.digest,
        props.only,
        props.preview,
        props.spoiler,
        viewer,
        session.state,
        session.csrfToken,
      ])}
      {...props}
      currentHref={
        props.currentHref ??
        (overview?.subject === props.id &&
        (recordingScenes || overview.currentHref?.includes('#work-parts?') || overview.currentHref?.includes('#video?'))
          ? overview.currentHref
          : undefined)
      }
      choices={items}
      scenes={recordingScenes}
      viewer={viewer}
    />
  );
  return (
    <>
      {scenes && list([scenes], true)}
      {!!others.length && list(others)}
    </>
  );
}

import { chooseSubjects, type Choices, type Selection } from '@rezics/client/subject-choice';
import {
  literalSubjectPlan,
  readSubjectOrder,
  readSubjectPlan,
  sceneConceptIds,
  subjectConstraint,
  subjectPlanTask,
  subjectPrompt,
  subjectRankTask,
  type SubjectChoiceTask,
  type SubjectPlan,
} from '@rezics/operations/subject-choice';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { ArrowLeft, ArrowRight, ListFilter, Search, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ModelExchange } from '../ai/model-exchange';
import { m } from '../paraglide/messages.js';
import { getLocale, locales } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import { ShellPathLink } from '../shell/path-link';
import { PlaybackFields, Tags } from './fields';
import { CatalogueLink, Facts, PlayButton, ReleaseActions } from './release';
import type { MusicAccess } from './transport';

type Request = { selection: Selection; history: string[]; original: string };
type Page = { request: Request; results: Choices };

function Results({ results, access, canSearch }: { results: Choices; access: MusicAccess; canSearch: boolean }) {
  const items = results.hits.flatMap((row) => (row.release ? [row.release] : []));
  return (
    <ol className="divide-y border-y">
      {results.hits.map((hit) => {
        const { release: item, subjectId, title, postId, revisionId } = hit;
        const href = postId && revisionId ? '/posts/' + postId + '/revisions/' + revisionId : undefined;
        return (
          <li key={item?.id ?? subjectId} className="flex min-w-0 gap-3 py-4 sm:gap-5">
            {item && <PlayButton items={items} index={items.indexOf(item)} call={access.music} />}
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 className="text-lg font-semibold leading-snug wrap-anywhere">
                  <CatalogueLink id={subjectId} title={title} label={item?.title ?? title} />
                </h2>
                {item ? <Facts item={item} /> : <span className="text-xs text-muted-foreground">{hit.type}</span>}
              </div>
              {item && (
                <p className="text-sm text-muted-foreground wrap-anywhere">
                  <bdi>{item.attribution}</bdi>
                </p>
              )}
              {hit.excerpt && (
                <p className="text-sm leading-relaxed wrap-anywhere" lang={hit.language}>
                  <bdi>{hit.excerpt}</bdi>
                  {href && (
                    <ShellPathLink
                      className="ms-2 text-primary underline"
                      href={'/' + getLocale() + href}
                      path={href as `/${string}`}
                    >
                      {m.candidate_source()}
                    </ShellPathLink>
                  )}
                </p>
              )}
              {item && <ReleaseActions item={item} access={access} canSearch={canSearch} />}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function ChoicesPage({
  music,
  access,
  canSearch = true,
  advanced = true,
  studio = false,
}: {
  music: boolean;
  access: MusicAccess;
  canSearch?: boolean;
  advanced?: boolean;
  studio?: boolean;
}) {
  const locale = getLocale();
  const [language, setLanguage] = useState<string>(locale);
  const [text, setText] = useState('');
  const [names, setNames] = useState(false);
  const [plan, setPlan] = useState(() => literalSubjectPlan(''));
  const [words, setWords] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [model, setModel] = useState<SubjectChoiceTask>();
  const [result, setResult] = useState<Page>();
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState<Request>();
  const [ordered, setOrdered] = useState<number[]>();
  const generation = useRef(0);
  const heading = useRef<HTMLDivElement>(null);
  const unbound = plan.required.filter((code) => !sceneConceptIds[code]);
  const problem =
    !!plan.unresolved.length ||
    (plan.minBpm !== null && plan.maxBpm !== null && plan.minBpm > plan.maxBpm) ||
    words.trim().split(/\s+/u).length > 24 ||
    words.length > 512;
  const unresolved = problem || !!unbound.length;
  const visible = expanded || unresolved;
  const canSearchNow = music || !!words.trim() || !!plan.required.length || !!plan.preferred.length;
  function edit() {
    generation.current++;
    setBusy(false);
    setRetry(undefined);
    setModel(undefined);
    setResult(undefined);
    setOrdered(undefined);
  }
  function patch(change: Partial<SubjectPlan>) {
    edit();
    setPlan({ ...plan, ...change });
  }
  function install(next: SubjectPlan) {
    edit();
    setPlan(next);
    setWords(next.terms.join(' '));
  }
  function describe(raw: string) {
    setText(raw);
    if ((!music && !names) || !advanced) {
      install({ ...literalSubjectPlan(''), terms: raw.split(/[，,、。?!！？；;\s]+/u).filter(Boolean) });
    } else install(literalSubjectPlan(raw));
  }
  async function load(request: Request, focus = false) {
    const id = ++generation.current;
    setRetry(undefined);
    setBusy(true);
    setModel(undefined);
    try {
      const results = await chooseSubjects(access, request.selection, request.history.at(-1));
      if (generation.current !== id) return;
      setResult({ request, results });
      setOrdered(undefined);
      if (focus)
        requestAnimationFrame(() => {
          if (generation.current === id) heading.current?.focus();
        });
    } catch {
      if (generation.current === id) setRetry(request);
    } finally {
      if (generation.current === id) setBusy(false);
    }
  }
  useEffect(() => {
    if (music)
      void load({
        selection: { scope: 'music', language: locale, plan: literalSubjectPlan('') },
        original: '',
        history: [],
      });
    return () => {
      generation.current++;
    };
  }, [music, locale, access]);
  function submit() {
    if (unresolved || (!music && !words.trim() && !plan.required.length && !plan.preferred.length)) {
      setExpanded(true);
      return;
    }
    const selection: Selection = {
      basic: !advanced,
      scope: music ? 'music' : names ? 'catalogue' : 'about',
      language,
      plan: { ...plan, terms: words.split(/\s+/u).filter(Boolean) },
    };
    void load({ selection, history: [], original: text }, true);
  }
  function accept(raw: string) {
    if (!model) return false;
    if (model.purpose === 'subject_plan') {
      const next = readSubjectPlan(model, raw);
      if (!next) return false;
      install(next);
      setExpanded(true);
      if (
        !music &&
        (next.preferred.length ||
          next.required.length ||
          next.license ||
          next.loop !== null ||
          next.minBpm !== null ||
          next.maxBpm !== null)
      )
        setNames(true);
    } else {
      const order = readSubjectOrder(model, raw);
      if (!order) return false;
      setOrdered((previous) => order.map((i) => previous?.[i] ?? i));
      setModel(undefined);
    }
    return true;
  }
  const { results, request } = result ?? {};
  const shown = ordered && results ? { ...results, hits: ordered.map((i) => results.hits[i]!) } : results;
  const exchange = model && (
    <div className="grid min-w-0 gap-2 border-y py-4">
      <Button type="button" className="justify-self-end" variant="ghost" onClick={() => setModel(undefined)}>
        {m.action_cancel()}
      </Button>
      <ModelExchange
        key={model.ticket}
        task={{ purpose: 'personal', prompt: subjectPrompt(model) }}
        constraint={subjectConstraint(model)}
        accept={accept}
      />
    </div>
  );
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-4xl gap-5 px-1 pt-4 pb-36 wrap-anywhere sm:px-5 sm:pt-8">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <PageHeading>{music ? m.open_music_title() : m.search_about_title()}</PageHeading>
        {studio && (
          <ShellPathLink
            path="/studio/music"
            href={'/' + locale + '/studio/music'}
            className="text-sm font-medium underline"
          >
            {m.library_import_upload()} · {m.studio_music_title()}
          </ShellPathLink>
        )}
      </div>
      {canSearch && (
        <form
          className="grid min-w-0 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <label className="grid gap-2 text-sm font-medium">
            {music ? m.open_music_scene() : m.open_music_terms()}
            <Textarea
              className="min-h-20 resize-y text-base font-normal"
              value={text}
              placeholder={music ? m.open_music_example() : undefined}
              maxLength={1000}
              onChange={(e) => describe(e.target.value)}
            />
          </label>
          <div className="flex flex-wrap items-center gap-1">
            {!unresolved && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-expanded={visible}
                onClick={() => setExpanded(!expanded)}
              >
                <ListFilter />
                {m.collection_filters()}
              </Button>
            )}
            {advanced && (
              <Button
                size="sm"
                type="button"
                variant="ghost"
                disabled={!text.trim() || busy}
                onClick={() => setModel(subjectPlanTask(text, crypto.randomUUID()))}
              >
                <Sparkles />
                {m.open_music_plan()}
              </Button>
            )}
            {!visible && (
              <Button type="submit" className="ms-auto" disabled={busy || !canSearchNow}>
                <Search />
                {m.curation_puck_search()}
              </Button>
            )}
          </div>
          {visible && (
            <div className="grid min-w-0 gap-4 border-t py-3">
              <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(10rem,auto)] sm:items-start">
                <label className="grid gap-2 text-sm font-medium">
                  {m.open_music_terms()}
                  <Textarea
                    className="min-h-14 font-normal"
                    value={words}
                    maxLength={512}
                    onChange={(e) => {
                      edit();
                      setWords(e.target.value);
                    }}
                  />
                </label>
                <ChoiceField
                  label={m.catalogue_file_language()}
                  value={language}
                  items={locales.map((value) => ({
                    value,
                    label: new Intl.DisplayNames(locale, { type: 'language' }).of(value) ?? value,
                  }))}
                  onValueChange={(v) => {
                    edit();
                    setLanguage(v);
                  }}
                />
              </div>
              {!music && (
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={names}
                    onChange={(e) => {
                      setNames(e.target.checked);
                      install({ ...literalSubjectPlan(''), terms: words.split(/\s+/).filter(Boolean) });
                    }}
                  />
                  {m.open_music_names()}
                </label>
              )}
              {advanced && (music || names) && (
                <>
                  <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                    {(plan.required.length > 0 || Object.keys(sceneConceptIds).length > 0) && (
                      <div className="grid min-w-0 content-start gap-2">
                        <Tags
                          title={m.open_music_require()}
                          codes={plan.required}
                          exclude={plan.preferred}
                          strict
                          change={(required) => patch({ required })}
                        />
                        {unbound.length > 0 && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-auto min-h-10 whitespace-normal"
                            onClick={() => {
                              const preferred = [...new Set([...plan.preferred, ...unbound])];
                              patch({ required: plan.required.filter((c) => sceneConceptIds[c]), preferred });
                              setExpanded(true);
                            }}
                          >
                            {m.open_music_soften()}
                          </Button>
                        )}
                      </div>
                    )}
                    <Tags
                      title={m.open_music_prefer()}
                      codes={plan.preferred}
                      exclude={plan.required}
                      change={(preferred) => patch({ preferred })}
                    />
                  </div>
                  {(music || plan.minBpm !== null || plan.maxBpm !== null || plan.license || plan.loop !== null) && (
                    <PlaybackFields plan={plan} patch={patch} />
                  )}
                </>
              )}
              {problem && (
                <div className="text-sm" role="alert">
                  {m.open_music_missing()}
                  {plan.unresolved.map((v) => (
                    <div key={v}>
                      {v}{' '}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => patch({ unresolved: plan.unresolved.filter((s) => v !== s) })}
                      >
                        {m.condition_remove()}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex justify-between gap-2">
                <Button
                  variant="ghost"
                  type="button"
                  onClick={() => {
                    describe('');
                    setLanguage(locale);
                    setExpanded(false);
                  }}
                >
                  {m.open_music_reset()}
                </Button>
                <Button type="submit" disabled={busy || unresolved || !canSearchNow}>
                  {m.curation_puck_search()}
                </Button>
              </div>
            </div>
          )}
        </form>
      )}
      {model?.purpose === 'subject_plan' && exchange}
      <div ref={heading} tabIndex={-1} className="grid min-w-0 gap-3 outline-none">
        {busy && <p role="status">{m.candidate_loading()}</p>}
        {retry && (
          <p role="alert">
            {m.open_music_failed()}{' '}
            <Button variant="outline" onClick={() => void load(retry, true)}>
              {m.guide_retry()}
            </Button>
          </p>
        )}
        {shown && request && (
          <>
            {shown.hits.length > 1 && request.original.trim() && (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setModel(subjectRankTask(request.original, crypto.randomUUID(), shown.hits))}
                >
                  <Sparkles />
                  {m.open_music_rank()}
                </Button>
                {ordered && (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setOrdered(undefined);
                      setModel(undefined);
                    }}
                  >
                    {m.open_music_reset()}
                  </Button>
                )}
              </div>
            )}
            {model?.purpose === 'subject_rank' && exchange}
            {shown.hits.length ? (
              <Results results={shown} access={access} canSearch={canSearch} />
            ) : (
              <p role="status">{m.open_music_empty()}</p>
            )}
            {(request.history.length > 0 || shown.nextCursor) && (
              <div className="flex items-center justify-between">
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy || !request.history.length}
                  onClick={() => void load({ ...request, history: request.history.slice(0, -1) }, true)}
                >
                  <ArrowLeft />
                  {m.board_directory_previous()}
                </Button>
                <span>{request.history.length + 1}</span>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy || !shown.nextCursor}
                  onClick={() => void load({ ...request, history: [...request.history, shown.nextCursor!] }, true)}
                >
                  {m.board_directory_next()}
                  <ArrowRight />
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

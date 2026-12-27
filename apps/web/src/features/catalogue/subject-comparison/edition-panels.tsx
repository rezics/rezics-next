import { useVisitedTabs } from '@rezics/ui/hooks/use-visited-tabs';
import { Button } from '@rezics/ui/shadcn/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { useRouter } from '@tanstack/react-router';
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import type { ChapterPlacement } from '../../../books/reader/catalogue-chapters';
import { m } from '../../../paraglide/messages.js';
import { ResourceIdentifier } from '../../../resource-identifier';
import { browserSessionOwner } from '../../../session/browser-state';
import { restoreHistoryReturnFocus } from '../../../shell/history-return-focus';
import type { EditionVisit } from '../literary-reader/edition-chapters';
import { requirementFields } from './address';
import type { Presentation } from './presentation';

const Chapters = lazy(async () => ({ default: (await import('../literary-reader/edition-chapters')).EditionChapters }));

/** Keep the independent directory out of the public fact export and its share address. */
type PanelsProps = { presentation: Presentation; actions: ReactNode; children: ReactNode };

export function ComparisonPanels(props: PanelsProps) {
  if (!props.presentation.records.every((record) => record.edition)) return props.children;
  return <EditionPanels key={props.presentation.records.map((r) => r.id).join('.')} {...props} />;
}

function EditionPanels({ presentation, actions, children }: PanelsProps) {
  const { records, title, peers, locale, context, explanation } = presentation;
  const o = { locale: locale as never };
  const router = useRouter({ warn: false });
  const root = useRef<HTMLDivElement>(null);
  const [view, setView] = useState('details');
  const [visit, setVisit] = useState<EditionVisit>();
  const [sources, setSources] = useState(false);
  const visited = useVisitedTabs(view);
  const owner = JSON.stringify([
    'comparison-chapters',
    context,
    locale,
    browserSessionOwner.getSnapshot().revision,
    ...records.map(({ id, edition }) => [id, edition?.release]),
  ]);
  useEffect(() => {
    if (!root.current || !router) return;
    restoreHistoryReturnFocus(router, 'book-directory', root.current, owner, (key) => {
      const previous = JSON.parse(key) as EditionVisit;
      setVisit(previous);
      setSources(!!previous.source || !!previous.sources);
      setView('chapters');
      return undefined;
    });
  }, [router, owner]);

  const columns = records.map((record) => {
    const { id, facts } = record;
    const name = title(record);
    const ids = peers.get(id);
    const label = ids ? name + ' · ' + id : name;
    const placements = new Map(facts.filter((f) => f.property === 'rezics:chapter').map((f) => [f.statement, f]));
    const source = (row: ChapterPlacement) => {
      const fact = placements.get(row.statement);
      return fact?.value.target === row.id ? explanation(record, fact).href : undefined;
    };
    return {
      id,
      book: record.edition?.chapters ? { id, context, locale, label, spoiler: 0 as const } : undefined,
      heading: (
        <div className="space-y-1 pb-1">
          <bdi lang={record.title.lang} className="font-semibold">
            {name}
          </bdi>
          {ids && (
            <ResourceIdentifier label={m.draft_preview_subject_id({}, o)} locale={locale} value={id} peers={ids} />
          )}
          {([requirementFields.language, requirementFields.translator] as const).map((property) => {
            const matches = facts.filter((f) => f.property === property);
            const first = matches[0];
            if (!first) return null;
            return (
              <p key={property} className="flex flex-wrap items-baseline gap-x-2 text-sm font-normal">
                <span lang={first.label.lang} className="text-muted-foreground">
                  {first.label.text}
                </span>
                {matches.map(({ statement, value }) => (
                  <bdi key={statement} lang={value.lang} className="max-w-full">
                    {value.text}
                  </bdi>
                ))}
              </p>
            );
          })}
        </div>
      ),
      status: null,
      source: sources ? source : undefined,
      hasSources: record.edition?.chapters && placements.size > 0,
    };
  });
  return (
    <Tabs
      ref={root}
      value={view}
      onValueChange={(value) => {
        if (value === 'details' || value === 'chapters') setView(value);
      }}
      className="min-w-0 gap-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TabsList aria-label={m.subject_compare_title({}, o)} className="group-data-horizontal/tabs:h-auto">
          <TabsTrigger className="ui-control-sm flex-none px-2" value="details">
            {m.subject_details({}, o)}
          </TabsTrigger>
          <TabsTrigger className="ui-control-sm flex-none px-2" value="chapters">
            {m.book_contents_chapters({}, o)}
          </TabsTrigger>
        </TabsList>
        {view === 'details' ? (
          <div className="flex flex-wrap gap-2">{actions}</div>
        ) : (
          columns.some((c) => c.hasSources) && (
            <Button
              type="button"
              variant="outline"
              className="ui-control-sm"
              aria-expanded={sources}
              onClick={() => setSources(!sources)}
            >
              {sources ? m.screen_episode_reader_hide_evidence({}, o) : m.screen_episode_reader_inspect({}, o)}
            </Button>
          )
        )}
      </div>
      <TabsContent className="min-w-0 space-y-4 text-base" value="details" keepMounted>
        {children}
      </TabsContent>
      <TabsContent className="min-w-0 text-base" value="chapters" keepMounted={visited.includes('chapters')}>
        <Suspense fallback={<p role="status">{m.discovery_loading({}, o)}</p>}>
          <Chapters
            key={owner}
            publicCatalogue
            columns={columns}
            owner={owner}
            viewer={null}
            instance={owner}
            visit={visit}
            locale={locale}
          />
        </Suspense>
      </TabsContent>
    </Tabs>
  );
}

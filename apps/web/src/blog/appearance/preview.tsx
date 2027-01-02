import { useEffect, useRef, useState } from 'react';
import { Monitor, Smartphone } from 'lucide-react';
import type { PublishedArticle, PublisherPage } from '@rezics/blog';
import { BlogView, type BlogViewProps } from '@rezics/blog-theme';
import '@rezics/blog-theme/styles.css';
import type { BlogClient } from '@rezics/client/blog';
import { fromPlainText } from '@rezics/document';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { BlogNavigation } from '../reader/navigation';
import { SearchControls } from '../reader/search';
import { useDeskPager, useDeskRead, useDeskWindow } from '../admin/operations';

function specimen(page: PublisherPage): PublishedArticle[] {
  const first = m.blog_appearance_first();
  const second = m.blog_appearance_second();
  return [m.blog_appearance_title_first(), m.blog_appearance_title_second()].map((title, i) => {
    const date = i ? '2026-04-16T12:00:00Z' : '2026-04-23T12:00:00Z';
    const id = 'preview-' + i;
    return {
      pageId: page.id,
      language: page.language,
      kind: 'article',
      visibility: 'public',
      articleId: id,
      authorId: id,
      revisionId: id,
      slug: id,
      title,
      summary: i ? second : first,
      body: fromPlainText(i ? first : second),
      publishedAt: date,
      updatedAt: date,
      filing: { policyRevision: page.classification.revision, choices: [] },
      subjectIds: [],
      commentsEnabled: false,
      licence: '',
    };
  });
}

type PreviewProps = { client: BlogClient; page: PublisherPage };

function Canvas({ page, view }: Pick<BlogViewProps, 'page' | 'view'>) {
  const locale = getLocale();
  return (
    <div inert>
      <BlogView
        page={page}
        locale={locale}
        homeHref="#"
        entryHref={() => '#'}
        optionHref={() => '#'}
        navigation={
          <BlogNavigation
            page={page}
            visit={page.blogEnabled ? 'blog' : 'page'}
            locale={locale}
            article={view.kind === 'article'}
          />
        }
        view={
          view.kind === 'home'
            ? { ...view, controls: <SearchControls policy={page.classification} search={{}} listing={() => '#'} /> }
            : view
        }
      />
    </div>
  );
}

function ArticlePreview({ client, page, slug }: PreviewProps & { slug: string }) {
  const { data, notice } = useDeskRead(client, { op: 'entry', pageId: page.id, slug });
  return data ? <Canvas page={page} view={{ kind: 'article', article: data.article }} /> : notice;
}

export function ThemePreview({ client, page }: PreviewProps) {
  const [view, setView] = useState<'home' | 'article'>('home');
  const [width, setWidth] = useState<'fit' | 'phone' | 'wide'>('fit');
  const frame = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const pager = useDeskPager(m.blog_appearance_preview());
  const { data, notice } = useDeskWindow(
    client,
    { op: 'entries', pageId: page.id, kind: 'article', limit: '4', ...pager.query },
    pager,
  );
  // The full desktop layout needs more space than a docked preview can provide.
  useEffect(() => {
    if (width !== 'wide' || !frame.current) return;
    const observer = new ResizeObserver(([box]) => {
      if (box?.contentRect.width) setScale(Math.min(1, box.contentRect.width / 1024));
    });
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, [width, view, data]);

  const sample = data?.items.length === 0 ? specimen(page) : undefined;
  return (
    <section className="grid min-w-0 content-start gap-3" aria-label={m.blog_appearance_preview()}>
      <div className="flex min-w-0 items-center gap-2">
        <span className="hidden text-sm font-medium @3xl/appearance:inline">{m.blog_appearance_preview()}</span>
        <div className="me-auto w-48 min-w-0">
          <ChoiceField<'home' | 'article'>
            aria-label={m.blog_appearance_preview()}
            value={view}
            onValueChange={setView}
            items={[
              { value: 'home', label: m.nav_home() },
              { value: 'article', label: m.blog_appearance_article() },
            ]}
          />
        </div>
        {(
          [
            ['wide', Monitor, m.book_reader_display_wide()],
            ['phone', Smartphone, m.blog_appearance_phone()],
          ] as const
        ).map(([mode, Icon, label]) => (
          <Button
            key={mode}
            type="button"
            variant={width === mode ? 'secondary' : 'outline'}
            size="icon-lg"
            className="ui-touch-target"
            title={label}
            aria-label={m.blog_appearance_preview() + ' · ' + label}
            aria-pressed={width === mode}
            onClick={() => setWidth(width === mode ? 'fit' : mode)}
          >
            <Icon aria-hidden />
          </Button>
        ))}
      </div>
      {sample &&
        (data?.next ? (
          <div ref={pager.top} tabIndex={-1}>
            <p className="text-sm text-muted-foreground">{m.blog_admin_sparse()}</p>
            {pager.controls(data.next)}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{m.blog_appearance_specimen()}</p>
        ))}
      {!data ? (
        notice
      ) : (
        <div
          ref={frame}
          key={view}
          className={
            'mx-auto max-h-[72dvh] min-h-48 w-full overflow-auto rounded-lg border ' +
            (width === 'phone' ? 'max-w-[390px]' : '')
          }
          tabIndex={0}
          role="region"
          aria-label={view === 'home' ? m.nav_home() : m.blog_appearance_article()}
        >
          <div style={width === 'wide' ? { zoom: scale } : undefined}>
            {view === 'home' ? (
              <Canvas page={page} view={{ kind: 'home', items: sample ?? data.items }} />
            ) : sample ? (
              <Canvas page={page} view={{ kind: 'article', article: sample[0]! }} />
            ) : (
              <ArticlePreview client={client} page={page} slug={data.items[0]!.slug} />
            )}
          </div>
        </div>
      )}
    </section>
  );
}

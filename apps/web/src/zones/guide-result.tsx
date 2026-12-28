import { ChoiceField } from '@rezics/ui/choice-field';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { CopyLink } from '../media/copy-link';
import { m } from '../paraglide/messages.js';
import { guideExcerpt, type GuideMatch } from './guide-search';

function label({ location }: GuideMatch['blocks'][number]) {
  if (location === 'page') return m.zone_editor_page_title();
  if (location === 'path') return m.zone_editor_route();
  if (location === 'heading') return m.zone_links_location();
  return m.zone_hits_paragraph({ number: location });
}

export function GuideResult({ result, locale }: { result: GuideMatch; locale: string }) {
  const { entry, blocks, count } = result;
  const { href, page, heading, route, paragraphs } = entry;
  const title = heading ?? page;
  const [position, choose] = useState(0);
  const { block, lang, lead, before, hit, after } = guideExcerpt(result, position, locale);
  const place = m.editor_workbench_match_count({ current: String(position + 1), total: String(count) });
  const marked = (
    <>
      {before}
      {hit && <mark className="rounded-xs bg-primary px-0.5 font-semibold text-primary-foreground">{hit}</mark>}
      {after}
    </>
  );
  const snippet = (
    <bdi className="block font-normal" lang={lang} dir="auto">
      {lead ?? marked}
    </bdi>
  );
  const passage = paragraphs.map(({ text, lang }, i) => (
    <p key={i} lang={lang} dir="auto" className="mb-2 text-base leading-7 whitespace-pre-wrap">
      {text}
    </p>
  ));
  return (
    <NativeDisclosure
      label={
        <span className="min-w-0 flex-1 space-y-1 text-start wrap-anywhere">
          <span className="block font-normal text-muted-foreground">
            <bdi dir="ltr">{block?.location === 'path' ? marked : '/' + route}</bdi>
            {heading && (
              <>
                {' '}
                · <bdi lang={page.lang}>{page.text}</bdi>
              </>
            )}
          </span>
          <bdi className="block text-base font-semibold" lang={title.lang}>
            {block?.location === 'page' || block?.location === 'heading' ? marked : title.text}
          </bdi>
          <span className="block space-y-1 group-open/disclosure:hidden">
            {block && (
              <span className="block font-normal text-muted-foreground">
                {label(block)}
                {count > 1 && <> · {place}</>}
              </span>
            )}
            {snippet}
          </span>
        </span>
      }
    >
      {block && (
        <div className="mb-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-1">
            {blocks.length > 1 ? (
              <ChoiceField
                className="w-fit"
                wrap
                aria-label={m.zone_hits_location()}
                items={blocks.map((item) => ({ label: label(item), value: String(item.first) }))}
                value={String(block.first)}
                onValueChange={(value) => choose(Number(value))}
              />
            ) : (
              <span className="text-muted-foreground">{label(block)}</span>
            )}
            {count > 1 && (
              <div role="group" aria-label={title.text} className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  className="ui-touch-target"
                  aria-label={m.editor_workbench_previous_match()}
                  title={m.editor_workbench_previous_match()}
                  onClick={() => choose((position + count - 1) % count)}
                >
                  <ChevronLeft className="rtl:rotate-180" aria-hidden />
                </Button>
                <span aria-hidden className="tabular-nums">
                  {position + 1} / {count}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="ui-touch-target"
                  aria-label={m.editor_workbench_next_match()}
                  title={m.editor_workbench_next_match()}
                  onClick={() => choose((position + 1) % count)}
                >
                  <ChevronRight className="rtl:rotate-180" aria-hidden />
                </Button>
              </div>
            )}
          </div>
          <div role="status" aria-atomic="true" className="text-base leading-relaxed">
            <span className="sr-only">
              {place} · {label(block)}{' '}
            </span>
            {snippet}
          </div>
        </div>
      )}
      {block && <p className="mb-2 text-muted-foreground">{heading ? m.zone_hits_heading() : m.zone_hits_page()}</p>}
      <div className="flex flex-wrap items-start gap-2 pb-2">
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonVariants({ className: 'ui-control h-auto whitespace-normal' })}
        >
          {m.zone_find_open()} <ArrowUpRight aria-hidden />
        </a>
        <CopyLink href={href} />
      </div>
      {block && paragraphs.length ? <NativeDisclosure label={m.zone_hits_read()}>{passage}</NativeDisclosure> : passage}
    </NativeDisclosure>
  );
}

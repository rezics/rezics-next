import { DisclosureSection } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from '@rezics/ui/shadcn/carousel';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@rezics/ui/shadcn/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { ClientOnly, useRouter } from '@tanstack/react-router';
import { ArrowUpRight } from 'lucide-react';
import type { ReactNode } from 'react';
import type { SampleChapter, SampleSerial } from './books-fixtures';
import { rememberSectionHeading, type SampleVisit, type SampleWork } from './sample-page';

export function BookTopicCarousel({
  topics,
}: {
  topics: readonly { id: string; href: string; label: string; count: number; cover: ReactNode }[];
}) {
  return (
    <nav aria-labelledby="book-home-topics" className="books-home-topics">
      <Carousel aria-label="Topics" opts={{ align: 'start', slidesToScroll: 'auto' }}>
        <div className="books-topics-heading">
          <h2 id="book-home-topics">Browse by topic</h2>
          <div className="books-topic-arrows">
            <CarouselPrevious aria-label="Previous topics" />
            <CarouselNext aria-label="Next topics" />
          </div>
        </div>
        <CarouselContent>
          {topics.map(({ id, href, label, count, cover }) => (
            <CarouselItem key={id} className="books-topic-slide">
              <a id={id} href={href} onClick={rememberSectionHeading} className="books-topic-link">
                {cover}
                <span className="min-w-0">
                  <strong className="line-clamp-2 wrap-anywhere">{label}</strong>
                  <span className="books-topic-count">{count} books</span>
                </span>
              </a>
            </CarouselItem>
          ))}
        </CarouselContent>
      </Carousel>
    </nav>
  );
}

export function BookChapterActivity({
  serials,
  chapters,
  hrefFor,
  formatDate,
  visit,
}: {
  serials: readonly { work: SampleWork; serial: SampleSerial }[];
  chapters: readonly { work: SampleWork; chapter: SampleChapter }[];
  hrefFor: (work: SampleWork) => string;
  formatDate: (date: string) => string;
  visit: SampleVisit;
}) {
  const router = useRouter();
  const tab = visit.homeQuery.get('serial') === 'chapters' ? 'chapters' : 'new';
  function serialHref(value: string) {
    const query = new URLSearchParams(visit.homeQuery);
    if (value === 'chapters') query.set('serial', 'chapters');
    else query.delete('serial');
    return visit.href('', query);
  }
  return (
    <Tabs
      value={tab}
      className="zone-discovery-tabs books-serial-tabs"
      onValueChange={(value) => {
        if (value === 'chapters' || value === 'new')
          void router.navigate({ href: serialHref(value), resetScroll: false, hashScrollIntoView: false });
      }}
    >
      <ClientOnly
        fallback={
          <nav className="zone-sample-chips" aria-label="Serial fiction">
            <a href={serialHref('new')} aria-current={tab === 'new' ? 'page' : undefined}>
              New Serials
            </a>
            <a href={serialHref('chapters')} aria-current={tab === 'chapters' ? 'page' : undefined}>
              Latest Chapters
            </a>
          </nav>
        }
      >
        <TabsList aria-label="Serial fiction" variant="line">
          <TabsTrigger value="new">New Serials</TabsTrigger>
          <TabsTrigger value="chapters">Latest Chapters</TabsTrigger>
        </TabsList>
      </ClientOnly>
      <TabsContent value="new">
        <ul role="list" className="books-serial-rows">
          {serials.map(({ work, serial }) => (
            <li key={work.id} className="books-serial-row">
              <div className="min-w-0">
                <a href={hrefFor(work)} className="books-row-title line-clamp-2 wrap-anywhere">
                  {work.title}
                </a>
                {work.creator && <p className="books-row-meta truncate">{work.creator}</p>}
              </div>
              <p className="books-row-meta books-serial-date">
                <span>{serial.chapterCount} chapters</span>
                <time dateTime={serial.startedOn}>{formatDate(serial.startedOn)}</time>
              </p>
            </li>
          ))}
        </ul>
      </TabsContent>
      <TabsContent value="chapters">
        <ul role="list" className="books-serial-rows">
          {chapters.map(({ work, chapter }) => (
            <li key={`${work.id}-${chapter.number}`} className="books-serial-row">
              <div className="min-w-0">
                <ClientOnly
                  fallback={
                    <DisclosureSection label={chapter.title} hint={<>Ch. {chapter.number}</>}>
                      {chapter.text.map((paragraph) => (
                        <p key={paragraph}>{paragraph}</p>
                      ))}
                    </DisclosureSection>
                  }
                >
                  <Dialog>
                    <DialogTrigger render={<Button type="button" variant="link" className="books-chapter-trigger" />}>
                      <span className="line-clamp-2 wrap-anywhere">
                        Ch. {chapter.number} · {chapter.title}
                      </span>
                    </DialogTrigger>
                    <DialogContent className="sm:max-w-xl">
                      <DialogHeader className="pe-7">
                        <DialogTitle>{chapter.title}</DialogTitle>
                        <DialogDescription>
                          {work.title} · Chapter {chapter.number}
                        </DialogDescription>
                      </DialogHeader>
                      <div className="space-y-3 font-serif text-base leading-relaxed">
                        {chapter.text.map((paragraph) => (
                          <p key={paragraph}>{paragraph}</p>
                        ))}
                      </div>
                      <a
                        href={hrefFor(work)}
                        className="inline-flex items-center gap-1.5 font-medium underline-offset-4 hover:underline"
                      >
                        Book details <ArrowUpRight className="size-4" aria-hidden="true" />
                      </a>
                    </DialogContent>
                  </Dialog>
                </ClientOnly>
                <a href={hrefFor(work)} className="books-row-meta line-clamp-2 wrap-anywhere hover:underline">
                  {work.title}
                </a>
              </div>
              <time className="books-row-meta books-serial-date" dateTime={chapter.publishedOn}>
                {formatDate(chapter.publishedOn)}
              </time>
            </li>
          ))}
        </ul>
      </TabsContent>
    </Tabs>
  );
}

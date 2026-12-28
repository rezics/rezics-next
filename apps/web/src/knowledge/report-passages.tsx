import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import type { DocumentSnapshot } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { BookOpen } from 'lucide-react';
import { useEffect, useState } from 'react';
import { parseCanonicalChapterHref } from '../books/reader/address';
import { openReportPassage, type ReportPosition } from '../books/reader/report-passage';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { readerSessionSource } from '../reader/lifetime';
import { browserPublicOrigin } from '../shell/origin';
import { quotationSha256 } from './quotation-location';

// The memo paragraph (never the link) identifies the numbering rule and the reviewed reference.
// This checksum detects editing. Admission and the pinned body still belong to Reader.
export async function reportParagraphId(label: string, href: string, { index, total }: ReportPosition) {
  const digest = await quotationSha256(JSON.stringify([label, href, index, total]));
  return 'passage-v1-' + index + '-' + total + '-' + digest;
}

type Source = {
  label: string;
  reference: string;
  chapter: NonNullable<ReturnType<typeof parseCanonicalChapterHref>>;
  position: ReportPosition;
};

async function readSources(body: DocumentSnapshot) {
  const sources: Source[] = [];
  const origin = browserPublicOrigin();
  let remaining = 20;
  for (const node of body.doc.content ?? []) {
    const id = node.attrs?.id;
    if (node.type !== 'paragraph' || node.attrs?.conceal || node.content?.length !== 1 || typeof id !== 'string')
      continue;
    const match = /^passage-v1-([1-9]\d{0,6})-([1-9]\d{0,6})-[0-9a-f]{64}$/.exec(id);
    if (!match) continue;
    if (remaining === 0) break;
    remaining--;
    const text = node.content[0]!;
    const link = text.marks?.length === 1 && text.marks[0];
    const href = link && link.type === 'link' && link.attrs?.href;
    const position = { index: Number(match[1]), total: Number(match[2]) };
    if (
      position.index > position.total ||
      text.type !== 'text' ||
      !text.text ||
      typeof href !== 'string' ||
      !href.startsWith(origin + '/')
    )
      continue;
    const reference = /^((?:[1-9]|10)[AB]?)\. /.exec(text.text)?.[1];
    if (!reference) continue;
    const chapter = parseCanonicalChapterHref(href.slice(origin.length));
    if (chapter && id === (await reportParagraphId(text.text, href, position)))
      sources.push({ reference, label: text.text, chapter, position });
  }
  return sources;
}

export function ReportPassages({
  body,
  viewer,
  current,
  leaving,
}: {
  body: DocumentSnapshot;
  viewer: string;
  current: () => boolean;
  leaving: (entry: string) => void;
}) {
  const router = useRouter();
  const session = readerSessionSource(useQueryClient());
  const [sources, setSources] = useState<Source[]>([]);
  useEffect(() => {
    let active = true;
    void readSources(body)
      .then((rows) => {
        if (active && rows.length) setSources(rows);
      })
      .catch(() => {}); // Keep ordinary chapter links usable without Web Crypto.
    return () => {
      active = false;
    };
  }, [body]);
  if (!sources.length) return null;
  return (
    <div className="flex max-h-44 flex-wrap items-center gap-1 overflow-y-auto py-1">
      <span className="inline-flex items-center gap-1 pr-1 text-sm font-medium">
        <BookOpen aria-hidden className="size-4" />
        {m.library_pair_open()}
      </span>
      {sources.map(({ reference, label, chapter, position }) => (
        <Button
          key={label}
          type="button"
          size="sm"
          variant="outline"
          className="ui-control-sm gap-1.5 tabular-nums"
          title={label}
          aria-label={m.library_pair_open() + ' · ' + label}
          onClick={() => {
            if (current()) void openReportPassage(router, session, viewer, getLocale(), chapter, position, leaving);
          }}
        >
          <bdi>{reference}</bdi>
          <span className="text-muted-foreground">
            {position.index} / {position.total}
          </span>
        </Button>
      ))}
    </div>
  );
}

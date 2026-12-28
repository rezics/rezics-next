import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Check, ListChecks, Plus, Search } from 'lucide-react';
import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { searchSessionOwner } from '../../../search/search-session-owner';
import { useSession } from '../../../session/query';
import { useSubjectCommunityReading } from '../../pages/subject-community-lifetime';
import type { SoftwareFacts } from '../software-releases/model';
import type { ReleaseBrowser } from '../software-releases/file-model';
import { capacity, useShortlist } from './shortlist';

const Finder = lazy(() => import('./finder'));

type Props = {
  browser: ReleaseBrowser | undefined;
  source: object;
  queryKey?: readonly unknown[] | undefined;
  id: string;
  locale: string;
  fields: SoftwareFacts;
  title: string;
};

export function SoftwareAlternatives(props: Props) {
  const session = useSession();
  const owner = searchSessionOwner(session);
  if (!owner) return null;
  return <Entry {...props} owner={owner} reader={session.state === 'signed-in' ? (session.subject ?? null) : null} />;
}

function Entry({
  source,
  queryKey,
  id,
  locale,
  fields,
  title,
  browser,
  owner,
  reader,
}: Props & { owner: string; reader: string | null }) {
  const reading = useSubjectCommunityReading({
    source,
    queryKey,
    descriptor: JSON.stringify([id, locale]),
    reader,
  });
  if (!reading.available) return null;
  return (
    <Visit key={reading.key} current={reading.isCurrent} {...{ owner, reader, fields, title, locale, id, browser }} />
  );
}

function Visit({
  current,
  browser,
  owner,
  reader,
  fields,
  title,
  locale,
  id,
}: Omit<Props, 'source' | 'queryKey'> & { current: () => boolean; owner: string; reader: string | null }) {
  const o = { locale: locale as never };
  const shortlist = useShortlist(owner, current);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'direct' | 'discovery' | 'review'>('discovery');
  const review = mode !== 'discovery';
  const keep = useRef<HTMLButtonElement>(null);
  const inspect = useRef<HTMLButtonElement>(null);
  const added = useRef(false);
  const kept = shortlist.list?.ids.includes(id);
  useLayoutEffect(() => {
    if (added.current && kept) inspect.current?.focus();
    added.current = false;
  }, [kept]);
  const count = shortlist.list?.ids.length ?? 0;
  const label = m.software_choice_list({ count }, o);
  const requirements = shortlist.list && Object.values(shortlist.list.needs).filter(Boolean).join(' · ');
  const summary = requirements || (!shortlist.temporary && m.software_choice_scope({}, o));
  const version = fields.version?.value;
  const stores = fields.links.find((row) => row.property === 'rezics:distributedOn');
  const action = 'ui-control h-auto max-w-full flex-wrap whitespace-normal';
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <div className="my-2 grid gap-1.5">
        <div className="flex flex-wrap gap-2">
          {!kept && (
            <Button
              type="button"
              ref={keep}
              variant="outline"
              className={action}
              disabled={count === capacity}
              onClick={() => {
                added.current = true;
                shortlist.keep(id);
              }}
            >
              <Plus aria-hidden />
              {m.software_choice_direct({}, o)}
            </Button>
          )}
          {count > 0 && (
            <DialogTrigger
              ref={inspect}
              onClick={() => setMode('direct')}
              render={<Button type="button" variant="secondary" className={action} />}
            >
              {kept ? <Check aria-hidden /> : <ListChecks aria-hidden />}
              {kept ? m.software_choice_included({ count }, o) : label}
            </DialogTrigger>
          )}
          <DialogTrigger
            onClick={() => setMode('discovery')}
            render={<Button type="button" variant="outline" className={action} />}
          >
            <Search aria-hidden />
            {m.software_alt_find({}, o)}
          </DialogTrigger>
        </div>
        <p className="text-sm text-muted-foreground" role="status">
          {shortlist.temporary
            ? m.software_choice_temporary({}, o)
            : count === capacity
              ? m.software_choice_full({}, o)
              : m.software_choice_scope({}, o)}
        </p>
      </div>
      <DialogContent
        className="overflow-clip grid-rows-[auto_minmax(0,1fr)] gap-3 p-4 sm:max-w-2xl sm:p-6"
        {...(mode === 'direct' && { finalFocus: () => inspect.current ?? keep.current })}
      >
        <div className="min-w-0 pe-9">
          <DialogTitle>{review ? label : m.software_alt_find({}, o)}</DialogTitle>
          {(!review || summary) && (
            <DialogDescription className="mt-1 line-clamp-2 wrap-anywhere">
              {review ? (
                <bdi>{summary}</bdi>
              ) : (
                <>
                  <bdi>{title}</bdi> ·{' '}
                  <bdi>
                    {version?.type === 'value' && typeof version.content === 'string'
                      ? version.content
                      : m.subject_compare_need_unknown({}, o)}
                  </bdi>
                </>
              )}
            </DialogDescription>
          )}
        </div>
        <Suspense fallback={<p role="status">{m.candidate_loading({}, o)}</p>}>
          <Finder
            owner={owner}
            id={id}
            locale={locale}
            current={current}
            shortlist={shortlist}
            review={review && !!count}
            direct={mode === 'direct'}
            show={(next) => {
              if (!next && mode === 'direct') setOpen(false);
              else setMode(next ? 'review' : 'discovery');
            }}
            viewer={reader ?? undefined}
            stores={stores}
            browser={browser}
            licenseLabel={fields.labels.license.text}
          />
        </Suspense>
      </DialogContent>
    </Dialog>
  );
}

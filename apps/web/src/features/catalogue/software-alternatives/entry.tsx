import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Search } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { searchSessionOwner } from '../../../search/search-session-owner';
import { useSession } from '../../../session/query';
import { useSubjectCommunityReading } from '../../pages/subject-community-lifetime';
import type { SoftwareFacts } from '../software-releases/model';
import { useShortlist } from './shortlist';

const Finder = lazy(() => import('./finder'));

type Props = {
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
  return <Visit key={reading.key} current={reading.isCurrent} {...{ owner, reader, fields, title, locale, id }} />;
}

function Visit({
  current,
  owner,
  reader,
  fields,
  title,
  locale,
  id,
}: Omit<Props, 'source' | 'queryKey'> & { current: () => boolean; owner: string; reader: string | null }) {
  const o = { locale: locale as never };
  const shortlist = useShortlist(owner, current);
  const [review, show] = useState(false);
  const count = shortlist.list?.ids.length ?? 0;
  const label = m.software_choice_list({ count }, o);
  const version = fields.version?.value;
  const stores = fields.links.find((row) => row.property === 'rezics:distributedOn')?.targets ?? [];
  return (
    <Dialog
      onOpenChange={(open) => {
        if (open) show(!!count);
      }}
    >
      <DialogTrigger
        render={
          <Button
            type="button"
            className="ui-control my-2 h-auto max-w-full flex-wrap whitespace-normal"
            variant="outline"
          />
        }
      >
        <Search aria-hidden />
        {m.software_alt_find({}, o)}
        {count > 0 && <span> · {label}</span>}
      </DialogTrigger>
      <DialogContent className="overflow-clip grid-rows-[auto_minmax(0,1fr)] gap-3 p-4 sm:max-w-2xl sm:p-6">
        <div className="min-w-0 pe-9">
          <DialogTitle>{review && count ? label : m.software_alt_find({}, o)}</DialogTitle>
          <DialogDescription className="mt-1 line-clamp-2 wrap-anywhere">
            {review && shortlist.list ? (
              <bdi>
                {Object.values(shortlist.list.needs).filter(Boolean).join(' · ') || m.software_choice_tab({}, o)}
              </bdi>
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
        </div>
        <Suspense fallback={<p role="status">{m.candidate_loading({}, o)}</p>}>
          <Finder
            owner={owner}
            id={id}
            locale={locale}
            current={current}
            shortlist={shortlist}
            review={review && !!count}
            show={show}
            viewer={reader ?? undefined}
            stores={stores}
            licenseLabel={fields.labels.license.text}
          />
        </Suspense>
      </DialogContent>
    </Dialog>
  );
}

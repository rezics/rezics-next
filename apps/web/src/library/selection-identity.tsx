import { identityPeers } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../resource-identifier';
import { m } from '../paraglide/messages.js';
import type { ShelfWorkContext } from './shelf/shelf-work-context/context';

export type SelectionIdentityItem = Readonly<{
  subjectId: string;
  title: string;
  context?: ShelfWorkContext | null | undefined;
}>;

function titleFor({ subjectId, title }: SelectionIdentityItem) {
  return title.trim() && title !== subjectId ? title : m.subject_value_unlabelled();
}

/** Compare the whole selection, including other pages and result groups. */
export function selectionGroups(items: readonly SelectionIdentityItem[]) {
  const key = (item: SelectionIdentityItem) => item.subjectId;
  const names = identityPeers(items, key, (item) => [titleFor(item)]);
  const peers = identityPeers(items, key, (item) => [
    titleFor(item),
    ...(item.context?.facts.slice(0, 2).flatMap((fact) => [fact.role, fact.text]) ?? []),
  ]);
  return { names, peers };
}

export function selectionIdentity(items: readonly SelectionIdentityItem[]) {
  const { names, peers } = selectionGroups(items);
  return (item: SelectionIdentityItem) => {
    const title = titleFor(item);
    const unknown = title === m.library_subject_unavailable() || title === m.subject_value_unlabelled();
    const facts = (unknown || names.has(item.subjectId)) && item.context?.facts.slice(0, 2);
    const matches = peers.get(item.subjectId);
    return (
      <span className="min-w-0 grow basis-36 wrap-anywhere">
        <bdi className="font-semibold">{title}</bdi>
        {matches || (unknown && (!facts || !facts.length)) ? (
          <>
            {' '}
            <ResourceIdentifier value={item.subjectId} peers={matches} />
          </>
        ) : null}
        {facts && facts.length > 0 && (
          <span className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
            {facts.map((fact, index) => (
              <span key={index}>
                <span lang={fact.roleLang}>{fact.role}</span>
                {' · '}
                <bdi lang={fact.lang}>{fact.text}</bdi>
              </span>
            ))}
          </span>
        )}
      </span>
    );
  };
}

import { useContext, useMemo, type ReactNode } from 'react';
import { TypeListActionContext } from '../features/pages/type-list-context';
import { SidebarContext } from '../shell/sidebar-controls';
import { TopicAction } from '../feeds/topic-action';
import { zoneListName, zoneLists } from './feed-lists';
import type { ReceivedZonePage } from './receive';
import type { ZoneVisit } from './visit';

export function ZoneListFeeds({
  page,
  visit,
  children,
}: {
  page: ReceivedZonePage;
  visit: ZoneVisit;
  children: ReactNode;
}) {
  const { enabled, feedSession, pending, failed, save } = useContext(SidebarContext);
  const editable = !!(enabled && feedSession && !pending && !failed && save);
  const lists = useMemo(() => (editable ? zoneLists(page) : undefined), [page, editable]);
  function action(node: string) {
    const source = lists?.get(node);
    // A selected filter has its own exact save action.
    if (!source || visit.selection?.filters?.some((term) => term.node === node)) return null;
    const { zone, list } = source;
    return <TopicAction topic={{ zone }} source={zoneListName(page, list, visit.locale)} />;
  }
  return <TypeListActionContext.Provider value={action}>{children}</TypeListActionContext.Provider>;
}

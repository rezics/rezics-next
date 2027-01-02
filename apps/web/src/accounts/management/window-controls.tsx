import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { m } from '../../paraglide/messages.js';
import { readCursors, type Cursors } from './data';
import type { WindowNavigation } from './window-route';

export function WindowControls({
  cursor,
  field,
  cursors,
  navigation,
  footer = false,
}: {
  cursor: string | null;
  field: keyof Cursors;
  cursors: Cursors;
  navigation?: WindowNavigation | undefined;
  footer?: boolean;
}) {
  const current = cursors[field];
  const section =
    field === 'organizationsCursor'
      ? m.managed_organizations_title()
      : field === 'membersCursor'
        ? m.acctdirectory_members()
        : m.managed_operated_title();

  return (
    <VisitedPageNavigation
      section={section}
      current={current}
      trail={navigation?.trail(field)}
      offered={readCursors({ [field]: cursor })[field]}
      footer={footer}
      href={(target) => {
        const search = { ...cursors };
        if (target === undefined) delete search[field];
        else search[field] = target;
        return `?${new URLSearchParams(search)}`;
      }}
      onMove={
        navigation ? (activation, target, movement) => navigation.move(activation, field, target, movement) : undefined
      }
    />
  );
}

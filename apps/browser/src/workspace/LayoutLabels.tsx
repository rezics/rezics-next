import { describeLink, isLocal, isServer } from './library';
import { noteDisplay } from './note-library';
import type { LayoutItem } from './pairing';

export function itemDisplay(item: LayoutItem) {
  if (item.kind === 'note') {
    const { title, detail } = noteDisplay(item);
    return { title, detail: 'Note · ' + detail };
  }
  return { title: item.name, detail: item.kind === 'site' ? item.url : describeLink(item) };
}

export function ItemLabel({
  item,
  pair,
  pin,
  excerpt,
}: {
  item: LayoutItem;
  pair?: boolean;
  pin?: boolean;
  excerpt?: string;
}) {
  const { title, detail } = itemDisplay(item);
  return (
    <span className="min-w-0">
      <bdi className="block font-medium wrap-anywhere">
        {title}
        {pin && <small> · New pin</small>}
      </bdi>
      <small className="block wrap-anywhere" dir={item.kind === 'note' ? 'auto' : 'ltr'}>
        {excerpt ? 'Note · ' + excerpt : detail}
        {pair && item.kind === 'note' && ' · Saved version'}
      </small>
    </span>
  );
}

export function OpenNotice({ items }: { items: LayoutItem[] }) {
  if (!items.length) return null;
  return (
    <p>
      {items.some((i) => i.kind === 'note') && 'Note references stay closed. '}
      {items.some((i) => i.kind === 'site') &&
        'Sites open with your existing sign-ins. Check each tab for load errors. '}
      {items.some((i) => i.kind !== 'note' && isLocal(i)) &&
        'Open local files or folders in their tabs to check read access. '}
      {items.some((i) => i.kind !== 'note' && isServer(i)) && 'Servers wait for you to connect.'}
    </p>
  );
}

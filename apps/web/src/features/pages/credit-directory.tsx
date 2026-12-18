import { createContext, useContext, type ComponentProps } from 'react';
import { m } from '../../paraglide/messages.js';
import { pagePositions, type PageOrder } from '../page-order';
import { PageOrderSelect } from '../page-order-select';
import { CoverList } from './cover-list';
import { relationTargetHref } from './edition-work';
import type { Item } from './overview';
import type { QualifiedNote } from '../../subject/qualified-relations';

export const CreditOrder = createContext<PageOrder>('original');

export function CreditOrderSelect({
  locale,
  order,
  change,
}: {
  locale: string;
  order: PageOrder;
  change: (next: PageOrder) => void;
}) {
  const o = { locale: locale as never };
  return (
    <PageOrderSelect
      label={m.rw_collections_page_order({}, o)}
      value={order}
      onChange={change}
      orders={[
        { value: 'original', label: m.work_cast_original_order({}, o) },
        { value: 'title', label: m.subject_credit_name_asc({}, o) },
        { value: 'title-desc', label: m.subject_credit_name_desc({}, o) },
      ]}
    />
  );
}

/** Reorder disclosed names only. A concealed row never contributes a sort key or changes position. */
export function orderedCredits(items: Item[], order: PageOrder, locale: string): Item[] {
  if (order === 'original') return items;
  const visible = items.filter((item) => !item.gated);
  const positions = pagePositions(
    visible.map((item) => item.label.text.trim()),
    order,
    locale,
  );
  let index = 0;
  return items.map((item) => (item.gated ? item : visible[positions[index++]!]!));
}

type RoleGroup = { role: QualifiedNote; items: Item[] };

/** Promote only an unambiguous disclosed role. Preserve statement identity, including repeated contributors. */
export function contributorGroups(items: Item[]) {
  const groups = new Map<string, RoleGroup>();
  const other: Item[] = [];
  for (const item of items) {
    const roles = item.gated ? [] : (item.qualified?.filter((note) => note.property === 'wdt:P3831') ?? []);
    const role = roles.length === 1 ? roles[0] : undefined;
    if (!role?.value?.trim()) {
      other.push(item);
      continue;
    }
    const key = JSON.stringify([role.subject?.id, role.language, role.value]);
    const group: RoleGroup = groups.get(key) ?? { role, items: [] };
    group.items.push({ ...item, qualified: item.qualified!.filter((note) => note !== role) });
    groups.set(key, group);
  }
  return { groups, other };
}

export function CreditList({
  contributors,
  items,
  ...props
}: ComponentProps<typeof CoverList> & { contributors: boolean }) {
  const order = useContext(CreditOrder);
  const { value, label } = props;
  const list = (rows: Item[], role: string) => (
    <CoverList {...props} label={role} creditRole={role} items={orderedCredits(rows, order, value.locale)} />
  );
  if (!contributors) return list(items, label);
  const { groups, other } = contributorGroups(items);
  if (!groups.size) return list(items, label);
  const remaining = m.subject_credit_other({}, { locale: value.locale as never });
  return (
    <div className="min-w-0 space-y-5">
      {Array.from(groups, ([key, { role, items: rows }]) => (
        <div key={key} className="min-w-0 space-y-2">
          <h3 lang={role.language} className="text-base font-semibold wrap-anywhere">
            {role.subject ? (
              <value.link
                href={relationTargetHref(role.subject, value.locale, value.context)}
                className="hover:underline focus-visible:outline-2 focus-visible:outline-ring"
              >
                {role.value}
              </value.link>
            ) : (
              role.value
            )}
          </h3>
          {list(rows, role.value!)}
        </div>
      ))}
      {other.length > 0 && (
        <div className="min-w-0 space-y-2">
          <h3 className="text-base font-semibold">{remaining}</h3>
          {list(other, remaining)}
        </div>
      )}
    </div>
  );
}

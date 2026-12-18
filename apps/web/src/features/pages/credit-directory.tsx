import { createContext, useContext, type ComponentProps, type ReactNode } from 'react';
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
      compact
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

/** A role and its names form one row of the directory. Narrow containers stack the same reading order. */
function CreditRole({ heading, children }: { heading: ReactNode; children: ReactNode }) {
  return (
    <div
      data-slot="credit-role"
      className="grid min-w-0 gap-y-2 border-t border-border py-3 @md:grid-cols-[22%_minmax(0,1fr)]"
    >
      <div className="min-w-0 pe-4 text-sm leading-5 font-semibold wrap-anywhere @md:pt-3">{heading}</div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function CreditList({
  contributors,
  items,
  heading,
  ...props
}: ComponentProps<typeof CoverList> & { contributors: boolean; heading?: ReactNode }) {
  const order = useContext(CreditOrder);
  const { value, label } = props;
  const list = (rows: Item[], role: string) => (
    <CoverList {...props} label={role} creditRole={role} items={orderedCredits(rows, order, value.locale)} />
  );
  const standard = (rows: Item[]) =>
    heading ? <CreditRole heading={heading}>{list(rows, label)}</CreditRole> : list(rows, label);
  if (!contributors) return standard(items);
  const { groups, other } = contributorGroups(items);
  if (!groups.size) return standard(items);
  const Heading = heading ? 'h2' : 'h3';
  return (
    <div className={heading ? 'min-w-0' : 'min-w-0 space-y-4'}>
      {Array.from(groups, ([key, { role, items: rows }]) => {
        const job = (
          <Heading lang={role.language} className="font-semibold wrap-anywhere">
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
          </Heading>
        );
        return heading ? (
          <CreditRole key={key} heading={job}>
            {list(rows, role.value!)}
          </CreditRole>
        ) : (
          <div key={key} className="min-w-0 space-y-1">
            {job}
            {list(rows, role.value!)}
          </div>
        );
      })}
      {other.length > 0 &&
        (heading ? (
          standard(other)
        ) : (
          <div className="min-w-0 space-y-1">
            <h3 className="font-semibold">{m.subject_credit_other({}, { locale: value.locale as never })}</h3>
            {list(other, label)}
          </div>
        ))}
    </div>
  );
}

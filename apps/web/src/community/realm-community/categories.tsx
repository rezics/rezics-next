import { ListRow } from '@rezics/ui/list-row';
import { cn } from '@rezics/ui/utils';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { useId } from 'react';
import { m } from '../../paraglide/messages.js';
import type { CommunityVisitApplication } from '../contract/visit';
import type { RealmHome } from '../realm-page-model';
import { useRealmPageLifetime } from '../realm-page-lifetime';
import { realmReadingSelection, realmShelfReturn } from '../realm-reading-return';
import { categories, categoryExamples, categoryPresentation } from './category-presentation';
import { CategoryShelf } from './category-shelf';
import { useDiscoveryNavigation } from './discovery-navigation';
import { RealmLatest } from './latest';
import { realmViewHref } from './views';

type CategoryVisit = {
  application: CommunityVisitApplication;
  realm: RealmHome;
  returnTo: string;
  onReadingChange: (href: string) => void;
};

function CategoryDirectory({ application, realm, returnTo }: Omit<CategoryVisit, 'onReadingChange'>) {
  const heading = useId();
  const { locale } = application;
  return (
    <nav aria-labelledby={heading} className="min-w-0 space-y-3 pt-6 sm:pt-8">
      <h2 id={heading} data-history-return-heading tabIndex={-1} className="scroll-my-28 text-2xl font-semibold">
        {m.realm_view_categories()}
      </h2>
      <ul role="list" className="min-w-0 divide-y divide-border">
        {categories.map((key) => {
          const href = realmShelfReturn({ href: returnTo, locale, node: key });
          if (!href) return null;
          const label = `${heading}-${key}`;
          const { icon: Icon, title, description, accent } = categoryPresentation[key];
          const examples = categoryExamples(realm.published, key, locale);
          return (
            <ListRow key={key} className="py-3">
              <a
                href={href}
                data-history-return-key={`category-${key}`}
                aria-labelledby={label}
                aria-describedby={`${label}-about`}
                className={cn(
                  'flex min-h-14 min-w-0 scroll-my-28 items-start gap-3 border-s-4 px-3 py-1',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                  accent,
                )}
              >
                <Icon aria-hidden className="mt-1 size-5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 space-y-1 wrap-anywhere">
                  <span id={label} className="block text-lg font-semibold leading-snug">
                    {title()}
                  </span>
                  <span id={`${label}-about`} className="block text-sm leading-relaxed text-muted-foreground">
                    {description()}
                  </span>
                  {examples.length ? (
                    <span className="line-clamp-2 pt-1 text-sm">
                      {examples.map((name, index) => (
                        <bdi key={name}>
                          {index > 0 && <span className="text-muted-foreground"> · </span>}
                          {name}
                        </bdi>
                      ))}
                    </span>
                  ) : null}
                </span>
                <ChevronRight aria-hidden className="mt-1 size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
              </a>
            </ListRow>
          );
        })}
      </ul>
    </nav>
  );
}

/** One history owner restores both the category opener and the adjacent Realm-wide discussion list. */
export function RealmCategories(props: CategoryVisit) {
  const { application, realm, returnTo } = props;
  const { locale, session } = application;
  const lifetime = useRealmPageLifetime();
  const current = () => !lifetime || lifetime.current();
  const navigation = useDiscoveryNavigation(JSON.stringify([realm.id, session.subject]), current);
  const { node } = realmReadingSelection(returnTo);
  const category = categories.find((key) => key === node);
  return (
    <div
      ref={navigation.root}
      className="@container/discovery min-w-0"
      onClick={navigation.visit}
      onAuxClick={navigation.guard}
      onContextMenu={navigation.guard}
    >
      <div className="grid min-w-0 items-start gap-x-10 sm:gap-y-4 @3xl/discovery:grid-cols-[minmax(18rem,0.9fr)_minmax(0,1.1fr)]">
        {category ? (
          <div className="min-w-0">
            <a
              className="mt-3 inline-flex ui-control items-center gap-2 text-sm font-medium text-primary underline-offset-4 hover:underline"
              href={realmViewHref(returnTo.split(/[?#]/u, 1)[0]!, 'categories')}
              data-history-return-key="category-directory"
            >
              <ArrowLeft aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
              {m.rwcatbrowse_all()}
            </a>
            <CategoryShelf key={category} {...props} category={category} />
          </div>
        ) : (
          <CategoryDirectory application={application} realm={realm} returnTo={returnTo} />
        )}
        <RealmLatest realm={realm} locale={locale} />
      </div>
    </div>
  );
}

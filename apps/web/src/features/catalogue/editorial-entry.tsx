import { Children, Fragment, isValidElement, type ReactNode } from 'react';
import { Menu, type MenuEntry } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { useSession } from '../../session/query';
import { identifierVisitHref } from './identifier-current-visit';
import { AuthoredFieldEntry } from './authored-field-entry';
import { CreateSubjectEntry } from './create-subject-entry';
import { GameProfileEntry, gameProfileEntry } from './game-profile-entry';
import { PublicationEditorEntry } from './publication-editor-entry';
import { MangaProfileEntry } from './manga-profile-entry';
import { PeopleProfileEntry, peopleProfileEntry } from './people-profile-entry';
import { ProducerHistoryEntry } from './producer-history/entry';
import { RecipeEditorEntry, recipeEditorEntry } from './recipe-editor-entry';
import { CharacterProfileEntry } from './character-profile-entry';
import { ScreenProfileEntry } from './screen-profile-entry';
import { AddonProfileEntry } from './addon-profile-entry';
import { StoryArcProfileEntry, storyArcEntry } from './story-arc-profile-entry';
import { LiteraryProfileEntry, literaryProfileEntry } from './literary-profile-entry';
import { AlbumProfileEntry } from './album-profile-entry';
import { SubjectFactsEntry } from './subject-facts-entry';
import { SubjectTermsEntry } from './subject-terms-entry';
import { SubjectChangesLink, SubjectHistoryLink } from './subject-changes-link';
import { ReleaseFidelityEntry } from './release-fidelity/entry';
import { CatalogueFileProfileEntry } from './catalogue-file-profile/entry';
import { catalogueEntries, contributionHref, subjectContributionEntries, type CatalogueEntry } from './catalogue-entry';
import type { FactsPublicOrigin } from './facts-public-visit';

function match<Props>(
  node: ReactNode,
  component: (props: Props) => ReactNode,
  describe: (props: Props) => CatalogueEntry | undefined,
): CatalogueEntry | undefined {
  return isValidElement<Props>(node) && node.type === component ? describe(node.props) : undefined;
}

/** Consume the existing action slot, retaining its conditions and any unrelated native actions. */
export function collectEditorialEntries(children: ReactNode): { entries: CatalogueEntry[]; retained: ReactNode[] } {
  const entries: CatalogueEntry[] = [];
  const retained: ReactNode[] = [];
  Children.forEach(children, (node) => {
    if (isValidElement<{ children: ReactNode }>(node) && node.type === Fragment) {
      const nested = collectEditorialEntries(node.props.children);
      entries.push(...nested.entries);
      retained.push(...nested.retained);
      return;
    }
    if (isValidElement<Parameters<typeof GameProfileEntry>[0]>(node) && node.type === GameProfileEntry) {
      const entry = gameProfileEntry(node.props);
      if (entry) entries.push(entry);
      return;
    }
    if (isValidElement<Parameters<typeof ReleaseFidelityEntry>[0]>(node) && node.type === ReleaseFidelityEntry) {
      const entry = catalogueEntries.releaseFidelity(node.props);
      if (entry) entries.push(entry);
      return;
    }
    if (
      isValidElement<Parameters<typeof CatalogueFileProfileEntry>[0]>(node) &&
      node.type === CatalogueFileProfileEntry
    ) {
      const entry = catalogueEntries.catalogueFile(node.props);
      if (entry) entries.push(entry);
      return;
    }
    const entry =
      match(node, PeopleProfileEntry, peopleProfileEntry) ??
      match(node, ProducerHistoryEntry, catalogueEntries.producerHistory) ??
      match(node, CreateSubjectEntry, catalogueEntries.create) ??
      match(node, AuthoredFieldEntry, catalogueEntries.authored) ??
      match(node, SubjectFactsEntry, catalogueEntries.facts) ??
      match(node, SubjectTermsEntry, catalogueEntries.terms) ??
      match(node, MangaProfileEntry, catalogueEntries.manga) ??
      match(node, RecipeEditorEntry, recipeEditorEntry) ??
      match(node, CharacterProfileEntry, catalogueEntries.character) ??
      match(node, ScreenProfileEntry, catalogueEntries.screen) ??
      match(node, AddonProfileEntry, catalogueEntries.addon) ??
      match(node, StoryArcProfileEntry, storyArcEntry) ??
      match(node, LiteraryProfileEntry, literaryProfileEntry) ??
      match(node, AlbumProfileEntry, catalogueEntries.album) ??
      match(node, PublicationEditorEntry, catalogueEntries.publication) ??
      match(node, SubjectChangesLink, catalogueEntries.changes);
    if (entry) entries.push(entry);
    else if (node != null) retained.push(node);
  });
  return { entries, retained };
}

export function contributionMenu(entries: CatalogueEntry[], locale: string, signedOut: boolean): MenuEntry[] {
  const o = { locale: locale as never };
  const menu: MenuEntry[] = [];
  const edit: MenuEntry[] = [];
  const create: MenuEntry[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    const href = contributionHref(entry, signedOut);
    if (seen.has(href)) continue;
    seen.add(href);
    const section = entry.group === 'edit' ? edit : entry.group === 'create' ? create : menu;
    section.push({ type: 'link', label: entry.label, href });
  }
  if (menu.length && (edit.length || create.length)) menu.push({ type: 'separator' });
  if (edit.length) menu.push({ type: 'submenu', label: m.contribute_edit({}, o), entries: edit });
  if (create.length) menu.push({ type: 'submenu', label: m.contribute_create({}, o), entries: create });
  return menu;
}

/** Only links to this public Subject. Each destination checks its own current operation. */
export function FirstSubjectCorrections({
  origin,
  label,
  locale,
  authorCredit,
}: {
  origin: FactsPublicOrigin;
  label: string;
  locale: string;
  authorCredit: boolean;
}) {
  const { state } = useSession();
  const signedOut = state === 'signed-out';
  const o = { locale: locale as never };
  const address = { id: origin.subject, label, locale };
  const credits = catalogueEntries.relations({ ...address, context: origin.context });
  const entries = [
    catalogueEntries.terms({
      ...address,
      origin: { ...origin, locale, returnHref: `${origin.returnHref}?context=${origin.context}#connections` },
    }),
    catalogueEntries.facts({ ...address, origin }),
    authorCredit ? { ...credits, label: m.subject_empty_credits({}, o) } : credits,
  ];
  return (
    <nav aria-label={m.contribute_title({}, o)} className="min-w-0 max-w-full text-sm">
      {signedOut && <p className="mb-1 text-muted-foreground">{m.subject_empty_sign_in({}, o)}</p>}
      <div className="flex flex-wrap justify-center gap-x-5">
        {entries.map((entry) => (
          <a
            key={entry.href}
            className="inline-flex min-h-11 min-w-0 items-center font-medium underline underline-offset-4 wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            href={contributionHref(entry, signedOut)}
          >
            {entry.label}
          </a>
        ))}
      </div>
    </nav>
  );
}

/** One existing-shell entry; navigation performs no producer reads or permission mirroring. */
export function EditorialEntry({
  children,
  id,
  label,
  locale,
  context,
  realm,
  includeDefaultEntries = true,
}: {
  children: ReactNode;
  id: string;
  label: string;
  locale: string;
  context?: string | undefined;
  realm?: string | undefined;
  /** Restricted views can offer just the supplied destinations in the shared menu. */
  includeDefaultEntries?: boolean;
}) {
  const { state } = useSession();
  const collected = collectEditorialEntries(children);
  const address = { id, label, locale, context, realm };
  const history = catalogueEntries.changes({ id, title: label, locale });
  const showHistory = collected.entries.some((entry) => entry.href === history.href);
  const entries = collected.entries.filter((entry) => entry.href !== history.href);
  if (includeDefaultEntries) {
    entries.push(...subjectContributionEntries(address), storyArcEntry({ locale, realm }), {
      group: 'edit',
      label: m.identifiers_title({}, { locale: locale as never }),
      href: identifierVisitHref({ id, label }, locale, { context, realm }),
    });
  }
  const o = { locale: locale as never };
  return (
    <>
      {collected.retained}
      <span data-slot="subject-contribute" className="inline-flex max-w-full flex-wrap items-center gap-1">
        <Menu
          closeOnNavigation
          title={m.contribute_title({}, o)}
          backLabel={m.contribute_back({}, o)}
          trigger={
            <Button variant="outline" size="sm" className="ui-control-sm">
              {m.contribute_title({}, o)}
            </Button>
          }
          entries={contributionMenu(entries, locale, state === 'signed-out')}
        />
        {showHistory && <SubjectHistoryLink {...address} />}
      </span>
    </>
  );
}

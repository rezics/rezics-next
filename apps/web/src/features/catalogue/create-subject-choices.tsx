import { ListRow } from '@rezics/ui/list-row';
import { Button } from '@rezics/ui/shadcn/button';
import { BookOpen, Boxes, BrainCircuit, ChevronRight, Clapperboard, Library, Music } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { catalogueEntries } from './catalogue-entry';
import { storyArcEntry } from './story-arc-profile-entry';

const rowClassName =
  'flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-1 py-2 text-start text-sm font-medium leading-snug wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50 sm:text-base';

/** Shortcuts describe the job. Only the destination can offer its currently released Types. */
export function CreateSubjectChoices({
  locale,
  choose,
  disabled,
}: {
  locale: string;
  choose: (typeId: string, opener: HTMLButtonElement) => void;
  disabled: boolean;
}) {
  const o = { locale: locale as never };
  const address = { locale };
  const softwareAndAssets = [
    ['schema:SoftwareApplication', m.rw_catalogue_software_application({}, o)],
    ['rezics:SoftwareRelease', m.rw_catalogue_software_release({}, o)],
    ['rezics:CreativeAsset', m.rw_catalogue_asset({}, o)],
    ['rezics:AssetVersion', m.rw_catalogue_asset_version({}, o)],
    ['rezics:GameElement', m.rw_catalogue_element({}, o)],
    ['rezics:Package', m.rw_catalogue_package({}, o)],
    ['rezics:PackageRelease', m.rw_catalogue_package_release({}, o)],
  ] as const;
  const typeGroups = [
    { title: m.rw_catalogue_software_assets({}, o), icon: Boxes, choices: softwareAndAssets },
    {
      title: m.rw_catalogue_models_benchmarks({}, o),
      icon: BrainCircuit,
      choices: [
        ['rezics:AIModelFamily', m.rw_catalogue_ai_family({}, o)],
        ['rezics:AIModel', m.rw_catalogue_ai_model({}, o)],
        ['rezics:AIModelRelease', m.rw_catalogue_ai_release({}, o)],
        ['rezics:Benchmark', m.rw_catalogue_benchmark({}, o)],
      ],
    },
  ] as const;
  const groups = [
    {
      title: m.rw_catalogue_stories({}, o),
      icon: BookOpen,
      links: [
        [catalogueEntries.literary(address), m.rw_catalogue_book({}, o)],
        [catalogueEntries.manga(address), m.rw_catalogue_manga({}, o)],
        [storyArcEntry(address), m.rw_catalogue_arc({}, o)],
        [catalogueEntries.character(address), m.rw_catalogue_character({}, o)],
      ],
    },
    {
      title: m.rw_catalogue_screen_games({}, o),
      icon: Clapperboard,
      choice: ['rezics:VideoWork', m.rw_catalogue_video({}, o)],
      links: [
        [catalogueEntries.screen(address), m.rw_catalogue_screen({}, o)],
        [catalogueEntries.gameProfile(address), m.rw_catalogue_game({}, o)],
        [catalogueEntries.visualNovel(address), m.rw_catalogue_visual_novel({}, o)],
        [catalogueEntries.addon(address), m.rw_catalogue_addon({}, o)],
        [catalogueEntries.gameProfile({ ...address, type: 'wd:Q20631656' }), m.rw_catalogue_game_release({}, o)],
      ],
    },
    {
      title: m.rw_catalogue_reference({}, o),
      icon: Library,
      links: [
        [catalogueEntries.people(address), m.rw_catalogue_people({}, o)],
        [catalogueEntries.concept(address), m.rw_catalogue_concept({}, o)],
        [catalogueEntries.recipe(address), m.rw_catalogue_recipe({}, o)],
      ],
    },
    {
      title: m.rw_catalogue_media({}, o),
      icon: Music,
      links: [
        [catalogueEntries.album(address), m.rw_catalogue_album({}, o)],
        [catalogueEntries.musicContextCreate(address), m.rw_catalogue_music({}, o)],
        [catalogueEntries.catalogueFile(address), m.rw_catalogue_file({}, o)],
      ],
    },
  ] as const;

  return (
    <nav
      aria-label={m.rw_catalogue_choices({}, o)}
      className="grid min-w-0 gap-x-12 gap-y-5 px-1 pt-2 sm:grid-cols-2 sm:gap-y-8"
    >
      {groups.map(({ title, links, icon: Icon, ...group }) => (
        <div key={title} className="min-w-0">
          <h2 className="flex items-center gap-2.5 border-b pb-2.5 text-base font-semibold tracking-tight">
            <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
            {title}
          </h2>
          <ul aria-label={title} className="pt-1">
            {links.map(
              ([entry, name]) =>
                entry && (
                  <ListRow key={entry.href}>
                    <a href={entry.href} className={rowClassName}>
                      {name}
                      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
                    </a>
                  </ListRow>
                ),
            )}
            {'choice' in group && (
              <ListRow>
                <button
                  type="button"
                  className={rowClassName}
                  disabled={disabled}
                  onClick={(event) => choose(group.choice[0], event.currentTarget)}
                >
                  {group.choice[1]}
                  <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
                </button>
              </ListRow>
            )}
          </ul>
        </div>
      ))}
      {typeGroups.map(({ title, icon: Icon, choices }) => (
        <div key={title} role="group" aria-label={title} className="min-w-0">
          <h2 className="flex items-center gap-2.5 border-b pb-2.5 text-base font-semibold tracking-tight">
            <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
            {title}
          </h2>
          <div className="flex flex-wrap gap-2 pt-3">
            {choices.map(([id, name]) => (
              <Button
                key={id}
                type="button"
                variant="outline"
                className="ui-control max-w-full whitespace-normal wrap-anywhere"
                disabled={disabled}
                onClick={(event) => choose(id, event.currentTarget)}
              >
                {name}
              </Button>
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
}

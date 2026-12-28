import { PAGE_GLOBAL_CONTEXT, pickText } from '@rezics/composition';
import { useContext, useLayoutEffect, useRef } from 'react';
import { m } from '../../../paraglide/messages.js';
import { characterGroups } from '../../catalogue/character-profile';
import { CharacterProfileEntry } from '../../catalogue/character-profile-entry';
import { CharacterRelationshipsEntry } from '../../catalogue/character-relationships/entry';
import type { PersonDefinitionsLoader, ProfileReading } from '../../catalogue/person-reader/contract';
import { ProfileDefinitions, ProfileFields } from '../../catalogue/person-reader/reader';
import { profileFields } from '../../catalogue/person-reader/model';
import { useSubjectCommunityReading } from '../subject-community-lifetime';
import { PlainLink } from '../shared';
import { PeopleFacts, ProfileFactDetails } from '../../catalogue/people-facts/visit';
import { CharacterPublicReading, type CharacterAssociations } from '../../catalogue/character-public-reading/view';
import { CharacterReadingBinding } from '../character-reading-binding';
import { OverviewContext } from '../overview-context';
import { ProfileDetailsLink } from './presentation';
import { SubjectDetailContext } from '../reading-overview';
import { OverviewSection } from '../overview-section';

type CharacterOrigin = { realm?: string | undefined; previous?: string | undefined };

/** Supplied facts and the existing bounded associations share one native fact visit. */
export function CharacterReader(input: ProfileReading & CharacterOrigin & { associations?: CharacterAssociations }) {
  const lead = useContext(SubjectDetailContext);
  const reading = { ...input, documents: input.documents ?? input.public.documents };
  const groups = characterGroups(reading.release);
  const documents = (reading.release.types[reading.public.subject.type]?.properties ?? []).filter(
    (id) => reading.release.properties[id]?.datatype === 'document',
  );
  const fields = [...new Set([...Object.values(groups).flat(), ...documents])];
  const identity = [...new Set([...groups.identity, ...documents])];
  const intro = lead
    ? profileFields(reading.release, reading.public, [...identity, 'schema:birthDate', 'schema:gender'], reading.locale)
        .filter(
          (field) => field.facts.length && ['schema:abstract', 'schema:birthDate', 'schema:gender'].includes(field.id),
        )
        .map((field) => field.id)
    : identity;
  const label = pickText(reading.public.subject.labels, reading.locale);
  const Link = reading.link ?? PlainLink;
  const realm = reading.selection?.population.kind === 'realm' ? reading.selection.population.id : reading.realm;
  const o = { locale: reading.locale as never };
  return (
    <CharacterReadingBinding>
      <PeopleFacts reading={reading} fields={fields}>
        <div className="min-w-0 space-y-5 [overflow-wrap:anywhere]" data-slot="character-reader-facts">
          <ProfileFactDetails
            reading={reading}
            primary={
              <>
                <CharacterFacts reading={reading} kind="identity" fields={intro} optional={lead} />
                {!lead && (
                  <CharacterFacts
                    reading={reading}
                    kind="traits"
                    fields={groups.traits.filter((id) => !intro.includes(id))}
                  />
                )}
                {!lead && input.associations && <CharacterPublicReading {...input.associations} />}
              </>
            }
          >
            <nav
              className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-2 text-sm font-medium"
              data-slot="character-reader-destinations"
            >
              <ProfileDetailsLink locale={reading.locale} />
              {!realm && reading.public.subject.context === PAGE_GLOBAL_CONTEXT && (
                <CharacterRelationshipsEntry
                  id={reading.public.subject.id}
                  label={label.text}
                  locale={reading.locale}
                  link={Link}
                />
              )}
              <a
                className="ui-touch-target inline-flex items-center text-primary underline-offset-4 hover:underline"
                href="#connections"
              >
                {m.character_identity_visit_open({}, o)}
              </a>
            </nav>
            {lead && (
              <>
                <CharacterFacts
                  reading={reading}
                  kind="identity"
                  fields={identity.filter((id) => !intro.includes(id))}
                  optional
                />
                <CharacterFacts
                  reading={reading}
                  kind="traits"
                  fields={groups.traits.filter((id) => !intro.includes(id))}
                />
              </>
            )}
            <CharacterFacts
              reading={reading}
              kind="measurements"
              fields={groups.measurements.filter((id) => !intro.includes(id))}
            />
            <CharacterFacts reading={reading} kind="identifiers" fields={groups.identifiers} />

            <CharacterProfileEntry
              id={reading.public.subject.id}
              label={label.text}
              context={reading.public.subject.context}
              realm={realm}
              via={reading.previous}
              locale={reading.locale}
              link={reading.selection ? PlainLink : Link}
            />
          </ProfileFactDetails>
        </div>
      </PeopleFacts>
    </CharacterReadingBinding>
  );
}

function CharacterFacts({
  reading,
  kind,
  fields,
  optional = false,
}: {
  optional?: boolean;
  reading: ProfileReading;
  kind: keyof ReturnType<typeof characterGroups>;
  fields: string[];
}) {
  if (reading.public.subject.type !== 'wd:Q95074') return null;
  const o = { locale: reading.locale as never };
  const titles = {
    identity: m.character_identity({}, o),
    traits: m.character_traits({}, o),
    measurements: m.character_measurements({}, o),
    identifiers: m.character_identifiers({}, o),
  };
  const selected = profileFields(reading.release, reading.public, fields, reading.locale).filter(
    (field) =>
      field.facts.length ||
      reading.public.subject.resolution[field.id] === 'suppressed' ||
      reading.public.subject.resolution[field.id] === 'unresolved',
  );
  // Sparse profiles keep one useful identity state; optional empty groups stay in their native editors.
  if ((optional || kind !== 'identity') && !selected.length) return null;
  return (
    <section className="min-w-0 space-y-4" data-slot={`character-reader-${kind}`}>
      <h3 className={kind === 'identity' ? 'sr-only' : 'text-base font-semibold tracking-tight'}>{titles[kind]}</h3>
      {selected.length ? (
        <ProfileFields fields={selected} reading={reading} />
      ) : (
        <p className="text-muted-foreground" role="status">
          {fields.length ? m.people_biography_absent({}, o) : m.people_biography_unsupported({}, o)}
        </p>
      )}
    </section>
  );
}

export function CharacterOverview({
  source,
  viewer,
  load,
  release,
  ...reading
}: Omit<ProfileReading, 'release'> &
  CharacterOrigin & {
    source: object;
    viewer: string | null;
    release?: ProfileReading['release'] | undefined;
    load?: PersonDefinitionsLoader;
  }) {
  const overview = useContext(OverviewContext);
  const lead = useContext(SubjectDetailContext);
  const lifetime = useSubjectCommunityReading({
    source,
    reader: viewer,
    spoiler: reading.reader?.spoilerLevel,
    suitability: reading.reader?.suitability,
    descriptor: JSON.stringify([
      reading.public.subject.id,
      reading.public.subject.type,
      reading.public.subject.context,
      reading.locale,
      overview?.realm,
      overview?.context,
      overview?.releaseDigest,
      release,
    ]),
  });
  const heading = useRef<HTMLHeadingElement>(null);
  const focused = useRef<EventTarget | null>(null);
  useLayoutEffect(() => {
    if (focused.current instanceof Element && !focused.current.isConnected && document.activeElement === document.body)
      heading.current?.focus();
  }, [lifetime.key, lifetime.available]);
  return (
    <OverviewSection
      data-slot="character-reader"
      headingId="character-profile"
      className={lead ? '[&>[data-slot=subject-section-heading]]:sr-only' : undefined}
      headingProps={{ ref: heading, tabIndex: -1 }}
      title={m.showcase_people_character({}, { locale: reading.locale as never })}
      onFocusCapture={(event) => {
        focused.current = event.target;
      }}
    >
      {lifetime.available ? (
        <ProfileDefinitions key={lifetime.key} locale={reading.locale} load={load} release={release}>
          {(definitions) => <CharacterReader {...reading} release={definitions} associations={{ source, viewer }} />}
        </ProfileDefinitions>
      ) : (
        <p role="status">{m.candidate_value_unavailable({}, { locale: reading.locale as never })}</p>
      )}
    </OverviewSection>
  );
}

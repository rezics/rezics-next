import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ResourceIdentifier } from '../../resource-identifier';
import { StatementSummary, StatementTechnicalDetails } from './statement-summary';
import { CreateTermsReview, type EditCreateTerm } from './create-terms-review';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { pickText } from '@rezics/composition';
import { m } from '../../paraglide/messages.js';
import type { StatementFieldsRead } from './statement-editor-view';
import type { GameItem, GameRead } from './game-profile';
import {
  gameCreateGrain,
  gameCreateHolder,
  gameCreateNativeContent,
  gameCreateUnsupported,
  type GameCreateRow,
} from './game-create-review-model';

const wrap = 'ui-control';

function grainText(grain: ReturnType<typeof gameCreateGrain>, locale: string) {
  const o = { locale: locale as never };
  return grain === 'release'
    ? m.game_profile_review_grain_release({}, o)
    : grain === 'addon'
      ? m.game_profile_review_grain_addon({}, o)
      : m.game_profile_review_grain_work({}, o);
}

export function GameCreateReview({
  item,
  rows,
  read,
  related = read.public?.related ?? {},
  locale,
  stale,
  editTerm,
  onJump,
}: {
  item: GameItem;
  rows: readonly GameCreateRow[];
  read: Extract<GameRead, { ok: true }>;
  related?: StatementFieldsRead['public']['related'];
  locale: string;
  stale: boolean;
  editTerm: EditCreateTerm;
  onJump: (id: string) => void;
}) {
  const o = { locale: locale as never };
  const type = read.release.types[item.type];
  const label = pickText(type?.labels ?? {}, locale);
  const grain = gameCreateGrain(item.type);
  const bases = type?.bases ?? [];
  const unsupported = gameCreateUnsupported(item, read.release);
  if (unsupported.length) return <p role="status">{m.game_profile_review_unsupported({}, o)}</p>;
  const context: StatementFieldsRead = {
    release: read.release,
    source: null,
    public: { related, subject: { type: item.type } },
  };
  const holders = new Map<string, GameCreateRow[]>();
  for (const row of rows) {
    const property = row.statement.property.id;
    const list = holders.get(property) ?? [];
    list.push(row);
    holders.set(property, list);
  }
  return (
    <section
      data-game-create-review
      className="min-w-0 space-y-4 border-t border-border pt-4"
      aria-label={m.game_profile_review_title({}, o)}
    >
      <ContentItemHeading level={2} className="text-lg font-semibold">
        {m.game_profile_review_title({}, o)}
      </ContentItemHeading>
      <p className="text-sm text-muted-foreground">{m.game_profile_review_intro({}, o)}</p>
      <p className="text-sm text-muted-foreground">{m.game_profile_review_independent({}, o)}</p>
      {stale && (
        <p role="status" className="text-sm">
          {m.game_profile_review_stale({}, o)}
        </p>
      )}
      <div className="min-w-0 space-y-2">
        <h3 className="text-sm font-semibold">{m.game_profile_review_type({}, o)}</h3>
        <p lang={label.lang ?? undefined}>{label.text || item.type}</p>
        <p className="text-sm">{grainText(grain, locale)}</p>
        {label.lang && (
          <p className="text-sm text-muted-foreground">
            {m.game_profile_review_type_language({ language: label.lang }, o)}
          </p>
        )}
        <Button type="button" variant="outline" className={wrap} onClick={() => onJump('create-type')}>
          {m.game_profile_review_open({}, o)}
        </Button>
      </div>
      <CreateTermsReview
        terms={item}
        heading={m.game_profile_review_terms({}, o)}
        locale={locale}
        editTerm={editTerm}
      />
      <div className="min-w-0 space-y-3">
        <h3 className="text-sm font-semibold">{m.game_profile_review_facts({}, o)}</h3>
        {Object.entries(item.statements).map(([property, statements]) => {
          const name = pickText(read.release.properties[property]?.labels ?? {}, locale);
          return (
            <ContentItemFrame key={property} as="div" className="min-w-0 space-y-3 rounded-xl bg-muted/30 p-4">
              <ContentItemHeading level={3} className="text-base font-semibold" lang={name.lang ?? undefined}>
                {name.text || property}
              </ContentItemHeading>
              {statements.map((statement, index) => {
                const row = holders.get(property)?.[index];
                return (
                  <div key={row?.key ?? `${property}-${index}`} className="min-w-0 space-y-2">
                    <StatementSummary labelled groupedDetails statement={statement} read={context} locale={locale} />
                    <Button
                      type="button"
                      variant="outline"
                      className={wrap}
                      onClick={() => onJump(row ? `${gameCreateHolder(row.key)}-fact` : 'create-type')}
                    >
                      {m.game_profile_review_open({}, o)}
                    </Button>
                  </div>
                );
              })}
            </ContentItemFrame>
          );
        })}
      </div>
      <NativeDisclosure
        label={m.catalogue_creation_technical_details({}, o)}
        className="min-w-0 text-sm text-muted-foreground"
      >
        <div className="flex flex-wrap items-baseline gap-x-2">
          {m.game_profile_review_type({}, o)}
          <ResourceIdentifier full value={item.type} label={m.game_profile_review_type({}, o)} locale={locale} />
        </div>
        {!!bases.length && <p>{m.game_profile_review_bases({ bases: bases.join(', ') }, o)}</p>}
        {Object.values(item.statements)
          .flat()
          .map((statement, index) => (
            <StatementTechnicalDetails
              key={index}
              statement={statement}
              release={read.release}
              locale={locale}
              detail={(part) => {
                const field = read.release.properties[part.property.id];
                if (!field || field.disclosure) return null;
                const datatype = field.datatype;
                const native = gameCreateNativeContent(part, datatype);
                return (
                  <>
                    {datatype && <code>{datatype}</code>}
                    {native &&
                      (datatype === 'wikibase-item' ? (
                        <ResourceIdentifier
                          full
                          value={native}
                          label={m.game_classification_target({}, o)}
                          locale={locale}
                        />
                      ) : (
                        <code className="wrap-anywhere">{native}</code>
                      ))}
                  </>
                );
              }}
            />
          ))}
      </NativeDisclosure>
    </section>
  );
}

import { useId, useState, type ReactNode } from 'react';
import { Cover, type CoverProps } from '@rezics/ui/cover';
import { CircleHelp, Mars, Venus } from 'lucide-react';
import { Toggle } from '@rezics/ui/shadcn/toggle';
import { choiceGroupClass, choiceItemClass, choiceToggleClass } from '@rezics/ui/choice-controls';
import { ToggleGroup, ToggleGroupItem } from '@rezics/ui/shadcn/toggle-group';
import { m } from '../../../paraglide/messages.js';
import { coverSrc } from '../../../media/cover-src';
import { defaultReader, type Reader } from '../../../subject/reader';
import { PlainLink, type PageLink } from '../shared';

export type CharacterFactValue = { text: string; href?: string; lang?: string; spoiler?: boolean };
export type CharacterDetail = {
  original?: string;
  originalLanguage?: string;
  facts: { label: string; values: CharacterFactValue[]; stack?: boolean; sexual?: boolean }[];
  description?: { text: string; lang?: string };
};
export type VisualNovelCharacter = CharacterDetail & {
  key: string;
  id: string;
  name: string;
  lang?: string;
  role: 'protagonists' | 'main' | 'side' | 'appearance' | 'other';
  identity?: string;
  href: string;
  portrait: CoverProps['cover'] | false;
  portraitRatio?: NonNullable<CoverProps['ratio']>;
};

export type CharacterSpoilerLevel = Reader['spoilerLevel'];
const levels: readonly CharacterSpoilerLevel[] = [0, 1, 2];
const groups = ['protagonists', 'main', 'side', 'appearance', 'other'] as const;
const copy = {
  en: [
    'Protagonists',
    'Main characters',
    'Side characters',
    'Make an appearance',
    'Other characters',
    'Side character',
    'Show sexual traits',
    'Description',
  ],
  'zh-Hant': ['主角', '主要角色', '配角', '登場角色', '其他角色', '配角', '顯示性相關特徵', '介紹'],
  'zh-Hans': ['主角', '主要角色', '配角', '登场角色', '其他角色', '配角', '显示性相关特征', '介绍'],
  ja: [
    '主人公',
    '主要キャラクター',
    '脇役',
    '登場キャラクター',
    'その他のキャラクター',
    '脇役',
    '性的な特徴を表示',
    '紹介',
  ],
  ko: ['주인공', '주요 등장인물', '조연', '등장인물', '기타 등장인물', '조연', '성적 특성 표시', '설명'],
  de: [
    'Protagonisten',
    'Hauptfiguren',
    'Nebenfiguren',
    'Weitere Auftritte',
    'Sonstige Figuren',
    'Nebenfigur',
    'Sexuelle Merkmale zeigen',
    'Beschreibung',
  ],
  es: [
    'Protagonistas',
    'Personajes principales',
    'Personajes secundarios',
    'Otras apariciones',
    'Otros personajes',
    'Personaje secundario',
    'Mostrar rasgos sexuales',
    'Descripción',
  ],
  fr: [
    'Protagonistes',
    'Personnages principaux',
    'Personnages secondaires',
    'Autres apparitions',
    'Autres personnages',
    'Personnage secondaire',
    'Afficher les traits sexuels',
    'Description',
  ],
} as const;

function CharacterRow({
  row,
  locale,
  suitability,
  link: Link,
  showSexual,
  descriptionLabel,
}: {
  row: VisualNovelCharacter;
  locale: string;
  suitability: Reader['suitability'];
  link: PageLink;
  showSexual: boolean;
  descriptionLabel: string;
}) {
  const o = { locale: locale as never };
  const facts = row.facts.filter((fact) => !fact.sexual || showSexual);
  const SexIcon = row.identity === 'Sex: Male' ? Mars : row.identity === 'Sex: Female' ? Venus : CircleHelp;
  return (
    <li
      data-slot="visual-novel-character"
      data-character={row.id}
      className={
        row.portrait
          ? 'grid min-w-0 grid-cols-[minmax(0,28%)_minmax(0,1fr)] gap-4 py-5 sm:grid-cols-[minmax(0,24%)_minmax(0,1fr)] sm:gap-5 sm:py-6'
          : 'min-w-0 py-3'
      }
    >
      {row.portrait && (
        <div className="min-w-0">
          <Cover
            subject={{ id: row.id, title: row.name, types: ['wd:Q95074'] }}
            cover={row.portrait}
            src={coverSrc}
            suitability={suitability}
            size="lg"
            maxBlockSize={300}
            ratio={row.portraitRatio ?? '17:20'}
            decorative
            frameClassName="max-w-full [&_[data-slot=cover-placeholder-title]]:hidden"
            labels={{
              withheld: m.subject_cover_withheld({}, o),
              reveal: m.subject_cover_reveal({}, o),
              credit: m.subject_cover_credit({}, o),
              via: m.subject_cover_via({}, o),
            }}
          />
        </div>
      )}
      <article className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
        <h3 className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-lg font-semibold">
          <Link
            className="inline-flex min-h-11 items-center rounded-sm text-primary underline underline-offset-4 hover:decoration-2 md:pointer-fine:min-h-8"
            target="_blank"
            rel="noopener noreferrer"
            href={row.href}
            lang={row.lang}
          >
            {row.name}
          </Link>
          {row.original && (
            <span lang={row.originalLanguage} className="text-sm font-normal text-muted-foreground">
              {row.original}
            </span>
          )}
          {row.identity && (
            <span
              role="img"
              aria-label={row.identity}
              title={row.identity}
              className="ms-auto self-center text-muted-foreground"
            >
              <SexIcon aria-hidden="true" className="size-4" />
            </span>
          )}
        </h3>
        {!!facts.length && (
          <dl className="divide-y divide-border/60 text-sm">
            {facts.map((fact, index) => (
              <div key={index} className="grid min-w-0 grid-cols-[minmax(0,6rem)_minmax(0,1fr)] gap-x-3 py-1.5">
                <dt className="font-medium text-muted-foreground">{fact.label}</dt>
                <dd className={fact.stack ? 'space-y-0.5' : undefined}>
                  {fact.values.map((entry, index) => {
                    const Item = fact.stack ? 'div' : 'span';
                    return (
                      <Item
                        key={index}
                        lang={entry.lang}
                        className={entry.spoiler ? 'text-muted-foreground' : undefined}
                      >
                        {!fact.stack && index > 0 ? ', ' : null}
                        {entry.href ? (
                          <Link className="text-primary underline-offset-3 hover:underline" href={entry.href}>
                            {entry.text}
                          </Link>
                        ) : (
                          entry.text
                        )}
                      </Item>
                    );
                  })}
                </dd>
              </div>
            ))}
          </dl>
        )}
        {row.description && (
          <div className="space-y-1 border-t border-border pt-3">
            <h4 className="font-medium">{descriptionLabel}</h4>
            <p lang={row.description.lang} className="text-sm leading-relaxed text-muted-foreground">
              {row.description.text}
            </p>
          </div>
        )}
      </article>
    </li>
  );
}

export function VisualNovelCharacters({
  characters,
  locale,
  reader = defaultReader,
  link = PlainLink,
  attribution,
  empty,
}: {
  characters: (level: CharacterSpoilerLevel) => readonly VisualNovelCharacter[];
  locale: string;
  reader?: Reader;
  link?: PageLink;
  attribution?: ReactNode;
  empty?: ReactNode;
}) {
  const controlId = useId();
  const [level, setLevel] = useState<CharacterSpoilerLevel>(reader.spoilerLevel);
  const [sexual, setSexual] = useState(false);
  const visible = characters(level);
  const groupLabels = copy[locale as keyof typeof copy] ?? copy.en;
  const o = { locale: locale as never };
  const levelLabels = [
    m.settings_spoiler_0_title({}, o),
    m.settings_spoiler_1_title({}, o),
    m.settings_spoiler_2_title({}, o),
  ];
  return (
    <div data-slot="visual-novel-characters" data-spoiler-level={level} className="min-w-0 space-y-7">
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup
          aria-label={m.settings_spoiler_legend({}, o)}
          value={[String(level)]}
          onValueChange={(active) => {
            const next = levels.find((option) => String(option) === active[0]);
            if (next !== undefined) {
              setLevel(next);
              setSexual(false);
            }
          }}
          variant="outline"
          spacing={0}
          className={choiceGroupClass}
        >
          {levels.map((option) => (
            <ToggleGroupItem key={option} value={String(option)} className={choiceItemClass}>
              {levelLabels[option]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {level > 0 && visible.some((row) => row.facts.some((fact) => fact.sexual)) && (
          <Toggle variant="outline" className={choiceToggleClass} pressed={sexual} onPressedChange={setSexual}>
            {groupLabels[6]}
          </Toggle>
        )}
      </div>
      {!visible.length && (empty ?? <p role="status">{m.subject_relation_empty_page({}, o)}</p>)}
      {groups.map((group, index) => {
        const rows = visible.filter((row) => row.role === group);
        if (!rows.length) return null;
        const title = group === 'side' && rows.length === 1 ? groupLabels[5] : groupLabels[index];
        const headingId = `${controlId}-${group}`;
        return (
          <section
            key={group}
            aria-labelledby={headingId}
            data-character-group={group}
            className="min-w-0 border-t border-border pt-4"
          >
            <h2 id={headingId} className="text-xl font-semibold tracking-tight">
              {title}
            </h2>
            <ul className="max-w-[50rem] min-w-0 divide-y divide-border">
              {rows.map((row) => (
                <CharacterRow
                  key={row.key}
                  row={row}
                  locale={locale}
                  suitability={reader.suitability}
                  link={link}
                  showSexual={sexual}
                  descriptionLabel={groupLabels[7]}
                />
              ))}
            </ul>
          </section>
        );
      })}
      {attribution}
    </div>
  );
}

import { useId, useState, useRef, useEffect, type ReactNode } from 'react';
import { useRouter } from '@tanstack/react-router';
import { characterReturn } from '../../catalogue/game-content-visit';
import { Button } from '@rezics/ui/shadcn/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@rezics/ui/shadcn/collapsible';
import { Cover, type CoverProps } from '@rezics/ui/cover';
import { ChevronDown, CircleHelp, Mars, Venus } from 'lucide-react';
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
  voices?: (CharacterFactValue & { languages?: string[] })[];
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
  ],
  'zh-Hant': ['主角', '主要角色', '配角', '登場角色', '其他角色', '配角', '顯示性相關特徵'],
  'zh-Hans': ['主角', '主要角色', '配角', '登场角色', '其他角色', '配角', '显示性相关特征'],
  ja: ['主人公', '主要キャラクター', '脇役', '登場キャラクター', 'その他のキャラクター', '脇役', '性的な特徴を表示'],
  ko: ['주인공', '주요 등장인물', '조연', '등장인물', '기타 등장인물', '조연', '성적 특성 표시'],
  de: [
    'Protagonisten',
    'Hauptfiguren',
    'Nebenfiguren',
    'Weitere Auftritte',
    'Sonstige Figuren',
    'Nebenfigur',
    'Sexuelle Merkmale zeigen',
  ],
  es: [
    'Protagonistas',
    'Personajes principales',
    'Personajes secundarios',
    'Otras apariciones',
    'Otros personajes',
    'Personaje secundario',
    'Mostrar rasgos sexuales',
  ],
  fr: [
    'Protagonistes',
    'Personnages principaux',
    'Personnages secondaires',
    'Autres apparitions',
    'Autres personnages',
    'Personnage secondaire',
    'Afficher les traits sexuels',
  ],
} as const;

function CharacterRow({
  row,
  locale,
  suitability,
  link: Link,
  showSexual,
  duplicate,
}: {
  row: VisualNovelCharacter;
  locale: string;
  suitability: Reader['suitability'];
  link: PageLink;
  showSexual: boolean;
  duplicate: boolean;
}) {
  const o = { locale: locale as never };
  const article = useRef<HTMLElement>(null);
  const router = useRouter({ warn: false });
  useEffect(() => {
    const source = characterReturn(router ? '#' + router.state.location.hash : window.location.hash);
    if (!source || source.statement !== row.key || source.character !== row.id || !article.current) return;
    const link = article.current.querySelector<HTMLAnchorElement>(
      source.voice ? 'a[href*="/subjects/' + source.voice + '/"]' : 'h3 a',
    );
    link?.focus({ preventScroll: true });
    link?.scrollIntoView?.({ block: 'center' });
  }, [row.id, row.key, router]);
  const facts = row.facts.filter((fact) => !fact.sexual || showSexual);
  const voices = row.voices ?? [];
  const preview = duplicate && row.description?.text;
  const hasDetails =
    !!(row.description && !preview) || facts.length > 2 || facts.some((fact) => fact.stack || fact.values.length > 2);
  const SexIcon = row.identity === 'Sex: Male' ? Mars : row.identity === 'Sex: Female' ? Venus : CircleHelp;
  const factsList = !!facts.length && (
    <dl className="divide-y divide-border/60 text-sm">
      {facts.map((fact, index) => (
        <div key={index} className="grid min-w-0 grid-cols-[minmax(0,min(6rem,34%))_minmax(0,1fr)] gap-x-3 py-1.5">
          <dt className="font-medium text-muted-foreground">{fact.label}</dt>
          <dd className={fact.stack ? 'space-y-0.5' : undefined}>
            {fact.values.map((entry, index) => {
              const Item = fact.stack ? 'div' : 'span';
              return (
                <Item key={index} lang={entry.lang} className={entry.spoiler ? 'text-muted-foreground' : undefined}>
                  {!fact.stack && index > 0 ? ', ' : null}
                  {entry.href ? (
                    <Link className="text-primary underline-offset-3 hover:underline" href={entry.href}>
                      <bdi>{entry.text}</bdi>
                    </Link>
                  ) : (
                    <bdi>{entry.text}</bdi>
                  )}
                </Item>
              );
            })}
          </dd>
        </div>
      ))}
    </dl>
  );
  return (
    <li
      data-slot="visual-novel-character"
      data-character={row.id}
      className={
        row.portrait
          ? 'grid min-w-0 grid-cols-[minmax(0,min(20%,5rem))_minmax(0,1fr)] gap-3 py-3 sm:gap-5'
          : 'min-w-0 py-2 md:pointer-fine:py-2.5'
      }
    >
      {row.portrait && (
        <div className="min-w-0">
          <Cover
            subject={{ id: row.id, title: row.name, types: ['wd:Q95074'] }}
            cover={row.portrait}
            src={coverSrc}
            suitability={suitability}
            size="sm"
            maxBlockSize={112}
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
      <article ref={article} className="@container min-w-0 wrap-anywhere">
        <Collapsible
          key={showSexual ? 'revealed' : 'ordinary'}
          className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-x-2"
        >
          <div className="grid min-w-0 items-baseline gap-x-5 @2xl:grid-cols-2">
            <h3 className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5 text-base font-semibold">
              <Link
                className="inline-flex min-h-11 max-w-full items-center rounded-sm text-primary underline underline-offset-4 hover:decoration-2 focus-visible:outline-2 focus-visible:outline-ring md:pointer-fine:min-h-8"
                href={row.href}
                lang={row.lang}
              >
                <bdi>{row.name}</bdi>
                {preview && <span className="sr-only"> {preview}</span>}
              </Link>
              <span className="inline-flex min-w-0 items-center gap-2 empty:hidden">
                {row.original && (
                  <bdi lang={row.originalLanguage} className="text-sm font-normal text-muted-foreground">
                    {row.original}
                  </bdi>
                )}
                {row.identity && (
                  <span
                    role="img"
                    aria-label={row.identity}
                    title={row.identity}
                    className="self-center text-muted-foreground"
                  >
                    <SexIcon aria-hidden="true" className="size-4" />
                  </span>
                )}
              </span>
            </h3>
            {voices.length > 0 && (
              <dl className="flex min-w-0 flex-wrap items-baseline gap-x-3 text-sm">
                <dt className="text-muted-foreground">{m.subject_character_voice({}, o)}</dt>
                {voices.map((voice, i) => (
                  <dd key={i} className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                    {voice.href ? (
                      <Link
                        className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4 hover:decoration-2 md:pointer-fine:min-h-8"
                        href={voice.href}
                        lang={voice.lang}
                      >
                        <bdi>{voice.text}</bdi>
                      </Link>
                    ) : (
                      <bdi lang={voice.lang}>{voice.text}</bdi>
                    )}
                    {voice.languages?.map((language) => (
                      <bdi key={language} className="text-muted-foreground">
                        {language}
                      </bdi>
                    ))}
                  </dd>
                ))}
              </dl>
            )}
          </div>
          {hasDetails && (
            <CollapsibleTrigger
              render={
                <Button type="button" size="sm" variant="ghost" className="ui-touch-target group self-start text-sm" />
              }
            >
              <span className="@max-2xl:sr-only">{m.subject_details({}, o)}</span>
              <span className="sr-only"> · {row.name}</span>
              <ChevronDown aria-hidden className="size-4 group-aria-expanded:rotate-180" />
            </CollapsibleTrigger>
          )}
          {preview && (
            <p lang={row.description?.lang} className="col-span-full mt-1 max-w-prose text-sm leading-relaxed">
              {preview}
            </p>
          )}
          {hasDetails ? (
            <CollapsibleContent className="col-span-full mt-2 max-w-[50rem]">
              {row.description && !preview && (
                <p lang={row.description.lang} className="mb-2 max-w-prose text-sm leading-relaxed">
                  {row.description.text}
                </p>
              )}
              {factsList}
            </CollapsibleContent>
          ) : (
            <div className="col-span-full empty:hidden">{factsList}</div>
          )}
        </Collapsible>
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
    <div data-slot="visual-novel-characters" data-spoiler-level={level} className="min-w-0 space-y-4">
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
          className={choiceGroupClass + ' max-sm:w-full max-sm:[&>button]:flex-1'}
        >
          {levels.map((option) => (
            <ToggleGroupItem
              key={option}
              value={String(option)}
              className={choiceItemClass + ' text-balance max-sm:px-1!'}
            >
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
            <ul className="min-w-0 divide-y divide-border">
              {rows.map((row) => (
                <CharacterRow
                  key={level + row.key}
                  row={row}
                  locale={locale}
                  suitability={reader.suitability}
                  link={link}
                  showSexual={sexual}
                  duplicate={rows.some(
                    (other) => other.key !== row.key && other.name === row.name && other.original === row.original,
                  )}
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

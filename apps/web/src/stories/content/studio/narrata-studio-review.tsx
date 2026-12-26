import { useEffect, useId, useState } from 'react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/shell';
import { StudioWorkspace, type StudioWorkspaceProps } from '../../../studio';
import { PatternStory } from '../../page';
import {
  chaptersPerDistrict,
  chaptersPerSection,
  createStormLedgerStudio,
  sectionsPerDistrict,
  stormLedgerChapter,
  stormLedgerChapterCount,
  stormLedgerDistricts,
  type StormLedgerLanguage,
} from './narrata-studio-fixture';

const navigation = {
  en: { district: 'District', section: 'Section', chapter: 'Chapter', language: 'Chapter language' },
  'zh-Hans': { district: '地区', section: '分区', chapter: '章节', language: '章节语言' },
};

export function NarrataStudioReview() {
  const [fixture] = useState(createStormLedgerStudio);
  const [chapter, setChapter] = useState(1);
  const [languageOverride, setLanguage] = useState<StormLedgerLanguage>();
  const interfaceLanguage = getLocale().startsWith('zh') ? 'zh-Hans' : 'en';
  const language = languageOverride ?? interfaceLanguage;
  const labels = navigation[interfaceLanguage];
  const [prepared, setPrepared] = useState<{ key: string; workspace: StudioWorkspaceProps | null }>();
  const id = useId();
  const key = `${chapter}:${language}`;
  const district = Math.floor((chapter - 1) / chaptersPerDistrict);
  const section = Math.floor(((chapter - 1) % chaptersPerDistrict) / chaptersPerSection);
  const firstChapter = district * chaptersPerDistrict + section * chaptersPerSection + 1;

  useEffect(() => {
    const controller = new AbortController();
    void fixture.openChapter(chapter, language, controller.signal).then(
      (workspace) => {
        if (!controller.signal.aborted) setPrepared({ key, workspace });
      },
      () => {
        if (!controller.signal.aborted) setPrepared({ key, workspace: null });
      },
    );
    return () => controller.abort();
  }, [chapter, fixture, key, language]);

  return (
    <PatternStory path="/studio" visitor="Signed In">
      <AppShell>
        <div className="min-w-0">
          <header className="mx-auto max-w-6xl border-b px-4 py-1 sm:px-6">
            <NativeDisclosure
              label={
                interfaceLanguage === 'en'
                  ? `Browse ${stormLedgerChapterCount.toLocaleString('en')} chapters and languages`
                  : `浏览 ${stormLedgerChapterCount.toLocaleString('zh-Hans')} 章及语言版本`
              }
            >
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="min-w-0 space-y-1">
                  <label htmlFor={`${id}-district`} className="text-sm">
                    {labels.district}
                  </label>
                  <NativeSelect
                    id={`${id}-district`}
                    className="w-full"
                    value={district}
                    onChange={(event) => setChapter(Number(event.currentTarget.value) * chaptersPerDistrict + 1)}
                  >
                    {stormLedgerDistricts.map((name, index) => (
                      <NativeSelectOption key={name.en} value={index}>
                        {name[language]}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
                <div className="min-w-0 space-y-1">
                  <label htmlFor={`${id}-section`} className="text-sm">
                    {labels.section}
                  </label>
                  <NativeSelect
                    id={`${id}-section`}
                    className="w-full"
                    value={section}
                    onChange={(event) =>
                      setChapter(
                        district * chaptersPerDistrict + Number(event.currentTarget.value) * chaptersPerSection + 1,
                      )
                    }
                  >
                    {Array.from({ length: sectionsPerDistrict }, (_, index) => (
                      <NativeSelectOption key={index} value={index}>
                        {index === 0 && district === 0
                          ? language === 'en'
                            ? 'The First Warning'
                            : '第一次警报'
                          : language === 'en'
                            ? `Survey section ${index + 1}`
                            : `勘测分区 ${index + 1}`}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
                <div className="min-w-0 space-y-1">
                  <label htmlFor={`${id}-chapter`} className="text-sm">
                    {labels.chapter}
                  </label>
                  <NativeSelect
                    id={`${id}-chapter`}
                    className="w-full"
                    value={chapter}
                    onChange={(event) => setChapter(Number(event.currentTarget.value))}
                  >
                    {Array.from({ length: chaptersPerSection }, (_, index) => {
                      const number = firstChapter + index;
                      return (
                        <NativeSelectOption key={number} value={number}>
                          {stormLedgerChapter(number, language)}
                        </NativeSelectOption>
                      );
                    })}
                  </NativeSelect>
                </div>
                <div className="min-w-0 space-y-1">
                  <label htmlFor={`${id}-language`} className="text-sm">
                    {labels.language}
                  </label>
                  <NativeSelect
                    id={`${id}-language`}
                    className="w-full"
                    value={language}
                    onChange={(event) => setLanguage(event.currentTarget.value === 'zh-Hans' ? 'zh-Hans' : 'en')}
                  >
                    <NativeSelectOption value="en" lang="en">
                      English
                    </NativeSelectOption>
                    <NativeSelectOption value="zh-Hans" lang="zh-Hans">
                      简体中文
                    </NativeSelectOption>
                  </NativeSelect>
                </div>
              </div>
            </NativeDisclosure>
          </header>
          {prepared?.key !== key ? (
            <p role="status" className="px-4 py-6">
              {m.studio_workspace_opening()}
            </p>
          ) : prepared.workspace ? (
            <StudioWorkspace key={key} {...prepared.workspace} />
          ) : (
            <p role="alert" className="px-4 py-6">
              {m.error_message()}
            </p>
          )}
        </div>
      </AppShell>
    </PatternStory>
  );
}

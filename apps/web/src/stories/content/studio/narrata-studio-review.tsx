import { useEffect, useState } from 'react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ChoiceField } from '@rezics/ui/choice-field';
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
                <ChoiceField
                  label={labels.district}
                  value={String(district)}
                  onValueChange={(value) => setChapter(Number(value) * chaptersPerDistrict + 1)}
                  items={stormLedgerDistricts.map((name, index) => ({
                    value: String(index),
                    label: name[language],
                    lang: language,
                  }))}
                />
                <ChoiceField
                  label={labels.section}
                  value={String(section)}
                  onValueChange={(value) =>
                    setChapter(district * chaptersPerDistrict + Number(value) * chaptersPerSection + 1)
                  }
                  items={Array.from({ length: sectionsPerDistrict }, (_, index) => ({
                    value: String(index),
                    lang: language,
                    label:
                      index === 0 && district === 0
                        ? language === 'en'
                          ? 'The First Warning'
                          : '第一次警报'
                        : language === 'en'
                          ? `Survey section ${index + 1}`
                          : `勘测分区 ${index + 1}`,
                  }))}
                />
                <ChoiceField
                  label={labels.chapter}
                  value={String(chapter)}
                  onValueChange={(value) => setChapter(Number(value))}
                  items={Array.from({ length: chaptersPerSection }, (_, index) => ({
                    value: String(firstChapter + index),
                    label: stormLedgerChapter(firstChapter + index, language),
                    lang: language,
                  }))}
                />
                <ChoiceField
                  label={labels.language}
                  value={language}
                  onValueChange={setLanguage}
                  items={[
                    { value: 'en', lang: 'en', label: 'English' },
                    { value: 'zh-Hans', lang: 'zh-Hans', label: '简体中文' },
                  ]}
                />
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

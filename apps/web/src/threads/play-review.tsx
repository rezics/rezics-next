import { useRef, useState } from 'react';
import { playReviewFilter, playReviewLine } from '@rezics/composition';
import { withDocumentIds, type DocumentNode } from '@rezics/document';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Input } from '@rezics/ui/shadcn/input';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';

const labels: Record<string, [string, string, string, string]> = {
  en: [
    'Play details',
    'Only include details you want readers to see. Enter the play date. Other fields are optional. Never include keys or receipts.',
    'Match player-reported dates and exact values. Leave fields blank for any value.',
    'Last 30 days',
  ],
  de: [
    'Spielangaben',
    'Nur Angaben für Lesende eintragen. Außer dem Spieldatum ist alles optional. Keine Schlüssel oder Belege teilen.',
    'Spieldaten und genaue Angaben der Spielenden. Leere Felder gelten für alle Werte.',
    'Letzte 30 Tage',
  ],
  fr: [
    'Conditions de jeu',
    'Indiquez la date de jeu. Les autres champs sont facultatifs et visibles par les lecteurs. Ne partagez ni clé ni reçu.',
    'Dates et valeurs exactes déclarées par les joueurs. Laissez les champs vides pour tout inclure.',
    '30 derniers jours',
  ],
  es: [
    'Datos de la partida',
    'Indica la fecha de juego. Los demás campos son opcionales y visibles para los lectores. No compartas claves ni recibos.',
    'Fechas y valores exactos declarados por los jugadores. Deja campos en blanco para admitir cualquier valor.',
    'Últimos 30 días',
  ],
  ja: [
    'プレイ情報',
    'プレイ日を入力してください。他の項目は任意です。読者に見せる内容だけを入力し、キーや領収書は含めないでください。',
    'プレイヤー申告の日付と完全一致する項目で検索します。空欄はすべて対象です。',
    '過去30日間',
  ],
  ko: [
    '플레이 정보',
    '플레이 날짜를 입력하세요. 다른 항목은 선택 사항입니다. 독자에게 보여줄 정보만 입력하고 키나 영수증은 제외하세요.',
    '플레이어가 직접 입력한 날짜와 정확히 일치하는 값으로 찾습니다. 빈칸은 제한하지 않습니다.',
    '최근 30일',
  ],
  'zh-Hans': [
    '游玩信息',
    '请输入游玩日期，其他项目可选。只填写愿意分享给读者的信息，勿附密钥或收据。',
    '按玩家填写的游玩日期和确切值查找，留空表示不限。',
    '最近 30 天',
  ],
  'zh-Hant': [
    '遊玩資訊',
    '請輸入遊玩日期，其他項目可選。只填寫願意分享給讀者的資訊，勿附金鑰或收據。',
    '依玩家填寫的遊玩日期和確切值尋找，留空表示不限。',
    '最近 30 天',
  ],
};

export function gameReviewType(type: string | undefined) {
  return !!type && ['schema:VideoGame', 'wd:Q209163', 'wd:Q20631656', 'rezics:GameEdition'].includes(type);
}

const blank = { from: '', through: '', platform: '', language: '', build: '', device: '', minutes: '', source: '' };

type Props = { locale: string } & (
  | { mode: 'insert'; append: (blocks: readonly DocumentNode[]) => boolean }
  | { mode: 'search'; query: string | undefined; apply: (q: string) => void }
);

export function PlayReview(props: Props) {
  const [heading, privacy, match, recent] = labels[props.locale] ?? labels.en!;
  const active = props.mode === 'search' ? playReviewFilter(props.query) : undefined;
  const [values, set] = useState({ ...blank, ...active });
  const [failed, fail] = useState(false);
  const details = useRef<HTMLDetailsElement>(null);
  const search = props.mode === 'search';
  const line = playReviewLine(values, search);
  const minutes = values.minutes.trim();
  const text = [
    line,
    values.device.trim(),
    minutes && `${minutes} ${m.footprint_review_minutes()}`,
    values.source.trim(),
  ]
    .filter(Boolean)
    .join(' · ');
  function field(name: keyof typeof blank, label: string, type = 'text') {
    return (
      <label className="min-w-0 space-y-1">
        <span>{label}</span>
        <Input
          type={type}
          value={values[name]}
          maxLength={name === 'device' || name === 'source' ? 96 : 24}
          min={name === 'minutes' ? 0 : undefined}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.preventDefault();
          }}
          onChange={(e) => set({ ...values, [name]: e.currentTarget.value })}
        />
      </label>
    );
  }
  function submit() {
    if (!line) return;
    if (props.mode === 'search') {
      props.apply(line);
      return;
    }
    const blocks = withDocumentIds({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
    }).content;
    const ok = !!blocks && props.append(blocks);
    fail(!ok);
    if (ok) {
      set(blank);
      if (details.current) {
        details.current.open = false;
        details.current.querySelector('summary')?.focus();
      }
    }
  }
  return (
    <details className="my-2 min-w-0 text-sm" ref={details} open={active ? true : undefined}>
      <NativeDisclosureSummary className="min-h-11 cursor-pointer content-center font-medium">
        {heading}
      </NativeDisclosureSummary>
      <p className="mb-3 text-muted-foreground">{search ? match : privacy}</p>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-3">
        {field('from', search ? m.library_portrait_from() : m.footprint_day(), 'date')}
        {search && field('through', m.library_portrait_through(), 'date')}
        {field('platform', m.footprint_platform())}
        {field('language', m.game_reader_compare_language_label())}
        {field('build', m.game_reader_external_version())}
        {!search && field('device', m.footprint_device())}
        {!search && field('minutes', m.footprint_review_minutes(), 'number')}
        {!search && field('source', m.library_copy_source())}
      </div>
      {!search && line && (
        <p className="mt-3 break-words [overflow-wrap:anywhere]">
          <strong>{m.authored_preview_step()}</strong> {text}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {search && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              const now = Date.now();
              const day = (days: number) => new Date(now - days * 86400000).toISOString().slice(0, 10);
              set({ ...values, from: day(29), through: day(0) });
            }}
          >
            {recent}
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          disabled={!line || (!!minutes && !/^\d{1,8}$/u.test(minutes))}
          onClick={submit}
        >
          {search ? m.search_submit() : m.knowledge_memo_insert_confirm()}
        </Button>
      </div>
      {failed && <p role="alert">{m.review_sources_insert_failed()}</p>}
    </details>
  );
}

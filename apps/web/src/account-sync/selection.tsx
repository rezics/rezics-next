import { syncAreas, type SyncArea } from '@rezics/operations/account-sync';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { ChevronDown, RefreshCw } from 'lucide-react';
import { useId, useState } from 'react';
import { getLocale, type Locale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { useDeviceSelection } from './controller';
import { copy } from './labels';

const settings: Record<Locale, [string, string, string, string, string]> = {
  en: [
    'Sync across devices',
    'Select all',
    'Clear selection',
    'Save choices',
    'Choose the same items on each device. When you open a feature, it combines this account’s local items with your private account copy if access is available. Edits and deletions then sync automatically. Turning sync off here keeps both copies.',
  ],
  'zh-Hant': [
    '跨裝置同步',
    '全選',
    '清除選取',
    '儲存選擇',
    '在各裝置上選擇相同項目。開啟相應功能且帳號有權使用時，這個帳號的本機資料會和私人帳號副本合併，之後自動同步修改與刪除。關閉後兩邊都會保留資料。',
  ],
  'zh-Hans': [
    '跨设备同步',
    '全选',
    '清除选择',
    '保存选择',
    '在每台设备上选择相同的项目。打开相应功能且账号有权限时，本账号的本地数据会与账号的私有副本合并，之后自动同步修改和删除。关闭后两边都会保留数据。',
  ],
  ja: [
    '端末間の同期',
    'すべて選択',
    '選択を解除',
    '選択を保存',
    '各端末で同じ項目を選びます。対象の機能を開き、利用権限があるときに、この端末のアカウント別データを非公開のアカウントに統合します。以降は変更と削除が自動同期されます。オフにしても両方のデータは残ります。',
  ],
  ko: [
    '기기 간 동기화',
    '전체 선택',
    '선택 해제',
    '선택 저장',
    '각 기기에서 같은 항목을 선택하세요. 권한이 있는 기능을 열면 이 기기의 계정별 데이터와 비공개 계정 사본이 병합됩니다. 이후 수정과 삭제가 자동 반영됩니다. 끄더라도 양쪽 사본이 유지됩니다.',
  ],
  de: [
    'Geräte synchronisieren',
    'Alle auswählen',
    'Auswahl aufheben',
    'Auswahl speichern',
    'Auf jedem Gerät dieselben Bereiche wählen. Beim Öffnen werden lokale Kontodaten mit der privaten Kontokopie zusammengeführt, sofern der Zugriff erlaubt ist. Änderungen und Löschungen werden dann automatisch abgeglichen. Beim Ausschalten bleiben beide Kopien bestehen.',
  ],
  es: [
    'Sincronizar dispositivos',
    'Seleccionar todo',
    'Desmarcar todo',
    'Guardar selección',
    'Elige los mismos elementos en cada dispositivo. Al abrir una función con acceso, se combinan los datos locales de esta cuenta con su copia privada. Los cambios y eliminaciones se sincronizan automáticamente. Al desactivar se conservan ambas copias.',
  ],
  fr: [
    'Synchroniser les appareils',
    'Tout sélectionner',
    'Tout désélectionner',
    'Enregistrer le choix',
    'Faites le même choix sur chaque appareil. À l’ouverture de la fonctionnalité, si vous y avez accès, les données locales de ce compte sont fusionnées avec la copie privée. Les modifications et suppressions sont ensuite synchronisées. Les deux copies restent disponibles après désactivation.',
  ],
};
export function syncTopics() {
  const locale = getLocale();
  return [settings[locale][0], ...syncAreas.map((area) => copy(locale, area).name!)];
}
type Selection = { before: string; next: Set<SyncArea> };
export function SyncSelection({ owner }: { owner: string }) {
  const locale = getLocale();
  const [title, all, clear, saveLabel, note] = settings[locale];
  const id = useId();
  const { current, save } = useDeviceSelection(owner);
  const [edit, update] = useState<Selection>();
  const [message, report] = useState('');
  const selected = edit?.next ?? new Set(syncAreas.filter((_, i) => current[i] === '1'));
  const t = copy(locale, 'shortcuts');
  function choose(next: Set<SyncArea>) {
    report('');
    update({ before: edit?.before ?? current, next });
  }
  function reset() {
    update(undefined);
    report('');
  }
  return (
    <NativeDisclosure
      label={
        <>
          <RefreshCw className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          {title}
          <span className="ms-auto text-sm text-muted-foreground">
            {selected.size} / {syncAreas.length}
          </span>
          <ChevronDown aria-hidden className="size-4 shrink-0 group-open/disclosure:rotate-180" />
        </>
      }
      className="border-t pt-2 [&>summary]:flex [&>summary]:min-h-11 [&>summary]:items-center [&>summary]:gap-2"
      onToggle={(e) => {
        if (!e.currentTarget.open) reset();
      }}
    >
      <div className="grid min-w-0 gap-3 py-2">
        <p className="max-w-prose text-sm text-muted-foreground" id={id}>
          {note}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => choose(new Set(syncAreas))}>
            {all}
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => choose(new Set())}>
            {clear}
          </Button>
        </div>
        <fieldset className="grid min-w-0 gap-x-4 sm:grid-cols-2" aria-label={title} aria-describedby={id}>
          {syncAreas.map((area) => (
            <Field key={area} orientation="horizontal">
              <Checkbox
                id={id + area}
                checked={selected.has(area)}
                onCheckedChange={(checked) => {
                  const next = new Set(selected);
                  if (checked === true) next.add(area);
                  else next.delete(area);
                  choose(next);
                }}
              />
              <FieldLabel htmlFor={id + area} className="ui-control min-w-0 flex-1 wrap-anywhere">
                {copy(locale, area).name}
              </FieldLabel>
            </Field>
          ))}
        </fieldset>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            disabled={!edit}
            onClick={() => {
              if (!edit) return;
              const ok = save(edit.before, edit.next);
              update(undefined);
              report(ok ? m.settings_saved() : t.error);
            }}
          >
            {saveLabel}
          </Button>
          {edit && (
            <Button type="button" variant="ghost" size="sm" onClick={reset}>
              {t.cancel}
            </Button>
          )}
          <span role="status" className="text-sm">
            {message}
          </span>
        </div>
      </div>
    </NativeDisclosure>
  );
}

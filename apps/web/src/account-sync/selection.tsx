import { syncAreas, type SyncArea } from '@rezics/operations/account-sync';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { ChevronDown, RefreshCw } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { getLocale, type Locale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { requestSelection, useDeviceSelection, useSyncedCount } from './controller';
import { AccountSync, type SyncAdapter } from './index';
import { loadSelection } from './registry';
import { copy } from './labels';

const settings: Record<Locale, [string, string, string, string, string, string]> = {
  en: [
    'Sync across devices',
    'Select all',
    'Clear selection',
    'Save choices',
    'Save and sync',
    'Choose the same items on each device. Saving combines this account’s local items with its private copy where you have access. Later edits and deletions sync when you use the feature. Turning sync off keeps both copies.',
  ],
  'zh-Hant': [
    '跨裝置同步',
    '全選',
    '清除選取',
    '儲存選擇',
    '儲存並同步',
    '請在每台裝置選擇相同項目。儲存後，這個帳號在本機的資料會與有權存取的私人帳號副本合併。之後使用相應功能時，會自動同步修改和刪除。關閉後兩邊的資料都會保留。',
  ],
  'zh-Hans': [
    '跨设备同步',
    '全选',
    '清除选择',
    '保存选择',
    '保存并同步',
    '请在每台设备选择相同项目。保存后，本账号在设备上的数据会与有权访问的私人账号副本合并。之后使用相应功能时，会自动同步修改和删除。关闭后两边的数据都会保留。',
  ],
  ja: [
    '端末間の同期',
    'すべて選択',
    '選択を解除',
    '選択を保存',
    '保存して同期',
    '各端末で同じ項目を選んでください。保存すると、この端末のアカウント別データとアクセス可能なアカウントの非公開データが統合されます。以降は各機能を使うと変更と削除が自動同期されます。オフにしても両方のデータは残ります。',
  ],
  ko: [
    '기기 간 동기화',
    '전체 선택',
    '선택 해제',
    '선택 저장',
    '저장 및 동기화',
    '각 기기에서 같은 항목을 선택하세요. 저장하면 이 기기에 있는 현재 계정의 데이터와 접근 가능한 계정의 비공개 사본이 병합됩니다. 이후 기능을 사용하면 변경과 삭제가 자동 반영됩니다. 동기화를 꺼도 양쪽 사본은 유지됩니다.',
  ],
  de: [
    'Geräte synchronisieren',
    'Alle auswählen',
    'Auswahl aufheben',
    'Auswahl speichern',
    'Speichern und synchronisieren',
    'Wähle auf jedem Gerät dieselben Bereiche. Beim Speichern werden lokale Kontodaten mit der privaten Kontokopie zusammengeführt, sofern Zugriff besteht. Änderungen und Löschungen werden bei der Nutzung automatisch abgeglichen. Beim Ausschalten bleiben beide Kopien bestehen.',
  ],
  es: [
    'Sincronizar dispositivos',
    'Seleccionar todo',
    'Desmarcar todo',
    'Guardar selección',
    'Guardar y sincronizar',
    'Elige los mismos elementos en cada dispositivo. Al guardar se combinan los datos locales de esta cuenta con su copia privada si tienes acceso. Los cambios y eliminaciones se sincronizan al usar cada función. Al desactivar se conservan ambas copias.',
  ],
  fr: [
    'Synchroniser les appareils',
    'Tout sélectionner',
    'Tout désélectionner',
    'Enregistrer le choix',
    'Enregistrer et synchroniser',
    'Choisissez les mêmes éléments sur chaque appareil. Si vous y avez accès, enregistrer fusionne les données locales de ce compte avec sa copie privée. Les modifications et suppressions se synchronisent ensuite à chaque utilisation. Les deux copies restent disponibles après désactivation.',
  ],
};
export function syncTopics() {
  const locale = getLocale();
  return [settings[locale][0], ...syncAreas.map((area) => copy(locale, area).name!)];
}
type Selection = { before: string; next: Set<SyncArea> };
export function SyncSelection({ owner }: { owner: string }) {
  const locale = getLocale();
  const [title, all, clear, saveLabel, combine, note] = settings[locale];
  const id = useId();
  const { current, save } = useDeviceSelection(owner);
  const [edit, update] = useState<Selection>();
  const [message, report] = useState('');
  const [round, start] = useState(0);
  const [areas, inspect] = useState<SyncArea[]>([]);
  const synced = useSyncedCount(owner, areas);
  function sync(next: ReadonlySet<SyncArea>) {
    inspect(syncAreas.filter((area) => next.has(area)));
    start((value) => value + 1);
  }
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
          {(edit || !selected.size) && (
            <Button
              type="button"
              size="sm"
              disabled={!edit}
              onClick={() => {
                if (!edit) return;
                const ok = save(edit.before, edit.next);
                if (ok) sync(edit.next);
                update(undefined);
                report(ok ? m.settings_saved() : t.error);
              }}
            >
              {selected.size ? combine : saveLabel}
            </Button>
          )}
          {!edit && selected.size > 0 && (
            <Button type="button" size="sm" onClick={() => sync(selected)}>
              {t.now}
            </Button>
          )}
          {edit && (
            <Button type="button" variant="ghost" size="sm" onClick={reset}>
              {t.cancel}
            </Button>
          )}
          <span role="status" className="text-sm">
            {message}
          </span>
        </div>
        {areas.length > 0 && (
          <section className="grid gap-1 border-t pt-2" aria-label={title} key={round}>
            <p className="text-sm font-medium" role="status">
              {t.current} · {synced} / {areas.length}
            </p>
            <div className="grid items-start gap-x-4 sm:grid-cols-2">
              {areas.map((area) => (
                <Result key={area} owner={owner} area={area} />
              ))}
            </div>
          </section>
        )}
      </div>
    </NativeDisclosure>
  );
}

function Result({ owner, area }: { owner: string; area: SyncArea }) {
  const [adapter, setAdapter] = useState<SyncAdapter | null>();
  const t = copy(getLocale(), area);
  useEffect(() => {
    let current = true;
    void loadSelection(owner, area).then(
      (value) => {
        if (!current) return;
        if (value?.owner === owner && value.area === area) {
          requestSelection(owner, area);
          setAdapter(value);
        } else setAdapter(null);
      },
      () => {
        if (current) setAdapter(null);
      },
    );
    return () => {
      current = false;
    };
  }, [owner, area]);
  return adapter ? (
    <AccountSync adapter={adapter} row />
  ) : (
    <p className="text-muted-foreground py-2 text-sm">
      {t.name} · {adapter === null ? t.error : t.working}
    </p>
  );
}

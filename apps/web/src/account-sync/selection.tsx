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

const settings: Record<Locale, [string, string, string, string]> = {
  en: [
    'Sync across devices',
    'Enable all',
    'Pause all',
    'When you sign in, saved changes and deletions sync automatically where account access allows. Choose what syncs on this device. Pausing keeps both copies.',
  ],
  'zh-Hant': [
    '跨裝置同步',
    '全部開啟',
    '全部暫停',
    '登入後，有權限的項目預設會自動同步已儲存的修改與刪除。你可以選擇這台裝置要同步的項目。暫停後，兩邊的副本都會保留。',
  ],
  'zh-Hans': [
    '跨设备同步',
    '全部开启',
    '全部暂停',
    '登录后，有权限的项目默认会自动同步已保存的修改和删除。你可以选择在这台设备上同步哪些项目。暂停后，两边的副本都会保留。',
  ],
  ja: [
    '端末間の同期',
    'すべて有効にする',
    'すべて一時停止',
    'ログインすると、権限のある項目の保存や削除が自動で同期されます。この端末で同期する項目を選べます。一時停止しても両方にデータが残ります。',
  ],
  ko: [
    '기기 간 동기화',
    '모두 켜기',
    '모두 일시 중지',
    '로그인하면 권한이 있는 항목의 저장 및 삭제 내용이 자동으로 동기화됩니다. 이 기기에서 동기화할 항목을 선택하세요. 일시 중지해도 양쪽 사본은 유지됩니다.',
  ],
  de: [
    'Geräte synchronisieren',
    'Alle aktivieren',
    'Alle pausieren',
    'Nach der Anmeldung werden gespeicherte Änderungen und Löschungen mit den nötigen Zugriffsrechten automatisch synchronisiert. Wähle die Bereiche für dieses Gerät. Beim Pausieren bleiben beide Kopien erhalten.',
  ],
  es: [
    'Sincronizar dispositivos',
    'Activar todo',
    'Pausar todo',
    'Al iniciar sesión, los cambios guardados y las eliminaciones se sincronizan automáticamente si tienes permiso. Elige qué sincronizar en este dispositivo. Al pausar se conservan ambas copias.',
  ],
  fr: [
    'Synchroniser les appareils',
    'Tout activer',
    'Tout suspendre',
    'À la connexion, les modifications enregistrées et les suppressions se synchronisent automatiquement selon vos droits. Choisissez les éléments à synchroniser sur cet appareil. Une pause conserve les deux copies.',
  ],
};
export function syncTopics() {
  const locale = getLocale();
  return [settings[locale][0], ...syncAreas.map((area) => copy(locale, area).name!)];
}
export function SyncSelection({ owner }: { owner: string }) {
  const locale = getLocale();
  const [title, all, pause, note] = settings[locale];
  const id = useId();
  const { current, save } = useDeviceSelection(owner);
  const [message, report] = useState('');
  const [round, start] = useState(0);
  const [areas, inspect] = useState<SyncArea[]>([]);
  const synced = useSyncedCount(owner, areas);
  function sync(next: ReadonlySet<SyncArea>) {
    inspect(syncAreas.filter((area) => next.has(area)));
    start((value) => value + 1);
  }
  const selected = new Set(syncAreas.filter((_, i) => current[i] === '1'));
  const t = copy(locale, 'shortcuts');
  function choose(next: Set<SyncArea>) {
    const ok = save(current, next);
    report(ok ? m.settings_saved() : t.error);
    if (ok) {
      const started = new Set([...next].filter((area) => !selected.has(area)));
      if (started.size) sync(started);
      else inspect(areas.filter((area) => next.has(area)));
    }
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
        if (!e.currentTarget.open) report('');
      }}
    >
      <div className="grid min-w-0 gap-3 py-2">
        <p className="max-w-prose text-sm text-muted-foreground" id={id}>
          {note}
        </p>
        <div className="flex flex-wrap gap-2">
          {selected.size > 0 && (
            <Button type="button" size="sm" onClick={() => sync(selected)}>
              {t.now}
            </Button>
          )}
          {selected.size < syncAreas.length && (
            <Button type="button" variant="outline" size="sm" onClick={() => choose(new Set(syncAreas))}>
              {all}
            </Button>
          )}
          {selected.size > 0 && (
            <Button type="button" variant="outline" size="sm" onClick={() => choose(new Set())}>
              {pause}
            </Button>
          )}
          <span role="status" className="text-sm self-center">
            {message}
          </span>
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

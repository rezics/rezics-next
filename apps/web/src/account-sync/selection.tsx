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

const settings: Record<Locale, [string, string, string, string, string]> = {
  en: [
    'Sync across devices',
    'Enable listed categories',
    'Pause listed categories',
    'When you sign in, saved changes and deletions sync automatically where account access allows. Choose what syncs on this device. Pausing keeps both copies.',
    'Game saves and extensions have separate controls. For installed games, open REZICS Library → REZICS online → Cloud saves.',
  ],
  'zh-Hant': [
    '跨裝置同步',
    '開啟所列類別',
    '暫停所列類別',
    '登入後，有權限的項目預設會自動同步已儲存的修改與刪除。你可以選擇這台裝置要同步的項目。暫停後，兩邊的副本都會保留。',
    '遊戲存檔和擴充功能分開管理。已安裝的遊戲請開啟 REZICS Library → REZICS online → Cloud saves。',
  ],
  'zh-Hans': [
    '跨设备同步',
    '开启所列类别',
    '暂停所列类别',
    '登录后，有权限的项目默认会自动同步已保存的修改和删除。你可以选择在这台设备上同步哪些项目。暂停后，两边的副本都会保留。',
    '游戏存档和扩展单独管理。已安装的游戏请打开 REZICS Library → REZICS online → Cloud saves。',
  ],
  ja: [
    '端末間の同期',
    '表示中の項目を有効にする',
    '表示中の項目を一時停止',
    'ログインすると、権限のある項目の保存や削除が自動で同期されます。この端末で同期する項目を選べます。一時停止しても両方にデータが残ります。',
    'ゲームのセーブと拡張機能は別に管理します。インストール済みのゲームは REZICS Library → REZICS online → Cloud saves を開いてください。',
  ],
  ko: [
    '기기 간 동기화',
    '목록의 항목 켜기',
    '목록의 항목 일시 중지',
    '로그인하면 권한이 있는 항목의 저장 및 삭제 내용이 자동으로 동기화됩니다. 이 기기에서 동기화할 항목을 선택하세요. 일시 중지해도 양쪽 사본은 유지됩니다.',
    '게임 저장 파일과 확장 프로그램은 별도로 관리합니다. 설치한 게임은 REZICS Library → REZICS online → Cloud saves를 여세요.',
  ],
  de: [
    'Geräte synchronisieren',
    'Aufgeführte Bereiche aktivieren',
    'Aufgeführte Bereiche pausieren',
    'Nach der Anmeldung werden gespeicherte Änderungen und Löschungen mit den nötigen Zugriffsrechten automatisch synchronisiert. Wähle die Bereiche für dieses Gerät. Beim Pausieren bleiben beide Kopien erhalten.',
    'Spielstände und Erweiterungen werden getrennt verwaltet. Öffne für installierte Spiele REZICS Library → REZICS online → Cloud saves.',
  ],
  es: [
    'Sincronizar dispositivos',
    'Activar las categorías de la lista',
    'Pausar las categorías de la lista',
    'Al iniciar sesión, los cambios guardados y las eliminaciones se sincronizan automáticamente si tienes permiso. Elige qué sincronizar en este dispositivo. Al pausar se conservan ambas copias.',
    'Las partidas y las extensiones se gestionan por separado. Para juegos instalados, abre REZICS Library → REZICS online → Cloud saves.',
  ],
  fr: [
    'Synchroniser les appareils',
    'Activer les catégories listées',
    'Suspendre les catégories listées',
    'À la connexion, les modifications enregistrées et les suppressions se synchronisent automatiquement selon vos droits. Choisissez les éléments à synchroniser sur cet appareil. Une pause conserve les deux copies.',
    'Les sauvegardes de jeux et les extensions se gèrent séparément. Pour les jeux installés, ouvrez REZICS Library → REZICS online → Cloud saves.',
  ],
};
export function syncTopics() {
  const locale = getLocale();
  return [settings[locale][0], ...syncAreas.map((area) => copy(locale, area).name!)];
}
export function SyncSelection({ owner, openGameSaves }: { owner: string; openGameSaves?: (() => void) | undefined }) {
  const locale = getLocale();
  const [title, all, pause, note, separate] = settings[locale];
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
        <div className="max-w-prose text-sm text-muted-foreground">
          {separate}
          {openGameSaves && (
            <button
              type="button"
              onClick={openGameSaves}
              className="ui-control-sm block text-start text-destination underline"
            >
              {m.settings_game_save_heading()}
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {selected.size > 0 && (
            <Button type="button" size="sm" onClick={() => sync(selected)}>
              {t.now}
            </Button>
          )}
          {selected.size < syncAreas.length && (
            <Button
              type="button"
              className="ui-control-sm h-auto whitespace-normal"
              variant="outline"
              size="sm"
              onClick={() => choose(new Set(syncAreas))}
            >
              {all}
            </Button>
          )}
          {selected.size > 0 && (
            <Button
              type="button"
              className="ui-control-sm h-auto whitespace-normal"
              variant="outline"
              size="sm"
              onClick={() => choose(new Set())}
            >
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

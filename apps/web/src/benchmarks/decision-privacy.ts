import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';

export function sheetPrivacy(enabled: boolean) {
  if (!enabled) return m.benchmark_sheet_local();
  return {
    en: 'Your account syncs saved sheets, including notes and deletions. Others using this browser may see your notes.',
    'zh-Hans': '你的账号会同步已保存的决策表，包括笔记和删除操作。其他使用此浏览器的人可能会看到你的笔记。',
    'zh-Hant': '你的帳號會同步已儲存的決策表，包括筆記和刪除操作。其他使用此瀏覽器的人可能會看到你的筆記。',
    ja: '保存した判断シートはメモや削除も含めてアカウントで同期されます。このブラウザを使う他の人がメモを見る可能性があります。',
    ko: '저장한 결정 시트와 메모, 삭제 내역이 계정에 동기화됩니다. 이 브라우저를 사용하는 다른 사람이 메모를 볼 수 있습니다.',
    de: 'Dein Konto synchronisiert gespeicherte Blätter, einschließlich Notizen und Löschungen. Andere Personen in diesem Browser können deine Notizen sehen.',
    fr: 'Votre compte synchronise les fiches enregistrées, y compris les notes et les suppressions. Les autres utilisateurs de ce navigateur peuvent voir vos notes.',
    es: 'Tu cuenta sincroniza las hojas guardadas, incluidas las notas y las eliminaciones. Otras personas que usen este navegador podrían ver tus notas.',
  }[getLocale()];
}

export function syncRemoval() {
  return {
    en: 'This deletion also applies to your account.',
    'zh-Hans': '这也会从你的账号中删除相应的决策表。',
    'zh-Hant': '這也會從你的帳號中刪除對應的決策表。',
    ja: '対象のシートはアカウントからも削除されます。',
    ko: '계정에서도 해당 시트가 삭제됩니다.',
    de: 'Die betroffenen Blätter werden auch aus deinem Konto gelöscht.',
    fr: 'Les fiches concernées seront aussi supprimées de votre compte.',
    es: 'Las hojas correspondientes también se eliminarán de tu cuenta.',
  }[getLocale()];
}

export function syncConsent() {
  return {
    en: 'Sync is off. Enabling it includes sheets and notes already saved here for this account. Others using this browser may see them.',
    'zh-Hans': '同步已关闭。开启后会包含此账号已在此处保存的决策表和笔记。其他使用此浏览器的人可能会看到这些内容。',
    'zh-Hant': '同步已關閉。開啟後會包含此帳號已在此處儲存的決策表和筆記。其他使用此瀏覽器的人可能會看到這些內容。',
    ja: '同期はオフです。オンにすると、このアカウントで保存済みの判断シートとメモも同期されます。このブラウザを使う他の人にも見えることがあります。',
    ko: '동기화가 꺼져 있습니다. 켜면 이 계정으로 여기에 저장한 결정 시트와 메모도 동기화됩니다. 이 브라우저를 쓰는 다른 사람이 볼 수 있습니다.',
    de: 'Die Synchronisierung ist aus. Wenn du sie aktivierst, werden auch hier für dieses Konto gespeicherte Blätter und Notizen synchronisiert. Andere Personen in diesem Browser können sie sehen.',
    fr: 'La synchronisation est désactivée. Si vous l’activez, elle inclura les fiches et notes déjà enregistrées ici pour ce compte. Les autres utilisateurs de ce navigateur peuvent les voir.',
    es: 'La sincronización está desactivada. Al activarla se incluirán las hojas y notas ya guardadas aquí para esta cuenta. Otras personas que usen este navegador podrían verlas.',
  }[getLocale()];
}

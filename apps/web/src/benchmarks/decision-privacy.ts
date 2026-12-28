import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';

export function sheetPrivacy(enabled: boolean) {
  if (!enabled) return m.benchmark_sheet_local();
  return {
    en: 'Sync includes saved sheets, notes and deletions. Others using this browser may see your notes.',
    'zh-Hans': '同步范围包括已保存的决策表、笔记和删除操作。其他使用此浏览器的人可能会看到你的笔记。',
    'zh-Hant': '同步範圍包含已儲存的決策表、筆記和刪除操作。其他使用此瀏覽器的人可能會看到你的筆記。',
    ja: '同期の対象は保存した判断シート、メモ、削除です。このブラウザを使う他の人がメモを見る可能性があります。',
    ko: '저장한 결정 시트, 메모 및 삭제 내역은 동기화 대상입니다. 이 브라우저를 사용하는 다른 사람이 메모를 볼 수 있습니다.',
    de: 'Die Synchronisierung umfasst gespeicherte Blätter, Notizen und Löschungen. Andere Personen in diesem Browser können deine Notizen sehen.',
    fr: 'La synchronisation inclut les fiches enregistrées, les notes et les suppressions. Les autres utilisateurs de ce navigateur peuvent voir vos notes.',
    es: 'La sincronización incluye las hojas guardadas, las notas y las eliminaciones. Otras personas que usen este navegador podrían ver tus notas.',
  }[getLocale()];
}

export function syncRemoval() {
  return {
    en: 'The deletion applies to your account at the next sync.',
    'zh-Hans': '下次同步时也会从你的账号中删除。',
    'zh-Hant': '下次同步時也會從你的帳號中刪除。',
    ja: '次回の同期時にアカウントからも削除されます。',
    ko: '다음 동기화 시 계정에서도 삭제됩니다.',
    de: 'Beim nächsten Abgleich wird die Löschung ins Konto übernommen.',
    fr: 'La suppression s’appliquera aussi à votre compte à la prochaine synchronisation.',
    es: 'La eliminación también se aplicará a tu cuenta en la próxima sincronización.',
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

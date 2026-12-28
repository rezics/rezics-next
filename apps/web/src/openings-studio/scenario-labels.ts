import type { Locale } from '../paraglide/runtime.js';

const en = {
  scope:
    'One saved scenario, including costs and anonymous groups. Edits stay here until you save. No listings, requests or bookings are created.',
  save: 'Save scenario',
  replace: 'Replace the saved scenario here and on your other synced devices?',
  remove: 'Delete the saved scenario here and on your other synced devices?',
  changed: 'The saved scenario changed. Your work here is unchanged.',
  deleted: 'The saved copy was deleted. Export the open scenario to keep it.',
  large: 'Over the 1 MiB sync limit. Export a file to take this scenario to another device.',
  editing: 'Unsaved changes',
};

export const scenarioLabels: Record<Locale, typeof en> = {
  en,
  'zh-Hant': {
    scope: '只同步一份已儲存的試算，包含成本和匿名群組。編輯後要再次儲存才會同步。這不會刊登場次、送出申請或預訂。',
    save: '儲存試算',
    replace: '要取代這台裝置和其他同步裝置上已儲存的試算嗎？',
    remove: '要刪除這台裝置和其他同步裝置上已儲存的試算嗎？',
    changed: '已儲存的試算有變動。目前編輯的內容仍保留。',
    deleted: '已刪除儲存的副本。若要保留目前的試算，請匯出檔案。',
    large: '超過同步上限 1 MiB。若要換裝置，請先匯出試算檔案。',
    editing: '有尚未儲存的變更',
  },
  'zh-Hans': {
    scope: '只同步一份已保存的试算，包含成本和匿名群组。编辑后要再次保存才会同步。此操作不会发布场次、提交申请或预订。',
    save: '保存试算',
    replace: '替换本机和其他同步设备上已保存的试算？',
    remove: '删除本机和其他同步设备上已保存的试算？',
    changed: '已保存的试算有变动。当前编辑的内容仍保留。',
    deleted: '已删除保存的副本。如需保留当前试算，请导出文件。',
    large: '超过同步上限 1 MiB。如需更换设备，请先导出试算文件。',
    editing: '有未保存的更改',
  },
  ja: {
    scope:
      '費用と匿名グループを含む保存済みの試算を1件だけ同期します。編集内容は保存してから同期されます。公開、申し込み、予約は行いません。',
    save: '試算を保存',
    replace: 'この端末と他の同期端末に保存した試算を置き換えますか？',
    remove: 'この端末と他の同期端末に保存した試算を削除しますか？',
    changed: '保存済みの試算が更新されました。編集中の内容はそのままです。',
    deleted: '保存したコピーは削除されました。開いている試算を残すにはファイルに書き出してください。',
    large: '同期の上限（1 MiB）を超えています。別の端末で使うにはファイルに書き出してください。',
    editing: '未保存の変更があります',
  },
  ko: {
    scope:
      '비용과 익명 그룹을 포함해 저장한 시나리오 하나만 동기화합니다. 편집 내용은 저장해야 동기화됩니다. 게시, 신청, 예약은 진행되지 않습니다.',
    save: '시나리오 저장',
    replace: '이 기기와 다른 동기화 기기에 저장된 시나리오를 바꾸시겠어요?',
    remove: '이 기기와 다른 동기화 기기에 저장된 시나리오를 삭제하시겠어요?',
    changed: '저장된 시나리오가 변경되었습니다. 편집 중인 내용은 그대로입니다.',
    deleted: '저장된 사본을 삭제했습니다. 열린 시나리오를 유지하려면 파일로 내보내세요.',
    large: '동기화 한도 1 MiB를 초과했습니다. 다른 기기에서 쓰려면 파일로 내보내세요.',
    editing: '저장하지 않은 변경 사항',
  },
  de: {
    scope:
      'Ein gespeichertes Szenario mit Kosten und anonymen Gruppen. Änderungen werden erst beim Speichern synchronisiert. Es entstehen keine Angebote, Anfragen oder Buchungen.',
    save: 'Szenario speichern',
    replace: 'Gespeichertes Szenario hier und auf deinen anderen synchronisierten Geräten ersetzen?',
    remove: 'Gespeichertes Szenario hier und auf deinen anderen synchronisierten Geräten löschen?',
    changed: 'Das gespeicherte Szenario hat sich geändert. Deine aktuelle Arbeit bleibt erhalten.',
    deleted: 'Die gespeicherte Kopie wurde gelöscht. Exportiere das offene Szenario, um es zu behalten.',
    large: 'Über dem Limit von 1 MiB. Exportiere das Szenario für ein anderes Gerät als Datei.',
    editing: 'Ungespeicherte Änderungen',
  },
  fr: {
    scope:
      'Un seul scénario enregistré, avec les coûts et les groupes anonymes. Les modifications se synchronisent à l’enregistrement. Aucune annonce, demande ou réservation ne sera créée.',
    save: 'Enregistrer le scénario',
    replace: 'Remplacer le scénario enregistré ici et sur vos autres appareils synchronisés ?',
    remove: 'Supprimer le scénario enregistré ici et sur vos autres appareils synchronisés ?',
    changed: 'Le scénario enregistré a changé. Votre travail en cours est intact.',
    deleted: 'La copie enregistrée a été supprimée. Exportez le scénario ouvert pour le conserver.',
    large: 'La limite de synchronisation de 1 Mio est dépassée. Exportez un fichier pour changer d’appareil.',
    editing: 'Modifications non enregistrées',
  },
  es: {
    scope:
      'Un solo escenario guardado, con los costes y los grupos anónimos. Los cambios se sincronizan al guardar. No se crean anuncios, solicitudes ni reservas.',
    save: 'Guardar escenario',
    replace: '¿Reemplazar el escenario guardado aquí y en los demás dispositivos sincronizados?',
    remove: '¿Eliminar el escenario guardado aquí y en los demás dispositivos sincronizados?',
    changed: 'El escenario guardado ha cambiado. Tu trabajo actual sigue intacto.',
    deleted: 'Se ha eliminado la copia guardada. Exporta el escenario abierto para conservarlo.',
    large: 'Supera el límite de sincronización de 1 MiB. Exporta un archivo para cambiar de dispositivo.',
    editing: 'Cambios sin guardar',
  },
};

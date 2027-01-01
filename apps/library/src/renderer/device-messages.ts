import type { GameText } from './game-text';

// Mirror Library's device messages. Preserve provider and operating-system errors verbatim.
const messages = new Map<string, [string, string]>([
  [
    'Sign in to REZICS on this device first.',
    ['请先在此设备上登录 REZICS。', '請先在此裝置上登入 REZICS。'],
  ],
  [
    'Review this device’s permissions and sign in again to allow this action.',
    ['请核对此设备的权限并重新登录以允许此操作。', '請核對此裝置的權限並重新登入以允許此操作。'],
  ],
  [
    'Cannot open the saved device. Unlock protected storage or forget the saved sign-in.',
    [
      '无法读取已保存的设备信息。请解锁受保护的存储空间，或清除已保存的登录信息。',
      '無法讀取已儲存的裝置資訊。請解鎖受保護的儲存空間，或清除已儲存的登入資訊。',
    ],
  ],
  [
    'Could not remove the saved device. Check profile access and revoke this device in REZICS Security.',
    [
      '无法移除已保存的设备。请检查用户配置文件的访问权限，并在 REZICS 安全设置中撤销此设备的授权。',
      '無法移除已儲存的裝置。請檢查使用者設定檔的存取權限，並在 REZICS 安全性設定中撤銷此裝置的授權。',
    ],
  ],
  [
    'Protected storage is unavailable. Try again without remembering this device.',
    [
      '受保护的存储空间不可用。请取消勾选记住此设备后重试。',
      '無法使用受保護的儲存空間。請取消勾選記住此裝置後再試一次。',
    ],
  ],
  [
    'Choose permissions and a short device name without paths or contact details.',
    [
      '请选择权限，并填写简短的设备名称。请勿包含路径或联系方式。',
      '請選擇權限，並填入簡短的裝置名稱。請勿包含路徑或聯絡方式。',
    ],
  ],
  ['Invalid sign-in request.', ['登录请求无效。', '登入要求無效。']],
  [
    'The code expired. Request another code.',
    ['登录码已过期，请重新获取。', '登入碼已過期，請重新取得。'],
  ],
  [
    'Too many requests. Wait before signing in again.',
    ['请求过于频繁，请稍后再登录。', '要求過於頻繁，請稍後再登入。'],
  ],
  ['REZICS device access was denied.', ['REZICS 设备授权被拒绝。', 'REZICS 裝置授權遭拒。']],
  [
    'Could not sign in. Check your connection and the REZICS issuer and try again.',
    [
      '无法登录。请检查网络连接和 REZICS 身份验证服务地址后重试。',
      '無法登入。請檢查網路連線與 REZICS 身分驗證服務位址後再試一次。',
    ],
  ],
  [
    'The saved device expired. Sign in again to resume online access.',
    ['设备授权已过期。请重新登录以使用在线功能。', '裝置授權已過期。請重新登入以使用線上功能。'],
  ],
  [
    'Device permissions changed. Review access and resume the session to continue.',
    ['设备权限已更改。请核对权限并恢复会话。', '裝置權限已變更。請核對權限並恢復工作階段。'],
  ],
  [
    'Could not save the renewed sign-in. This session will end when REZICS Library quits.',
    [
      '无法保存续期后的登录信息。退出 REZICS Library 后需重新登录。',
      '無法儲存續期後的登入資訊。結束 REZICS Library 後需重新登入。',
    ],
  ],
  [
    'Device access ended or could not be renewed. Sign in again and review devices in REZICS Security.',
    [
      '设备授权已结束或无法续期。请重新登录，并在 REZICS 安全设置中核对设备。',
      '裝置授權已結束或無法續期。請重新登入，並在 REZICS 安全性設定中核對裝置。',
    ],
  ],
  ['Choose an online or offline session.', ['请选择在线或离线模式。', '請選擇線上或離線模式。']],
  [
    'Finish the current device session first.',
    ['请先结束当前设备会话。', '請先結束目前的裝置工作階段。'],
  ],
  [
    'Could not save the sign-in. This session will end when REZICS Library quits.',
    [
      '无法保存登录信息。退出 REZICS Library 后需重新登录。',
      '無法儲存登入資訊。結束 REZICS Library 後需重新登入。',
    ],
  ],
  ['Request a new code first.', ['请先获取新的登录码。', '請先取得新的登入碼。']],
  [
    'Could not open the browser. Open the displayed address manually.',
    ['无法打开浏览器。请手动打开上方显示的网址。', '無法開啟瀏覽器。請手動開啟上方顯示的網址。'],
  ],
  [
    'Choose whether to revoke this device.',
    ['请选择是否撤销此设备的授权。', '請選擇是否撤銷此裝置的授權。'],
  ],
  [
    'Signed out locally. Revoke this device in REZICS Security to confirm removal.',
    [
      '已在本机退出登录。请在 REZICS 安全设置中撤销此设备的授权以完成移除。',
      '已在本機登出。請在 REZICS 安全性設定中撤銷此裝置的授權以完成移除。',
    ],
  ],
]);

export function deviceMessage(error: string | undefined, t: GameText) {
  if (!error) return error;
  const localized = messages.get(error);
  return localized ? t(error, ...localized) : error;
}

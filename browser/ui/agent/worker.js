// The native bridge only requests work. Approval and disclosure belong to the
// top-level workspace. A stopped worker loses its port, grants and pending data.
const storageReady = chrome.storage.local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'})
const tasks = new Map()
let port
let connected = false

function log(task, status, event) {
  task.status = status
  task.events.push(new Date().toLocaleTimeString() + ' · ' + event)
  task.events = task.events.slice(-20)
  task.generation++
}

function finish(task, error, text) {
  if (['complete', 'stopped'].includes(task.status)) return
  clearTimeout(task.timer)
  log(task, error ? 'stopped' : 'complete', error || 'Shared the reviewed text')
  task.preview = undefined
  task.title = 'Read ' + task.origin
  delete task.url
  if (connected) port.postMessage({ id: task.id, error, text })
}

function receive(message) {
  if (message.type === 'ready') {
    connected = true
    return
  }
  const { id } = message
  if (message.type === 'cancel' && tasks.has(id)) return finish(tasks.get(id), 'Request cancelled')
  if (!connected || message.type !== 'read' || tasks.has(id)) return
  let url
  try {
    url = new URL(message.url)
    if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash ||
        url.search || url.hostname.includes('*') || url.href.length > 2048 ||
        /(^|\.)(auth|account|accounts|vault|vault-api)\.rezics\.com\.?$/.test(url.hostname))
      throw new Error()
  } catch {
    port.postMessage({ id, error: 'Use a standard HTTPS URL without credentials, query or fragment.' })
    return
  }
  const task = { id, origin: url.origin, url: url.href, title: 'Open ' + url.href, events: [], generation: 0 }
  log(task, 'waiting', 'Requested a single page')
  task.timer = setTimeout(() => finish(task, 'Approval expired'), 285000)
  tasks.set(id, task)
  while (tasks.size > 32) {
    const old = [...tasks.values()].find(t => ['complete', 'stopped'].includes(t.status))
    if (!old) break
    tasks.delete(old.id)
  }
}

async function connect() {
  if (connected) return
  if (port) throw Error('Already connecting.')
  if (!chrome.runtime.connectNative) throw Error('Local agent connections require desktop REZICS Browser.')
  const bridge = chrome.runtime.connectNative('org.rezics.browser.agent')
  port = bridge
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (connected) return
      bridge.disconnect()
      port = undefined
      reject(Error('The agent bridge did not respond.'))
    }, 8000)
    bridge.onDisconnect.addListener(() => {
      void chrome.runtime.lastError
      clearTimeout(timer)
      if (port !== bridge) return
      port = undefined
      connected = false
      for (const task of tasks.values()) finish(task, 'Local agent disconnected')
      reject(Error('Cannot connect. Check the native host and active browser profile.'))
    })
    bridge.onMessage.addListener(message => {
      if (port !== bridge) return
      receive(message)
      if (connected) {
        clearTimeout(timer)
        resolve()
      }
    })
  })
}

function readVisiblePage(expected) {
  // Runs in an isolated world. Never traverse frames, read input values or
  // include form controls, editable content, scripts or hidden subtrees.
  if (location.href !== expected || window.top !== window || !document.body ||
      document.querySelector('input[type="password"],input[autocomplete="one-time-code"]')) return
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT
      if (node.matches('form,input,select,textarea,button,script,style,noscript,iframe,object,embed,[hidden],[aria-hidden="true"]') ||
          node.isContentEditable || !node.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
        return NodeFilter.FILTER_REJECT
      return NodeFilter.FILTER_SKIP
    }
  })
  if (document.body.isContentEditable) return
  let text = ''
  for (let node = walker.nextNode(); node && text.length < 24000; node = walker.nextNode()) {
    const line = node.textContent.slice(0, 24000).trim()
    if (line) text += line + '\n'
  }
  return text.slice(0, 24000).trim()
}

async function snapshot(task) {
  if (task.status !== 'active' || task.reading) return
  const generation = task.generation
  task.reading = true
  try {
    await storageReady
    const tab = await chrome.tabs.get(task.tabId)
    if (generation !== task.generation || tab.status !== 'complete' || tab.pendingUrl) return
    if (tab.url !== task.url) throw Error()
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id, frameIds: [0] }, world: 'ISOLATED', func: readVisiblePage, args: [task.url]
    })
    if (generation !== task.generation) return
    if (result?.frameId !== 0 || !result.documentId || !result.result) throw Error()
    task.preview = result.result
    log(task, 'paused', 'Review the excerpt before sharing it with the local agent')
  } catch {
    if (generation === task.generation) finish(task, 'Page changed, sign-in required, or text unavailable')
  } finally {
    task.reading = false
  }
}

chrome.tabs.onUpdated.addListener((id, change) => {
  for (const task of tasks.values()) {
    if (task.tabId !== id) continue
    if (change.discarded || (change.url && change.url !== task.url) ||
        (change.status === 'loading' && task.preview)) finish(task, 'Page changed')
    else if (change.status === 'complete') void snapshot(task)
  }
})
chrome.tabs.onRemoved.addListener(id => {
  for (const task of tasks.values()) if (task.tabId === id) finish(task, 'Tab closed')
})
chrome.permissions.onRemoved.addListener(({ origins }) => {
  if (origins?.length) for (const task of tasks.values())
    if (origins.includes(task.origin + '/*')) finish(task, 'Site access revoked')
})

async function handle({method, id}) {
  if (method === 'tasks.list') return {connected, tasks: [...tasks.values()].reverse().map(
    ({id, title, status, origin, tabId, events, preview}) => ({id, title, status, origin, tabId, events, preview})
  )}
  if (method === 'tasks.connect') {
    await connect()
    return {ok:true}
  }
  const task = tasks.get(id)
  if (!task || !connected) throw Error('The request is no longer available.')
  if (method === 'tasks.stop') finish(task, 'Declined by user')
  else if (method === 'tasks.pause' && task.status === 'active') log(task, 'paused', 'User took control')
  else if ((method === 'tasks.approve' && task.status === 'waiting') ||
           (method === 'tasks.resume' && task.status === 'paused' && !task.preview) ||
           (method === 'tasks.share' && task.status === 'paused' && task.preview)) {
    const version = task.generation
    if (!await chrome.permissions.contains({origins:[task.origin + '/*']}) || version !== task.generation)
      throw Error('Approval changed. Review this request again.')
    if (task.preview) {
      finish(task, undefined, task.preview)
    } else {
      log(task, 'active', 'Opening the approved page for local review')
      try {
        if (task.tabId === undefined) {
          const tab = await chrome.tabs.create({url:task.url, active:false})
          task.tabId = tab.id
        }
        void snapshot(task)
      } catch {
        finish(task, 'Unable to open page')
      }
    }
  } else throw Error('The task changed. Refresh and try again.')
  return {ok:true}
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || sender.frameId !== 0 || !sender.tab ||
      sender.url !== chrome.runtime.getURL('index.html') || sender.tab.incognito) return
  handle(message).then(reply, error => reply({ok:false, error:error.message}))
  return true
})

import { reactive } from 'vue'
import { applyLocal, readLocal } from './localRecords'

export const connection = reactive({
  offline: !navigator.onLine, syncing: false, ready: false, pending: 0, issues: [], warning: '', lastSync: null, revision: 0,
})
const sessionKey = 'go-fresh:operator'
let database, operator, transport, checking
const loss = error => !error.response && (error.code === 'ERR_NETWORK' || error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT')
const retryable = error => loss(error) || [502, 503, 504].includes(error.response?.status)
const supported = () => window.indexedDB && navigator.locks && crypto.randomUUID
const lock = (user, fn) => navigator.locks.request('pos-' + user.id, fn)

async function storage(id, value) {
  database ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('go-fresh-pos', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('operators')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  const db = await database
  return new Promise((resolve, reject) => {
    const tx = db.transaction('operators', value ? 'readwrite' : 'readonly')
    const store = tx.objectStore('operators')
    const req = value ? store.put(value, id) : store.get(id)
    tx.oncomplete = () => resolve(req.result)
    tx.onabort = () => reject(tx.error)
  })
}

function report(user, db) {
  if (operator !== user) return
  connection.ready = !!db.data
  connection.pending = db.queue.length
  connection.lastSync = db.updated
  connection.issues = db.queue.filter(op => op.error).map(op => ({
    label: op.label, message: op.error, id: op.id,
  }))
}

async function save(user, db) {
  try {
    await storage(user.id, db)
    report(user, db)
    if (operator === user) connection.warning = ''
  } catch (error) {
    if (operator === user) connection.warning = 'Device storage unavailable. Keep this window open and check free space.'
    throw error
  }
}

export function endSession() {
  const previous = operator
  operator = null
  sessionStorage.removeItem(sessionKey)
  sessionStorage.removeItem('align:new-client-footwear-draft')
  Object.assign(connection, { ready: false, syncing: false, pending: 0, issues: [], warning: '', lastSync: null })
  // Keep pending work for the original operator. Otherwise remove customer details at sign-out.
  if (previous && supported()) lock(previous, async () => {
    const db = await storage(previous.id)
    if (db && !db.queue.length) await storage(previous.id, { ids: db.ids, queue: [] })
  }).catch(() => { connection.warning = 'Unable to clear the local copy. Check device storage.' })
}

export async function resumeSession(error) {
  if (!retryable(error) || !supported()) return null
  const id = Number(sessionStorage.getItem(sessionKey))
  const db = id && await storage(id)
  if (!db?.data) return null
  connection.offline = true
  return db.user
}

export async function startSession(user) {
  if (!user || !transport) return
  if (sessionStorage.getItem(sessionKey) !== String(user.id)) sessionStorage.removeItem('align:new-client-footwear-draft')
  const current = { id: user.id, name: user.name, role: user.role }
  operator = current
  sessionStorage.setItem(sessionKey, user.id)
  if (!supported()) {
    connection.warning = 'Offline storage requires HTTPS and a supported browser.'
    return
  }
  const db = await storage(user.id).catch(() => null)
  if (current !== operator) return
  if (db) report(current, db)
  if (db?.data) synchronize()
  else await synchronize()
}

function resolvePath(path, ids) {
  return path.split('/').map(part => ids[part] ?? part).join('/')
}

function payload(op, ids) {
  if (!op.form) return op.body
  const form = new FormData()
  for (const [key, value] of op.body) {
    const foreign = key === 'client_id' || key === 'sessions[0][shoe_id]'
    form.append(key, foreign ? ids[value] ?? value : value)
  }
  return form
}

function send(user, op, ids) {
  return transport.request({
    url: resolvePath(op.path, ids), method: op.method, data: payload(op, ids), timeout: 30000,
    headers: { 'X-Operator-Id': String(user.id), 'X-Operation-Id': op.id, 'X-Recorded-At': op.time },
  })
}

function rememberIds(db, op, result) {
  if (op.path === '/clients') {
    db.ids['client-' + op.id] = result.id
    db.ids['shoe-' + op.id] = result.shoes[0].id
  }
  if (op.path === '/orders') {
    db.ids['order-' + op.id] = result.id
    db.ids['session-' + op.id] = result.cleaning_sessions[0].id
    db.ids['shoe-' + op.id] = result.cleaning_sessions[0].shoe_id
  }
}

async function refresh(user, db) {
  const { data } = await transport.get('/offline', { timeout: 20000 })
  if (operator !== user || data.operator !== user.id) return
  const changed = db.dirty
  // Local records keep their temporary IDs until the entire snapshot is replaced.
  Object.assign(db, { data, user, updated: Date.now(), dirty: false, localIds: { ...db.ids } })
  await save(user, db)
  if (changed) connection.revision++
}

async function drain(user, db, retry) {
  connection.syncing = !!db.queue.length
  const blocked = new Set()
  for (const op of [...db.queue]) {
    if (operator !== user) return
    if (op.keys.some(key => blocked.has(key)) || (op.error && !retry)) {
      op.keys.forEach(key => blocked.add(key))
      continue
    }
    try {
      const { data } = await send(user, op, db.ids)
      rememberIds(db, op, data)
      db.queue = db.queue.filter(item => item.id !== op.id)
      db.dirty = true
    } catch (error) {
      if (![404, 409, 413, 422].includes(error.response?.status)) throw error
      op.error = Object.values(error.response.data?.errors || {}).flat()[0] || error.response.data?.message || 'Check this record with a supervisor.'
      op.keys.forEach(key => blocked.add(key))
    }
    await save(user, db)
  }
  if (!db.queue.length) await refresh(user, db)
}

export async function synchronize(retry = false) {
  const user = operator
  if (!user || !supported()) return
  if (checking === user) return
  if (!navigator.onLine) { connection.offline = true; return }
  checking = user
  try {
    const { data } = await transport.get('/me', { timeout: 6000 })
    if (operator !== user) return
    if (data.user?.id !== user.id) {
      window.dispatchEvent(new Event('auth:expired'))
      return
    }
    connection.offline = false
    await lock(user, async () => {
      if (operator !== user) return
      const db = await storage(user.id) || { ids: {}, queue: [] }
      await drain(user, db, retry)
    })
  } catch (error) {
    if (operator !== user) return
    if (retryable(error)) connection.offline = true
    else if ([401, 403].includes(error.response?.status)) window.dispatchEvent(new Event('auth:expired'))
    else connection.warning = 'Sync unavailable. Check the server and device storage, then retry.'
  } finally {
    if (checking === user) {
      checking = null
      connection.syncing = false
    }
  }
}

function makeOperation(method, path, input) {
  const form = input instanceof FormData
  const body = form ? Array.from(input.entries()) : JSON.parse(JSON.stringify(input))
  return { id: crypto.randomUUID(), method, path, form, body, time: new Date().toISOString() }
}

function queueLocal(db, op, user) {
  const result = applyLocal(db.data, op, user)
  const [, resource, id] = op.path.split('/')
  const order = resource === 'cleaning-sessions' ? db.data.orders.find(o => o.id === result.order_id)
    : resource === 'orders' ? (id ? db.data.orders.find(o => String(o.id) === id) : result) : null
  const client = resource === 'clients' ? result : db.data.clients.find(c => c.shoes.some(s => String(s.id) === id))
  op.keys = order ? ['order:' + order.id, 'client:' + order.client_id, ...order.cleaning_sessions.map(s => 'tag:' + s.tag_id)]
    : ['client:' + client?.id]
  op.label = order ? order.reference + ' · ' + (resource === 'cleaning-sessions' ? op.body.status : id ? 'Payment ' + op.body.amount : 'Intake')
    : client?.name || 'Footwear'
  if (order) order.pending_sync = true
  db.queue.push(op)
  return { data: structuredClone(result), queued: true }
}

const reads = /^\/(dashboard|tags\/available|(?:clients|orders)(?:\/[^/]+)?)$/
const writes = /^\/(clients(?:\/[^/]+)?|shoes\/[^/]+|orders(?:\/[^/]+\/payments)?|cleaning-sessions\/[^/]+\/status)$/

export function withOffline(http) {
  transport = http
  async function get(path, config = {}) {
    const user = operator
    if (!user || !supported() || !reads.test(path)) return http.get(path, config)
    const db = await storage(user.id).catch(() => null)
    if (operator !== user) throw new Error('Session changed')
    if (!db?.data) return http.get(path, config)
    report(user, db)
    if (navigator.onLine && !connection.offline && !db.queue.length && !db.dirty) {
      try {
        return await http.get(resolvePath(path, db.ids), { timeout: 10000, ...config })
      } catch (error) {
        if (!retryable(error)) throw error
        connection.offline = true
      }
    }
    const key = resolvePath(path, db.localIds || db.ids)
    const params = { ...config.params }
    if (key === '/orders' && /^POS-[a-f0-9]{8}$/i.test(params.search)) {
      const local = Object.keys(db.ids).find(id => id.startsWith('order-' + params.search.slice(4).toLowerCase()))
      const official = db.data.orders.find(order => order.id === db.ids[local])
      if (official) params.search = official.reference
    }
    return { data: readLocal(db.data, key, params) }
  }

  async function write(method, path, input, config) {
    const user = operator
    if (!user || !supported() || !writes.test(path)) return http[method](path, input, config)
    return lock(user, async () => {
      const db = await storage(user.id)
      if (operator !== user) throw new Error('Session changed')
      if (!db?.data) {
        if (connection.offline || !navigator.onLine) throw new Error('Connect once to prepare this device for offline work.')
        return http[method](path, input, config)
      }
      const op = makeOperation(method, path, input)
      op.path = resolvePath(path, db.localIds || db.ids)
      if (op.form) op.body = Array.from(payload(op, db.localIds || db.ids).entries())
      if (navigator.onLine && !connection.offline && !db.queue.length && !db.dirty) {
        try {
          const response = await send(user, op, db.ids)
          try { await refresh(user, db) }
          catch { connection.warning = 'Offline copy needs refreshing. Retry sync.' }
          return response
        } catch (error) {
          if (!retryable(error)) throw error
          connection.offline = true
        }
      }
      const result = queueLocal(db, op, user)
      await save(user, db)
      return result
    })
  }
  return { get, post: (...args) => write('post', ...args), patch: (...args) => write('patch', ...args), delete: http.delete }
}

export function monitorConnection() {
  window.addEventListener('offline', () => { connection.offline = true })
  window.addEventListener('online', () => { if (operator) synchronize(); else connection.offline = false })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') synchronize()
  })
  window.setInterval(() => {
    if (!operator || checking || !supported()) return
    if (connection.offline || connection.pending || connection.warning || Date.now() - connection.lastSync > 120000) {
      synchronize()
      return
    }
    // A POS may still be connected to the router during an internet outage.
    transport.get('/health', { timeout: 5000 }).then(({ data }) => {
      if (data.status !== 'ok') connection.offline = true
    }).catch(() => { connection.offline = true })
  }, 15000)
}

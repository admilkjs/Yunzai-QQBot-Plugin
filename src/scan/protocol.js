import crypto from 'node:crypto'
import https from 'node:https'

// 协议参考自 @tencent-connect/qqbot-connector（MIT），直接使用 Node 内置 crypto / https 实现
const HOSTS = { production: 'q.qq.com', test: 'test.q.qq.com' }
const POLL_INTERVAL_MS = 2000
const REQUEST_TIMEOUT_MS = 10000

export const BindStatus = Object.freeze({
  NONE: 0,
  PENDING: 1,
  COMPLETED: 2,
  EXPIRED: 3
})

export function getQQBotHost (env = 'production') {
  return HOSTS[env] || HOSTS.production
}

export function generateBindKey () {
  return crypto.randomBytes(32).toString('base64')
}

export function decryptSecret (encryptedBase64, keyBase64) {
  const key = Buffer.from(keyBase64, 'base64')
  const buf = Buffer.from(encryptedBase64, 'base64')
  const iv = buf.subarray(0, 12)
  const authTag = buf.subarray(buf.length - 16)
  const ciphertext = buf.subarray(12, buf.length - 16)
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(authTag)
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
}

function postJson (url, body, timeoutMs = REQUEST_TIMEOUT_MS, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'))
      return
    }
    const payload = JSON.stringify(body)
    const target = new URL(url)
    let settled = false
    const finish = (fn, val) => {
      if (settled) return
      settled = true
      signal?.removeEventListener('abort', onAbort)
      fn(val)
    }
    const onAbort = () => {
      req.destroy()
      finish(reject, new DOMException('Aborted', 'AbortError'))
    }

    const req = https.request({
      hostname: target.hostname,
      path: target.pathname + target.search,
      method: 'POST',
      timeout: timeoutMs,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      }
    }, res => {
      if (res.statusCode !== 200) {
        res.resume()
        finish(reject, new Error(`HTTP ${res.statusCode} from ${url}`))
        return
      }
      let raw = ''
      res.on('data', chunk => { raw += chunk })
      res.on('end', () => {
        try { finish(resolve, JSON.parse(raw)) } catch (err) { finish(reject, err) }
      })
    })

    signal?.addEventListener('abort', onAbort, { once: true })
    req.on('error', err => finish(reject, err))
    req.on('timeout', () => {
      req.destroy()
      finish(reject, new Error(`timeout fetching ${url}`))
    })
    req.end(payload)
  })
}

export async function createBindTask (env = 'production', timeoutMs = REQUEST_TIMEOUT_MS, signal) {
  const url = `https://${getQQBotHost(env)}/lite/create_bind_task`
  const key = generateBindKey()
  const res = await postJson(url, { key }, timeoutMs, signal)
  if (res.retcode !== 0) throw new Error(res.msg || 'create_bind_task failed')
  if (!res.data?.task_id) throw new Error('create_bind_task: missing task_id')
  return { taskId: String(res.data.task_id), key }
}

export async function pollBindResult (taskId, env = 'production', timeoutMs = REQUEST_TIMEOUT_MS, signal) {
  const url = `https://${getQQBotHost(env)}/lite/poll_bind_result`
  const res = await postJson(url, { task_id: taskId }, timeoutMs, signal)
  if (res.retcode !== 0) throw new Error(res.msg || 'poll_bind_result failed')
  return {
    status: res.data?.status ?? BindStatus.NONE,
    botAppId: String(res.data?.bot_appid ?? ''),
    botEncryptSecret: res.data?.bot_encrypt_secret ?? '',
    userOpenid: res.data?.user_openid || undefined
  }
}

export function buildConnectUrl (taskId, source = '') {
  return `https://${getQQBotHost('production')}/qqbot/openclaw/connect.html?task_id=${encodeURIComponent(taskId)}&source=${encodeURIComponent(source)}&_wv=2`
}

function abortError () {
  return new DOMException('Aborted', 'AbortError')
}

function sleep (ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(abortError()); return }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(abortError())
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

async function pollBindTask (taskId, key, env, intervalMs, signal) {
  while (!signal?.aborted) {
    let result
    try {
      result = await pollBindResult(taskId, env, REQUEST_TIMEOUT_MS, signal)
    } catch (err) {
      if (signal?.aborted) throw abortError()
      await sleep(intervalMs, signal)
      continue
    }
    if (result.status === BindStatus.COMPLETED) {
      const appSecret = decryptSecret(result.botEncryptSecret, key)
      return { outcome: 'scanned', appId: result.botAppId, appSecret, userOpenid: result.userOpenid }
    }
    if (result.status === BindStatus.EXPIRED) return { outcome: 'expired' }
    await sleep(intervalMs, signal)
  }
  throw abortError()
}

/**
 * 回调式扫码连接（对应 connector 的 startQrConnect），返回停止函数 stop()。
 * 二维码过期自动创建新任务并通过 onQrDisplayed 回调新 URL。
 */
export function startQrConnect (callbacks, options = {}) {
  const inner = new AbortController()
  const signal = combineSignals(inner.signal, options.signal)
  const env = options.env || 'production'
  const interval = options.pollIntervalMs || POLL_INTERVAL_MS

  const loop = (async () => {
    for (;;) {
      if (signal.aborted) throw abortError()
      let task
      try {
        task = await createBindTask(env, options.timeoutMs || REQUEST_TIMEOUT_MS, signal)
      } catch (err) {
        if (signal.aborted) throw abortError()
        throw new Error(`获取绑定任务失败: ${err instanceof Error ? err.message : String(err)}`, { cause: err })
      }
      const url = buildConnectUrl(task.taskId, options.source || '')
      callbacks.onQrDisplayed?.(url)

      const result = await pollBindTask(task.taskId, task.key, env, interval, signal)
      if (result.outcome === 'scanned') {
        callbacks.onSuccess([{ appId: result.appId, appSecret: result.appSecret, userOpenid: result.userOpenid }])
        return
      }
      callbacks.onQrExpired?.()
    }
  })()

  loop.catch(err => {
    if (err?.name === 'AbortError' || signal.aborted) {
      callbacks.onFailure(new Error('已取消'))
      return
    }
    callbacks.onFailure(err instanceof Error ? err : new Error(String(err)))
  })

  return () => inner.abort()
}

export function qrConnect (options = {}) {
  return new Promise((resolve, reject) => {
    startQrConnect({ onSuccess: resolve, onFailure: reject }, options)
  })
}

function combineSignals (a, b) {
  if (!b) return a
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([a, b])
  const ctl = new AbortController()
  const abort = () => ctl.abort()
  if (a.aborted || b.aborted) ctl.abort()
  else {
    a.addEventListener('abort', abort, { once: true })
    b.addEventListener('abort', abort, { once: true })
  }
  return ctl.signal
}

export { combineSignals }

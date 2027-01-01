import { spawn } from 'node:child_process'
import { QR_PAGE_HTML } from './qr-page.js'
import {
  createOrGetPanelSession,
  getPanelSessionSnapshot,
  refreshPanelSession,
  cancelPanelSession,
} from '../scan/panel-session.js'

const guobaPaths = await import('../../../Guoba-Plugin/utils/paths.js').catch(() => null)
export const REAL_MOUNT_PREFIX = guobaPaths?._paths?.server?.realMountPrefix || '/guoba-plugin-mock-root'
export const MOUNT_PATH = `${REAL_MOUNT_PREFIX}/qqbot-scan`

let lastBrowserHit = null

function getOrigin (req) {
  const proto = (req.headers['x-forwarded-proto'] || req.protocol || 'http').toString().split(',')[0].trim()
  const host = req.headers['x-forwarded-host'] || req.get?.('host') || req.headers.host || '127.0.0.1'
  return `${proto}://${String(host).split(',')[0].trim()}`
}

function sendJson (res, code, data) {
  if (typeof res.status === 'function') res.status(code)
  else res.statusCode = code
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(data))
}

function sendHtml (res, html) {
  if (typeof res.status === 'function') res.status(200)
  else res.statusCode = 200
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(html)
}

function readBody (req) {
  if (req.body && typeof req.body === 'object') return Promise.resolve(req.body)
  return new Promise(resolve => {
    let raw = ''
    req.on('data', c => { if (raw.length < 65536) raw += c })
    req.on('end', () => {
      try { resolve(JSON.parse(raw || '{}')) } catch { resolve({}) }
    })
    req.on('error', () => resolve({}))
  })
}

export function ensureQrRoutes () {
  const app = globalThis.Guoba?.app
  if (!app || typeof app.use !== 'function') return false
  if (app.__qqBotScanDispatcher) return true

  // 统一放一个分发函数并插到 Express 栈最前面，避免被锅巴 ErrorController 的 *splat 兜底 404 抢先匹配
  const dispatcher = (req, res, next) => {
    const rawUrl = req.originalUrl || req.url || ''
    const parsed = new URL(rawUrl, 'http://localhost')
    const pathname = parsed.pathname.replace(/\/+$/, '')
    const method = req.method
    const key = parsed.searchParams.get('key')

    if (method === 'GET' && pathname.endsWith('/qqbot-scan')) {
      return sendHtml(res, QR_PAGE_HTML)
    }
    if (method === 'GET' && pathname.endsWith('/qqbot-scan/api/state')) {
      return sendJson(res, 200, getPanelSessionSnapshot(key))
    }
    if (method === 'POST' && pathname.endsWith('/qqbot-scan/api/start')) {
      return readBody(req).then(body => {
        const s = createOrGetPanelSession({ forceNew: !!body.force })
        sendJson(res, 200, { ok: true, key: s.key, state: getPanelSessionSnapshot(s.key) })
      }).catch(err => sendJson(res, 500, { ok: false, error: err.message }))
    }
    if (method === 'POST' && pathname.endsWith('/qqbot-scan/api/refresh')) {
      return readBody(req).then(body => {
        const k = body.key || key
        if (!k || getPanelSessionSnapshot(k).phase === 'not_found') {
          return sendJson(res, 403, { ok: false, error: '无效会话' })
        }
        refreshPanelSession(k)
        sendJson(res, 200, { ok: true, state: getPanelSessionSnapshot(k) })
      })
    }
    if (method === 'POST' && pathname.endsWith('/qqbot-scan/api/cancel')) {
      return readBody(req).then(body => {
        const k = body.key || key
        if (!k || getPanelSessionSnapshot(k).phase === 'not_found') {
          return sendJson(res, 403, { ok: false, error: '无效会话' })
        }
        cancelPanelSession(k)
        sendJson(res, 200, { ok: true, state: getPanelSessionSnapshot(k) })
      })
    }

    // 记录浏览器请求来源 origin（只读不动响应）
    try {
      if (req.headers.host) lastBrowserHit = { app, origin: getOrigin(req), at: Date.now() }
    } catch {}
    next()
  }

  app.use(dispatcher)
  const stack = (app._router || app.router)?.stack
  if (Array.isArray(stack) && stack.length) stack.unshift(stack.pop())

  app.__qqBotScanDispatcher = dispatcher
  return true
}

function currentOrigin () {
  if (lastBrowserHit && Date.now() - lastBrowserHit.at < 10 * 60 * 1000) return lastBrowserHit.origin
  const server = globalThis.Guoba?.server
  const addr = server?.address?.()
  const port = typeof addr === 'object' && addr ? addr.port : 2536
  return `http://127.0.0.1:${port}`
}

export function buildQrPageUrl (sessionKey) {
  ensureQrRoutes()
  const base = `${currentOrigin()}${MOUNT_PATH}`
  return sessionKey ? `${base}?key=${sessionKey}` : base
}

export function openInBrowser (url, logger = console) {
  const platform = process.platform
  let command = 'xdg-open'
  let args = [url]
  if (platform === 'darwin') command = 'open'
  else if (platform === 'win32') { command = 'cmd'; args = ['/c', 'start', '', url] } else if (!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) return false
  try {
    const child = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true })
    child.on('error', err => logger.warn?.(`[QQBot] 拉起浏览器失败: ${err.message}`))
    child.unref()
    return true
  } catch (err) {
    logger.warn?.(`[QQBot] 拉起浏览器失败: ${err.message}`)
    return false
  }
}

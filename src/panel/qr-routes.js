import { spawn } from 'node:child_process'
import { QR_PAGE_HTML } from './qr-page.js'
import {
  createOrGetPanelSession,
  getPanelSessionSnapshot,
  refreshPanelSession,
  cancelPanelSession,
} from '../scan/panel-session.js'

const MOUNT_PATH = '/qqbot-bind'
let lastBrowserHit = null

function getOrigin (req) {
  const proto = (req.headers['x-forwarded-proto'] || req.protocol || 'http').toString().split(',')[0].trim()
  const host = req.headers['x-forwarded-host'] || req.get?.('host') || req.headers.host || '127.0.0.1'
  return `${proto}://${String(host).split(',')[0].trim()}`
}

function sendJson (res, code, data) {
  const text = JSON.stringify(data)
  if (typeof res.status === 'function') res.status(code)
  else res.statusCode = code
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(text)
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

function mountOnApp (app) {
  if (!app || app.__qqBotScanMounted) return
  app.__qqBotScanMounted = true

  // 记录浏览器来源 origin（放到 Express 栈最前，保证在锅巴自身路由消费请求前执行）
  if (typeof app.use === 'function') {
    const recorder = (req, _res, next) => {
      try {
        if (req.originalUrl && !req.originalUrl.startsWith(MOUNT_PATH)) {
          lastBrowserHit = { app, origin: getOrigin(req), at: Date.now() }
        }
      } catch {}
      next()
    }
    app.use(recorder)
    const stack = (app._router || app.router)?.stack
    if (Array.isArray(stack) && stack.length) {
      const layer = stack.pop()
      stack.unshift(layer)
    }
  }

  if (Array.isArray(app.skip_auth) && !app.skip_auth.includes(MOUNT_PATH)) app.skip_auth.push(MOUNT_PATH)
  if (Array.isArray(app.quiet) && !app.quiet.includes(MOUNT_PATH)) app.quiet.push(MOUNT_PATH)

  app.get(MOUNT_PATH, (_req, res) => sendHtml(res, QR_PAGE_HTML))
  app.get(MOUNT_PATH + '/api/state', (req, res) => {
    sendJson(res, 200, getPanelSessionSnapshot(req.query?.key))
  })

  app.post(MOUNT_PATH + '/api/start', async (req, res) => {
    try {
      const body = await readBody(req)
      const s = createOrGetPanelSession({ forceNew: !!body.force })
      sendJson(res, 200, { ok: true, key: s.key, state: getPanelSessionSnapshot(s.key) })
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err.message })
    }
  })
  app.post(MOUNT_PATH + '/api/refresh', async (req, res) => {
    const body = await readBody(req)
    const key = body.key || req.query?.key
    if (!key || getPanelSessionSnapshot(key).phase === 'not_found') {
      sendJson(res, 403, { ok: false, error: '无效会话' })
      return
    }
    refreshPanelSession(key)
    sendJson(res, 200, { ok: true, state: getPanelSessionSnapshot(key) })
  })
  app.post(MOUNT_PATH + '/api/cancel', async (req, res) => {
    const body = await readBody(req)
    const key = body.key || req.query?.key
    if (!key || getPanelSessionSnapshot(key).phase === 'not_found') {
      sendJson(res, 403, { ok: false, error: '无效会话' })
      return
    }
    cancelPanelSession(key)
    sendJson(res, 200, { ok: true, state: getPanelSessionSnapshot(key) })
  })
}

export function ensureQrRoutes () {
  if (globalThis.Bot?.express) mountOnApp(globalThis.Bot.express)
  if (globalThis.Guoba?.app) mountOnApp(globalThis.Guoba.app)
  return !!globalThis.Bot?.express || !!globalThis.Guoba?.app
}

export function buildQrPageUrl (sessionKey) {
  ensureQrRoutes()
  const hit = lastBrowserHit && Date.now() - lastBrowserHit.at < 10 * 60 * 1000 ? lastBrowserHit : null
  let origin = hit?.origin
  if (!origin) {
    const addr = globalThis.Bot?.server?.address?.()
    const port = typeof addr === 'object' && addr ? addr.port : 2536
    origin = `http://127.0.0.1:${port}`
  }
  return `${origin}${MOUNT_PATH}?key=${sessionKey}`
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

export function buildBasePageUrl () {
  ensureQrRoutes()
  const hit = lastBrowserHit && Date.now() - lastBrowserHit.at < 10 * 60 * 1000 ? lastBrowserHit : null
  let origin = hit?.origin
  if (!origin) {
    const addr = globalThis.Bot?.server?.address?.()
    const port = typeof addr === 'object' && addr ? addr.port : 2536
    origin = `http://127.0.0.1:${port}`
  }
  return `${origin}${MOUNT_PATH}`
}

export function createOrGetAndBuildUrl (forceNew = false) {
  ensureQrRoutes()
  const session = createOrGetPanelSession({ forceNew })
  const url = buildQrPageUrl(session.key)
  return { session, url }
}

import QRCode from 'qrcode'
import { config, configSave } from '../config.js'
import { BindingService } from './service.js'

let activeSession = null
const SCAN_TIMEOUT_MS = 5 * 60 * 1000

function withTimeout (promise, ms, label) {
  let timer
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label}超时（${Math.round(ms / 1000)}s）`)), ms)
    })
  ]).finally(() => clearTimeout(timer))
}

async function postJsonFetch (url, body, headers = {}) {
  const res = await withTimeout(fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body ? JSON.stringify(body) : undefined
  }), 8000, 'QQ 接口请求')
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

async function fetchBotProfile (appId, appSecret) {
  try {
    const tokenRes = await postJsonFetch('https://bots.qq.com/app/getAppAccessToken', { appId, clientSecret: appSecret })
    if (!tokenRes?.access_token) return { botId: appId, username: '' }
    const res = await withTimeout(fetch('https://api.sgroup.qq.com/users/@me', {
      headers: { Authorization: `QQBot ${tokenRes.access_token}` }
    }), 8000, '获取机器人信息')
    if (!res.ok) return { botId: appId, username: '' }
    const me = await res.json()
    const botId = me?.id && /^\d{5,}$/.test(String(me.id)) ? String(me.id) : appId
    return { botId, username: me?.username || '' }
  } catch {
    return { botId: appId, username: '' }
  }
}

export async function persistScanCredentials (credentials, options = {}) {
  const { appId, appSecret } = credentials
  if (!appId || !appSecret) throw new Error('扫码返回的 AppID 或 AppSecret 为空')

  const profile = options.profile || await fetchBotProfile(appId, appSecret)
  const botId = profile.botId || appId
  const tokenList = config.token ||= []
  const idx = tokenList.findIndex(item => {
    const parts = String(item).split(':')
    return parts[1] === appId || parts[0] === botId
  })

  let tokenStr
  if (idx >= 0) {
    const parts = tokenList[idx].split(':')
    tokenStr = [parts[0] || botId, appId, parts[2] || 'qrcode', appSecret, parts[4] || '1', parts[5] || '1'].join(':')
    tokenList[idx] = tokenStr
  } else {
    tokenStr = [botId, appId, 'qrcode', appSecret, '1', '1'].join(':')
    tokenList.push(tokenStr)
  }

  await configSave()
  return { tokenStr, botId, appId, username: profile.username, existed: idx >= 0 }
}

export async function connectBotSafe (adapter, botId, tokenStr) {
  try {
    if (Bot[botId]?.logout) await Promise.race([Bot[botId].logout(), new Promise(r => setTimeout(r, 5000))])
    await withTimeout(Promise.resolve(adapter.connect(tokenStr)), 25000, '机器人上线')
    return { ok: true, message: '已成功上线' }
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) }
  }
}

export function getActiveScanService () {
  return activeSession?.service || null
}

export function disposeActiveScan (reason = '插件卸载或重载，扫码任务已终止') {
  if (activeSession) {
    activeSession.finished = true
    activeSession.service.dispose(reason)
    activeSession = null
  }
}

export async function startScanLogin (plugin, adapter, options = {}) {
  const replaced = !!(activeSession && !activeSession.service.disposed)
  if (replaced) disposeActiveScan('已被新的扫码任务取代')

  const timeoutMs = options.timeoutMs || SCAN_TIMEOUT_MS
  const send = async msg => {
    try {
      await Promise.resolve(plugin.reply(msg, false))
    } catch (err) {
      logger.error(`[QQBot] 发送扫码提示失败：${err.message}`)
    }
  }

  const service = new BindingService({
    source: options.source || 'Yunzai-QQBot-Plugin',
    logger,
    connect: options.connect,
    timeoutMs,
    renderQr: options.renderQr || (url => adapter.makeQRCode(url))
  })

  const session = { service, finished: false, lastUrl: '', qrCount: 0, failedReason: '', consolePrinted: false }
  let readyResolve
  const readyPromise = new Promise(resolve => { readyResolve = resolve })
  activeSession = session

  // 控制台打印可点击链接与 ASCII 二维码（仅一次，方便 SSH 操作员备用）
  service.attach({
    id: 'console',
    printQrToConsole: false,
    onQrDisplayed (url) {
      if (session.consolePrinted) return
      session.consolePrinted = true
      console.log(`[QQBot 扫码登录] 扫码链接: ${url}`)
      QRCode.toString(url, { type: 'terminal', small: true }).then(qr => console.log(`\n${qr}`)).catch(() => {})
    }
  })

  service.subscribe(phase => {
    if (session.finished) return
    if (phase.kind === 'waiting') {
      if (phase.url === session.lastUrl) return
      session.lastUrl = phase.url
      session.qrCount += 1
      const isFirst = session.qrCount === 1
      ;(async () => {
        if (phase.qrImage) await send(segment.image(phase.qrImage))
        const lines = [
          isFirst ? '请使用手机 QQ 扫描上方二维码，完成机器人绑定' : `二维码已过期，已自动刷新新二维码（第 ${session.qrCount} 张）`,
          '',
          `扫码链接（图片异常时可复制到浏览器打开）：\n${phase.url}`,
          '',
          `· 请在 ${Math.round(timeoutMs / 60000)} 分钟内完成扫码，二维码过期会自动刷新`,
          '· 发送 #QQBot取消扫码 可随时终止任务',
          '· 扫码页面为 QQ 官方授权页，默认显示接入方为“第三方机器人”'
        ]
        if (isFirst && replaced) lines.push('· 上一个未完成的扫码任务已被本次任务替代')
        const text = lines.join('\n')
        await send(text)
        if (isFirst) readyResolve()
      })()
    } else if (phase.kind === 'saving') {
      send('扫码成功！正在保存凭据并尝试连接机器人…')
    } else if (phase.kind === 'failed') {
      session.failedReason = phase.reason
    }
  })

  const finishPromise = service.start().then(async credentials => {
    if (session.finished || activeSession !== session) return null
    session.finished = true
    activeSession = null

    if (!credentials) {
      if (session.failedReason) await send(`扫码绑定失败：${session.failedReason}`)
      else if (service.disposeReason.includes('超时')) await send(`扫码超时（${Math.round(timeoutMs / 60000)} 分钟未完成），已自动结束任务。可重新发送 #QQBot扫码登录 重试。`)
      return null
    }

    try {
      const saved = await persistScanCredentials(credentials, { profile: options.profile })
      const connected = options.skipConnect
        ? { ok: true, message: '已跳过自动连接（测试模式）' }
        : await connectBotSafe(adapter, saved.botId, saved.tokenStr)
      const lines = [
        connected.ok ? 'QQBot 扫码绑定成功！' : '扫码凭据已保存，自动连接未完成',
        `机器人：${saved.username || saved.botId}（QQ/标识：${saved.botId}）`,
        `AppID：${saved.appId}`,
        `配置状态：凭据已${saved.existed ? '更新到原有账号条目' : '添加到 token 列表'}并保存至 config/QQBot.yaml`,
        `上线状态：${connected.message}${connected.ok ? '' : '（可稍后重启 Yunzai 或使用锅巴面板重连）'}`
      ]
      await send(lines.join('\n'))
      return saved
    } catch (err) {
      logger.error('[QQBot] 扫码凭据保存失败：', err)
      await send(`扫码已成功，但写入配置失败：${err.message}\n请手动将 AppID 与 AppSecret 添加到 config/QQBot.yaml 的 token 列表（AppID：${credentials.appId}）`)
      return null
    }
  }).catch(async err => {
    session.finished = true
    if (activeSession === session) activeSession = null
    logger.error('[QQBot] 扫码流程异常：', err)
    await send(`扫码登录流程异常终止：${err instanceof Error ? err.message : String(err)}`)
    return null
  })

  void finishPromise
  await Promise.race([readyPromise, new Promise(r => setTimeout(r, 12000))])
  return true
}

export function cancelScanLogin (plugin) {
  if (activeSession && !activeSession.service.disposed) {
    const s = activeSession
    activeSession = null
    s.service.dispose('已手动取消')
    s.finished = true
    plugin.reply('已取消当前扫码登录任务', true)
    return true
  }
  plugin.reply('当前没有正在进行的扫码登录任务', true)
  return false
}

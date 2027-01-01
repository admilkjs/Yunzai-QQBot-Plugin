import crypto from 'node:crypto'
import QRCode from 'qrcode'
import { BindingService } from './service.js'
import { persistScanCredentials, connectBotSafe, disposeActiveScan } from './index.js'

const PANEL_TIMEOUT_MS = 5 * 60 * 1000
const sessions = new Map()
let currentSession = null

function cleanOldSessions () {
  const keys = [...sessions.keys()]
  while (keys.length > 5) {
    const k = keys.shift()
    const s = sessions.get(k)
    if (s?.running) break
    sessions.delete(k)
  }
}

export async function pushQrToNotifyUsers (qrDataUrl, targets, testAdapter) {
  const base64 = 'base64://' + String(qrDataUrl).split(',')[1]
  const defaultUin = (Bot.uin || []).find(u => Bot[u]?.adapter?.name === 'QQBot') || Object.keys(Bot).find(k => Bot[k]?.adapter?.name === 'QQBot')
  const adapter = testAdapter || (await import('../adapter.js')).adapter
  let sent = 0
  let failed = 0
  for (const raw of targets.map(t => String(t).trim()).filter(Boolean)) {
    let botUin = defaultUin
    let userId = raw
    if (raw.includes(':')) {
      const idx = raw.indexOf(':')
      const maybeBot = raw.slice(0, idx)
      if (Bot[maybeBot]?.adapter?.name === 'QQBot') {
        botUin = maybeBot
        userId = raw.slice(idx + 1)
      }
    }
    if (!botUin || !Bot[botUin]) { failed++; continue }
    try {
      await adapter.sendFriendMsg(
        { self_id: botUin, user_id: userId, bot: Bot[botUin], time: Date.now() / 1000, message_id: '' },
        [segment.image(base64)],
      )
      sent++
    } catch (err) {
      failed++
      logger.error(`[QQBot] 二维码私聊推送给 ${userId} 失败：${err.message}`)
    }
  }
  return { sent, failed }
}

export function createOrGetPanelSession (options = {}) {
  if (!options.forceNew && currentSession?.running) return currentSession

  if (currentSession?.running) currentSession.service.dispose('已被新的面板扫码任务替代')
  disposeActiveScan('已从锅巴面板发起新的扫码任务')

  const timeoutMs = options.timeoutMs || PANEL_TIMEOUT_MS
  const key = crypto.randomBytes(18).toString('hex')
  const session = {
    key,
    running: true,
    state: 'starting',
    url: '',
    qrDataUrl: '',
    qrIssuedAt: 0,
    reason: '',
    failReason: '',
    result: null,
    startedAt: Date.now(),
    expiresAt: Date.now() + timeoutMs,
    notifyUsers: Array.isArray(options.notifyUsers) ? options.notifyUsers.map(String) : [],
    pushedFirstQr: false,
    pushInfo: null,
    autoConnect: options.autoConnect !== false,
    source: options.source || 'guoba-panel',
  }

  const service = new BindingService({
    source: options.source || 'guoba-panel',
    logger,
    connect: options.connect,
    timeoutMs,
    renderQr: options.renderQr || (url => QRCode.toDataURL(url, {
      width: 360,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#202220', light: '#fafaf8' },
    })),
  })
  session.service = service

  service.subscribe(phase => {
    if (phase.kind === 'waiting') {
      session.state = 'waiting'
      session.url = phase.url || ''
      session.qrDataUrl = phase.qrImage || ''
      session.qrIssuedAt = phase.issuedAt || Date.now()
      if (!session.pushedFirstQr && phase.qrImage && session.notifyUsers.length) {
        session.pushedFirstQr = true
        pushQrToNotifyUsers(phase.qrImage, session.notifyUsers)
          .then(info => { session.pushInfo = info })
          .catch(err => logger.error('[QQBot] 面板二维码私聊推送异常：', err))
      }
    } else if (phase.kind === 'saving') {
      session.state = 'saving'
    } else if (phase.kind === 'failed') {
      session.failReason = phase.reason
    }
  })

  sessions.set(key, session)
  currentSession = session
  cleanOldSessions()

  session.promise = service.start().then(async credentials => {
    session.running = false
    if (!credentials) {
      if (session.failReason) {
        session.state = 'failed'
        session.reason = session.failReason
      } else if (service.disposeReason.includes('超时')) {
        session.state = 'timeout'
        session.reason = `扫码超时（${Math.round(timeoutMs / 60000)} 分钟未完成），已自动结束`
      } else {
        session.state = 'cancelled'
        session.reason = service.disposeReason || '已取消'
      }
      return null
    }

    try {
      const adapter = options.adapter || (await import('../adapter.js')).adapter
      const saved = await persistScanCredentials(credentials, { profile: options.profile })
      const connected = session.autoConnect
        ? options.skipConnect
          ? { ok: true, message: '已保存（测试跳过连接）' }
          : await connectBotSafe(adapter, saved.botId, saved.tokenStr)
        : { ok: false, message: '已按设置仅保存凭据' }
      session.result = {
        botId: saved.botId,
        appId: saved.appId,
        username: saved.username,
        existed: saved.existed,
        connected: connected.ok,
        message: connected.message,
      }
      session.state = connected.ok ? 'done' : 'saved'
      session.reason = connected.ok
        ? `机器人已自动上线（${saved.existed ? '已更新原账号凭据' : '已新增到账号列表'}）`
        : session.autoConnect
          ? `凭据已写入 config/QQBot.yaml，但暂未上线：${connected.message}`
          : '凭据已写入 config/QQBot.yaml（已设置不自动连接，重启后生效）'
      return saved
    } catch (err) {
      logger.error('[QQBot] 面板扫码保存凭据失败：', err)
      session.state = 'failed'
      session.reason = `凭据保存失败：${err instanceof Error ? err.message : String(err)}`
      return null
    }
  }).catch(err => {
    session.running = false
    session.state = 'failed'
    session.reason = `扫码流程异常：${err instanceof Error ? err.message : String(err)}`
    logger.error('[QQBot] 面板扫码流程异常：', err)
    return null
  })

  return session
}

function findSession (key) {
  if (!key) return currentSession
  return sessions.get(String(key)) || null
}

export function getPanelSessionSnapshot (key) {
  const s = findSession(key)
  if (!s) return { phase: 'not_found', reason: '扫码会话不存在或已清理', serverNow: Date.now() }
  return {
    phase: s.state,
    running: s.running,
    url: s.state === 'waiting' ? s.url : (s.url || ''),
    qrDataUrl: s.state === 'waiting' || s.state === 'saving' ? s.qrDataUrl : '',
    issuedAt: s.qrIssuedAt,
    startedAt: s.startedAt,
    expiresAt: s.expiresAt,
    serverNow: Date.now(),
    reason: s.reason || s.failReason || '',
    result: s.result,
    isLatest: s === currentSession,
  }
}

export function refreshPanelSession (key) {
  const s = findSession(key)
  if (!s || !s.running || s.state === 'saving') return false
  s.service.refresh()
  s.state = 'starting'
  return true
}

export function cancelPanelSession (key) {
  const s = findSession(key)
  if (!s || !s.running) return false
  s.service.dispose('已手动取消扫码任务')
  s.state = 'cancelled'
  s.reason = '已手动取消扫码任务'
  s.running = false
  return true
}

export function describePanelSession (s = currentSession) {
  if (!s) return '当前暂无面板扫码任务'
  const map = {
    starting: '二维码生成中…',
    waiting: '二维码已就绪，等待手机 QQ 扫码',
    saving: '扫码成功，正在保存凭据并连接机器人…',
    done: `绑定成功并已上线：${s.result?.botId || ''}（AppID ${s.result?.appId || ''}）`,
    saved: `凭据已保存（AppID ${s.result?.appId || ''}），自动连接未完成，可稍后重启或重连`,
    failed: `绑定失败：${s.reason}`,
    timeout: s.reason || '扫码超时已结束',
    cancelled: s.reason || '已取消',
  }
  let text = map[s.state] || s.state
  if (s.pushInfo) text += `（私聊二维码推送成功 ${s.pushInfo.sent} 人${s.pushInfo.failed ? `，失败 ${s.pushInfo.failed} 人` : ''}）`
  return text
}

export function getLatestPanelSession () {
  return currentSession
}

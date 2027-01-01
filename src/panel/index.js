import { config, configSave, refConfig } from '../config.js'
import { ensureQrRoutes, buildQrPageUrl, openInBrowser } from './qr-routes.js'
import {
  createOrGetPanelSession,
  describePanelSession,
  cancelPanelSession,
  getLatestPanelSession,
} from '../scan/panel-session.js'
import { toPanelExtra, applyPanelData, setPath } from './transform.js'

function toPanelData () {
  refConfig()
  ensureQrRoutes()
  const maxRetry = Number.isFinite(config.bot?.maxRetry) && config.bot.maxRetry > 0 ? config.bot.maxRetry : 0
  return {
    ...config,
    dauDB: config.dauDB === false ? 'off' : config.dauDB,
    bot: { ...config.bot, maxRetry },
    scan: {
      ...(config.scan || {}),
    },
    panel: {
      ...toPanelExtra(config),
    },
  }
}

async function setConfigData (data, { Result }) {
  try {
    const allowedRoots = new Set(['permission', 'toQRCode', 'toCallback', 'hideGuildRecall', 'groupIncreaseMsg', 'oneKeySendGroupMsg', 'toQQUin', 'toImg', 'callStats', 'userStats', 'nativeMarkdown', 'markdown', 'sendButton', 'filterLog', 'simplifiedSdkLog', 'materialImage', 'imageLength', 'sep', 'bus', 'file', 'bot', 'scan', 'dauDB'])
    for (const [key, value] of Object.entries(data || {})) {
      if (key.startsWith('panel') || value === undefined || key === 'token') continue
      const rootKey = key.split('.')[0]
      if (!allowedRoots.has(rootKey)) continue
      let val = value
      if (key === 'dauDB') val = value === 'off' || value === 'false' ? false : value
      if (key === 'bot.maxRetry') val = Number(value) > 0 ? Number(value) : Infinity
      setPath(config, key.split('.'), val)
    }
    if (config.permission && !['master', 'owner', 'admin', 'all'].includes(config.permission)) {
      return Result.error('permission 仅支持 master / owner / admin / all')
    }
    const err = applyPanelData(config, data || {})
    if (err) return Result.error(err)
    if (typeof config.sep !== 'string') config.sep = ''
    await configSave()

    return Result.ok({}, '保存成功！普通配置已实时生效；账号、沙箱、中转、DAU 引擎与心跳重连参数变更需重启或重连后生效')
  } catch (err) {
    logger.error('[QQBot] 锅巴面板保存配置失败：', err)
    return Result.error(`保存失败：${err.message}`)
  }
}

function getScanOptions () {
  const timeoutMinutes = Math.min(30, Math.max(1, Number(config.scan?.timeoutMinutes) || 5))
  return {
    timeoutMs: timeoutMinutes * 60000,
    autoConnect: config.scan?.autoConnect !== false,
    notifyUsers: Array.isArray(config.scan?.notifyUsers) ? config.scan.notifyUsers : [],
    source: config.scan?.source || 'guoba-panel',
  }
}

const actions = {
  async qrStart (args, { Result }) {
    try {
      refConfig()
      const session = createOrGetPanelSession({ forceNew: false, ...getScanOptions() })
      const url = buildQrPageUrl(session.key)
      const opened = openInBrowser(url, logger)
      const tip = opened
        ? '扫码任务已启动，已在默认浏览器打开扫码页（若未弹出请复制链接）：'
        : '扫码任务已启动，请复制链接到浏览器打开扫码：'
      return Result.ok({ url }, tip + url)
    } catch (err) {
      logger.error('[QQBot] 面板发起扫码失败：', err)
      return Result.error('发起扫码失败：' + (err instanceof Error ? err.message : String(err)))
    }
  },
  async qrStatus (args, { Result }) {
    return Result.ok({}, describePanelSession(getLatestPanelSession()))
  },
  async qrCancel (args, { Result }) {
    const s = getLatestPanelSession()
    if (!s || !s.running) return Result.ok({}, '当前没有正在进行的扫码任务')
    cancelPanelSession(s.key)
    return Result.ok({}, '已取消当前扫码任务')
  },
}

export { toPanelData as getConfigData, setConfigData, actions }

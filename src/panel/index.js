import { config, configSave, refConfig } from '../config.js'
import { buildSchemas } from './schema.js'
import { ensureQrRoutes, buildQrPageUrl, buildBasePageUrl } from './qr-routes.js'
import {
  createOrGetPanelSession,
  describePanelSession,
  cancelPanelSession,
  getLatestPanelSession,
} from '../scan/panel-session.js'
import { toPanelExtra, applyPanelData, setPath } from './transform.js'

let lastPanelQrUrl = ''

function toPanelData () {
  refConfig()
  ensureQrRoutes()
  const maxRetry = Number.isFinite(config.bot?.maxRetry) && config.bot.maxRetry > 0 ? config.bot.maxRetry : 0
  const latest = getLatestPanelSession()
  const activeUrl = latest?.running && latest.key ? buildQrPageUrl(latest.key) : ''
  return {
    ...config,
    dauDB: config.dauDB === false ? 'off' : config.dauDB,
    bot: { ...config.bot, maxRetry },
    scan: {
      ...(config.scan || {}),
      enabled: !!(latest && latest.running),
    },
    panel: {
      ...toPanelExtra(config),
      qrPageUrl: activeUrl || lastPanelQrUrl || buildBasePageUrl(),
      qrStatusText: describePanelSession(latest),
    },
  }
}

async function setConfigData (data, { Result }) {
  try {
    for (const [key, value] of Object.entries(data || {})) {
      if (key.startsWith('panel.') || key === 'scan.enabled') continue
      let val = value
      if (key === 'dauDB') val = value === 'off' || value === 'false' ? false : value
      if (key === 'bot.maxRetry') val = Number(value) > 0 ? Number(value) : Infinity
      if (key === 'sep' && value === undefined) continue
      setPath(config, key.split('.'), val)
    }
    if (config.permission && !['master', 'owner', 'admin', 'all'].includes(config.permission)) {
      return Result.error('permission 仅支持 master / owner / admin / all')
    }
    const err = applyPanelData(config, data || {})
    if (err) return Result.error(err)
    if (typeof config.sep !== 'string') config.sep = ''
    await configSave()

    let scanMsg = ''
    if (data['scan.enabled'] === true) {
      const timeoutMinutes = Math.min(30, Math.max(1, Number(config.scan?.timeoutMinutes) || 5))
      const session = createOrGetPanelSession({
        forceNew: false,
        timeoutMs: timeoutMinutes * 60000,
        autoConnect: config.scan?.autoConnect !== false,
        notifyUsers: Array.isArray(config.scan?.notifyUsers) ? config.scan.notifyUsers : [],
        source: config.scan?.source || 'guoba-panel',
      })
      lastPanelQrUrl = buildQrPageUrl(session.key)
      scanMsg = '；扫码任务已就绪，可复制「扫码页面地址」或查看私聊二维码推送'
    } else if (data['scan.enabled'] === false) {
      const latest = getLatestPanelSession()
      if (latest?.running) {
        cancelPanelSession(latest.key)
        scanMsg = '；已终止当前扫码任务'
      }
    }
    return Result.ok({}, '保存成功！普通配置已实时生效；账号、沙箱、中转、DAU 引擎与心跳重连参数变更需重启或重连后生效' + scanMsg)
  } catch (err) {
    logger.error('[QQBot] 锅巴面板保存配置失败：', err)
    return Result.error(`保存失败：${err.message}`)
  }
}

export function supportGuoba () {
  return {
    pluginInfo: {
      name: 'yunzai-qqbot-plugin',
      title: 'QQBot 适配器',
      description: 'QQ 官方机器人（群聊/频道/C2C）适配器配置面板',
      author: ['TimeRainStarSky', 'XasYer', 'Admilk', 'MapleLeaf'],
      authorLink: ['https://github.com/TimeRainStarSky', 'https://github.com/XasYer', 'https://github.com/admilkjs'],
      link: 'https://github.com/admilkjs/Yunzai-QQBot-Plugin',
      isV3: true,
      isV2: false,
      showInMenu: true,
      icon: 'mdi:robot-outline',
      iconColor: '#12b7f5',
    },
    configInfo: {
      schemas: buildSchemas(),
      getConfigData: toPanelData,
      setConfigData,
    },
  }
}

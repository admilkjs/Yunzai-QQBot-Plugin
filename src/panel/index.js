import { config, configSave, refConfig } from '../config.js'
import { reconnectBot, statusSummary } from '../connection.js'
import { buildSchemas } from './schema.js'
import {
  ensureQrRoutes,
  openInBrowser,
  buildQrPageUrl,
  buildBasePageUrl,
  createOrGetAndBuildUrl,
} from './qr-routes.js'
import {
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
    panel: {
      ...toPanelExtra(config),
      actionUin: '',
      statusText: statusSummary(),
      qrPageUrl: lastPanelQrUrl || activeUrl || buildBasePageUrl(),
      qrStatusText: describePanelSession(latest),
    },
  }
}

async function setConfigData (data, { Result }) {
  try {
    for (const [key, value] of Object.entries(data || {})) {
      if (key.startsWith('panel.')) continue
      let val = value
      if (key === 'dauDB') val = value === 'off' || value === 'false' ? false : value
      if (key === 'bot.maxRetry') val = Number(value) > 0 ? Number(value) : Infinity
      if (key === 'sep' && value === undefined) continue
      if (key === 'toQRCode' && typeof value === 'string' && value.trim() && value !== 'true' && value !== 'false')
        val = value
      setPath(config, key.split('.'), val)
    }
    if (config.permission && !['master', 'owner', 'admin', 'all'].includes(config.permission)) {
      return Result.error('permission 仅支持 master / owner / admin / all')
    }
    const err = applyPanelData(config, data || {})
    if (err) return Result.error(err)
    if (typeof config.sep !== 'string') config.sep = ''
    await configSave()
    return Result.ok({}, '保存成功！普通配置已实时生效；账号、沙箱、中转、DAU 引擎变更需重启或重连机器人后生效')
  } catch (err) {
    logger.error('[QQBot] 锅巴面板保存配置失败：', err)
    return Result.error(`保存失败：${err.message}`)
  }
}

const actions = {
  async reconnectBot (args, { Result }) {
    const r = await reconnectBot(args?.[0])
    return r.ok ? Result.ok({}, r.message) : Result.error(r.message)
  },
  async refreshStatus (args, { Result }) {
    return Result.ok({}, statusSummary().replace(/\n/g, ' | '))
  },
  async reloadConfig (args, { Result }) {
    refConfig()
    return Result.ok({}, '已从磁盘重新加载配置')
  },
  async dauSummary (args, { Result }) {
    const uin = String(args?.[0] || '').trim()
    const u = uin || (Bot.uin || []).find((i) => Bot[i]?.adapter?.name === 'QQBot')
    const dau = u && Bot[u]?.dau
    if (!dau) return Result.error(`未找到在线 QQBot：${uin || '（自动选择）'}`)
    const s = await dau.getStats()
    const text = `${u} DAU（存储：${dau.dauDB}）：上行人数 ${s.user_count}，上行群数 ${s.group_count}，收消息 ${s.receive_msg_count}，发消息 ${s.send_msg_count}，新增群 ${s.group_increase_count}，减少群 ${s.group_decrease_count}`
    return Result.ok({}, text)
  },
  async helpTip (args, { Result }) {
    return Result.ok({}, args?.[0] || '')
  },
  async qrPanelOpen (args, { Result }) {
    try {
      const { url } = createOrGetAndBuildUrl(false)
      lastPanelQrUrl = url
      const opened = openInBrowser(url, logger)
      const tip = opened
        ? '已尝试在默认浏览器打开扫码页（若未弹出请手动复制此链接）：'
        : '当前环境未能自动弹出浏览器，请复制此链接到浏览器打开：'
      return Result.ok({ url }, tip + url)
    } catch (err) {
      logger.error('[QQBot] 面板创建扫码任务失败：', err)
      return Result.error('创建扫码任务失败：' + err.message)
    }
  },
  async qrPanelLink (args, { Result }) {
    try {
      const { url } = createOrGetAndBuildUrl(false)
      lastPanelQrUrl = url
      return Result.ok({ url }, '扫码链接（请复制到浏览器打开）：' + url)
    } catch (err) {
      return Result.error('生成扫码链接失败：' + err.message)
    }
  },
  async qrPanelStatus (args, { Result }) {
    return Result.ok({}, describePanelSession(getLatestPanelSession()))
  },
  async qrPanelCancel (args, { Result }) {
    const s = getLatestPanelSession()
    if (!s || !s.running) return Result.ok({}, '当前没有正在进行的扫码任务')
    cancelPanelSession(s.key)
    return Result.ok({}, '已取消当前扫码任务')
  },
}

// Guoba 服务启动完成后自动挂载扫码页路由（延迟重试兼容共享/独立端口两种模式）
for (const delay of [1500, 5000, 15000]) {
  const t = setTimeout(() => {
    try { ensureQrRoutes() } catch {}
  }, delay)
  t.unref?.()
}

export function supportGuoba () {
  return {
    pluginInfo: {
      name: 'yunzai-qqbot-plugin',
      title: 'QQBot 适配器',
      description: 'QQ 官方机器人（群聊/频道/C2C）适配器配置与运行状态面板',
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
      actions,
    },
  }
}

import * as QQBotSdk from 'qq-official-bot'
const QQBot = QQBotSdk.Bot
import { config } from './config.js'
import Dau from './stats/dau.js'

const now = () => Date.now()
const errText = (err) => (typeof err === 'string' ? err : err?.message || JSON.stringify(err || ''))

function bindHealth (bot) {
  if (bot.__qqBotHealthBound) return
  bot.__qqBotHealthBound = true
  const touch = (patch) => {
    try {
      const patchObj = typeof patch === 'function' ? patch(bot.health) : patch
      Object.assign(bot.health, patchObj, { updatedAt: now() })
    } catch (err) {
      logger.debug?.(`[QQBot] 健康状态更新忽略异常: ${err.message}`)
    }
  }

  const receiver = bot.sdk.receiver || bot.sdk.sessionManager?.receiver
  if (receiver?.on) {
    receiver.on('packet', () => touch({ lastHeartbeatAt: now() }))
    receiver.on('ready', () => {
      touch((h) => ({
        status: 'connected',
        lastReadyAt: now(),
        lastConnectAt: h.lastConnectAt || now(),
        lastHeartbeatAt: now(),
      }))
      bindWs()
    })
    receiver.on('restart', () => {
      touch((h) => ({ status: 'reconnecting', reconnectCount: (h.reconnectCount || 0) + 1 }))
    })
    receiver.on('close', (code, reason) => {
      touch({ status: 'disconnected', lastDisconnectAt: now(), closeCode: code, closeReason: String(reason || '') })
    })
    receiver.on('error', (err) => touch({ status: 'error', lastErrorAt: now(), lastError: errText(err) }))
  }

  const bindWs = () => {
    const ws = receiver?.handler?.ws
    if (!ws || ws.__qqBotHealthBound) return
    ws.__qqBotHealthBound = true
    for (const ev of ['message', 'ping', 'pong']) ws.on(ev, () => touch({ lastHeartbeatAt: now() }))
  }

  bot.sdk.sessionManager?.on?.('max_retry_reached', () => {
    touch({ status: 'disconnected', lastDisconnectAt: now(), lastError: '已达到最大重连次数', lastErrorAt: now() })
  })
}

function patchBus (sdk, opts, domain) {
  const base = `https://${domain}/proxy?url=https://api.sgroup.qq.com`
  sdk.request.defaults.baseURL = base
  const session = sdk.sessionManager
  const rawGetWsUrl = session.getWsUrl.bind(session)
  session.getWsUrl = async () => {
    const originWs = await rawGetWsUrl()
    session._wsUrl = `wss://${domain}/ws?url=${originWs}&appid=${opts.appid}`
    logger.info(`[QQBot] WebSocket URL 已更新（中转）: ${session._wsUrl}`)
    return session._wsUrl
  }
}

// 常见易触发 4014(intent无权限) 的受限订阅：GUILD_MEMBERS(成员)、MESSAGE_AUDIT(审核)、GUILD_MESSAGES(私域全量频道消息)
const mapStoreCache = new Map()
function getMapsOnce (adapter, id) {
  let p = mapStoreCache.get(id)
  if (!p) {
    p = Promise.all([
      adapter.getFriendMap(id),
      adapter.getGroupMap(id),
      adapter.getMemberMap(id),
    ]).then(([fl, gl, gml]) => ({ fl, gl, gml }))
    mapStoreCache.set(id, p)
  }
  return p
}

export const INTENT_PROFILE_LABELS = [
  '完整默认 intents',
  '精简 intents（去除成员/审核订阅，私域全量频道消息降级公域）',
  '公共消息 intents（仅群@/单聊或公域频道@ + 互动事件，不含成员/审核）',
  '单一位 intents（仅订阅群@/单聊或公域频道@，不含其他事件）',
]
const MAX_INTENT_PROFILE = 3
const intentProfileCache = new Map()

export function buildIntentsForProfile (parts, profileIndex = 0) {
  const groupC2C = Number(parts[4]) ? ['GROUP_AND_C2C_EVENT'] : []
  if (profileIndex <= 0) {
    return [...new Set([
      'GUILDS', 'GUILD_MEMBERS', 'GUILD_MESSAGE_REACTIONS', 'DIRECT_MESSAGE', 'INTERACTION', 'MESSAGE_AUDIT',
      ...groupC2C,
      Number(parts[5]) ? 'GUILD_MESSAGES' : 'PUBLIC_GUILD_MESSAGES',
    ])]
  }
  if (profileIndex === 1) {
    return [...new Set([
      'GUILDS', 'GUILD_MESSAGE_REACTIONS', 'DIRECT_MESSAGE', 'INTERACTION',
      ...groupC2C,
      'PUBLIC_GUILD_MESSAGES',
    ])]
  }
  if (profileIndex === 2) {
    return [...new Set([
      'INTERACTION', 'PUBLIC_GUILD_MESSAGES', ...groupC2C,
    ])]
  }
  return Number(parts[4]) ? ['GROUP_AND_C2C_EVENT'] : ['PUBLIC_GUILD_MESSAGES']
}

export async function connect (ctx, token, profileIndex = null) {
  const { adapter } = ctx
  const parts = token.split(':')
  const id = parts[0]
  const activeProfile = profileIndex === null ? (intentProfileCache.get(id) ?? 0) : profileIndex
  const maxRetry = Number.isFinite(config.bot?.maxRetry) && config.bot.maxRetry > 0 ? config.bot.maxRetry : Infinity
  const opts = {
    ...config.bot,
    real_self_id: id,
    appid: parts[1],
    token: parts[2],
    secret: parts[3],
    maxRetry,
    maxRetries: maxRetry,
    handleProcessErrors: false,
    intents: buildIntentsForProfile(parts, activeProfile),
    mode: QQBotSdk.ReceiverMode?.WEBSOCKET || 'websocket',
  }
  if (opts.sandbox && !config.bus?.[id]) opts.apiBaseUrl = 'https://sandbox.api.sgroup.qq.com'

  for (const k of Object.keys(opts)) if (opts[k] === undefined || opts[k] === null) delete opts[k]
  const createBot = ctx.createBot || (botOpts => new QQBot(botOpts))
  const sdk = createBot(opts)
  if (config.bus?.[id]) patchBus(sdk, opts, config.bus[id])

  const mapsPromise = getMapsOnce(adapter, id)
  Bot[id] = {
    adapter,
    sdk,
    login: async () => {
      const receiver = sdk.receiver || sdk.sessionManager?.receiver
      let onClose
      let timer
      try {
        await Promise.race([
          sdk.start(),
          new Promise((_, reject) => {
            onClose = (code, reason) => reject(Object.assign(new Error(`WebSocket 连接被关闭 (${code})：${reason || ''}`), { closeCode: Number(code) }))
            receiver?.once('close', onClose)
          }),
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error('QQBot 登录超时（30 秒内未完成 READY）')), 30000)
            timer.unref?.()
          }),
        ])
      } finally {
        if (timer) clearTimeout(timer)
        if (onClose && receiver) receiver.removeListener('close', onClose)
      }
    },
    logout: async () => {
      await sdk.stop()
    },
    uin: id,
    info: { id, ...opts },
    get nickname () {
      return sdk.nickname
    },
    get avatar () {
      return `https://q.qlogo.cn/g?b=qq&s=0&nk=${id}`
    },
    version: { id: adapter.id, name: adapter.name, version: adapter.version },
    stat: { start_time: Date.now() / 1000, recv_msg_cnt: 0 },
    pickFriend: (uid) => adapter.pickFriend(id, uid),
    get pickUser () {
      return this.pickFriend
    },
    getFriendMap () {
      return this.fl
    },

    pickMember: (gid, uid) => adapter.pickMember(id, gid, uid),
    pickGroup: (gid) => adapter.pickGroup(id, gid),
    getGroupMap () {
      return this.gl
    },

    dau: new Dau(id, adapter.sep, config.dauDB),
    callback: {},
    health: {
      status: 'connecting',
      startedAt: now(),
      updatedAt: now(),
      lastConnectAt: null,
      lastReadyAt: null,
      lastDisconnectAt: null,
      lastHeartbeatAt: null,
      lastErrorAt: null,
      lastError: '',
      reconnectCount: 0,
      closeCode: null,
      closeReason: '',
      isUsingBus: !!config.bus?.[id],
      wsUrl: '',
    },
  }

  sdk.config = { ...sdk.config, ...opts }

  const bot = Bot[id]
  sdk.logger = {}
  const levelRank = { trace: 0, debug: 1, info: 2, mark: 2, warn: 3, error: 4, fatal: 5 }
  const minRank = levelRank[opts.logLevel] ?? levelRank.info
  for (const level of ['trace', 'debug', 'info', 'mark', 'warn', 'error', 'fatal']) {
    sdk.logger[level] = (...args) => {
      if ((levelRank[level] ?? 0) < minRank) return
      if (config.simplifiedSdkLog) {
        if (args?.[0]?.match?.(/^send to/)) args[0] = args[0].replace(/<(.+?)(,.*?)>/g, (v, k1) => `<${k1}>`)
        else if (args?.[0]?.match?.(/^recv from/)) return
      }
      Bot.makeLog(level, args, id)
    }
  }

  const maps = await mapsPromise
  bot.fl = maps.fl
  bot.gl = maps.gl
  bot.gml = maps.gml

  bindHealth(bot)
  try {
    await bot.login()
  } catch (err) {
    try {
      await Promise.race([bot.logout(), new Promise(r => setTimeout(r, 3000))])
    } catch {}
    if (Bot[id] === bot) delete Bot[id]
    const isIntentDenied = Number(err?.closeCode) === 4014 || /intent无权限/i.test(String(err?.message || ''))
    if (isIntentDenied && activeProfile < MAX_INTENT_PROFILE) {
      const nextProfile = activeProfile + 1
      const msg = `机器人 ${id} 订阅 intent 无权限(4014)，自动降级为「${INTENT_PROFILE_LABELS[nextProfile]}」重试`
      Bot.makeLog('warn', msg, id)
      return connect(ctx, token, nextProfile)
    }
    if (isIntentDenied) {
      throw new Error(`机器人 ${id} 多档 intents 均返回「intent无权限」(4014)，请到 QQ 开放平台检查该机器人是否开通群聊/私聊或频道消息权限，或调整账号 token 第5、6位开关`)
    }
    throw err
  }
  intentProfileCache.set(id, activeProfile)
  if (activeProfile > 0) {
    Bot.makeLog('info', `机器人 ${id} 已使用「${INTENT_PROFILE_LABELS[activeProfile]}」连接成功`, id)
  }
  await bot.dau.init()
  bot.sdk.on('message', (event) => {
    bot.health.lastHeartbeatAt = now()
    adapter.makeMessage(id, event)
  })
  bot.sdk.on('notice', (event) => {
    bot.health.lastHeartbeatAt = now()
    adapter.makeNotice(id, event)
  })
  bot.health.wsUrl = sdk.sessionManager?.wsUrl || sdk.receiver?.handler?.ws?.url || ''
  Bot.makeLog('mark', `${adapter.name}(${adapter.id}) ${adapter.version} 已连接`, id)
  Bot.em(`connect.${id}`, { self_id: id })
  return true
}

export async function load (ctx) {
  for (const token of config.token || []) {
    if (typeof token !== 'string' || !token.includes(':')) continue
    await new Promise((resolve) => {
      ctx.adapter.connect(token).then(resolve, (err) => {
        logger.error('[QQBot] 连接失败：', err)
        resolve()
      })
      setTimeout(resolve, 5000)
    })
  }
}

export async function reconnectBot (uin) {
  uin = String(uin || '').trim()
  if (!uin) return { ok: false, message: '缺少机器人账号' }
  const token = (config.token || []).find((item) => item.startsWith(`${uin}:`))
  if (!token) return { ok: false, message: `未找到机器人 ${uin} 的 token 配置` }
  try {
    if (Bot[uin]?.health) {
      Object.assign(Bot[uin].health, {
        status: 'reconnecting',
        updatedAt: now(),
        reconnectCount: (Bot[uin].health.reconnectCount || 0) + 1,
      })
    }
    if (Bot[uin]?.logout) await Promise.race([Bot[uin].logout(), new Promise((r) => setTimeout(r, 5000))])
    const ok = await Bot[uin]?.adapter?.connect(token)
    return { ok: !!ok, message: ok ? `机器人 ${uin} 重连成功` : `机器人 ${uin} 重连失败` }
  } catch (err) {
    return { ok: false, message: `重连失败：${err.message}` }
  }
}

export function statusSummary () {
  const bots = (Bot.uin || [])
    .filter((u) => Bot[u]?.adapter?.name === 'QQBot')
    .map((u) => {
      const b = Bot[u]
      const h = b.health || {}
      const labels = {
        connected: '已连接',
        connecting: '连接中',
        reconnecting: '重连中',
        disconnected: '已断开',
        error: '异常',
      }
      const age = h.lastHeartbeatAt ? `${Math.round((Date.now() - h.lastHeartbeatAt) / 1000)}s 前` : '未知'
      return `${b.nickname || u}(${u})：${labels[h.status] || h.status || '未知'}，重连 ${h.reconnectCount || 0} 次，最后心跳 ${age}，群 ${b.gl?.size || 0}，好友 ${b.fl?.size || 0}，收消息 ${b.stat?.recv_msg_cnt || 0}${h.lastError ? `，错误：${h.lastError}` : ''}`
    })
  return bots.length ? bots.join('\n') : '当前没有已加载的 QQBot 机器人实例'
}

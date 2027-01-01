import * as QQBotSdk from 'qq-official-bot'
const QQBot = QQBotSdk.Bot
import { config } from './config.js'
import Dau from './stats/dau.js'

const now = () => Date.now()
const errText = (err) => (typeof err === 'string' ? err : err?.message || JSON.stringify(err || ''))

function bindHealth (bot) {
  if (bot.__qqBotHealthBound) return
  bot.__qqBotHealthBound = true
  const touch = (patch) =>
    Object.assign(bot.health, typeof patch === 'function' ? patch() : patch, { updatedAt: now() })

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

export async function connect (ctx, token) {
  const { adapter } = ctx
  const parts = token.split(':')
  const id = parts[0]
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
    intents: ['GUILDS', 'GUILD_MEMBERS', 'GUILD_MESSAGE_REACTIONS', 'DIRECT_MESSAGE', 'INTERACTION', 'MESSAGE_AUDIT'],
    mode: QQBotSdk.ReceiverMode?.WEBSOCKET || 'websocket',
  }
  if (Number(parts[4])) opts.intents.push('GROUP_AND_C2C_EVENT')
  opts.intents.push(Number(parts[5]) ? 'GUILD_MESSAGES' : 'PUBLIC_GUILD_MESSAGES')
  if (opts.sandbox && !config.bus?.[id]) opts.apiBaseUrl = 'https://sandbox.api.sgroup.qq.com'

  for (const k of Object.keys(opts)) if (opts[k] === undefined || opts[k] === null) delete opts[k]
  const sdk = new QQBot(opts)
  if (config.bus?.[id]) patchBus(sdk, opts, config.bus[id])

  Bot[id] = {
    adapter,
    sdk,
    login: async () => {
      await sdk.start()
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
    fl: await adapter.getFriendMap(id),
    pickMember: (gid, uid) => adapter.pickMember(id, gid, uid),
    pickGroup: (gid) => adapter.pickGroup(id, gid),
    getGroupMap () {
      return this.gl
    },
    gl: await adapter.getGroupMap(id),
    gml: await adapter.getMemberMap(id),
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

  bindHealth(bot)
  await bot.login()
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

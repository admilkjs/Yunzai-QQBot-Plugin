import fs from 'node:fs'
import QRCode from 'qrcode'
import { join } from 'node:path'
import imageSize from 'image-size'
import { randomUUID } from 'node:crypto'
import { encode as encodeSilk } from 'silk-wasm'
import { config, configSave } from './config.js'
import { Handler } from './utils.js'
import { uploadImageByProvider } from './media/upload.js'
import { normalizeFileSegment } from './media/file.js'
import * as msg from './message.js'
import * as ses from './session.js'
import * as evt from './event.js'
import * as conn from './connection.js'

const compressCache = new Map()
const BOT_UPLOAD_TIMEOUT_MS = 8000
const FILE_READ_TIMEOUT_MS = 15000

function withTimeout (promise, ms, label) {
  let timer
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label}超时（${Math.round(ms / 1000)}s）`)), ms)
      timer.unref?.()
    }),
  ]).finally(() => clearTimeout(timer))
}

async function readImageBuffer (file, timeoutMs = FILE_READ_TIMEOUT_MS) {
  if (Buffer.isBuffer(file)) return file
  if (file instanceof Uint8Array) return Buffer.from(file)
  if (typeof file === 'string') {
    if (file.startsWith('base64://')) return Buffer.from(file.slice(9), 'base64')
    if (/^data:[^/]+\/[^;]+;base64,/.test(file)) return Buffer.from(file.replace(/^data:[^/]+\/[^;]+;base64,/, ''), 'base64')
    if (/^https?:\/\//i.test(file)) {
      const res = await fetch(file, { signal: AbortSignal.timeout(timeoutMs) })
      if (!res.ok) throw new Error(`下载图片失败 HTTP ${res.status}`)
      return Buffer.from(await res.arrayBuffer())
    }
    return fs.promises.readFile(file.replace(/^file:\/\//, ''))
  }
  return Bot.Buffer(file)
}

function isPrivateHostUrl (url) {
  try {
    const h = new URL(String(url)).hostname
    return h === 'localhost' || h === '127.0.0.1' || h === '::1' ||
      /^10\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h)
  } catch { return false }
}

let warnedPrivateUrl = false

let sharp
if (config.imageLength) {
  try {
    sharp = (await import('sharp')).default
  } catch (err) {
    logger.error('[QQBot] sharp 导入失败，图片压缩已关闭：', err)
  }
}

export class QQBotAdapter {
  constructor () {
    this.id = 'QQBot'
    this.name = 'QQBot'
    this.path = 'data/QQBot/'
    this.version = 'qq-official-bot v1.3.6'
    this.toQRCodeRegExp =
      typeof config.toQRCode === 'boolean'
        ? config.toQRCode
          ? /(?<!\[(.*?)\]\()https?:\/\/[-\w_]+(\.[-\w_]+)+([-\w.,@?^=%&:/~+#]*[-\w@?^=%&/~+#])?/g
          : false
        : new RegExp(config.toQRCode, 'g')
    this.sep = config.sep || (process.platform === 'win32' && '') || ':'
  }

  get sharp () {
    return sharp
  }

  getMessageContext () {
    return { adapter: this }
  }

  async makeRecord (file) {
    if (config.toBotUpload) {
      for (const i of Bot.uin) {
        if (!Bot[i].uploadRecord) continue
        try {
          const url = await Bot[i].uploadRecord(file)
          if (url) return url
        } catch (err) {
          Bot.makeLog('error', ['Bot', i, '语音上传错误', file, err])
        }
      }
    }
    const inputFile = join('temp', randomUUID())
    const pcmFile = join('temp', randomUUID())
    try {
      fs.writeFileSync(inputFile, await Bot.Buffer(file))
      await Bot.exec(`ffmpeg -i "${inputFile}" -f s16le -ar 48000 -ac 1 "${pcmFile}"`)
      file = Buffer.from((await encodeSilk(fs.readFileSync(pcmFile), 48000)).data)
    } catch (err) {
      logger.error(`silk 转码错误：${err}`)
    }
    for (const p of [inputFile, pcmFile]) {
      try {
        fs.unlinkSync(p)
      } catch {}
    }
    return file
  }

  async makeQRCode (data) {
    return (await QRCode.toDataURL(data)).replace('data:image/png;base64,', 'base64://')
  }

  async makeRawMarkdownText (data, text, button) {
    const match = text.match(this.toQRCodeRegExp)
    if (match) {
      const qrImgs = await Promise.all(
        match.map(async (url) => {
          button.push(...this.makeButtons(data, [[{ text: url, link: url }]]))
          return { url, img: await this.makeMarkdownImage(data, await this.makeQRCode(url), '二维码') }
        }),
      )
      for (const { url, img } of qrImgs) text = text.replace(url, `${img.des}${img.url}`)
    }
    return text.replace(/@/g, '@\u200B')
  }

  async makeBotImage (file) {
    if (!config.toBotUpload) return false
    const runBotUploaders = async () => {
      for (const i of Bot.uin || []) {
        if (!Bot[i] || !Bot[i].uploadImage) continue
        try {
          const image = await withTimeout(Promise.resolve(Bot[i].uploadImage(file)), BOT_UPLOAD_TIMEOUT_MS, `Bot ${i} 图片上传`)
          if (image?.url) return image
        } catch (err) {
          Bot.makeLog('debug', ['Bot', i, '图片上传失败/超时', err.message])
        }
      }
      return false
    }

    if (config.imageUploadProvider && config.imageUploadProvider !== 'bot') {
      try {
        const image = await uploadImageByProvider(config.imageUploadProvider, file)
        if (image?.url) return image
      } catch (err) {
        Bot.makeLog('warn', ['第三方图床上传失败，尝试机器人图床兜底', config.imageUploadProvider, err.message])
      }
    }
    return runBotUploaders()
  }

  async compressImage (data, file) {
    if (!sharp || !(config.imageLength > 0)) return file
    let buf = null
    try {
      buf = Buffer.isBuffer(file) ? file : await readImageBuffer(file)
      if (!Buffer.isBuffer(buf)) return file
      const size = config.imageLength * 1024 * 1024
      if (buf.length <= size) return buf

      const cacheKey = `${buf.length}_${config.imageLength}_${buf.subarray(0, 24).toString('hex')}_${buf.subarray(-24).toString('hex')}`
      if (compressCache.has(cacheKey)) return compressCache.get(cacheKey)

      // 只解码一次像素，后续按质量编码纯 JPEG，避免每轮重解 PNG
      const raw = await sharp(buf).rotate().raw().toBuffer({ resolveWithObject: true })
      const rawOpts = { raw: { width: raw.info.width, height: raw.info.height, channels: raw.info.channels } }
      let quality = Math.max(35, Math.min(88, Math.round(85 * Math.sqrt(size / buf.length))))
      let output = null
      for (let pass = 0; pass < 4; pass++) {
        output = await sharp(raw.data, rawOpts).jpeg({ quality }).toBuffer()
        if (output.length <= size) break
        quality = Math.max(15, quality - Math.max(10, Math.round(quality * 0.3)))
      }

      if (compressCache.size >= 24) compressCache.delete(compressCache.keys().next().value)
      compressCache.set(cacheKey, output)
      Bot.makeLog('debug', `图片压缩完成 ${(buf.length / 1048576).toFixed(2)}MB -> ${(output.length / 1024).toFixed(0)}KB`, data?.self_id)
      return output
    } catch (err) {
      Bot.makeLog('error', ['图片压缩错误', err.message], data?.self_id)
      return buf || file
    }
  }

  async makeMarkdownImage (data, file, summary = '图片') {
    let buffer = null
    try { buffer = await readImageBuffer(file) } catch (err) {
      Bot.makeLog('debug', ['读取图片失败，按原值处理', err.message], data?.self_id)
    }

    let finalFile = buffer || file
    if (sharp && config.imageLength > 0) {
      const compressed = await this.compressImage(data, finalFile)
      if (Buffer.isBuffer(compressed)) { buffer = compressed; finalFile = compressed }
    }

    const image = (await this.makeBotImage(buffer || finalFile)) || { url: await Bot.fileToUrl(finalFile) }
    if (!image.url) {
      // 兜底：上传未成功且本地 URL 为空时尝试 SDK 公网转存
      image.url = await Bot.fileToUrl(finalFile)
    }
    if (!warnedPrivateUrl && isPrivateHostUrl(image.url)) {
      warnedPrivateUrl = true
      Bot.makeLog(
        'warn',
        [
          `原生 Markdown 图片回退使用了内网/本机地址（${image.url}），QQ 服务器无法拉取会导致图片加载慢甚至发送超时失败！`,
          '建议：1) 开启 toBotUpload 并确保有可上传图片的 Bot/可用图床；2) 在 config/config/server.yaml 的 url 配置公网 HTTPS 地址并开放防火墙',
        ],
        data?.self_id,
      )
    }

    if ((!image.width || !image.height) && buffer) {
      try {
        const size = imageSize(buffer)
        image.width = size.width
        image.height = size.height
      } catch (err) {
        Bot.makeLog('debug', ['图片分辨率检测失败', err.message], data?.self_id)
      }
    }
    image.width = Math.floor((image.width || 0) * config.markdownImgScale)
    image.height = Math.floor((image.height || 0) * config.markdownImgScale)
    if (Handler.has('QQBot.makeMarkdownImage')) {
      const res = await Handler.call('QQBot.makeMarkdownImage', data, { image, buffer, file, summary, config })
      if (res) typeof res === 'object' ? Object.assign(image, res) : (image.url = res)
    }
    return { des: `![${summary} #${image.width || 0}px #${image.height || 0}px]`, url: `(${image.url})` }
  }

  collectFileMessage (data, fileSegment) {
    if (config.file?.enable === false) return false
    const fileData = normalizeFileSegment(fileSegment)
    if (!fileData?.file) return false
    if (!Array.isArray(data._files)) data._files = []
    data._files.push(fileData)
    return true
  }

  makeButton (data, button) {
    const msgBtn = {
      id: randomUUID(),
      render_data: {
        label: button.text,
        visited_label: button.clicked_text,
        style: button.style ?? 1,
        ...button.QQBot?.render_data,
      },
    }
    const actionBase = (extra) => ({ permission: { type: 2 }, ...extra, ...button.QQBot?.action })
    if (button.input) msgBtn.action = actionBase({ type: 2, data: button.input, enter: button.send })
    else if (button.callback) {
      if (config.toCallback) {
        msgBtn.action = actionBase({ type: 1 })
        if (!Array.isArray(data._ret_id)) data._ret_id = []
        data.bot.callback[msgBtn.id] = {
          id: data.message_id,
          user_id: data.user_id,
          group_id: data.group_id,
          message: button.callback,
          message_id: data._ret_id,
        }
        setTimeout(() => delete data.bot.callback[msgBtn.id], 300000)
      } else msgBtn.action = actionBase({ type: 2, data: button.callback, enter: true })
    } else if (button.link) msgBtn.action = actionBase({ type: 0, data: button.link })
    else return false

    if (button.permission) {
      if (button.permission === 'admin') msgBtn.action.permission.type = 1
      else {
        msgBtn.action.permission = { type: 0, specify_user_ids: [] }
        for (let uid of [].concat(button.permission)) {
          if (config.toQQUin && ses.userIdCache[uid]) uid = ses.userIdCache[uid]
          msgBtn.action.permission.specify_user_ids.push(String(uid).replace(`${data.self_id}${this.sep}`, ''))
        }
      }
    }
    return msgBtn
  }

  makeButtons (data, button_square) {
    const out = []
    for (const row of button_square || []) {
      const buttons = row.map((b) => this.makeButton(data, b)).filter(Boolean)
      if (buttons.length) out.push({ type: 'button', buttons })
    }
    return out
  }

  async makeRawMarkdownMsg (data, m, source) {
    return msg.makeRawMarkdownMsg(this.getMessageContext(), data, m, false, source)
  }
  async makeMarkdownMsg (data, m, source) {
    return msg.makeMarkdownMsg(this.getMessageContext(), data, m, false, source)
  }
  async makeMsg (data, m, source) {
    return msg.makeMsg(this.getMessageContext(), data, m, false, source)
  }
  async sendMsg (data, send, m) {
    return msg.sendMsg(this.getMessageContext(), data, send, m)
  }
  sendFriendMsg (data, m) {
    return this.sendMsg(
      data,
      (payload, source) => data.bot.sdk.sendPrivateMessage(data.user_id, msg.toSdkSegments(payload), source),
      m,
    )
  }

  async sendGroupMsg (data, m) {
    if (Handler.has('QQBot.group.sendMsg')) {
      const res = await Handler.call('QQBot.group.sendMsg', data, {
        self_id: data.self_id,
        group_id: `${data.self_id}${this.sep}${data.group_id}`,
        raw_group_id: data.group_id,
        user_id: data.user_id,
        msg: m,
      })
      if (res !== false) return res
    }
    return this.sendMsg(
      data,
      (payload, source) => data.bot.sdk.sendGroupMessage(data.group_id, msg.toSdkSegments(payload), source),
      m,
    )
  }

  async makeGuildMsg (data, m) {
    return msg.makeGuildMsg(this.getMessageContext(), data, m)
  }
  async sendGMsg (data, send, m) {
    return msg.sendGMsg(this.getMessageContext(), data, send, m)
  }

  async sendDirectMsg (data, m, event) {
    if (!data.guild_id) {
      if (!data.src_guild_id) {
        Bot.makeLog('error', [`发送频道私聊消息失败：[${data.user_id}] 不存在来源频道信息`, m], data.self_id)
        return false
      }
      const dms = await data.bot.sdk.createDirectSession(data.src_guild_id, data.user_id)
      data.guild_id = dms.guild_id
      data.channel_id = dms.channel_id
      data.bot.fl.set(`qg_${data.user_id}`, { ...data.bot.fl.get(`qg_${data.user_id}`), ...dms })
    }
    return this.sendGMsg(
      data,
      (payload) => data.bot.sdk.sendDirectMessage(data.guild_id, msg.toSdkSegments(payload), event),
      m,
    )
  }

  sendGuildMsg (data, m, event) {
    return this.sendGMsg(
      data,
      (payload) => data.bot.sdk.sendGuildMessage(data.channel_id, msg.toSdkSegments(payload), event),
      m,
    )
  }

  async recallMsg (data, recall, message_id) {
    if (!Array.isArray(message_id)) message_id = [message_id]
    const msgs = []
    for (const i of message_id) {
      try {
        msgs.push(await recall(i))
      } catch (err) {
        Bot.makeLog('debug', ['撤回消息错误', i, err], data.self_id)
        msgs.push(false)
      }
    }
    return msgs
  }

  recallFriendMsg (data, mid) {
    Bot.makeLog('info', `撤回好友消息：[${data.user_id}] ${mid}`, data.self_id)
    return this.recallMsg(data, (i) => data.bot.sdk.recallPrivateMessage(data.user_id, i), mid)
  }
  recallGroupMsg (data, mid) {
    Bot.makeLog('info', `撤回群消息：[${data.group_id}] ${mid}`, data.self_id)
    return this.recallMsg(data, (i) => data.bot.sdk.recallGroupMessage(data.group_id, i), mid)
  }
  recallDirectMsg (data, mid, hide = config.hideGuildRecall) {
    return this.recallMsg(data, (i) => data.bot.sdk.recallDirectMessage(data.guild_id, i, hide), mid)
  }
  recallGuildMsg (data, mid, hide = config.hideGuildRecall) {
    return this.recallMsg(data, (i) => data.bot.sdk.recallGuildMessage(data.channel_id, i, hide), mid)
  }

  pickFriend (id, uid) {
    return ses.pickFriend({ adapter: this }, id, uid)
  }
  pickMember (id, gid, uid) {
    return ses.pickMember({ adapter: this }, id, gid, uid)
  }
  pickGroup (id, gid) {
    return ses.pickGroup({ adapter: this }, id, gid)
  }
  pickGuildFriend (id, uid) {
    return ses.pickGuildFriend({ adapter: this }, id, uid)
  }
  pickGuildMember (id, gid, uid) {
    return ses.pickGuildMember({ adapter: this }, id, gid, uid)
  }
  pickGuild (id, gid) {
    return ses.pickGuild({ adapter: this }, id, gid)
  }

  async makeFriendMessage (data, ev) {
    return ses.makeFriendMessage({ adapter: this }, data, ev)
  }
  async makeGroupMessage (data, ev) {
    return ses.makeGroupMessage({ adapter: this }, data, ev)
  }
  async makeDirectMessage (data, ev) {
    return ses.makeDirectMessage({ adapter: this }, data, ev)
  }
  async makeGuildMessage (data, ev) {
    return ses.makeGuildMessage({ adapter: this }, data, ev)
  }
  async setFriendMap (data) {
    return ses.setFriendMap({ adapter: this }, data)
  }
  async setGroupMap (data) {
    return ses.setGroupMap({ adapter: this }, data)
  }
  async makeMessage (id, ev) {
    return ses.makeMessage({ adapter: this }, id, ev)
  }
  async makeCallback (id, ev) {
    return evt.makeCallback({ adapter: this }, id, ev)
  }
  makeNotice (id, ev) {
    return evt.makeNotice({ adapter: this }, id, ev)
  }

  getFriendMap (id) {
    return Bot.getMap(`${this.path}${id}/Friend`)
  }
  getGroupMap (id) {
    return Bot.getMap(`${this.path}${id}/Group`)
  }
  getMemberMap (id) {
    return Bot.getMap(`${this.path}${id}/Member`)
  }

  async connect (token) {
    return conn.connect({ adapter: this }, token)
  }
  async load () {
    return conn.load({ adapter: this })
  }
  async saveConfig () {
    return configSave()
  }
}

export const adapter = new QQBotAdapter()

import { config } from './config.js'
import { Runtime, Handler } from './utils.js'
import { sendFiles } from './media/file.js'
import * as QQBotSdk from 'qq-official-bot'

const sdkSegment = QQBotSdk.segment || QQBotSdk.default?.segment
const makeImageSeg = (file) => (sdkSegment?.image ? sdkSegment.image(file) : { type: 'image', data: { file } })

function briefForLog (item) {
  if (!Array.isArray(item)) return item
  return item.map((seg) => {
    if (seg?.type !== 'image') return seg
    if (seg.data && 'file' in seg.data) return { ...seg, data: { ...seg.data, file: '[图片 base64/Buffer]' } }
    if ('file' in seg) return { ...seg, file: '[图片 base64/Buffer]' }
    return { type: 'image' }
  })
}

const HOOKS = { raw: 'QQBot.makeRawMarkdownMsg', legacy: 'QQBot.makeMsg' }
const norm = (item) => (item && typeof item === 'object' ? { ...item } : { type: 'text', text: item })

function unshiftEach (messages, item) {
  for (const idx in messages) {
    if (Array.isArray(messages[idx])) messages[idx].unshift(item)
    else messages[idx] = [item, messages[idx]]
  }
}

function applyReply (messages, reply, mode, source, data) {
  if (mode === 'guild') {
    if (reply)
      unshiftEach(messages, reply.id?.startsWith?.('event_') ? { type: 'reply', event_id: reply.id.slice(6) } : reply)
    return
  }
  if (!source) return
  if (mode === 'legacy') {
    if (reply) {
      const item = reply.id?.startsWith?.('event_') ? { type: 'reply', event_id: reply.id.slice(6) } : reply
      unshiftEach(messages, item)
    } else if (data.time && Date.now() / 1000 - data.time < 300) {
      source.id = data.message_id
    }
    return
  }
  if (!reply && data.time && Date.now() / 1000 - data.time < 300) reply = { type: 'reply', id: data.message_id }
  if (!reply) return
  if (reply.id?.startsWith?.('event_')) unshiftEach(messages, { type: 'reply', event_id: reply.id.slice(6) })
  else source.id = reply.id
}

async function buildRaw (ctx, data, msg) {
  const { adapter } = ctx
  const messages = []
  const button = []
  let content = ''
  let reply
  const items = (Array.isArray(msg) ? msg : [msg]).map(norm)
  const useMaterial = config.materialImage !== false
  const mdImages = useMaterial
    ? await Promise.all(
      items.map(i => (i.type === 'image'
        ? adapter.makeMarkdownImage(data, i.file, i.summary).then(res => ({ ok: true, res })).catch(err => ({ ok: false, err }))
        : Promise.resolve(null))),
    )
    : []
  const fallbackImages = new Map()
  const getFallbackImage = async (idx, file) => {
    if (!fallbackImages.has(idx)) fallbackImages.set(idx, await adapter.makeImage(file, data))
    return fallbackImages.get(idx)
  }
  const qrPromises = []

  for (let idx = 0; idx < items.length; idx++) {
    let i = items[idx]
    switch (i.type) {
      case 'record':
        i.type = 'audio'
        i.file = await adapter.makeRecord(i.file)
      case 'video':
      case 'face':
      case 'ark':
      case 'embed':
        messages.push([i])
        break
      case 'file':
        adapter.collectFileMessage(data, i)
        break
      case 'at':
        content += i.qq === 'all' ? '@everyone' : `<@${i.qq?.replace?.(`${data.self_id}${adapter.sep}`, '')}>`
        break
      case 'text': {
        const qrMatch = adapter.toQRCodeRegExp ? i.text.match(adapter.toQRCodeRegExp) : null
        for (const url of qrMatch || []) {
          button.push(...adapter.makeButtons(data, [[{ text: url, link: url }]]))
          qrPromises.push(adapter.makeQRCode(url))
        }
        content += await adapter.makeRawMarkdownText(i.text)
        break
      }
      case 'image':
        if (useMaterial) {
          const r = mdImages[idx]
          if (r?.ok) {
            content += r.res.md
            break
          }
          Bot.makeLog('warn', ['官方图片素材上传失败，回退 base64/Buffer 独立图片发送', r?.err?.message || '未知错误'], data?.self_id)
        }
        messages.push([makeImageSeg(await getFallbackImage(idx, i.file))])
        break
      case 'markdown':
        if (typeof i.data === 'object') messages.push([{ type: 'markdown', ...i.data }])
        else content += i.data
        break
      case 'button':
        button.push(...adapter.makeButtons(data, i.data))
        break
      case 'reply':
        reply = i
        break
      case 'node':
        for (const { message } of i.data)
          messages.push(...(await buildMessages(ctx, data, message, 'raw', undefined, true)))
        continue
      case 'raw':
        if (Array.isArray(i.data)) messages.push(i.data)
        else if (i.data && ['keyboard', 'button'].includes(i.data.type)) button.push(i.data)
        else messages.push([i.data])
        break
      default:
        content += await adapter.makeRawMarkdownText(JSON.stringify(i))
    }
  }

  for (const qrFile of await Promise.all(qrPromises)) messages.push([makeImageSeg(qrFile)])
  if (content) messages.unshift([{ type: 'markdown', content }])
  for (const item of messages) {
    if (item[0]?.type === 'markdown') item.push(...button.splice(0, 5))
    if (!button.length) break
  }
  while (button.length) messages.push([{ type: 'markdown', content: ' ' }, ...button.splice(0, 5)])
  return { messages, reply }
}

async function buildLegacy (ctx, data, msg, isGuild = false) {
  const { adapter } = ctx
  const sendType = ['audio', 'image', 'video', 'file']
  const flushIfMedia = () => {
    if (message.some((s) => sendType.includes(s.type))) {
      messages.push(message)
      message = []
    }
  }
  const messages = []
  const button = []
  let message = []
  let reply

  const items = (Array.isArray(msg) ? msg : [msg]).map(norm)
  const preImages = await Promise.all(
    items.map(i => (i.type === 'image' ? adapter.makeImage(i.file, data) : Promise.resolve(i.file))),
  )

  for (let idx = 0; idx < items.length; idx++) {
    const rawItem = items[idx]
    let i = rawItem
    switch (i.type) {
      case 'at':
        if (isGuild) {
          i.user_id = i.qq?.replace?.(/^qg_/, '')
          break
        }
        continue
      case 'text':
      case 'face':
      case 'ark':
      case 'embed':
        break
      case 'record':
        if (isGuild) break
        i.type = 'audio'
        i.file = await adapter.makeRecord(i.file)
        flushIfMedia()
        break
      case 'video':
      case 'image':
        if (isGuild) {
          if (i.type === 'image') {
            i.file = preImages[idx] ?? i.file
            message.push(i)
            messages.push(message)
            message = []
            continue
          }
          i = { type: 'text', text: `文件：${i.file}` }
          break
        }
        if (i.type === 'image') i.file = preImages[idx] ?? i.file
        flushIfMedia()
        break
      case 'file':
        adapter.collectFileMessage(data, i)
        continue
      case 'reply':
        reply = i
        continue
      case 'markdown':
        i = typeof i.data === 'object' ? { type: 'markdown', ...i.data } : { type: 'markdown', content: i.data }
        break
      case 'button':
        if (!isGuild && config.sendButton) button.push(...adapter.makeButtons(data, i.data))
        continue
      case 'node': {
        if (!isGuild && Handler.has('ws.tool.toImg') && config.toImg) {
          const e = {
            reply: (m) => {
              i = m
            },
            user_id: data.bot.uin,
            nickname: data.bot.nickname,
          }
          e.runtime = new Runtime(e)
          await Handler.call('ws.tool.toImg', e, i.data)
          flushIfMedia()
        } else {
          for (const { message: sub } of i.data)
            messages.push(...(await buildMessages(ctx, data, sub, isGuild ? 'guild' : 'legacy', undefined, true)))
          continue
        }
        break
      }
      case 'raw':
        if (Array.isArray(i.data)) {
          messages.push(i.data)
          continue
        }
        i = i.data
        break
      default:
        i = { type: 'text', text: JSON.stringify(i) }
    }

    if (i.type === 'text' && i.text) {
      const match = i.text.match(adapter.toQRCodeRegExp)
      for (const url of match || []) {
        const imgFile = await adapter.makeQRCode(url)
        const qr = makeImageSeg(imgFile)
        if (message.length) {
          messages.push(message)
          message = []
        }
        message.push(qr)
        i.text = i.text.replace(url, '[链接(请扫码查看)]')
      }
    }
    message.push(i)
  }

  if (message.length) messages.push(message)
  if (!isGuild) while (button.length) messages.push([{ type: 'keyboard', content: { rows: button.splice(0, 5) } }])
  return { messages, reply }
}

export async function buildMessages (ctx, data, msg, mode, source, skipHandle = false) {
  const hook = HOOKS[mode]
  if (hook && !skipHandle && Handler.has(hook)) {
    const res = await Handler.call(hook, data, {
      ctx,
      data,
      msg,
      make: (nextMsg) => buildMessages(ctx, data, nextMsg ?? msg, mode, source, true),
    })
    if (res !== false && res !== undefined && res !== null) return res
  }

  const built = mode === 'raw' ? await buildRaw(ctx, data, msg) : await buildLegacy(ctx, data, msg, mode === 'guild')
  applyReply(built.messages, built.reply, mode, source, data)
  return built.messages
}

export const makeRawMarkdownMsg = (ctx, data, msg, skipHandle = false, source) =>
  buildMessages(ctx, data, msg, 'raw', source, skipHandle)
export const makeMarkdownMsg = makeRawMarkdownMsg
export const makeMsg = (ctx, data, msg, skipHandle = false, source) =>
  buildMessages(ctx, data, msg, 'legacy', source, skipHandle)
export const makeGuildMsg = (ctx, data, msg) => buildMessages(ctx, data, msg, 'guild')

async function appendFiles (ctx, data, rets) {
  if (!data._files?.length || config.file?.enable === false) return
  const fileRets = await sendFiles({ data, files: data._files, sep: ctx.adapter.sep, fileConfig: config.file })
  if (config.file?.appendRecallIds !== false) rets.message_id.push(...fileRets.map((i) => i.id).filter(Boolean))
  rets.data.push(...fileRets.map((i) => i.data))
}

function makeDeliver (data, rets, logLabel = '发送消息') {
  return async (msgs, send, source) => {
    for (const item of msgs) {
      try {
        Bot.makeLog('debug', [logLabel, briefForLog(item)], data.self_id)
        const ret = await send(item, source)
        Bot.makeLog('debug', [`${logLabel}返回`, ret], data.self_id)
        rets.data.push(ret)
        if (ret?.id) rets.message_id.push(ret.id)
        Bot[data.self_id].dau.setDau('send_msg', data)
      } catch (err) {
        logger.error(data.self_id, `${logLabel}错误`, briefForLog(item), err?.message || err)
        rets.error.push(err)
        return false
      }
    }
    return true
  }
}

export async function sendMsg (ctx, data, send, msg) {
  const rets = { message_id: [], data: [], error: [] }
  const source = {}
  const deliver = makeDeliver(data, rets)

  // 统一原生 Markdown：默认原生 MD，可通过 nativeMarkdown: false / 按机器人 legacy / toQQBotMD=false 切回普通消息
  const botMd = config.markdown?.[data.self_id]
  const useMd = data.toQQBotMD !== false &&
    (data.toQQBotMD === true || (botMd ? botMd === 'raw' : config.nativeMarkdown !== false))
  let msgs = useMd
    ? await makeRawMarkdownMsg(ctx, data, msg, false, source)
    : await makeMsg(ctx, data, msg, false, source)

  if ((await deliver(msgs, send, source)) === false) {
    msgs = await makeMsg(ctx, data, msg, false, source)
    await deliver(msgs, send, source)
  }

  await appendFiles(ctx, data, rets)
  if (Array.isArray(data._ret_id)) data._ret_id.push(...rets.message_id)
  return rets
}

export async function sendGMsg (ctx, data, send, msg) {
  const rets = { message_id: [], data: [], error: [] }
  const deliver = makeDeliver(data, rets)
  let msgs = await makeGuildMsg(ctx, data, msg)
  if ((await deliver(msgs, send)) === false) {
    msgs = await makeGuildMsg(ctx, data, msg)
    await deliver(msgs, send)
  }
  await appendFiles(ctx, data, rets)
  return rets
}

// 将本插件内部的平铺消息段转换为 qq-official-bot 1.3.x 所需的 { type, data } 结构
export function toSdkSegments (message) {
  if (message === undefined || message === null) return message
  const arr = Array.isArray(message) ? message : [message]
  return arr.map(raw => {
    if (typeof raw === 'string') return { type: 'text', data: { text: raw } }
    if (!raw || typeof raw !== 'object') return { type: 'text', data: { text: String(raw ?? '') } }
    const item = { ...raw }
    const type = item.type
    delete item.type
    let data

    if (item.data && typeof item.data === 'object' && !Array.isArray(item.data) &&
      !['text', 'file', 'content', 'url', 'buttons'].some(k => k in item)) {
      data = { ...item.data }
    } else {
      data = { ...item }
      delete data.data
    }

    switch (type) {
      case 'at':
        data.user_id = data.user_id || (item.qq === 'all' ? 'all' : item.qq || 'all')
        delete data.qq
        delete data.id
        break
      case 'reply':
        data = {}
        for (const k of ['id', 'event_id', 'ref_idx']) if (item[k] !== undefined) data[k] = item[k]
        if (item.data && typeof item.data === 'object') data = { ...item.data, ...data }
        break
      case 'button':
        if (item.buttons) data = { buttons: item.buttons }
        else if (item.id && Object.keys(data).length === 1 && data.id === item.id) data = { id: item.id }
        break
      case 'keyboard':
        if (item.content) data = { content: item.content }
        break
      case 'image':
      case 'video':
      case 'audio':
        if (!data.file && data.url) data.file = data.url
        break
      default:
        break
    }
    return { type, data }
  })
}

import _ from 'lodash'
import { config } from './config.js'
import { Runtime, Handler, splitMarkDownTemplate, getMustacheTemplating } from './utils.js'
import { sendFiles } from './media/file.js'

const HOOKS = { raw: 'QQBot.makeRawMarkdownMsg', md: 'QQBot.makeMarkdownMsg', legacy: 'QQBot.makeMsg' }
const norm = (item) => (item && typeof item === 'object' ? { ...item } : { type: 'text', text: item })

export function makeMarkdownText (ctx, data, text, button) {
  const match = text.match(ctx.adapter.toQRCodeRegExp)
  if (match) {
    for (const url of match) {
      button.push(...ctx.adapter.makeButtons(data, [[{ text: url, link: url }]]))
      text = text.replace(url, '[链接(请点击按钮查看)]')
    }
  }
  return text.replace(/\n/g, '\r').replace(/@/g, '@\u200B')
}

export function makeMarkdownTemplate (ctx, data, template) {
  const { markdownTemplate: tpl } = ctx
  const custom = config.customMD?.[data.self_id]
  const keys = tpl ? null : custom?.keys || config.markdown.template.split('')
  const baseParams = tpl ? tpl.params : []
  const customId = tpl ? tpl.custom_template_id : custom?.custom_template_id || config.markdown[data.self_id]
  const maxLen = Math.max(1, tpl ? tpl.params.length : keys.length)
  const result = []
  let params = _.cloneDeep(baseParams)
  let index = 0

  const flush = () => {
    result.push({ type: 'markdown', custom_template_id: customId, params: _.cloneDeep(params) })
    params = tpl ? _.cloneDeep(baseParams) : []
    index = 0
  }

  for (const part of template) {
    for (const item of part ? splitMarkDownTemplate(part) : []) {
      if (index === maxLen) flush()
      if (tpl) params[index].values = [item]
      else params.push({ key: keys[index], values: [item] })
      index++
    }
  }

  const suffix = config.mdSuffix?.[data.self_id]
  if (suffix) {
    const usedKeys = new Set(params.filter((p) => p.values?.[0] !== '\u200B').map((p) => p.key))
    if (!suffix.some((s) => usedKeys.has(s.key))) {
      if (data.group_id) data.group = data.bot.pickGroup(data.group_id)
      if (data.user_id) data.friend = data.bot.pickFriend(data.user_id)
      if (data.user_id && data.group_id) data.member = data.bot.pickMember(data.group_id, data.user_id)
      for (const item of suffix) {
        params.push({ key: item.key, values: [getMustacheTemplating(item.values[0], { e: data })] })
      }
    }
  }

  if (params.length) result.push({ type: 'markdown', custom_template_id: customId, params })
  return result
}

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

async function nodeToImg (ctx, data, i, button) {
  const collect = (list) =>
    (list || []).flatMap((item) => {
      const m = Array.isArray(item) ? item : item.message
      return Array.isArray(m) ? collect(m) : m?.type === 'button' ? [m] : m?.type === 'node' ? collect(m.data) : []
    })
  const btns = collect(i.data).filter(
    (b, idx, arr) =>
      arr.findIndex(
        (o) => o.text === b.text && o.callback === b.callback && o.input === b.input && o.link === b.link,
      ) === idx,
  )
  const e = {
    reply: (m) => {
      i.data = m
    },
    user_id: data.bot.uin,
    nickname: data.bot.nickname,
  }
  e.runtime = new Runtime(e)
  i.data.cfg = { retType: 'msgId', returnID: true }
  const { wsids } = await Handler.call('ws.tool.toImg', e, i.data)
  const list =
    !btns.length && data.wsids?.fnc
      ? _.chunk(
        _.tail(wsids.map((id, k) => ({ text: `${data.wsids.text}${k}`, callback: `#ws查看${id}` }))),
        data.wsids.col,
      )
      : btns
  for (const item of list) button.push(...ctx.adapter.makeButtons(data, item.data || [item]))
}

async function buildRaw (ctx, data, msg) {
  const { adapter } = ctx
  const messages = []
  const button = []
  let content = ''
  let reply

  for (let i of Array.isArray(msg) ? msg : [msg]) {
    i = norm(i)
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
      case 'text':
        content += await adapter.makeRawMarkdownText(data, i.text, button)
        break
      case 'image': {
        const { des, url } = await adapter.makeMarkdownImage(data, i.file, i.summary)
        content += `${des}${url}`
        break
      }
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
        content += await adapter.makeRawMarkdownText(data, JSON.stringify(i), button)
    }
  }

  if (content) messages.unshift([{ type: 'markdown', content }])
  for (const item of messages) {
    if (item[0]?.type === 'markdown') item.push(...button.splice(0, 5))
    if (!button.length) break
  }
  while (button.length) messages.push([{ type: 'markdown', content: ' ' }, ...button.splice(0, 5)])
  return { messages, reply }
}

async function buildMd (ctx, data, msg) {
  const { adapter, markdownTemplate, tmplPkg, userIdCache } = ctx
  const messages = []
  const button = []
  const template = []
  let content = ''
  let reply
  const length =
    markdownTemplate?.params?.length ||
    config.customMD?.[data.self_id]?.keys?.length ||
    config.markdown.template.length

  for (let i of Array.isArray(msg) ? msg : [msg]) {
    i = norm(i)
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
        if (i.qq === 'all') content += '@everyone'
        else {
          if (config.toQQUin && userIdCache[i.qq]) i.qq = userIdCache[i.qq]
          content += `<@${i.qq?.replace?.(`${data.self_id}${adapter.sep}`, '')}>`
        }
        break
      case 'text':
        content += makeMarkdownText(ctx, data, i.text, button)
        break
      case 'node':
        if (Handler.has('ws.tool.toImg') && config.toImg) {
          await nodeToImg(ctx, data, i, button)
          break
        }
        if (tmplPkg?.nodeMsg)
          messages.push(...(await buildMessages(ctx, data, tmplPkg.nodeMsg(i.data), 'md', undefined, true)))
        else
          for (const { message } of i.data)
            messages.push(...(await buildMessages(ctx, data, message, 'md', undefined, true)))
        continue
      case 'image': {
        const { des, url } = await adapter.makeMarkdownImage(data, i.file, i.summary)
        if (template.length && !(template.length % (length - 1))) {
          if (content) template.push(content)
          template.push(des)
        } else template.push(content + des)
        content = url
        break
      }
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
      case 'raw':
        if (Array.isArray(i.data)) messages.push(i.data)
        else if (i.data && ['keyboard', 'button'].includes(i.data.type)) button.push(i.data)
        else messages.push([i.data])
        break
      case 'custom':
        template.push(...i.data)
        break
      default:
        content += makeMarkdownText(ctx, data, JSON.stringify(i), button)
    }
  }

  if (content) template.push(content)
  if (template.length > length) {
    for (const chunk of _.chunk(template, length)) messages.push(...makeMarkdownTemplate(ctx, data, chunk))
  } else if (template.length) {
    const tmp = makeMarkdownTemplate(ctx, data, template)
    if (tmp.length > 1) messages.push(...tmp.map((i) => [i]))
    else messages.push(tmp)
  }

  if (template.length && button.length < 5 && config.btnSuffix?.[data.self_id]) {
    const { position, values } = config.btnSuffix[data.self_id]
    const pos = Math.max(0, Math.min(+position - 1, button.length))
    const items = values.filter((b) => b.show?.type !== 'random' || b.show.data <= _.random(1, 100))
    button.splice(pos, 0, ...adapter.makeButtons(data, [items]))
  }
  for (const item of messages) {
    if (Array.isArray(item) && item[0]?.type === 'markdown') item.push(...button.splice(0, 5))
    if (!button.length) break
  }
  while (button.length) messages.push([...makeMarkdownTemplate(ctx, data, [' ']), ...button.splice(0, 5)])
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

  for (let i of Array.isArray(msg) ? msg : [msg]) {
    i = norm(i)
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
            if (adapter.sharp) i.file = await adapter.compressImage(data, i.file)
            message.push(i)
            messages.push(message)
            message = []
            continue
          }
          i = { type: 'text', text: `文件：${i.file}` }
          break
        }
        if (i.type === 'image' && adapter.sharp) i.file = await adapter.compressImage(data, i.file)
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
        const qr = segment.image(isGuild ? imgFile : await Bot.fileToUrl(imgFile))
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

  const built =
    mode === 'raw'
      ? await buildRaw(ctx, data, msg)
      : mode === 'md'
        ? await buildMd(ctx, data, msg)
        : await buildLegacy(ctx, data, msg, mode === 'guild')
  applyReply(built.messages, built.reply, mode, source, data)
  return built.messages
}

export const makeRawMarkdownMsg = (ctx, data, msg, skipHandle = false, source) =>
  buildMessages(ctx, data, msg, 'raw', source, skipHandle)
export const makeMarkdownMsg = (ctx, data, msg, skipHandle = false, source) =>
  buildMessages(ctx, data, msg, 'md', source, skipHandle)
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
        Bot.makeLog('debug', [logLabel, item], data.self_id)
        const ret = await send(item, source)
        Bot.makeLog('debug', [`${logLabel}返回`, ret], data.self_id)
        rets.data.push(ret)
        if (ret?.id) rets.message_id.push(ret.id)
        Bot[data.self_id].dau.setDau('send_msg', data)
      } catch (err) {
        logger.error(data.self_id, `${logLabel}错误`, item, err)
        rets.error.push(err)
        return false
      }
    }
    return true
  }
}

export async function sendMsg (ctx, data, send, msg) {
  const { tmplPkg } = ctx
  const rets = { message_id: [], data: [], error: [] }
  const source = {}
  const deliver = makeDeliver(data, rets)

  if (tmplPkg?.Button && !data.toQQBotMD) {
    const fncName = /\[.*?\((\S+)\)\]/.exec(data.logFnc || '')?.[1]
    const Btn = fncName && tmplPkg.Button[fncName]
    if (msg?.type === 'node') data.wsids = { toImg: config.toImg }
    const res = Btn ? Btn(data, msg) : undefined
    if (res?.nodeMsg) {
      data.toQQBotMD = true
      data.wsids = { text: res.nodeMsg, fnc: fncName, col: res.col }
    } else if (res) {
      data.toQQBotMD = true
      const btn = segment.button(...res)
      msg = _.castArray(msg)
      const idx = msg.findIndex((b) => b.type === 'button')
      if (idx === -1) msg.push(btn)
      else msg[idx] = btn
    }
  }

  const mdMode = config.markdown[data.self_id]
  const useMd =
    mdMode !== 'legacy' &&
    (mdMode || (data.toQQBotMD === true && config.customMD?.[data.self_id])) &&
    data.toQQBotMD !== false
  let msgs = useMd
    ? await buildMessages(ctx, data, msg, mdMode === 'raw' ? 'raw' : 'md', source)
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

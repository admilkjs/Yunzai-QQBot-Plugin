import _ from 'lodash'
import { config, refConfig } from './config.js'
import { importTemplate } from './utils.js'

export const setMap = {
  二维码: 'toQRCode',
  按钮回调: 'toCallback',
  转换: 'toQQUin',
  转图片: 'toImg',
  调用统计: 'callStats',
  用户统计: 'userStats'
}

export function getUploadLabel () {
  const labels = { bot: 'Bot图链', chatglm: 'ChatGLM图床', ukaka: 'Ukaka签名图床', xingye: '星野图床' }
  if (config.toBotUpload === false) return '关闭'
  return `开启(${labels[config.imageUploadProvider] || labels.bot})`
}

export async function help (plugin) {
  plugin.reply([' ', segment.button(
    [
      { text: 'dau', callback: '#QQBotdau' },
      { text: 'daupro', callback: '#QQBotdaupro' },
      { text: '调用统计', callback: '#QQBot调用统计' },
      { text: '用户统计', callback: '#QQBot用户统计' }
    ],
    [
      { text: `图片上传:${getUploadLabel()}`, callback: '#QQBot帮助' },
      { text: `${config.toCallback ? '关闭' : '开启'}按钮回调`, callback: `#QQBot设置按钮回调${config.toCallback ? '关闭' : '开启'}` },
      { text: `${config.callStats ? '关闭' : '开启'}调用统计`, callback: `#QQBot设置调用统计${config.callStats ? '关闭' : '开启'}` }
    ],
    [{ text: `${config.userStats ? '关闭' : '开启'}用户统计`, callback: `#QQBot设置用户统计${config.userStats ? '关闭' : '开启'}` }]
  )])
}

export function refreshConfig (plugin) {
  refConfig()
  plugin.reply('QQBot 配置已从磁盘重新加载（账号与连接参数需重连/重启后生效）', true)
}

export function listAccounts (plugin) {
  plugin.reply(`共${config.token.length}个账号：\n${config.token.join('\n')}`, true)
}

export async function saveToken (plugin, adapter) {
  const token = plugin.e.msg.replace(/^#q+bot设置/i, '').trim()
  if (config.token.includes(token)) {
    config.token = config.token.filter(t => t !== token)
    plugin.reply(`账号已删除，重启后生效，共${config.token.length}个账号`, true)
  } else {
    if (await adapter.connect(token)) {
      config.token.push(token)
      plugin.reply(`账号已连接，共${config.token.length}个账号`, true)
    } else { plugin.reply('账号连接失败', true); return false }
  }
  await adapter.saveConfig()
}

export async function saveMarkdown (plugin, adapter) {
  const parts = plugin.e.msg.replace(/^#q+botm(ark)?d(own)?/i, '').trim().split(':')
  const botId = parts.shift()
  const mode = parts.join(':').trim().toLowerCase()
  if (!['raw', 'legacy'].includes(mode)) {
    return plugin.reply('已统一改为原生 Markdown，不再支持模板 ID。请使用：#QQBotMD' + botId + ':raw（原生 Markdown）或 :legacy（普通消息）', true)
  }
  config.markdown[botId] = mode
  await adapter.saveConfig()
  plugin.reply(`Bot ${botId} 已设置为 ${mode === 'raw' ? '原生 Markdown' : '普通消息（legacy）'}`, true)
}

export async function saveImageLength (plugin, adapter) {
  const val = +plugin.e.msg.replace(/^#q+bot图片限制/i, '').trim()
  if (!(val > 0)) return plugin.reply('请输入大于 0 的数字（单位 MB，支持 0.5 等小数）', true)
  if (!adapter.sharp) return plugin.reply('请检查 sharp 是否正确安装', true)
  config.imageLength = val
  await adapter.saveConfig()
  plugin.reply(`图片大小已限制为 ${val}MB`, true)
}

export async function saveSetting (plugin, adapter) {
  const ret = /^#q+bot设置(.+)\s*(开启|关闭)$/i.exec(plugin.e.msg)
  const state = ret[2] === '开启'
  config[setMap[ret[1]]] = state
  await adapter.saveConfig()
  plugin.reply(`设置成功,已${state ? '开启' : '关闭'}`, true)
}

export async function showDauStat (plugin) {
  const uin = plugin.e.msg.replace(/^#q+botdau(pro)?/i, '') || plugin.e.self_id
  const dau = Bot[uin]?.dau
  if (!dau?.dauDB) return false
  const msg = await dau.getDauStatsMsg(plugin.e, plugin.e.msg.includes('pro'))
  if (msg?.length) plugin.reply(msg)
}

export async function showCallStat (plugin) {
  if (!config.callStats) return false
  const dau = plugin.e.bot.dau
  if (!dau?.dauDB) return false
  plugin.reply(dau.getCallStatsMsg(plugin.e))
}

export async function showUserStat (plugin) {
  if (!config.userStats) return false
  const dau = plugin.e.bot.dau
  if (!dau?.dauDB) return false
  if (dau.dauDB === 'redis') return plugin.reply('用户统计只适配了 level，请将 dauDB 改为 level 后使用', true)
  plugin.reply(await dau.getUserStatsMsg(plugin.e))
}

export async function updateFilterLog (plugin, adapter) {
  const match = /^#q+bot(添加|删除)过滤日志(.*)/i.exec(plugin.e.msg)
  let text = _.trim(match[2]) || ''
  if (!text) return false
  const isAdd = match[1] === '添加'
  const list = config.filterLog[plugin.e.self_id] || []
  const has = list.includes(text)
  if ((has && isAdd) || (!has && !isAdd)) return false
  if (isAdd) { list.push(text); text = `【${text}】添加成功，info 日志已过滤该消息` } else { _.pull(list, text); text = `【${text}】删除成功，info 日志已恢复打印该消息` }
  config.filterLog[plugin.e.self_id] = list
  await adapter.saveConfig()
  plugin.reply(text, true)
}

export async function oneKeySendGroupMsg (plugin) {
  if (config.oneKeySendGroupMsg === false || plugin.e.adapter_name !== 'QQBot') return false
  const tpl = await importTemplate('oneKeySendGroupMsg')
  if (tpl === false) { plugin.reply('请先配置群发消息模板（src/template/oneKeySendGroupMsg.js）哦', true); return }
  const dau = plugin.e.bot.dau
  const keys = dau.dauDB === 'level' ? Object.keys(dau.all_group || {}) : [...plugin.e.bot.gl.keys()]
  const getMsg = typeof tpl === 'function' ? tpl : () => tpl
  const errIds = []
  for (const key of keys) {
    if (key === 'total') continue
    const gid = dau.dauDB === 'level' ? `${plugin.e.self_id}${plugin.e.bot.adapter.sep}${key}` : key
    const msg = await getMsg(gid)
    if (!msg?.length) continue
    const ret = await plugin.e.bot.pickGroup(gid).sendMsg(msg)
    if (ret?.error?.some(e => String(e.message).includes('机器人非群成员'))) errIds.push(key)
  }
  if (errIds.length) await dau.deleteNotExistGroup(errIds)
  logger.info(logger.green(`[QQBot] 一键群发完成，共处理 ${keys.length} 个群，失败 ${errIds.length} 个`))
}

export const RULES = [
  [/^#q+bot(帮助|help)$/i, 'help'],
  [/^#q+bot账号$/i, 'List'],
  [/^#q+bot设置[0-9]+:[0-9]+:.+:.+:[01]:[01]$/i, 'Token'],
  [/^#q+bot扫码(登录|登陆)$/i, 'QRLogin'],
  [/^#q+bot取消扫码$/i, 'QRCancel'],
  [/^#q+botm(ark)?d(own)?[0-9]+:/i, 'Markdown'],
  [/^#q+bot图片限制.+$/i, 'ImageLength'],
  [new RegExp(`^#q+bot设置(${Object.keys(setMap).join('|')})\\s*(开启|关闭)$`, 'i'), 'Setting'],
  [/^#q+botdau/i, 'DAUStat'],
  [/^#q+bot调用统计$/i, 'callStat'],
  [/^#q+bot用户统计$/i, 'userStat'],
  [/^#q+bot刷新co?n?fi?g$/i, 'refConfig'],
  [/^#q+bot(添加|删除)过滤日志/i, 'filterLog'],
  [/^#q+bot一键群发$/i, 'oneKeySendGroupMsg']
]

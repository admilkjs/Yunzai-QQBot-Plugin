import fs from 'node:fs'
import { join, dirname } from 'node:path'
import YAML from 'yaml'
import { pluginPath } from './utils.js'

export const configPath = join(process.cwd(), 'config', 'QQBot.yaml')
const defaultYamlPath = join(pluginPath, 'src', 'config.default.yaml')
const REPLACE_MAPS = new Set(['markdown', 'filterLog', 'bus'])

export const config = {}
let yamlDoc = null

const isPlainObj = (v) =>
  v !== null &&
  typeof v === 'object' &&
  !Array.isArray(v) &&
  [Object.prototype, null].includes(Object.getPrototypeOf(v))

function walkLeaves (obj, prefix = [], out = []) {
  for (const [k, v] of Object.entries(obj || {})) {
    const path = [...prefix, k]
    if (isPlainObj(v) && Object.keys(v).length && !REPLACE_MAPS.has(k)) walkLeaves(v, path, out)
    else out.push([path, v])
  }
  return out
}

function normalizeRetry (doc) {
  const v = doc.getIn(['bot', 'maxRetry'])
  if (!v || v === 0 || !Number.isFinite(Number(v))) doc.setIn(['bot', 'maxRetry'], Infinity)
}

function cleanTokenList (val) {
  if (!Array.isArray(val)) return []
  return val.map(t => (typeof t === 'string' ? t.trim() : '')).filter(Boolean)
}

function syncConfigFromDoc (doc) {
  for (const k of Object.keys(config)) delete config[k]
  Object.assign(config, doc.toJSON())
  config.token = cleanTokenList(config.token)
  if (!Number.isFinite(config.bot?.maxRetry) || config.bot.maxRetry <= 0) config.bot.maxRetry = Infinity
  config.markdown ||= {}
  config.filterLog ||= {}
  config.bus ||= {}
  config.file ||= {}
  config.bot ||= {}
}

export function loadConfig () {
  const templateText = fs.readFileSync(defaultYamlPath, 'utf8')
  const doc = YAML.parseDocument(templateText)
  let raw = ''
  if (fs.existsSync(configPath)) {
    raw = fs.readFileSync(configPath, 'utf8')
    const userData = YAML.parse(raw)
    if (isPlainObj(userData)) {
      const REMOVED_TOP = new Set(['customMD', 'mdSuffix', 'btnSuffix'])
      for (const [p, v] of walkLeaves(userData)) {
        if (REMOVED_TOP.has(p[0])) continue
        if (p[0] === 'markdown' && isPlainObj(v)) {
          const cleanMd = Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'template'))
          doc.setIn(p, cleanMd)
          continue
        }
        doc.setIn(p, v)
      }
    }
  }
  normalizeRetry(doc)
  const out = doc.toString()
  yamlDoc = YAML.parseDocument(out)
  fs.mkdirSync(dirname(configPath), { recursive: true })
  if (raw !== out) fs.writeFileSync(configPath, out, { encoding: 'utf8', mode: 0o600 })
  syncConfigFromDoc(yamlDoc)
  return config
}

export async function configSave ({ allowTokenClear = false } = {}) {
  if (!yamlDoc) loadConfig()
  config.token = cleanTokenList(config.token)
  // 防误清空：磁盘上仍有非空 token 而内存被置空时（如手工改 YAML 后旧进程触发保存），保留磁盘 token
  if (!allowTokenClear && config.token.length === 0 && fs.existsSync(configPath)) {
    try {
      const diskTokens = cleanTokenList(YAML.parse(fs.readFileSync(configPath, 'utf8'))?.token)
      if (diskTokens.length) {
        config.token = diskTokens
        logger?.warn?.('[QQBot] 检测到内存 token 为空但磁盘存在账号，已保留磁盘 token 列表防止误清空')
      }
    } catch {}
  }
  for (const [p, v] of walkLeaves(config)) {
    if (v === undefined) continue
    yamlDoc.setIn(p, v)
  }
  yamlDoc.setIn(['token'], [...config.token])
  for (const k of REPLACE_MAPS) yamlDoc.setIn([k], config[k] || (k === 'markdown' ? {} : {}))
  normalizeRetry(yamlDoc)
  const text = yamlDoc.toString()
  yamlDoc = YAML.parseDocument(text)
  const tmpPath = `${configPath}.tmp`
  fs.writeFileSync(tmpPath, text, { encoding: 'utf8', mode: 0o600 })
  fs.renameSync(tmpPath, configPath)
}

export function refConfig () {
  loadConfig()
  return config
}

loadConfig()

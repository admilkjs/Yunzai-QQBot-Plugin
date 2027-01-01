const toList = (obj) => (obj && typeof obj === 'object' ? Object.entries(obj) : [])
const cleanStr = (v) => String(v ?? '').trim()

export function toPanelExtra (cfg) {
  const tokens = (cfg.token || []).map((t) => {
    const [id = '', appid = '', token = '', secret = '', g = '1', p = '0'] = String(t).split(':')
    return { id, appid, token, secret, groupBot: g === '1' || g === 'true', guildPrivate: p === '1' || p === 'true' }
  })
  const busList = toList(cfg.bus).map(([botId, domain]) => ({ botId, domain: String(domain || '') }))
  const markdownList = Object.entries(cfg.markdown || {}).map(([botId, mode]) => ({ botId, mode: String(mode) }))
  const filterLogList = toList(cfg.filterLog).map(([botId, list]) => ({
    botId,
    keywords: Array.isArray(list) ? list : [],
  }))
  return { tokens, busList, markdownList, filterLogList }
}

export function applyPanelData (config, data) {
  const tokenRows = data['panel.tokens'] ?? data.panel?.tokens
  if (Array.isArray(tokenRows) && tokenRows.length > 0) {
    const rows = tokenRows.filter((r) => r && typeof r === 'object')
    if (!rows.length) return null
    for (const r of rows) {
      if (!cleanStr(r.id) || !cleanStr(r.appid) || !cleanStr(r.token) || !cleanStr(r.secret)) {
        return '账号子表单中存在未填完整的行：QQ、AppID、Token、AppSecret 均为必填'
      }
    }
    config.token = rows.map((r) =>
      [
        cleanStr(r.id),
        cleanStr(r.appid),
        cleanStr(r.token),
        cleanStr(r.secret),
        r.groupBot ? 1 : 0,
        r.guildPrivate ? 1 : 0,
      ].join(':'),
    )
  }
  if (data['panel.busList']) {
    config.bus = Object.fromEntries(
      data['panel.busList']
        .filter((r) => cleanStr(r.botId) && cleanStr(r.domain))
        .map((r) => [
          cleanStr(r.botId),
          cleanStr(r.domain)
            .replace(/^https?:\/\//, '')
            .replace(/\/+$/, ''),
        ]),
    )
  }
  if (data['panel.markdownList']) {
    const map = {}
    for (const r of data['panel.markdownList'])
      if (cleanStr(r.botId) && cleanStr(r.mode)) map[cleanStr(r.botId)] = cleanStr(r.mode)
    config.markdown = map
  }
  if (data['panel.filterLogList']) {
    config.filterLog = {}
    for (const r of data['panel.filterLogList']) {
      if (cleanStr(r.botId))
        config.filterLog[cleanStr(r.botId)] = (Array.isArray(r.keywords) ? r.keywords : []).map(String)
    }
  }
  return null
}

export function setPath (obj, path, value) {
  let cur = obj
  for (let i = 0; i < path.length - 1; i++) {
    const k = path[i]
    if (!cur[k] || typeof cur[k] !== 'object') cur[k] = {}
    cur = cur[k]
  }
  cur[path[path.length - 1]] = value
}

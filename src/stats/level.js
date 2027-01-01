import { Level } from 'level'
import schedule from 'node-schedule'
import { getTime } from '../utils.js'

export default class LevelStore {
  constructor (path) {
    this.db = new Level(path, { valueEncoding: 'json' })
    this.job = schedule.scheduleJob('0 0 0 * * ?', () => this.cleanup())
  }

  async cleanup () {
    const today = getTime()
    for await (const [k, v] of this.db.iterator()) {
      if (v?.expiredTime && new Date(v.expiredTime) < new Date(today)) await this.db.del(k).catch(() => {})
    }
  }

  async open () {
    await this.db.open()
    await this.cleanup()
  }

  async set (key, value, days = 0) {
    if (!value) return
    const obj = (typeof value === 'object' ? { ...value } : { __originalValue: value })
    if (days > 0) obj.expiredTime = getTime(days - 1)
    await this.db.put(key, obj)
  }

  async get (key) {
    try {
      const v = await this.db.get(key)
      if (!v || typeof v !== 'object') return v ?? null
      const { expiredTime, ...rest } = v
      if ('__originalValue' in rest) return rest.__originalValue
      return expiredTime !== undefined ? rest : v
    } catch (err) {
      if (!err.notFound) logger.error('[QQBot] LevelDB 读取失败：', err)
      return null
    }
  }

  close () { return this.db.close() }
}

import _ from 'lodash'
import fs from 'node:fs'
import moment from 'moment'
import schedule from 'node-schedule'
import { join } from 'node:path'
import LevelStore from './level.js'
import { getTime, pluginPath, puppeteer } from '../utils.js'

const ATTR = {
  receive_msg_count: '上行消息量',
  send_msg_count: '下行消息量',
  user_count: '上行消息人数',
  group_count: '上行消息群数',
  group_increase_count: '新增群数',
  group_decrease_count: '减少群数'
}
const COLORS = ['#FFD700', '#73a9c6', '#d56565', '#70b2b4', '#1E90FF', '#bd9a5a', '#739970', '#7a6da7', '#597ea0', '#FC0AD3', '#989598']
const CN_DIGITS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九']
const cnNum = n => n <= 10 ? (n === 10 ? '十' : CN_DIGITS[n]) : n < 20 ? `十${CN_DIGITS[n - 10]}` : `${CN_DIGITS[Math.floor(n / 10)]}十${CN_DIGITS[n % 10] || ''}`
const newEntity = () => ({ receive_msg_count: 0, send_msg_count: 0, call_stats: { total: 0 } })
const emptyStats = () => _.mapValues(_.fromPairs(Object.keys(ATTR).map(k => [k, 0])), v => v)

function bump (store, id, field, logFnc) {
  if (!store[id]) { store[id] = newEntity(); store.total = (store.total || 0) + 1 }
  store[id][field]++
  if (logFnc) {
    const cs = store[id].call_stats
    if (cs[logFnc] === undefined) { cs[logFnc] = 0; cs.total++ }
    cs[logFnc]++
  }
}

export default class Dau {
  constructor (self_id, sep, dauDB) {
    this.self_id = String(self_id)
    this.sep = sep
    this.dauDB = dauDB
  }

  async init () {
    this.today = getTime()
    this.yesterday = getTime(-1)
    if (this.dauDB === 'level') {
      this.db = new LevelStore(join(pluginPath, 'db', this.self_id))
      await this.db.open()
    } else if (this.dauDB === 'redis') {
      const prefix = `QQBot:${this.self_id}:`
      this.db = {
        get: async key => {
          const parts = key.split(':')
          if (parts.length < 2) parts.push(this.today)
          const data = await redis.get(`${prefix}${parts.join(':')}`)
          if (typeof data !== 'string') return data
          try { return JSON.parse(data) } catch { return data }
        },
        set: (key, data, expire) => {
          const parts = key.split(':')
          if (parts.length < 2) parts.push(this.today)
          const k = `${prefix}${parts.join(':')}`
          if (['call_stats', 'group_decrease', 'group_increase'].includes(parts[0])) {
            redis.set(k, JSON.stringify(data), expire ? { EX: expire * 86400 } : undefined)
          } else if (['receive_msg_count', 'send_msg_count'].includes(parts[0])) {
            redis.incr(k)
          }
        }
      }
    } else {
      this.dauDB = false
      this.db = { get: () => {}, set: () => {} }
    }
    await this.initData()
    if (this.dauDB) this.job = this.setScheduleJob()
  }

  async getStats (time = this.today) {
    if (this.dauDB === 'level') return this.stats
    const day = moment(time).format('YYYY:MM:DD')
    const [userKeys, groupKeys] = await Promise.all([
      this.scan(`Yz:count:receive:msg:user:${this.self_id}*:${day}`),
      this.scan(`Yz:count:receive:msg:group:${this.self_id}*:${day}`)
    ])
    return {
      receive_msg_count: await this.db.get(`receive_msg_count:${time}`) || 0,
      send_msg_count: await this.db.get(`send_msg_count:${time}`) || 0,
      user_count: userKeys.length,
      group_count: groupKeys.length,
      group_increase_count: Object.keys(this.group_increase || {}).length,
      group_decrease_count: Object.keys(this.group_decrease || {}).length
    }
  }

  async scan (MATCH) {
    let cursor = 0
    const keys = []
    do {
      const res = await redis.scan(cursor, { MATCH, COUNT: 10000 })
      cursor = res.cursor
      keys.push(...res.keys)
    } while (cursor !== 0)
    return keys
  }

  toDauMsg (data) {
    return Object.entries(ATTR).map(([k, label]) => `${label}：${data?.[k] ?? 0}`)
  }

  getButton (user_id) {
    return segment.button([
      { text: 'dau', callback: '#QQBotdau', permission: user_id },
      { text: 'daupro', callback: '#QQBotdaupro', permission: user_id }
    ], [
      { text: '调用统计', callback: '#QQBot调用统计', permission: user_id },
      { text: '用户统计', callback: '#QQBot用户统计', permission: user_id }
    ])
  }

  readMonth (yearMonth) {
    const file = join(process.cwd(), 'data', 'QQBotDAU', this.self_id, `${yearMonth}.json`)
    try { return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [] } catch { return [] }
  }

  async getDauStatsMsg (e, pro) {
    const yearMonth = moment(this.today).format('YYYY-MM')
    const yesterday = this.readMonth(moment(this.today).subtract(1, 'd').format('YYYY-MM'))
      .find(v => moment(v.time).isSame(moment(this.today).subtract(1, 'd')))
    const recent30 = [yearMonth, moment(yearMonth).subtract(1, 'm').format('YYYY-MM')]
      .flatMap(m => [...this.readMonth(m)].reverse()).slice(0, 30)
    const avg = emptyStats()
    for (const k of Object.keys(ATTR)) avg[k] = Math.floor(_.meanBy(recent30, k) || 0)
    const avgLabel = recent30.length ? `最近${cnNum(recent30.length)}天平均` : '最近0天平均'

    const lines = [this.today, ...this.toDauMsg(await this.getStats()), '']
    if (yesterday) lines.push(yesterday.time, ...this.toDauMsg(yesterday), '')
    lines.push(avgLabel, ...this.toDauMsg(avg))
    if (!pro) return [lines.join('\n'), this.getButton(e.user_id)]

    const dir = join(process.cwd(), 'data', 'QQBotDAU', this.self_id)
    if (!fs.existsSync(dir) || !fs.readdirSync(dir).length) return false
    const monthFiles = fs.readdirSync(dir).map(f => f.replace('.json', ''))
    const flat = Object.values(_.fromPairs(monthFiles.map(m => [m, this.readMonth(m)]))).flat().slice(-30)
    avg.days = recent30.length ? cnNum(recent30.length) : 0
    const resPath = join(pluginPath, 'resources')
    const bot = Bot[this.self_id] || {}
    const img = await puppeteer.screenshot('DAU', {
      ...await this.callStat(Object.entries(this.call_stats || {}).sort((a, b) => b[1] - a[1]), true),
      daus: JSON.stringify(this.monthlyDau(flat)),
      totalDAU: avg,
      yesterdayDau: yesterday || {},
      todayDAU: await this.getStats(),
      monthly: this.monthlyDau(flat).time,
      groupNum: this.all_group?.total || e.bot.gl.size,
      userNum: this.all_user?.total || e.bot.fl.size,
      nickname: bot.nickname,
      avatar: bot.avatar,
      tplFile: join(resPath, 'html/DAU/DAU.html'),
      pluResPath: `${resPath}/`,
      _res_Path: `${process.cwd()}/plugins/genshin/resources/`
    })
    return img ? [img, this.getButton(e.user_id)] : false
  }

  getCallStatsMsg (e) {
    const arr = Object.entries(this.call_stats || {}).sort((a, b) => b[1] - a[1]).slice(0, 10)
    const lines = [this.today, '数据可能不准确,请自行识别', ...arr.map(([k, v], i) => `${i + 1}: ${k}\t\t${v}次`)]
    return [lines.join('\n'), this.getButton(e.user_id)]
  }

  async callStat (arr, isall = false) {
    const total = arr.reduce((sum, [, v]) => sum + (typeof v === 'number' ? v : 0), 0) || 1
    const group = []
    let sum = 0
    for (const [name, num] of arr.slice(0, 10)) {
      const percent = Math.round(num / total * 100)
      if (percent < 1) continue
      group.push({ name, num, percent: `${percent}%` })
      sum += num
    }
    if (sum !== total && total !== 1) group.push({ name: '其他', num: total - sum, percent: `${((total - sum) / total * 100).toFixed(0)}%` })
    group.sort((a, b) => b.num - a.num)
    group.forEach((g, i) => { g.color = COLORS[i % COLORS.length] })
    const data = { group, color: JSON.stringify(group.map(g => g.color)), group_by: JSON.stringify(group) }
    if (isall) return data
    const resPath = join(pluginPath, 'resources')
    return puppeteer.screenshot('DAU', {
      ...data,
      tplFile: join(resPath, 'html/Stat/Stat.html'),
      pluResPath: `${resPath}/`,
      _res_Path: `${process.cwd()}/plugins/genshin/resources/`
    })
  }

  async getUserStatsMsg (e) {
    let userCount, groupCount, yestCount, sameCount
    if (this.dauDB === 'level') {
      userCount = this.all_user.total
      groupCount = this.all_group.total
      yestCount = _.size(this.yestoday_user_data.user)
      sameCount = _.intersection(_.keys(this.today_user_data.user), _.keys(this.yestoday_user_data.user)).length
    } else {
      userCount = e.bot.fl.size
      groupCount = e.bot.gl.size
      const lists = []
      for (let i = 0; i < 2; i++) {
        const day = moment().subtract(i, 'd').format('YYYY:MM:DD')
        const reg = new RegExp(`Yz:count:receive:msg:user:${this.self_id}:(.+):${day}`)
        lists.push((await this.scan(`Yz:count:receive:msg:user:${this.self_id}:*:${day}`)).map(k => reg.exec(k)?.[1]).filter(Boolean))
      }
      yestCount = lists[1].length
      sameCount = _.intersection(lists[0], lists[1]).length
    }
    const text = [
      '总计数据:', `总用户量: ${userCount}`, `总群聊量: ${groupCount}`, '',
      '新增数据:', `新增用户: ${this.user_increase.length}`, `新增群数: ${_.size(this.group_increase)}`, `减少群数: ${_.size(this.group_decrease)}`, '',
      '相较昨日:', `相同用户: ${sameCount}`, `减少用户: ${yestCount - sameCount}`
    ].join('\r')
    return [text, this.getButton(e.user_id)]
  }

  setScheduleJob () {
    return schedule.scheduleJob('0 0 0 * * ?', async () => {
      const yesMonth = moment().subtract(1, 'd').format('YYYY-MM')
      this.today = getTime()
      this.yesterday = getTime(-1)
      const dir = join(process.cwd(), 'data', 'QQBotDAU', this.self_id)
      try {
        const data = { ...(await this.getStats(this.yesterday)), time: this.yesterday }
        await this.initData()
        fs.mkdirSync(dir, { recursive: true })
        const file = join(dir, `${yesMonth}.json`)
        const list = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : []
        list.push(data)
        fs.writeFileSync(file, JSON.stringify(list, null, '\t'), 'utf8')
      } catch (err) {
        logger.error(`[QQBot] 定时归档 DAU 失败 ${this.self_id}:`, err)
      }
    })
  }

  monthlyDau (list) {
    const conv = (keys, day, prefix = '') => keys.map(k => ({ time: day.time, [`${prefix}name`]: ATTR[`${k}_count`], [`${prefix}count`]: day[`${k}_count`] }))
    const coldata = list.map(day => conv(['user', 'group'], day)).flat()
    const linedata = list.map(day => conv(['receive_msg', 'send_msg'], day, 'line')).flat()
    return { coldata: [[], coldata], linedata: [linedata, []], time: list.length ? `${list[0].time.slice(5)} - ${list[list.length - 1].time.slice(5)}` : '' }
  }

  async initData () {
    const db = this.db || { get: () => null }
    if (this.dauDB === 'level') {
      this.today_user_data = await db.get(`user_group_stats:${this.today}`) || { user: {}, group: {} }
      this.yestoday_user_data = await db.get(`user_group_stats:${this.yesterday}`) || { user: {}, group: {} }
      this.stats = (await db.get(`dau_stats:${this.today}`)) || emptyStats()
      this.all_user = (await db.get('all_user')) || { total: 0 }
      this.all_group = (await db.get('all_group')) || { total: 0 }
      this.all_group_member = (await db.get('all_group_member')) || {}
      this.user_increase = await db.get(`user_increase:${this.today}`) || []
    } else {
      this.today_user_data ||= { user: {}, group: {} }
      this.yestoday_user_data ||= { user: {}, group: {} }
      this.stats ||= emptyStats()
      this.all_user ||= { total: 0 }
      this.all_group ||= { total: 0 }
      this.all_group_member ||= {}
      this.user_increase ||= []
    }
    this.group_increase = await db.get(`group_increase:${this.today}`) || {}
    this.group_decrease = await db.get(`group_decrease:${this.today}`) || {}
    this.call_stats = await db.get(`call_stats:${this.today}`) || {}
    this.message_id_cache = {}
  }

  async setDau (type, data) {
    if (!this.dauDB) return
    const user_id = data.user_id?.replace?.(`${this.self_id}${this.sep}`, '')
    const group_id = data.group_id?.replace?.(`${this.self_id}${this.sep}`, '')
    if (type === 'send_msg') {
      if (this.dauDB === 'redis') this.db.set('send_msg_count')
      else this.stats.send_msg_count++
      await this.setLogFnc(user_id, group_id, data.logFnc, data.message_id)
    } else if (type === 'receive_msg') {
      if (this.dauDB === 'redis') this.db.set('receive_msg_count')
      else { this.stats.receive_msg_count++; await this.setUserOrGroupStats(user_id, group_id) }
    } else if (type === 'group_decrease') {
      if (this.dauDB === 'level') await this.deleteNotExistGroup([group_id])
      else {
        this.group_decrease[group_id] = (this.group_decrease[group_id] || 0) + 1
        await this.setDB('group_decrease', this.group_decrease, 2)
      }
    } else if (type === 'group_increase') {
      if (this.dauDB === 'level') {
        if (!this.group_increase[group_id]) this.stats.group_increase_count++
        this.group_increase[group_id] = (this.group_increase[group_id] || 0) + 1
      } else {
        this.group_increase[group_id] = (this.group_increase[group_id] || 0) + 1
      }
      await this.setDB('group_increase', this.group_increase, 2)
    }
    if (this.dauDB === 'level') await this.setDB('dau_stats', this.stats)
  }

  async setLogFnc (user_id, group_id, logFnc, message_id) {
    if (!logFnc) return
    const reg = /\[.*?\[(.*?\))\]/
    if (reg.test(logFnc)) logFnc = `[${logFnc.match(reg)[1]}]`
    if (this.message_id_cache[message_id]) return
    this.call_stats[logFnc] = (this.call_stats[logFnc] || 0) + 1
    await this.setDB('call_stats', this.call_stats, 2)
    this.message_id_cache[message_id] = setTimeout(() => { delete this.message_id_cache[message_id] }, 300000)
    if (this.dauDB !== 'level') return
    if (group_id) bump(this.all_group, group_id, 'send_msg_count', logFnc)
    if (user_id) bump(this.all_user, user_id, 'send_msg_count', logFnc)
    if (group_id && user_id) {
      this.all_group_member[group_id] ||= { total: 0 }
      bump(this.all_group_member[group_id], user_id, 'send_msg_count', logFnc)
      await this.setDB('all_group_member', this.all_group_member, 0)
    }
    if (group_id) await this.setDB('all_group', this.all_group, 0)
    if (user_id) await this.setDB('all_user', this.all_user, 0)
  }

  async setUserOrGroupStats (user_id, group_id) {
    if (user_id) {
      if (!this.today_user_data.user[user_id]) { this.today_user_data.user[user_id] = 0; this.stats.user_count++ }
      this.today_user_data.user[user_id]++
      if (!this.all_user[user_id]) { this.user_increase.push(user_id); this.setDB('user_increase', this.user_increase, 1) }
      bump(this.all_user, user_id, 'receive_msg_count')
      await this.setDB('all_user', this.all_user, 0)
    }
    if (group_id) {
      if (!this.today_user_data.group[group_id]) { this.today_user_data.group[group_id] = 0; this.stats.group_count++ }
      this.today_user_data.group[group_id]++
      bump(this.all_group, group_id, 'receive_msg_count')
      await this.setDB('all_group', this.all_group, 0)
    }
    if (user_id && group_id) {
      this.all_group_member[group_id] ||= { total: 0 }
      bump(this.all_group_member[group_id], user_id, 'receive_msg_count')
      await this.setDB('all_group_member', this.all_group_member, 0)
    }
    await this.setDB('user_group_stats', this.today_user_data, 2)
  }

  async deleteNotExistGroup (groupIdList) {
    if (this.dauDB !== 'level') return
    for (const id of groupIdList) {
      if (!this.all_group[id]) continue
      delete this.all_group[id]
      this.all_group.total--
      delete this.all_group_member[id]
    }
    await this.setDB('all_group', this.all_group, 0)
    await this.setDB('all_group_member', this.all_group_member, 0)
  }

  async getDB (key, date = this.today) { return this.db.get(`${key}${date ? `:${date}` : ''}`) }

  async setDB (key, data, days = 1, date = this.today) {
    return this.db.set(`${key}${days ? `:${date}` : ''}`, data, days)
  }
}

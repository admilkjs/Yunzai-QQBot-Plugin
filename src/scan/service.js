// 状态机参考自 tencent-connect/dsh-qqbot 的 src/setup/binding-service.ts
// 移植为纯 JS，生命周期 AbortSignal + 手动刷新 AbortSignal 双层控制，协议通过 connect 注入
import { startQrConnect } from './protocol.js'
import { combineSignals } from './protocol.js'

/**
 * QrPresenter 约定：
 * { id: string, printQrToConsole: boolean, onQrDisplayed(url: string): void, onQrExpired?(): void }
 */
export class BindingService {
  constructor (options = {}) {
    this.phase = { kind: 'idle' }
    this.listeners = new Set()
    this.presenters = []
    this.connectFn = options.connect || startQrConnect
    this.renderQrFn = options.renderQr || null
    this.source = options.source || 'Yunzai-QQBot-Plugin'
    this.logger = options.logger || logger

    this.lifetime = new AbortController()
    this.refreshCtl = null
    this.runId = 0
    this.startPromise = null
    this.disposed = false
    this.disposeReason = ''

    if (options.timeoutMs > 0) {
      this.timer = setTimeout(() => this.dispose('扫码超时，任务已自动结束'), options.timeoutMs)
      this.timer.unref?.()
    }
  }

  get currentPhase () { return this.phase }

  subscribe (listener) {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  attach (presenter) {
    this.presenters.push(presenter)
  }

  wireState () {
    switch (this.phase.kind) {
      case 'idle': return { phase: 'starting' }
      case 'waiting': return { phase: 'waiting', url: this.phase.url, issuedAt: this.phase.issuedAt }
      case 'saving': return { phase: 'saving' }
      case 'failed': return { phase: 'failed', reason: this.phase.reason }
      default: return { phase: 'starting' }
    }
  }

  start () {
    if (this.startPromise === null) {
      this.startPromise = this.run().finally(() => {
        this.refreshCtl = null
        if (this.timer) { clearTimeout(this.timer); this.timer = null }
      })
    }
    return this.startPromise
  }

  refresh () {
    if (this.disposed || this.startPromise === null || this.phase.kind === 'saving') return
    this.setPhase({ kind: 'idle' })
    this.refreshCtl?.abort()
  }

  dispose (reason = '已手动取消') {
    if (this.disposed) return
    this.disposed = true
    this.disposeReason = reason
    if (this.timer) { clearTimeout(this.timer); this.timer = null }
    this.refreshCtl?.abort()
    this.lifetime.abort()
  }

  async run () {
    while (!this.disposed) {
      const generation = ++this.runId
      let credentials = null
      try {
        credentials = await this.connectOnce(generation)
      } catch (err) {
        if (this.disposed) return null
        const reason = err instanceof Error ? err.message : String(err)
        this.runId += 1
        this.setPhase({ kind: 'failed', reason })
        this.logger.error(`[QQBot] 扫码绑定失败: ${reason}`)
        this.dispose(`扫码失败：${reason}`)
        return null
      }
      if (this.disposed) return null
      if (credentials !== null) {
        this.setPhase({ kind: 'saving' })
        return credentials
      }
    }
    return null
  }

  connectOnce (generation) {
    return new Promise((resolve, reject) => {
      const refreshCtl = new AbortController()
      this.refreshCtl = refreshCtl
      const signal = combineSignals(this.lifetime.signal, refreshCtl.signal)
      const showConsoleQr = this.presenters.some(p => p.printQrToConsole)

      this.connectFn(
        {
          onSuccess: credentials => {
            const cred = credentials[0]
            if (!cred) { reject(new Error('扫码未返回有效凭据')); return }
            resolve({ appId: cred.appId, appSecret: cred.appSecret, userOpenid: cred.userOpenid })
          },
          onFailure: error => {
            if (this.lifetime.signal.aborted || refreshCtl.signal.aborted) {
              resolve(null)
              return
            }
            reject(error)
          },
          onQrDisplayed: url => { void this.handleQrDisplayed(generation, url) },
          onQrExpired: () => { this.handleQrExpired(generation) }
        },
        { displayQrCodeToConsole: showConsoleQr, signal, source: this.source }
      )
    })
  }

  async handleQrDisplayed (generation, url) {
    for (const presenter of this.presenters) {
      try { presenter.onQrDisplayed?.(url) } catch (err) { this.logger.warn?.(`[QQBot] 二维码呈现异常: ${err.message}`) }
    }

    let qrImage = null
    if (this.renderQrFn) {
      try { qrImage = await this.renderQrFn(url) } catch (err) {
        this.logger.warn(`[QQBot] 二维码图片渲染失败（将降级为链接）: ${err.message}`)
      }
    }
    if (generation !== this.runId || this.disposed) return
    this.setPhase({ kind: 'waiting', url, qrImage, issuedAt: Date.now() })
  }

  handleQrExpired (generation) {
    if (generation !== this.runId) return
    for (const presenter of this.presenters) {
      try { presenter.onQrExpired?.() } catch (err) { this.logger.warn?.(`[QQBot] 二维码过期通知异常: ${err.message}`) }
    }
  }

  setPhase (phase) {
    this.phase = phase
    for (const listener of [...this.listeners]) {
      try { listener(phase) } catch (err) { this.logger.warn?.(`[QQBot] 扫码状态监听异常: ${err.message}`) }
    }
  }
}

import fs from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const pluginPath = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

const LINE_FIELD_JS = fs.readFileSync(join(pluginPath, 'resources/script/line-field.js'), 'utf8')

export const QR_PAGE_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>QQBot 扫码添加机器人 — 量化线场</title>
<style>
:root {
  --color-paper: #fafaf8;
  --color-ink: #202220;
  --color-pale-card: #eeeeeb;
  --color-electric-blue: #2152e7;
  --color-detection-blue: #267dff;
  --color-signal-red: #ec353e;
  --color-night-field: #111212;
  --color-border: #d9dbd5;
  --color-muted: #686b64;
  --font-serif: 'Instrument Serif', Georgia, 'Songti SC', 'AR PL UMing CN', serif;
  --font-sans: 'Inter', system-ui, -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif;
  --font-mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, 'Cascadia Mono', monospace;
  --radius-cards: 17px;
  --radius-buttons: 999px;
  --radius-inputs: 12px;
}
* { box-sizing: border-box; margin: 0; padding: 0; }
html { background: var(--color-paper); color: var(--color-ink); }
body {
  background: var(--color-paper);
  font-family: var(--font-sans);
  font-size: 14px;
  line-height: 1.6;
  -webkit-font-smoothing: antialiased;
  padding: 0 24px;
}
a { color: var(--color-ink); text-underline-offset: 4px; text-decoration-thickness: 1px; transition: color 150ms; }
a:hover { color: var(--color-ink); text-decoration-color: var(--color-detection-blue); }
a:focus-visible, button:focus-visible, input:focus-visible { outline: 2px solid var(--color-detection-blue); outline-offset: 4px; }

.nav {
  max-width: 1280px;
  margin: 0 auto;
  border-bottom: 1px solid var(--color-border);
  padding: 20px 24px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.wordmark { font-family: var(--font-serif); font-size: 24px; line-height: 1.1; letter-spacing: -0.02em; font-weight: 400; }
.nav-right { display: flex; align-items: center; gap: 24px; font-size: 14px; }
.nav-tag { font-family: var(--font-mono); font-size: 11px; letter-spacing: 0.04em; color: var(--color-muted); }

.main { max-width: 1280px; margin: 0 auto; padding: 48px 24px 64px; }
.intro { margin-bottom: 48px; max-width: 720px; }
.eyebrow { font-size: 12px; font-weight: 500; letter-spacing: 0.08em; text-transform: uppercase; color: var(--color-muted); }
.display { font-family: var(--font-serif); font-weight: 400; font-size: 48px; line-height: 1.05; letter-spacing: -0.02em; margin: 12px 0 16px; }
.lead { font-size: 14px; line-height: 1.6; color: var(--color-muted); }

.grid { display: grid; grid-template-columns: 0.94fr 1.06fr; gap: 24px; align-items: stretch; }

.line-field-card {
  position: relative;
  border-radius: var(--radius-cards);
  background: var(--color-electric-blue);
  color: var(--color-paper);
  padding: 28px;
  min-height: 460px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  transition: box-shadow 150ms ease;
}
.line-field-card:hover { box-shadow: 0 12px 32px rgba(32,34,32,0.08); }
.line-field-card canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.field-layer { position: relative; z-index: 1; pointer-events: none; display: flex; flex-direction: column; justify-content: space-between; height: 100%; min-height: 404px; }
.field-top { display: flex; justify-content: space-between; align-items: baseline; font-size: 12px; font-weight: 500; letter-spacing: 0.08em; text-transform: uppercase; }
.mono { font-family: var(--font-mono); font-size: 11px; letter-spacing: 0.04em; font-weight: 400; }
.field-bottom .serif-title { font-family: var(--font-serif); font-size: 32px; font-weight: 400; line-height: 1.1; letter-spacing: -0.02em; margin-bottom: 16px; }
.steps { list-style: none; display: flex; flex-direction: column; gap: 8px; font-size: 13px; line-height: 1.4; }
.steps li { display: flex; align-items: baseline; gap: 12px; }
.steps .idx { font-family: var(--font-mono); font-size: 11px; letter-spacing: 0.04em; opacity: 0.85; }

.panel-card {
  background: var(--color-pale-card);
  border-radius: var(--radius-cards);
  padding: 28px;
  min-height: 460px;
  display: flex;
  flex-direction: column;
}
.panel-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.panel-card h2 { font-family: var(--font-serif); font-weight: 400; font-size: 32px; line-height: 1.1; letter-spacing: -0.02em; margin: 8px 0 16px; }

.status-row { display: flex; align-items: center; gap: 12px; margin-bottom: 20px; }
.pill {
  display: inline-flex; align-items: center; border-radius: var(--radius-buttons);
  border: 1px solid var(--color-border); background: transparent;
  padding: 5px 12px; font-size: 12px; line-height: 1.4; font-weight: 500; color: var(--color-ink);
}
.pill.ok { border-color: var(--color-electric-blue); color: var(--color-electric-blue); }
.pill.err { border-color: var(--color-signal-red); color: var(--color-signal-red); }

.qr-stage {
  align-self: center;
  width: 240px; height: 240px;
  background: var(--color-paper);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-inputs);
  padding: 10px;
  position: relative;
  display: flex; align-items: center; justify-content: center;
  margin-bottom: 20px;
}
.qr-stage img { width: 100%; height: 100%; display: block; border-radius: 4px; }
.qr-note { font-family: var(--font-mono); font-size: 12px; color: var(--color-muted); text-align: center; line-height: 1.6; }
.qr-overlay {
  position: absolute; inset: 0; border-radius: var(--radius-inputs);
  background: rgba(250,250,248,0.93);
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px;
  font-family: var(--font-mono); font-size: 11px; letter-spacing: 0.04em; color: var(--color-ink); text-align: center; padding: 12px;
}
.qr-emblem { font-family: var(--font-serif); font-size: 32px; font-weight: 400; line-height: 1.1; color: var(--color-ink); text-align: center; }
.qr-emblem small { display: block; font-family: var(--font-mono); font-size: 11px; letter-spacing: 0.04em; color: var(--color-muted); margin-top: 10px; }
.qr-emblem.err { color: var(--color-signal-red); }

.time-track { height: 2px; background: var(--color-border); margin-bottom: 20px; overflow: hidden; }
.time-fill { height: 100%; width: 100%; background: var(--color-electric-blue); transition: width 900ms linear; }
.time-fill.err { background: var(--color-signal-red); }

.param { margin-bottom: 16px; }
.param label { display: flex; justify-content: space-between; align-items: baseline; font-size: 14px; line-height: 1.4; margin-bottom: 8px; color: var(--color-ink); }
.param input {
  width: 100%; background: var(--color-paper); border: 1px solid var(--color-border);
  border-radius: var(--radius-inputs); padding: 12px 16px; font-family: var(--font-sans);
  font-size: 13px; line-height: 1.4; color: var(--color-ink);
}
.param input.mono-val { font-family: var(--font-mono); font-size: 12px; letter-spacing: 0.04em; }
.param input:focus { outline: 2px solid var(--color-detection-blue); outline-offset: 2px; }
.param input.error { border-color: var(--color-signal-red); }
.param input.mono-val::selection { background: #e4e7de; }

.actions { display: flex; flex-wrap: wrap; gap: 16px; margin-top: auto; padding-top: 8px; }
.source-btn {
  background: transparent; border: 1px solid var(--color-border); border-radius: var(--radius-buttons);
  padding: 10px 20px; font-family: var(--font-sans); font-size: 14px; line-height: 1.4; color: var(--color-ink);
  cursor: pointer; transition: border-color 150ms ease;
}
.source-btn:hover { border-color: var(--color-detection-blue); }
.source-btn:focus-visible { outline: 2px solid var(--color-detection-blue); outline-offset: 4px; }
.source-btn:disabled { opacity: 0.42; cursor: not-allowed; }

.footnote {
  margin-top: 48px; border-top: 1px solid var(--color-border); padding: 24px 0 0;
  display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 16px;
  font-size: 12px; color: var(--color-muted);
}
.spec-strip { display: flex; align-items: center; gap: 16px; }
.bars { display: inline-flex; align-items: center; gap: 5px; height: 16px; }
.bars i { display: block; height: 14px; background: var(--color-ink); }
.b1 { width: 1px; } .b2 { width: 2px; } .b3 { width: 3px; } .b4 { width: 4px; }
.mono-inline { font-family: var(--font-mono); font-size: 11px; letter-spacing: 0.04em; }

@media (max-width: 880px) {
  .grid { grid-template-columns: 1fr; }
  .panel-card { order: -1; }
  .line-field-card { min-height: 340px; }
  .field-layer { min-height: 284px; }
  .display { font-size: 32px; }
  .nav { padding: 16px 0; }
  .main { padding: 32px 0 48px; }
  .intro { margin-bottom: 32px; }
  .footnote { margin-top: 32px; }
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { transition: none !important; animation: none !important; }
}
</style>
</head>
<body>
  <header class="nav">
    <div class="wordmark">QQBot 绑定台</div>
    <nav class="nav-right">
      <span class="nav-tag">L / 04 WIDTHS</span>
      <a href="https://q.qq.com" target="_blank" rel="noopener">开放平台</a>
      <a href="#annotation">注释</a>
    </nav>
  </header>

  <main class="main">
    <section class="intro">
      <div class="eyebrow">QQ Official Bot · OAuth Bind</div>
      <h1 class="display">把授权收敛成一次扫码。</h1>
      <p class="lead">使用手机 QQ 扫描二维码确认绑定，AppID 与 AppSecret 将自动写入服务器本地配置并尝试连接上线。本页面每秒同步状态，二维码过期自动刷新。</p>
    </section>

    <section class="grid">
      <div class="line-field-card" id="fieldCard">
        <canvas id="lineFieldCanvas" aria-hidden="true"></canvas>
        <div class="field-layer">
          <div class="field-top">
            <span>Line Field · 01</span>
            <span class="mono">1 / 2 / 3 / 4 PX</span>
          </div>
          <div class="field-bottom">
            <div class="serif-title">四档线宽，一条路径。</div>
            <ul class="steps">
              <li><span class="idx">01</span><span>手机 QQ 扫描右侧二维码</span></li>
              <li><span class="idx">02</span><span>确认授权，凭据本地落盘</span></li>
              <li><span class="idx">03</span><span>自动拼接参数并连接上线</span></li>
            </ul>
          </div>
        </div>
      </div>

      <div class="panel-card">
        <div class="panel-head">
          <span class="eyebrow">Scan · Parameter Input</span>
          <span class="mono" id="keyCoord" style="color:var(--color-muted)">KEY —</span>
        </div>
        <h2>扫码确认绑定</h2>

        <div class="status-row">
          <span class="pill" id="statusBadge">初始化中</span>
          <span class="mono" id="remainMono" style="color:var(--color-muted)">--:--</span>
        </div>

        <div class="qr-stage" id="qrStage">
          <div class="qr-note">LOADING<br>生成二维码中</div>
        </div>
        <div class="time-track"><div class="time-fill" id="timeBar"></div></div>

        <div class="param">
          <label for="statusInput">任务状态</label>
          <input id="statusInput" type="text" readonly value="正在准备扫码会话…">
        </div>

        <div class="param">
          <label for="paramInput">
            <span>会话参数 · 本地保存</span>
            <a href="#" id="authLink" target="_blank" rel="noopener" style="font-size:12px">打开授权链接</a>
          </label>
          <input id="paramInput" class="mono-val" type="text" readonly value="WIDTH 1/2/3/4 · 0600 · LOCAL YAML">
        </div>

        <div class="actions">
          <button class="source-btn" id="btnNew" type="button">生成新二维码</button>
          <button class="source-btn" id="btnRefresh" type="button">刷新二维码</button>
          <button class="source-btn" id="btnCancel" type="button">取消任务</button>
        </div>
      </div>
    </section>

    <footer class="footnote" id="annotation">
      <div>凭据只写入 <span class="mono-inline">config/QQBot.yaml</span>（权限 <span class="mono-inline">0600</span>），不在页面展示 AppSecret；过期会话 5 分钟自动结束，也可在聊天发送 <span class="mono-inline">#QQBot取消扫码</span>。</div>
      <div class="spec-strip">
        <span class="bars" aria-hidden="true"><i class="b1"></i><i class="b2"></i><i class="b3"></i><i class="b4"></i></span>
        <span class="mono-inline">1px / 2px / 3px / 4px</span>
        <span>量化线场 · 不允许连续线宽</span>
      </div>
    </footer>
  </main>

<script>${LINE_FIELD_JS}</script>
<script>
(function () {
  const apiBase = location.pathname.replace(/\\/+$/, '') + '/api'
  const params = new URLSearchParams(location.search)
  let key = params.get('key') || ''
  let lastQr = ''
  let lastState = null
  let busy = false
  let polling = false
  let qrImgEl = null

  const $ = id => document.getElementById(id)
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]))

  async function post(path, body) {
    const res = await fetch(apiBase + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {})
    })
    return res.json()
  }

  function setKey(k) {
    key = k
    const short = String(k).slice(0, 8).toUpperCase()
    $('keyCoord').textContent = 'KEY · ' + short
    const url = new URL(location.href)
    url.searchParams.set('key', k)
    history.replaceState(null, '', url.toString())
  }

  function setPill(text, cls) {
    const pill = $('statusBadge')
    pill.textContent = text
    pill.className = 'pill' + (cls ? ' ' + cls : '')
  }

  function showOverlay(text) {
    if (!qrImgEl) {
      $('qrStage').innerHTML = '<div class="qr-note">' + esc(text) + '</div>'
      qrImgEl = null
      return
    }
    let ov = $('qrOverlay')
    if (!ov) {
      ov = document.createElement('div')
      ov.id = 'qrOverlay'
      ov.className = 'qr-overlay'
      $('qrStage').appendChild(ov)
    }
    ov.textContent = text
  }

  function renderEmblem(title, sub, isErr) {
    $('qrStage').innerHTML = '<div class="qr-emblem' + (isErr ? ' err' : '') + '">' + esc(title) + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</div>'
    qrImgEl = null
  }

  function applyState(data) {
    if (!data) return
    if (data.key) setKey(data.key)
    if (data.state && typeof data.state === 'object') data = data.state
    lastState = data
    data._at = Date.now()
    const phase = data.phase
    const statusInput = $('statusInput')
    const paramInput = $('paramInput')
    let isErr = false

    $('authLink').style.display = phase === 'waiting' && data.url ? '' : 'none'
    if (data.url) $('authLink').href = data.url

    if (phase === 'waiting' && data.qrDataUrl) {
      setPill('等待手机 QQ 扫码', '')
      if (!qrImgEl || !document.contains(qrImgEl)) {
        $('qrStage').innerHTML = '<img id="qrImg" alt="QQBot 扫码二维码">'
        qrImgEl = $('qrImg')
        lastQr = ''
      }
      $('qrOverlay')?.remove()
      if (lastQr !== data.qrDataUrl) { lastQr = data.qrDataUrl; qrImgEl.src = data.qrDataUrl }
      statusInput.value = '二维码已就绪，请用手机 QQ 扫码确认'
    } else if (phase === 'starting') {
      setPill('二维码生成 / 刷新中', '')
      showOverlay('REFRESHING · 刷新中')
      statusInput.value = '正在请求新的二维码任务…'
    } else if (phase === 'saving') {
      setPill('扫码成功 · 保存上线中', '')
      if (qrImgEl) { $('qrStage').innerHTML = '<div class="qr-note">AUTHORIZED<br>凭据已确认，正在连接…</div>'; qrImgEl = null }
      statusInput.value = '授权成功，正在写入配置并连接机器人…'
    } else if (phase === 'done' || phase === 'saved') {
      const r = data.result
      setPill(phase === 'done' ? '绑定成功 · 已上线' : '凭据已保存', 'ok')
      renderEmblem(phase === 'done' ? '已上线' : '已保存', r ? 'APPID · ' + r.appId : '', false)
      statusInput.value = data.reason || '扫码绑定完成'
      if (r) paramInput.value = 'BOT ' + r.botId + ' · APPID ' + r.appId + ' · YAML OK'
    } else if (phase === 'failed' || phase === 'timeout' || phase === 'cancelled') {
      isErr = phase === 'failed' || phase === 'timeout'
      setPill(phase === 'cancelled' ? '已取消' : (phase === 'timeout' ? '已超时结束' : '绑定失败'), isErr ? 'err' : '')
      renderEmblem(phase === 'cancelled' ? '已取消' : '未完成', '可点击下方按钮重试', isErr)
      statusInput.value = data.reason || '任务已结束'
    } else if (phase === 'not_found') {
      setPill('会话不存在', 'err')
      statusInput.value = '会话已清理，请重新生成二维码'
      isErr = true
    }

    statusInput.classList.toggle('error', isErr)
    timeRender(data, isErr)
    updateButtons()
  }

  function timeRender(data, isErr) {
    const now = Date.now()
    const baseNow = (data.serverNow || now) + (data._at ? (now - data._at) : 0)
    const total = Math.max(1000, (data.expiresAt || now + 1) - (data.startedAt || now))
    const remainMs = Math.max(0, (data.expiresAt || now) - baseNow)
    const active = data.phase === 'starting' || data.phase === 'waiting' || data.phase === 'saving'
    const left = Math.ceil(remainMs / 1000)
    const mm = String(Math.floor(left / 60)).padStart(2, '0')
    const ss = String(left % 60).padStart(2, '0')
    $('remainMono').textContent = active ? mm + ':' + ss : '00:00'
    $('timeBar').style.width = (active ? Math.max(0, Math.min(100, remainMs / total * 100)) : 0) + '%'
    $('timeBar').classList.toggle('err', !!isErr)
    $('paramInput').value = (data.phase === 'done' || data.phase === 'saved') && $('paramInput').value.startsWith('BOT')
      ? $('paramInput').value
      : 'REMAIN ' + mm + ':' + ss + ' · WIDTH 1/2/3/4 · 0600'
  }

  function updateButtons() {
    const active = lastState && (lastState.phase === 'starting' || lastState.phase === 'waiting' || lastState.phase === 'saving')
    $('btnRefresh').disabled = !active
    $('btnCancel').disabled = !active
  }

  async function poll() {
    if (!key || polling) return
    polling = true
    try {
      const res = await fetch(apiBase + '/state?key=' + encodeURIComponent(key))
      applyState(await res.json())
    } catch (e) {
      $('statusInput').value = '与服务器连接中断，正在重试…'
    } finally {
      polling = false
    }
  }

  async function startNew(force) {
    if (busy) return
    busy = true
    $('btnNew').disabled = true
    try {
      const data = await post('/start', { force: !!force })
      if (data.key) {
        lastQr = ''
        qrImgEl = null
        setKey(data.key)
        applyState(data.state || data)
      }
    } catch (e) {
      setPill('生成失败', 'err')
      $('statusInput').value = '生成二维码失败，请重试'
      $('statusInput').classList.add('error')
    } finally {
      busy = false
      updateButtons()
    }
  }

  $('btnNew').onclick = () => startNew(true)
  $('btnRefresh').onclick = async () => {
    if (!key) return
    $('btnRefresh').disabled = true
    try { await post('/refresh', { key }); lastQr = ''; await poll() } finally { $('btnRefresh').disabled = false }
  }
  $('btnCancel').onclick = async () => {
    if (!key) return
    try { await post('/cancel', { key }); await poll() } catch (e) {}
  }

  window.LineField.mount(document.getElementById('lineFieldCanvas'), {
    background: '#2152e7',
    color: '#fafaf8',
    cols: 46,
    opacity: 0.6,
    text: 'QQ'
  })

  ;(async function init() {
    if (key) { $('keyCoord').textContent = 'KEY · ' + key.slice(0, 8).toUpperCase(); await poll() }
    if (!lastState || lastState.phase === 'not_found') await startNew(false)
    setInterval(poll, 1000)
    setInterval(() => { if (lastState) timeRender(lastState, $('statusInput').classList.contains('error')) }, 1000)
  })()
})()
</script>
</body>
</html>`

/* 量化线场引擎：亮度采样 -> 四档线宽（1px / 2px / 3px / 4px）竖线，无连续渐变线宽 */
(function (global) {
  const WIDTHS = [1, 2, 3, 4]
  const THRESHOLDS = [0.14, 0.38, 0.66]

  function sampleGrid (cols, rows, drawMark) {
    const off = document.createElement('canvas')
    off.width = cols
    off.height = rows
    const ctx = off.getContext('2d', { willReadFrequently: true })
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, cols, rows)
    ctx.fillStyle = '#000000'
    drawMark(ctx, cols, rows)
    const data = ctx.getImageData(0, 0, cols, rows).data
    const grid = []
    for (let r = 0; r < rows; r++) {
      const row = []
      for (let c = 0; c < cols; c++) {
        const i = (r * cols + c) * 4
        const lum = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255
        const ink = 1 - lum
        let q = 0
        if (ink >= THRESHOLDS[2]) q = 3
        else if (ink >= THRESHOLDS[1]) q = 2
        else if (ink >= THRESHOLDS[0]) q = 1
        row.push(WIDTHS[q])
      }
      grid.push(row)
    }
    return grid
  }

  function defaultMark (text) {
    return (ctx, w, h) => {
      ctx.save()
      const fontSize = Math.round(h * 0.62)
      ctx.font = `700 ${fontSize}px Georgia, "DejaVu Serif", serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const measured = ctx.measureText(text).width || 1
      const scaleX = Math.min(1.25, (w * 0.84) / measured)
      ctx.translate(w / 2, h / 2)
      ctx.scale(scaleX, 1)
      ctx.fillText(text, 0, 0)
      ctx.restore()
    }
  }

  function mount (canvas, options = {}) {
    if (!canvas || canvas.__lineFieldMounted) return null
    canvas.__lineFieldMounted = true
    const opts = {
      background: options.background || '#2152e7',
      color: options.color || '#fafaf8',
      cols: options.cols || 52,
      opacity: options.opacity ?? 0.9,
      speed: options.speed ?? 0.00032,
      text: options.text || 'QQ',
      drawMark: options.drawMark || null,
    }
    const ctx = canvas.getContext('2d')
    const reduceMq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const spring = { x: 0, v: 0 }
    let grid = null
    let w = 0
    let h = 0
    let rows = 0
    let rafId = 0
    let lastTs = 0
    let startTs = null

    function rebuild () {
      const rect = canvas.getBoundingClientRect()
      w = Math.max(1, Math.round(rect.width))
      h = Math.max(1, Math.round(rect.height))
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      rows = Math.max(12, Math.round(opts.cols * (h / w)))
      const draw = opts.drawMark || defaultMark(opts.text)
      grid = sampleGrid(opts.cols, rows, draw)
    }

    function drawFrame (now) {
      if (!grid) rebuild()
      if (startTs === null) startTs = now
      const t = now - startTs
      ctx.fillStyle = opts.background
      ctx.fillRect(0, 0, w, h)
      ctx.globalAlpha = opts.opacity
      ctx.fillStyle = opts.color

      const cellW = w / opts.cols
      const cellH = h / rows
      const phase = Math.sin(t * opts.speed) * 6
      const yPhase = Math.cos(t * opts.speed * 0.7) * 4
      const segH = Math.ceil(cellH) + 1

      for (let r = -1; r <= rows + 1; r++) {
        const gr = ((r % rows) + rows) % rows
        const y = Math.round(r * cellH + yPhase)
        for (let c = -1; c <= opts.cols + 1; c++) {
          const gc = ((c % opts.cols) + opts.cols) % opts.cols
          const lineW = grid[gr][gc]
          const x = Math.round(c * cellW + phase + spring.x + (cellW - lineW) / 2)
          ctx.fillRect(x, y, lineW, segH)
        }
      }
      ctx.globalAlpha = 1
    }

    function stepSpring (dtFactor) {
      const k = 0.055
      const damping = 0.13
      spring.v += (-k * spring.x - damping * spring.v) * dtFactor
      spring.x += spring.v * dtFactor
      if (spring.x > 8) { spring.x = 8; spring.v *= -0.3 }
      if (spring.x < -8) { spring.x = -8; spring.v *= -0.3 }
      if (Math.abs(spring.x) < 0.01 && Math.abs(spring.v) < 0.01) { spring.x = 0; spring.v = 0 }
    }

    function loop (ts) {
      if (reduceMq.matches) { rafId = 0; return }
      const dtFactor = lastTs ? Math.min(2.5, (ts - lastTs) / 16.67) : 1
      lastTs = ts
      stepSpring(dtFactor)
      if (!document.hidden) drawFrame(ts)
      rafId = requestAnimationFrame(loop)
    }

    function applyMotionPreference () {
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0 }
      spring.x = 0
      spring.v = 0
      lastTs = 0
      drawFrame(reduceMq.matches ? 0 : performance.now())
      if (!reduceMq.matches) rafId = requestAnimationFrame(loop)
    }

    function impulse (velocity) {
      if (reduceMq.matches) return
      spring.v += velocity
    }

    const card = canvas.closest('.line-field-card') || canvas.parentElement || canvas
    card.addEventListener('pointerenter', () => impulse(115))
    card.addEventListener('click', () => impulse(95))
    card.addEventListener('pointerleave', () => impulse(-65))

    const ro = window.ResizeObserver ? new window.ResizeObserver(() => {
      rebuild()
      drawFrame(performance.now())
    }) : null
    ro?.observe(canvas)

    if (reduceMq.addEventListener) reduceMq.addEventListener('change', applyMotionPreference)
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !reduceMq.matches && !rafId) rafId = requestAnimationFrame(loop)
    })

    rebuild()
    drawFrame(0)
    applyMotionPreference()

    return {
      redraw: () => drawFrame(performance.now()),
      impulse,
      destroy: () => {
        if (rafId) cancelAnimationFrame(rafId)
        ro?.disconnect()
      },
    }
  }

  global.LineField = { mount }
})(window)

/* global G2Plot */
(function (global) {
  const MONO = "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, 'Cascadia Mono', monospace"
  const SANS = "'Inter', system-ui, -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif"
  const SERIF = "'Instrument Serif', Georgia, 'Songti SC', 'AR PL UMing CN', serif"
  const FALLBACK_COLORS = ['#2152e7', '#202220', '#267dff', '#4d6fd6', '#8f9290', '#5d6f8f', '#b7bab2', '#2f3e5c', '#d0d3cb', '#505550']

  function showEmpty (el, text) {
    el.innerHTML = '<div class="empty">' + text + '</div>'
  }

  function renderDonut (id, data, colors, titleText) {
    const el = document.getElementById(id)
    if (!el) return 0
    const list = Array.isArray(data) ? data.filter(d => Number(d.num) > 0) : []
    if (!list.length || typeof G2Plot === 'undefined') {
      showEmpty(el, '暂无调用统计数据')
      return 0
    }

    const total = list.reduce((sum, d) => sum + Number(d.num), 0)
    const palette = Array.isArray(colors) && colors.length ? colors : FALLBACK_COLORS
    const pie = new G2Plot.Pie(id, {
      renderer: 'svg',
      animation: false,
      data: list,
      appendPadding: 8,
      angleField: 'num',
      colorField: 'name',
      radius: 0.96,
      innerRadius: 0.67,
      color: palette,
      pieStyle: {
        stroke: '#eeeeeb',
        lineWidth: 3,
        lineJoin: 'round'
      },
      label: false,
      legend: false,
      statistic: {
        title: {
          offsetY: -20,
          content: titleText || '总调用',
          style: { fontSize: 22, color: '#686b64', fontFamily: SERIF, fontWeight: 400 }
        },
        content: {
          offsetY: 22,
          content: String(total),
          style: { fontSize: 44, color: '#202220', fontWeight: 400, fontFamily: MONO }
        }
      }
    })
    pie.render()
    return total
  }

  function renderTrend (id, daus) {
    const el = document.getElementById(id)
    if (!el) return
    const coldata = (daus && daus.coldata) || []
    const linedata = (daus && daus.linedata) || []
    if (!coldata.length || typeof G2Plot === 'undefined') {
      showEmpty(el, '历史趋势数据积累中，明日归档后可查看趋势图')
      return
    }

    const axisLabel = { style: { fill: '#686b64', fontSize: 11, fontFamily: MONO } }
    const plot = new G2Plot.DualAxes(id, {
      renderer: 'svg',
      animation: false,
      data: [coldata, linedata],
      xField: 'time',
      yField: ['userCount', 'msgCount'],
      padding: [20, 52, 40, 52],
      appendPadding: [8, 8, 0, 0],
      meta: {
        time: {
          alias: '日期',
          formatter: v => String(v || '').slice(5)
        }
      },
      xAxis: {
        label: axisLabel,
        tickLine: null,
        line: { style: { stroke: '#cfd2cb', lineWidth: 1 } }
      },
      yAxis: {
        userCount: {
          min: 0,
          nice: true,
          label: axisLabel,
          grid: { line: { style: { stroke: '#e1e3dd', lineWidth: 1 } } }
        },
        msgCount: {
          min: 0,
          nice: true,
          label: axisLabel,
          grid: null
        }
      },
      legend: {
        position: 'top',
        itemName: { style: { fill: '#202220', fontSize: 12, fontFamily: SANS } },
        itemHeight: 24,
        itemSpacing: 24
      },
      geometryOptions: [
        {
          geometry: 'column',
          isGroup: true,
          seriesField: 'name',
          columnWidthRatio: 0.68,
          maxColumnWidth: 18,
          color: ['#2152e7', '#cfd2cb'],
          label: false
        },
        {
          geometry: 'line',
          seriesField: 'name',
          smooth: false,
          color: ['#267dff', '#202220'],
          lineStyle: { lineWidth: 1.5 },
          point: { size: 3, shape: 'circle' },
          label: false
        }
      ],
      theme: {
        styleSheet: { fontFamily: MONO }
      }
    })
    plot.render()
  }

  function initCharts () {
    const pieNode = document.getElementById('pieData')
    renderTrend('trendChart', JSON.parse(document.getElementById('trendData').getAttribute('data-json') || '{}'))
    renderDonut('pieChart', JSON.parse(pieNode.getAttribute('data-json') || '[]'), JSON.parse(pieNode.getAttribute('data-colors') || '[]'), '总调用')
  }

  function initStatCharts () {
    const pieNode = document.getElementById('pieData')
    const data = JSON.parse(pieNode.getAttribute('data-json') || '[]')
    const colors = JSON.parse(pieNode.getAttribute('data-colors') || '[]')
    const total = renderDonut('pieChart', data, colors, '总调用')
    if (document.getElementById('totalCalls')) document.getElementById('totalCalls').textContent = total
    if (document.getElementById('totalItems')) document.getElementById('totalItems').textContent = data.length
  }

  global.QBDashboard = { renderDonut, renderTrend, initCharts, initStatCharts }
})(window)

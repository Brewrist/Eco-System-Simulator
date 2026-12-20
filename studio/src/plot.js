import { roles, colors } from './data.js'

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
const count = (n) => Math.round(n).toLocaleString('en-US')

export function plot(canvas, history, hidden = new Set(), pointer = null) {
  const { width: w, height: h } = canvas.getBoundingClientRect()
  if (!w || !h || !history.length) return
  const ratio = window.devicePixelRatio || 1
  canvas.width = Math.round(w * ratio)
  canvas.height = Math.round(h * ratio)
  const pen = canvas.getContext('2d')
  pen.scale(ratio, ratio)
  const left = 46,
    top = 10,
    bottom = h - 26,
    right = w - 12
  const days = history.length - 1
  const x = (i) => left + ((right - left) * i) / Math.max(days, 1)
  let peak = 1
  for (const row of history)
    row.totals.forEach((n, g) => {
      if (!hidden.has(g)) peak = Math.max(peak, n)
    })
  const unit = 10 ** Math.floor(Math.log10(peak / 4))
  const ceiling = Math.ceil(peak / 4 / unit) * unit * 4
  const y = (v) => bottom - ((bottom - top) * v) / ceiling
  pen.font = '12px Segoe UI, sans-serif'
  const styles = getComputedStyle(document.documentElement)
  pen.fillStyle = styles.getPropertyValue('--muted')
  pen.textAlign = 'right'
  pen.textBaseline = 'middle'
  pen.lineWidth = 1
  pen.setLineDash([4, 4])
  for (let i = 0; i <= 4; i++) {
    const v = (i * ceiling) / 4
    pen.fillText(compact.format(v), left - 10, y(v))
    pen.strokeStyle = styles.getPropertyValue('--line')
    pen.beginPath()
    pen.moveTo(left, y(v))
    pen.lineTo(right, y(v))
    pen.stroke()
  }
  pen.setLineDash([])
  pen.textAlign = 'center'
  const ticks = Math.min(days, w < 500 ? 3 : 6)
  for (let i = 0; i <= ticks; i++) {
    const j = Math.round((i * days) / (ticks || 1))
    pen.fillText(history[j].day, Math.min(w - 18, x(j)), h - 8)
  }
  const native = canvas.dataset.mode === 'native'
  const labels = native ? ['Population'] : roles.map((r) => r + 's')
  const unitLabel = native ? 'Second' : 'Day'
  const shown = labels.map((_, i) => i).filter((g) => !hidden.has(g))
  for (const g of shown) {
    pen.strokeStyle = colors[g]
    pen.lineJoin = 'round'
    pen.lineWidth = 2.4
    pen.beginPath()
    const stride = Math.max(1, Math.floor(days / w / 2))
    for (let j = 0; j < days; j += stride) pen.lineTo(x(j), y(history[j].totals[g]))
    pen.lineTo(x(days), y(history[days].totals[g]))
    pen.stroke()
    const grad = pen.createLinearGradient(0, top, 0, bottom)
    grad.addColorStop(0, colors[g] + '20')
    grad.addColorStop(1, colors[g] + '02')
    pen.lineTo(x(days), bottom)
    pen.lineTo(left, bottom)
    pen.closePath()
    pen.fillStyle = grad
    pen.fill()
  }
  const index =
    pointer === null ? days : Math.round(Math.max(0, Math.min(1, (pointer - left) / (right - left))) * days)
  const row = history[index]
  const tip = canvas.nextElementSibling
  if (pointer !== null) {
    pen.strokeStyle = '#84958d'
    pen.lineWidth = 1
    pen.beginPath()
    pen.moveTo(x(index), top)
    pen.lineTo(x(index), bottom)
    pen.stroke()
    tip.innerHTML =
      `<b>${unitLabel} ${row.day}</b>` +
      shown.map((g) => `<br>${labels[g]} &nbsp; ${count(row.totals[g])}`).join('')
    tip.hidden = false
    tip.style.left = `${Math.max(0, Math.min(x(index) + 12, w - tip.offsetWidth))}px`
  } else tip.hidden = true
  for (const g of shown) {
    pen.beginPath()
    pen.arc(x(index), y(row.totals[g]), 4, 0, 2 * Math.PI)
    pen.fillStyle = colors[g]
    pen.fill()
    pen.strokeStyle = 'white'
    pen.lineWidth = 1.5
    pen.stroke()
  }
  canvas.setAttribute(
    'aria-label',
    `${unitLabel} ${row.day}. ${shown.map((g) => labels[g] + ' ' + count(row.totals[g])).join(', ')}`
  )
}

import { FIELD_W, FIELD_H, COLS, river, bank } from './field.js'
import { roles, colors } from './data.js'

// Each palette supplies the same three role colours to the field and charts.
export const themes = {
  lagoon: { label: 'Lagoon', accent: '#65e3c1', roles: ['#6fe2a0', '#ffc364', '#ff7b7e'] },
  daylight: { label: 'Daylight', accent: '#14755f', roles: ['#218255', '#b96d13', '#c04e64'] },
  dusk: { label: 'Dusk', accent: '#baa7ff', roles: ['#77dec8', '#ffe18b', '#ff83b5'] },
  ember: { label: 'Ember', accent: '#ffb476', roles: ['#b4dd77', '#ffbd61', '#ff8687'] },
}
const waterColors = {
  forest: '#34b4c5',
  rainforest: '#29c8ac',
  tundra: '#95d8ff',
  desert: '#68b7c8',
  savanna: '#45bad1',
  volcanic: '#9c89fa',
}
const landColors = {
  forest: '#143831',
  rainforest: '#0a4639',
  tundra: '#233a54',
  desert: '#503a27',
  savanna: '#3b4127',
  volcanic: '#452f44',
}
const tau = 2 * Math.PI
const shade = (s, opacity) =>
  s +
  Math.round(255 * opacity)
    .toString(16)
    .padStart(2, '0')
function point(ctx, x, y, r, color) {
  ctx.beginPath()
  ctx.fillStyle = color
  ctx.arc(x, y, r, 0, tau)
  ctx.fill()
}
function line(ctx, x, y, u, v, width, color) {
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(u, v)
  ctx.stroke()
}
export function position(a, t) {
  if (!a.path) return [a.x, a.y]
  const j = Math.min(2, Math.floor(t * 3)),
    i = j * 2,
    p = t * 3 - j
  return [a.path[i] * (1 - p) + a.path[i + 2] * p, a.path[i + 1] * (1 - p) + a.path[i + 3] * p]
}

export class HabitatView {
  constructor(canvas) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')
    this.terrain = document.getElementById('terrain')
    this.hint = document.getElementById('inspector')
    this.stats = document.getElementById('activity')
    this.scale = 1
    this.dx = this.dy = 0
    this.t = 1
    this.clock = 0
    this.animate = false
    this.trails = true
    this.targets = false
    this.grid = true
    this.water = true
    this.loop = (now) => {
      if (!this.animate) return
      if (now - this.now < 12) {
        this.raf = requestAnimationFrame(this.loop)
        return
      }
      const dt = Math.min(0.25, (now - this.now) / 1000)
      this.now = now
      this.t = Math.min(1, this.t + dt * this.speed)
      this.clock += dt * Math.min(3, this.speed)
      this.paint()
      this.raf = requestAnimationFrame(this.loop)
    }
  }
  play(active, speed) {
    this.speed = speed
    if (this.animate === active) return
    this.animate = active
    this.now = performance.now()
    cancelAnimationFrame(this.raf)
    if (active) this.raf = requestAnimationFrame(this.loop)
    else this.paint()
  }
  resize(scale, dx, dy) {
    this.scale = scale
    this.dx = dx
    this.dy = dy
    this.w = this.canvas.clientWidth
    this.h = this.canvas.clientHeight
    this.dpr = Math.min(2, window.devicePixelRatio || 1)
    for (const el of [this.canvas, this.terrain]) {
      el.width = Math.round(this.w * this.dpr)
      el.height = Math.round(this.h * this.dpr)
    }
    this.background()
    this.paint()
  }
  configure(cfg) {
    this.cfg = cfg
    this.frame = null
    this.selected = this.hover = null
    this.clock = 0
    this.hint.hidden = true
    this.background()
  }
  update(frame, animate) {
    const prev = this.frame
    this.frame = frame
    this.t = animate ? 0 : 1
    if (frame.grouped && prev?.grouped) {
      const byId = new Map(prev.agents.map((a) => [a.id, a]))
      for (const a of frame.agents) {
        const b = byId.get(a.id)
        if (b)
          a.path = [
            b.x,
            b.y,
            (2 * b.x + a.x) / 3,
            (2 * b.y + a.y) / 3,
            (b.x + 2 * a.x) / 3,
            (b.y + 2 * a.y) / 3,
            a.x,
            a.y,
          ]
      }
    }
    if (frame.grouped && !prev?.grouped) this.selected = this.hover = null
    if (this.selected && !frame.agents.some((a) => a.id === this.selected)) this.selected = null
    const n = frame.agents.length.toLocaleString('en-US')
    this.stats.textContent = frame.grouped
      ? `Population centres · ${n} tracked · ${frame.total.toLocaleString('en-US')} in density`
      : `${n} individuals  ·  ${frame.feeds} feeds  ·  ${frame.drinks} drinks`
    this.canvas.dataset.count = n
    this.canvas.dataset.mode = frame.grouped ? 'groups' : 'individuals'
    this.paint()
  }
  // The two live canvas layers share one camera. Redraw the river and survey
  // contours only on climate, palette, resize or camera changes.
  camera(c) {
    const sx = (this.w / FIELD_W) * this.scale,
      sy = (this.h / FIELD_H) * this.scale
    c.setTransform(
      sx * this.dpr,
      0,
      0,
      sy * this.dpr,
      this.dpr * ((this.w * (1 - this.scale)) / 2 + this.dx),
      this.dpr * ((this.h * (1 - this.scale)) / 2 + this.dy)
    )
  }
  background() {
    if (!this.cfg || !this.w) return
    const { biome, env } = this.cfg,
      c = this.terrain.getContext('2d')
    this.camera(c)
    const theme = document.documentElement.dataset.theme
    const base = theme === 'dusk' ? '#15112c' : theme === 'ember' ? '#201615' : '#07171e'
    const grad = c.createLinearGradient(0, 0, FIELD_W, FIELD_H)
    grad.addColorStop(0, base)
    grad.addColorStop(0.48, landColors[biome])
    grad.addColorStop(1, base)
    c.fillStyle = grad
    c.fillRect(0, 0, FIELD_W, FIELD_H)
    const moisture = env.humidity / 100
    c.fillStyle = shade(base, 0.15 + (24 - env.light) / 80)
    c.fillRect(0, 0, FIELD_W, FIELD_H)
    if (this.grid) {
      for (let y = 0; y <= FIELD_H; y += 60) line(c, 0, y, FIELD_W, y, 0.8, '#d1f7ff0c')
      for (let x = 0; x <= FIELD_W; x += 60) line(c, x, 0, x, FIELD_H, 0.8, '#d1f7ff0c')
      for (let x = 0; x <= FIELD_W; x += 120)
        for (let y = 0; y <= FIELD_H; y += 120) {
          line(c, x - 3, y, x + 3, y, 1, '#d1f7ff29')
          line(c, x, y - 3, x, y + 3, 1, '#d1f7ff29')
        }
    }
    const water = waterColors[biome],
      r = bank(env)
    for (const side of [-1, 1])
      for (let k = 1; k <= 11; k++) {
        c.beginPath()
        for (let y = 0; y <= FIELD_H; y += 4) {
          c.lineTo(
            river(y, biome) + side * (r + 13 * k + 1.9 * k * k + Math.sin(y / 45 + k * 0.6) * k * 2),
            y
          )
        }
        c.lineWidth = 0.85
        c.strokeStyle = water + (k % 4 ? '14' : '28')
        c.stroke()
      }
    if (this.water) {
      const course = new Path2D()
      for (let y = -10; y <= FIELD_H + 10; y += 3) course.lineTo(river(y, biome), y)
      for (const [width, color] of [
        [r * 2 + 28, water + '0c'],
        [r * 2 + 10, water + '19'],
        [r * 2 + 2, water + '79'],
        [r * 2, '#0b2839'],
        [r * 1.88, water + '41'],
        [r * 1.52, water + '27'],
      ]) {
        c.strokeStyle = color
        c.lineWidth = width
        c.stroke(course)
      }
    }
    c.fillStyle = shade('#66b580', moisture * 0.06 + env.fertility * 0.0003)
    c.fillRect(0, 0, FIELD_W, FIELD_H)
    this.palette = theme === 'daylight' ? themes.lagoon.roles : colors.slice()
  }
  screen(a) {
    const [u, v] = position(a, this.t)
    return [
      (u / FIELD_W - 0.5) * this.w * this.scale + this.w / 2 + this.dx,
      (v / FIELD_H - 0.5) * this.h * this.scale + this.h / 2 + this.dy,
    ]
  }
  pick(x, y, pin = false) {
    if (!this.frame) return
    let id = null,
      min = pin ? 22 ** 2 : 12 ** 2
    for (const a of this.frame.agents) {
      const [u, v] = this.screen(a)
      const d = (x - u) ** 2 + (y - v) ** 2
      if (d < min) {
        id = a.id
        min = d
      }
    }
    if (pin) this.selected = id === this.selected ? null : id
    this.hover = pin ? null : id
    this.canvas.style.cursor = id === null ? '' : 'pointer'
    if (!this.animate) this.paint()
  }
  clear() {
    this.hover = this.selected = null
    this.hint.hidden = true
    this.paint()
  }
  paint() {
    if (!this.frame || !this.w) return
    const c = this.ctx,
      { agents, density } = this.frame
    const palette = this.palette
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, this.canvas.width, this.canvas.height)
    this.camera(c)
    if (this.water) {
      const r = bank(this.cfg.env)
      for (let j = 0; j < 96; j++) {
        const y = (j * 37 + this.clock * (12 + (j % 8))) % FIELD_H
        const offset = Math.sin(j * 7) * r * 0.78
        const x = river(y, this.cfg.biome) + offset
        line(c, x, y, river(y + 5, this.cfg.biome) + offset, y + 5, 1.3, '#a1f4ff75')
      }
    }
    if (density) {
      let peak = 1
      for (const v of density) peak = Math.max(peak, v)
      for (let i = 0; i < density.length; i += 3) {
        const k = i / 3
        let role = density[i] > density[i + 1] ? 0 : 1
        if (density[i + 2] > density[i + role]) role = 2
        if (!density[i + role]) continue
        c.fillStyle = palette[role]
        c.globalAlpha = (0.28 * density[i + role]) / peak
        c.fillRect((k % COLS) * 15, Math.floor(k / COLS) * 15, 15.2, 15.2)
      }
      c.globalAlpha = 1
    }
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    const size = Math.max(0.64, Math.min(1.25, this.w / 860)) * Math.pow(this.scale, 0.74)
    const dense = agents.length > 2400
    const weight = size * Math.max(0.32, Math.min(1.12, Math.sqrt(730 / Math.max(1, agents.length))))
    const tracked = this.selected ?? this.hover
    let focus = null
    const step = Math.min(2, Math.floor(this.t * 3))
    for (const a of agents) {
      const [x, y] = this.screen(a)
      if (x < -20 || x > this.w + 20 || y < -20 || y > this.h + 20) continue
      const selected = tracked === a.id
      const state = a.events?.[step] ?? a
      if (selected) focus = { a, x, y, state }
      const role = a.role,
        hue = palette[role]
      const r = weight * (role === 2 ? 5.4 : role === 1 ? 3.9 : 3.6) * (0.83 + (a.id % 11) * 0.032)
      const phase = this.clock * 3 + a.id * 2.47
      if (state.tx != null && (selected || this.targets)) {
        const [tx, ty] = this.screen({ x: state.tx, y: state.ty })
        line(c, x, y, tx, ty, selected ? 1.5 : 0.8, selected ? '#effffcbb' : hue + '60')
      }
      if (dense && !selected && this.scale < 2.5) {
        if (!role) point(c, x, y, Math.max(0.7, r * (0.9 + Math.sin(phase) * 0.14)), hue + 'a8')
        else
          line(
            c,
            x,
            y,
            x + Math.cos(a.heading) * r * 2,
            y + Math.sin(a.heading) * r * 2,
            Math.max(1.3, r),
            hue
          )
        continue
      }
      if (!role) {
        // Root positions stay fixed while the small leaves flex.
        const reach =
          r *
          (0.74 +
            (0.17 * this.cfg.env.fertility) / 100 +
            (0.14 * this.cfg.env.light) / 24 +
            Math.sin(phase) * 0.11)
        const count = 2 + (a.species % 3)
        point(c, x, y, reach * 1.9, hue + '11')
        for (let i = 0; i < count; i++) {
          const t = a.id + (tau * i) / count + 0.21 * Math.sin(phase)
          line(
            c,
            x,
            y,
            x + Math.cos(t) * reach,
            y + Math.sin(t) * reach,
            reach * 0.64,
            state.bites ? '#ffe49c' : hue + 'b8'
          )
        }
        point(c, x, y, reach * 0.38, '#d3ffe2')
        continue
      }
      const p = a.path
      const k = step * 2
      const angle = p ? Math.atan2(p[k + 3] - p[k + 1], p[k + 2] - p[k]) : a.heading

      const flick = r * Math.sin(phase * 3) * 0.54
      if (this.trails && p) {
        c.beginPath()
        c.moveTo(x, y)
        for (let i = k; i >= 0; i -= 2) c.lineTo(...this.screen({ x: p[i], y: p[i + 1] }))
        c.strokeStyle = hue + '55'
        c.lineWidth = r * 0.45
        c.stroke()
      }
      c.save()
      c.translate(x, y)
      c.rotate(angle)
      point(c, 0, 0, r * 2.25, hue + '12')
      if (role === 2) {
        c.fillStyle = hue
        c.beginPath()
        c.moveTo(1.55 * r, 0)
        c.lineTo(-r, r + 0.42 * flick)
        c.lineTo(-0.55 * r, 0)
        c.lineTo(-r, -r + 0.42 * flick)
        c.closePath()
        c.fill()
        line(c, -r * 0.45, 0, -r * 1.95, flick, r * 0.34, hue + 'b0')
      } else {
        line(c, -r * 0.5, 0, -r * 2.2, flick, r * 0.46, hue + 'ac')
        c.fillStyle = hue
        c.beginPath()
        c.ellipse(0, 0, r * 1.24, r * 0.78, 0, 0, tau)
        c.fill()
        if (a.species % 2 === 0) for (const d of [-1, 1]) line(c, 0.45 * r, 0, 0.85 * r, d * r, r * 0.34, hue)
      }
      point(c, 0.58 * r, 0, r * 0.31, '#fff9ed')
      if (['Feeding', 'Drinking', 'Grazing'].includes(state.action)) {
        c.strokeStyle = state.action === 'Drinking' ? '#84e1ffb0' : hue + 'a0'
        c.lineWidth = 1
        c.beginPath()
        c.arc(0, 0, r * (1.5 + (this.t * 3 - step) * 1.8), 0, tau)
        c.stroke()
      }
      c.restore()
    }
    this.hint.hidden = !focus
    if (!focus) return
    const { a, x, y, state } = focus
    c.strokeStyle = '#efffffd9'
    c.lineWidth = 1.4
    c.beginPath()
    c.arc(x, y, 12 * size, 0, tau)
    c.stroke()
    if (!this.frame.grouped && a.role) {
      c.strokeStyle = '#edfaff52'
      c.setLineDash([4, 4])
      c.beginPath()
      c.ellipse(
        x,
        y,
        ((a.sight * this.w) / FIELD_W) * this.scale,
        ((a.sight * this.h) / FIELD_H) * this.scale,
        0,
        0,
        tau
      )
      c.stroke()
      c.setLineDash([])
    }
    const s = this.cfg.species[a.species]
    const name = s?.name ?? roles[a.role] + ' #' + (a.species - this.cfg.species.length + 1)
    const detail = this.frame.grouped
      ? `${a.count.toLocaleString('en-US')} individuals`
      : a.role
        ? `Food ${Math.round(state.food * 100)}% · Water ${Math.round(state.water * 100)}%`
        : `Moisture ${Math.round(state.water * 100)}%`
    const text = `${name} · ${state.action}\n${detail}`
    if (this.hint.textContent !== text) this.hint.textContent = text
    this.hint.style.left = Math.max(5, Math.min(x + 16, this.w - this.hint.offsetWidth - 5)) + 'px'
    this.hint.style.top = Math.max(5, Math.min(y - 70, this.h - this.hint.offsetHeight - 5)) + 'px'
  }
}

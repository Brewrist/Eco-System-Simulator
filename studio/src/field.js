// Continuous habitat coordinates. Screen resolution never changes the simulation.
export const FIELD_W = 1200,
  FIELD_H = 660,
  LIMIT = 12000
export const COLS = 80,
  ROWS = 44
const CELL = 80,
  NX = Math.ceil(FIELD_W / CELL),
  NY = Math.ceil(FIELD_H / CELL)
const bound = (n, max) => Math.min(max - 6, Math.max(6, n))
const distance2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2

export function river(y, biome) {
  const phase = ['forest', 'tundra', 'desert', 'savanna', 'rainforest', 'volcanic'].indexOf(biome) * 1.7
  return 625 + 117 * Math.sin(y * 0.01 + phase) + 31 * Math.sin(y * 0.018 + phase) - 0.28 * (y - 330)
}
export function bank(env) {
  return 6 + Math.sqrt(env.rain) * 0.61
}

// Small worlds track each rounded individual. A very large world uses one
// moving population centre per species. All centres enter the density counts.
export class Field {
  constructor(model, saved) {
    this.model = model
    this.seed = model.cfg.seed
    this.serial = 0
    this.agents = []
    this.grouped = false
    this.feeds = 0
    this.drinks = 0
    this.bins = Array.from({ length: NX * NY }, () => [])
    if (saved) Object.assign(this, saved)
    else this.sync()
  }
  random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0
    return this.seed / 4294967296
  }
  snapshot() {
    const { seed, serial, agents, grouped, feeds, drinks, centres } = this
    return { seed, serial, agents, grouped, feeds, drinks, centres }
  }
  spawn(species, parent) {
    const role = this.model.role[species]
    let y = parent ? parent.y + (this.random() - 0.5) * 85 : 12 + this.random() * (FIELD_H - 24)
    let x = parent ? parent.x + (this.random() - 0.5) * 85 : 12 + this.random() * (FIELD_W - 24)
    const mid = river(y, this.model.cfg.biome),
      gap = bank(this.model.cfg.env) + 4
    if (Math.abs(x - mid) < gap) x = mid + (x < mid ? -1 : 1) * (gap + this.random() * 55)
    return {
      species,
      role,
      id: ++this.serial,
      x: bound(x, FIELD_W),
      y: bound(y, FIELD_H),
      heading: this.random() * 6.28,
      food: 0.33 + this.random() * 0.67,
      water: 0.22 + this.random() * 0.78,
      sight: this.model.cfg.species[species]?.sight ?? 78,
      speed: (this.model.cfg.species[species]?.pace ?? (role === 2 ? 13 : 9)) * (0.76 + this.random() * 0.45),
      bites: 0,
      action: role ? 'Roaming' : 'Growing',
      tx: null,
      ty: null,
    }
  }
  sync() {
    const m = this.model
    let needed = 0
    for (const n of m.population) needed += Math.round(n)
    if (needed > LIMIT) {
      this.grouped = true
      this.centres = new Float32Array(2 * m.population.length)
      for (let i = 0; i < this.centres.length; i += 2) {
        this.centres[i] = 6 + this.random() * (FIELD_W - 12)
        this.centres[i + 1] = 6 + this.random() * (FIELD_H - 12)
      }
      this.agents = []
      return
    }
    const bySpecies = Array.from(m.population, () => [])
    for (const a of this.agents) bySpecies[a.species].push(a)
    this.agents = []
    for (let i = 0; i < bySpecies.length; i++) {
      const group = bySpecies[i],
        target = Math.round(m.population[i])
      if (group.length > target) {
        // Remove exposed or depleted individuals before well-fed neighbours.
        const score = (a) => a.food + a.water - 2 * a.bites
        group.sort((a, b) => score(b) - score(a) || a.id - b.id)
        group.length = target
      }
      const parents = group.length
      while (group.length < target) {
        const parent = parents ? group[Math.floor(this.random() * parents)] : null
        group.push(this.spawn(i, parent))
      }
      for (const a of group) this.agents.push(a)
    }
  }
  move() {
    const { cfg } = this.model
    const { env } = cfg
    const radius = bank(env)
    const heat = Math.max(0, this.model.temperature - 15)
    for (const bucket of this.bins) bucket.length = 0
    for (const a of this.agents) this.bins[Math.floor(a.x / CELL) + NX * Math.floor(a.y / CELL)].push(a)
    // Sense from the same positions, then move. Each food source has a cooldown
    // for the rest of the current day, so multiple hunters cannot claim it.
    for (const a of this.agents) {
      const mid = river(a.y, cfg.biome)
      if (!a.role) {
        a.water = Math.min(
          1,
          0.12 + env.humidity / 180 + env.rain / 7000 + 0.55 * Math.exp(-Math.abs(mid - a.x) / 120)
        )
        a.food = ((env.light / 24) * env.fertility) / 100
        a.action = a.bites ? 'Grazed' : a.water < 0.32 ? 'Water stress' : env.light ? 'Growing' : 'Dormant'
        continue
      }
      const ix = Math.floor(a.x / CELL),
        iy = Math.floor(a.y / CELL)
      let prey = null,
        threat = null,
        best = a.sight ** 2,
        closest = Math.min(44, a.sight) ** 2
      let sx = 0,
        sy = 0
      for (let y = Math.max(0, iy - 1); y <= Math.min(NY - 1, iy + 1); y++) {
        for (let x = Math.max(0, ix - 1); x <= Math.min(NX - 1, ix + 1); x++) {
          for (const b of this.bins[x + y * NX]) {
            if (a === b) continue
            const d = distance2(a, b)
            if (b.role === a.role && d < 144) {
              sx += (a.x - b.x) / (d + 2)
              sy += (a.y - b.y) / (d + 2)
            }
            if (b.role === a.role - 1 && !b.bites && d < best) {
              prey = b
              best = d
            }
            if (a.role === 1 && b.role === 2 && d < closest && b.food < 0.78) {
              threat = b
              closest = d
            }
          }
        }
      }
      a.food = Math.max(0, a.food - 0.028)
      a.water = Math.max(0, a.water - 0.012 - heat * 0.0006 - (100 - env.humidity) * 0.0001)
      a.tx = a.ty = null
      let angle = a.heading + (this.random() - 0.5) * 0.85
      let speed = a.speed
      if (threat && cfg.pressure) {
        a.action = 'Fleeing'
        angle = Math.atan2(a.y - threat.y, a.x - threat.x)
        a.tx = threat.x
        a.ty = threat.y
        speed *= 1.54
      } else if (a.water < 0.28) {
        a.tx = mid
        a.ty = a.y
        angle = a.x < mid ? 0 : Math.PI
        a.action = 'Seeking water'
        if (Math.abs(a.x - mid) < radius + 10) {
          a.water = 1
          a.action = 'Drinking'
          this.drinks++
          speed *= 0.15
        }
      } else if (prey && a.food < 0.72 && cfg.pressure) {
        a.tx = prey.x
        a.ty = prey.y
        angle = Math.atan2(prey.y - a.y, prey.x - a.x)
        a.action = a.role === 2 ? 'Hunting' : 'Foraging'
        if (best < 121) {
          prey.bites++
          a.food = Math.min(1, a.food + 0.48)
          a.action = a.role === 2 ? 'Feeding' : 'Grazing'
          this.feeds++
          speed *= 0.18
        }
      } else a.action = 'Roaming'
      angle += Math.max(-0.55, Math.min(0.55, 2 * (sy * Math.cos(angle) - sx * Math.sin(angle))))
      if ((a.x < 20 && Math.cos(angle) < 0) || (a.x > FIELD_W - 20 && Math.cos(angle) > 0))
        angle = Math.PI - angle
      if ((a.y < 20 && Math.sin(angle) < 0) || (a.y > FIELD_H - 20 && Math.sin(angle) > 0)) angle = -angle
      a.heading = angle
      if (Math.abs(mid - a.x) < radius) speed *= 0.68
      a.vx = Math.cos(angle) * speed
      a.vy = Math.sin(angle) * speed
    }
    for (const a of this.agents)
      if (a.role) {
        a.x = bound(a.x + a.vx, FIELD_W)
        a.y = bound(a.y + a.vy, FIELD_H)
      }
  }
  step() {
    if (this.grouped) {
      this.model.step()
      this.drift()
      return
    }
    this.feeds = this.drinks = 0
    for (const a of this.agents) {
      a.bites = 0
      a.path = [a.x, a.y]
      a.events = []
    }
    for (let k = 0; k < 3; k++) {
      this.move()
      for (const a of this.agents) {
        a.path.push(a.x, a.y)
        const { action, tx, ty, food, water, bites } = a
        a.events.push({ action, tx, ty, food, water, bites })
      }
    }
    const n = this.model.population.length
    const stress = new Float64Array(n),
      attacks = new Float64Array(n)
    for (const a of this.agents) {
      const size = Math.round(this.model.population[a.species])
      const strain = a.role
        ? Math.max(0, 0.36 - a.food) + Math.max(0, 0.3 - a.water)
        : Math.max(0, 0.4 - a.water)
      stress[a.species] += strain / size
      attacks[a.species] += a.bites / size
    }
    this.model.step({ stress, attacks })
    this.sync()
  }
  drift() {
    // Independent bounded paths for large cohorts. No fine-scale encounter
    // effects in this regime. Plants remain anchored at their habitat centres.
    const m = this.model
    const wind = m.day * 0.13
    for (let i = 0; i < m.population.length; i++) {
      if (!m.role[i] || !m.population[i]) continue
      const k = i * 2
      const angle = (i % 997) * 2.39996 + wind * (i % 2 ? 1 : -1)
      const speed = (m.cfg.species[i]?.pace ?? (m.role[i] === 1 ? 12 : 17)) * (1 + m.cfg.env.light / 48)
      this.centres[k] = bound(this.centres[k] + Math.cos(angle) * speed, FIELD_W)
      this.centres[k + 1] = bound(this.centres[k + 1] + Math.sin(angle) * speed, FIELD_H)
    }
  }
  locate(i) {
    return this.grouped
      ? { x: this.centres[i * 2], y: this.centres[i * 2 + 1] }
      : this.agents.find((a) => a.species === i)
  }
  packet(follow = -1) {
    const m = this.model
    if (!this.grouped) return { agents: this.agents, feeds: this.feeds, drinks: this.drinks, grouped: false }
    const agents = [],
      density = new Uint32Array(COLS * ROWS * 3)
    const stride = Math.max(1, Math.ceil(m.cfg.generated / (LIMIT - m.cfg.species.length)))
    for (let i = 0; i < m.population.length; i++) {
      if (!m.population[i]) continue
      const x = this.centres[2 * i],
        y = this.centres[2 * i + 1],
        role = m.role[i]
      density[3 * (Math.floor(x / 15) + COLS * Math.floor(y / 15)) + role]++
      if (i !== follow && i >= m.cfg.species.length && (i - m.cfg.species.length) % stride) continue
      agents.push({
        x,
        y,
        id: i + 1,
        role,
        species: i,
        heading: (i % 997) * 2.39996 + m.day * 0.13 * (i % 2 ? 1 : -1),
        action: role ? 'Ranging' : 'Rooted',
        count: Math.round(m.population[i]),
      })
    }
    if (agents.length > LIMIT) agents.splice(agents.at(-1).species === follow ? -2 : -1, 1)
    return { agents, density, grouped: true, total: m.alive }
  }
}

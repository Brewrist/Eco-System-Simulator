import { presets, validate, wetness, roles } from './data.js'

// Independent integer streams for each stable species ID and each day's weather.
function uniform(seed, index, lane) {
  let x = seed ^ Math.imul(index + 1, 0x9e3779b9) ^ Math.imul(lane + 1, 0x85ebca6b)
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d)
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b)
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296
}
function generated(cfg, i) {
  const r = (lane) => uniform(cfg.seed, i, lane)
  const env = presets[cfg.biome].env
  const role = r(0) < 0.55 ? 0 : r(0) < 0.9 ? 1 : 2
  const initial = Math.ceil(10 + [800, 350, 90][role] * r(1))
  return {
    role,
    initial,
    capacity: Math.ceil(initial * (1.1 + r(2) * 1.8)),
    growth: [10, 6, 4][role] + 6 * r(3),
    loss: 0.5 + 2 * r(4),
    optimum: env.temperature + 24 * r(5) - 12,
    tolerance: 9 + 20 * r(6),
    moisture: Math.min(100, Math.max(0, wetness(env) + 40 * r(7) - 20)),
  }
}

export class Community {
  constructor(config, snapshot) {
    const cfg = (this.cfg = validate(config))
    const n = cfg.species.length + cfg.generated
    this.day = 0
    this.temperature = cfg.env.temperature
    this.role = new Uint8Array(n)
    this.population = new Float64Array(n)
    for (const key of ['capacity', 'growth', 'loss', 'optimum', 'tolerance', 'moisture'])
      this[key] = new Float32Array(n)
    this.totals = [0, 0, 0]
    this.alive = n
    for (let i = 0; i < n; i++) {
      const s = cfg.species[i] ?? generated(cfg, i - cfg.species.length)
      this.role[i] = s.role
      this.capacity[i] = s.capacity
      this.population[i] = s.initial
      this.totals[s.role] += s.initial
      this.growth[i] = s.growth / 100
      this.loss[i] = s.loss / 100
      this.optimum[i] = s.optimum
      this.tolerance[i] = s.tolerance
      this.moisture[i] = s.moisture
    }
    if (snapshot) {
      if (snapshot.population.length !== n || !Number.isSafeInteger(snapshot.day) || snapshot.day < 0)
        throw Error('Incompatible checkpoint.')
      this.day = snapshot.day
      this.temperature = snapshot.temperature ?? cfg.env.temperature
      this.population.set(snapshot.population)
      this.alive = 0
      this.totals.fill(0)
      for (let i = 0; i < n; i++) {
        const p = this.population[i]
        if (!Number.isFinite(p) || p < 0) throw Error('Invalid population.')
        this.totals[this.role[i]] += p
        if (p > 0) this.alive++
      }
    }
  }

  describe(i) {
    if (!Number.isInteger(i) || i < 0 || i >= this.population.length) throw Error('Unknown species ID.')
    const j = i - this.cfg.species.length
    const s = this.cfg.species[i] ?? generated(this.cfg, j)
    return { ...s, name: s.name ?? `${roles[s.role]} #${j + 1}`, current: this.population[i] }
  }

  step(local = null) {
    const { cfg, totals, population } = this
    const { env } = cfg
    const t = this.day++
    const heat = (this.temperature =
      env.temperature +
      cfg.seasonality * Math.sin((2 * Math.PI * t) / 365) +
      (uniform(cfg.seed, t, 8) * 2 - 1) * cfg.weather)
    const water = wetness(env)
    // All species see the same start-of-day resources. No pairwise scans.
    const [p, h, c] = totals
    const light = env.light / (env.light + 5)
    const food = [
      light * (0.28 + (0.92 * env.fertility) / 100),
      p / (p + 0.55 * h + 1),
      h / (h + 1.6 * c + 1),
    ]
    const pred = [
      (((0.042 * h) / (p + h + 1)) * cfg.pressure) / 100,
      (((0.095 * c) / (h + c + 1)) * cfg.pressure) / 100,
      0,
    ]
    this.alive = 0
    totals.fill(0)
    for (let i = 0; i < population.length; i++) {
      const count = population[i]
      if (!count) continue
      const group = this.role[i]
      const dt = (heat - this.optimum[i]) / this.tolerance[i]
      const dw = (water - this.moisture[i]) / 35
      const fit = 1 / (1 + dt * dt + dw * dw)
      const supply = food[group] * fit
      const births = this.growth[i] * supply
      const contact = local ? 0.012 * local.stress[i] + (0.008 * local.attacks[i] * cfg.pressure) / 100 : 0
      const losses =
        contact + this.loss[i] + pred[group] + 0.055 * (1 - fit) + (group ? 0.026 * (1 - food[group]) : 0)
      // Bounded density dependence also handles initial abundance above capacity.
      const next = (count * (1 + births)) / (1 + losses + (births * count) / this.capacity[i])
      population[i] = next < 0.5 ? 0 : next
      totals[group] += population[i]
      if (population[i]) this.alive++
    }
  }

  summary() {
    return { day: this.day, temperature: this.temperature, totals: [...this.totals], alive: this.alive }
  }
}

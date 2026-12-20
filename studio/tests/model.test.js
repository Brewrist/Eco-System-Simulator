import test from 'node:test'
import assert from 'node:assert/strict'
import { presets, validate, makeSpecies, controls } from '../src/data.js'
import { Community } from '../src/model.js'

const forest = () => structuredClone(presets.forest)
function run(cfg, days = 90) {
  const model = new Community(cfg)
  for (let i = 0; i < days; i++) model.step()
  return model
}

test('presets support a full year with bounded populations', () => {
  assert.ok(Object.keys(presets).length >= 6)
  for (const cfg of Object.values(presets)) {
    const model = run(validate(JSON.parse(JSON.stringify(cfg))), 365)
    assert.equal(model.day, 365)
    assert.ok(model.summary().alive > 0)
    assert.ok(model.population.every((n) => Number.isFinite(n) && n >= 0))
  }
})
test('same inputs reproduce the trajectory, seed changes the generated community', () => {
  const cfg = { ...forest(), generated: 1000 }
  assert.deepEqual(run(cfg).population, run(structuredClone(cfg)).population)
  assert.notDeepEqual(run(cfg).population, run({ ...cfg, seed: 123 }).population)
})
test('each environmental control changes the trajectory', () => {
  const start = run(forest()).population
  for (const [key, { min, max }] of Object.entries(controls)) {
    const cfg = forest()
    cfg.env[key] = cfg.env[key] === min ? max : min
    assert.notDeepEqual(start, run(cfg).population, key)
  }
})
test('custom species has independent state and survives JSON round trip', () => {
  const cfg = forest()
  cfg.species.push(makeSpecies('Test grass', 0, cfg.env, 900))
  const copy = validate(JSON.parse(JSON.stringify(cfg)))
  assert.deepEqual(copy, cfg)
  const model = new Community(copy)
  assert.equal(model.population.at(-1), 900)
  model.step()
  assert.notEqual(model.population.at(-1), 900)
})
test('no available food reduces herbivore abundance', () => {
  const cfg = forest()
  cfg.species = cfg.species.filter((s) => s.role === 1)
  const model = run(cfg, 30)
  assert.ok(model.population[0] < cfg.species[0].initial)
})
test('malformed scenarios fail before allocation', () => {
  for (const update of [
    { generated: 2_000_001 },
    { seed: 0.5 },
    { species: [] },
    { biome: 'unknown' },
    { env: {} },
    { version: 9 },
    { name: ' ' },
  ]) {
    assert.throws(() => validate({ ...forest(), ...update }))
  }
  for (const update of [
    { role: -1 },
    { initial: Infinity },
    { tolerance: 0 },
    { growth: -1 },
    { name: null },
  ]) {
    const cfg = forest()
    Object.assign(cfg.species[0], update)
    assert.throws(() => validate(cfg))
  }
})
test('generated species can be inspected by ID, including the last one', () => {
  const cfg = { ...forest(), generated: 500 }
  const model = run(cfg, 4)
  assert.equal(model.population.length, cfg.species.length + 500)
  const last = model.describe(model.population.length - 1)
  assert.equal(last.current, model.population.at(-1))
  assert.ok(last.name.includes('500'))
  assert.ok(model.summary().alive >= 500)
})

test('a controlled run holds temperature exactly and CSV records it', async () => {
  const { csv } = await import('../src/storage.js')
  const cfg = { ...forest(), seasonality: 0, weather: 0 }
  const m = new Community(cfg)
  const rows = []
  for (let i = 0; i < 800; i++) {
    m.step()
    assert.equal(m.summary().temperature, cfg.env.temperature)
    rows.push({ ...m.summary(), env: cfg.env })
  }
  const lines = csv(rows).trim().split('\r\n')
  assert.equal(lines.length, 801)
  const actual = lines[0].split(',').indexOf('effective_temperature_C')
  assert.equal(Number(lines[1].split(',')[actual]), cfg.env.temperature)
  assert.notDeepEqual(m.population, run({ ...cfg, weather: 3 }, 800).population)
})
test('restoring a checkpoint reproduces subsequent populations after environmental edits', () => {
  const cfg = { ...forest(), generated: 350 }
  const m = run(cfg, 90)
  m.cfg.env.rain = 0
  for (let i = 0; i < 5; i++) m.step()
  const restored = new Community(m.cfg, { ...m.summary(), population: m.population.slice() })
  assert.deepEqual(restored.summary(), m.summary())
  for (let i = 0; i < 35; i++) {
    m.step()
    restored.step()
  }
  assert.deepEqual(restored.population, m.population)
})
test('changing the rate of feeding losses changes producer abundance', () => {
  const cfg = forest()
  const base = run(cfg, 10)
  const noLoss = run({ ...cfg, pressure: 0 }, 10)
  assert.ok(noLoss.totals[0] > base.totals[0])
})

test('sparse observations align by recorded day with independent absolute errors', async () => {
  const { compareObservations, parseNative } = await import('../src/storage.js')
  const rows = [
    { day: 2, totals: [20, 10, 5] },
    { day: 3, totals: [30, 12, 2] },
    { day: 4, totals: [40, 10, 5] },
  ]
  const header = 'day,producers,herbivores,predators\n'
  assert.deepEqual(compareObservations(header + '2,22,10,7\n4,36,12,6', rows), {
    matched: 2,
    mae: [3, 1, 1.5],
  })
  for (const line of ['2,,10,7', '0,2,2,2', '2,1,1,1\n2,1,1,1', '2,-1,10,7'])
    assert.throws(() => compareObservations(header + line, rows))
  const native = parseNative(
    'tick,time,population,avg_speed,avg_sight,avg_metabolism\n0,0,40,5,6,0.1\n60,1,51,6,7,0.12'
  )
  assert.deepEqual(native[1], { day: 1, totals: [51], speed: 6, sight: 7, metabolism: 0.12 })
})

test('one producer at its optimum matches the hand-computed daily update', () => {
  const cfg = { ...forest(), weather: 0, seasonality: 0 }
  cfg.env = { temperature: 20, light: 5, rain: 700, humidity: 50, fertility: 100 }
  cfg.species = [
    {
      name: 'Example grass',
      role: 0,
      initial: 100,
      capacity: 200,
      growth: 10,
      loss: 0,
      optimum: 20,
      tolerance: 10,
      moisture: 50,
    },
  ]
  // Fit = 1, resources = 0.5 × 1.2, births = 0.06, loss = 0.
  const actual = run(cfg, 1).population[0]
  assert.ok(Math.abs(actual - 106 / 1.03) < 1e-6)
})

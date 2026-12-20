import test from 'node:test'
import assert from 'node:assert/strict'
import { Community } from '../src/model.js'
import { Field, river, FIELD_W, FIELD_H, LIMIT } from '../src/field.js'
import { presets, makeSpecies } from '../src/data.js'

const fresh = (cfg = presets.forest) => new Field(new Community(cfg))
test('every preset starts with one moving or rooted agent per individual', () => {
  for (const cfg of Object.values(presets)) {
    const f = fresh(cfg)
    assert.equal(
      f.agents.length,
      cfg.species.reduce((n, s) => n + s.initial, 0)
    )
    const start = new Map(f.agents.map((a) => [a.id, [a.x, a.y]]))
    f.step()
    for (const a of f.agents) {
      const pos = start.get(a.id)
      if (!pos) continue
      if (a.role) assert.notDeepEqual([a.x, a.y], pos)
      else assert.deepEqual([a.x, a.y], pos)
    }
    for (let i = 0; i < 15; i++) f.step()
    for (const a of f.agents) assert.ok(a.x >= 0 && a.x <= FIELD_W && a.y >= 0 && a.y <= FIELD_H)
    assert.equal(
      f.agents.length,
      f.model.population.reduce((n, c) => n + Math.round(c), 0)
    )
  }
})
test('local grazing, flight, hunting and drinking depend on actual locations', () => {
  const cfg = structuredClone(presets.forest)
  cfg.species = [0, 1, 2].map((i) => makeSpecies('Role ' + i, i, cfg.env, 1))
  const f = fresh(cfg)
  const [plant, hare, fox] = f.agents
  Object.assign(plant, { x: 200, y: 300 })
  Object.assign(hare, { x: 203, y: 300, food: 0.2, water: 1 })
  Object.assign(fox, { x: 700, y: 300, food: 0.2, water: 1 })
  f.move()
  assert.ok(hare.food > 0.2 && plant.bites > 0)
  Object.assign(fox, { x: hare.x - 28, y: hare.y })
  f.move()
  assert.equal(hare.action, 'Fleeing')
  assert.equal(fox.action, 'Hunting')
  Object.assign(fox, { x: river(300, cfg.biome), y: 300, water: 0.1 })
  f.move()
  assert.ok(fox.water > 0.1)
})
test('restore and replay preserve identities, interactions and abundances', () => {
  const a = fresh()
  for (let i = 0; i < 15; i++) a.step()
  const m = a.model
  const b = new Field(
    new Community(m.cfg, { ...m.summary(), population: m.population }),
    structuredClone(a.snapshot())
  )
  for (let i = 0; i < 12; i++) {
    a.step()
    b.step()
  }
  assert.deepEqual(b.packet(), a.packet())
  assert.deepEqual(b.model.population, m.population)
})
test('large runs retain a spatial record for every species and a bounded view', () => {
  const f = fresh({ ...presets.forest, generated: LIMIT + 2 })
  assert.ok(f.grouped)
  const n = f.model.population.length
  const before = f.locate(n - 1)
  f.step()
  assert.ok(f.packet().agents.length <= LIMIT)
  assert.equal(
    f.packet().density.reduce((a, b) => a + b, 0),
    f.model.alive
  )
  assert.ok(Number.isFinite(before.x + before.y))
  for (let i = 0; i < 100; i++) if (f.model.role[i]) assert.ok(Number.isFinite(f.locate(i).x))
})

test('a requested synthetic species is visible even between density samples', () => {
  const f = fresh({ ...presets.forest, generated: 30000 })
  const i = presets.forest.species.length + 1
  assert.ok(!f.packet().agents.some((a) => a.species === i))
  const packet = f.packet(i)
  assert.ok(packet.agents.some((a) => a.species === i))
  assert.ok(packet.agents.length <= LIMIT)
})
test('custom movement traits change range travelled, independently of camera', () => {
  const cfg = structuredClone(presets.forest)
  cfg.species = [{ ...makeSpecies('Explorer', 1, cfg.env, 1), pace: 4, sight: 34 }]
  const f = fresh(cfg)
  const a = f.agents[0]
  Object.assign(a, { x: 180, y: 330, water: 1, food: 1 })
  f.move()
  assert.equal(a.sight, 34)
  assert.ok(Math.hypot(a.x - 180, a.y - 330) <= 5)
  assert.throws(() => fresh({ ...cfg, species: [{ ...cfg.species[0], sight: 0 }] }))
})
test('food access affects the next population even with equivalent group totals', () => {
  const cfg = structuredClone(presets.forest)
  cfg.species = [makeSpecies('Plant', 0, cfg.env, 1), makeSpecies('Grazer', 1, cfg.env, 1)]
  const near = fresh(cfg),
    far = fresh(cfg)
  for (const f of [near, far]) {
    Object.assign(f.agents[0], { x: 150, y: 300 })
    Object.assign(f.agents[1], { x: f === near ? 154 : 500, y: 300, food: 0.1, water: 1 })
    f.step()
  }
  assert.ok(near.model.population[1] > far.model.population[1])
  assert.ok(near.model.population[0] < far.model.population[0])
})

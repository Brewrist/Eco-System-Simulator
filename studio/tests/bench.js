import os from 'node:os'
import assert from 'node:assert/strict'
import { presets } from '../src/data.js'
import { Field } from '../src/field.js'
import { Community } from '../src/model.js'

console.log(os.cpus()[0].model, process.version)
const start = performance.now()
const m = new Community({ ...presets.forest, generated: 2_000_000 })
const field = new Field(m)
const initial = m.population.slice()
const build = performance.now() - start
const values = []
for (let i = 0; i < 35; i++) {
  const t = performance.now()
  field.step()
  const frame = field.packet()
  assert.ok(frame.grouped && frame.total === m.alive)
  if (i >= 5) values.push(performance.now() - t)
}
values.sort((a, b) => a - b)
assert.equal(m.population.length, 2000009)
assert.ok(m.population.every((n, i) => Number.isFinite(n) && n >= 0 && n !== initial[i]))
const bytes = Object.values(m).reduce((sum, arr) => sum + (arr.byteLength || 0), 0)
console.log({
  initAndCopyMs: Math.round(build),
  modelArrayBytes: bytes,
  centreBytes: field.centres.byteLength,
  medianDayMs: +((values[14] + values[15]) / 2).toFixed(2),
  maxDayMs: +values.at(-1).toFixed(2),
  updated: m.population.length,
  ...m.summary(),
})

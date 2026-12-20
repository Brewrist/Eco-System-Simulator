import { Community } from './model.js'
import { validate } from './data.js'

import { Field } from './field.js'
let model,
  field,
  follow = -1
self.onmessage = ({ data }) => {
  const { id, type } = data
  try {
    let result
    const transfer = []
    if (type === 'load') {
      model = new Community(data.cfg, data.snapshot)
      follow = -1
      field = new Field(model, data.snapshot?.field)
      result = model.summary()
    } else if (type === 'environment') {
      model.cfg = validate({ ...model.cfg, env: data.env })
      result = model.summary()
    } else if (type === 'advance') {
      const rows = []
      for (let i = 0; i < data.days; i++) {
        field.step()
        rows.push(model.summary())
      }
      result = rows
    } else if (type === 'follow') {
      model.describe(data.index)
      follow = data.index
      result = !!model.population[follow]
    } else if (type === 'inspect') {
      result = { ...model.describe(data.index), location: field.locate(data.index) }
    } else if (type === 'snapshot') {
      const population = model.population.slice()
      transfer.push(population.buffer)
      result = { population, ...model.summary(), field: field.snapshot() }
    } else throw Error('Unknown model operation.')
    const named = model.population.slice(0, model.cfg.species.length)
    const frame = type === 'advance' || type === 'load' || type === 'follow' ? field.packet(follow) : null
    self.postMessage({ id, result, named, frame }, [...transfer, named.buffer])
  } catch (error) {
    self.postMessage({ id, error: error.message })
  }
}

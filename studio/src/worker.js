import { Community } from './model.js'
import { validate } from './data.js'

let model
self.onmessage = ({ data }) => {
  const { id, type } = data
  try {
    let result
    const transfer = []
    if (type === 'load') {
      model = new Community(data.cfg, data.snapshot)
      result = model.summary()
    } else if (type === 'environment') {
      model.cfg = validate({ ...model.cfg, env: data.env })
      result = model.summary()
    } else if (type === 'advance') {
      const rows = []
      for (let i = 0; i < data.days; i++) {
        model.step()
        rows.push(model.summary())
      }
      result = rows
    } else if (type === 'inspect') {
      result = model.describe(data.index)
    } else if (type === 'snapshot') {
      const population = model.population.slice()
      transfer.push(population.buffer)
      result = { population, ...model.summary() }
    } else throw Error('Unknown model operation.')
    const named = model.population.slice(0, model.cfg.species.length)
    self.postMessage({ id, result, named }, [...transfer, named.buffer])
  } catch (error) {
    self.postMessage({ id, error: error.message })
  }
}

// IndexedDB structured clones the typed populations without expanding them into JSON.
function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('ecosim-studio-v1', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('runs')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
export async function archive(method, key, value) {
  const db = await open()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('runs', ['put', 'delete'].includes(method) ? 'readwrite' : 'readonly')
    const store = tx.objectStore('runs')
    const request =
      method === 'put'
        ? store.put(value, key)
        : method === 'getAllKeys'
          ? store.getAllKeys()
          : store[method](key)
    tx.oncomplete = () => {
      db.close()
      resolve(request.result)
    }
    tx.onabort = () => {
      db.close()
      reject(tx.error)
    }
  })
}
export function csv(rows) {
  return (
    [
      'day,producers,herbivores,predators,extant_species,temperature_C,humidity_pct,rain_mm_per_year,sun_hours,soil_fertility_pct,effective_temperature_C',
      ...rows.map((r) =>
        [
          r.day,
          ...r.totals,
          r.alive,
          r.env.temperature,
          r.env.humidity,
          r.env.rain,
          r.env.light,
          r.env.fertility,
          r.temperature,
        ].join(',')
      ),
    ].join('\r\n') + '\r\n'
  )
}
export function download(name, type, source) {
  const url = URL.createObjectURL(new Blob([source], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

// Only plain numeric tables are accepted. The first columns identify the series.
function readTable(text, columns) {
  const [header, ...lines] = text.trim().split(/\r?\n/)
  if (header.split(',').slice(0, columns.length).join(',') !== columns.join(',') || !lines.length)
    throw Error('Expected columns ' + columns.join(', ') + ' and at least one sample.')
  if (lines.length > 100000) throw Error('Maximum of 100,000 samples per table.')
  return lines.map((line, i) => {
    const parts = line.split(',').slice(0, columns.length)
    const values = parts.map(Number)
    if (
      parts.length !== columns.length ||
      parts.some((v) => !v.trim()) ||
      values.some((v) => !Number.isFinite(v) || v < 0 || v > Number.MAX_SAFE_INTEGER)
    )
      throw Error('Invalid numeric sample at line ' + (i + 2) + '.')
    return values
  })
}

export function compareObservations(text, history) {
  const samples = readTable(text, ['day', 'producers', 'herbivores', 'predators'])
  const days = new Map(history.map((r) => [r.day, r.totals]))
  const seen = new Set(),
    errors = [0, 0, 0]
  for (const [day, ...values] of samples) {
    if (!Number.isSafeInteger(day) || seen.has(day)) throw Error('Use one row per integer day.')
    const totals = days.get(day)
    if (!totals) throw Error('Day ' + day + ' is outside this run’s recorded range.')
    seen.add(day)
    values.forEach((v, i) => {
      errors[i] += Math.abs(v - totals[i])
    })
  }
  return { matched: seen.size, mae: errors.map((sum) => sum / seen.size) }
}

export function parseNative(text) {
  const samples = readTable(text, ['tick', 'time', 'population', 'avg_speed', 'avg_sight', 'avg_metabolism'])
  return samples.map(([tick, time, population, speed, sight, metabolism], i) => {
    if (
      !Number.isInteger(population) ||
      !Number.isInteger(tick) ||
      (i > 0 && (time <= samples[i - 1][1] || tick <= samples[i - 1][0]))
    )
      throw Error('Native samples must be ordered by tick and time with whole population counts.')
    return { day: time, totals: [population], speed, sight, metabolism }
  })
}

export const roles = ['Producer', 'Herbivore', 'Predator']
export const colors = ['#22865c', '#dd8b2f', '#6575da']
export const controls = {
  temperature: { label: 'Temperature', unit: '°C', min: -50, max: 60, icon: 'heat' },
  humidity: { label: 'Humidity', unit: '%', min: 0, max: 100, icon: 'drop' },
  rain: { label: 'Rainfall', unit: 'mm/yr', min: 0, max: 5000, icon: 'rain' },
  light: { label: 'Sunlight', unit: 'h/day', min: 0, max: 24, icon: 'sun' },
  fertility: { label: 'Soil fertility', unit: '%', min: 0, max: 100, icon: 'sprout' },
}
export const traits = {
  initial: ['Initial population', 1, 100000000],
  capacity: ['Carrying capacity', 1, 100000000],
  growth: ['Max growth (% / day)', 0, 50],
  loss: ['Base loss (% / day)', 0, 50],
  optimum: ['Optimal temp. (°C)', -60, 70],
  tolerance: ['Temp. tolerance (°C)', 1, 100],
  moisture: ['Optimal moisture (%)', 0, 100],
  pace: ['Travel per step (units)', 1, 20],
  sight: ['Search radius (units)', 10, 80],
}

export function wetness(env) {
  return 0.5 * env.humidity + (50 * env.rain) / (env.rain + 700)
}
export function makeSpecies(name, role, env, initial) {
  return {
    name,
    role,
    initial,
    capacity: Math.ceil(initial * 1.8),
    growth: [12, 8, 6][role],
    loss: [1.5, 1.1, 0.9][role],
    optimum: env.temperature,
    pace: role === 2 ? 13 : 9,
    sight: 78,
    tolerance: 18,
    moisture: Math.round(wetness(env)),
  }
}

function preset(biome, name, values, names, seed) {
  const env = Object.fromEntries(Object.keys(controls).map((k, i) => [k, values[i]]))
  const species = names.split('|').map((label, i) => {
    const role = [1, 2, 2, 1, 1, 2, 0, 0, 0][i]
    const s = makeSpecies(label, role, env, [63, 12, 21, 76, 110, 14, 131, 104, 192][i])
    s.pace = [11, 14, 12, 13, 7, 17, 9, 9, 9][i]
    s.sight = [67, 80, 72, 60, 48, 80, 78, 78, 78][i]
    s.optimum += i - 4
    s.tolerance = 14 + i
    s.growth += [-1, -1, 1, 2, 3, 0, -2, -1, 4][i]
    return s
  })
  return {
    version: 1,
    biome,
    name,
    env,
    species,
    seed,
    generated: 0,
    seasonality: 8,
    weather: 3,
    pressure: 100,
  }
}

export const presets = {
  forest: preset(
    'forest',
    'Temperate Forest',
    [18, 65, 1200, 12, 75],
    'Red deer|Gray wolf|Red fox|European hare|Wood mouse|Golden eagle|Scots pine|English oak|Meadow grass',
    42
  ),
  tundra: preset(
    'tundra',
    'Arctic Tundra',
    [-12, 54, 250, 8, 32],
    'Reindeer|Arctic wolf|Arctic fox|Arctic hare|Lemming|Snowy owl|Dwarf willow|Bearberry|Cotton grass',
    107
  ),
  rainforest: preset(
    'rainforest',
    'Tropical Rainforest',
    [27, 88, 3200, 12, 65],
    'Lowland tapir|Jaguar|Ocelot|Agouti|Capybara|Harpy eagle|Kapok tree|Rubber tree|Heliconia',
    807
  ),
  desert: preset(
    'desert',
    'Sonoran Desert',
    [32, 18, 190, 14, 24],
    'Desert bighorn|Bobcat|Kit fox|Jackrabbit|Kangaroo rat|Red-tailed hawk|Saguaro|Mesquite|Brittlebush',
    173
  ),
  volcanic: preset(
    'volcanic',
    'Volcanic Highlands',
    [24, 57, 1650, 11, 36],
    'Feral goat|Feral cat|Mongoose|Field cricket|House mouse|Short-eared owl|Tree fern|ʻŌhiʻa lehua|Pioneer moss',
    938
  ),
  savanna: preset(
    'savanna',
    'African Savanna',
    [26, 42, 780, 13, 56],
    'Plains zebra|Lion|Cheetah|Impala|Wildebeest|Leopard|Acacia|Baobab|Red oat grass',
    613
  ),
}

function number(value, min, max, field, integer = false) {
  if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value)))
    throw Error(`${field} must be ${integer ? 'an integer ' : ''}between ${min} and ${max}.`)
  return value
}
function label(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 60 || /[\x00-\x1f]/.test(value))
    throw Error('Use a name of 1 to 60 characters.')
  return value.trim()
}
// Return a canonical, allowlisted object. Untrusted imported keys never become UI fields.
export function validate(cfg) {
  if (cfg?.version !== 1 || typeof cfg.biome !== 'string' || !Object.hasOwn(presets, cfg.biome))
    throw Error('Choose an EcoSim Studio v1 setup file.')
  const env = {}
  for (const [key, c] of Object.entries(controls)) env[key] = number(cfg.env?.[key], c.min, c.max, c.label)
  if (!Array.isArray(cfg.species) || !cfg.species.length || cfg.species.length > 5000)
    throw Error('Include between 1 and 5,000 named species.')
  const seen = new Set()
  const species = cfg.species.map((s) => {
    const name = label(s.name)
    if (seen.has(name.toLowerCase())) throw Error('Species names must be unique.')
    seen.add(name.toLowerCase())
    const out = { name, role: number(s.role, 0, 2, 'Role', true) }
    for (const [key, [field, min, max]] of Object.entries(traits))
      out[key] = number(
        s[key] === undefined && key === 'pace'
          ? s.role === 2
            ? 13
            : 9
          : s[key] === undefined && key === 'sight'
            ? 78
            : s[key],
        min,
        max,
        field,
        ['initial', 'capacity'].includes(key)
      )
    return out
  })
  return {
    version: 1,
    name: label(cfg.name),
    biome: cfg.biome,
    env,
    species,
    seed: number(cfg.seed, 1, 4294967295, 'Seed', true),
    generated: number(cfg.generated, 0, 2_000_000, 'Generated species', true),
    seasonality: number(cfg.seasonality, 0, 35, 'Seasonal swing'),
    weather: number(cfg.weather, 0, 20, 'Weather variation'),
    pressure: number(cfg.pressure, 0, 300, 'Feeding pressure'),
  }
}

import { presets, traits, controls, roles, colors, makeSpecies, validate } from './data.js'
import { HabitatView, themes } from './view.js'
import { icon } from './icons.js'
import { plot } from './plot.js'
import { archive, download, csv, compareObservations, parseNative } from './storage.js'

const $ = (id) => document.getElementById(id)
const esc = (s) =>
  String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const fmt = (n) => Math.round(n).toLocaleString('en-US')
const habitat = new HabitatView($('world'))
let frame
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
const pending = new Map()
let serial = 0,
  named = [],
  cfg = validate(presets.forest),
  rows = [],
  playing = false,
  locked = false,
  dirty = false
let timer,
  busyTimer,
  resume = false,
  noticeTimer,
  chartPointer = null
const hiddenGroups = new Set()
const last = () => rows.at(-1)
const modal = $('modal')
function notice(message) {
  clearTimeout(noticeTimer)
  $('toast').textContent = message
  $('toast').hidden = false
  noticeTimer = setTimeout(() => ($('toast').hidden = true), 3800)
}
function report(e) {
  const err = $('error')
  if (modal.open && err) err.textContent = e.message
  else notice(e.message)
}
window.addEventListener('unhandledrejection', (e) => report(e.reason))
worker.onerror = (e) => {
  for (const p of pending.values()) p.reject(Error(e.message || 'Unable to start model worker.'))
  pending.clear()
  setPlay(false)
  notice('Model unavailable. Use the packaged HTML or serve over HTTP.')
}
worker.onmessage = ({ data }) => {
  const call = pending.get(data.id)
  pending.delete(data.id)
  if (data.error) call.reject(Error(data.error))
  else {
    named = data.named
    if (data.frame) frame = data.frame
    call.resolve(data.result)
  }
}
function ask(type, params = {}) {
  return new Promise((resolve, reject) => {
    pending.set(++serial, { resolve, reject })
    worker.postMessage({ id: serial, type, ...params })
  })
}
function setPlay(value) {
  clearTimeout(timer)
  playing = value
  habitat.play(value, Number($('speed').value))
  $('status').textContent = playing ? 'Running' : 'Paused'
  $('status').classList.toggle('live', playing)
  $('play').innerHTML = icon(playing ? 'pause' : 'play', 19)
  $('play').title = playing ? 'Pause' : 'Play'
  $('play').setAttribute('aria-label', $('play').title)
  if (playing) schedule()
}
function schedule() {
  clearTimeout(timer)
  if (playing && !locked)
    timer = setTimeout(
      () => advance(1),
      (1000 * (habitat.t < 1 ? 1 - habitat.t : 1)) / Number($('speed').value)
    )
}
let inFlight = Promise.resolve()
function advance(days, preview = false) {
  if (locked) return
  locked = true
  const env = { ...cfg.env }
  inFlight = ask('advance', { days })
    .then((samples) => {
      for (const sample of samples) rows.push({ ...sample, env })
      if (rows.length > 36501) rows.splice(0, rows.length - 36501)
      habitat.update(frame, playing || preview)
      refresh()
      if (!last().alive) setPlay(false)
    })
    .catch((e) => {
      setPlay(false)
      report(e)
    })
    .finally(() => {
      locked = false
      schedule()
    })
  return inFlight
}
async function load(config, save = null, preview = false) {
  const next = validate(config)
  close(false)
  setPlay(false)
  await inFlight
  document.querySelector('main').inert = true
  busyTimer = setTimeout(() => ($('busy').hidden = false), 120)
  try {
    const start = await ask('load', { cfg: next, snapshot: save?.snapshot })
    cfg = next
    rows = save?.rows ?? [{ ...start, env: { ...cfg.env } }]
    dirty = false
    $('name').textContent = cfg.name
    habitat.configure(cfg)
    zoom(1)
    habitat.update(frame, false)
    sliders()
    roster()
    refresh()
    if (preview) await advance(90, true)
    if (!save) setPlay(true)
  } finally {
    clearTimeout(busyTimer)
    $('busy').hidden = true
    document.querySelector('main').inert = false
  }
}

function redraw() {
  const days = Number($('window').value)
  plot($('graph'), days ? rows.slice(-days) : rows, hiddenGroups, chartPointer)
}
function refresh() {
  if (!last()) return
  $('day').textContent = 'Day ' + fmt(last().day)
  $('year').textContent = 'Year ' + fmt(Math.max(1, Math.ceil(last().day / 365)))
  document.querySelectorAll('[data-count]').forEach((el) => (el.textContent = fmt(named[el.dataset.count])))
  redraw()
}
function sliders() {
  $('sliders').innerHTML = Object.entries(controls)
    .map(
      ([key, c], i) => `
   <div class="field" style="--accent:${['#de7844', '#318ac1', '#5782bb', '#d79b16', '#438554'][i]}">
    <div class="fieldhead"><label for="${key}">${icon(c.icon)}${c.label}</label>
     <div class="value"><input id="n-${key}" type="number" min="${c.min}" max="${c.max}" step="any" aria-label="${c.label} value">${c.unit}</div>
    </div>
    <input id="${key}" type="range" min="${c.min}" max="${c.max}" step="1" aria-valuetext="${cfg.env[key]} ${c.unit}">
   </div>`
    )
    .join('')
  for (const [key, c] of Object.entries(controls)) {
    const range = $(key),
      input = $('n-' + key)
    function update(v) {
      input.value = range.value = v
      range.setAttribute('aria-valuetext', v + ' ' + c.unit)
      range.style.setProperty('--pct', (100 * (v - c.min)) / (c.max - c.min) + '%')
    }
    update(cfg.env[key])
    range.oninput = () => {
      update(range.valueAsNumber)
      changeEnv(key, range.valueAsNumber)
    }
    input.onchange = () => {
      if (!input.value || !input.validity.valid) {
        notice(`${c.label} must be between ${c.min} and ${c.max}.`)
        update(cfg.env[key])
      } else {
        changeEnv(key, input.valueAsNumber)
        update(input.valueAsNumber)
      }
    }
    input.onkeydown = (e) => {
      if (e.key === 'Enter') input.blur()
    }
  }
}
function changeEnv(key, value) {
  if (key) cfg.env[key] = value
  dirty = true
  habitat.background()
  habitat.paint()
  ask('environment', { env: cfg.env })
}
function portrait(s) {
  return `<span class="portrait role-${s.role}">${icon(s.role === 0 ? 'sprout' : s.role === 1 ? 'paw' : 'focus')}</span>`
}
function speciesRow(s, i) {
  return `<button class="species" data-edit="${i}">${portrait(s)}<span class="truncate">${esc(s.name)}<br><small>${roles[s.role]}</small></span>
   <strong data-count="${i}">${fmt(named[i])}</strong>${icon('right', 15)}</button>`
}
function roster() {
  $('nSpecies').textContent = fmt(cfg.species.length + cfg.generated)
  $('speciesList').innerHTML = cfg.species.slice(0, 4).map(speciesRow).join('')
}
let scale = 1,
  dx = 0,
  dy = 0,
  drag = null
function zoom(value, x = 0, y = 0) {
  scale = Math.min(4, Math.max(1, value))
  const clamp = (v, extent) => Math.sign(v) * Math.min(Math.abs(v), (extent * (scale - 1)) / 2)
  dx = clamp(x, $('viewport').clientWidth)
  dy = clamp(y, $('viewport').clientHeight)
  habitat.resize(scale, dx, dy)
  $('viewport').classList.toggle('grab', scale > 1)
  $('minus').disabled = scale <= 1
  $('plus').disabled = scale >= 4
}
function fit() {
  zoom(scale, dx, dy)
}
function expand() {
  const big = document.querySelector('.scene').classList.toggle('big')
  $('expand').innerHTML = icon(big ? 'shrink' : 'expand')
  $('expand').title = big ? 'Exit expanded view' : 'Expand view'
  $('expand').setAttribute('aria-label', $('expand').title)
  fit()
}
function layerMenu(show) {
  $('layerbox').hidden = !show
  $('layers').setAttribute('aria-expanded', String(show))
}
function initViewer() {
  $('plus').onclick = () => zoom(scale + 0.5, dx, dy)
  $('minus').onclick = () => zoom(scale - 0.5, dx, dy)
  $('center').onclick = () => zoom(1)
  $('expand').onclick = expand
  $('layers').onclick = () => layerMenu($('layerbox').hidden)
  for (const [id, key] of Object.entries({
    gridSwitch: 'grid',
    targetSwitch: 'targets',
    trailSwitch: 'trails',
    riverSwitch: 'water',
  })) {
    $(id).onchange = () => {
      habitat[key] = $(id).checked
      habitat.background()
      habitat.paint()
    }
  }
  const view = $('viewport')
  const coords = (e) => {
    const r = view.getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top]
  }
  view.onpointerdown = (e) => {
    if (e.target !== $('world')) return
    if (scale > 1) view.setPointerCapture(e.pointerId)
    drag = { x: e.clientX, y: e.clientY, dx, dy, moved: false }
  }
  view.onpointermove = (e) => {
    if (drag && scale > 1) {
      const x = e.clientX - drag.x,
        y = e.clientY - drag.y
      if (Math.hypot(x, y) > 4) drag.moved = true
      if (drag.moved) zoom(scale, drag.dx + x, drag.dy + y)
    } else if (e.target === $('world') && e.pointerType === 'mouse') habitat.pick(...coords(e))
  }
  view.onpointerup = (e) => {
    if (drag && !drag.moved) habitat.pick(...coords(e), true)
    drag = null
  }
  view.onlostpointercapture = view.onpointercancel = () => (drag = null)
  view.onpointerleave = () => {
    habitat.hover = null
    habitat.paint()
    drag = null
  }
  new ResizeObserver(fit).observe(view)
  $('play').onclick = () => setPlay(!playing)
  $('step').onclick = () => {
    setPlay(false)
    inFlight.then(() => advance(1))
  }
  $('speed').onchange = () => {
    habitat.play(playing, Number($('speed').value))
    schedule()
  }
  $('restart').onclick = () =>
    confirmLoad(
      cfg,
      'Restart simulation?',
      'Start at day 0 with your current environment and species. This clears the current chart.',
      'Restart'
    )
  $('resetEnv').onclick = () => {
    cfg.env = { ...presets[cfg.biome].env }
    sliders()
    changeEnv()
    notice('Preset environment restored.')
  }
  $('legend').innerHTML = roles
    .map(
      (r, i) =>
        `<button aria-pressed="true" data-group="${i}"><i class="dot" style="--dot:${colors[i]}"></i>${r}s</button>`
    )
    .join('')
  $('legend').onclick = (e) => {
    const btn = e.target.closest('button')
    if (!btn) return
    const g = +btn.dataset.group
    if (hiddenGroups.has(g)) hiddenGroups.delete(g)
    else if (hiddenGroups.size < 2) hiddenGroups.add(g)
    btn.setAttribute('aria-pressed', String(!hiddenGroups.has(g)))
    redraw()
  }
  $('graph').onpointermove = (e) => {
    chartPointer = e.offsetX
    redraw()
  }
  $('graph').onpointerleave = () => {
    chartPointer = null
    redraw()
  }
  new ResizeObserver(redraw).observe($('graph'))
  $('window').onchange = redraw
}

function show(title, body, wide = false) {
  if (!modal.open) {
    resume = playing
    setPlay(false)
  }
  modal.classList.toggle('wide', wide)
  $('dialogBody').innerHTML = `<div class="between dlghead"><h2 id="dialogTitle">${title}</h2>
    <button class="square" id="dismiss" aria-label="Close">${icon('close', 22)}</button></div>${body}<p role="alert" id="error"></p>`
  $('dismiss').onclick = () => close()
  if (!modal.open) modal.showModal()
  modal.scrollTop = 0
}
function close(restore = true) {
  modal.close()
  if (restore && resume) setPlay(true)
  resume = false
}
function confirmLoad(next, title, message, action, save = null) {
  show(
    title,
    `<p>${message}</p><div class="end"><button class="outline" id="cancel">Cancel</button><button class="primary" id="apply">${action}</button></div>`
  )
  $('cancel').onclick = () => close()
  $('apply').onclick = () => load(next, save)
}
function replace(next, save = null) {
  if (dirty || last()?.day > 0)
    confirmLoad(
      next,
      'Open ' + esc(next.name) + '?',
      'This replaces the current run. Any unsaved progress will be lost.',
      'Open ecosystem',
      save
    )
  else load(next, save)
}
function library() {
  show(
    'Ecosystems',
    `<p>Choose a starting habitat. You can change its climate, species and population settings.</p>
    <div class="tiles">${Object.values(presets)
      .map(
        (p) => `<button class="tile" data-preset="${p.biome}">
      <span class="biome" data-biome="${p.biome}">${icon(p.biome === 'forest' ? 'tree' : p.biome === 'rainforest' ? 'rain' : p.biome === 'tundra' ? 'drop' : p.biome === 'volcanic' ? 'heat' : p.biome === 'desert' ? 'sun' : 'sprout', 24)}</span><b>${p.name}</b><small>${p.env.temperature} °C &nbsp; · &nbsp; ${fmt(p.env.rain)} mm/yr</small></button>`
      )
      .join('')}</div>
    <div class="between"><button class="outline" id="import">${icon('load')}Import setup</button>
    <button id="local">My saves ${icon('arrow')}</button></div>`,
    true
  )
  document
    .querySelectorAll('[data-preset]')
    .forEach((el) => (el.onclick = () => replace(presets[el.dataset.preset])))
  $('local').onclick = saves
  $('import').onclick = () => $('file').click()
}
async function saves() {
  show('My saves', '<p>Loading local saves…</p>')
  const names = await archive('getAllKeys')
  if (!modal.open || $('dialogTitle').textContent !== 'My saves') return
  show(
    'My saves',
    `<p>Saved in this browser on this device. Export a setup to keep a portable copy.</p>
   <div class="saved">${names.map((n, i) => `<div class="between"><button class="truncate" data-open="${i}">${icon('folder')}<span class="truncate">${esc(n)}</span></button><button class="square" aria-label="Delete ${esc(n)}" data-delete="${i}">${icon('trash')}</button></div>`).join('') || '<p>No saved ecosystems yet.</p>'}</div>
   <button class="primary" id="newSave">${icon('save')}Save current ecosystem</button>`
  )
  $('newSave').onclick = saveForm
  document.querySelectorAll('[data-open]').forEach(
    (el) =>
      (el.onclick = async () => {
        const state = await archive('get', names[el.dataset.open])
        if (state) replace(validate(state.cfg), state)
        else throw Error('Save no longer available.')
      })
  )
  document.querySelectorAll('[data-delete]').forEach(
    (el) =>
      (el.onclick = () => {
        const name = names[el.dataset.delete]
        show(
          'Delete save?',
          `<p>Remove “${esc(name)}” from this browser? This cannot be undone.</p>
      <div class="end"><button class="outline" id="cancel">Cancel</button><button class="danger" id="remove">Delete</button></div>`
        )
        $('cancel').onclick = saves
        $('remove').onclick = async () => {
          await archive('delete', name)
          saves()
        }
      })
  )
}
function saveForm() {
  show(
    'Save ecosystem',
    `<form id="saveForm">
    <label>Ecosystem name<input id="saveName" autofocus maxlength="60" required value="${esc(cfg.name)}"></label>
    <p>Save the setup, current populations and recorded days in this browser. Open a save to resume from this day.</p>
    <div class="end"><button class="primary" id="store">${icon('save')}Save ecosystem</button></div></form>`
  )
  const input = $('saveName'),
    btn = $('store')
  input.select()
  let overwrite = null
  input.oninput = () => {
    overwrite = null
    btn.textContent = 'Save ecosystem'
    $('error').textContent = ''
  }
  $('saveForm').onsubmit = async (e) => {
    e.preventDefault()
    const next = validate({ ...cfg, name: input.value })
    const key = next.name
    btn.disabled = true
    input.disabled = true
    try {
      if (overwrite !== key && (await archive('getAllKeys')).includes(key)) {
        overwrite = key
        btn.textContent = 'Replace save'
        throw Error('That name is in use. Choose a new name or confirm replacement.')
      }
      await inFlight
      const snapshot = await ask('snapshot')
      if (!btn.isConnected || !modal.open) return
      await archive('put', key, { cfg: next, snapshot, rows })
      cfg.name = key
      dirty = false
      $('name').textContent = key
      close()
      notice('Saved “' + key + '” to My saves.')
    } catch (error) {
      report(
        error.name === 'QuotaExceededError'
          ? Error('Browser storage is full. Export a setup or remove old saves.')
          : error
      )
    } finally {
      btn.disabled = false
      input.disabled = false
    }
  }
}
function exportsMenu() {
  show(
    'Export',
    `<div class="menu">
    <button id="json">${icon('file', 22)}<span>Setup · JSON<small>Current inputs and seed for a fresh run from day 0.</small></span>${icon('export')}</button>
    <button id="csv">${icon('chart', 22)}<span>Daily results · CSV<small>Group counts, species remaining and environment by day.</small></span>${icon('export')}</button></div>`
  )
  const base = cfg.name.replace(/[^a-z0-9_-]+/gi, '-') + '-day-' + last().day
  $('json').onclick = () => {
    download(base + '.json', 'application/json', JSON.stringify(cfg, null, 2))
    close()
  }
  $('csv').onclick = () => {
    download(base + '.csv', 'text/csv', csv(rows))
    close()
  }
}
function numberField(key, label, value, min, max, step = 'any') {
  return `<label>${label}<input type="number" required name="${key}" value="${value}" min="${min}" max="${max}" step="${step}"></label>`
}
function settings() {
  show(
    'Run settings',
    `<form id="settingsForm"><div class="fields">
    ${numberField('seed', 'Random seed', cfg.seed, 1, 4294967295, 1)}
    ${numberField('seasonality', 'Seasonal swing (± °C)', cfg.seasonality, 0, 35)}
    ${numberField('weather', 'Daily variation (± °C)', cfg.weather, 0, 20)}
    ${numberField('pressure', 'Feeding pressure (%)', cfg.pressure, 0, 300)}
    ${numberField('generated', 'Generated species', cfg.generated, 0, 2000000, 1)}</div>
    <p>Add up to 2,000,000 synthetic species alongside your named species. Above 12,000 individuals the field switches to moving species centres with density for the full community. Larger runs need more memory and may be slow on mobile.</p>
    <p>Use the same seed to repeat the weather and generated community. For constant temperature, set both seasonal swing and daily variation to zero.</p>
    <div class="end"><button class="primary">Apply &amp; restart</button></div></form>`
  )
  $('settingsForm').onsubmit = (e) => {
    e.preventDefault()
    const values = Object.fromEntries([...new FormData(e.target)].map(([k, v]) => [k, Number(v)]))
    load({ ...cfg, ...values })
  }
}
async function track(index) {
  const alive = await ask('follow', { index })
  if (!alive) throw Error('This species has gone extinct.')
  if (!modal.open) return
  const a = frame.agents.find((agent) => agent.species === index)
  if (!a) throw Error('Could not locate that species.')
  habitat.update(frame, false)
  habitat.selected = a.id
  zoom(1)
  close()
  $('viewport').scrollIntoView({ block: 'center', behavior: 'smooth' })
}
function edit(i) {
  const original = cfg.species[i]
  const s = original ?? makeSpecies('', 1, cfg.env, 100)
  show(
    original ? 'Edit species' : 'Add species',
    `<form id="editor">
    <div class="fields"><label>Species name<input required maxlength="60" name="name" placeholder="Common or scientific name" value="${esc(s.name)}"></label>
    <label>Feeding group<select name="role">${roles.map((r, j) => `<option value="${j}" ${s.role === j ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
    ${Object.entries(traits)
      .map(([k, [label, min, max]]) =>
        numberField(k, label, s[k], min, max, ['initial', 'capacity'].includes(k) ? 1 : 'any')
      )
      .join('')}</div>
    <p>Edits restart at day 0. Travel and search settings apply to animals. Plants stay rooted.</p>
    ${original && named[i] ? '<button id="track" type="button" class="outline">Track in habitat</button>' : ''}
    <div class="end">${original && cfg.species.length > 1 ? '<button class="danger" id="remove" type="button">Remove</button>' : ''}
    <button class="primary">${original ? 'Apply' : 'Add'} &amp; restart</button></div></form>`
  )
  if ($('track')) $('track').onclick = () => track(i)
  const showMotion = () => {
    for (const key of ['pace', 'sight'])
      $('editor').elements[key].parentElement.hidden = $('editor').elements.role.value === '0'
  }
  $('editor').elements.role.onchange = showMotion
  showMotion()
  if ($('remove'))
    $('remove').onclick = () =>
      confirmLoad(
        { ...cfg, species: cfg.species.filter((_, j) => j !== i) },
        'Remove ' + esc(s.name) + '?',
        'This will remove the species and reset the simulation to day 0.',
        'Remove & restart'
      )
  $('editor').onsubmit = (e) => {
    e.preventDefault()
    const species = [...cfg.species]
    const values = Object.fromEntries(
      [...new FormData(e.target)].map(([k, v]) => [k, k === 'name' ? v : Number(v)])
    )
    species[original ? i : species.length] = values
    load({ ...cfg, species })
  }
}
function browse() {
  show(
    'Species',
    `<div class="between"><input type="search" id="search" placeholder="Search named species" aria-label="Search named species">
    <button class="primary" id="another">${icon('plus')}Add species</button></div>
    ${cfg.generated ? `<form id="lookup" class="lookup"><label>Generated species ID (1–${fmt(cfg.generated)})<input name="id" type="number" value="1" min="1" max="${cfg.generated}" required></label><button class="outline">Inspect</button></form><p id="result"></p>` : ''}
    <div id="matches"></div><div class="between" id="page"></div>`
  )
  $('another').onclick = () => edit()
  function list(page = 0) {
    const matches = cfg.species
      .map((s, i) => i)
      .filter((i) => cfg.species[i].name.toLowerCase().includes($('search').value.trim().toLowerCase()))
    $('matches').innerHTML =
      matches
        .slice(page * 10, page * 10 + 10)
        .map((i) => speciesRow(cfg.species[i], i))
        .join('') || '<p>No matching species.</p>'
    $('page').innerHTML =
      matches.length > 10
        ? `<button id="prev" ${page ? '' : 'disabled'}>Previous</button>Page ${page + 1} of ${Math.ceil(matches.length / 10)}<button id="next" ${(page + 1) * 10 >= matches.length ? 'disabled' : ''}>Next</button>`
        : ''
    if ($('prev')) {
      $('prev').onclick = () => list(page - 1)
      $('next').onclick = () => list(page + 1)
    }
  }
  list()
  $('search').oninput = () => list()
  if ($('lookup'))
    $('lookup').onsubmit = async (e) => {
      e.preventDefault()
      const index = cfg.species.length + Number(new FormData(e.target).get('id')) - 1
      const s = await ask('inspect', { index })
      if ($('result'))
        $('result').textContent =
          `${s.name} · ${fmt(s.current)} now · ${fmt(s.initial)} initially · Capacity ${fmt(s.capacity)} · Optimal temperature ${s.optimum.toFixed(1)} °C · Growth ${s.growth.toFixed(2)}% per day`
      if (s.current && $('result')) {
        $('result').insertAdjacentHTML(
          'beforeend',
          ' <button id="track" class="outline">Track in habitat</button>'
        )
        $('track').onclick = () => track(index)
      }
    }
}

function analytics() {
  const row = last()
  show(
    'Run analytics',
    `<p>${esc(cfg.name)} · Day ${fmt(row.day)} · Seed ${cfg.seed}</p>
    <div class="stats">${['Total population', 'Extant species', 'Extinctions'].map((label, i) => `<div>${label}<b>${fmt([row.totals.reduce((a, b) => a + b), row.alive, named.length + cfg.generated - row.alive][i])}</b></div>`).join('')}</div>
    <h3>Abundance by feeding group</h3><p>Effective temperature on day ${fmt(row.day)} was ${row.temperature.toFixed(2)} °C.</p><div class="plot"><canvas id="detail" role="img"></canvas><div class="tip" hidden></div></div>
    <table><thead><tr><th>Group</th><th>Day ${rows[0].day}</th><th>Now</th><th>Peak</th></tr></thead><tbody>
    ${roles.map((r, i) => `<tr><td><i class="dot" style="--dot:${colors[i]}"></i> ${r}s</td><td>${fmt(rows[0].totals[i])}</td><td>${fmt(row.totals[i])}</td><td>${fmt(rows.reduce((a, b) => Math.max(a, b.totals[i]), 0))}</td></tr>`).join('')}
    </tbody></table>
    <div class="end"><button id="compare" class="outline">Compare data</button><button id="getCSV" class="outline">${icon('export')}Export CSV</button></div>`,
    true
  )
  $('compare').onclick = compareData
  const detail = $('detail')
  plot(detail, rows)
  detail.onpointermove = (e) => plot(detail, rows, new Set(), e.offsetX)
  detail.onpointerleave = () => plot(detail, rows)
  $('getCSV').onclick = () => download('ecosim-day-' + row.day + '.csv', 'text/csv', csv(rows))
}
function help() {
  show(
    'Model guide',
    `<h3>Explore the forest</h3>
    <p>The first forest opens after 90 computed days so you can see trends. Restart for day 0. At 1×, the model advances roughly one day per second. Space plays or pauses. Zoom in and drag to pan. Hover or tap to inspect an organism. Tap again to release it. The dotted ring shows search range. A line points to the current target or threat.</p>
    <h3>What changes each day</h3>
    <p>Each species has one population. Plants depend on light and soil. Herbivores share plant resources and predators share herbivores. Temperature, moisture, crowding and feeding losses affect the daily update. Counts are rounded for display.</p>
    <p>Temperature is a baseline with seasonal variation and seeded daily fluctuations set in Advanced settings. Rainfall is an annual input to a moisture index. Feeding pressure scales grazing and predation losses.</p>
    <h3>Repeat a run</h3>
    <p>Environment edits apply on the next day. Changes to species or run settings restart the model. Save to resume locally. JSON captures the current setup, and CSV includes conditions for up to 36,501 recorded days.</p>
    <h3>Scope and limits</h3>
    <p>This is an illustrative population model. Names, traits and interactions are examples without field calibration. The field tracks rounded individuals, with local feeding, escape and water seeking. Above 12,000 individuals the run switches to species centres and density. This mode omits individual encounters. Neither mode models genetics or a calibrated food web. Use measured data and validate against independent observations before drawing real-world conclusions.</p>`
  )
}

document
  .querySelectorAll('[data-icon]')
  .forEach((el) => el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)))
$('choose').insertAdjacentHTML('beforeend', icon('down', 23))
$('layers').insertAdjacentHTML('beforeend', icon('down', 15))
$('library').onclick = $('choose').onclick = library
$('analytics').onclick = analytics
$('sim').onclick = () => window.scrollTo({ top: 0, behavior: 'smooth' })
$('saves').onclick = saves
$('save').onclick = saveForm
$('export').onclick = exportsMenu
$('browse').onclick = browse
$('add').onclick = () => edit()
$('settings').onclick = $('advanced').onclick = settings
$('notes').onclick = $('help').onclick = help
$('file').onchange = async (e) => {
  const file = e.target.files[0]
  if (!file) return
  e.target.value = ''
  if (file.size > 4_000_000) throw Error('Setup exceeds 4 MB.')
  const cfg = validate(JSON.parse(await file.text()))
  replace(cfg)
}
modal.oncancel = (e) => {
  e.preventDefault()
  close()
}
modal.onclick = (e) => {
  if (e.target === modal) close()
}
document.addEventListener('click', (e) => {
  if (!e.target.closest('.topleft')) layerMenu(false)
  const item = e.target.closest('[data-edit]')
  if (item) edit(Number(item.dataset.edit))
})
document.addEventListener('keydown', (e) => {
  if (modal.open) return
  if (e.key === 'Escape') {
    if (habitat.selected) habitat.clear()
    else if (!$('layerbox').hidden) layerMenu(false)
    else if (document.querySelector('.scene.big')) expand()
  }
  if (e.code === 'Space' && e.target === document.body) {
    e.preventDefault()
    setPlay(!playing)
  }
})

function compareData() {
  show(
    'Compare data',
    `<h3>Observations or a reference run</h3>
    <p>Use comparable counts with one row per observed day. Start your CSV with <code>day,producers,herbivores,predators</code>. All days must fall between ${rows[0].day} and ${last().day}. You can also use a previous Studio export.</p>
    <button id="observations" class="primary">${icon('load')}Compare CSV</button>
    <input id="reference" type="file" accept=".csv,text/csv" hidden>
    <div id="comparison" aria-live="polite"></div>
    <h3>Individual organism model</h3>
    <p>View a separate CSV from the C++ simulator. Its clock runs in seconds, so this chart stays separate from the daily population model.</p>
    <button id="native" class="outline">${icon('chart')}Open C++ results</button>
    <div class="end"><button id="back">Back to analytics</button></div>`
  )
  $('back').onclick = analytics
  const input = $('reference')
  $('observations').onclick = () => {
    input.dataset.type = 'observations'
    input.click()
  }
  $('native').onclick = () => {
    input.dataset.type = 'native'
    input.click()
  }
  input.onchange = async () => {
    const file = input.files[0]
    if (!file) return
    input.value = ''
    $('error').textContent = ''
    $('comparison').replaceChildren()
    if (file.size > 16000000) throw Error('CSV exceeds 16 MB.')
    const text = await file.text()
    if (!input.isConnected || !modal.open) return
    if (input.dataset.type === 'native') {
      const samples = parseNative(text)
      const end = samples.at(-1)
      show(
        'C++ simulation results',
        `<p>${esc(file.name)} · ${fmt(samples.length)} samples · ${end.day} seconds</p>
       <h3>Population by sample</h3><div class="plot"><canvas data-mode="native" id="nativePlot" role="img"></canvas><div class="tip" hidden></div></div>
       <p>Horizontal labels give elapsed seconds. Points are spaced by sample index.</p>
       <table><thead><tr><th>Final population</th><th>Mean speed</th><th>Mean sight</th><th>Mean metabolism</th></tr></thead>
       <tbody><tr><td>${fmt(end.totals[0])}</td><td>${end.speed.toFixed(2)}</td><td>${end.sight.toFixed(2)}</td><td>${end.metabolism.toFixed(4)}</td></tr></tbody></table>
       <div class="end"><button id="back">Back to analytics</button></div>`,
        true
      )
      const graph = $('nativePlot')
      plot(graph, samples)
      graph.onpointermove = (e) => plot(graph, samples, new Set(), e.offsetX)
      graph.onpointerleave = () => plot(graph, samples)
      $('back').onclick = analytics
    } else {
      const { matched, mae } = compareObservations(text, rows)
      $('comparison').innerHTML = `<h3>Mean absolute error</h3>
       <p>${esc(file.name)} · ${fmt(matched)} matching days. Each value is the average absolute difference in counts.</p>
       <div class="stats">${mae.map((v, i) => `<div>${roles[i]}s<b>${v.toFixed(2)}</b></div>`).join('')}</div>`
    }
  }
}

function applyTheme(key) {
  const t = themes[key]
  document.documentElement.dataset.theme = key
  document.querySelector('meta[name=theme-color]').content = t.accent
  $('themeName').textContent = t.label
  colors.splice(0, 3, ...t.roles)
  colors.forEach((v, i) => document.documentElement.style.setProperty('--role' + i, v))
  const labels = roles
    .map((r, i) => `<span><i class="dot" style="--dot:var(--role${i})"></i>${r}s</span>`)
    .join('')
  $('fieldKey').innerHTML = labels + '<small>Tap an organism to track it</small>'
  document.querySelectorAll('#legend i').forEach((el, i) => el.style.setProperty('--dot', colors[i]))
  habitat.background()
  habitat.paint()
  redraw()
}
$('theme').onclick = () => {
  show(
    'Color theme',
    `<div class="palette">${Object.entries(themes)
      .map(
        ([key, t]) =>
          `<button data-choice="${key}" data-theme="${key}" aria-pressed="${document.documentElement.dataset.theme === key}"><span class="swatches"></span>${t.label} ${document.documentElement.dataset.theme === key ? icon('check') : ''}</button>`
      )
      .join('')}</div>`
  )
  for (const el of document.querySelectorAll('[data-choice]'))
    el.onclick = () => {
      applyTheme(el.dataset.choice)
      close()
      try {
        localStorage.setItem('ecosim-theme', el.dataset.choice)
      } catch {
        notice('Theme applied for this visit.')
      }
    }
}
initViewer()
let preference
try {
  preference = localStorage.getItem('ecosim-theme')
} catch {
  preference = null
}
applyTheme(Object.hasOwn(themes, preference) ? preference : 'lagoon')
load(cfg, null, true)

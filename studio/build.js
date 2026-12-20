// Generate one offline HTML file from these dependency-free modules.
// Each module uses named imports. Keep this deliberately narrow build step checked.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { Script } from 'node:vm'
import { presets } from './src/data.js'

const text = (path) => readFileSync(path, 'utf8')
const image = (id) => 'data:image/webp;base64,' + readFileSync('assets/' + id + '.webp').toString('base64')
const combine = (names) =>
  names
    .map((name) =>
      text('src/' + name + '.js')
        .replace(/^import .*$/gm, '')
        .replace(/^export /gm, '')
    )
    .join('\n')
const model = combine(['data', 'model', 'worker'])
const app = combine(['data', 'icons', 'storage', 'plot', 'app'])
  .replace(
    /new Worker\(new URL\('\.\/worker\.js',\s*import\.meta\.url\),\s*\{\s*type:\s*'module'\s*\}\)/,
    'new Worker(URL.createObjectURL(new Blob([workerCode],{type:"text/javascript"})))'
  )
  .replace(/'\.\/assets\/'\s*\+\s*id\s*\+\s*'\.webp'/, 'pictures[id]')
new Script(model)
new Script(app)
if (!app.includes('pictures[id]')) throw Error('Unexpected picture loader.')
const images = Object.fromEntries(Object.keys(presets).map((id) => [id, image(id)]))
const js = `const pictures=${JSON.stringify(images)};\nconst workerCode=${JSON.stringify(model)};\n${app}`
const css = text('style.css').replace('./assets/specimens.webp', image('specimens'))
const html = text('index.html')
  .replace('<link rel="stylesheet" href="./style.css">', () => '<style>' + css + '</style>')
  .replace(
    '<script type="module" src="./src/app.js"></script>',
    () => '<script type="module">' + js + '</script>'
  )
if (html.includes('src="./src') || html.includes('href="./style')) throw Error('Incomplete build.')
mkdirSync('dist', { recursive: true })
writeFileSync('dist/EcoSim.html', html)
console.log('Built dist/EcoSim.html')

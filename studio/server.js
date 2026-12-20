import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
const types = { html: 'text/html', css: 'text/css', js: 'text/javascript' }
const port = Number(process.env.PORT || 4173)
createServer(async (req, res) => {
  if (req.url === '/favicon.ico') {
    res.writeHead(204).end()
    return
  }
  const path = req.url === '/' ? 'index.html' : req.url.slice(1)
  if (!/^(index\.html|style\.css|src\/[a-z]+\.js)$/.test(path)) {
    res.writeHead(404).end()
    return
  }
  try {
    const data = await readFile(new URL('./' + path, import.meta.url))
    res.writeHead(200, { 'Content-Type': types[path.split('.').pop()], 'Cache-Control': 'no-cache' })
    res.end(data)
  } catch {
    res.writeHead(404).end()
  }
}).listen(port, '127.0.0.1', () => console.log('EcoSim at http://127.0.0.1:' + port))

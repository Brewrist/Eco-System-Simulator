# EcoSim Studio

An interactive, local-first population simulator. Start in a temperate forest, Arctic tundra, volcanic highlands, tropical rainforest, Sonoran desert or African savanna. Each habitat supplies editable environmental conditions and nine example species. All parameters are illustrative.

## Run or publish

Use Node 22 or newer from this directory. There are no package dependencies to install.

```sh
npm start
```

Open [the local simulator](http://127.0.0.1:4173/). The opening forest has already run for 365 model days. Restart to begin at day 0. Use Space to pause or resume when focus is outside a control. The step button advances a single day. Zoom and drag to explore the illustration.

```sh
npm test
npm run bench
npm run build
```

The build writes `dist/EcoSim.html`. Open it directly in a modern browser with JavaScript, Web Workers and IndexedDB. No network connection or backend is needed. For a static site, serve the original `index.html`, `style.css`, `src/` and `assets/` together over HTTPS. Keep their relative paths intact. Use the modular version if your hosting policy disallows inline scripts or blob workers. The local development server binds to loopback only.

## Repeat an experiment

1. Pick a starting habitat in **Ecosystems**. Set temperature, humidity, annual rain, daily sunlight and soil fertility. Use the value fields for precise changes.
2. In **Advanced settings**, choose a seed. Set seasonal swing and daily variation to zero for a constant temperature. Pressure scales consumption losses. A higher speed requests more fixed one-day updates.
3. Select **Add species** or open an existing species. Enter starting abundance, capacity, daily growth and loss, temperature optimum and tolerance, and moisture optimum. Species and run settings restart the clock. Live environment edits take effect on the following day.
4. Choose **Save ecosystem** for a named local checkpoint. **My saves** restores population state, history and inputs. These saves live in this browser's storage, scoped to its origin. Clearing site data, switching browsers or moving an offline file may make saves unavailable. Confirm before replacing or deleting a save.
5. **Export** the starting setup as JSON before making interventions. A setup records current inputs, seed and model version. It starts from day 0 and omits run history. Import it through **Ecosystems**. For an intervention run, also export daily results as CSV to retain the sequence of applied conditions. Day 0 is the initial state.
6. In **Analytics → Compare data**, load another exported CSV or a table starting with `day,producers,herbivores,predators`. Each observed day must occur once and be in the retained range. Use comparable units, location, sampling effort and time windows. The result is mean absolute count error per group over those days. This tool does no fitting or statistical inference.

**Open C++ results** displays separate, seconds-based runs from the native individual-organism simulator. It reads numeric CSV beginning with `tick,time,population,avg_speed,avg_sight,avg_metabolism`. The browser does not execute the native core. Its population model and the native model answer different questions.

## Scale and limits

**Advanced settings → Generated species** adds up to 2,000,000 synthetic populations to 1–5,000 separately named ones. **View all species** searches named species and inspects generated ones by ID. Generated species have stable traits per biome, seed and ID. They have no taxonomic identities. The renderer displays representatives for up to three feeding groups. Marker positions and landscapes are illustrations. Individual locations are never inferred.

The worker uses a 64-bit abundance, six 32-bit traits and one role byte per population. The principal arrays occupy 33 bytes per species. Browser, artwork, checkpoints, temporary allocations and chart memory add overhead. A load may temporarily need two communities. History retains up to 36,501 aggregate daily rows. A mobile device may run out of memory at high counts.

On one AMD Ryzen 7 5700X with Node v26.13.1, `node tests/bench.js` reported 2,000,009 updated populations, 66,000,297 model-array bytes, median 31.43 ms and maximum 33.16 ms per simulated day over 30 timed updates after five warmups. This measures the population kernel without rendering. Browser throughput varies.

See [the model specification](MODEL.md) for equations and evidence needed before scientific use.

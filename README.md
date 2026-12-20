# EcoSim

Explore population dynamics in six editable habitats. Start with a forest, tundra, rainforest, desert, savanna or volcanic landscape. Adjust the environment, create species, save checkpoints and compare a run with observations.

Follow individual grazers, hunters and plants in the live habitat. Toggle movement trails and targets, inspect feeding and hydration, or switch between Lagoon, Daylight, Dusk and Ember. Studio uses code and browser drawing primitives throughout.

## Launch Studio

Install Node.js 22 or newer, then run these commands from the repository root.

```sh
cd studio
npm start
```

Open [EcoSim at localhost](http://127.0.0.1:4173/). No package installation is required. To make a portable single-file edition, run `npm run build` from the same directory and open `dist/EcoSim.html`.

- [Using, testing and deploying Studio](studio/README.md)
- [Equations, assumptions and limitations](studio/MODEL.md)
- [Historical individual-organism simulator notes](studio/LEGACY.md)

Studio models a population for each species. Its presets are uncalibrated examples for exploring hypotheses. A real ecosystem study requires site-specific data, independent validation and potentially different equations. The earlier individual-organism simulation is preserved separately.

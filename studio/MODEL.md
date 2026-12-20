# Studio population model v1

This discrete-time model is an exploratory tool. Preset names, starting counts and rates are examples. No field observations were used to estimate them. All species in each feeding group draw on one shared resource pool. One day is one synchronous update. Display rounding never feeds back into the calculation.

## Daily forcing

Let t be the zero-based update index, T the temperature baseline in °C, A the seasonal swing, J the daily variation, H humidity in percent, R rain in mm per year, L light hours and F soil fertility in percent. The function u is a seeded uniform draw indexed by day. Its integer mix and the lane assignments are in [model.js](src/model.js).

```
temperature = T + A sin(2πt / 365) + J (2u − 1)
moisture = 0.5 H + 50 R / (R + 700)
fit = 1 / (1 + ((temperature − optimum) / tolerance)²
             + ((moisture − preferredMoisture) / 35)²)
```

Daily results include the baseline, effective temperature used for the update and all four other environmental inputs. Day 0 reports the baseline. Moisture is a dimensionless index. A fixed temperature requires A and J both zero.

## Population update

Let P, H and C below denote the starting abundances summed across producers, herbivores and predators respectively. Here H is the herbivore total. Let q be the feeding pressure percentage divided by 100.

| Group | Resource multiplier f | Consumption loss p |
| --- | --- | --- |
| Producer | L / (L + 5) × (0.28 + 0.92 F / 100) | 0.042 q H / (P + H + 1) |
| Herbivore | P / (P + 0.55 H + 1) | 0.095 q C / (H + C + 1) |
| Predator | H / (H + 1.6 C + 1) | 0 |

For abundance N, capacity K and daily rates g and m (each divided by 100), compute

```
b = g × f × fit
d = m + p + 0.055 (1 − fit) + starvation
starvation = 0 for producers, 0.026 (1 − f) otherwise
next = N (1 + b) / (1 + d + b N / K)
```

Values below 0.5 become zero and stay extinct. Capacity controls density dependence. It is possible to initialize above capacity. All populations read the same beginning-of-day totals. Updates are linear in the number of species. The seed, order, model version and environmental inputs must match for replay. The same runtime is recommended for exact floating-point comparisons.

## Scientific boundaries

Grazing and predation are aggregated pressures. Food flux is not mass-balanced. Pressure changes prey losses without enforcing a corresponding conversion into consumer growth. The model omits explicit food-web edges, age and sex structure, migration, spatial geometry, evolution, nutrient cycles and observation uncertainty. The volcanic example has no eruption physics. Artwork, traits and illustrative species assemblages cannot establish that taxa coexist.

Before using a controlled system, define the observational unit and sampling footprint, measure starting populations, forcing and resource flows, and specify the hypothesized interactions. Decide whether these equations are adequate. Replace them and increment the schema version if necessary. Document sources, fit on a training period, measure sensitivity and compare against a held-out period with uncertainty estimates and simple baselines. An error summary alone cannot validate the model.

## Extending the implementation

- Add presets and validated input bounds in [data.js](src/data.js).
- Keep numerical changes isolated in [model.js](src/model.js). Add a hand-checkable test and a checkpoint continuation test in [tests](tests/model.test.js).
- The [worker](src/worker.js) owns populations. It transfers aggregates and named counts each day. Full population copies are reserved for checkpoints.
- Update [storage](src/storage.js), exports and compatibility tests when changing the schema. Keep calibration data separate from the illustrative presets.

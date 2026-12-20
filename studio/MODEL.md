# Studio population model with live movement

This discrete-time model is an exploratory tool. Preset names, starting counts and rates are examples. No field observations were used to estimate them. All species in each feeding group draw on one shared resource pool. One day is one population update. The underlying abundances are continuous. In individual mode the nearest integer count per species determines the size of the spatial simulation.

## Movement and encounters

The [field](src/field.js) runs in the worker on a 1,200 by 660 plane with three movement steps per simulated day. Animals search a grid of 80-unit cells for plants or prey. Nearby hungry hunters cause herbivores to flee. Thirst sends animals to the river, whose width varies with rainfall. A grazer or hunter must come within 11 units of a target to feed. A given target can be bitten once per day. Movement speed is the configured pace with individual variation and adjustments for flight, feeding or wading. Roots stay fixed. Plant moisture depends on humidity, rainfall and river distance. The drawing interpolates the three computed segments. Trail and overlay options never affect the worker.

Local encounters affect the next abundance update via an additional loss term. For an animal the stress value is the sum of the positive shortfalls below food 0.36 and water 0.30. For a plant it is the positive shortfall below moisture 0.40. The per-species term is 0.012 times mean stress plus 0.008 times the fraction bitten times feeding pressure q. Encounters do not instantly kill targets. During reconciliation the most depleted and exposed agents are removed first. New agents spawn near survivors.

Above 12,000 rounded individuals the field switches to a coarser model for the rest of that run. It tracks a seeded centre per species. Animal centres follow bounded paths influenced by light and speed. There are no local encounters or spatial loss terms in this mode. The display samples centres and overlays an 80 by 44 grid counting all living species. The two modes can produce different population trajectories. Use the same mode for comparisons.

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
d = m + p + 0.055 (1 − fit) + starvation + local loss
starvation = 0 for producers, 0.026 (1 − f) otherwise
next = N (1 + b) / (1 + d + b N / K)
```

Values below 0.5 become zero and stay extinct. Capacity controls density dependence. It is possible to initialize above capacity. All populations read the same beginning-of-day totals. The population pass is linear in the number of species. Local search cost depends on neighbourhood density. The seed, order, model version and environmental inputs must match for replay. The same runtime is recommended for exact floating-point comparisons.

## Scientific boundaries

Grazing and predation are aggregated pressures. Food flux is not mass-balanced. Pressure changes prey losses without enforcing a corresponding conversion into consumer growth. The model omits explicit food-web edges, age and sex structure, migration, measured terrain, evolution, nutrient cycles and observation uncertainty. The volcanic example has no eruption physics. Simulated locations, traits and illustrative species assemblages cannot establish that taxa coexist.

Before using a controlled system, define the observational unit and sampling footprint, measure starting populations, forcing and resource flows, and specify the hypothesized interactions. Decide whether these equations are adequate. Replace them and increment the schema version if necessary. Document sources, fit on a training period, measure sensitivity and compare against a held-out period with uncertainty estimates and simple baselines. An error summary alone cannot validate the model.

## Extending the implementation

- Add presets and validated input bounds in [data.js](src/data.js).
- Keep population changes in [model.js](src/model.js) and spatial changes in [field.js](src/field.js). Add a hand-checkable test and a checkpoint continuation test in [tests](tests/model.test.js).
- The [worker](src/worker.js) owns populations. It transfers aggregates, named counts and the visible agent records each day. Full population copies are reserved for checkpoints.
- Update [storage](src/storage.js), exports and compatibility tests when changing the schema. Keep calibration data separate from the illustrative presets.

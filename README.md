# RedBull racing F1

The 2026 RB22 in the browser. Watch it drive a lap, then take it apart, right down to the piston rings.

![The hero page: the RB22 in front of the stretched title, with the dashboard strip along the bottom](docs/shots/hero.png)

> This is an unofficial fan project. It has no connection with Red Bull Racing, Formula 1 or the FIA. Their names and marks belong to them.

## What you can do

- **Watch a lap.** The car drives round a made-up circuit. The dashboard along the bottom shows gear, speed, throttle, brake and battery, and every moving part follows the same lap: the crankshaft, gears, brakes, battery, wings and steering.
- **Take over.** Hold the brake button and watch the discs glow through the wheel, or pause the lap at any moment.
- **Pull the car apart as you scroll.** Fourteen systems come off the car, and most of them come apart again. That's 290 parts in all.
- **Open any part.** The take-apart view lists what each part is made of, with labels on the car. You can go a level deeper, slow the parts down, or look inside. Each part has its own address, such as `#part/v6`.
- **See the air.** Lines of air follow the real shape of the car and change when the rear wing opens.

![The systems section: the car spread out into its main systems](docs/shots/systems.png)

![The take-apart view of the V6 engine, with every part labelled](docs/shots/engine.png)

## Run it

You need [Node.js](https://nodejs.org) 22.18 or newer.

On Windows, double-click `start.bat`. It installs what's needed the first time, starts the site and opens it in your browser.

Or, on any system:

```
npm install
npm run dev      # http://localhost:5175
```

Other commands:

```
npm run build    # a finished site in dist/
npm run lint     # ESLint and type check
npm run shots -- .edge-check hero= engine=part/v6   # pictures of the running site, taken in Microsoft Edge
```

If your computer has animations turned off (Windows: *Settings › Accessibility › Visual effects › Animation effects*), the car won't drive in or start a lap by itself. Press **Drive a lap** instead.

## How it's built

[three.js](https://threejs.org), TypeScript and [Vite](https://vite.dev), with no framework. The fonts are [Anybody](https://fonts.google.com/specimen/Anybody) and [Archivo](https://fonts.google.com/specimen/Archivo).

| File | What it does |
| --- | --- |
| `src/car/part.ts` | A part holds other parts. `open` (0 to 1) says how far apart its own parts are, so taking apart works at every level. Parts keep moving while they float apart. |
| `src/car/motion.ts` | One crank angle, one gear, one steering angle and so on. Every animation follows from these. |
| `src/car/lap.ts` | Drives the motion round the circuit, so every section shows the same lap. |
| `src/car/model.ts` | Loads the cut model and hands out its shapes. |
| `src/car/kit.ts` | Shapes drawn in code: gears, springs, bearings, tubes and smooth bodies. |
| `src/air.ts` | Finds the shape of the real car and runs lines of air over it. |
| `src/view.ts` | Draws the car, floor and reflection. |
| `src/title.ts`, `src/dock.ts` | The stretched title and the dashboard strip. |
| `src/workshop.ts` | The take-apart view. |
| `src/main.ts` | Ties the page together. |

### The model

The outside of the car is [2026 Redbull RB22](https://sketchfab.com/3d-models/2026-redbull-rb22-0a3d24a58e0549d591a5a48c22eec383) by Tyler_Dave, used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). It was cut into parts and given new materials. The cut model is in `public/models/rb22.glb`.

`scripts/car.ts` does the cutting. To run it again, download the model as GLB and give it the path:

```
node scripts/car.ts path/to/2026_redbull_rb22.glb
```

It sorts every piece of the model by where it sits, joins stickers and screws to the part they're on, and writes `public/models/rb22.glb`.

The downloaded model is empty inside. The engine, gearbox, hybrid system, cooling, brakes, dampers, steering and driver are drawn in code in `src/car/`.

## What's real and what isn't

The size, the look and the 2026 power split follow the real car. The insides are typical examples, because teams don't publish theirs: the gear teeth, firing order and shapes are not the RB22's own. The air is an illustration, not a simulation. Speeds are slowed down so you can see the parts move.

## Credits

- Car model: [2026 Redbull RB22](https://sketchfab.com/3d-models/2026-redbull-rb22-0a3d24a58e0549d591a5a48c22eec383) by Tyler_Dave, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). If you publish this site, keep the credit at the bottom of the page.
- Fonts: Anybody and Archivo, both under the SIL Open Font License, through [Fontsource](https://fontsource.org).

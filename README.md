# Design and build

A 3D building game for iPhone, iPhone Duo, iPad and computers. Describe a plot of land, design a building on it, choose how it is made, fit out the rooms, landscape the garden, replay the build stage by stage and walk through it at any point.

It is a web game. There is nothing to install and no build step.

## Run it

```
npm install
npm start        # http://localhost:8080
```

## Test it

```
npm test                      # the building rules, in about a second
node tools/check.mjs          # plays the real game in Chrome at six screen sizes
node tools/check.mjs phone    # one size: phone, duo, folded, sideways, ipad, desktop
```

`check.mjs` uses software rendering, so it proves that things work and fit. It says nothing about speed on a real device.

## How it is put together

| Folder | What it does |
| --- | --- |
| `src/core` | The building itself: plots, walls, rooms, roofs, materials, costs. Plain JavaScript with no graphics, so it is quick to test. |
| `src/render` | Everything you see: land, sky, trees, materials, indoor light. Uses three.js and WebGL 2. |
| `src/ui` | Touch, mouse, panels, the design camera and walking. |
| `assets` | Textures and trees, about 12 MB. |
| `vendor` | three.js 0.180.0, so the game depends on no other site. |
| `tools` | The local server, the player check, and the scripts that made the assets. |

A design is a small JSON document (`src/core/building.js`). `construct()` turns it into several thousand pieces, each with the moment it appears on site and, for things like scaffolding, the moment it goes. Replay is only a matter of drawing the pieces that exist at that moment. That is why every design can be replayed without extra work.

Indoor daylight is worked out in the background by `light-grid.js` whenever the building changes. The sky and its clouds are drawn once for each time of day. Both keep the cost of each frame low enough for a phone.

## Known limits

- Plots are level where you build. The land around them is not.
- Walls are straight and vertical, floors are 3 m apart or so, and there are at most six levels. Free-form shapes cover the rest.
- Structure is checked by simple rules, not engineering. Costs and times are game figures.
- Textures are generated, not photographed. Photo-scanned materials are the largest single gain in realism still available.
- Designs are saved in the browser. Use Menu, Save to a file, to back one up or move it to another device.

## Credits

Trees, leaves, bark and grass are baked from [EZ-Tree](https://github.com/dgreenheck/ez-tree) by Daniel Greenheck (MIT). Drawing uses [three.js](https://threejs.org) (MIT), whose water normal map is also used here. The other textures are made by `tools/make_textures.py`. Type is Barlow (OFL).

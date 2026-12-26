# Notes for working on this game

- Target: iPhone, iPhone Duo (folded about 466 x 678, open about 626 x 890 CSS px), iPad, then computers. Every change must work by touch at those sizes.
- Plain ES modules and three.js 0.180.0, copied into `vendor/three`. No build step: the repository is what gets published. Publish `index.html`, `src`, `assets` and `vendor` only.
- Y is up. Plan points are `[x, z]`. +z is south, which is the front of the house and the river or sea side. Mountains are to the north.
- `src/core` must stay free of three.js and the DOM. Add a test in `tests` for any new building rule.
- New building pieces go in `src/core/construct.js` or `furniture.js` as parts with `from` and `until` stages (`ST` in the catalogue), or Replay will show them at the wrong time.
- Everything that receives light uses `dress()` or `surface()` from `src/render/materials.js`, which add indoor light and haze.
- `window.game` is available in the console and used by `tools/check.mjs`. Setting `window.__still = true` stops the drawing loop.
- Run `npm test`, then `node tools/check.mjs phone,ipad` after any change to `src/ui` or `src/render`. It takes about a minute a pair; running more than two sizes at once is slow without a GPU. It fails on shader errors.

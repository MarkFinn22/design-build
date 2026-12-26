// How each fitting is put together. Local coordinates: x right, y up from the floor, z towards the front.
const legs = (p, w, d, h, t, mat) => { for (const x of [-1, 1]) for (const z of [-1, 1]) p.box(x * (w / 2 - t), h / 2, z * (d / 2 - t), t, h, t, mat); };
const cabinet = (p, w, h, d, doors, y0 = .1, top = true) => {
  p.box(0, y0 + (h - y0) / 2, -.01, w, h - y0, d - .02, 'cabinet');
  if (y0) p.box(0, y0 / 2, -.04, w, y0, d - .08, 'frame_black');
  for (let i = 0; i < doors; i++) {
    const cw = w / doors, x = -w / 2 + (i + .5) * cw, ch = h - y0;
    p.box(x, y0 + ch / 2, d / 2 - .012, cw - .006, ch - .006, .02, 'cabinet');
    p.box(x, y0 + ch / 2, d / 2 + .001, cw - .12, ch - .12, .004, 'cabinet');
    p.bar([x + (i % 2 ? -1 : 1) * (cw / 2 - .035), y0 + ch * .5, d / 2 + .02], [x + (i % 2 ? -1 : 1) * (cw / 2 - .035), y0 + ch * .5 + .14, d / 2 + .02], .012, 'chrome');
  }
  if (top) p.box(0, h + .015, .005, w, .03, d + .02, 'worktop');
};

const PIECES = {
  kitchen_base: p => cabinet(p, .6, .89, .6, 1),
  kitchen_sink: p => {
    cabinet(p, .9, .89, .6, 2);
    p.box(0, .922, .02, .56, .004, .4, 'chrome'); p.box(0, .925, .02, .5, .004, .34, 'frame_black');
    p.loose(() => { p.bar([0, .92, -.22], [0, 1.24, -.22], .028, 'chrome'); p.bar([0, 1.235, -.22], [0, 1.235, -.02], .024, 'chrome'); p.bar([0, 1.24, -.02], [0, 1.17, -.02], .024, 'chrome'); });
  },
  kitchen_wall: p => { p.box(0, 1.84, -.01, .6, .72, .33, 'cabinet'); p.box(0, 1.84, .16, .594, .714, .02, 'cabinet'); p.box(0, 1.84, .173, .48, .6, .004, 'cabinet'); p.bar([.26, 1.54, .185], [.26, 1.68, .185], .012, 'chrome'); },
  kitchen_island: p => { cabinet(p, 2.3, .89, .8, 4, .1, false); p.box(0, .91, 0, 2.5, .04, 1.05, 'worktop'); },
  range: p => {
    p.box(0, .46, -.01, .9, .86, .6, 'chrome'); p.box(0, .4, .295, .8, .5, .02, 'screen'); p.bar([-.36, .7, .34], [.36, .7, .34], .02, 'chrome');
    p.box(0, .9, 0, .9, .02, .62, 'frame_black');
    for (const x of [-.28, 0, .28]) for (const z of [-.15, .15]) p.box(x, .918, z, .2, .016, .2, 'screen', 'cylinder');
    for (let i = -2; i <= 2; i++) p.bar([i * .16, .81, .29], [i * .16, .81, .33], .04, 'frame_black');
    p.outside(() => 0);
    p.box(0, 1.75, -.12, .9, .1, .4, 'chrome'); p.box(0, 2.1, -.18, .28, .62, .26, 'chrome');
  },
  fridge: p => { p.box(0, .9, -.02, .9, 1.78, .66, 'chrome'); for (const x of [-1, 1]) { p.box(x * .225, 1.16, .325, .442, 1.22, .04, 'chrome'); p.bar([x * .04, .8, .37], [x * .04, 1.5, .37], .02, 'frame_black'); } p.box(0, .28, .325, .892, .5, .04, 'chrome'); p.bar([-.3, .48, .37], [.3, .48, .37], .02, 'frame_black'); },
  bath: p => {
    for (const z of [-1, 1]) p.box(0, .3, z * .34, 1.7, .58, .09, 'ceramic', 'soft');
    for (const x of [-1, 1]) p.box(x * .8, .3, 0, .1, .58, .77, 'ceramic', 'soft');
    p.box(0, .14, 0, 1.55, .1, .65, 'ceramic'); p.box(0, .42, 0, 1.52, .01, .61, 'water');
    p.bar([.68, .56, -.2], [.68, .74, -.2], .03, 'chrome'); p.bar([.68, .73, -.2], [.55, .73, -.2], .025, 'chrome');
  },
  shower: p => {
    p.box(0, .03, 0, 1, .06, 1, 'ceramic'); p.box(0, 1.08, .49, 1, 2.05, .012, 'glass'); p.box(.49, 1.08, 0, .012, 2.05, 1, 'glass');
    p.bar([.49, 0, .49], [.49, 2.1, .49], .025, 'chrome'); p.bar([-.4, 1, -.47], [-.4, 2.15, -.47], .022, 'chrome'); p.bar([-.4, 2.14, -.47], [-.2, 2.14, -.2], .022, 'chrome');
    p.box(-.2, 2.12, -.2, .24, .015, .24, 'chrome', 'cylinder');
  },
  toilet: p => { p.box(0, .2, .02, .26, .4, .46, 'ceramic', 'soft'); p.box(0, .38, .06, .38, .07, .5, 'ceramic', 'cylinder'); p.box(0, .425, .06, .37, .025, .49, 'frame_white', 'cylinder'); p.box(0, .6, -.24, .38, .38, .18, 'ceramic', 'soft'); p.box(0, .8, -.24, .06, .015, .06, 'chrome', 'cylinder'); },
  basin: p => {
    cabinet(p, .9, .8, .46, 2, .18); p.box(0, .89, 0, .5, .12, .36, 'ceramic', 'soft'); p.box(0, .952, 0, .4, .004, .27, 'chrome', 'cylinder');
    p.loose(() => { p.bar([0, .83, -.2], [0, 1.08, -.2], .026, 'chrome'); p.bar([0, 1.07, -.2], [0, 1.07, -.07], .022, 'chrome'); p.box(0, 1.6, -.23, .75, .85, .02, 'chrome'); p.box(0, 1.6, -.238, .8, .9, .02, 'frame_black'); });
  },
  bed: p => {
    p.box(0, .2, 0, 1.66, .2, 2.05, 'door_oak'); p.box(0, .6, -1.02, 1.72, 1.05, .07, 'door_oak'); legs(p, 1.6, 2, .12, .07, 'door_oak');
    p.box(0, .4, .03, 1.6, .26, 1.98, 'linen', 'soft'); p.box(0, .5, .3, 1.7, .14, 1.42, 'fabric', 'soft'); p.box(0, .565, .72, 1.72, .05, .5, 'fabric_dark', 'soft');
    for (const x of [-.4, .4]) { p.box(x, .59, -.74, .68, .17, .42, 'linen', 'soft'); p.box(x, .66, -.6, .55, .15, .34, 'fabric', 'soft'); }
  },
  nightstand: p => { p.box(0, .32, 0, .5, .4, .4, 'door_oak'); for (const y of [.23, .41]) { p.box(0, y, .203, .46, .16, .012, 'door_oak'); p.box(0, y, .216, .03, .03, .02, 'chrome'); } legs(p, .48, .38, .12, .035, 'door_oak'); },
  wardrobe: p => { p.box(0, 1.1, -.01, 1.8, 2.18, .57, 'door_oak'); for (let i = 0; i < 4; i++) { const x = -.675 + i * .45; p.box(x, 1.12, .285, .444, 2.08, .022, 'door_oak'); p.bar([x + (i % 2 ? -.18 : .18), 1, .315], [x + (i % 2 ? -.18 : .18), 1.25, .315], .014, 'frame_black'); } },
  sofa: p => {
    p.box(0, .25, 0, 2.2, .2, .88, 'fabric', 'soft'); legs(p, 2.1, .8, .15, .05, 'door_oak');
    for (const x of [-.48, .48]) { p.box(x, .42, .08, .95, .2, .74, 'fabric', 'soft'); p.box(x, .66, -.27, .93, .46, .22, 'fabric', 'soft'); }
    p.box(0, .52, -.4, 2.2, .6, .16, 'fabric', 'soft'); for (const x of [-1.06, 1.06]) p.box(x, .4, 0, .2, .46, .9, 'fabric', 'soft');
    p.box(-.78, .63, .02, .44, .4, .15, 'fabric_dark', 'soft'); p.box(.8, .62, .02, .42, .38, .15, 'leather', 'soft');
  },
  armchair: p => { p.box(0, .28, 0, .8, .18, .78, 'leather', 'soft'); p.box(0, .42, .06, .6, .18, .68, 'leather', 'soft'); p.box(0, .62, -.32, .72, .66, .18, 'leather', 'soft'); for (const x of [-.38, .38]) p.box(x, .42, .02, .15, .36, .78, 'leather', 'soft'); legs(p, .76, .74, .2, .04, 'door_oak'); },
  coffee_table: p => { p.box(0, .4, 0, 1.2, .04, .65, 'door_oak'); p.box(0, .16, 0, 1.08, .02, .53, 'door_oak'); legs(p, 1.16, .61, .38, .045, 'frame_black'); p.box(.3, .43, .05, .28, .03, .2, 'cabinet'); p.box(.3, .455, .05, .24, .025, .18, 'linen'); p.box(-.3, .47, 0, .12, .1, .12, 'ceramic', 'cylinder'); },
  rug: p => p.loose(() => { p.box(0, .008, 0, 3, .016, 2, 'linen'); p.box(0, .012, 0, 2.7, .014, 1.7, 'fabric'); }),
  television: p => { p.box(0, .24, 0, 1.8, .4, .38, 'door_oak'); for (const x of [-.6, 0, .6]) p.box(x, .24, .195, .59, .36, .012, 'door_oak'); p.box(0, .88, -.05, 1.4, .8, .035, 'frame_black'); p.box(0, .885, -.03, 1.37, .77, .004, 'screen'); p.box(0, .455, -.05, .5, .02, .22, 'frame_black'); },
  fireplace: p => {
    const h = p.height;
    for (const x of [-1, 1]) p.box(x * .62, .55, 0, .46, 1.1, .6, 'stone_cladding');
    p.box(0, 1.1 + (h - 1.1) / 2, 0, 1.7, h - 1.1, .6, 'stone_cladding'); p.box(0, .55, -.27, .8, 1.1, .06, 'frame_black'); p.box(0, .04, .12, 1.8, .08, .9, 'slate'); p.box(0, 1.2, .3, 1.8, .1, .26, 'door_oak');
    for (const [a, c, y] of [[-.28, .24, .15], [-.2, .3, .16], [-.25, .2, .25]]) p.bar([a, y, -.05 + y * .3], [c, y + .03, .1 - y * .3], .09, 'logs');
    p.loose(() => { for (const [x, s] of [[-.12, .3], [.04, .42], [.17, .26]]) p.box(x, .24 + s / 2, 0, s * .4, s, s * .4, 'fire', 'cone'); });
    p.light(0, .6, .45);
    const top = p.roofTop() + .8;
    p.outside(() => { p.box(0, h + (top - h) / 2, 0, .9, top - h, .6, 'stone_cladding'); p.box(0, top + .04, 0, 1.02, .08, .72, 'slate'); p.box(0, top + .2, 0, .26, .28, .26, 'clay_tile', 'cylinder'); });
  },
  bookshelf: p => {
    for (const x of [-.585, .585]) p.box(x, 1, 0, .03, 2, .34, 'door_oak'); p.box(0, 1, -.165, 1.2, 2, .012, 'door_oak');
    const mats = ['fabric_dark', 'leather', 'linen', 'cabinet', 'red_barn', 'plaster_navy'];
    for (let r = 0; r < 6; r++) { p.box(0, .03 + r * .385, 0, 1.14, .025, .32, 'door_oak'); if (r < 5) for (let i = 0, x = -.53; x < .2 + (r * 3 % 4) * .08; i++) { const w = .025 + (i * 7 + r * 5) % 4 * .009, h = .22 + (i * 5 + r * 3) % 5 * .018; p.box(x + w / 2, .045 + r * .385 + h / 2, -.02, w - .002, h, .2, mats[(i * 5 + r) % 6]); x += w; } }
  },
  dining_table: p => { p.box(0, .73, 0, 2, .045, 1, 'door_oak'); p.box(0, .67, 0, 1.76, .08, .78, 'door_oak'); legs(p, 1.92, .92, .71, .08, 'door_oak'); p.box(0, .8, 0, .3, .1, .3, 'ceramic', 'ball'); },
  dining_chair: p => { p.box(0, .45, 0, .46, .04, .46, 'door_oak', 'soft'); for (const x of [-1, 1]) { p.box(x * .19, .215, .19, .035, .43, .035, 'door_oak'); p.box(x * .19, .45, -.21, .035, .9, .035, 'door_oak'); } for (const y of [.62, .74, .86]) p.box(0, y, -.21, .36, .05, .018, 'door_oak'); },
  desk: p => { p.box(0, .73, 0, 1.5, .035, .7, 'door_oak'); legs(p, 1.46, .66, .71, .045, 'frame_black'); p.box(.5, .6, .02, .4, .2, .6, 'cabinet'); p.box(-.1, 1.0, -.15, .62, .37, .02, 'screen'); p.box(-.1, .8, -.17, .05, .14, .03, 'chrome'); p.box(-.1, .752, -.15, .22, .01, .16, 'chrome'); p.box(-.1, .755, .13, .42, .012, .13, 'linen'); },
  pendant: p => p.loose(() => { const h = p.height; p.bar([0, h, 0], [0, h - .55, 0], .008, 'frame_black'); p.box(0, h - .62, 0, .45, .2, .45, 'frame_black', 'cone'); p.box(0, h - .7, 0, .13, .13, .13, 'lamp_glow', 'ball'); p.light(0, h - .82, 0); }),
  floor_lamp: p => { p.box(0, .015, 0, .3, .03, .3, 'frame_black', 'cylinder'); p.bar([0, .03, 0], [0, 1.35, 0], .02, 'frame_black'); p.box(0, 1.46, 0, .4, .28, .4, 'lamp_glow', 'cylinder'); p.light(0, 1.46, 0); },
  lantern: p => { p.bar([0, 0, 0], [0, 1.95, 0], .06, 'frame_black'); p.box(0, 2.08, 0, .16, .22, .16, 'lamp_glow'); p.box(0, 2.24, 0, .28, .12, .28, 'frame_black', 'cone'); p.light(0, 2.08, 0); },
  fence: p => { for (const x of [-1.2, 0, 1.2]) p.box(x, .6, 0, .12, 1.25, .12, 'sheathing'); for (const y of [.35, .72, 1.08]) p.box(0, y, .07, 2.5, .13, .035, 'sheathing'); },
  fire_pit: p => {
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; p.box(Math.cos(a) * .58, .2, Math.sin(a) * .58, .3, .42, .26, 'boulder', 'soft'); }
    p.box(0, .1, 0, 1, .18, 1, 'soil', 'cylinder'); for (const a of [.3, 1.4, 2.5]) p.bar([Math.cos(a) * .35, .24, Math.sin(a) * .35], [-Math.cos(a) * .35, .3, -Math.sin(a) * .35], .09, 'logs');
    p.loose(() => { p.box(0, .55, 0, .26, .55, .26, 'fire', 'cone'); p.box(.12, .45, .06, .16, .35, .16, 'fire', 'cone'); }); p.light(0, .8, 0);
  },
  outdoor_table: p => { for (let i = 0; i < 6; i++) p.box(0, .73, -.375 + i * .15, 1.8, .035, .14, 'decking'); legs(p, 1.7, .8, .71, .07, 'decking'); for (const z of [-.75, .75]) { p.box(0, .44, z, 1.7, .04, .3, 'decking'); for (const x of [-.7, .7]) p.box(x, .21, z, .06, .42, .26, 'decking'); } },
};

export function furnish(kind, pen) { PIECES[kind]?.(pen); }
export const hasShape = kind => Object.hasOwn(PIECES, kind);

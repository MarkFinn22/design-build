// Everything the player can choose from. Costs are game prices, not quotes.

// use: structure | cladding | roofing | floor | interior | ground | detail
// tex: name of the texture set in assets/textures, or null for a plain finish. tile: metres per repeat.
const M = (name, use, cost, hours, color, rough, metal, tile, tex) => ({ name, use, cost, hours, color, rough, metal, tile, tex });
export const MATERIALS = {
  concrete: M('Concrete', 'structure', 95, .9, '#9b9893', .88, 0, 3, 'concrete'),
  blockwork: M('Concrete block', 'structure', 88, 1, '#99968f', .95, 0, 1.76, 'concrete'),
  stud: M('Framing timber', 'structure', 30, .4, '#d9b583', .75, 0, 1, 'planed'),
  sheathing: M('Sheathing board', 'structure', 22, .2, '#c9a26c', .85, 0, 1.2, 'planed'),
  steel: M('Structural steel', 'structure', 140, .6, '#7a4a3c', .55, .5, 1, null),
  insulation: M('Insulation', 'structure', 18, .15, '#d9c98f', 1, 0, 1, null),
  hardcore: M('Compacted stone', 'structure', 25, .2, '#8c877d', 1, 0, 2, 'gravel'),
  rebar: M('Reinforcing steel', 'structure', 0, 0, '#6b4636', .7, .6, 1, null),
  logs: M('Solid log', 'structure', 210, 2.4, '#a87443', .7, 0, 1.6, 'planed'),
  rammed_earth: M('Rammed earth', 'structure', 260, 3.2, '#b98a62', .97, 0, 2.4, 'rammed'),
  rubble_stone: M('Coursed stone', 'structure', 320, 4.2, '#8f887b', .92, 0, 2.4, 'stone'),

  timber_cladding: M('Cedar boards', 'cladding', 95, .9, '#a5703f', .7, 0, 2.4, 'boards'),
  white_weatherboard: M('White weatherboard', 'cladding', 85, .9, '#e9e6de', .6, 0, 2.4, 'lapboard'),
  dark_cladding: M('Charred timber', 'cladding', 130, 1, '#2b2826', .72, 0, 2.4, 'boards'),
  red_barn: M('Barn-red boards', 'cladding', 90, .9, '#7c2a20', .75, 0, 2.4, 'boards'),
  red_brick: M('Red brick', 'cladding', 120, 1.6, '#9c4a34', .92, 0, 1.8, 'brick'),
  pale_brick: M('Pale brick', 'cladding', 135, 1.6, '#c5b193', .92, 0, 1.8, 'brick'),
  stone_cladding: M('Stone facing', 'cladding', 190, 2, '#968f82', .92, 0, 2.4, 'stone'),
  render_white: M('White render', 'cladding', 60, .7, '#e6e2d8', .95, 0, 2.5, 'plaster'),
  metal_cladding: M('Standing-seam metal', 'cladding', 110, .7, '#4c5154', .5, .55, 2.4, 'seam'),

  slate: M('Slate', 'roofing', 150, 1.3, '#4b4f55', .7, 0, 2.4, 'slate'),
  clay_tile: M('Clay tile', 'roofing', 110, 1.1, '#a3553a', .88, 0, 2.4, 'slate'),
  shingle: M('Cedar shingle', 'roofing', 125, 1.4, '#8d6d50', .88, 0, 2.4, 'slate'),
  metal_roof: M('Metal roof', 'roofing', 85, .6, '#5b6163', .52, .55, 2.4, 'seam'),
  membrane: M('Flat-roof membrane', 'roofing', 70, .5, '#4a4a49', .95, 0, 3, 'plaster'),

  oak_floor: M('Oak boards', 'floor', 85, .7, '#b98d5c', .42, 0, 2.4, 'floorboards'),
  dark_floor: M('Dark hardwood', 'floor', 110, .7, '#5e3c26', .38, 0, 2.4, 'floorboards'),
  herringbone: M('Herringbone parquet', 'floor', 130, 1.2, '#ac7f50', .4, 0, 1.92, 'herringbone'),
  tile_floor: M('Limestone tile', 'floor', 95, 1.1, '#cfc7b8', .32, 0, 2.4, 'tile'),
  polished_concrete: M('Polished concrete', 'floor', 65, .5, '#94918c', .28, 0, 3, 'concrete'),
  carpet: M('Wool carpet', 'floor', 55, .3, '#b0a594', 1, 0, .8, 'fabric'),

  plaster_white: M('White plaster', 'interior', 38, .6, '#efece4', .93, 0, 2.5, 'plaster'),
  plaster_sage: M('Sage paint', 'interior', 42, .65, '#a3ad97', .9, 0, 2.5, 'plaster'),
  plaster_navy: M('Navy paint', 'interior', 42, .65, '#2c3a50', .85, 0, 2.5, 'plaster'),
  plaster_clay: M('Clay paint', 'interior', 44, .65, '#c79b7e', .93, 0, 2.5, 'plaster'),
  timber_lining: M('Timber lining', 'interior', 105, .9, '#c19361', .55, 0, 2.4, 'boards'),
  wall_tile: M('White wall tile', 'interior', 90, 1.3, '#eceeec', .14, 0, 1.2, 'metro'),
  exposed_brick: M('Exposed brick', 'interior', 110, 1.4, '#a0563f', .92, 0, 1.8, 'brick'),

  soil: M('Soil', 'structure', 0, 0, '#6b4f38', 1, 0, 3, 'soil'),
  lawn: M('Lawn', 'ground', 14, .1, '#5f7a34', 1, 0, 3, 'grass'),
  gravel: M('Gravel', 'ground', 28, .2, '#a69c8b', 1, 0, 2, 'gravel'),
  paving: M('Stone paving', 'ground', 90, 1, '#a39c8d', .85, 0, 2.4, 'tile'),
  decking: M('Timber deck', 'ground', 120, 1, '#9c7046', .7, 0, 2.4, 'floorboards'),
  planting_bed: M('Planting bed', 'ground', 40, .5, '#4c3828', 1, 0, 2, 'soil'),
  asphalt: M('Asphalt', 'ground', 45, .2, '#3a3a3a', .95, 0, 2, 'gravel'),

  glass: M('Glass', 'detail', 0, 0, '#dfe8e8', .03, 0, 1, null),
  water: M('Water', 'detail', 0, 0, '#1c4a4d', .04, 0, 4, null),
  frame_white: M('White frame', 'detail', 0, 0, '#ecebe6', .45, 0, 1, null),
  frame_black: M('Black frame', 'detail', 0, 0, '#1d1e1f', .45, .2, 1, null),
  door_oak: M('Oak door', 'detail', 0, 0, '#9a6a3c', .5, 0, 1.2, 'planed'),
  chrome: M('Chrome', 'detail', 0, 0, '#d5d6d6', .14, 1, 1, null),
  ceramic: M('White ceramic', 'detail', 0, 0, '#f3f3f0', .1, 0, 1, null),
  worktop: M('Stone worktop', 'detail', 0, 0, '#3d3d3e', .18, 0, 2, 'concrete'),
  cabinet: M('Painted cabinet', 'detail', 0, 0, '#5b6b64', .5, 0, 1, null),
  fabric: M('Upholstery', 'detail', 0, 0, '#a89d8b', 1, 0, .5, 'fabric'),
  fabric_dark: M('Dark upholstery', 'detail', 0, 0, '#4b5657', 1, 0, .5, 'fabric'),
  leather: M('Leather', 'detail', 0, 0, '#7d4a2b', .5, 0, 1, 'plaster'),
  linen: M('Bed linen', 'detail', 0, 0, '#ece7dc', 1, 0, .5, 'fabric'),
  screen: M('Screen', 'detail', 0, 0, '#08090a', .1, 0, 1, null),
  lamp_glow: M('Lamp', 'detail', 0, 0, '#ffdca0', .5, 0, 1, null),
  fire: M('Fire', 'detail', 0, 0, '#ff8a30', 1, 0, 1, null),
  scaffold: M('Scaffold tube', 'detail', 0, 0, '#9a9da0', .4, .8, 1, null),
  scaffold_board: M('Scaffold board', 'detail', 0, 0, '#c8a874', .85, 0, 1, 'planed'),
  string: M('String line', 'detail', 0, 0, '#ff6a2b', .8, 0, 1, null),
  boulder: M('Boulder', 'detail', 0, 0, '#8d8a83', .95, 0, 2, 'rock'),
};

// structure, outer and inner are layer thicknesses in metres. 0 means that face of the structure is left bare.
export const METHODS = {
  timber_frame: { name: 'Timber frame', structure: .14, outer: .06, inner: .03, material: 'stud', cladding: 'timber_cladding', cost: 115, hours: 1.4, note: 'Fast, light and easy to insulate. Needs cladding and lining.' },
  brick_cavity: { name: 'Brick and block', structure: .2, outer: .11, inner: .03, material: 'blockwork', cladding: 'red_brick', cost: 170, hours: 2.6, note: 'Two skins of masonry. Slow to lay, very little upkeep.' },
  concrete_block: { name: 'Rendered block', structure: .2, outer: .03, inner: .03, material: 'blockwork', cladding: 'render_white', cost: 105, hours: 1.7, note: 'Quick masonry with a render coat.' },
  log: { name: 'Solid log', structure: .28, outer: 0, inner: 0, material: 'logs', cladding: 'logs', cost: 240, hours: 2.8, note: 'The logs are the wall, inside and out. They settle as they dry.' },
  insulated_concrete: { name: 'Insulated concrete', structure: .3, outer: .03, inner: .03, material: 'insulation', cladding: 'render_white', cost: 185, hours: 1.5, note: 'Hollow foam blocks filled with concrete. Quiet and airtight.' },
  steel_frame: { name: 'Steel frame', structure: .2, outer: .08, inner: .03, material: 'steel', cladding: 'metal_cladding', cost: 210, hours: 1.1, note: 'Allows big openings and long spans. Costs more, goes up fast.' },
  stone: { name: 'Solid stone', structure: .5, outer: 0, inner: .03, material: 'rubble_stone', cladding: 'rubble_stone', cost: 390, hours: 5.2, note: 'Thick, heavy and slow. Needs wide footings.' },
  rammed_earth: { name: 'Rammed earth', structure: .4, outer: 0, inner: 0, material: 'rammed_earth', cladding: 'rammed_earth', cost: 310, hours: 3.8, note: 'Earth compacted in layers. Holds heat. Keep it dry with deep eaves.' },
};

export const OPENINGS = {
  window: { name: 'Window', width: 1.5, height: 1.3, sill: .9, cols: 2, rows: 1, cost: 620, hours: 5 },
  picture_window: { name: 'Picture window', width: 2.8, height: 1.9, sill: .4, cols: 1, rows: 1, cost: 1600, hours: 8 },
  sash_window: { name: 'Sash window', width: 1, height: 1.5, sill: .8, cols: 2, rows: 4, cost: 780, hours: 6 },
  door: { name: 'Door', width: .95, height: 2.1, sill: 0, cols: 1, rows: 1, cost: 540, hours: 6 },
  sliding_door: { name: 'Glass sliding door', width: 3, height: 2.25, sill: 0, cols: 3, rows: 1, cost: 2900, hours: 12 },
  garage_door: { name: 'Garage door', width: 2.7, height: 2.2, sill: 0, cols: 1, rows: 5, cost: 1700, hours: 10 },
  opening: { name: 'Open archway', width: 1.8, height: 2.3, sill: 0, cols: 1, rows: 1, cost: 260, hours: 4 },
};

export const FOOTINGS = {
  strip: { name: 'Strip footing', cost: 240, note: 'A continuous concrete strip under each wall. The usual choice on firm ground.' },
  pad: { name: 'Pad footing', cost: 260, note: 'Separate concrete blocks under posts and corners.' },
  pile: { name: 'Piles', cost: 520, note: 'Deep concrete columns for soft or wet ground.' },
  raft: { name: 'Raft slab', cost: 210, note: 'One thick reinforced slab under the whole building.' },
};

export const ROOFS = {
  gable: { name: 'Gable', pitch: 38 }, hip: { name: 'Hip', pitch: 30 }, shed: { name: 'Single slope', pitch: 12 },
  gambrel: { name: 'Barn', pitch: 28 }, flat: { name: 'Flat', pitch: 0 },
};

const I = (name, group, w, d, h, cost, extra = {}) => ({ name, group, w, d, h, cost, ...extra });
export const ITEMS = {
  kitchen_base: I('Base cabinet', 'Kitchen', .6, .62, .92, 320),
  kitchen_sink: I('Sink cabinet', 'Kitchen', .9, .62, .92, 640),
  kitchen_wall: I('Wall cabinet', 'Kitchen', .6, .35, 2.2, 210),
  kitchen_island: I('Island', 'Kitchen', 2.4, 1, .92, 2400),
  range: I('Range cooker', 'Kitchen', .9, .62, .92, 1800),
  fridge: I('Fridge', 'Kitchen', .9, .72, 1.8, 1500),
  bath: I('Bath', 'Bathroom', 1.7, .78, .58, 900),
  shower: I('Shower', 'Bathroom', 1, 1, 2.1, 1300),
  toilet: I('Toilet', 'Bathroom', .4, .68, .8, 420),
  basin: I('Basin and vanity', 'Bathroom', .9, .48, 1.9, 560),
  bed: I('Double bed', 'Bedroom', 1.7, 2.1, 1.1, 1100),
  nightstand: I('Nightstand', 'Bedroom', .5, .42, .55, 180),
  wardrobe: I('Wardrobe', 'Bedroom', 1.8, .6, 2.2, 950),
  sofa: I('Sofa', 'Living', 2.3, .95, .82, 1700),
  armchair: I('Armchair', 'Living', .9, .88, .9, 720),
  coffee_table: I('Coffee table', 'Living', 1.2, .65, .42, 340),
  rug: I('Rug', 'Living', 3, 2, .02, 420),
  television: I('Television', 'Living', 1.8, .4, 1.25, 900),
  fireplace: I('Fireplace', 'Living', 1.7, .6, 2.5, 3800, { lumens: 900 }),
  bookshelf: I('Bookshelf', 'Living', 1.2, .35, 2, 480),
  dining_table: I('Dining table', 'Dining', 2, 1, .75, 1200),
  dining_chair: I('Dining chair', 'Dining', .48, .52, .9, 190),
  desk: I('Desk', 'Study', 1.5, .7, .75, 520),
  pendant: I('Pendant light', 'Lighting', .45, .45, .3, 160, { lumens: 1600 }),
  floor_lamp: I('Floor lamp', 'Lighting', .45, .45, 1.6, 190, { lumens: 900 }),
  lantern: I('Outside lantern', 'Lighting', .3, .3, 2.2, 240, { lumens: 700, outdoor: true }),
  broadleaf: I('Broadleaf tree', 'Planting', 5, 5, 9, 450, { flora: 'broadleaf', outdoor: true }),
  aspen: I('Aspen', 'Planting', 3.5, 3.5, 9, 380, { flora: 'aspen', outdoor: true }),
  conifer: I('Conifer', 'Planting', 4, 4, 12, 420, { flora: 'conifer', outdoor: true }),
  shrub: I('Shrub', 'Planting', 1.4, 1.4, 1.2, 45, { flora: 'shrub', outdoor: true }),
  boulder: I('Boulder', 'Planting', 1.6, 1.3, .9, 120, { flora: 'rock', outdoor: true }),
  fence: I('Post-and-rail fence', 'Outdoor', 2.4, .12, 1.25, 110, { outdoor: true }),
  fire_pit: I('Fire pit', 'Outdoor', 1.4, 1.4, .45, 600, { lumens: 1200, outdoor: true }),
  outdoor_table: I('Garden table', 'Outdoor', 1.8, .9, .75, 650, { outdoor: true }),
};

export const FORMS = {
  box: { name: 'Block' }, cylinder: { name: 'Column' }, wedge: { name: 'Wedge' }, ball: { name: 'Dome' }, cone: { name: 'Cone' },
};

export const STAGES = ['Set out', 'Footings', 'Ground floor', 'Structure', 'Roof frame', 'Roof covering',
  'Windows and doors', 'Cladding', 'Lining', 'Floors', 'Fit-out', 'Landscaping'];
export const ST = { setout: 0, footings: 1, ground: 2, structure: 3, roofFrame: 4, roofCover: 5, openings: 6, cladding: 7, lining: 8, floors: 9, fitout: 10, landscape: 11, done: 12 };

export const wallThickness = m => METHODS[m].structure + METHODS[m].outer + METHODS[m].inner;

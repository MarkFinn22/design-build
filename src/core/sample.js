// The finished ranch house the game opens with.
import { addItem, addOpening, addRoom, addStair, addSurface, addWall, autoFootings, autoRoof, nearestWall, newBuilding, tagRoom } from './building.js';
import { describePlot } from './plot.js';

export const SAMPLE_PLOT = 'A ranch in Wyoming with a river running by and mountains behind';

export function sampleRanch() {
  const b = newBuilding(describePlot(SAMPLE_PLOT));
  b.heights[0] = 3;
  const T = 'timber_frame', clad = 'timber_cladding', stone = 'stone_cladding';
  // The house faces south, towards positive z.
  addRoom(b, 0, [-8, -4], [0, 4], T, clad, 'Living room', { walls: 'plaster_white', floor: 'oak_floor', vaulted: true });
  addRoom(b, 0, [0, -4], [5, 4], T, clad, 'Kitchen', { walls: 'plaster_white', floor: 'tile_floor' });
  addRoom(b, 0, [5, -4], [10, .5], T, clad, 'Bedroom', { walls: 'plaster_clay', floor: 'dark_floor' });
  addRoom(b, 0, [5, .5], [10, 4], T, clad, 'Bathroom', { walls: 'wall_tile', floor: 'tile_floor' });
  addRoom(b, 0, [-8, 4], [-3, 9], T, stone, 'Study', { walls: 'plaster_sage', floor: 'herringbone' });
  const put = (p, kind, changes) => { const w = nearestWall(b, 0, p, .3); return w && addOpening(b, w.wall.id, kind, w.at, changes); };
  put([-1.4, 4], 'sliding_door', { width: 2.4 });
  put([2.5, 4], 'picture_window', { width: 2.4, height: 1.5, sill: .95 });
  put([-8, 0], 'picture_window', { width: 3, height: 2.1, sill: .3 });
  put([-4, -4], 'picture_window', { width: 3.2, height: 2.1, sill: .3 });
  put([2.5, -4], 'door', {});
  put([7.5, -4], 'window', { width: 1.9, height: 1.5, sill: .8 });
  put([10, -1.8], 'window', { width: 1.6 });
  put([8, 4], 'window', { width: 1.1, height: .9, sill: 1.4 });
  put([-5.5, 9], 'picture_window', { width: 2.6, height: 2, sill: .4 });
  put([-8, 6.5], 'window', { width: 1.5 });
  put([0, 1.6], 'opening', { width: 2.4 });
  put([5, -1.2], 'door', {});
  put([5, 2.2], 'door', {});
  put([-5.5, 4], 'door', {});
  autoFootings(b, 'strip');
  autoRoof(b, 'gable', 'metal_roof', 34);

  const P = Math.PI, i = (kind, x, z, yaw = 0) => addItem(b, 0, kind, [x, z], yaw);
  i('fireplace', -7.55, -2.55, P / 2); i('rug', -4.4, -.4); i('sofa', -4.4, 1.3, P); i('armchair', -2.2, -.4, -P / 2); i('coffee_table', -4.4, -.2);
  i('armchair', -6.6, .6, P / 2); i('floor_lamp', -7.5, 3.4); i('bookshelf', -.35, -2.6, -P / 2);
  for (const x of [.55, 1.15, 1.75]) i('kitchen_base', x + .0, 3.55, P);
  i('kitchen_sink', 2.5, 3.55, P); i('kitchen_base', 3.25, 3.55, P); i('kitchen_base', 3.85, 3.55, P); i('fridge', 4.52, 1.05, -P / 2);
  i('range', .42, -2.4, P / 2); i('kitchen_base', .42, -1.65, P / 2); i('kitchen_base', .42, -3.15, P / 2);
  i('kitchen_island', 2.6, 1.3, 0); i('dining_table', 3.05, -1.85, P / 2); for (const [x, z, r] of [[2.35, -2.3, P / 2], [2.35, -1.4, P / 2], [3.75, -2.3, -P / 2], [3.75, -1.4, -P / 2]]) i('dining_chair', x, z, r);
  i('pendant', 2.6, 1.3); i('pendant', 3.05, -1.85);
  i('bed', 8.75, -1.75, -P / 2); i('nightstand', 9.65, -3.2, -P / 2); i('nightstand', 9.65, -.35, -P / 2); i('wardrobe', 6.6, .1, P); i('floor_lamp', 5.6, -3.5); i('pendant', 7.4, -1.8);
  i('bath', 9, 1, 0); i('toilet', 9.55, 2.5, -P / 2); i('basin', 6.9, 3.65, P); i('shower', 5.75, 1.15); i('pendant', 7.5, 2.4);
  i('desk', -5.5, 8.2, P); i('dining_chair', -5.5, 7.4, 0); i('bookshelf', -3.35, 6.6, -P / 2); i('armchair', -7, 5.2, P / 4); i('pendant', -5.5, 6.5);
  addSurface(b, [-2.8, 4.3], [5, 8.6], 'decking');
  addSurface(b, [1, 8.7], [3, 20], 'gravel');
  addSurface(b, [5.4, 4.6], [10, 6], 'planting_bed');
  i('outdoor_table', .2, 6.4); i('fire_pit', 7.5, 12); i('armchair', 3.7, 7, -P / 2);
  for (const [x, z] of [[6.1, 5.3], [7.6, 5.2], [9.2, 5.4]]) addItem(b, 0, 'shrub', [x, z], x, .7);
  i('aspen', -15, 9); i('aspen', -17, 5, 2); i('broadleaf', 17, -7, 1); i('conifer', -16, -13, 1); i('conifer', 14, -17, 2); i('shrub', -9.6, 8, 1); i('shrub', -9.5, 2, 2);
  i('boulder', 10.8, 10.2, 1); i('boulder', 4.6, 14.2, 2.4); i('lantern', .4, 9.4); i('lantern', 3.6, 15);
  for (let k = 0; k < 12; k++) { i('fence', -28.6 + k * 2.5, 27); if (k > 6) i('fence', k * 2.5 - 13.4, 27); }
  return b;
}
export { addStair, addWall, tagRoom };

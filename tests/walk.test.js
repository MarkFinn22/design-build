import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as B from '../src/core/building.js';
import { construct } from '../src/core/construct.js';
import { Walker } from '../src/ui/walk.js';

const go = (w, seconds) => { for (let i = 0; i < seconds * 30; i++) w.update(1 / 30); };
const room = () => { const b = B.newBuilding(); B.addRoom(b, 0, [0, 0], [6, 4], 'timber_frame'); return b; };
const walker = b => { const w = new Walker(); w.setParts(construct(b).parts, 12, b.plot); return w; };

test('walls stop you and doorways do not', () => {
  const b = room(), front = B.nearestWall(b, 0, [3, 4]).wall;
  let w = walker(b); w.start(3, 2, .15, Math.PI); w.keys.add('KeyW'); go(w, 4); assert.ok(w.pos[2] < 4 && w.pos[2] > 3.4, `${w.pos}`);
  B.addOpening(b, front.id, 'door', 3); w = walker(b); w.start(3, 2, .15, Math.PI); w.keys.add('KeyW'); go(w, 3); assert.ok(w.pos[2] > 6, `${w.pos}`); assert.ok(Math.abs(w.pos[1]) < .02, 'stands on the ground outside');
});

test('stairs lead up to the next floor', () => {
  const b = room(); B.addRoom(b, 1, [0, 0], [6, 4], 'timber_frame'); B.addStair(b, 0, [.9, 1], 0);
  const w = walker(b); w.start(.45, 1, .15, -Math.PI / 2); w.keys.add('KeyW'); go(w, 2.6);
  assert.ok(Math.abs(w.pos[1] - B.levelBase(b, 1)) < .08, `reached ${w.pos}`);
});

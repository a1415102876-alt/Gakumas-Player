import test from 'node:test';
import assert from 'node:assert/strict';

import { createFreeSandboxState, normalizeFreeSandboxState } from '../sandbox/sandbox-free-core.js';
import {
  RIDER_SHOPS, acceptRiderOrder, cancelRiderOrder, deliverRiderOrder, pickupRiderOrder, registerRider,
  riderAcceptBlock, riderBoard, riderFee, setRiderOnline,
} from '../sandbox/sandbox-rider-core.js';

const SHOP_IDS = ['outing_restaurant', 'outing_cafe', 'outing_sweets', 'outing_burger'];

function riderState(patch = {}) {
  let state = { ...createFreeSandboxState(), day: 2, clockMinutes: 12 * 60, energy: 100, coins: 0, currentLocationId: 'dorm_terrace', ...patch };
  state = registerRider(state, { name: '小P', vehicle: 'bike' }).state;
  return setRiderOnline(state, true).state;
}

test('rider: registration needs a name and survives a save round-trip', () => {
  const base = createFreeSandboxState();
  assert.equal(base.rider, null);
  assert.equal(registerRider(base, { name: '  ' }).ok, false);
  const reg = registerRider(base, { name: '小P', vehicle: 'scooter' });
  assert.equal(reg.ok, true);
  const back = normalizeFreeSandboxState(JSON.parse(JSON.stringify(reg.state)));
  assert.equal(back.rider.name, '小P');
  assert.equal(back.rider.vehicle, 'scooter');
  assert.equal(back.rider.online, false);
});

test('rider: board uses the four food shops, is stable within an hour and closed at night', () => {
  const state = riderState();
  const board = riderBoard(state);
  assert.ok(board.length >= 4);
  assert.ok(board.every((order) => SHOP_IDS.includes(order.shopId) && order.destId !== order.shopId));
  assert.deepEqual(riderBoard({ ...state, clockMinutes: 12 * 60 + 40 }).map((o) => o.id), board.map((o) => o.id));
  assert.equal(riderBoard({ ...state, clockMinutes: 23 * 60 }).length, 0);
  assert.deepEqual(RIDER_SHOPS.map((shop) => shop.id).sort(), [...SHOP_IDS].sort());
});

test('rider: fees grow with distance and rain adds 30%', () => {
  assert.ok(riderFee({ trip: 15 }) > riderFee({ trip: 5 }));
  assert.equal(riderFee({ trip: 10, rainy: true }), Math.round((100 * 1.3) / 5) * 5);
  const state = riderState();
  const dry = riderBoard(state);
  const wet = riderBoard(state, { rainy: true });
  assert.ok(wet.every((order, i) => order.fee > dry[i].fee));
});

test('rider: accept → pickup at the shop → deliver on time pays into part-time records', () => {
  let state = riderState();
  const order = riderBoard(state)[0];
  const accepted = acceptRiderOrder(state, order.id);
  assert.equal(accepted.ok, true);
  state = accepted.state;
  assert.ok(!riderBoard(state).some((o) => o.id === order.id), 'taken order leaves the board');
  assert.equal(pickupRiderOrder(state, order.id).ok, false, 'must be at the shop');
  state = pickupRiderOrder({ ...state, currentLocationId: order.shopId }, order.id).state;
  assert.equal(state.rider.active[0].status, 'picked');
  assert.equal(deliverRiderOrder(state, order.id).ok, false, 'must be at the destination');
  const done = deliverRiderOrder({ ...state, currentLocationId: order.destId }, order.id);
  assert.equal(done.ok, true);
  assert.equal(done.late, false);
  assert.equal(done.state.coins, order.fee);
  assert.equal(done.state.energy, 100 - 12);
  assert.equal(done.state.rider.completed, 1);
  assert.equal(done.state.rider.active.length, 0);
  assert.equal(done.state.partTimeRecords.at(-1).jobId, 'delivery');
});

test('rider: late delivery pays 60%, cancelling costs rating, limits are enforced', () => {
  let state = riderState();
  const [a, b, c] = riderBoard(state);
  state = acceptRiderOrder(state, a.id).state;
  state = acceptRiderOrder(state, b.id).state;
  assert.match(riderAcceptBlock(state), /最多/);
  assert.equal(acceptRiderOrder(state, c.id).ok, false);

  state = pickupRiderOrder({ ...state, currentLocationId: a.shopId }, a.id).state;
  const order = state.rider.active.find((o) => o.id === a.id);
  const lateState = { ...state, currentLocationId: a.destId, clockMinutes: state.clockMinutes + (order.deadline - order.acceptedAt) + 30 };
  const late = deliverRiderOrder(lateState, a.id);
  assert.equal(late.late, true);
  assert.equal(late.net, Math.round(a.fee * 0.6));
  assert.ok(late.state.rider.rating < 5);

  const cancelled = cancelRiderOrder(late.state, b.id);
  assert.equal(cancelled.state.rider.active.length, 0);
  assert.equal(cancelled.state.rider.cancelled, 1);

  assert.match(riderAcceptBlock({ ...riderState(), energy: 5 }), /体力/);
  assert.match(riderAcceptBlock(setRiderOnline(riderState(), false).state), /上线/);
});

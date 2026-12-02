import assert from 'node:assert/strict';
import test from 'node:test';
import { createSandboxState } from '../sandbox/sandbox-core.js';
import { buildSandboxAiContext } from '../sandbox/sandbox-affinity.js';
import {
  resolveSandboxCampusPresence, sandboxIdolsAt, sandboxIdolsHere, sandboxPeopleHere, buildSandboxPresencePrompt, formatSandboxPresenceLine,
} from '../sandbox/sandbox-presence.js';

function at(locationId, clockMinutes = 480, day = 1) {
  const state = createSandboxState({ day });
  state.currentLocationId = locationId;
  state.time.clockMinutes = clockMinutes;
  return state;
}

test('迁移旧日程抽签结果，刷新或来回访问不重抽，不修改存档', () => {
  const state = at('club_building');
  const before = structuredClone(state);
  const snapshot = resolveSandboxCampusPresence(state);
  const original = globalThis.HatsuWorld.campusBehavior.resolveProfileCampus({
    idol: state.idolId, freeMode: { clockMinutes: 480, postLiveDay: 1 },
  }, { getPresenceSlotKey: () => '1@morning' });
  const expectedNames = Object.keys(original.slots).filter(name => name !== state.idolId);
  assert.deepEqual(snapshot.visitors.map(row => row.name), expectedNames);
  for (const row of snapshot.visitors) {
    assert.equal(row.sourceLocationId, original.slots[row.name].locationId);
  }
  assert.deepEqual(resolveSandboxCampusPresence(JSON.parse(JSON.stringify(state))), snapshot);
  assert.deepEqual(resolveSandboxCampusPresence({ ...state, currentLocationId: 'inner_garden' }).visitors, snapshot.visitors);
  assert.deepEqual(state, before);
});

test('同一上午换钟点不重新抽人，过了午间才换一批', () => {
  const nine = resolveSandboxCampusPresence(at('inner_garden', 9 * 60));
  const nineThirty = resolveSandboxCampusPresence(at('inner_garden', 9 * 60 + 30));
  assert.equal(nine.slotKey, '1@morning');
  assert.deepEqual(nineThirty.visitors, nine.visitors);
  assert.notDeepEqual(resolveSandboxCampusPresence(at('inner_garden', 12 * 60)).slotKey, nine.slotKey);
});

test('简体名和字库名是同一个人，不会一边在场一边被写成已经离开', () => {
  const state = at('gymnasium', 9 * 60);
  state.sceneCast = {
    秦谷美鈴: { status: 'here', locationId: 'gymnasium', anchor: 'center', source: 'ai', intent: '在体育馆喝茶' },
  };
  const rows = sandboxIdolsAt(state, 'gymnasium').filter((row) => /美铃|美鈴/.test(row.name));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].activity, '在体育馆喝茶');
  assert.equal(sandboxIdolsAt(state, 'inner_garden').some((row) => /美铃|美鈴/.test(row.name)), false);
});

test('按日期和游戏时刻更新；午间与傍晚使用对应日程', () => {
  const morning = resolveSandboxCampusPresence(at('club_building'));
  const midday = resolveSandboxCampusPresence(at('club_building', 720));
  const evening = resolveSandboxCampusPresence(at('club_building', 1080));
  assert.equal(morning.timePhase, 'morning');
  assert.equal(midday.timePhase, 'midday');
  assert.equal(evening.timePhase, 'evening');
  assert.notDeepEqual(midday.visitors, morning.visitors);
  assert.notDeepEqual(resolveSandboxCampusPresence(at('club_building', 480, 2)).visitors, morning.visitors);
});

test('旧中庭映射新中庭；未开放建筑不误投放，学生会与部室栋是同一现场', () => {
  for (let day = 1; day <= 5; day++) {
    const state = at('club_building', 480, day);
    state.idolOrder = { mode: 'travel', locationId: 'home_classroom' };
    for (const row of resolveSandboxCampusPresence(state).visitors) {
      if (row.sourceLocationId === 'courtyard') assert.equal(row.locationId, 'inner_garden');
      if (['idol_classroom', 'special_education', 'dining_hall'].includes(row.sourceLocationId)) assert.equal(row.locationId, null);
    }
    assert.deepEqual(sandboxIdolsHere(state), sandboxIdolsHere({ ...state, currentLocationId: 'student_council' }));
    assert.equal(new Set(sandboxIdolsHere(state).map(row => row.name)).size, sandboxIdolsHere(state).length);
  }
});

test('担当跟随、停留和前往指令优先，绝不出现在自己的自然日程里', () => {
  const state = at('club_building');
  const count = value => sandboxIdolsHere(value).filter(row => row.name === state.idolId).length;
  assert.equal(count(state), 1);
  assert.ok(sandboxIdolsHere(state).find(row => row.name === state.idolId).isProducedIdol);
  assert.equal(count({ ...state, idolOrder: { mode: 'stay', locationId: 'inner_garden' } }), 0);
  assert.equal(count({ ...state, idolOrder: { mode: 'stay', locationId: 'club_building' } }), 1);
  assert.equal(count({ ...state, idolOrder: { mode: 'travel', locationId: 'club_building' } }), 0);
  assert.equal(resolveSandboxCampusPresence(state).visitors.some(row => row.name === state.idolId), false);
});

test('AI只收到当前地点的名单，其他偶像用自己的名字说话，2D体育馆与3D地点一致处理', () => {
  const state = at('club_building');
  const prompt = buildSandboxPresencePrompt(state);
  const here = sandboxIdolsHere(state);
  for (const row of here) assert.ok(prompt.includes(row.name));
  for (const row of resolveSandboxCampusPresence(state).visitors.filter(row => !here.some(person => person.name === row.name))) {
    assert.equal(prompt.includes(row.name), false);
  }
  assert.match(prompt, /前端已确认/);
  assert.match(prompt, /不要新增/);
  assert.match(prompt, /自己的名字做 speaker/);
  assert.doesNotMatch(prompt, /narrator Beat 转述/);
  assert.match(buildSandboxAiContext(state), /当前在场/);
  const mall = at('outing_mall');
  assert.deepEqual(sandboxIdolsHere(mall), []);
  assert.equal(sandboxPeopleHere(mall).some((person) => person.isProducedIdol), true);
  assert.match(buildSandboxPresencePrompt(mall), /购物中心/);
  assert.match(buildSandboxPresencePrompt(mall), /不要让名单以外的偶像开口/);
  assert.match(buildSandboxPresencePrompt(at('gymnasium')), /体育馆/);
  assert.match(buildSandboxPresencePrompt({ ...at('courtyard'), idolOrder: { mode: 'stay', locationId: 'home_classroom' } }), /没有偶像在场/);
});

test('地图地点列出其他偶像，担当和剧情调走的人不算在原处', () => {
  const state = at('home_classroom');
  const placed = resolveSandboxCampusPresence(state).visitors.find((row) => row.locationId);
  assert.ok(placed);
  const there = sandboxIdolsAt(state, placed.locationId);
  assert.ok(there.some((row) => row.name === placed.name));
  assert.equal(there.some((row) => row.name === state.idolId), false);
  assert.match(formatSandboxPresenceLine(there), new RegExp(placed.name));
  assert.equal(formatSandboxPresenceLine([]), '没有其他偶像');

  state.sceneCast = {
    [placed.name]: { status: 'here', locationId: 'gymnasium', anchor: 'center', source: 'ai', intent: '在体育馆练舞' },
  };
  assert.equal(sandboxIdolsAt(state, placed.locationId).some((row) => row.name === placed.name), false);
  const moved = sandboxIdolsAt(state, 'gymnasium').find((row) => row.name === placed.name);
  assert.equal(moved.activity, '在体育馆练舞');

  state.sceneCast = {
    花海咲季: { status: 'here', locationId: 'outing_karaoke', anchor: 'center', source: 'ai' },
  };
  assert.equal(sandboxIdolsAt(state, 'outing_mall').some((row) => row.name === '花海咲季'), true);
  assert.equal(sandboxIdolsAt(state, 'outing_cafe').some((row) => row.name === '花海咲季'), false);
  state.currentLocationId = 'outing_karaoke';
  const karaoke = buildSandboxPresencePrompt(state);
  assert.match(karaoke, /花海咲季/);
  assert.match(karaoke, /自己的名字做 speaker/);
});

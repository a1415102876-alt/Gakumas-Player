import assert from 'node:assert/strict';
import test from 'node:test';

import { createSandboxState, normalizeSandboxState } from '../sandbox/sandbox-core.js';
import {
  applySceneCastPatch,
  buildSandboxContactPrompt,
  extractSceneCastPatch,
  mergeSandboxCampusPresence,
  normalizeContactRequests,
} from '../sandbox/sandbox-cast.js';
import { sandboxIdolsHere } from '../sandbox/sandbox-presence.js';

test('旧沙盒存档迁移为空的角色覆盖与联络请求', () => {
  const state = normalizeSandboxState({ day: 2, idolId: '藤田琴音', currentLocationId: 'club_building' });
  assert.deepEqual(state.sceneCast, {});
  assert.deepEqual(state.contactRequests, []);
});

test('scene_cast 补丁只接受已知偶像、地点和锚点', () => {
  const parsed = extractSceneCastPatch(`<scene_cast>{"cast":[{"id":"十王星南","status":"approaching","locationId":"club_building","anchor":"door","intent":"跟着琴音来到门口"},{"id":"未知角色","status":"here","locationId":"club_building","anchor":"door"},{"id":"十王星南","status":"here","locationId":"not-a-place","anchor":"door"}]}</scene_cast>`);
  assert.equal(parsed.ok, true);
  const result = applySceneCastPatch(createSandboxState(), parsed.patch);
  assert.equal(result.applied.length, 1);
  assert.equal(result.state.sceneCast['十王星南'].status, 'approaching');
  assert.equal(result.state.sceneCast['十王星南'].anchor, 'door');
  assert.ok(result.rejected.length >= 2);
});

test('脚本在场与 AI/玩家覆盖合并，覆盖只替换同名偶像', () => {
  const state = createSandboxState({ idolId: '藤田琴音' });
  state.currentLocationId = 'club_building';
  const baseline = [{ name: '十王星南', locationId: 'club_building', activity: '处理事务', activityId: 'student_council', isProducedIdol: false }];
  state.sceneCast = {
    '十王星南': { source: 'ai', status: 'here', locationId: 'inner_garden', anchor: 'bench', intent: '在中庭等待', updatedAt: { day: 1, minutes: 480 } },
    '雨夜燕': { source: 'player', status: 'here', locationId: 'club_building', anchor: 'door', intent: '应邀前来', updatedAt: { day: 1, minutes: 480 } },
  };
  const merged = mergeSandboxCampusPresence(baseline, state);
  assert.equal(merged.find((row) => row.name === '十王星南'), undefined);
  assert.equal(merged.find((row) => row.name === '雨夜燕').anchor, 'door');
  assert.equal(merged.find((row) => row.name === '雨夜燕').source, 'player');
});

test('联络请求支持 pending、accepted、delayed、rejected 并限制数量', () => {
  const requests = normalizeContactRequests([
    { id: 'r1', idolId: '花海佑芽', destinationLocationId: 'club_building', status: 'accepted', createdAt: { day: 1, minutes: 480 } },
    { id: 'r2', idolId: '藤田琴音', destinationLocationId: 'bad', status: 'unknown' },
  ]);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].status, 'accepted');
  assert.equal(requests[1].status, 'pending');
  assert.equal(requests[1].destinationLocationId, 'home_classroom');
});

test('没有 scene_cast 标签时不会误改状态', () => {
  const parsed = extractSceneCastPatch('<beat>普通剧情</beat>');
  assert.equal(parsed.ok, false);
  const state = createSandboxState();
  assert.deepEqual(applySceneCastPatch(state, null).state.sceneCast, {});
  assert.deepEqual(sandboxIdolsHere(state), sandboxIdolsHere({ ...state }));
});

test('手机联络提示词要求三态结果并绑定请求编号', () => {
  const prompt = buildSandboxContactPrompt({
    idolId: '紫云清夏',
    requestId: 'phone-1',
    destinationLocationId: 'club_building',
    destinationLabel: '部室栋',
  });
  assert.match(prompt, /accepted/);
  assert.match(prompt, /delayed/);
  assert.match(prompt, /rejected/);
  assert.match(prompt, /phone-1/);
  assert.match(prompt, /scene_cast/);
});

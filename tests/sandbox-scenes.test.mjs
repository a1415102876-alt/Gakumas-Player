import test from 'node:test';
import assert from 'node:assert/strict';
import { confineScriptToScenes, describeWhereabouts, matchScene, sameSceneGroup, sceneChoices, sceneGroupFor } from '../sandbox/sandbox-scenes.js';
import { buildOutingOpeningPrompt, createOuting } from '../sandbox/sandbox-outing.js';
import { LOCATION_AREAS, SANDBOX_LOCATIONS } from '../sandbox/sandbox-world.js';
import { resolveBeatBackgroundAsset } from '../beat-background-assets.js';
import { normalizeChatReply } from '../beat-chat.js';

test('特殊教室是一组场景：入口大厅、舞蹈、声乐、视觉、综合训练、广播', () => {
  const group = sceneGroupFor('school_entrance_hall');
  assert.equal(group.id, 'special_classroom');
  assert.equal(group.entryId, 'school_entrance_hall');
  assert.deepEqual(group.scenes.map((scene) => scene.locationId), [
    'school_entrance_hall', 'dance_room', 'vocal_room', 'visual_room', 'training_room', 'broadcast_room',
  ]);
  assert.equal(sceneGroupFor('visual_room').id, 'special_classroom');
  assert.ok(sameSceneGroup('dance_room', 'school_entrance_hall'));
  assert.equal(sameSceneGroup('dance_room', 'idol_rooftop'), false);
});

test('大堂、部室栋、运动场、宿舍也有子场景；校内地图和单独地点自成一组', () => {
  assert.deepEqual(sceneGroupFor('hall_exterior').scenes.map((scene) => scene.locationId), ['hall_exterior', 'hall_seats', 'hall_offstage', 'hall_waiting']);
  assert.ok(sceneGroupFor('club_building').scenes.some((scene) => scene.locationId === 'student_council'));
  assert.ok(sameSceneGroup('school_pool', 'school_ground'));
  assert.ok(sameSceneGroup('dorm_laundry', 'dorm_terrace'));
  assert.ok(sameSceneGroup('shared_space', 'dorm_terrace'), '交流空间在宿舍');
  assert.equal(sameSceneGroup('shared_space', 'club_building'), false);
  const home = sceneGroupFor('home_classroom');
  assert.equal(home.scenes.length, 1, '校内地图那一组不是场景组');
  assert.equal(sameSceneGroup('home_classroom', 'gymnasium'), false);
  assert.equal(sceneGroupFor('outing_park').scenes.length, 1);
});

test('每个地点的背景都能找到资源，每个地点最多属于一组', () => {
  for (const location of SANDBOX_LOCATIONS) {
    assert.equal(resolveBeatBackgroundAsset(location.background).matched, true, `${location.id} ${location.background}`);
  }
  const seen = new Set();
  for (const area of LOCATION_AREAS) {
    for (const id of area.memberIds) {
      assert.equal(seen.has(id), false, id);
      seen.add(id);
    }
  }
});

test('AI 写的场景对回组内：值、别名、地点名都认，认不得就沿用上一个场景', () => {
  const group = sceneGroupFor('school_entrance_hall');
  const choices = sceneChoices(group, { minutes: 10 * 60 });
  const dance = choices.find((scene) => scene.locationId === 'dance_room');
  assert.equal(matchScene(dance.value, choices).locationId, 'dance_room');
  assert.equal(matchScene('3d-adv-visualroom-00-00', choices).locationId, 'visual_room');
  assert.equal(matchScene('声乐练习室', choices).locationId, 'vocal_room');
  assert.equal(matchScene('outschool-karaoke-in-00', choices), null, '组外的场景不认');
  const beat = (bg) => `<beat speaker="花海咲季" cue="说话" face="高兴" look="camera" position="center"${bg ? ` background="${bg}"` : ''} shot="medium"><display lang="zh">嗯</display><tts lang="ja">うん</tts></beat>`;
  const script = [beat('outschool-karaoke-in-00'), beat('3d-adv-visualroom-00-00'), beat(''), beat('声乐练习室')].join('\n');
  const confined = confineScriptToScenes(script, group, { minutes: 10 * 60, startId: 'dance_room' });
  assert.deepEqual(confined.visited, ['dance_room', 'visual_room', 'vocal_room']);
  assert.equal(confined.lastLocationId, 'vocal_room');
  const backgrounds = [...confined.script.matchAll(/background="([^"]*)"/g)].map((match) => match[1]);
  assert.equal(backgrounds.length, 4);
  assert.equal(backgrounds[0], dance.value);
  assert.equal(backgrounds[2], backgrounds[1], '没写 background 的沿用上一个');
  assert.equal(normalizeChatReply(confined.script, { preserveBackground: true }).ok, true);
});

test('外出提示词：场景组列出可选场景和偶像在哪；单个场景时 background 固定', () => {
  const outing = createOuting({ day: 1, slotIndex: 0, locationId: 'school_entrance_hall', placeLabel: '特殊教室', people: ['藤田琴音', '花海咲季'], producedIdolId: '藤田琴音', producedPresent: true });
  const scenes = sceneChoices(sceneGroupFor('school_entrance_hall'), { minutes: 10 * 60, currentId: 'school_entrance_hall' });
  const prompt = buildOutingOpeningPrompt(outing, { background: scenes[0].value, scenes, whereabouts: describeWhereabouts([{ name: '花海咲季', sceneLabel: '舞蹈练习室', activity: '自主练习' }]) });
  assert.match(prompt, /【场景】/);
  assert.match(prompt, /视觉训练室：env_3d_adv_visualroom/);
  assert.match(prompt, /学园入口大厅：[^\n]*← 制作人现在在这里/);
  assert.match(prompt, /花海咲季在舞蹈练习室（自主练习）/);
  assert.match(prompt, /最多换一次/);
  const single = buildOutingOpeningPrompt({ ...outing, locationId: 'outing_park' }, { background: 'park-bg' });
  assert.match(single, /background 固定为 park-bg/);
  assert.doesNotMatch(single, /【场景】/);
});

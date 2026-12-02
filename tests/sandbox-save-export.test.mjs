import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createSandboxState } from '../sandbox/sandbox-core.js';
import {
  SANDBOX_SAVE_EXPORT_FORMAT,
  SANDBOX_SAVE_EXPORT_VERSION,
  SANDBOX_STORAGE_KEY,
  applySandboxSaveImport,
  clearSandboxSave,
  exportSandboxSaveBundle,
  formatSaveFilename,
  parseSandboxSaveImport,
  readPhoneMusicLiked,
  readSandboxSave,
  writePhoneMusicLiked,
  writeSandboxSave,
} from '../sandbox/sandbox-save.js';
import {
  SANDBOX_PHONE_LIKED_KEY,
  SANDBOX_PHONE_STORAGE_KEY,
  addPhoneFriend,
  appendPhoneMessage,
  defaultPhoneState,
  readPhoneState,
  writePhoneState,
} from '../sandbox/sandbox-phone.js';
import { buildSandboxAiContext } from '../sandbox/sandbox-affinity.js';
import { evaluateMilestone, recordMilestone } from '../sandbox/sandbox-calendar.js';
import { recordNightActivity } from '../sandbox/sandbox-sns.js';

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    has: (key) => map.has(key),
  };
}

test('完整存档导出包含全部状态、手机聊天记录与可读上下文，清空后可 100% 完整导入恢复', () => {
  const storage = makeMemoryStorage();
  let state = createSandboxState({ idolId: '藤田琴音', day: 6 });
  state.flags = { produceStarted: true, lineUnread: true };
  state.wallet = { coins: 1680, fame: 42 };
  state.stats = { stamina: 65, stress: 22, trust: 48, Vo: 240, Da: 310, Vi: 280 };
  state.currentLocationId = 'dance_room';
  state.currentBackground = '3d-adv-danceroom-00-00-noon';
  state.dayMemories = [
    { day: 1, text: '第一天放学后和琴音在家教室定下初次公演目标。' },
    { day: 5, text: '休息日一起逛商店街吃了可乐饼，为第 6 日期中考试调整状态。' },
  ];
  state.chatHistory = [
    { day: 6, idolId: '藤田琴音', role: 'user', text: '上午期中考试表现很稳！', content: '上午期中考试表现很稳！', label: '制作人' },
    { day: 6, idolId: '藤田琴音', role: 'assistant', text: '嘿嘿，多亏制作人陪我练了那么久！', content: '<beat speaker="藤田琴音">嘿嘿，多亏制作人陪我练了那么久！</beat>', label: '藤田琴音' },
  ];
  state = recordMilestone(state, evaluateMilestone('exam', state)).state;
  state = recordNightActivity(state, {
    activity: '半夜偷偷在宿舍走廊默背舞步到十一点半。',
    visibility: 'secret',
    post: null,
    nextDayHint: '眼下带着一点淡淡的倦意，但眼神很亮。',
    nextDayEffect: { stamina: -6, stress: 2, Vo: 0, Da: 5, Vi: 0 },
  }, { source: 'ai' }).state;
  state.bond = { level: 3, seen: [2, 3], memories: [{ level: 2, day: 3, title: '傍晚的约定', text: '在天台约定绝不放弃。' }] };
  state.growth = {
    tracks: { Vo: {}, Da: { footwork: 'mastered' }, Vi: {} },
    log: [{ id: 1, day: 4, slotIndex: 2, kind: 'training', attribute: 'Da', pointId: 'footwork', title: '重心转换', step: 'master', tier: 'peak', method: '镜前分解', note: '转身刹停不再晃动', gains: 'Da+35' }],
    seq: 1,
  };
  state.shop = { owned: { outfit_solo1: 1, goods_console: 1 }, wearing: { 藤田琴音: 'outfit_solo1' }, worn: ['outfit_solo1'], giftLog: [], known: {}, games: [{ day: 4, result: 'lose', score: '1:2', said: '耶我赢啦' }] };

  let phone = defaultPhoneState('藤田琴音');
  phone = appendPhoneMessage(phone, '藤田琴音', 'assistant', '制作人，刚才排练超顺利！');
  phone = appendPhoneMessage(phone, '藤田琴音', 'user', '继续保持，注意休息。');
  phone = addPhoneFriend(phone, '花海咲季').phone;
  phone = appendPhoneMessage(phone, '花海咲季', 'assistant', '下次一起比一场。');
  state.phone = phone;

  writeSandboxSave(state, storage);
  writePhoneMusicLiked(storage, ['PlayList/kotone_01.mp3']);

  const aiContext = buildSandboxAiContext(state, { locationLabel: '舞蹈室' });
  const bundle = exportSandboxSaveBundle(state, {
    storage,
    locationLabel: '舞蹈室',
    aiContext,
    exportedAt: '2026-12-02T11:00:00.000Z',
  });

  assert.equal(bundle.format, SANDBOX_SAVE_EXPORT_FORMAT);
  assert.equal(bundle.version, SANDBOX_SAVE_EXPORT_VERSION);
  assert.equal(bundle.meta.idolId, '藤田琴音');
  assert.equal(bundle.meta.day, 6);
  assert.equal(bundle.meta.counts.chatTurns, 2);
  assert.equal(bundle.meta.counts.dayMemories, 2);
  assert.equal(bundle.meta.counts.phoneMessages, 3);
  assert.equal(bundle.meta.counts.nightLogs, 1);

  // 可读上下文同时提供结构化摘要、Markdown 与完整 AI 上下文快照
  assert.match(bundle.readableContext.summary, /藤田琴音/);
  assert.match(bundle.readableContext.markdown, /# 初星日常沙盒存档上下文/);
  assert.match(bundle.readableContext.markdown, /期中考试/);
  assert.match(bundle.readableContext.markdown, /半夜偷偷在宿舍走廊默背舞步/);
  assert.match(bundle.readableContext.markdown, /制作人，刚才排练超顺利！/);
  assert.match(bundle.readableContext.markdown, /上午期中考试表现很稳！/);
  assert.match(bundle.readableContext.markdown, /## 当前 AI 系统上下文快照/);
  assert.equal(bundle.readableContext.aiContext, aiContext);

  const jsonText = JSON.stringify(bundle);

  // 清空存档：主存档和手机聊天都应被清空
  clearSandboxSave(storage);
  assert.equal(storage.has(SANDBOX_STORAGE_KEY), false);
  assert.equal(storage.has(SANDBOX_PHONE_STORAGE_KEY), false);
  assert.deepEqual(readSandboxSave(storage).phone.messages['藤田琴音'], []);
  assert.deepEqual(readPhoneState(storage).messages['藤田琴音'], []);

  // 重新导入并验证所有字段 100% 恢复
  const imported = applySandboxSaveImport(jsonText, storage);
  assert.equal(imported.ok, true);

  const reloaded = readSandboxSave(storage);
  assert.equal(reloaded.day, 6);
  assert.equal(reloaded.idolId, '藤田琴音');
  assert.equal(reloaded.currentLocationId, 'dance_room');
  assert.deepEqual(reloaded.stats, state.stats);
  assert.deepEqual(reloaded.wallet, state.wallet);
  assert.equal(reloaded.calendar.records.exam.rank, state.calendar.records.exam.rank);
  assert.equal(reloaded.bond.level, 3);
  assert.equal(reloaded.growth.log[0].note, '转身刹停不再晃动');
  assert.equal(reloaded.shop.wearing['藤田琴音'], 'outfit_solo1');
  assert.equal(reloaded.sns.nightLog[0].visibility, 'secret');
  assert.equal(reloaded.chatHistory.length, 2);
  assert.equal(reloaded.dayMemories.length, 2);
  assert.equal(reloaded.phone.messages['藤田琴音'].length, 2);
  assert.equal(reloaded.phone.messages['花海咲季'][0].text, '下次一起比一场。');
  assert.deepEqual(readPhoneState(storage).messages['藤田琴音'].map((m) => m.text), [
    '制作人，刚才排练超顺利！',
    '继续保持，注意休息。',
  ]);
  assert.deepEqual(readPhoneMusicLiked(storage), ['PlayList/kotone_01.mp3']);
  assert.match(formatSaveFilename(reloaded, 'json'), /^hatsu-sandbox-藤田琴音-day6-\d{8}-\d{4}\.json$/);
});

test('旧版存档自动迁移手机聊天记录，兼容纯 state JSON 导入，非法文件返回清晰错误', () => {
  const storage = makeMemoryStorage();
  const legacyState = createSandboxState({ idolId: '藤田琴音', day: 3 });
  delete legacyState.phone;
  storage.setItem(SANDBOX_STORAGE_KEY, JSON.stringify(legacyState));
  writePhoneState(storage, appendPhoneMessage(defaultPhoneState('藤田琴音'), '藤田琴音', 'assistant', '旧版手机里的消息'));

  const migrated = readSandboxSave(storage);
  assert.equal(migrated.phone.messages['藤田琴音'][0].text, '旧版手机里的消息');

  const rawImport = parseSandboxSaveImport(JSON.stringify(legacyState));
  assert.equal(rawImport.ok, true);
  assert.equal(rawImport.state.day, 3);

  assert.equal(parseSandboxSaveImport('').ok, false);
  assert.equal(parseSandboxSaveImport('{not json').ok, false);
  assert.equal(parseSandboxSaveImport(JSON.stringify({ hello: 'world' })).ok, false);
});

test('sandbox-home 页面与逻辑完整接入导出完整存档、导入存档、导出可读上下文与手机存档制', async () => {
  const [html, js] = await Promise.all([
    readFile(new URL('../sandbox-home.html', import.meta.url), 'utf8'),
    readFile(new URL('../sandbox/sandbox-home.js', import.meta.url), 'utf8'),
  ]);
  for (const id of ['sandboxExportSaveBtn', 'sandboxImportSaveBtn', 'sandboxStartImportBtn', 'sandboxExportContextBtn', 'sandboxImportSaveInput', 'sandboxSaveTransferStatus']) {
    assert.match(html, new RegExp(`id="${id}"`), `HTML 应包含 #${id}`);
  }
  assert.match(js, /exportCurrentSave/);
  assert.match(js, /exportReadableContext/);
  assert.match(js, /importSavePayload/);
  assert.match(js, /getPhone:\s*\(\)\s*=>\s*normalizePhoneState/);
  assert.match(js, /setPhone:\s*\(nextPhone\)\s*=>/);
  // 回归校验：resetTransientRuntimeState 中赋值的每个局部变量必须都在 sandbox-home.js 中声明，且导入存档走 writeSaveRaw 不截断好感
  assert.match(js, /state\s*=\s*writeSaveRaw\(imported\.state\)/);
  const resetBody = js.match(/function resetTransientRuntimeState\(\)\s*\{([\s\S]*?)\n\}/)?.[1] || '';
  assert.ok(resetBody.length > 0, '应存在 resetTransientRuntimeState');
  for (const match of resetBody.matchAll(/^\s*([a-zA-Z_$][\w$]*)\s*=\s*/gm)) {
    const varName = match[1];
    assert.match(js, new RegExp(`\\b(?:let|var)\\s+${varName}\\b`), `resetTransientRuntimeState 赋值变量 ${varName} 必须已声明`);
  }
});

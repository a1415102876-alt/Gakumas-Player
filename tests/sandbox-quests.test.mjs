import assert from 'node:assert/strict';
import test from 'node:test';

import { applyAction, createSandboxState } from '../sandbox/sandbox-core.js';
import { buildDailyJournal } from '../sandbox/sandbox-journal.js';
import { buildSandboxAiContext } from '../sandbox/sandbox-affinity.js';
import { normalizeChatReply } from '../beat-chat.js';
import {
  applyQuestEffects,
  getStep1QuestPack,
  isFirstLiveReady,
  parsePraiseFlag,
  praiseQuestHint,
} from '../sandbox/sandbox-quests.js';

test('exposes the four Step1 Kotone quests', () => {
  const pack = getStep1QuestPack('藤田琴音');
  assert.equal(pack.length, 4);
  assert.deepEqual(pack.map((quest) => quest.id), [
    'kotone-rest',
    'kotone-confidence',
    'kotone-work',
    'kotone-scholarship',
  ]);
});

test('praise hint is injected until the confidence quest is full', () => {
  const state = createSandboxState({ idolId: '藤田琴音' });
  assert.match(praiseQuestHint(state), /【初星任务标记】praise_kotone/);
  // 琴音的自信改由课题层判断，AI 上下文不再要求夸奖标记。
  assert.doesNotMatch(buildSandboxAiContext(state), /【初星任务标记】praise_kotone/);
  assert.equal(parsePraiseFlag('谢谢。\n【初星任务标记】praise_kotone'), true);
  assert.equal(parsePraiseFlag('<quest_flag id="praise_kotone" />'), true);
  assert.equal(parsePraiseFlag('只是普通对话。'), false);
  const raw = '<beat speaker="藤田琴音">谢谢制作人夸奖。</beat>\n【初星任务标记】praise_kotone';
  const normalized = normalizeChatReply(raw, { background: '家·教室（午）' });
  assert.equal(normalized.ok, true);
  assert.doesNotMatch(normalized.script, /praise_kotone/);
  assert.equal(normalized.beats[0].text, '谢谢制作人夸奖。');
  let filled = state;
  for (let index = 0; index < 10; index += 1) filled = applyQuestEffects(filled, { type: 'praise', count: 1 });
  assert.equal(praiseQuestHint(filled), '');
  assert.doesNotMatch(buildSandboxAiContext(filled), /【初星任务标记】praise_kotone/);
});

test('advances praise and scholarship events and completes their quests', () => {
  let state = createSandboxState({ idolId: '藤田琴音' });
  for (let index = 0; index < 10; index += 1) state = applyQuestEffects(state, { type: 'praise', count: 1 });
  state = applyQuestEffects(state, { type: 'scholarship_meeting' });

  assert.equal(state.questState['kotone-confidence'].status, 'completed');
  assert.equal(state.questState['kotone-scholarship'].status, 'completed');
});

test('derives the work quest from completed commission entries', () => {
  let state = createSandboxState({ idolId: '藤田琴音' });
  state = applyAction(state, { kind: 'commission', commissionId: 'one' }).state;
  state = applyAction(state, { kind: 'commission', commissionId: 'two' }).state;
  state = applyQuestEffects(state, { type: 'sync_from_timeline' });

  assert.equal(state.questState['kotone-work'].progress, 2);
  assert.equal(state.questState['kotone-work'].status, 'completed');
});

test('tracks three recovery days and requires every quest before First Live', () => {
  let state = createSandboxState({ idolId: '藤田琴音' });
  for (let index = 0; index < 3; index += 1) {
    state = applyQuestEffects(state, { type: 'day_settled', growthActions: 0, commissionCount: 0 });
  }
  assert.equal(state.questState['kotone-rest'].status, 'completed');
  assert.equal(isFirstLiveReady(state), false);
});

test('builds a compact daily journal from the action ledger', () => {
  let state = createSandboxState({ idolId: '藤田琴音' });
  state = applyAction(state, { kind: 'lesson' }).state;
  state = applyAction(state, { kind: 'commission', commissionId: 'sample' }).state;
  const journal = buildDailyJournal(state, 1);

  assert.equal(journal.day, 1);
  assert.equal(journal.actions.length, 2);
  assert.equal(journal.totalDuration, 180);
  assert.equal(journal.rewards.coins, 100);
});

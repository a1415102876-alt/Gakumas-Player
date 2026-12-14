import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APARTMENT_LOCATION_ID,
  attemptConfession,
  buildFreeSandboxContext,
  createFreeSandboxState,
  evaluateFirstLiveReadiness,
  markFirstLiveCleared,
  performLocationActivity,
  resolveFreeWorldLocations,
  sleepToNextDay,
} from '../sandbox/sandbox-free-core.js';
import {
  completeQuestStep,
  startCohabitationQuest,
} from '../sandbox/sandbox-free-quests.js';

test('location activities: training boosts produced idol stats, rest restores energy, part-time earns coins', () => {
  let state = createFreeSandboxState({ startMode: 'picked', initialIdolId: 'fktn' });
  const voBefore = state.roster.fktn.stats.Vo;

  const train = performLocationActivity(state, 'train_Vo', { presentIdolIds: ['fktn'] });
  assert.equal(train.ok, true);
  state = train.state;
  assert.equal(state.roster.fktn.stats.Vo, voBefore + 18);
  assert.equal(state.energy, 75);
  assert.equal(state.clockMinutes, 8 * 60 + 45);

  const rest = performLocationActivity(state, 'rest_meal');
  assert.equal(rest.ok, true);
  state = rest.state;
  assert.equal(state.energy, 100);
  assert.equal(state.coins, 1050);

  const work = performLocationActivity(state, 'part_time');
  assert.equal(work.ok, true);
  state = work.state;
  assert.equal(state.coins, 1450);
  assert.equal(state.energy, 75);
});

test('First Live readiness checks total stats + bond breakthrough and marks cleared with rewards', () => {
  let state = createFreeSandboxState({ startMode: 'picked', initialIdolId: 'fktn' });
  assert.equal(evaluateFirstLiveReadiness(state.roster.fktn).ready, false);

  state.roster.fktn.stats = { Vo: 90, Da: 80, Vi: 80 }; // 250 >= 240
  state.roster.fktn.bondSeen = [2]; // watched the first bond episode
  assert.equal(evaluateFirstLiveReadiness(state.roster.fktn).ready, false, 'the signature song is not ready yet');
  assert.match(evaluateFirstLiveReadiness(state.roster.fktn).reason, /主打歌/);
  state.roster.fktn.song = { stage: 'practice', mastery: 100, milestonesSeen: [34, 67, 100], demo: { arrangement: 'piano', tempo: 'mid', mood: 'tender' } };
  assert.equal(evaluateFirstLiveReadiness(state.roster.fktn).ready, true);

  state = markFirstLiveCleared(state, 'fktn');
  assert.equal(state.roster.fktn.firstLiveCleared, true);
  assert.ok(state.coins >= 2000);
  assert.ok(state.roster.fktn.memoryHooks.some((h) => h.includes('初次公演')));
  assert.equal(state.roster.fktn.song.stage, 'debuted');
});

test('Confession respects affection threshold, monogamy vs poly mode, and poly love-triangle context hint', () => {
  let state = createFreeSandboxState({ startMode: 'picked', initialIdolId: 'fktn', romanceMode: 'monogamy' });
  // Below 70 -> deferred
  const low = attemptConfession(state, 'fktn');
  assert.equal(low.ok, true);
  assert.equal(low.outcome, 'deferred');
  assert.equal(low.state.roster.fktn.isLover, false);

  // At 75 -> accepted
  state.roster.fktn.affection = 75;
  const ok = attemptConfession(state, 'fktn');
  assert.equal(ok.outcome, 'accepted');
  state = ok.state;
  assert.equal(state.roster.fktn.isLover, true);
  assert.equal(state.roster.fktn.unlockedCap, 100);

  // Monogamy blocks second confession
  state.roster.hski.affection = 80;
  const blocked = attemptConfession(state, 'hski');
  assert.equal(blocked.ok, false);
  assert.equal(blocked.outcome, 'monogamy_locked');

  // Poly allows second confession and injects jealousy/love-triangle hint when both are present
  state.settings.romanceMode = 'poly';
  const ok2 = attemptConfession(state, 'hski');
  assert.equal(ok2.outcome, 'accepted');
  state = ok2.state;
  state.companions = [
    { idolId: 'fktn', purpose: '同行', sinceMinutes: 600 },
    { idolId: 'hski', purpose: '同行', sinceMinutes: 600 },
  ];
  const ctx = buildFreeSandboxContext(state);
  assert.ok(ctx.includes('修罗场氛围'));
});

test('Cohabitation 2-step prep quest unlocks cohabiting night home & next-day apartment wakeup', () => {
  let state = createFreeSandboxState({ startMode: 'picked', initialIdolId: 'fktn' });
  state.roster.fktn.affection = 85;
  state.roster.fktn.isLover = true;

  const started = startCohabitationQuest(state, 'fktn');
  assert.equal(started.ok, true);
  state = started.state;

  // Step 1: shopping street -> grants key item
  const s1 = completeQuestStep(state, started.quest.id, { chosenOption: started.quest.steps[0].choicePivot[0] });
  state = s1.state;
  assert.equal(s1.completed, false);
  assert.equal(state.roster.fktn.cohabiting, false);

  // Step 2: deliver to apartment -> unlocks cohabiting!
  const s2 = completeQuestStep(state, started.quest.id, { chosenOption: started.quest.steps[1].choicePivot[0] });
  state = s2.state;
  assert.equal(s2.completed, true);
  assert.equal(state.roster.fktn.cohabiting, true);

  // Night location defaults to apartment, and next day wakes up in apartment
  state = { ...state, companions: [], clockMinutes: 21 * 60 + 30 };
  assert.equal(resolveFreeWorldLocations(state).fktn.locationId, APARTMENT_LOCATION_ID);
  assert.equal(sleepToNextDay(state).currentLocationId, APARTMENT_LOCATION_ID);
});

import assert from 'node:assert/strict';
import test from 'node:test';

import { createSandboxState } from '../sandbox/sandbox-core.js';
import { buildDailyBundlePrompt, parseDailyBundle } from '../sandbox/sandbox-daily-bundle.js';

test('Day-1 daily bundle merges stories, inline side-story clues, and 3 commissions into one prompt/response', () => {
  const state = createSandboxState({ idolId: '藤田琴音' });
  const prompt = buildDailyBundlePrompt({
    state,
    includeMemory: false,
    includeMissedFarewell: false,
    includeStories: true,
    includeCommissions: true,
  });
  assert.doesNotMatch(prompt, /memory（昨日记忆/);
  assert.doesNotMatch(prompt, /missedFarewell/);
  assert.match(prompt, /stories（今日故事指导 \+ 手机线索文案/);
  assert.match(prompt, /quests（今日 3 条对外商业委托/);

  const fakeReply = JSON.stringify({
    stories: [
      {
        idols: ['花海咲季', '仓本千奈'],
        locationId: 'dance_room',
        start: '10:00',
        end: '10:45',
        premise: '咲季拉着千奈加练基础舞步，千奈连连求饶却还是咬牙跟上了。',
        brief: '舞蹈室里，咲季拉着千奈加练基础步，千奈虽然喊累但坚持完成了。',
        title: '舞蹈室的魔鬼加练',
        today: '上午舞蹈室附近似乎很热闹，能看到咲季和千奈的身影。',
        post: { author: '花海咲季', text: '上午十点在舞蹈室带千奈特训！路过的话可以来看看成果！' },
        reply: { author: '仓本千奈', text: '呜幕……腿要断掉啦，但是人家不会认输的！' },
        missed: '今天的特训总算咬牙撑完了，腿好酸呀。',
      },
      {
        idols: ['月村手毬', '秦谷美铃'],
        locationId: 'vocal_room',
        start: '15:00',
        end: '15:45',
        premise: '美铃泡好了热茶劝手毬歇一会儿，手毬嘴硬说还要再唱一遍。',
        brief: '声乐室里，美铃劝手毬休息喝茶，两人拌嘴后还是一起喝了茶。',
        title: '声乐室的午后茶歇',
        today: '放学后声乐室飘出了花茶香气，手毬和美铃好像都在那里。',
        post: { author: '秦谷美铃', text: '下午三点在声乐室泡了花茶，顺便盯着某人别练过头哦♪' },
        reply: { author: '月村手毬', text: '谁练过头了！……茶先放着，唱完这句再喝。' },
        missed: '被硬按着喝完了一整壶花茶，勉强算润喉吧。',
      },
    ],
    quests: [
      { title: '商店街周末暖场舞台', desc: '接受商店街商会邀约，在周末客流前完成两首暖场曲与简短问候。', tag: 'stage', locationId: 'shopping_street' },
      { title: '社区电台短访谈录制', desc: '前往地方电台录制十分钟节目，介绍近期练习并清唱副歌。', tag: 'syngup', locationId: 'local_radio' },
      { title: '甜品店开业宣传站台', desc: '配合新开甜品店进行开业剪彩与试吃推荐合影。', tag: 'diet', locationId: 'shopping_mall' },
    ],
  });

  const parsed = parseDailyBundle(fakeReply, {
    day: 1,
    now: 8 * 60,
    producedIdolId: '藤田琴音',
    fame: 0,
    includeMemory: false,
    includeMissedFarewell: false,
    includeStories: true,
    includeCommissions: true,
  });

  assert.equal(parsed.ok, true);
  assert.equal(parsed.storyGuide.stories.length, 2);
  assert.equal(parsed.sideStories.items.length, 2);
  assert.equal(parsed.cluesApplied, true);
  assert.ok(parsed.sideStories.items.some((item) => item.title === '舞蹈室的魔鬼加练'));
  assert.equal(parsed.commissions.slots.length, 3);
  assert.equal(parsed.commissions.source, 'ai');
});

test('Cross-day bundle extracts memory, missedFarewell, stories, and commissions in one call and degrades cleanly', () => {
  const endingState = createSandboxState({ idolId: '十王星南' });
  const nextState = { ...endingState, day: 2 };
  const prompt = buildDailyBundlePrompt({
    state: nextState,
    endingState,
    includeMemory: true,
    includeMissedFarewell: true,
    includeStories: true,
    includeCommissions: true,
  });
  assert.match(prompt, /memory（昨日记忆/);
  assert.match(prompt, /missedFarewell（补发晚安 LINE/);

  const reply = '```json\n' + JSON.stringify({
    memory: '第 1 日和十王星南签下一年契约，她虽然嘴上从容，却在声乐课后认真记下了制作思路。',
    missedFarewell: '今天辛苦了，前辈。明天也请让我看看你的制作手腕哦，晚安♪',
    stories: [],
    quests: [],
  }) + '\n```';

  const parsed = parseDailyBundle(reply, {
    day: 2,
    now: 8 * 60,
    producedIdolId: '十王星南',
    fame: 10,
    includeMemory: true,
    includeMissedFarewell: true,
    includeStories: true,
    includeCommissions: true,
    fallbackMemory: '兜底记忆',
    fallbackFarewell: '兜底晚安',
  });

  assert.equal(parsed.ok, true);
  assert.match(parsed.memory, /十王星南/);
  assert.match(parsed.missedFarewell, /前辈/);
  assert.equal(parsed.commissions.slots.length, 3, 'empty quests falls back cleanly to static pool');
  assert.equal(parsed.commissions.source, 'static');

  const broken = parseDailyBundle('not json at all', {
    day: 2,
    producedIdolId: '十王星南',
    includeMemory: true,
    includeMissedFarewell: true,
    fallbackMemory: '兜底记忆',
    fallbackFarewell: '兜底晚安',
  });
  assert.equal(broken.ok, false);
  assert.equal(broken.memory, '兜底记忆');
  assert.equal(broken.missedFarewell, '兜底晚安');
  assert.equal(broken.commissions.slots.length, 3);
});

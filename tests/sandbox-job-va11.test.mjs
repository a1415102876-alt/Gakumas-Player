import test from 'node:test';
import assert from 'node:assert/strict';

import { checkVa11Available, pickVa11Cameo, va11IdolLore } from '../sandbox/sandbox-job-va11.js';

const fakeFetch = (okUrls) => async (url) => ({ ok: okUrls.some((part) => String(url).includes(part)) });

test('VA-11 shift is available only when the page and the local art are both served', async () => {
  assert.equal(await checkVa11Available({ refresh: true, fetchImpl: fakeFetch(['shift.html', 'characters-manifest.json']) }), true);
  assert.equal(await checkVa11Available({ refresh: true, fetchImpl: fakeFetch(['shift.html']) }), false, 'art missing');
  assert.equal(await checkVa11Available({ refresh: true, fetchImpl: fakeFetch([]) }), false, 'folder missing');
  const offline = async () => { throw new Error('offline'); };
  assert.equal(await checkVa11Available({ refresh: true, fetchImpl: offline }), false, 'network error');
});

const CAST = [{ id: 'fktn', name: '藤田琴音' }, { id: 'ssmk', name: '紫云清夏' }, { id: 'kcna', name: '仓本千奈' }];
const rolls = (...values) => () => values.shift() ?? 0;

test('偶像乱入：第一次不来，按概率来，优先认识的人，担当更常来', () => {
  assert.equal(pickVa11Cameo({ cast: CAST, visits: 1, random: rolls(0) }), null, 'first night is Dana\'s');
  assert.equal(pickVa11Cameo({ cast: CAST, visits: 2, random: rolls(0.99) }), null, 'no cameo this time');
  const roster = { ssmk: { met: true }, kcna: { met: true, isProduced: true } };
  // pool = 清夏 (1) + 千奈 (3): a roll in the first quarter is 清夏, the rest 千奈.
  assert.deepEqual(pickVa11Cameo({ cast: CAST, roster, visits: 3, random: rolls(0, 0.2) }), { code: 'ssmk', name: '紫云清夏', isLead: false, met: true });
  assert.deepEqual(pickVa11Cameo({ cast: CAST, roster, visits: 3, random: rolls(0, 0.5) }), { code: 'kcna', name: '仓本千奈', isLead: true, met: true });
  assert.equal(pickVa11Cameo({ cast: CAST, roster: {}, visits: 2, random: rolls(0, 0) })?.code, 'fktn', 'nobody met yet: anyone');
});

test('偶像人设：只取她自己的核心人格、说话、外貌条目，按这个顺序，有长度上限', () => {
  const entries = [
    { comment: '藤田琴音 · 外貌与常服', content: '外貌' },
    { comment: '藤田琴音 · 说话风格', content: '说话 {{user}}' },
    { comment: '藤田琴音 · 核心人格', content: '核心' },
    { comment: '藤田琴音 · First Live阶段关系', content: '不要' },
    { comment: '藤田琴音与十王星南 · 赏识与警戒', content: '不要' },
    { comment: '藤田琴音_好感阶段_EJS', content: '不要' },
    { comment: '雨夜燕 · 角色轮廓', content: '燕' },
  ];
  assert.equal(va11IdolLore(entries, '藤田琴音', { userName: 'P' }), '核心\n\n说话 P\n\n外貌');
  assert.equal(va11IdolLore(entries, '雨夜燕'), '燕');
  assert.equal(va11IdolLore(entries, '藤田琴音', { max: 4 }), '核心');
  assert.equal(va11IdolLore([{ comment: '十王星南 · 复调人设', content: 'x'.repeat(50) }], '十王星南', { max: 10 }), 'x'.repeat(10));
});

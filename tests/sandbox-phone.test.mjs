import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  SANDBOX_PHONE_APPS,
  addPhoneFriend,
  appendPhoneMessage,
  buildPhoneLineMessages,
  cleanPhoneReply,
  defaultPhoneState,
  phoneMusicUrl,
  readPhoneState,
  requestPhoneReply,
  requestPhoneReplyWithRetry,
  writePhoneState,
} from '../sandbox/sandbox-phone.js';

test('沙盒手机默认只有琴音，LINE 不推进日程', () => {
  const phone = appendPhoneMessage(defaultPhoneState(), '藤田琴音', 'user', '今天辛苦了');
  assert.deepEqual(phone.friends, ['藤田琴音']);
  assert.equal(phone.messages['藤田琴音'][0].text, '今天辛苦了');
  const added = addPhoneFriend(phone, '有村麻央');
  assert.equal(added.added, true);
  assert.equal(addPhoneFriend(added.phone, '有村麻央').added, false);
  assert.equal(addPhoneFriend(phone, '路人').added, false);
  const prompt = buildPhoneLineMessages({ idol: '藤田琴音', history: phone.messages['藤田琴音'] });
  assert.match(prompt[0].content, /不要写 Beat/);
  assert.match(prompt[0].content, /时间标记/);
  assert.match(prompt[0].content, /不推进日程/);
  assert.equal(prompt.at(-1).role, 'user');
  assert.equal(prompt.at(-1).content, '今天辛苦了');
  assert.equal(cleanPhoneReply('好呀。<beat camera="close">看过来</beat>【初星时间标记】30'), '好呀。');
  assert.equal(
    phoneMusicUrl('PlayList/a b.mp3'),
    'https://pub-cfdeb8f85de84d8193695eca002e7880.r2.dev/PlayList/a%20b.mp3',
  );
  assert.deepEqual(SANDBOX_PHONE_APPS.filter((app) => app.ready).map((app) => app.id), ['today', 'line', 'music', 'sns']);
});

test('手机聊天记录单独保存，没有 API 时不发请求', async () => {
  const saved = new Map();
  const storage = {
    getItem: (key) => saved.get(key) ?? null,
    setItem: (key, value) => saved.set(key, value),
  };
  writePhoneState(storage, appendPhoneMessage(defaultPhoneState(), '藤田琴音', 'assistant', '我在。'));
  assert.equal(readPhoneState(storage).messages['藤田琴音'][0].text, '我在。');
  let called = false;
  await assert.rejects(() => requestPhoneReply({
    settings: { baseUrl: '', apiKey: '', model: '' },
    idol: '藤田琴音',
    history: [],
    fetchImpl() { called = true; },
  }), /闲聊 API/);
  assert.equal(called, false);
});

test('手机聊天支持临时错误自动重试一次，以及界面重试条（不重复发送用户消息）', async () => {
  const settings = { baseUrl: 'https://api.example.com/v1', apiKey: 'sk-test', model: 'gpt-4o-mini' };
  const history = [{ role: 'user', text: '刚才辛苦啦！' }];

  // 1. 首次 502 / 网络抖动时自动重试一次并成功
  let calls = 0;
  let retryEvents = 0;
  const reply = await requestPhoneReplyWithRetry({
    settings,
    idol: '藤田琴音',
    history,
    onRetry: () => { retryEvents += 1; },
    fetchImpl: async () => {
      calls += 1;
      if (calls === 1) return { ok: false, status: 502 };
      return {
        ok: true,
        status: 200,
        json: async () => ({ choices: [{ message: { content: '制作人也辛苦了～！' } }] }),
      };
    },
  });
  assert.equal(calls, 2);
  assert.equal(retryEvents, 1);
  assert.equal(reply, '制作人也辛苦了～！');

  // 2. 连续失败时抛出错误，由界面展示「重新生成」按钮
  let failCalls = 0;
  await assert.rejects(() => requestPhoneReplyWithRetry({
    settings,
    idol: '藤田琴音',
    history,
    fetchImpl: async () => {
      failCalls += 1;
      return { ok: false, status: 503 };
    },
  }), /503/);
  assert.equal(failCalls, 2);

  // 3. 缺少 API Key 这类非临时错误不盲目重试
  let configCalls = 0;
  await assert.rejects(() => requestPhoneReplyWithRetry({
    settings: { baseUrl: '', apiKey: '', model: '' },
    idol: '藤田琴音',
    history,
    fetchImpl: async () => { configCalls += 1; },
  }), /闲聊 API/);
  assert.equal(configCalls, 0);

  // 4. 页面与脚本已接入 #sandboxPhoneLineRetry
  const [html, phoneJs] = await Promise.all([
    readFile(new URL('../sandbox-home.html', import.meta.url), 'utf8'),
    readFile(new URL('../sandbox/sandbox-phone.js', import.meta.url), 'utf8'),
  ]);
  assert.match(html, /id="sandboxPhoneLineRetry"/);
  assert.match(phoneJs, /requestPhoneReplyWithRetry/);
  assert.match(phoneJs, /data-phone-retry=/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  PHONE_STICKERS,
  STICKER_IDOLS,
  normalizeStickerTokens,
  resolveSticker,
  splitStickerText,
  stickerPreview,
  stickerPromptLine,
  cleanIdolStickers,
  stickerTextForPrompt,
  stickersFor,
} from '../sandbox/sandbox-stickers.js';
import { SANDBOX_PHONE_IDOLS, addPhoneFriend, appendPhoneMessage, buildPhoneLineMessages, defaultPhoneState } from '../sandbox/sandbox-phone.js';
import { phoneNotifyPreview } from '../sandbox/sandbox-phone-notify.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('每张表情包都有对应的 GIF，偶像名和手机好友名一致', () => {
  assert.equal(PHONE_STICKERS.length, 39);
  for (const sticker of PHONE_STICKERS) {
    const file = path.join(root, decodeURIComponent(sticker.src));
    assert.ok(fs.existsSync(file), `缺少 ${file}`);
    assert.ok(SANDBOX_PHONE_IDOLS.includes(sticker.idol), `${sticker.idol} 不是手机好友`);
  }
  assert.equal(STICKER_IDOLS.length, 13);
  assert.deepEqual(stickersFor('秦谷美铃').map((s) => s.label), ['盯', '气呼呼', '哈欠']);
});

test('标记解析：完整 id、自己的简写、唯一标签、各种括号', () => {
  assert.equal(resolveSticker('藤田琴音-开心')?.id, '藤田琴音-开心');
  assert.equal(resolveSticker('开心', '藤田琴音')?.id, '藤田琴音-开心');
  assert.equal(resolveSticker('开心', '仓本千奈')?.id, '仓本千奈-开心');
  assert.equal(resolveSticker('开心'), null, '两人都有「开心」，没说是谁就不猜');
  assert.equal(resolveSticker('膝枕')?.id, '姬崎莉波-膝枕');
  assert.equal(resolveSticker('琴音-无语')?.id, '藤田琴音-无语');
  assert.equal(resolveSticker('不存在'), null);

  const parts = splitStickerText('好耶！\n【表情：喜欢】', '藤田琴音');
  assert.deepEqual(parts.map((p) => p.type), ['text', 'sticker']);
  assert.equal(parts[1].sticker.id, '藤田琴音-喜欢');
  assert.deepEqual(splitStickerText('[sticker: 不存在] 你好').map((p) => p.text), ['你好']);
});

test('存档时统一成完整 id，认不出的去掉，一条最多一张', () => {
  assert.equal(normalizeStickerTokens('晚安~ [表情:哈欠] [表情:盯]', '秦谷美铃'), '晚安~\n[表情:秦谷美铃-哈欠]');
  assert.equal(normalizeStickerTokens('[表情:乱写]', '藤田琴音'), '');

  let phone = defaultPhoneState('藤田琴音');
  phone = appendPhoneMessage(phone, '藤田琴音', 'assistant', '收到！[表情:开心]');
  phone = appendPhoneMessage(phone, '藤田琴音', 'user', '[表情:十王星南-闪亮登场]');
  assert.deepEqual(phone.messages['藤田琴音'].map((m) => m.text), ['收到！\n[表情:藤田琴音-开心]', '[表情:十王星南-闪亮登场]']);
});

test('发给 AI 时：制作人的表情包写成说明，偶像自己的保留简写；系统提示列出可用标签', () => {
  assert.equal(stickerTextForPrompt('[表情:十王星南-盘算]', { role: 'user', idol: '藤田琴音' }), '（发了一张十王星南的表情包「盘算」）');
  assert.equal(stickerTextForPrompt('嗯\n[表情:藤田琴音-无语]', { role: 'assistant', idol: '藤田琴音' }), '嗯\n[表情:无语]');

  const messages = buildPhoneLineMessages({
    idol: '藤田琴音',
    history: [
      { role: 'user', text: '[表情:有村麻央-你好]' },
      { role: 'assistant', text: '制作人！\n[表情:藤田琴音-开心]' },
    ],
  });
  assert.match(messages[0].content, /开心、喜欢、无语/);
  assert.equal(messages[1].content, '（发了一张有村麻央的表情包「你好」）');
  assert.equal(messages[2].content, '制作人！\n[表情:开心]');

  assert.equal(stickerPromptLine('亚纱里老师'), '');
  assert.doesNotMatch(buildPhoneLineMessages({ idol: '亚纱里老师', history: [{ role: 'user', text: 'hi' }] })[0].content, /表情包/);
});

test('通知和列表预览把标记换成文字', () => {
  assert.equal(stickerPreview('好的\n[表情:筱泽广-POWER]'), '好的 [表情包·POWER]');
  assert.equal(phoneNotifyPreview('[表情:紫云清夏-OK]'), '[表情包·OK]');
});

test('偶像只能发自己清单里的表情包，学来的「（发了一张…）」会被换掉或删掉', () => {
  // 美铃只有 盯 / 气呼呼 / 哈欠。
  assert.equal(cleanIdolStickers('（发了一张秦谷美铃的表情包「打滚」）\n诶……', '秦谷美铃'), '诶……', 'made-up sticker');
  assert.equal(cleanIdolStickers('（发了一张姬崎莉波的表情包「膝枕」）\n嗯哼', '秦谷美铃'), '嗯哼', 'someone else\'s sticker');
  assert.equal(cleanIdolStickers('（发了一张秦谷美铃的表情包「哈欠」）\n困了', '秦谷美铃'), '[表情:秦谷美铃-哈欠]\n困了');
  assert.equal(cleanIdolStickers('(发了一个表情包「盯」)', '秦谷美铃'), '[表情:秦谷美铃-盯]');
  assert.equal(cleanIdolStickers('好呀 [表情:打滚]', '秦谷美铃'), '好呀');
  assert.equal(cleanIdolStickers('好呀 [表情:十王星南-闪亮登场]', '秦谷美铃'), '好呀');
  assert.equal(cleanIdolStickers('（笑）就这样', '秦谷美铃'), '（笑）就这样', 'ordinary brackets stay');
  // Cooldown: the sticker goes, unless it is the whole message.
  assert.equal(cleanIdolStickers('好呀\n[表情:盯]', '秦谷美铃', { allowSticker: false }), '好呀');
  assert.equal(cleanIdolStickers('[表情:盯]', '秦谷美铃', { allowSticker: false }), '[表情:秦谷美铃-盯]');
});

test('偶像刚发过表情包，接下来两条回复不带', () => {
  let phone = addPhoneFriend(defaultPhoneState(), '秦谷美铃').phone;
  const say = (text) => { phone = appendPhoneMessage(phone, '秦谷美铃', 'assistant', text); return phone.messages['秦谷美铃'].at(-1).text; };
  assert.equal(say('早[表情:盯]'), '早\n[表情:秦谷美铃-盯]');
  assert.equal(say('嗯[表情:哈欠]'), '嗯');
  assert.equal(say('好[表情:哈欠]'), '好');
  assert.equal(say('晚安[表情:哈欠]'), '晚安\n[表情:秦谷美铃-哈欠]');
  const line = stickerPromptLine('秦谷美铃');
  assert.match(line, /只有这 3 张：盯、气呼呼、哈欠/);
  assert.match(line, /大多数消息不发/);
  assert.match(line, /不要编造清单外的表情包/);
});

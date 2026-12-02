import assert from 'node:assert/strict';
import test from 'node:test';

import { AA_LEVELS } from '../gakumas-aa.js';
import { applyPictureTaaToggle, defaultSandboxPicture, normalizeSandboxPicture } from '../sandbox/sandbox-picture.js';

test('画面设置缺省打开抗锯齿和 2D 锐化', () => {
  assert.deepEqual(normalizeSandboxPicture(null), defaultSandboxPicture());
  assert.deepEqual(normalizeSandboxPicture({}), { taa: true, aa: 'medium', plateSharpen: true, dialogueFontSize: 23, motionBlur: false });
});

test('画面设置只接收明确的开关', () => {
  assert.deepEqual(normalizeSandboxPicture({ taa: false, plateSharpen: 'no' }), {
    taa: false,
    aa: 'off',
    plateSharpen: true,
    dialogueFontSize: 23,
    motionBlur: false,
  });
  assert.deepEqual(normalizeSandboxPicture({ taa: false, plateSharpen: false }), {
    taa: false,
    aa: 'off',
    plateSharpen: false,
    dialogueFontSize: 23,
    motionBlur: false,
  });
  assert.equal(normalizeSandboxPicture({ motionBlur: true }).motionBlur, true);
  assert.equal(normalizeSandboxPicture({ motionBlur: 'yes' }).motionBlur, false);
});

test('抗锯齿档位从关到极高逐级提高开销，旧开关仍能对应', () => {
  assert.deepEqual(AA_LEVELS.map(level => level.id), ['off', 'low', 'medium', 'high', 'ultra']);
  assert.equal(AA_LEVELS.filter(level => level.taa).length, 3);
  assert.equal(AA_LEVELS.find(level => level.id === 'low').fxaa, true);
  assert.ok(AA_LEVELS[2].renderPixelBudget < AA_LEVELS[3].renderPixelBudget);
  assert.ok(AA_LEVELS[3].renderScale < AA_LEVELS[4].renderScale);
  assert.equal(normalizeSandboxPicture({ aa: 'ultra' }).taa, true);
  assert.equal(normalizeSandboxPicture({ aa: 'low', taa: true }).aa, 'low');
  assert.equal(normalizeSandboxPicture({ aa: 'nope', taa: true }).aa, 'medium');
  assert.equal(applyPictureTaaToggle({ aa: 'high' }, true).aa, 'high');
  assert.equal(applyPictureTaaToggle({ aa: 'high' }, false).aa, 'off');
  assert.equal(applyPictureTaaToggle({ aa: 'low' }, false).aa, 'low');
  assert.equal(applyPictureTaaToggle({ aa: 'low' }, true).aa, 'medium');
});

test('横屏对话框字体大小限制在可读范围内', () => {
  assert.equal(normalizeSandboxPicture({ dialogueFontSize: 14 }).dialogueFontSize, 14);
  assert.equal(normalizeSandboxPicture({ dialogueFontSize: 30 }).dialogueFontSize, 30);
  assert.equal(normalizeSandboxPicture({ dialogueFontSize: 8 }).dialogueFontSize, 23);
  assert.equal(normalizeSandboxPicture({ dialogueFontSize: 42 }).dialogueFontSize, 23);
});

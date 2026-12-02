import test from 'node:test';
import assert from 'node:assert/strict';
import { describeGenerationFailure, generationFailureKind, shouldAutoRetry } from '../sandbox/sandbox-retry.js';

test('偶发失败自动重试一次，设置问题、限流、超时不自动重试', () => {
  assert.equal(generationFailureKind(new Error('闲聊回复不是 Beat 格式。')), 'transient');
  assert.equal(generationFailureKind(new Error('闲聊生成失败：HTTP 502 Bad Gateway')), 'transient');
  assert.equal(generationFailureKind(new Error('闲聊网络请求失败：Failed to fetch。')), 'transient');
  assert.equal(generationFailureKind(new Error('请先填写 API 地址和模型。')), 'config');
  assert.equal(generationFailureKind(new Error('闲聊生成失败：HTTP 401 invalid key')), 'config');
  assert.equal(generationFailureKind(new Error('闲聊生成失败：HTTP 429 quota')), 'busy');
  assert.equal(generationFailureKind(new Error('闲聊生成超时，请重试')), 'timeout');
  assert.equal(generationFailureKind(new Error('请求已取消')), 'cancelled');
  assert.equal(shouldAutoRetry(new Error('外出剧情缺少完整的 Beat。'), 0), true);
  assert.equal(shouldAutoRetry(new Error('外出剧情缺少完整的 Beat。'), 1), false, '只自动重试一次');
  assert.equal(shouldAutoRetry(new Error('闲聊生成超时，请重试'), 0), false);
});

test('失败原因写成一句话，太长就截断', () => {
  assert.match(describeGenerationFailure(new Error('闲聊生成失败：HTTP 429 quota')), /等一会儿再试/);
  assert.equal(describeGenerationFailure(null), '原因不明');
  assert.ok(describeGenerationFailure(new Error('x'.repeat(300))).length < 130);
});

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CONTEXT_TOOL_NAME,
  EFFORT_LEVEL_ZERO,
  KOTONE_PRESET_MODULES,
  KOTONE_TOOL_NAME,
  MEOWSSIAH_PROTOCOL,
  SOLIUMBRA_TOOL_NAME,
  THOUGHT_SIGNATURE,
  addKotonePresetEntry,
  defaultKotonePreset,
  deleteKotonePresetEntry,
  extractMeowssiahReply,
  isGeminiExtraFieldError,
  isMissingThoughtSignatureError,
  moveKotonePresetEntry,
  readKotonePreset,
  transformToMeowssiahRequest,
  updateKotonePresetEntry,
  writeKotonePreset,
} from '../Kotone-protocol.js';
import { buildTavernRelayBody } from '../chat-transport.js';
import { createLocalChatBridge } from '../beat-chat.js';

test('transformToMeowssiahRequest builds EFFORT LEVEL 0, context tool history, tail think+thoughtSignature, and forced tool_choice', () => {
  const req = transformToMeowssiahRequest({
    model: 'gemini-2.5-pro',
    temperature: 0.9,
    reasoning_effort: 'high',
    messages: [
      { role: 'system', content: '初星学园系统设定与Beat格式要求' },
      { role: 'system', content: '世界书：秦谷美铃是一年级偶像' },
      { role: 'user', content: '美铃，早上好。' },
      { role: 'assistant', content: '<beat speaker="秦谷美铃" cue="greet"><display lang="zh">早安，制作人。</display></beat>' },
      { role: 'user', content: '我们去中庭散步吧。' },
    ],
  }, { isMakerSuiteSource: true });

  // 1. Minimal system prompt with EFFORT LEVEL: 0. and no reasoning_effort
  assert.equal(req.messages[0].role, 'system');
  assert.equal(req.messages[0].content, EFFORT_LEVEL_ZERO);
  assert.equal('reasoning_effort' in req, false);

  // 2. Settings moved into assistant -> tool_calls(context: init_world) -> tool(设定)
  assert.equal(req.messages[1].role, 'user');
  assert.equal(req.messages[2].role, 'assistant');
  assert.equal(req.messages[2].thoughtSignature, THOUGHT_SIGNATURE);
  assert.equal(req.messages[3].role, 'assistant');
  assert.equal(req.messages[3].tool_calls[0].function.name, CONTEXT_TOOL_NAME);
  assert.equal(req.messages[3].tool_calls[0].signature, THOUGHT_SIGNATURE);
  assert.equal(req.messages[3].tool_calls[0].thought_signature, THOUGHT_SIGNATURE);
  assert.equal(req.messages[3].tool_calls[0].extra_content.google.thought_signature, THOUGHT_SIGNATURE);
  assert.equal(req.messages[4].role, 'tool');
  assert.equal(req.messages[4].name, CONTEXT_TOOL_NAME);
  assert.match(req.messages[4].content, /初星学园系统设定与Beat格式要求/);
  assert.match(req.messages[4].content, /世界书：秦谷美铃是一年级偶像/);
  assert.match(req.messages[4].content, /美铃，早上好。/);

  // 3. Historical assistant turn wrapped as kotone_reply tool call + tool result
  const histCallMsg = req.messages.find((m) => m.role === 'assistant' && m.tool_calls?.[0]?.function?.name === KOTONE_TOOL_NAME);
  assert.ok(histCallMsg);
  const histArgs = JSON.parse(histCallMsg.tool_calls[0].function.arguments);
  assert.match(histArgs.game_content, /早安，制作人。/);
  assert.match(histArgs.think_kotone, /REDACTED/);

  // 4. Tail: hardcoded assistant <think> with thoughtSignature + context(sync) carrying latest user_input
  const tailTool = req.messages.at(-1);
  const tailSyncCall = req.messages.at(-2);
  const tailThink = req.messages.at(-3);
  assert.equal(tailThink.role, 'assistant');
  assert.equal(tailThink.thoughtSignature, THOUGHT_SIGNATURE);
  assert.match(tailThink.content, /^<think>[\s\S]*藤田琴音[\s\S]*运镜[\s\S]*五感[\s\S]*不乱入正文[\s\S]*<\/think>$/);
  assert.equal(tailSyncCall.tool_calls[0].function.name, CONTEXT_TOOL_NAME);
  assert.equal(tailSyncCall.tool_calls[0].function.arguments, '{"query":"sync"}');
  assert.equal(tailTool.role, 'tool');
  const syncPayload = JSON.parse(tailTool.content);
  assert.equal(syncPayload.user_input, '我们去中庭散步吧。');

  // 5. Forced tool_choice + Gemini toolConfig
  assert.deepEqual(req.tool_choice, { type: 'function', function: { name: KOTONE_TOOL_NAME } });
  assert.deepEqual(req.toolConfig, {
    functionCallingConfig: {
      mode: 'ANY',
      allowedFunctionNames: [KOTONE_TOOL_NAME],
    },
  });
  const replyTool = req.tools.find((t) => t.function.name === KOTONE_TOOL_NAME);
  assert.deepEqual(replyTool.function.parameters.required, ['think_kotone', 'idol_psychology', 'game_content']);
  assert.deepEqual(replyTool.function.parameters.propertyOrdering, ['think_kotone', 'idol_psychology', 'game_content']);
});

test('extractMeowssiahReply parses OpenAI tool_calls, malformed JSON fallback, Gemini functionCall, and plain fallback', () => {
  const beat = '<beat speaker="秦谷美铃" cue="talk" face="happy"><display lang="zh">好呀，一起走吧。</display><tts lang="ja">いいですよ、一緒に行きましょう。</tts></beat>';

  // Standard OpenAI tool_calls
  const fromOpenAi = extractMeowssiahReply({
    choices: [{
      finish_reason: 'tool_calls',
      message: {
        role: 'assistant',
        content: null,
        tool_calls: [{
          id: 'call_1',
          type: 'function',
          function: {
            name: SOLIUMBRA_TOOL_NAME,
            arguments: JSON.stringify({
              think_nya: '喵~镜头给中景，阳光洒在树叶上喵~',
              idol_psychology: '【秦谷美铃】制作人刚刚一直在看别人呢……稍微任性一点把人留住也没关系吧。',
              game_content: beat,
            }),
          },
        }],
      },
    }],
  });
  assert.equal(fromOpenAi.fromToolCall, true);
  assert.equal(fromOpenAi.content, beat);
  assert.match(fromOpenAi.thinkNya, /喵/);
  assert.match(fromOpenAi.idolPsychology, /秦谷美铃/);

  // Malformed/truncated JSON fallback
  const fromMalformed = extractMeowssiahReply({
    choices: [{
      finish_reason: 'tool_calls',
      message: {
        tool_calls: [{
          function: {
            name: SOLIUMBRA_TOOL_NAME,
            arguments: `{"think_nya":"喵~构思一下","game_content":"${beat.replace(/"/g, '\\"')}`,
          },
        }],
      },
    }],
  });
  assert.equal(fromMalformed.fromToolCall, true);
  assert.equal(fromMalformed.content, beat);

  // Native Gemini functionCall
  const fromGemini = extractMeowssiahReply({
    candidates: [{
      finishReason: 'STOP',
      content: {
        parts: [{
          functionCall: {
            name: SOLIUMBRA_TOOL_NAME,
            args: { think_nya: '喵~五感细节拉满', game_content: beat },
          },
        }],
      },
    }],
  });
  assert.equal(fromGemini.fromToolCall, true);
  assert.equal(fromGemini.content, beat);

  // Plain fallback stripping <think>
  const fromPlain = extractMeowssiahReply({
    choices: [{
      finish_reason: 'stop',
      message: {
        content: `<think>野生思考</think>\n${beat}`,
      },
    }],
  });
  assert.equal(fromPlain.fromToolCall, false);
  assert.equal(fromPlain.content, beat);
});

test('buildTavernRelayBody forwards tools, tool_choice, toolConfig and omits reasoning_effort for Meowssiah', () => {
  const transformed = transformToMeowssiahRequest({
    model: 'gemini-2.5-pro',
    messages: [
      { role: 'system', content: '设定' },
      { role: 'user', content: '你好' },
    ],
  }, { isMakerSuiteSource: true });

  const relay = buildTavernRelayBody({ tavernSource: 'makersuite', model: 'gemini-2.5-pro' }, transformed);
  assert.equal(relay.function_calling, true);
  assert.equal(Array.isArray(relay.tools), true);
  assert.deepEqual(relay.tool_choice, { type: 'function', function: { name: SOLIUMBRA_TOOL_NAME } });
  assert.deepEqual(relay.toolConfig, {
    functionCallingConfig: { mode: 'ANY', allowedFunctionNames: [SOLIUMBRA_TOOL_NAME] },
  });
  assert.equal('reasoning_effort' in relay, false);
});

test('createLocalChatBridge uses Meowssiah protocol and auto-retries without Gemini extras on strict 400 error', async () => {
  const sentBodies = [];
  const beat = '<beat speaker="藤田琴音" cue="talk" face="happy"><display lang="zh">制作人，这边！</display><tts lang="ja">プロデューサー、こっちです！</tts></beat>';

  const fetchImpl = async (_url, init) => {
    const parsed = JSON.parse(init.body);
    sentBodies.push(parsed);
    if (sentBodies.length === 1) {
      return new Response(JSON.stringify({ error: { message: 'Unknown parameter: toolConfig' } }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({
      choices: [{
        finish_reason: 'tool_calls',
        message: {
          tool_calls: [{
            id: 'call_reply',
            type: 'function',
            function: {
              name: SOLIUMBRA_TOOL_NAME,
              arguments: JSON.stringify({
                think_nya: '喵~镜头推近，走廊微风吹起发丝喵~',
                game_content: beat,
              }),
            },
          }],
        },
      }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  const bridge = createLocalChatBridge({
    fetchImpl,
    getSettings: () => ({
      transport: 'openai',
      baseUrl: 'https://api.example.com/v1',
      apiKey: 'test-key',
      model: 'gpt-4o',
      requestProtocol: MEOWSSIAH_PROTOCOL,
      systemPrompt: '系统提示词',
    }),
  });

  const res = await bridge.send('玩家说：琴音，训练辛苦了。', { useHistory: false, useWorldbook: false });
  assert.equal(sentBodies.length, 2);
  assert.ok(sentBodies[0].toolConfig);
  assert.equal('toolConfig' in sentBodies[1], false);
  assert.equal('thoughtSignature' in sentBodies[1].messages.at(-3), false);
  assert.equal(res.text, beat);
  assert.match(res.thinkNya, /喵/);
  assert.equal(isGeminiExtraFieldError(400, 'Unknown parameter: toolConfig'), true);
});

test('Kotone modular preset chain toggles modules, injects deep_think_required_steps & customPrompt, and persists', () => {
  const store = new Map();
  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  };

  assert.equal(KOTONE_PRESET_MODULES.length, 11);
  const preset = defaultKotonePreset();
  preset.modules.living_presence = false;
  preset.modules.no_flattery = true;
  preset.modules.deep_think = true;
  preset.customPrompt = '保持轻小说般的清爽节奏';

  writeKotonePreset(preset, storage);
  const loaded = readKotonePreset(storage);
  assert.equal(loaded.modules.living_presence, false);
  assert.equal(loaded.modules.no_flattery, true);
  assert.equal(loaded.modules.deep_think, true);
  assert.equal(loaded.customPrompt, '保持轻小说般的清爽节奏');

  const req = transformToMeowssiahRequest({
    model: 'gemini-2.5-pro',
    messages: [
      { role: 'system', content: '基础设定' },
      { role: 'user', content: '你好' },
    ],
  }, { preset: loaded });

  const initToolContent = req.messages[4].content;
  assert.match(initToolContent, /初星剧场 · 幕后接管记录/);
  assert.doesNotMatch(initToolContent, /【活人感加强】/);
  assert.match(initToolContent, /【独立人格】/);
  assert.match(initToolContent, /保持轻小说般的清爽节奏/);

  const syncPayload = JSON.parse(req.messages.at(-1).content);
  assert.equal(Array.isArray(syncPayload.deep_think_required_steps), true);
  assert.equal(syncPayload.deep_think_required_steps.length, 5);
  assert.match(req.messages.at(-3).content, /琴音五步深度思考/);
});

test('Kotone preset supports adding, editing, reordering, and deleting custom or builtin entries', () => {
  let preset = defaultKotonePreset();
  const added = addKotonePresetEntry(preset, {
    name: '轻小说节奏',
    category: '文风',
    summary: '短句留白',
    content: '【轻小说节奏】多用简洁对话与自然停顿。',
  });
  assert.equal(added.ok, true);
  preset = added.preset;
  assert.equal(preset.entries.length, 12);

  const edited = updateKotonePresetEntry(preset, added.entry.id, {
    content: '【轻小说节奏】对白轻快，注重眼神与环境留白。',
  });
  assert.equal(edited.ok, true);
  preset = edited.preset;

  preset = moveKotonePresetEntry(preset, added.entry.id, -1);
  assert.equal(preset.entries[10].id, added.entry.id);

  const req = transformToMeowssiahRequest({
    model: 'gemini-2.5-pro',
    messages: [{ role: 'user', content: '测试' }],
  }, { preset });
  assert.match(req.messages[4].content, /对白轻快，注重眼神与环境留白/);

  const deleted = deleteKotonePresetEntry(preset, added.entry.id);
  assert.equal(deleted.ok, true);
  assert.equal(deleted.preset.entries.length, 11);
});

test('missing thought_signature 400 is not misclassified as extra field and falls back to standard protocol', async () => {
  const errBody = JSON.stringify([{
    error: {
      code: 400,
      message: 'Function call is missing a thought_signature in functionCall parts. Additional data, function call `default_api:context` , position 3.',
    },
  }]);
  assert.equal(isMissingThoughtSignatureError(400, errBody), true);
  assert.equal(isGeminiExtraFieldError(400, errBody), false);

  const bodies = [];
  const bridge = createLocalChatBridge({
    getSettings: () => ({
      transport: 'openai',
      baseUrl: 'https://example.invalid/v1',
      apiKey: 'sk-test',
      model: 'gemini-3.8-flash',
      requestProtocol: MEOWSSIAH_PROTOCOL,
    }),
    fetchImpl: async (_url, init) => {
      const parsed = JSON.parse(init.body);
      bodies.push(parsed);
      if (bodies.length === 1) {
        return new Response(errBody, { status: 400, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({
        choices: [{
          finish_reason: 'stop',
          message: {
            role: 'assistant',
            content: '<beat speaker="藤田琴音" cue="talk"><display lang="zh">回退到标准协议后成功了！</display></beat>',
          },
        }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    },
  });

  const result = await bridge.send('你好呀', { useHistory: false });
  assert.equal(bodies.length, 2);
  assert.equal(Boolean(bodies[0].tools?.length), true);
  assert.equal(bodies[1].tools, undefined);
  assert.match(result.rawText, /回退到标准协议后成功了/);

  const reasoningErr = JSON.stringify({
    error: {
      message: 'The `reasoning_content` in thinking mode must be passed back to the API.',
      type: 'invalid_request_error',
    },
  });
  assert.equal(isMissingThoughtSignatureError(400, reasoningErr), true);
  assert.equal(isGeminiExtraFieldError(400, reasoningErr), false);
});

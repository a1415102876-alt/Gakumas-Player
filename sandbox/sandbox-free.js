import { createFreeHud } from './sandbox-free-hud.js?v=20261214-hud-v2';
/**
 * 初星学园 · 自由沙盒模式前端入口（Phase 1 MVP）。
 * 复用 BeatPlayerApp（含 Staging v2）、交互式学园/城市地图、L1 原作作息表与本地聊天桥接。
 */
import { BeatPlayerApp } from '../beat-player.js?v=20261212-lipsync-overopen-fix-v1';
import { setLivePictureOptions } from '../live-portrait.js?v=20261212-lipsync-overopen-fix-v1';
import { beatStageHint, createLocalChatBridge, normalizeChatReply, suggestedActionPrompt } from '../beat-chat.js?v=20261213-disable-sit-v1';
import { applyFishTtsSettings, fishTtsStatus, resolveFishTtsSettings } from '../free-chat-tts.js?v=20261107-tts-domain-v1';
import { createSandboxStBridge, isSillyTavernHost } from './sandbox-st-bridge.js?v=20261208-no-timeout-v1';
import { SANDBOX_CHAT_SETTINGS_KEY, buildSandboxChatSettings, mergeStoredChatSettings, readStoredFreeChatSettings } from './sandbox-chat.js?v=20261209-producer-profile-v1';
import { SANDBOX_PICTURE_KEY, applyPictureTaaToggle, normalizeSandboxPicture } from './sandbox-picture.js?v=20261105-floor-ssr-v1';
import { loadTavernWorldbook } from '../worldbook-scan.js';
import { SANDBOX_LOCATIONS, getSandboxLocation, locationAreaFor, locationAreaPlaces, sandboxLocationBackground } from './sandbox-world.js?v=20261213-cardshop-v1';
import { CITY_MAP_VIEW, renderSandboxMap } from './sandbox-map.js?v=20261028-field-garden-v1';
import { resolveSandboxCampusPresence } from './sandbox-presence.js?v=20261213-all-present-v1';
import { debutLiveLaunchSpec } from './sandbox-calendar.js?v=20261202-calendar-time-v1';
import { preloadLive } from '../live-remote.js?v=20261211-retry-v2';
import {
  APARTMENT_LOCATION_ID,
  FREE_SANDBOX_CAST,
  MAX_COMPANIONS,
  STORY_MEMORY_WINDOW,
  storySummaryBatch,
  advanceFreeMinutes,
  applyAffectionChange,
  appendStoryTurn,
  applyWorldDelta,
  attemptConfession,
  buildFreeSandboxContext,
  buildStorySummaryPrompt,
  buyFreeOutfit,
  canStartCohabitation,
  canonicalFreeIdolId,
  canonicalFreeLocationId,
  clearFreeSandboxSave,
  commitStorySummary,
  createFreeSandboxState,
  defaultL1Locations,
  deleteFreeSaveSlot,
  equipFreeOutfit,
  evaluateFirstLiveReadiness,
  formatFreeClock,
  listFreeSaveSlots,
  loadFreeSandboxFromSlot,
  markFirstLiveCleared,
  normalizeProducerProfile,
  parseFreeSandboxImport,
  parseWorldDelta,
  peopleAtFreeLocation,
  performLocationActivity,
  pinPresentActors,
  practiceSignatureSong,
  produceSongDemo,
  readFreeSandboxSave,
  relationTierFor,
  resolveFreeWorldLocations,
  resolveLocationIntent,
  saveFreeSandboxToSlot,
  scheduleIdolMeeting,
  serializeFreeSandboxExport,
  sleepToNextDay,
  stripWorldDelta,
  travelMinutesBetween,
  updateProducerProfile,
  weatherForDay,
  weekdayForDay,
  writeFreeSandboxSave,
  archiveSnsPost,
  finishPartTimeShift,
  resumableVa11Shift,
  applyForFirstLive,
  bookFirstLive,
  canRehearseFirstLive,
  clockAfterFirstLive,
  finishFirstLiveRehearsal,
  firstLivePlanStatus,
  setFirstLiveCostume,
  takenFirstLiveSlots,
  DAILY_GIFT_LIMIT_PER_IDOL,
  GIFT_TIER_META,
  activePerfumeBuff,
  giveShopGiftToIdol,
  purchaseShopItems,
  shopItemById,
  trainingBonusFromShop,
  useShopInventoryItem,
  buyTcgPacks,
  setTcgDeckCard,
  autoFillTcgDeck,
  clearTcgDeck,
  setTcgActiveCommander,
  resolveTcgDuelOutcome,
  TCG_DECK_SIZE,
  TCG_GWENT_OPENERS,
  tcgOpponentProfile,
  tcgReadyCommander,
  addPhotoSnsPost,
  togglePhotoPostLike,
} from './sandbox-free-core.js?v=20261213-debut-v2';
import { createCardShopModal } from './sandbox-tcg-shop-ui.js?v=20261213-pack-anim-v1';
import { createStateModifierModal } from './sandbox-free-cheat.js?v=20261213-debut-v2';
import { buildPhotoSnsPrompt, parsePhotoSnsResponse } from './sandbox-photo-core.js?v=20261213-photo-layers-v5';
import { createPhotoModeController } from './sandbox-photo-ui.js?v=20261213-photo-layers-v5';
import { OUTFIT_GROUPS, SHOP_ITEMS } from './sandbox-shop-catalog.js?v=20261203-misuzu-v1';
import { injectCostume, setLocalOutfitsAvailable, shopItem, shopItemsFor } from './sandbox-shop.js?v=20261202-force-costume-v1';
import {
  listRelationsForGraph,
  relationIdolLabel,
  relationIdolShort,
} from './sandbox-free-relations.js?v=20261208-free-relations-v2';
import {
  DAILY_SIDE_QUEST_TARGET,
  SCOUT_PROFILES,
  abandonQuest,
  activateQuest,
  buildConfessionScenePrompt,
  buildDailyQuestBatchPrompt,
  buildQuestArchitectPrompt,
  buildQuestScenePrompt,
  completeQuestStep,
  countOpenSideQuests,
  discoverQuestsAtLocation,
  ensureBondBreakthroughQuests,
  parseDailyQuestBatch,
  questSnsPosts,
  readyQuestStepsHere,
  relocateQuestActors,
  replenishDailySideQuests,
  resolveQuestEarly,
  startCohabitationQuest,
  startScoutQuest,
  syncAllActiveQuestSchedules,
  validateQuestBlueprint,
} from './sandbox-free-quests.js?v=20261210-free-bond-v1';
import { installSandboxResponsiveLayout } from './sandbox-layout.js?v=20261029-desktop-layout-v3';
import {
  debutApplicationScript,
  dismissGuide,
  guideActive,
  guideSteps,
  idolWhereabouts,
  markGuide,
  markIntroSeen,
  nextGuideStep,
  openingScript,
} from './sandbox-free-guide.js?v=20261214-hud-v2';
import { TAVERN_SOURCES, chatTransport, normalizeChatTransport, normalizeTavernProxy, normalizeTavernSource } from '../chat-transport.js?v=20261209-kotone-proto-v1';
import {
  addKotonePresetEntry,
  countEnabledKotoneModules,
  defaultKotonePreset,
  deleteKotonePresetEntry,
  moveKotonePresetEntry,
  normalizeRequestProtocol,
  readKotonePreset,
  updateKotonePresetEntry,
  writeKotonePreset,
} from '../Kotone-protocol.js?v=20261210-idol-psych-v1';
import { PHONE_IDOL_PROFILES, addPhoneFriend, mountSandboxPhone, normalizePhoneState } from './sandbox-phone.js?v=20261213-photo-v1';
import { createPartTimeApp } from './sandbox-phone-jobs.js?v=20261210-va11-p0';
import { createOnlineShopApp } from './sandbox-phone-shop.js?v=20261212-shop-gameplay-v1';
import { createRiderMiniProgram } from './sandbox-rider-app.js?v=20261210-rider-v1';
import { riderOrderTarget, riderShop } from './sandbox-rider-core.js?v=20261210-rider-v1';
import { startFastfoodShift } from './sandbox-job-fastfood.js?v=20261210-fastfood-job-v1';
import { checkVa11Available, pickVa11Cameo, startVa11Shift, va11IdolLore } from './sandbox-job-va11.js?v=20261210-va11-ai';
import { OUTING_GUIDE } from './sandbox-outing.js?v=20261125-calendar-v1';
import { mountPhoneNotifier } from './sandbox-phone-notify.js?v=20261211-debut-plan-v1';
import { buildFreeBondEpisodePrompt, extractFreeBondMemory, freeBondContextLine, freeBondJournal, freeBondLevel, freeBondPerkValue, freeBondRankUpView, freeBondStatus } from './sandbox-free-bond.js?v=20261210-free-bond-v1';
import {
  SONG_ARRANGEMENTS, SONG_DEMO_COST, SONG_MILESTONES, SONG_MOODS, SONG_PRACTICE_COST, SONG_PRACTICE_LOCATIONS, SONG_TEMPOS,
  buildSongScenePrompt, demoSummary, extractSongNote, freeSongStatus, lyricsText, parseLyrics, recordSongScene, signatureSongTitle,
} from './sandbox-free-song.js?v=20261213-debut-v2';
import {
  DEBUT_APPLY_LOCATION, DEBUT_GATHER_MINUTES, DEBUT_HALL_LOCATIONS, DEBUT_REBOOK_FEE, DEBUT_REHEARSAL_COST, DEBUT_REHEARSAL_LOCATIONS,
  DEBUT_SLOTS, DEBUT_STAGE_LOCATIONS, DEBUT_THEMES, DEBUT_VENUE_FEE,
  debutBookingDays, debutClock, debutContextLine, debutDateLabel, debutPlanPromptLine, debutReminder, debutTheme, evaluateFirstLiveResult, normalizeDebutPlan,
} from './sandbox-free-debut.js?v=20261213-debut-v2';
import { buildTrainingScenePrompt, pickTrainingFocus, trainingTurnTitle } from './sandbox-free-training.js?v=20261211-training-scene-v1';

const $ = (id) => document.getElementById(id);
const responsiveLayout = installSandboxResponsiveLayout(document.querySelector('.sandbox-home-app'));

let tavernBook = [];
const worldbookReady = loadTavernWorldbook('初星学园')
  .then((loaded) => { tavernBook = Array.isArray(loaded) ? loaded : []; })
  .catch(() => { tavernBook = []; });

function activeLeadIdol() {
  if (!state) return null;
  const present = peopleAtFreeLocation(state, state.currentLocationId, { l1Resolver: resolveRealL1 });
  return present[0] || null;
}

const FREE_SANDBOX_SYSTEM_PROMPT = [
  '你是「初星学园 · 自由沙盒模式」的群像演出导演，负责演绎当前真正在场的偶像角色与校园日常。',
  '严格遵守用户消息中给出的【当前正式担当】、【当前在场偶像】、【当前激活任务与关键道具事实约束】和【行为倾向】。',
  '如果【当前正式担当】写着「暂无」，说明制作人尚未签约任何担当，切勿把偶遇角色或藤田琴音默认当成已签约担当。',
  '每轮回复必须严格按以下顺序输出，严禁输出普通小说旁白段落：',
  '1. 若干个 <beat ...><display lang="zh">...</display><tts lang="ja">...</tts></beat> 演出标签；',
  '2. 另起一行输出 <choice><option>行动1</option><option>行动2</option><option>行动3</option><option>行动4</option></choice>（4 个制作人第一人称下一步行动短句，每轮必须输出，不可省略）；',
  '3. 如发生时间流逝、离场、约定、同行或好感变动，再另起一行输出 <world_delta>{...}</world_delta> JSON。',
].join('\n');

function extractLooseOptions(rawText) {
  const text = String(rawText || '');
  const block = text.match(/<(?:choice|options)\b[^>]*>([\s\S]*?)<\/(?:choice|options)>/i);
  if (!block) return [];
  return [...block[1].matchAll(/<option\b[^>]*>([\s\S]*?)<\/option>/gi)]
    .map((m) => m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, 4);
}

let lastBridgeLooseOptions = [];

function activeProducerProfile() {
  const stored = readStoredFreeChatSettings();
  const fromState = normalizeProducerProfile(state?.producerProfile);
  return normalizeProducerProfile({
    name: fromState.name || (stored.userName && stored.userName !== '制作人' ? stored.userName : ''),
    bio: fromState.bio || stored.producerProfile || '',
  });
}

let lastKotoneThought = '';
let lastIdolPsychology = '';

const FAST_API_TASK_KEYS = Object.freeze([
  'storySummary',
  'dailyQuests',
  'questBlueprint',
  'phoneChat',
  'arrival',
  'outfitReaction',
  'training',
  'cohabMorning',
  'va11',
]);

function normalizeFastApiSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawTasks = src.tasks && typeof src.tasks === 'object' ? src.tasks : {};
  const tasks = {};
  for (const key of FAST_API_TASK_KEYS) {
    tasks[key] = rawTasks[key] === undefined ? true : Boolean(rawTasks[key]);
  }
  return {
    enabled: Boolean(src.enabled),
    transport: normalizeChatTransport(src.transport),
    baseUrl: String(src.baseUrl || '').trim(),
    apiKey: String(src.apiKey || '').trim(),
    tavernSource: src.tavernSource ? normalizeTavernSource(src.tavernSource) : '',
    tavernProxy: normalizeTavernProxy(src.tavernProxy),
    tavernPassword: String(src.tavernPassword || '').trim(),
    model: String(src.model || '').trim(),
    requestProtocol: src.requestProtocol === 'inherit' ? 'inherit' : 'standard',
    tasks,
  };
}

function collectChatSettings() {
  const lead = activeLeadIdol();
  const stored = readStoredFreeChatSettings();
  const profile = activeProducerProfile();
  const base = buildSandboxChatSettings(stored, {
    idolName: lead?.name || '初星学园',
    worldbookEntries: tavernBook,
  });
  const profileLines = [];
  if (profile.name) profileLines.push(`制作人名称：${profile.name}`);
  if (profile.bio) profileLines.push(`制作人额外设定：${profile.bio}`);
  return {
    ...base,
    userName: profile.name || base.userName || '制作人',
    producerProfile: profileLines.join('\n'),
    kotonePreset: readKotonePreset(),
    onKotoneThought: (thought) => {
      if (!thought) return;
      lastKotoneThought = thought;
      if ($('freePresetLastThought')) $('freePresetLastThought').textContent = thought;
    },
    onIdolPsychology: (psychology) => {
      if (!psychology) return;
      lastIdolPsychology = psychology;
      if ($('freePresetLastPsychology')) $('freePresetLastPsychology').textContent = psychology;
    },
    systemPrompt: FREE_SANDBOX_SYSTEM_PROMPT,
  };
}

/** Resolve API settings for a specific task; falls back to main API when fast API or task toggle is off. */
function collectChatSettingsFor(taskKey) {
  const main = collectChatSettings();
  if (!taskKey || !FAST_API_TASK_KEYS.includes(taskKey)) return main;
  const stored = readStoredFreeChatSettings();
  const fast = normalizeFastApiSettings(stored.fastApi);
  if (!fast.enabled || !fast.tasks[taskKey] || !fast.model) return main;
  const candidate = {
    ...main,
    transport: fast.transport,
    model: fast.model,
    baseUrl: fast.baseUrl || main.baseUrl,
    apiKey: fast.apiKey || main.apiKey,
    tavernSource: fast.tavernSource || main.tavernSource,
    tavernProxy: fast.tavernProxy || main.tavernProxy,
    tavernPassword: fast.tavernPassword || main.tavernPassword,
    requestProtocol: fast.requestProtocol === 'inherit' ? main.requestProtocol : 'standard',
  };
  return chatTransport(candidate).ready ? candidate : main;
}

/** Combine real campus-behavior.js L1 timetable with deterministic fallback. */
function resolveRealL1(currentState) {
  const fallback = defaultL1Locations(currentState);
  try {
    const campus = resolveSandboxCampusPresence({
      day: currentState.day,
      time: { clockMinutes: currentState.clockMinutes },
      idolId: '',
    });
    for (const v of campus?.visitors || []) {
      const id = canonicalFreeIdolId(v.name);
      const loc = canonicalFreeLocationId(v.locationId);
      if (id && loc) {
        fallback[id] = { locationId: loc, activity: v.activity || '在校园内活动' };
      }
    }
  } catch {
    // Fallback already covers all idols cleanly.
  }
  return fallback;
}

const localBridge = createLocalChatBridge({
  getSettings: collectChatSettings,
  timeoutMs: 0,
  currentDay: () => state?.day || 1,
});

let storySummaryBusy = false;
let storySummaryRetryAt = 0; // after a failure, the turn count to try again at
const STORY_SUMMARY_RETRY_TURNS = 3;
const STORY_SUMMARY_SYSTEM_PROMPT = '你是「初星自由沙盒」的剧情记忆整理员。请客观、忠实地总结给定的前情对话，严禁编造未发生的情节，只输出纯中文总结段落。';

async function maybeSummarizeStoryMemory() {
  if (storySummaryBusy || !state) return;
  const batch = storySummaryBatch(state, { retryAt: storySummaryRetryAt });
  if (!batch) return;
  const settings = collectChatSettingsFor('storySummary');
  if (!chatTransport(settings).ready) return;

  const prompt = buildStorySummaryPrompt(batch);
  if (!prompt) return;

  storySummaryBusy = true;
  try {
    const res = await localBridge.send(prompt, {
      settings,
      useHistory: false,
      timeoutMs: 0,
      maxTokens: 900,
      systemPrompt: STORY_SUMMARY_SYSTEM_PROMPT,
      requestProtocol: 'standard',
      silent: true,
      useWorldbook: false, // the turns carry everything it needs
      expectBeats: false,
    });
    const summaryText = stripWorldDelta(res?.rawText || res?.text || '')
      .replace(/<(?:beat|choice|options)\b[\s\S]*$/i, '')
      .replace(/<[^>]+>/g, '')
      .trim();
    if (!summaryText) throw new Error('总结是空的');
    // Another save was loaded while the AI was writing: this summary is not about it.
    const front = state?.storyMemory?.recentTurns?.[0];
    if (front?.index !== batch[0].index || front?.text !== batch[0].text) return;
    state = writeFreeSandboxSave(commitStorySummary(state, { count: STORY_MEMORY_WINDOW, summaryText }));
    storySummaryRetryAt = 0;
    renderMemoryBadge();
    if (!$('freeMemoryDialog')?.hidden) renderMemoryModal();
  } catch (err) {
    storySummaryRetryAt = (state?.storyMemory?.totalTurns || 0) + STORY_SUMMARY_RETRY_TURNS;
    console.warn('[free-sandbox] 剧情总结失败，过几幕再试：', err?.message || err);
  } finally {
    storySummaryBusy = false;
  }
}

function recordStoryTurn({ kind = 'chat', playerText = '', rawReply = '' } = {}) {
  if (!state || !rawReply) return;
  state = appendStoryTurn(state, { kind, playerText, rawReply });
  state = writeFreeSandboxSave(state);
  void maybeSummarizeStoryMemory();
}

function applyDeltaQuestProgress(currentState, delta) {
  if (!delta || typeof delta !== 'object') return { state: currentState, resolvedTitles: [], advancedTitles: [] };
  let next = currentState;
  const resolvedTitles = [];
  const advancedTitles = [];
  if (Array.isArray(delta.quest_resolve)) {
    for (const ref of delta.quest_resolve) {
      const res = resolveQuestEarly(next, ref);
      if (res.completed && res.quest) {
        next = res.state;
        resolvedTitles.push(res.quest.title);
      }
    }
  }
  if (Array.isArray(delta.quest_advance)) {
    for (const ref of delta.quest_advance) {
      const key = String(ref || '').trim();
      const target = (next.quests || []).find((q) => q.status === 'active' && q.type !== 'bond' && (q.id === key || q.title === key || q.title.includes(key) || key.includes(q.title)));
      if (!target) continue;
      const res = completeQuestStep(next, target.id);
      if (res.quest) {
        next = res.state;
        if (res.completed) resolvedTitles.push(res.quest.title);
        else advancedTitles.push(res.quest.title);
      }
    }
  }
  return { state: next, resolvedTitles, advancedTitles };
}

let pendingPlayerText = '';
let pendingAutoMoveTarget = null;
let pendingRetryAction = null;

function clearRetryBar() {
  pendingRetryAction = null;
  const bar = $('sandboxRetryBar');
  if (!bar) return;
  bar.hidden = true;
}

function showRetryBar({ text = 'AI 回复失败，可以重试。', retry = null, fallback = null } = {}) {
  const bar = $('sandboxRetryBar');
  if (!bar || typeof retry !== 'function') return;
  pendingRetryAction = { retry, fallback };
  const textEl = bar.querySelector('[data-retry-text]');
  const fallbackBtn = bar.querySelector('[data-retry-fallback]');
  if (textEl) textEl.textContent = String(text || 'AI 回复失败，可以重试。');
  if (fallbackBtn) fallbackBtn.hidden = typeof fallback !== 'function';
  bar.hidden = false;
}

$('sandboxRetryBar')?.querySelector('[data-retry-run]')?.addEventListener('click', () => {
  const act = pendingRetryAction?.retry;
  clearRetryBar();
  if (typeof act === 'function') void act();
});

$('sandboxRetryBar')?.querySelector('[data-retry-fallback]')?.addEventListener('click', () => {
  const act = pendingRetryAction?.fallback;
  clearRetryBar();
  if (typeof act === 'function') void act();
});

function clearMovePicker() {
  pendingAutoMoveTarget = null;
  const bar = $('freeMovePickerBar');
  if (!bar) return;
  bar.hidden = true;
  bar.replaceChildren();
}

function showAmbiguousMovePicker(areaLabel, candidates = []) {
  const bar = $('freeMovePickerBar');
  if (!bar || !candidates.length) return;
  bar.hidden = false;
  bar.replaceChildren();
  const label = document.createElement('span');
  label.textContent = `要去「${areaLabel}」的哪一处？`;
  bar.append(label);
  for (const cand of candidates.slice(0, 6)) {
    const people = peopleAtFreeLocation(state, cand.locationId, { l1Resolver: resolveRealL1 });
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = people.length
      ? `${cand.label}（${people.map((p) => p.entry.short).join('、')}）`
      : cand.label;
    btn.addEventListener('click', () => {
      clearMovePicker();
      moveToLocation(cand.locationId);
    });
    bar.append(btn);
  }
  const dismissBtn = document.createElement('button');
  dismissBtn.type = 'button';
  dismissBtn.className = 'is-dismiss';
  dismissBtn.textContent = '取消';
  dismissBtn.addEventListener('click', clearMovePicker);
  bar.append(dismissBtn);
}

const bridge = {
  requestContext: (...args) => localBridge.requestContext(...args),
  historyFor: (name) => localBridge.historyFor(name),
  clear: (name) => localBridge.clear(name),
  dispose: () => localBridge.dispose(),
  async send(prompt, options) {
    await worldbookReady;
    clearMovePicker();
    app.preserveChatBackground = false;
    const talkingTo = peopleAtFreeLocation(state, state.currentLocationId, { l1Resolver: resolveRealL1 });
    const payload = await localBridge.send(prompt, { ...options, useHistory: false, timeoutMs: 0 });
    if (talkingTo.length) guideTick('talk');
    const raw = payload?.rawText || payload?.text || '';
    const parsed = parseWorldDelta(raw);
    const prevLocation = state.currentLocationId;
    const rawMoveVal = parsed.ok ? (parsed.delta?.move_with ?? parsed.delta?.move_intent) : null;
    const rawMoveStr = typeof rawMoveVal === 'string' ? rawMoveVal : (rawMoveVal?.location || rawMoveVal?.locationId || '');
    const moveIntent = resolveLocationIntent(rawMoveStr);
    const exactMoveTarget = moveIntent.kind === 'exact' && moveIntent.locationId !== prevLocation
      ? getSandboxLocation(moveIntent.locationId)
      : null;
    const targetBg = exactMoveTarget ? locationBackgroundNow(exactMoveTarget.id) : '';
    const switchedInReply = Boolean(exactMoveTarget && targetBg && raw.includes(targetBg));

    // Only mutate currentLocationId immediately if the AI's beats ALREADY switched to the new background.
    // Otherwise keep the player in prevLocation while the departure beats play, and move when they click the button!
    const deltaToApply = parsed.ok
      ? (exactMoveTarget && !switchedInReply ? { ...parsed.delta, move_with: null, move_intent: null } : parsed.delta)
      : {};
    state = applyWorldDelta(state, deltaToApply, { defaultMinutes: 15 });
    if (state.currentLocationId !== prevLocation) {
      const disc = discoverQuestsAtLocation(state, state.currentLocationId);
      state = disc.state;
      guideTick('move', { quiet: true });
    }
    const questProg = applyDeltaQuestProgress(state, parsed.ok ? parsed.delta : null);
    state = questProg.state;
    const bondCheck = ensureBondBreakthroughQuests(state);
    state = bondCheck.state;
    state = pinPresentActors(state, state.currentLocationId, { l1Resolver: resolveRealL1 });
    state = writeFreeSandboxSave(state);
    recordStoryTurn({ kind: 'chat', playerText: app.chatState?.lastText || pendingPlayerText || '', rawReply: raw });
    renderHud();

    if (switchedInReply && state.currentLocationId !== prevLocation) {
      app.preserveChatBackground = true;
      app.setChatStatus(`已随剧情移动至「${getSandboxLocation(state.currentLocationId).label}」`);
    } else if (exactMoveTarget) {
      // Departure beats play on the current background first; once they finish,
      // app.onScriptEnd automatically walks into exactMoveTarget with zero button click!
      app.preserveChatBackground = false;
      pendingAutoMoveTarget = exactMoveTarget;
      app.setChatStatus(`正在动身前往「${exactMoveTarget.label}」…`);
    } else if (moveIntent.kind === 'ambiguous') {
      showAmbiguousMovePicker(moveIntent.areaLabel, moveIntent.candidates);
      app.setChatStatus(`请选择要前往「${moveIntent.areaLabel}」的哪一处`);
    } else if (questProg.resolvedTitles.length) {
      app.setChatStatus(`任务「${questProg.resolvedTitles.join('、')}」已提前完成！`);
    } else if (questProg.advancedTitles.length) {
      app.setChatStatus(`任务「${questProg.advancedTitles.join('、')}」已推进至下一步！`);
    } else if (bondCheck.created.length) {
      app.setChatStatus(`新羁绊突破任务已投递：${bondCheck.created.map((q) => q.title).join('、')}`);
    } else if (parsed.ok && Array.isArray(parsed.delta?.relation_deltas) && parsed.delta.relation_deltas.length) {
      const first = parsed.delta.relation_deltas[0];
      const pair = Array.isArray(first?.pair) ? first.pair : [first?.a, first?.b];
      if (pair?.[0] && pair?.[1]) app.setChatStatus(`偶像关系变动：${pair[0]} ↔ ${pair[1]}`);
    }
    const cleanText = stripWorldDelta(raw).replace(/<options\b[^>]*>[\s\S]*?<\/options>/gi, '').trim();
    lastBridgeLooseOptions = extractLooseOptions(raw);
    return { ...payload, text: cleanText, rawText: cleanText };
  },
};

const app = new BeatPlayerApp(document, { loadSample: false, chatBridge: bridge });
const hud = createFreeHud({
  onExit() {
    app.stop();
    // stop() also pauses the shared renderer. Exploration still needs a live
    // stage when the viewport changes or a panel is dismissed.
    app.director.resume();
    app.director.stage?.invalidate();
    app.onScriptEnd();
    if (hud.mode === 'chat') hud.show('explore');
  },
});
// A two-shot crops both speakers out on a narrow stage. The player automatically
// mirrors this preset to the active speaker's slot. Keep the original wide framing.
const narrowStage = window.matchMedia('(max-aspect-ratio: 1/1)');
function frameOpening() {
  if (hud.mode !== 'opening') return;
  const beats = app.compiled.beats;
  if (new Set(beats.map((beat) => beat.speaker)).size !== 2) return;
  for (const beat of beats) {
    if (narrowStage.matches) beat.stagingCamera = 'telephoto_closeup_left';
    else delete beat.stagingCamera;
  }
  const current = beats[app.state.current];
  if (current) app.applyShot(current);
}
narrowStage.addEventListener('change', frameOpening);
const syncViewport = () => {
  responsiveLayout.refresh();
  const resize = () => app.director?.allEntries?.()?.forEach((e) => e?.player?.resize?.());
  if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(resize);
  else resize();
};
window.addEventListener('resize', syncViewport, { passive: true });
app.inlineChat = true;
app.chatStaging = true;
app.preserveChatStaging = true;
app.chatReplyTokens = 6000;
app.chatReplyTimeoutMs = 0;
app.suggestActions = true;
app.onSuggestedActions = (options) => {
  const resolved = Array.isArray(options) && options.length ? options : lastBridgeLooseOptions;
  lastBridgeLooseOptions = [];
  rememberSuggestedActions(resolved);
};
app.onScriptEnd = () => {
  scriptEndedToken = sceneToken;
  const target = pendingAutoMoveTarget;
  if (!target) {
    if (hud.mode === 'opening') presentLocationScene();
    else if (hud.mode === 'story') hud.show('explore');
    return;
  }
  pendingAutoMoveTarget = null;
  moveToLocation(target.id, { skipDeparture: true });
};
app.onChatSending = () => {
  clearRetryBar();
  hud.show('chat');
};
app.onChatFailed = ({ text, error }) => {
  const retryText = String(text || pendingPlayerText || '').trim();
  if (!retryText) return;
  showRetryBar({
    text: `回复失败：${error?.message || error || '请重试'}`,
    retry: () => app.sendChatMessage(retryText, { retry: true }),
  });
};

applyFishTtsSettings(resolveFishTtsSettings(), {
  onError: (message) => app.setChatStatus(String(message || '角色语音播放失败'), 'error'),
});
if (isSillyTavernHost()) {
  createSandboxStBridge({
    onTtsConfig(config) {
      if (!config || typeof config !== 'object') return;
      applyFishTtsSettings(config, {
        persist: true,
        onError: (message) => app.setChatStatus(String(message || '角色语音播放失败'), 'error'),
      });
    },
  });
}

let state = readFreeSandboxSave();
let setupStartMode = 'encounter';
let setupPickedIdol = 'fktn';
let setupRomanceMode = 'monogamy';
let mapMode = 'campus';
let mapView = null;
let rosterFilter = 'all';
let relFocusIdolId = '';
let relSelectedKey = '';

function locationBackgroundNow(locationId = state.currentLocationId) {
  const loc = getSandboxLocation(locationId);
  return sandboxLocationBackground(loc, state.clockMinutes);
}

app.resolveChatBackground = () => locationBackgroundNow();
app.selectedChatIdol = () => {
  const lead = activeLeadIdol();
  return lead ? { id: lead.idolId, name: lead.name } : { id: 'narrator', name: '在场角色' };
};
app.chatContext = () => buildFreeSandboxContext(state, { l1Resolver: resolveRealL1, playerText: pendingPlayerText });
const rawSendChatMessage = app.sendChatMessage.bind(app);
app.sendChatMessage = (value, options) => {
  pendingPlayerText = String(value ?? $('chatInput')?.value ?? '').trim();
  clearMovePicker();
  return rawSendChatMessage(value, options);
};
app.idolPresent = () => peopleAtFreeLocation(state, state.currentLocationId, { l1Resolver: resolveRealL1 }).length > 0;
// In beat-chat.js, `company: true` means "produced idol is ABSENT, forbid her from speaking"
// (Produce-mode visitor branch). Free Sandbox never uses that branch: all present idols can speak.
app.companyPresent = () => false;
app.rewriteReplySource = (source) => stripWorldDelta(source);

function activeCostumeFor(idolName) {
  const itemId = state?.wardrobe?.wearing?.[idolName];
  const item = itemId ? shopItem(itemId) : null;
  const raw = String(item?.costume || 'Default').replace(/^outfit:/i, '').trim();
  return raw || 'Default';
}

const parseScriptRaw = app.parseScript.bind(app);
app.parseScript = (source = app.elements.script.value) => {
  const wearing = state?.wardrobe?.wearing || {};
  const defaults = {};
  let nextSource = source;
  for (const [idolName, itemId] of Object.entries(wearing)) {
    const item = shopItem(itemId);
    const costume = String(item?.costume || '').replace(/^outfit:/i, '').trim();
    if (!costume || costume === 'Default') continue;
    defaults[idolName] = costume;
    nextSource = injectCostume(nextSource, idolName, costume, { force: true });
  }
  app.defaultCostumes = defaults;
  return parseScriptRaw(nextSource);
};

// Probe exported game outfits (outfit:<key>) just like Produce mode.
setLocalOutfitsAvailable(false);
{
  const probeItem = SHOP_ITEMS.find((item) => String(item.costume || '').startsWith('outfit:'));
  const probeKey = probeItem ? String(probeItem.costume).slice('outfit:'.length) : '';
  const applyAvailable = (ok) => {
    setLocalOutfitsAvailable(Boolean(ok));
    if (ok && !$('freeClothingDialog')?.hidden) renderClothingShopModal();
  };
  fetch(new URL('../outfit-manifest.json', import.meta.url), { method: 'HEAD' })
    .then((res) => {
      if (res.ok) { applyAvailable(true); return; }
      if (!probeKey) { applyAvailable(false); return; }
      return fetch(new URL(`../outfits/${encodeURIComponent(probeKey)}/model.glb`, import.meta.url), { method: 'HEAD' })
        .then((r) => applyAvailable(r.ok))
        .catch(() => applyAvailable(false));
    })
    .catch(() => applyAvailable(false));
}

function escapeXml(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function presentLocationScene(arrivalNote = '') {
  const loc = getSandboxLocation(state.currentLocationId);
  const bg = locationBackgroundNow(loc.id);
  const present = peopleAtFreeLocation(state, loc.id, { l1Resolver: resolveRealL1 });
  const beats = [];
  if (!present.length) {
    beats.push(`<beat speaker="旁白" cue="talk" look="camera" position="center" background="${escapeXml(bg)}" shot="wide" wait="none"><display lang="zh">${escapeXml(arrivalNote || `来到了${loc.label}。此刻这里很安静，没有其他偶像。`)}</display></beat>`);
  } else {
    const names = present.map((p) => p.name).join('、');
    const first = present[0];
    const scene = present.length === 1
      ? `${first.name}正在${loc.label}（${first.activity}）。`
      : `${loc.label}里有 ${names} 在场。`;
    // System notes (time spent, a new quest) are the narrator's, never the idol's line; the
    // idols are on stage (scene cast pre-enters) and only gesture until the player talks.
    beats.push(`<beat speaker="旁白" cue="talk" look="camera" position="center" background="${escapeXml(bg)}" shot="medium" wait="none"><display lang="zh">${escapeXml(arrivalNote ? `${arrivalNote}${scene}` : scene)}</display></beat>`);
    for (const extra of present.slice(0, 3)) {
      beats.push(`<beat speaker="${escapeXml(extra.name)}" cue="idle" face="neutral" look="camera" background="${escapeXml(bg)}" shot="medium" wait="none"><display lang="zh">……</display></beat>`);
    }
  }
  const script = beats.join('\n');
  void playScript(script, { autoplay: false, mode: 'explore' });
  if (arrivalNote) app.setChatStatus(arrivalNote);
}

let sceneToken = 0;
let scriptEndedToken = 0; // the scene whose last line the player has clicked past

/**
 * Compile `script` and show its first Beat once resources are ready. A resource retry swaps
 * app.preloadPromise mid-load, so wait for whichever promise is current; a newer scene (another
 * playScript call) cancels this one.
 */
async function playScript(script, { autoplay = false, mode = 'story' } = {}) {
  const token = ++sceneToken;
  app.stop();
  app.elements.script.value = script;
  hud.show(mode);
  app.compile({ silent: true });
  frameOpening();
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const pending = app.preloadPromise;
    const ready = await Promise.resolve(pending).catch(() => false);
    if (token !== sceneToken) return;
    if (pending !== app.preloadPromise) continue;
    if (ready) await app.goTo(0, { autoplay });
    return;
  }
}

function rememberSuggestedActions(options) {
  const saved = Array.isArray(options)
    ? options.map((item) => String(item || '').trim().slice(0, 80)).filter(Boolean).slice(0, 4)
    : [];
  if (state) {
    const current = Array.isArray(state.suggestedActions) ? state.suggestedActions : [];
    const same = current.length === saved.length && current.every((item, index) => item === saved[index]);
    if (!same) state = writeFreeSandboxSave({ ...state, suggestedActions: saved });
  }
  renderSuggestedActions();
}

function renderSuggestedActions() {
  const options = Array.isArray(state?.suggestedActions) ? state.suggestedActions : [];
  const button = $('sandboxSuggestBtn');
  const panel = $('sandboxSuggestPanel');
  if (button) button.classList.toggle('is-ready', options.length > 0);
  if (!panel) return;
  panel.replaceChildren();
  if (!options.length) {
    const note = document.createElement('p');
    note.textContent = '这一段还没有下一步选项。';
    panel.append(note);
    return;
  }
  for (const option of options) {
    const item = document.createElement('button');
    item.type = 'button';
    item.textContent = option;
    item.addEventListener('click', () => {
      panel.hidden = true;
      button?.setAttribute('aria-expanded', 'false');
      const input = $('chatInput');
      if (input && !input.disabled) {
        input.value = option;
        input.focus();
      }
    });
    panel.append(item);
  }
}

function renderHud() {
  if (!state) return;
  renderSuggestedActions();
  const wd = weekdayForDay(state.day);
  const weather = weatherForDay(state.day);
  const loc = getSandboxLocation(state.currentLocationId);
  const producedCount = Object.values(state.roster || {}).filter((r) => r.isProduced).length;

  $('freeDay').textContent = String(state.day).padStart(2, '0');
  $('freeWeekday').textContent = wd.label;
  $('freeWeather').textContent = weather.id === 'sunny' ? '晴' : weather.label;
  $('freeSunnyIcon').toggleAttribute('hidden', weather.id !== 'sunny');
  $('freeClock').textContent = formatFreeClock(state.clockMinutes).slice(-5);

  $('freeEnergy').textContent = String(state.energy);
  $('freeEnergyCap').textContent = '/ ' + state.maxEnergy;
  $('freeCoins').textContent = Number(state.coins).toLocaleString('zh-CN');
  $('freeProducedCount').textContent = String(producedCount);
  const activePerfume = activePerfumeBuff(state.shop, state.day);
  $('freeSceneLabel').textContent = `${loc.label} · ${formatFreeClock(state.clockMinutes)}${activePerfume ? ' · ✨香水生效中' : ''}`;
  $('freePlaceName').textContent = loc.label;

  const activeQuests = (state.quests || []).filter((q) => q.status === 'active');
  setBadge('freeQuestBadge', activeQuests.filter((q) => q.type !== 'bond').length + mainQuestActionCount());
  renderMemoryBadge();
  renderPhoneBadge();
  freePhone?.refresh?.();
  remindFirstLives();
  // The planner and the menu share the same rest suggestion.
  $('freeSleepBtn').classList.toggle('is-suggested', state.clockMinutes >= 20 * 60 || state.energy <= 20);

  const bar = $('freePresentBar');
  const present = peopleAtFreeLocation(state, state.currentLocationId, { l1Resolver: resolveRealL1 });
  const compIds = new Set((state.companions || []).map((c) => c.idolId));
  bar.replaceChildren();
  if (!present.length) {
    const empty = document.createElement('span');
    empty.className = 'free-actor-chip';
    empty.textContent = '这里没有其他偶像，点左上角的地点去别处看看';
    bar.append(empty);
  } else {
    for (const p of present) {
      const chip = document.createElement('span');
      chip.className = 'free-actor-chip';
      const tier = relationTierFor(p.entry);
      const isComp = compIds.has(p.idolId);
      const roleTag = p.entry.isProduced ? '担当' : tier.label;
      const bondText = p.entry.isProduced ? ` · 羁绊${p.entry.bond ?? 0}/${p.entry.bondCap ?? p.entry.unlockedCap ?? 20}` : '';
      chip.innerHTML = `<strong>${escapeXml(p.name)}</strong><span class="is-tag">${escapeXml(roleTag)} · 好感${p.entry.affection}${bondText}</span>`;

      const compBtn = document.createElement('button');
      compBtn.type = 'button';
      compBtn.textContent = isComp ? '结束同行' : '邀同行';
      compBtn.addEventListener('click', () => toggleCompanion(p.idolId));
      chip.append(compBtn);

      const giftBtn = document.createElement('button');
      giftBtn.type = 'button';
      giftBtn.textContent = '送礼';
      giftBtn.title = '从星选商城背包挑一件礼物送给她，猜猜她喜欢什么';
      giftBtn.addEventListener('click', () => openGiftModal(p.idolId));
      chip.append(giftBtn);

      const duelBtn = document.createElement('button');
      duelBtn.type = 'button';
      duelBtn.textContent = '打牌';
      duelBtn.title = '不管前面在聊什么，直接掏出牌盒来把初星牌！';
      duelBtn.addEventListener('click', () => challengeIdolToTcgDuel(p.idolId));
      chip.append(duelBtn);

      const photoBtn = document.createElement('button');
      photoBtn.type = 'button';
      photoBtn.textContent = '拍照';
      photoBtn.title = '进入 3D 摄影模式，摆 Pose、修拍立得并发布到初星圈';
      photoBtn.addEventListener('click', () => freePhotoMode.openStudio(p.idolId));
      chip.append(photoBtn);

      if (!p.entry.isProduced) {
        const scouting = (state.quests || []).some((q) => q.id === `scout_${p.idolId}` && q.status === 'active');
        const recBtn = document.createElement('button');
        recBtn.type = 'button';
        recBtn.textContent = scouting ? '劝诱中' : '劝诱';
        recBtn.title = '邀请她成为你的担当';
        recBtn.disabled = scouting;
        recBtn.addEventListener('click', () => {
          const started = startScoutQuest(state, p.idolId);
          if (!started.ok) return;
          state = writeFreeSandboxSave(started.state);
          app.setChatStatus(`已向 ${p.name} 发起担当劝诱！在「此处行动」中选择你打动她的方式。`);
          guideTick('bond', { quiet: true });
          renderHud();
        });
        chip.append(recBtn);
      } else {
        const plan = firstLivePlanStatus(state, p.idolId, { presentIdolIds: present.map((x) => x.idolId) });
        if (!['none', 'cleared'].includes(plan.step)) {
          const liveBtn = document.createElement('button');
          liveBtn.type = 'button';
          liveBtn.textContent = plan.canPerform ? '登台' : '初次公演';
          liveBtn.title = plan.label;
          liveBtn.addEventListener('click', () => (plan.canPerform ? void startDebutStage(p.idolId) : openQuests('main')));
          chip.append(liveBtn);
        }
      }

      if (present.length === 1 && !p.entry.isLover && !p.entry.cohabiting && (Number(p.entry.affection) || 0) >= 45) {
        const confBtn = document.createElement('button');
        confBtn.type = 'button';
        confBtn.textContent = '告白';
        confBtn.addEventListener('click', () => void runConfessionScene(p.idolId));
        chip.append(confBtn);
      } else if (canStartCohabitation(p.entry)) {
        const cohActive = (state.quests || []).some((q) => q.id === `cohabit_${p.idolId}` && q.status === 'active');
        const cohBtn = document.createElement('button');
        cohBtn.type = 'button';
        cohBtn.textContent = cohActive ? '同居筹备中' : '商量同居';
        cohBtn.disabled = cohActive;
        cohBtn.addEventListener('click', () => void runCohabitationProposalScene(p.idolId));
        chip.append(cohBtn);
      }
      bar.append(chip);
    }
  }

  renderActivityBar(present.map((p) => p.idolId));
  renderQuestActionBar(present.map((p) => p.idolId));
  hud.refresh({
    present, compIds,
    song: nextSongAction(present),
    destination() {
      const next = currentWhereabouts()[0];
      if (!next) return '';
      const minutes = travelMinutesBetween(state.currentLocationId, next.locationId);
      return next.short + '在' + next.place + '，走过去需要 ' + minutes + ' 分钟。';
    },
  });
}

const FACILITY_ACTIVITIES = Object.freeze({
  vocal_room: [{ kind: 'train_Vo', label: '声乐特训 (Vo+18 · 45m · -25体力)' }],
  broadcast_room: [{ kind: 'train_Vo', label: '播音发声特训 (Vo+18 · 45m · -25体力)' }],
  dance_room: [{ kind: 'train_Da', label: '舞蹈特训 (Da+18 · 45m · -25体力)' }],
  gymnasium: [{ kind: 'train_Da', label: '体能舞蹈特训 (Da+18 · 45m · -25体力)' }],
  school_ground: [{ kind: 'train_Da', label: '户外体能特训 (Da+18 · 45m · -25体力)' }],
  visual_room: [{ kind: 'train_Vi', label: '表现力特训 (Vi+18 · 45m · -25体力)' }],
  training_room: [{ kind: 'train_Vi', label: '综合表现特训 (Vi+18 · 45m · -25体力)' }],
  home_classroom: [{ kind: 'train_Vi', label: '教室台风复盘 (Vi+18 · 45m · -25体力)' }],
  school_cafeteria: [{ kind: 'rest_meal', label: '食堂吃饭休息 (+35体力 · -150币 · 30m)' }],
  outing_cafe: [{ kind: 'rest_meal', label: '咖啡馆小憩 (+35体力 · -150币 · 30m)' }],
  outing_restaurant: [{ kind: 'rest_meal', label: '餐厅聚餐休息 (+35体力 · -150币 · 30m)' }],
  outing_sweets: [{ kind: 'rest_meal', label: '甜品店放松 (+35体力 · -150币 · 30m)' }],
  school_tearoom: [{ kind: 'rest_meal', label: '茶室喝茶歇脚 (+35体力 · -150币 · 30m)' }],
  outing_shopping_street: [{ kind: 'part_time', label: '商店街兼职协助 (+400币 · -25体力 · 60m)' }],
  outing_convenience: [{ kind: 'part_time', label: '便利店兼职 (+400币 · -25体力 · 60m)' }],
  school_store: [{ kind: 'part_time', label: '小卖部帮忙 (+400币 · -25体力 · 60m)' }],
  outing_burger: [{ kind: 'part_time', label: '快餐店打工 (+400币 · -25体力 · 60m)' }],
});

function renderActivityBar(presentIdolIds) {
  const bar = $('freeActivityBar');
  if (!bar) return;
  bar.replaceChildren();
  if (state.currentLocationId === 'outing_flagship') {
    const shopBtn = document.createElement('button');
    shopBtn.type = 'button';
    shopBtn.className = 'free-activity-btn';
    shopBtn.textContent = '🛍️ 逛服饰店（买衣服 / 换装）';
    shopBtn.addEventListener('click', () => openClothingShop({ mode: 'shop' }));
    bar.append(shopBtn);
  }
  if (state.currentLocationId === 'outing_cardshop') {
    const cardBtn = document.createElement('button');
    cardBtn.type = 'button';
    cardBtn.className = 'free-activity-btn';
    cardBtn.textContent = '🃏 进入初星牌店（抽卡包 / 组卡）';
    cardBtn.addEventListener('click', () => freeCardShop.open('packs'));
    bar.append(cardBtn);
  }
  if (presentIdolIds.length > 0) {
    const leadId = presentIdolIds[0];
    const leadShort = state.roster?.[leadId]?.short || leadId;
    const snapBtn = document.createElement('button');
    snapBtn.type = 'button';
    snapBtn.className = 'free-activity-btn';
    snapBtn.textContent = `📷 拍照模式（${leadShort}）`;
    snapBtn.title = '进入 3D 摄影模式摆 Pose、加贴纸滤镜并发布到初星圈';
    snapBtn.addEventListener('click', () => freePhotoMode.openStudio(leadId));
    bar.append(snapBtn);
  }
  if (presentIdolIds.length > 0 && tcgReadyCommander(state.tcg)) {
    const leadId = presentIdolIds[0];
    const leadShort = state.roster?.[leadId]?.short || leadId;
    const gwentBtn = document.createElement('button');
    gwentBtn.type = 'button';
    gwentBtn.className = 'free-activity-btn';
    gwentBtn.textContent = `🃏 来把初星牌吧（对决 ${leadShort}）`;
    gwentBtn.title = '不管刚才在聊什么，直接掏出牌盒来一局！';
    gwentBtn.addEventListener('click', () => challengeIdolToTcgDuel(leadId));
    bar.append(gwentBtn);
  }
  if (SONG_PRACTICE_LOCATIONS.includes(state.currentLocationId)) {
    for (const id of presentIdolIds) {
      const entry = state.roster?.[id];
      const status = entry?.isProduced ? freeSongStatus(entry) : null;
      if (status?.step !== 'practice') continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'free-activity-btn is-song';
      btn.textContent = `🎵 和${entry.short}练《${status.title}》（${status.song.mastery}% · ${SONG_PRACTICE_COST.minutes}m · -${SONG_PRACTICE_COST.energy}体力）`;
      btn.disabled = sceneWriting();
      btn.addEventListener('click', () => practiceSongHere(id, presentIdolIds));
      bar.append(btn);
    }
  }
  const actions = FACILITY_ACTIVITIES[state.currentLocationId] || [];
  for (const act of actions) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'free-activity-btn';
    if (String(act.kind).startsWith('train_')) {
      const statKey = act.kind.slice(6);
      const { statBonus, energyDiscount } = trainingBonusFromShop(state.shop, statKey);
      const gain = 18 + statBonus;
      const cost = Math.max(10, 25 - energyDiscount);
      btn.textContent = act.label
        .replace(`${statKey}+18`, `${statKey}+${gain}`)
        .replace('-25体力', `-${cost}体力`);
    } else {
      btn.textContent = act.label;
    }
    btn.disabled = String(act.kind).startsWith('train_') && sceneWriting();
    btn.addEventListener('click', () => {
      const res = performLocationActivity(state, act.kind, { presentIdolIds });
      if (!res.ok) {
        app.setChatStatus(res.reason, 'error');
        return;
      }
      state = writeFreeSandboxSave(pinPresentActors(res.state, res.state.currentLocationId, { l1Resolver: resolveRealL1 }));
      app.setChatStatus(res.summary);
      if (String(act.kind).startsWith('train_') && state.settings?.startMode === 'picked') guideTick('bond', { quiet: true });
      renderHud();
      if (res.trainedIds?.length) void runTrainingScene(res);
    });
    bar.append(btn);
  }
}

// ---------- 训练剧情（sandbox-free-training.js） ----------

// 正在写剧情的那一段的编号（0 = 没有）。特训、主打歌、羁绊剧情共用，谁上的锁只能由谁解。
let writingLock = 0;
let writingSeq = 0;
let lastTrainingFocus = -1;

/** 有一段剧情正在写：先别开始下一段训练或剧情。 */
function sceneWriting() {
  return writingLock !== 0;
}

function beginSceneWriting() {
  writingSeq += 1;
  writingLock = writingSeq;
  renderHud();
  return writingLock;
}

function endSceneWriting(lock) {
  if (writingLock !== lock) return;
  writingLock = 0;
  renderHud();
}

/**
 * 剧情写好了：先解锁按钮，再播。模型载入可能要很久，不让玩家干等。
 * @returns {Promise<boolean>} 载入完还是这一段（没有被别的剧情顶掉）
 */
async function playWrittenScene(script, lock) {
  endSceneWriting(lock);
  const playing = playScript(script, { autoplay: true });
  const token = sceneToken;
  await playing;
  return token === sceneToken;
}

/** 特训结算之后接一段短剧情。没配置 AI 或没写成都不影响已经涨的能力。 */
async function runTrainingScene({ trainedIds, statKey, summary }) {
  const trainSettings = collectChatSettingsFor('training');
  if (sceneWriting() || !chatTransport(trainSettings).ready) return;
  const loc = getSandboxLocation(state.currentLocationId);
  const bg = locationBackgroundNow(loc.id);
  const token = sceneToken;
  const entries = trainedIds.slice(0, 3).map((id) => state.roster[id]);
  lastTrainingFocus = pickTrainingFocus(lastTrainingFocus);
  clearRetryBar();
  const lock = beginSceneWriting();
  app.setChatStatus(`${summary}正在准备训练剧情…`, 'busy');
  try {
    await worldbookReady;
    const prompt = buildTrainingScenePrompt({
      entries,
      statKey,
      focus: lastTrainingFocus,
      background: bg,
      placeLabel: loc.label,
      clockText: formatFreeClock(state.clockMinutes),
      producerName: normalizeProducerProfile(state.producerProfile).name || '制作人',
      relationLines: entries.map((entry) => freeBondContextLine(entry)).filter(Boolean).join('\n'),
      recent: recentStoryForBond(entries[0]),
      stageHint: beatStageHint(),
      guide: OUTING_GUIDE,
    });
    const reply = await localBridge.send(prompt, { settings: trainSettings, useHistory: false, timeoutMs: 0 });
    const raw = stripWorldDelta(reply?.rawText || reply?.text || '').replace(/<options\b[^>]*>[\s\S]*?<\/options>/gi, '');
    const norm = normalizeChatReply(raw, { background: bg, preserveStaging: true });
    if (!norm.ok || !norm.script) throw new Error('回复里没有可播放的 beat');
    // The producer has since gone elsewhere or started another scene: leave that one alone.
    if (token !== sceneToken || state.currentLocationId !== loc.id) {
      app.setChatStatus(summary);
      return;
    }
    recordStoryTurn({ kind: 'training', playerText: trainingTurnTitle(entries, statKey), rawReply: raw });
    app.setChatStatus(summary);
    await playWrittenScene(norm.script, lock);
  } catch (err) {
    const msg = String(err?.message || err).replace(/。+$/, '');
    app.setChatStatus(`${summary}这次的训练剧情没写成：${msg}。能力已经涨了，不受影响。`, 'error');
    showRetryBar({
      text: `训练剧情生成失败：${msg}`,
      retry: () => runTrainingScene({ trainedIds, statKey, summary }),
    });
  } finally {
    endSceneWriting(lock);
  }
}

let activeLiveIdolId = '';
let livePreload = null;
let shopMode = 'shop';
let shopIdolName = '';
let shopGroupFilter = 'all';

function openClothingShop({ mode = 'shop', idolName = '', groupFilter = '' } = {}) {
  shopMode = mode === 'wardrobe' ? 'wardrobe' : 'shop';
  const present = peopleAtFreeLocation(state, state.currentLocationId, { l1Resolver: resolveRealL1 });
  shopIdolName = idolName || present[0]?.name || FREE_SANDBOX_CAST[0].name;
  shopGroupFilter = groupFilter || (shopMode === 'wardrobe' ? 'owned' : 'all');
  $('freeClothingTitle').innerHTML = shopMode === 'shop'
    ? '服饰店<small>买下喜欢的衣服，首次换穿好感 +8，并会立刻穿着出现在 3D 舞台上</small>'
    : '衣柜换装<small>随时更换已购买的服装；想买新衣服请前往商场的「服饰店」</small>';
  $('freeClothingDialog').hidden = false;
  renderClothingShopModal();
}

function renderClothingShopModal() {
  const idolBar = $('freeShopIdolTabs');
  const groupBar = $('freeShopGroupTabs');
  const grid = $('freeShopGrid');
  if (!idolBar || !groupBar || !grid || !state) return;

  const presentNames = new Set(peopleAtFreeLocation(state, state.currentLocationId, { l1Resolver: resolveRealL1 }).map((p) => p.name));
  idolBar.replaceChildren();
  for (const idol of FREE_SANDBOX_CAST) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `free-pill-btn${idol.name === shopIdolName ? ' is-active' : ''}`;
    btn.textContent = presentNames.has(idol.name) ? `${idol.short} · 在场` : idol.short;
    btn.addEventListener('click', () => {
      shopIdolName = idol.name;
      renderClothingShopModal();
    });
    idolBar.append(btn);
  }
  const coinPill = document.createElement('span');
  coinPill.className = 'free-shop-coins';
  coinPill.textContent = `初星币：${state.coins}`;
  idolBar.append(coinPill);

  const allOutfits = shopItemsFor(shopIdolName, 'outfit');
  const wardrobe = state.wardrobe || { owned: {}, wearing: {}, worn: [] };
  const isOwned = (item) => Boolean(item.owned || wardrobe.owned?.[item.id]);
  const wearingId = wardrobe.wearing?.[shopIdolName] || allOutfits.find((i) => i.owned)?.id || '';

  const availableGroups = new Set(allOutfits.map((i) => i.group).filter(Boolean));
  const tabs = [
    { id: 'all', label: `全部 (${allOutfits.length})` },
    { id: 'owned', label: `已拥有 (${allOutfits.filter(isOwned).length})` },
    ...OUTFIT_GROUPS.filter((g) => availableGroups.has(g.id)).map((g) => ({ id: g.id, label: g.label })),
  ];
  groupBar.replaceChildren();
  for (const t of tabs) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `free-pill-btn${shopGroupFilter === t.id ? ' is-active' : ''}`;
    btn.textContent = t.label;
    btn.addEventListener('click', () => {
      shopGroupFilter = t.id;
      renderClothingShopModal();
    });
    groupBar.append(btn);
  }

  const filtered = allOutfits.filter((item) => {
    if (shopGroupFilter === 'owned') return isOwned(item);
    if (shopGroupFilter !== 'all') return item.group === shopGroupFilter;
    return shopMode === 'wardrobe' ? isOwned(item) : true;
  });

  grid.replaceChildren();
  if (!filtered.length) {
    grid.innerHTML = '<div style="grid-column:1/-1;color:#7a6457;font-size:13px;padding:12px;">当前分类下暂无可显示的服装。</div>';
    return;
  }

  for (const item of filtered) {
    const owned = isOwned(item);
    const wearing = wearingId === item.id;
    const card = document.createElement('div');
    card.className = `free-shop-card${wearing ? ' is-wearing' : ''}`;
    card.innerHTML = `
      <div class="free-shop-card-head">
        <strong>${escapeXml(item.name)}</strong>
        <span class="free-shop-price">${owned ? (wearing ? '穿着中' : '已拥有') : `${item.price} 币`}</span>
      </div>
      <p>${escapeXml(item.desc || '精致的演出与日常服装。')}</p>
    `;
    const btn = document.createElement('button');
    btn.type = 'button';
    if (wearing) {
      btn.textContent = '正在穿着';
      btn.disabled = true;
    } else if (owned) {
      btn.className = 'is-wear';
      btn.textContent = `给${shopIdolName.slice(-2)}换上`;
      btn.addEventListener('click', () => {
        const res = equipFreeOutfit(state, shopIdolName, item);
        if (!res.ok) {
          app.setChatStatus(res.reason, 'error');
          return;
        }
        state = writeFreeSandboxSave(res.state);
        renderHud();
        renderClothingShopModal();
        const bonus = res.firstWear && res.affectionGain > 0 ? `（首次换装好感 +${res.affectionGain}！）` : '';
        app.setChatStatus(`已为 ${shopIdolName} 换上「${item.name}」${bonus}`);
        if (presentNames.has(shopIdolName)) {
          $('freeClothingDialog').hidden = true;
          void triggerOutfitReactionScene({ action: 'equip', idolName: shopIdolName, item, firstWear: res.firstWear });
        }
      });
    } else {
      const canAfford = state.coins >= item.price && shopMode === 'shop';
      btn.textContent = shopMode === 'shop' ? `购买（${item.price} 初星币）` : '需前往服饰店购买';
      btn.disabled = !canAfford;
      btn.addEventListener('click', () => {
        const res = buyFreeOutfit(state, item);
        if (!res.ok) {
          app.setChatStatus(res.reason, 'error');
          return;
        }
        state = writeFreeSandboxSave(res.state);
        renderHud();
        renderClothingShopModal();
        if (!$('freeQuestDialog').hidden) renderQuestModal();
        $('freeClothingDialog').hidden = true;
        app.setChatStatus(`已买下「${item.name}」！`);
        void triggerOutfitReactionScene({ action: 'buy', idolName: shopIdolName, item });
      });
    }
    card.append(btn);
    grid.append(card);
  }
}

async function triggerOutfitReactionScene({ action = 'buy', idolName = '', item = null, firstWear = false } = {}) {
  if (!state || !item) return;
  const loc = getSandboxLocation(state.currentLocationId);
  const bg = locationBackgroundNow(loc.id);
  const present = peopleAtFreeLocation(state, state.currentLocationId, { l1Resolver: resolveRealL1 });
  const targetHere = present.some((p) => p.name === idolName);
  const settings = collectChatSettings();
  const transport = chatTransport(settings);
  const desc = item.desc ? `（${item.desc}）` : '';
  let script = '';

  if (transport.ready) {
    await worldbookReady;
    app.setChatStatus(action === 'equip' ? `${idolName}正在试穿「${item.name}」…` : `正在生成购买「${item.name}」后的现场回应…`, 'busy');
    const leadName = targetHere ? idolName : (present[0]?.name || '旁白');
    const situation = action === 'equip'
      ? `【服饰店/换装现场回应】${idolName}刚刚换上了「${item.name}」${desc}${firstWear ? '（这是制作人刚送给她、她第一次穿上的新衣服）' : ''}，现在正穿着这身新衣服站在制作人面前。请演出她照镜子或转个身展示新衣服的自然神态、符合角色性格的反应，以及对制作人的回应。`
      : targetHere
        ? `【服饰店买衣服回应】制作人刚刚在${loc.label}花了 ${item.price} 初星币，给在场的 ${idolName} 买下了「${item.name}」${desc}！请演出 ${idolName} 看到制作人买下这件衣服给她的惊喜/害羞/开心反应（如果现场还有其他在场偶像，也可以自然插话夸赞或起哄）。`
        : present.length
          ? `【服饰店买衣服回应】制作人在${loc.label}花了 ${item.price} 初星币，挑了一件准备送给 ${idolName} 的「${item.name}」${desc}（${idolName}本人此刻不在场）。请演出在场同行偶像（${present.map((p) => p.name).join('、')}）看到制作人给 ${idolName} 买衣服时的自然反应、评价或打趣。`
          : `【服饰店购物】制作人独自在${loc.label}花了 ${item.price} 初星币买下了一件准备送给 ${idolName} 的「${item.name}」${desc}。用 2 个简短 Beat（制作人/旁白）写出提着购物袋的心情与期待。`;

    const prompt = [
      '[HATSU_OUTPUT_MODE:BEAT_CHAT]',
      buildFreeSandboxContext(state, { l1Resolver: resolveRealL1 }),
      '',
      situation,
      beatStageHint(),
      `【强格式约束】严禁输出普通小说段落！必须全部由 3 到 5 个 <beat ...>...</beat> 标签组成，background 固定为 "${bg}"。偶像说话时 speaker 必须写偶像全名，且同时写 <display lang="zh">中文台词</display><tts lang="ja">日语台词</tts>；严禁让不在场的角色出场。`,
      targetHere || present.length
        ? `格式样例：<beat speaker="${leadName}" cue="talk" face="happy" look="camera" position="center" background="${bg}" shot="medium"><display lang="zh">诶，这件真的要买给我吗？谢谢制作人！</display><tts lang="ja">えっ、本当にこれ買ってくれるんですか？ありがとうございます、プロデューサー！</tts></beat>`
        : `格式样例：<beat speaker="制作人" cue="idle" look="camera" position="center" background="${bg}" shot="medium"><display lang="zh">这件「${item.name}」应该很适合${idolName}，下次见她时送给她吧。</display></beat>`,
      '本次买衣服/换装互动无需额外扣除大量时间（time_cost_mins 填 5 即可）。',
      suggestedActionPrompt(),
    ].join('\n');

    try {
      const reply = await localBridge.send(prompt, { settings, useHistory: false, timeoutMs: 0, maxTokens: 4000 });
      const raw = reply?.rawText || reply?.text || '';
      const parsed = parseWorldDelta(raw);
      if (parsed.ok && parsed.delta) {
        state = applyWorldDelta(state, parsed.delta, { defaultMinutes: 5 });
        state = ensureBondBreakthroughQuests(state).state;
        state = pinPresentActors(state, state.currentLocationId, { l1Resolver: resolveRealL1 });
        state = writeFreeSandboxSave(state);
        renderHud();
      }
      const clean = stripWorldDelta(raw).replace(/<options\b[^>]*>[\s\S]*?<\/options>/gi, '');
      const norm = normalizeChatReply(clean, { background: bg, preserveStaging: true });
      if (norm.ok && norm.script) {
        script = norm.script;
        rememberSuggestedActions(norm.options?.length ? norm.options : extractLooseOptions(raw));
        recordStoryTurn({
          kind: 'shop',
          playerText: action === 'equip' ? `让${idolName}换上了「${item.name}」` : `在${loc.label}给${idolName}买下了「${item.name}」`,
          rawReply: raw,
        });
      }
    } catch (err) {
      showRetryBar({
        text: `服饰店回应生成失败：${err?.message || err}`,
        retry: () => triggerOutfitReactionScene({ action, idolName, item, firstWear }),
      });
    }
  }

  if (!script) {
    const fallbackLine = action === 'equip'
      ? `怎么样，制作人？这件「${item.name}」合身吗？`
      : (targetHere
        ? `诶、制作人把这件「${item.name}」买给我了吗？好开心，一会儿就想试试看！`
        : `在${loc.label}买下了准备送给${idolName}的「${item.name}」。`);
    const speaker = targetHere ? idolName : '旁白';
    script = `<beat speaker="${escapeXml(speaker)}" cue="talk" face="happy" look="camera" position="center" background="${escapeXml(bg)}" shot="medium"><display lang="zh">${escapeXml(fallbackLine)}</display></beat>`;
  }

  app.stop();
  app.elements.script.value = script;
  hud.show('story');
  app.compile({ silent: true });
  const preload = app.preloadPromise;
  preload?.then((ok) => {
    if (ok && app.preloadPromise === preload) return app.goTo(0, { autoplay: true });
    return undefined;
  }).catch(() => {});
  app.setChatStatus('');
}

function ownedOutfitsForIdol(idolName) {
  const wardrobe = state?.wardrobe || { owned: {} };
  return shopItemsFor(idolName, 'outfit')
    .filter((item) => Boolean(item.owned || wardrobe.owned?.[item.id]))
    .sort((a, b) => {
      const aStage = a.group === 'cstm' ? 0 : 1;
      const bStage = b.group === 'cstm' ? 0 : 1;
      if (aStage !== bStage) return aStage - bStage;
      return (b.price || 0) - (a.price || 0);
    });
}

function debutCostumeItemFor(entry) {
  if (!entry) return null;
  const plan = normalizeDebutPlan(entry.debutPlan);
  if (plan.costumeId) {
    const picked = shopItem(plan.costumeId);
    if (picked) return picked;
  }
  const wearingId = state?.wardrobe?.wearing?.[entry.name];
  if (wearingId) {
    const worn = shopItem(wearingId);
    if (worn) return worn;
  }
  return ownedOutfitsForIdol(entry.name)[0] || null;
}

function debutCostumeKeyFor(entry) {
  const item = debutCostumeItemFor(entry);
  const raw = String(item?.costume || activeCostumeFor(entry?.name) || 'Default').replace(/^outfit:/i, '').trim();
  return raw || 'Default';
}

function selectDebutCostume(idolId, itemId) {
  const item = shopItem(itemId);
  if (!item) return false;
  const res = setFirstLiveCostume(state, idolId, item);
  if (!res.ok) {
    app.setChatStatus(res.reason, 'error');
    return false;
  }
  state = writeFreeSandboxSave(res.state);
  renderHud();
  if (!$('freeQuestDialog').hidden) renderQuestModal();
  // 立即刷新 3D 舞台上该偶像的服装
  const entry = state.roster?.[idolId];
  if (entry) {
    const costumeKey = String(item.costume || 'Default').replace(/^outfit:/i, '').trim() || 'Default';
    app.defaultCostumes = { ...(app.defaultCostumes || {}), [entry.name]: costumeKey };
    const actor = app.director?.allEntries?.().find((x) => x?.name === entry.name || x?.idolId === idolId);
    if (actor?.present && typeof actor.player?.setCostume === 'function') {
      void actor.player.setCostume(costumeKey);
    }
  }
  app.setChatStatus(res.summary);
  return true;
}

function openFirstLiveModal(idolId) {
  const entry = state.roster?.[idolId];
  if (!entry) return;
  const spec = debutLiveLaunchSpec(idolId, debutCostumeKeyFor(entry));
  if (!spec) {
    settleFirstLive(idolId);
    return;
  }
  activeLiveIdolId = idolId;
  livePreload?.abort(); // the player takes over from here
  livePreload = null;
  // The Live renders its own stage: stop drawing the one behind it.
  app.stop();
  app.director?.stage?.pauseLoop?.();
  app.director?.allEntries?.().forEach((item) => item?.player?.pause?.());
  $('freeLiveFallback').hidden = true;
  $('freeLiveSkipBtn').hidden = false;
  $('freeLiveDialog').hidden = false;
  $('freeLiveFrame').src = spec.url;
  app.setChatStatus(`${entry.name}的初次公演《${spec.title}》`);
}

function closeFirstLiveModal() {
  activeLiveIdolId = '';
  if (document.fullscreenElement === $('freeLiveDialog')) void document.exitFullscreen?.().catch(() => {});
  $('freeLiveDialog').hidden = true;
  $('freeLiveFrame').src = 'about:blank';
  app.director?.allEntries?.().forEach((item) => {
    if (item?.present) item?.player?.resume?.();
  });
  app.director?.stage?.resumeLoop?.();
  app.director?.stage?.invalidate?.();
}

/** Live 播完（或跳过）：评估演出结果、发分档奖励、记进剧情记忆，弹出结算卡片并衔接演后后台剧情。 */
function settleFirstLive(idolId) {
  const before = state.roster?.[idolId];
  if (!before || before.firstLiveCleared) return;
  const coinsBefore = Number(state.coins) || 0;
  const title = signatureSongTitle(idolId);
  const plan = normalizeDebutPlan(before.debutPlan);
  const costumeItem = debutCostumeItemFor(before);
  const result = evaluateFirstLiveResult(before, {
    costumeItem,
    bondBonus: freeBondPerkValue(before, 'debut'),
  });
  const clockMinutes = clockAfterFirstLive(state, idolId);
  state = writeFreeSandboxSave(ensureBondBreakthroughQuests(
    markFirstLiveCleared({ ...state, clockMinutes }, idolId, { costumeItem, result }),
  ).state);
  recordStoryTurn({
    kind: 'live',
    playerText: `【初次公演】${before.name}《${title}》`,
    rawReply: `<beat speaker="narrator"><display lang="zh">（${escapeXml(before.name)}穿着${escapeXml(result.costumeName)}在初次公演的舞台上唱完了《${escapeXml(title)}》，评价：${escapeXml(result.rankLabel)}，现在回到了后台。）</display></beat>`,
  });
  const after = state.roster[idolId];
  const note = (after.song?.notes || []).at(-1)?.text || '';
  const coinGain = (Number(state.coins) || 0) - coinsBefore;
  const affGain = after.affection - before.affection;
  const bondGain = after.bond - before.bond;
  $('freeLiveResultCard').innerHTML = `
    <div class="sandbox-debut-result-head">
      <div>
        <small>FIRST LIVE RESULT · RANK ${escapeXml(result.rank)}</small>
        <h2>${escapeXml(after.name)} · 初次公演 ${escapeXml(result.rankLabel)}</h2>
        <p style="margin:4px 0 0;font-size:12px;opacity:.85;">${escapeXml(result.summary)}</p>
      </div>
      <div style="display:flex;align-items:center;gap:10px;">
        <span style="display:inline-flex;align-items:center;justify-content:center;width:46px;height:46px;border-radius:12px;font-weight:900;font-size:26px;background:linear-gradient(135deg,#ff7a18,#ffb347);color:#fff;box-shadow:0 4px 12px rgba(255,122,24,.35);">${escapeXml(result.rank)}</span>
        ${idolAvatarHtml(after.name, { size: 52 })}
      </div>
    </div>
    <div class="sandbox-debut-breakdown">
      <div><span>演出曲目</span><strong>${escapeXml(title)}</strong></div>
      <div><span>综合评分</span><strong>${result.score} pt（${escapeXml(result.rankLabel)}）</strong></div>
      <div><span>舞台演出服</span><strong>${escapeXml(result.costumeName)}${result.isStageCostume ? '（+120）' : ''}</strong></div>
      <div><span>舞台亮点</span><strong>${escapeXml(result.bestLabel)}（三维合计 ${result.statTotal}）</strong></div>
      ${plan.stage === 'booked' ? `<div><span>场次</span><strong>${escapeXml(debutDateLabel(plan))}</strong></div>
      <div><span>公演主题</span><strong>${escapeXml(debutTheme(plan.theme)?.label || '')}</strong></div>` : ''}
      <div><span>彩排加成</span><strong>${result.rehearsed ? '已彩排（+120）' : '未彩排'}</strong></div>
      <div><span>好感 / 羁绊</span><strong>${before.affection}→${after.affection} ｜ ${before.bond}→${after.bond}</strong></div>
    </div>
    <div class="sandbox-debut-rewards"><span>初星币 +${coinGain}</span><span>好感 +${affGain}</span><span>羁绊 +${bondGain}</span></div>
    ${note ? `<div class="sandbox-debut-trust-up">她对这首歌的理解：${escapeXml(note)}</div>` : ''}
    <div style="display:flex;gap:8px;margin-top:12px;">
      <button type="button" class="sandbox-debut-result-btn" data-live-after="story" style="flex:1;">🎬 进入演后后台剧情</button>
      <button type="button" class="sandbox-debut-result-btn" data-live-after="skip" style="background:rgba(255,255,255,.14);color:inherit;flex:0 0 auto;padding:0 14px;">先收下</button>
    </div>
  `;
  $('freeLiveResultCard').querySelector('[data-live-after="story"]').addEventListener('click', () => {
    $('freeLiveResult').hidden = true;
    void runSongScene(idolId, 'debut_after', { debutResult: result });
  });
  $('freeLiveResultCard').querySelector('[data-live-after="skip"]').addEventListener('click', () => {
    $('freeLiveResult').hidden = true;
  });
  $('freeLiveResult').hidden = false;
  app.setChatStatus(`${after.name}的初次公演：${result.rankLabel}（${result.rank} · ${result.score} pt）！`);
  renderHud();
}

function finishFirstLive() {
  const id = activeLiveIdolId;
  closeFirstLiveModal();
  if (id) settleFirstLive(id);
}

async function runConfessionScene(idolId, { outcomeOverride = null, reasonOverride = '' } = {}) {
  let outcome = outcomeOverride;
  let reason = reasonOverride;
  if (!outcome) {
    const res = attemptConfession(state, idolId);
    if (!res.ok) {
      app.setChatStatus(res.reason, 'error');
      return;
    }
    outcome = res.outcome;
    reason = res.reason;
    state = writeFreeSandboxSave(res.state);
    renderHud();
  }
  const entry = state.roster[idolId];
  if (!entry) return;
  const loc = getSandboxLocation(state.currentLocationId);
  const bg = locationBackgroundNow(loc.id);
  const settings = collectChatSettings();
  const transport = chatTransport(settings);
  const playConfession = (confessionScript) => {
    app.stop();
    app.elements.script.value = confessionScript;
    hud.show('story');
    app.compile({ silent: true });
    app.preloadPromise?.then((ok) => ok && app.goTo(0, { autoplay: true })).catch(() => {});
    app.setChatStatus(reason);
  };
  const fallbackConfession = () => {
    const line = outcome === 'accepted'
      ? `……制作人，这句话我其实也等了好久。以后也请一直陪在我身边。`
      : `诶、突然说这个太犯规了啦……我很开心，不过请再多给我一点相处的时间吧。`;
    return `<beat speaker="${escapeXml(entry.name)}" cue="talk" face="shy" look="camera" position="center" background="${escapeXml(bg)}" shot="close" camera-motion="push_in_slow"><display lang="zh">${escapeXml(line)}</display></beat>`;
  };

  if (transport.ready) {
    await worldbookReady;
    clearRetryBar();
    app.setChatStatus(`正在演出告白剧情…`, 'busy');
    try {
      const prompt = buildConfessionScenePrompt({
        entry,
        outcome,
        background: bg,
        placeLabel: loc.label,
        clockText: formatFreeClock(state.clockMinutes),
      });
      const reply = await localBridge.send(prompt, { useHistory: false, timeoutMs: 0, maxTokens: 4000 });
      const raw = reply?.rawText || reply?.text || '';
      const norm = normalizeChatReply(stripWorldDelta(raw).replace(/<options\b[^>]*>[\s\S]*?<\/options>/gi, ''), { background: bg, preserveStaging: true });
      if (norm.ok && norm.script) {
        rememberSuggestedActions(norm.options?.length ? norm.options : extractLooseOptions(raw));
        recordStoryTurn({ kind: 'confession', playerText: `向${entry.name}告白`, rawReply: raw });
        playConfession(norm.script);
        return;
      }
      showRetryBar({
        text: '告白剧情格式异常，可以重试或看简短版。',
        retry: () => runConfessionScene(idolId, { outcomeOverride: outcome, reasonOverride: reason }),
        fallback: () => playConfession(fallbackConfession()),
      });
      app.setChatStatus('告白剧情格式异常，可点击下方重试。', 'error');
      return;
    } catch (err) {
      const msg = String(err?.message || err);
      app.setChatStatus(`告白演出生成失败：${msg}`, 'error');
      showRetryBar({
        text: `告白剧情生成失败：${msg}`,
        retry: () => runConfessionScene(idolId, { outcomeOverride: outcome, reasonOverride: reason }),
        fallback: () => playConfession(fallbackConfession()),
      });
      return;
    }
  }
  playConfession(fallbackConfession());
}

async function runCohabitationProposalScene(idolId, { alreadyStarted = false } = {}) {
  if (!alreadyStarted) {
    const started = startCohabitationQuest(state, idolId);
    if (!started.ok) return;
    state = writeFreeSandboxSave(started.state);
    renderHud();
  }

  const entry = state.roster?.[idolId];
  if (!entry) return;
  const loc = getSandboxLocation(state.currentLocationId);
  const bg = locationBackgroundNow(loc.id);
  const settings = collectChatSettings();
  const transport = chatTransport(settings);
  let script = '';

  if (transport.ready) {
    await worldbookReady;
    clearRetryBar();
    app.setChatStatus(`正在和${entry.name}商量同居…`, 'busy');
    const prompt = [
      '[HATSU_OUTPUT_MODE:BEAT_CHAT]',
      buildFreeSandboxContext(state, { l1Resolver: resolveRealL1 }),
      '',
      `【商量同居演出】制作人刚刚鼓起勇气向恋人 ${entry.name} 提出“要不要搬到制作人公寓一起住（同居）”的提议。`,
      `她内心其实既害羞又满怀期待，同意一起开始筹备同居生活，并自然聊起接下来要一起去「商店街」挑选成对的日用品（漱口杯、拖鞋、抱枕）以及在校园里保密的小约定。`,
      beatStageHint(),
      `【强格式约束】严禁输出普通小说段落！必须全部由 4 到 6 个 <beat ...>...</beat> 标签组成，background 固定为 "${bg}"，关键心动处可用 shot="close" 与 camera-motion="push_in_slow"。偶像说话时 speaker 必须写「${entry.name}」，且同时写 <display lang="zh">中文台词</display><tts lang="ja">日语台词</tts>。`,
      `格式样例：<beat speaker="${entry.name}" cue="talk" face="shy" look="camera" position="center" background="${bg}" shot="close" camera-motion="push_in_slow"><display lang="zh">诶……一起住吗？突然这么认真地说，心跳都要加快了啦……好呀，那我们先去商店街挑一对杯子吧。</display><tts lang="ja">えっ……一緒に住むんですか？急にそんな真剣に言われたら、ドキドキしちゃいますよ……いいですよ、まずは商店街でお揃いのマグカップでも選びに行きましょうか。</tts></beat>`,
      '本次为商量同居的现场演出，time_cost_mins 填 10 即可。',
      suggestedActionPrompt(),
    ].join('\n');

    try {
      const reply = await localBridge.send(prompt, { useHistory: false, timeoutMs: 0, maxTokens: 4000 });
      const raw = reply?.rawText || reply?.text || '';
      const parsed = parseWorldDelta(raw);
      if (parsed.ok && parsed.delta) {
        state = applyWorldDelta(state, parsed.delta, { defaultMinutes: 10 });
        state = pinPresentActors(state, state.currentLocationId, { l1Resolver: resolveRealL1 });
        state = writeFreeSandboxSave(state);
        renderHud();
      }
      const clean = stripWorldDelta(raw).replace(/<options\b[^>]*>[\s\S]*?<\/options>/gi, '');
      const norm = normalizeChatReply(clean, { background: bg, preserveStaging: true });
      if (norm.ok && norm.script) {
        script = norm.script;
        rememberSuggestedActions(norm.options?.length ? norm.options : extractLooseOptions(raw));
        recordStoryTurn({ kind: 'cohabit', playerText: `向${entry.name}提出同居并商量筹备`, rawReply: raw });
      }
    } catch (err) {
      showRetryBar({
        text: `商量同居剧情生成失败：${err?.message || err}`,
        retry: () => runCohabitationProposalScene(idolId, { alreadyStarted: true }),
      });
    }
  }

  if (!script) {
    script = `<beat speaker="${escapeXml(entry.name)}" cue="talk" face="shy" look="camera" position="center" background="${escapeXml(bg)}" shot="close" camera-motion="push_in_slow"><display lang="zh">……一起住吗？那我们先去商店街挑一对日用品吧，可不能在学校里被大家发现哦。</display></beat>`;
  }

  app.stop();
  app.elements.script.value = script;
  hud.show('story');
  app.compile({ silent: true });
  const preload = app.preloadPromise;
  preload?.then((ok) => {
    if (ok && app.preloadPromise === preload) return app.goTo(0, { autoplay: true });
    return undefined;
  }).catch(() => {});
  app.setChatStatus(`已开启「${started.quest.title}」，可以带她一起去商店街挑日用品！`);
}

async function triggerCohabitationMorningScene(cohabitingEntries, fallbackNote) {
  const morningSettings = collectChatSettingsFor('cohabMorning');
  if (!chatTransport(morningSettings).ready || !cohabitingEntries?.length) {
    presentLocationScene(fallbackNote);
    return;
  }
  const loc = getSandboxLocation(state.currentLocationId);
  const bg = locationBackgroundNow(loc.id);
  const names = cohabitingEntries.map((e) => e.name).join('、');
  const lead = cohabitingEntries[0];
  await worldbookReady;
  app.setChatStatus(`正在展开与${names}同居的清晨日常…`, 'busy');
  const prompt = [
    '[HATSU_OUTPUT_MODE:BEAT_CHAT]',
    buildFreeSandboxContext(state, { l1Resolver: resolveRealL1 }),
    '',
    `【同居清晨演出】第 ${state.day} 日上午 08:00，制作人在「${loc.label}」醒来，同居恋人 ${names} 也在公寓里准备开始新的一天。请演出温馨自然的同居早安互动（如叫醒、做早饭、提醒出门去学园等），最后把话头留给制作人。`,
    beatStageHint(),
    `【强格式约束】严禁输出普通小说段落！必须全部由 3 到 5 个 <beat ...>...</beat> 标签组成，background 固定为 "${bg}"。偶像说话时 speaker 必须写偶像全名，且同时写 <display lang="zh">中文台词</display><tts lang="ja">日语台词</tts>。`,
    `格式样例：<beat speaker="${lead.name}" cue="talk" face="happy" look="camera" position="center" background="${bg}" shot="medium"><display lang="zh">早安，制作人。早饭刚热好，今天也一起去学园吧。</display><tts lang="ja">おはようございます、プロデューサー。朝ごはん温まったので、今日も一緒に学園へ行きましょう。</tts></beat>`,
    '本次为清晨醒来开场，time_cost_mins 填 0 即可。若剧情里已经约好一起出门上学，请在 <world_delta> 的 companion_join 中写入对应偶像名。',
    suggestedActionPrompt(),
  ].join('\n');
  try {
    clearRetryBar();
    const reply = await localBridge.send(prompt, { settings: morningSettings, useHistory: false, timeoutMs: 0, maxTokens: 4000 });
    const raw = reply?.rawText || reply?.text || '';
    const parsed = parseWorldDelta(raw);
    if (parsed.ok && parsed.delta) {
      state = applyWorldDelta(state, { ...parsed.delta, move_with: null, move_intent: null }, { defaultMinutes: 0 });
    }
    state = pinPresentActors(state, state.currentLocationId, { l1Resolver: resolveRealL1 });
    state = writeFreeSandboxSave(state);
    renderHud();
    const clean = stripWorldDelta(raw).replace(/<options\b[^>]*>[\s\S]*?<\/options>/gi, '');
    const norm = normalizeChatReply(clean, { background: bg, preserveStaging: true });
    if (norm.ok && norm.script) {
      rememberSuggestedActions(norm.options?.length ? norm.options : extractLooseOptions(raw));
      recordStoryTurn({ kind: 'cohabit_morning', playerText: `第${state.day}日清晨在公寓醒来`, rawReply: raw });
      app.stop();
      app.elements.script.value = norm.script;
      hud.show('story');
      app.compile({ silent: true });
      const preload = app.preloadPromise;
      preload?.then((ok) => ok && app.preloadPromise === preload && app.goTo(0, { autoplay: true })).catch(() => {});
      app.setChatStatus('');
      return;
    }
    showRetryBar({
      text: '同居清晨剧情格式异常，可以重试或直接进入场景。',
      retry: () => triggerCohabitationMorningScene(cohabitingEntries, fallbackNote),
      fallback: () => { presentLocationScene(fallbackNote); app.setChatStatus(''); },
    });
    app.setChatStatus('同居清晨剧情格式异常，可点击下方重试。', 'error');
    return;
  } catch (err) {
    const msg = String(err?.message || err);
    app.setChatStatus(`同居清晨剧情生成失败：${msg}`, 'error');
    showRetryBar({
      text: `同居清晨剧情生成失败：${msg}`,
      retry: () => triggerCohabitationMorningScene(cohabitingEntries, fallbackNote),
      fallback: () => { presentLocationScene(fallbackNote); app.setChatStatus(''); },
    });
    return;
  }
}

function renderQuestActionBar(presentIdolIds) {
  const bar = $('freeQuestActionBar');
  bar.replaceChildren();
  const ready = readyQuestStepsHere(state, { presentIdolIds });
  for (const { quest, step, earlyResolve, targetStepIndex } of ready) {
    if (quest.type === 'bond') {
      bar.append(bondInviteCard(quest));
      continue;
    }
    const card = document.createElement('div');
    card.className = 'free-quest-hook-card';
    const typeLabel = earlyResolve
      ? '提前交付'
      : (quest.type === 'bond' ? '羁绊突破' : quest.type === 'scout' ? '担当劝诱' : '任务触发');
    const heading = String(quest.title || '').startsWith(typeLabel) ? quest.title : `${typeLabel} · ${quest.title}`;
    card.innerHTML = `
      <strong>${escapeXml(heading)}</strong>
      <div>${escapeXml(earlyResolve ? `正好遇到了当事人，可直接：${step.summary}` : step.summary)}</div>
    `;
    const choices = Array.isArray(step.choicePivot) && step.choicePivot.length ? step.choicePivot : ['推进任务剧情'];
    for (const option of choices) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = `▸ ${option}`;
      btn.addEventListener('click', () => void runQuestStepScene(quest, step, option, { targetStepIndex }));
      card.append(btn);
    }
    bar.append(card);
  }
  for (const id of presentIdolIds) {
    const entry = state.roster?.[id];
    const status = entry?.isProduced ? freeSongStatus(entry) : null;
    if (!status || !(status.step in SONG_STEP_BUTTON)) continue;
    bar.append(songActionCard(entry, status));
  }
  for (const entry of Object.values(state.roster || {})) {
    const card = entry.isProduced && !entry.firstLiveCleared ? debutActionCard(entry, presentIdolIds) : null;
    if (card) bar.append(card);
  }
}

// ---------- 初次公演的筹备（sandbox-free-debut.js） ----------

const DEBUT_CALENDAR = '公演日程';
const debutReminded = new Set();

/** 公演前一天、当天早上、集合时间各提醒一次（手机横幅）。 */
function remindFirstLives() {
  if (!state || !$('freeStart')?.hidden) return;
  for (const entry of Object.values(state.roster || {})) {
    const item = debutReminder(entry, { day: state.day, clockMinutes: state.clockMinutes, locationId: state.currentLocationId });
    if (!item || debutReminded.has(item.key)) continue;
    debutReminded.add(item.key);
    freePhoneNotifier?.notify({ idol: DEBUT_CALENDAR, app: '日程', text: item.text, time: formatFreeClock(state.clockMinutes).replace(/^\S+\s/, '') });
  }
}

/** 今天还没演的公演（睡觉前确认用）。 */
function firstLivesLeftToday() {
  return Object.values(state.roster || {}).filter((entry) => {
    const { step, plan } = firstLivePlanStatus(state, entry.idolId);
    return plan.stage === 'booked' && plan.day === state.day && ['rehearse', 'wait', 'show'].includes(step);
  });
}

/** 走到了能办事的地方：在「此处行动」里给一张卡片。 */
function debutActionCard(entry, presentIds) {
  const status = firstLivePlanStatus(state, entry.idolId, { presentIdolIds: presentIds });
  const here = state.currentLocationId;
  const spot = {
    apply: here === DEBUT_APPLY_LOCATION && ['▸ 向亚纱里老师递交申请', () => openQuests('main')],
    book: DEBUT_HALL_LOCATIONS.includes(here) && ['▸ 选日期和场次', () => openQuests('main')],
    rehearse: canRehearseFirstLive(state, entry.idolId, { presentIdolIds: presentIds }).ok && ['▸ 和她彩排一次', () => void rehearseFirstLive(entry.idolId)],
    show: status.canPerform && ['▸ 送她登台', () => void startDebutStage(entry.idolId)],
  }[status.step] || (status.canWait && [`▸ 等到 ${debutClock(status.slot.start - DEBUT_GATHER_MINUTES)} 集合`, () => waitForFirstLive(entry.idolId)]);
  if (!spot) return null;
  const card = document.createElement('div');
  card.className = 'free-quest-hook-card is-song';
  card.dataset.debut = '';
  card.innerHTML = `
    <small>FIRST LIVE</small>
    <strong>${escapeXml(entry.name)} · 初次公演</strong>
    <div>${escapeXml(status.label)}</div>
  `;
  if (status.canPerform) {
    const owned = ownedOutfitsForIdol(entry.name);
    const currentItem = debutCostumeItemFor(entry);
    const picker = document.createElement('div');
    picker.style.cssText = 'display:flex;gap:6px;align-items:center;margin:6px 0;';
    const select = document.createElement('select');
    select.style.cssText = 'flex:1;min-width:0;padding:4px 6px;border-radius:8px;border:1px solid rgba(255,255,255,.22);background:rgba(15,18,28,.75);color:#fff;font-size:12px;';
    for (const item of owned) {
      const opt = document.createElement('option');
      opt.value = item.id;
      opt.textContent = `${item.group === 'cstm' ? '★ 演出服 · ' : ''}${item.name}`;
      if (currentItem && item.id === currentItem.id) opt.selected = true;
      select.append(opt);
    }
    select.addEventListener('change', () => { selectDebutCostume(entry.idolId, select.value); });
    const shopBtn = document.createElement('button');
    shopBtn.type = 'button';
    shopBtn.textContent = '🛍️ 买演出服';
    shopBtn.style.cssText = 'flex:0 0 auto;padding:4px 8px;font-size:11px;margin:0;';
    shopBtn.addEventListener('click', () => openClothingShop({ mode: 'shop', idolName: entry.name, groupFilter: 'cstm' }));
    picker.append(select, shopBtn);
    card.append(picker);
  }
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = sceneWriting() ? '正在准备…' : spot[0];
  btn.disabled = sceneWriting();
  btn.addEventListener('click', spot[1]);
  card.append(btn);
  return card;
}

function submitDebutApplication(idolId, themeId) {
  if (sceneWriting()) {
    app.setChatStatus('另一段剧情还在准备，稍等一下再点。');
    return;
  }
  const res = applyForFirstLive(state, idolId, themeId);
  if (!res.ok) {
    app.setChatStatus(res.reason, 'error');
    return;
  }
  state = writeFreeSandboxSave(res.state);
  const entry = state.roster[idolId];
  const theme = debutTheme(themeId);
  const script = debutApplicationScript({ idolName: entry.name, theme, background: locationBackgroundNow(), venueFee: DEBUT_VENUE_FEE });
  recordStoryTurn({ kind: 'debut_apply', playerText: `【公演申请】向亚纱里老师递交${entry.name}的初次公演申请`, rawReply: script });
  $('freeQuestDialog').hidden = true;
  renderHud();
  void playScript(script, { autoplay: true });
  app.setChatStatus(`${entry.short}的公演申请批准了。下一步：去大堂订档期。`);
}

function submitDebutBooking(idolId, choice) {
  const res = bookFirstLive(state, idolId, choice);
  if (!res.ok) {
    app.setChatStatus(res.reason, 'error');
    return res.reason;
  }
  state = writeFreeSandboxSave(res.state);
  app.setChatStatus(res.summary);
  renderHud();
  renderQuestModal();
  return '';
}

function waitForFirstLive(idolId) {
  const status = firstLivePlanStatus(state, idolId, { presentIdolIds: [idolId] });
  if (!status.canWait) return;
  // She arrives while the producer waits; pin her so a long chat backstage does not send her away.
  const later = { ...state, clockMinutes: Math.max(state.clockMinutes, status.slot.start - DEBUT_GATHER_MINUTES) };
  state = writeFreeSandboxSave(pinPresentActors(later, later.currentLocationId, { l1Resolver: resolveRealL1 }));
  app.setChatStatus(`在候场室等到了 ${debutClock(status.slot.start - DEBUT_GATHER_MINUTES)}，可以登台了。`);
  renderHud();
  if (!$('freeQuestDialog').hidden) renderQuestModal();
}

async function rehearseFirstLive(idolId) {
  const presentIds = peopleAtFreeLocation(state, state.currentLocationId, { l1Resolver: resolveRealL1 }).map((p) => p.idolId);
  const check = canRehearseFirstLive(state, idolId, { presentIdolIds: presentIds });
  if (!check.ok) {
    app.setChatStatus(check.reason, 'error');
    return;
  }
  $('freeQuestDialog').hidden = true;
  await runSongScene(idolId, 'rehearsal');
}

const DEBUT_STEPS = [['apply', '申请'], ['book', '订档期'], ['costume', '定演出服'], ['rehearse', '彩排'], ['show', '公演']];
const DEBUT_STEP_ORDER = { apply: 0, book: 1, missed: 1, rehearse: 3, wait: 4, show: 4 };

/** 主线任务里「初次公演」的面板。登台门槛还没到就不显示。 */
function debutPanel(entry, presentIds) {
  const status = firstLivePlanStatus(state, entry.idolId, { presentIdolIds: presentIds });
  const { step, plan, theme } = status;
  if (step === 'none' || step === 'cleared') return null;
  const here = state.currentLocationId;
  const present = presentIds.includes(entry.idolId);
  const order = (step === 'rehearse' && !plan.costumeId) ? 2 : (DEBUT_STEP_ORDER[step] ?? 0);
  const currentCostume = debutCostumeItemFor(entry);
  const costumeText = plan.costumeId
    ? `演出服：${plan.costumeName || currentCostume?.name || '已选定'}`
    : '演出服：尚未定下（建议购买专属演出服）';
  const panel = document.createElement('section');
  panel.className = 'free-main-block is-debut';
  panel.innerHTML = `
    <h4>🎤 初次公演</h4>
    <ol class="free-song-steps">${DEBUT_STEPS.map(([, label], i) => `<li class="${i < order ? 'is-done' : i === order ? 'is-current' : ''}">${label}</li>`).join('')}</ol>
    <p class="free-song-next"><b>${step === 'wait' ? '等待' : '下一步'}</b>${escapeXml(status.label)}</p>
    ${theme ? `<p class="free-song-demo">主题：${escapeXml(theme.label)}${plan.stage === 'booked' ? ` ｜ ${escapeXml(debutDateLabel(plan))} ｜ ${escapeXml(costumeText)}` : ''}</p>` : ''}
    <div class="free-song-action"></div>
  `;
  const action = panel.querySelector('.free-song-action');
  if (plan.stage === 'booked') {
    const owned = ownedOutfitsForIdol(entry.name);
    const stageOwned = owned.filter((i) => i.group === 'cstm');
    const costumeBox = document.createElement('div');
    costumeBox.className = 'free-song-demo-form';
    costumeBox.style.marginBottom = '8px';
    const label = document.createElement('label');
    label.textContent = step === 'show' ? '后台选演出服' : '初公演演出服';
    const select = document.createElement('select');
    for (const item of owned) {
      const opt = document.createElement('option');
      opt.value = item.id;
      opt.textContent = `${item.group === 'cstm' ? '★ 演出服 · ' : ''}${item.name}`;
      if (currentCostume && item.id === currentCostume.id) opt.selected = true;
      select.append(opt);
    }
    label.append(select);
    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.className = 'free-top-btn';
    confirmBtn.textContent = plan.costumeId ? '更换演出服' : '定为演出服';
    confirmBtn.addEventListener('click', () => { selectDebutCostume(entry.idolId, select.value); });
    const shopBtn = document.createElement('button');
    shopBtn.type = 'button';
    shopBtn.className = 'free-top-btn';
    shopBtn.textContent = stageOwned.length ? '🛍️ 买更多演出服' : '🛍️ 去买专属演出服';
    shopBtn.addEventListener('click', () => {
      openClothingShop({ mode: 'shop', idolName: entry.name, groupFilter: 'cstm' });
    });
    costumeBox.append(label, confirmBtn, shopBtn);
    action.append(costumeBox);
  }
  const hint = (textValue) => {
    const small = document.createElement('small');
    small.textContent = textValue;
    action.append(small);
  };
  const button = (label, onClick, { accent = true, disabled = false } = {}) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `free-top-btn${accent ? ' is-accent' : ''}`;
    btn.textContent = label;
    btn.disabled = disabled;
    btn.addEventListener('click', onClick);
    action.append(btn);
    return btn;
  };
  const go = (locationId, label) => button(label, () => {
    $('freeQuestDialog').hidden = true;
    moveToLocation(locationId);
  });
  const bookingForm = (parent, fee) => {
    const taken = takenFirstLiveSlots(state, entry.idolId);
    const form = document.createElement('div');
    form.className = 'free-song-demo-form';
    form.innerHTML = `
      <label>日期<select data-debut="day">${debutBookingDays(state.day).map((d) => `<option value="${d}">第 ${d} 日 · ${escapeXml(weekdayForDay(d).label)}（${d - state.day} 天后）</option>`).join('')}</select></label>
      <label>场次<select data-debut="slot"></select></label>
    `;
    const daySelect = form.querySelector('[data-debut="day"]');
    const slotSelect = form.querySelector('[data-debut="slot"]');
    const fillSlots = () => {
      slotSelect.innerHTML = DEBUT_SLOTS.map((item) => {
        const full = taken.has(`${daySelect.value}:${item.id}`);
        return `<option value="${item.id}"${full ? ' disabled' : ''}>${item.label} ${debutClock(item.start)} 开演${full ? '（另一位担当已订）' : ''}</option>`;
      }).join('');
      const free = [...slotSelect.options].find((option) => !option.disabled);
      if (free) slotSelect.value = free.value;
    };
    daySelect.addEventListener('change', fillSlots);
    fillSlots();
    const coins = Number(state.coins) || 0;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'free-top-btn is-accent';
    btn.textContent = coins < fee ? `初星币不足（需要 ${fee}，现在有 ${coins}）` : `${fee === DEBUT_VENUE_FEE ? '订下这一场' : '改到这一场'}（${fee} 币）`;
    btn.disabled = coins < fee;
    btn.addEventListener('click', () => submitDebutBooking(entry.idolId, { day: Number(daySelect.value), slot: slotSelect.value }));
    parent.append(form, btn);
  };
  const rebookDetails = () => {
    const box = document.createElement('details');
    box.className = 'free-song-notes-box';
    box.innerHTML = `<summary>改期（${DEBUT_REBOOK_FEE} 币）</summary><div class="free-song-action"></div>`;
    bookingForm(box.querySelector('.free-song-action'), DEBUT_REBOOK_FEE);
    panel.append(box);
  };

  if (step === 'apply') {
    if (here !== DEBUT_APPLY_LOCATION) go(DEBUT_APPLY_LOCATION, '📍 去制作人科教室');
    else {
      hint('这次公演，你最想做到什么？选一个主题写进申请书，之后的彩排和登台前剧情都会用到。');
      for (const item of DEBUT_THEMES) button(item.label, () => submitDebutApplication(entry.idolId, item.id), { disabled: sceneWriting() });
    }
  } else if (step === 'book') {
    if (!DEBUT_HALL_LOCATIONS.includes(here)) {
      go('hall_exterior', '📍 去大堂');
      hint(`场地费 ${DEBUT_VENUE_FEE} 币，可以订 2～5 天后的午场或夜场。`);
    } else bookingForm(action, DEBUT_VENUE_FEE);
  } else if (step === 'missed') {
    hint('改期打个电话就行，不用再跑一趟。彩排过的不用重来。');
    bookingForm(action, DEBUT_REBOOK_FEE);
  } else if (step === 'rehearse') {
    if (!DEBUT_REHEARSAL_LOCATIONS.includes(here)) go('hall_offstage', '📍 去大堂后台彩排');
    else if (!present) action.append(relocateButton(entry, '📍 约她来这里'));
    else {
      const check = canRehearseFirstLive(state, entry.idolId, { presentIdolIds: presentIds });
      button(check.ok ? `和她彩排一次（${DEBUT_REHEARSAL_COST.minutes} 分钟 · 体力 -${DEBUT_REHEARSAL_COST.energy}）` : check.reason, () => void rehearseFirstLive(entry.idolId), { disabled: !check.ok || sceneWriting() });
    }
    if (status.canWait) button(`不彩排，等到 ${debutClock(status.slot.start - DEBUT_GATHER_MINUTES)}`, () => waitForFirstLive(entry.idolId), { accent: false });
    hint('不彩排也能照常公演，只是登台前的剧情会不一样。');
    rebookDetails();
  } else if (step === 'wait') {
    if (status.canWait) button(`等到 ${debutClock(status.slot.start - DEBUT_GATHER_MINUTES)}`, () => waitForFirstLive(entry.idolId));
    else if (status.today) go('hall_waiting', '📍 去候场室');
    rebookDetails();
  } else if (step === 'show') {
    if (status.canPerform) {
      button('送她登台', () => {
        $('freeQuestDialog').hidden = true;
        void startDebutStage(entry.idolId);
      }, { disabled: sceneWriting() });
    } else if (DEBUT_STAGE_LOCATIONS.includes(here)) {
      action.append(relocateButton(entry, '📍 叫她过来'));
    } else go('hall_waiting', '📍 去候场室');
  }
  return panel;
}

// ---------- 主打歌（sandbox-free-song.js） ----------

const lyricsCache = new Map();

/** 读本机的 lyrics/<代号>.txt；没有文件返回 null。 */
async function loadLyrics(idolId) {
  if (!lyricsCache.has(idolId)) {
    lyricsCache.set(idolId, fetch(`./lyrics/${encodeURIComponent(idolId)}.txt`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.text() : ''))
      .then((source) => parseLyrics(source))
      .catch(() => null));
  }
  return lyricsCache.get(idolId);
}

const SONG_KIND_FOR_STEP = { give_lyrics: 'lyrics', listen_demo: 'demo', milestone: 'milestone' };
const SONG_STEP_BUTTON = { give_lyrics: '▸ 把歌词交给她', listen_demo: '▸ 一起试听 Demo', milestone: '▸ 观看练习剧情' };

function songProgress(status) {
  return `《${status.title}》 · 第 ${SONG_STEP_ORDER[status.step] + 1} 步，共 ${SONG_STEPS.length} 步`;
}

function nextSongAction(present) {
  for (const { entry } of present) {
    if (!entry.isProduced || entry.firstLiveCleared) continue;
    const status = freeSongStatus(entry);
    const detail = songProgress(status);
    const main = () => openQuests('main');
    if (status.step === 'make_demo') {
      return { title: '给' + entry.short + '的歌选编曲', detail, action: '选择编曲', run: main };
    }
    if (status.step === 'practice') {
      const here = SONG_PRACTICE_LOCATIONS.includes(state.currentLocationId);
      return {
        title: '和' + entry.short + '练习主打歌', detail: detail + ' · ' + status.song.mastery + '%',
        action: here ? '查看练习' : '去练习室', run: here ? () => hud.open('freeActions') : openMap,
      };
    }
    if (status.step === 'ready') {
      return { title: '筹备' + entry.short + '的初次公演', detail, action: '查看条件', run: main };
    }
  }
  return null;
}

function songActionCard(entry, status) {
  const card = document.createElement('div');
  card.className = 'free-quest-hook-card is-song';
  const [title, action] = {
    give_lyrics: [`把歌词交给${entry.short}`, '递给她'],
    listen_demo: [`和${entry.short}一起试听`, '试听 Demo'],
    milestone: [`看看${entry.short}的练习成果`, '观看练习剧情'],
  }[status.step];
  card.dataset.song = title;
  card.dataset.detail = songProgress(status);
  card.dataset.action = action;
  card.innerHTML = `
    <small>SIGNATURE SONG</small>
    <strong>${escapeXml(entry.name)} · 《${escapeXml(status.title)}》</strong>
    <div>${escapeXml(status.label)}</div>
  `;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = sceneWriting() ? '正在准备…' : SONG_STEP_BUTTON[status.step];
  btn.disabled = sceneWriting();
  btn.addEventListener('click', () => void runSongScene(entry.idolId, SONG_KIND_FOR_STEP[status.step], { milestone: status.milestone }));
  card.append(btn);
  return card;
}

function practiceSongHere(idolId, presentIdolIds) {
  if (sceneWriting()) return;
  const res = practiceSignatureSong(state, idolId, { presentIdolIds });
  if (!res.ok) {
    app.setChatStatus(res.reason, 'error');
    return;
  }
  state = writeFreeSandboxSave(pinPresentActors(res.state, res.state.currentLocationId, { l1Resolver: resolveRealL1 }));
  app.setChatStatus(res.summary);
  renderHud();
  if (!chatTransport(collectChatSettings()).ready && !res.milestone) {
    if (!$('freeQuestDialog').hidden) renderQuestModal();
    return;
  }
  // 练一次接一段短剧情；刚好练到 34 / 67 / 100% 就直接演那一段练习剧情。
  $('freeQuestDialog').hidden = true;
  if (res.milestone) void runSongScene(idolId, 'milestone', { milestone: res.milestone, summary: res.summary });
  else void runSongScene(idolId, 'practice', { summary: res.summary });
}

function fallbackSongScript(entry, kind, bg, { debutResult = null } = {}) {
  const title = signatureSongTitle(entry.idolId);
  const rankLabel = debutResult?.rankLabel || '顺利完成';
  const lines = {
    lyrics: [['旁白', `（制作人把《${title}》的歌词交给了${entry.short}。）`], [entry.name, '……这就是我的歌吗。我想再多读几遍。']],
    demo: [['旁白', `（两人一起听完了《${title}》的 Demo。）`], [entry.name, '……嗯，就用这一版。我想快点唱唱看。']],
    milestone: [['旁白', `（《${title}》的练习又往前走了一步。）`], [entry.name, '刚才那一段，好像终于抓到感觉了。']],
    rehearsal: [['旁白', `（空无一人的大堂舞台后台，两人把《${title}》从头到尾走了一遍。）`], [entry.name, '……原来站上舞台的感觉是这样的。当天，我们在候场室见。']],
    debut: [['旁白', `（初次公演的后台。马上就要唱《${title}》了。）`], [entry.name, '……我去了。好好看着我哦。']],
    debut_after: [
      ['旁白', `（演出落幕，欢呼声仍在大堂里回荡。刚走下舞台的${entry.short}微微喘着气回到了后台——初次公演结果：${rankLabel}！）`],
      [entry.name, `制作人……！我唱完了！站在舞台上听见大家声音的那一刻，我真的觉得走到这里太好了。接下来，也要一起去更大的舞台哦！`],
    ],
  }[kind] || [];
  return lines.map(([speaker, line]) => `<beat speaker="${escapeXml(speaker === '旁白' ? 'narrator' : speaker)}" cue="talk" look="camera" background="${escapeXml(bg)}" shot="medium"><display lang="zh">${escapeXml(line)}</display></beat>`).join('\n');
}

/**
 * 主打歌的一段剧情。kind：lyrics / demo / milestone / rehearsal（公演前彩排） / debut / debut_after（演后后台）。
 * 写成了才算这一步完成（debut 只记下她的理解，登台结算在 3D Live 之后，见 settleFirstLive）。
 * @returns {Promise<boolean>} 剧情有没有开始播放
 */
async function runSongScene(idolId, kind, { milestone = null, summary = '', debutResult = null } = {}) {
  if (sceneWriting()) {
    app.setChatStatus('另一段剧情还在准备，稍等一下再点。');
    return false;
  }
  const entry = state.roster?.[idolId];
  if (!entry?.isProduced) return false;
  const debut = kind === 'debut';
  const debutAfter = kind === 'debut_after';
  // A practice session is already settled when its scene starts; the other kinds only count once written.
  const practice = kind === 'practice';
  const rehearsal = kind === 'rehearsal';
  const failNote = practice ? '练习进度已经算了，不受影响。' : debutAfter ? '演出结果已经结算完成，可以重试演后剧情。' : '这一步还没算完成，可以再点一次。';
  const token = sceneToken;
  const loc = (debut || debutAfter) ? getSandboxLocation('hall_offstage') : getSandboxLocation(state.currentLocationId);
  const bg = (debut || debutAfter) ? '3d-adv-offstage-00-00' : locationBackgroundNow(loc.id);
  const transport = chatTransport(collectChatSettings());
  const lock = beginSceneWriting();
  let script = '';
  let note = '';
  try {
    if (transport.ready) {
      await worldbookReady;
      const lyrics = await loadLyrics(idolId);
      const title = signatureSongTitle(idolId);
      app.setChatStatus(debutAfter ? `初次公演《${title}》落幕，正在准备演后后台剧情…` : debut ? `初次公演《${title}》，正在准备登台前的剧情…` : rehearsal ? `正在准备《${title}》的彩排剧情…` : `${summary}正在准备主打歌《${title}》的剧情…`, 'busy');
      const prompt = buildSongScenePrompt({
        kind,
        entry,
        lyrics,
        milestone,
        background: bg,
        placeLabel: debutAfter ? '初次公演结束后的后台' : debut ? '初次公演会场的后台' : loc.label,
        clockText: formatFreeClock(state.clockMinutes),
        producerName: normalizeProducerProfile(state.producerProfile).name || '制作人',
        relationLine: freeBondContextLine(entry),
        recent: recentStoryForBond(entry),
        stageHint: beatStageHint(),
        guide: OUTING_GUIDE,
        planLine: debutPlanPromptLine(entry),
        rehearsed: normalizeDebutPlan(entry.debutPlan).rehearsed,
        debutResult: debutResult || entry.debutResult || null,
      });
      try {
        clearRetryBar();
        const reply = await localBridge.send(prompt, { useHistory: false, timeoutMs: 0 });
        const raw = reply?.rawText || reply?.text || '';
        const parts = extractSongNote(stripWorldDelta(raw).replace(/<options\b[^>]*>[\s\S]*?<\/options>/gi, ''));
        const norm = normalizeChatReply(parts.script, { background: bg, preserveStaging: true });
        if (norm.ok && norm.script) {
          if (practice && (token !== sceneToken || state.currentLocationId !== loc.id)) {
            app.setChatStatus(summary);
            return false;
          }
          if (rehearsal && (token !== sceneToken || state.currentLocationId !== loc.id)) {
            app.setChatStatus('你已经离开或开始了别的剧情，这次彩排没算完成。');
            return false;
          }
          script = norm.script;
          note = parts.note;
          recordStoryTurn({ kind: 'song', playerText: `【${debutAfter ? '初次公演·演后后台' : debut ? '初次公演·登台前' : rehearsal ? '初次公演·彩排' : practice ? '主打歌练习' : '主打歌'}】${entry.name}《${title}》`, rawReply: parts.script });
        }
      } catch (err) {
        const msg = String(err?.message || err).replace(/。+$/, '');
        app.setChatStatus(`主打歌剧情没写成：${msg}。${failNote}`, 'error');
        showRetryBar({
          text: `主打歌剧情生成失败：${msg}`,
          retry: () => runSongScene(idolId, kind, { milestone, summary, debutResult }),
        });
        return false;
      }
      if (!script) {
        app.setChatStatus(`主打歌剧情没写成（回复里没有可播放的 beat）。${failNote}`, 'error');
        showRetryBar({
          text: '主打歌剧情格式异常，可以重试。',
          retry: () => runSongScene(idolId, kind, { milestone, summary, debutResult }),
        });
        return false;
      }
    } else {
      script = fallbackSongScript(entry, kind, bg, { debutResult: debutResult || entry.debutResult || null });
    }
    const sceneKind = debut ? 'debut_stage' : kind;
    // The AI may take a while: build on the current save, not on what it was when the scene started.
    const current = state.roster[idolId];
    let next = {
      ...state,
      roster: { ...state.roster, [idolId]: { ...current, song: recordSongScene(current.song, sceneKind, { day: state.day, note, milestone }) } },
    };
    if (rehearsal) next = finishFirstLiveRehearsal(next, idolId);
    else if (!debut && !debutAfter && !practice) {
      next = advanceFreeMinutes(next, 45);
      next = applyAffectionChange(next, idolId, 3);
    }
    state = writeFreeSandboxSave((debut || debutAfter) ? next : pinPresentActors(next, state.currentLocationId, { l1Resolver: resolveRealL1 }));
    renderHud();
    if (!$('freeQuestDialog').hidden) renderQuestModal();
    app.setChatStatus(practice ? summary : debutAfter ? `《${signatureSongTitle(idolId)}》初次公演 · 演后后台` : debut ? `《${signatureSongTitle(idolId)}》初次公演，登台前` : rehearsal ? `《${signatureSongTitle(idolId)}》初次公演，彩排` : `主打歌《${signatureSongTitle(idolId)}》`);
    if (!await playWrittenScene(script, lock)) return false;
    const done = {
      lyrics: `${entry.short}读完了歌词。下一步：选编曲方向做 Demo（任务 → 主线任务）。`,
      demo: `Demo 定下来了。去课程教室和${entry.short}一起练吧。`,
      rehearsal: `彩排完成。${entry.short}的初次公演：${debutDateLabel(normalizeDebutPlan(entry.debutPlan))}，到时候候场室见。`,
      milestone: milestone >= 100 ? `《${signatureSongTitle(idolId)}》练到完美了！可以筹备初次公演了（任务 → 主线任务）。` : `练习剧情看完了，可以继续练（进度上限 ${SONG_MILESTONES.find((m) => m > milestone) || 100}%）。`,
      debut: '',
      debut_after: `${entry.short}的初次公演圆满落幕！可以继续解锁后续羁绊剧情。`,
      practice: summary,
    }[kind];
    if (done) app.setChatStatus(done);
    return true;
  } finally {
    endSceneWriting(lock);
  }
}

// 登台前剧情已经演过的「偶像:第几日」（只在这次打开页面期间有效）：关掉 Live 或加载失败后再点，直接进 Live。
const debutBackstageSeen = new Set();

/** 初次公演：登台前的剧情 → 3D Live → 结算。没配置 AI 就直接进 Live。 */
async function startDebutStage(idolId) {
  const live = evaluateFirstLiveReadiness(state.roster?.[idolId]);
  if (!live.ready) {
    app.setChatStatus(live.reason, 'error');
    return;
  }
  if (live.cleared) return;
  const presentIds = peopleAtFreeLocation(state, state.currentLocationId, { l1Resolver: resolveRealL1 }).map((p) => p.idolId);
  const plan = firstLivePlanStatus(state, idolId, { presentIdolIds: presentIds });
  if (!plan.canPerform) {
    app.setChatStatus(`${plan.label}。`);
    openQuests('main');
    return;
  }
  // 确保偶像在登台前与 3D Live 中都穿着选定的演出服。
  const stageCostume = debutCostumeItemFor(state.roster?.[idolId]);
  if (stageCostume && state.wardrobe?.wearing?.[state.roster[idolId].name] !== stageCostume.id) {
    const equipped = equipFreeOutfit(state, idolId, stageCostume);
    if (equipped.ok) state = writeFreeSandboxSave(equipped.state);
  }
  // The scene plays right before the curtain, not two hours early.
  state = writeFreeSandboxSave({ ...state, clockMinutes: Math.max(state.clockMinutes, plan.slot.start - 20) });
  renderHud();
  const backstageKey = `${idolId}:${state.day}`;
  if (debutBackstageSeen.has(backstageKey) || !chatTransport(collectChatSettings()).ready) {
    openFirstLiveModal(idolId);
    return;
  }
  const started = await runSongScene(idolId, 'debut');
  if (!started) return;
  debutBackstageSeen.add(backstageKey);
  // Her Live downloads while the producer reads the backstage scene.
  const spec = debutLiveLaunchSpec(idolId, debutCostumeKeyFor(state.roster?.[idolId]));
  if (spec) {
    livePreload?.abort();
    livePreload = new AbortController();
    void preloadLive(spec.dataPath, { signal: livePreload.signal });
  }
  app.setChatStatus('登台前的剧情播完后，自动进入 3D Live。');
  const token = sceneToken;
  const script = app.elements.script.value;
  whenSceneEnds(token, () => {
    // Another scene or a chat took over, or the Live was already opened by hand.
    if (token !== sceneToken || script !== app.elements.script.value) return;
    if (activeLiveIdolId || state.roster?.[idolId]?.firstLiveCleared) return;
    openFirstLiveModal(idolId);
  }, { full: true });
}

const SONG_STEPS = [['give_lyrics', '交歌词'], ['make_demo', 'Demo'], ['practice', '练习'], ['ready', '初次公演']];
const SONG_STEP_ORDER = { give_lyrics: 0, make_demo: 1, listen_demo: 1, practice: 2, milestone: 2, ready: 3, debuted: 4 };

/** 主线任务里一首主打歌的面板：进度、下一步（Demo 表单、剧情按钮）、她的理解、歌词。 */
function songPanel(entry, presentIds) {
  const status = freeSongStatus(entry);
  const song = status.song;
  const panel = document.createElement('section');
  panel.className = 'free-main-block is-song';
  const order = SONG_STEP_ORDER[status.step] ?? 0;
  const here = presentIds.includes(entry.idolId);
  panel.innerHTML = `
    <h4>🎵 主打歌《${escapeXml(status.title)}》</h4>
    <ol class="free-song-steps">${SONG_STEPS.map(([, label], i) => `<li class="${i < order ? 'is-done' : i === order ? 'is-current' : ''}">${label}</li>`).join('')}</ol>
    <p class="free-song-next"><b>${status.step === 'debuted' ? '完成' : '下一步'}</b>${escapeXml(status.label)}${status.needsHer && !here ? `<em>（${escapeXml(entry.short)}要在场，她现在不在这里）</em>` : ''}</p>
    ${song.demo ? `<p class="free-song-demo">Demo：${escapeXml(demoSummary(song.demo))}</p>` : ''}
    ${song.stage === 'practice' || song.stage === 'debuted' ? `<div class="free-song-meter"><i><b style="width:${song.mastery}%"></b>${SONG_MILESTONES.map((m) => `<u style="left:${m}%" class="${song.milestonesSeen.includes(m) ? 'is-seen' : ''}" title="${m}% 练习剧情"></u>`).join('')}</i><span>练习进度 ${song.mastery}%</span></div>` : ''}
    <div class="free-song-action"></div>
    ${song.notes.length ? `<details class="free-song-notes-box"><summary>她对这首歌的理解（${song.notes.length}）</summary><ul class="free-song-notes">${song.notes.map((n) => `<li><small>第${n.day}日</small>${escapeXml(n.text)}</li>`).join('')}</ul></details>` : ''}
    <details class="free-song-lyrics"><summary>歌词</summary><pre>读取中…</pre></details>
  `;
  const pre = panel.querySelector('.free-song-lyrics pre');
  void loadLyrics(entry.idolId).then((lyrics) => {
    pre.textContent = lyrics ? lyricsText(lyrics.sections) : `本机没有歌词文件（lyrics/${entry.idolId}.txt）。剧情照样能演，只是不会引用具体歌词。`;
  });
  const action = panel.querySelector('.free-song-action');
  const closeAndRun = (fn) => {
    $('freeQuestDialog').hidden = true;
    void fn();
  };
  if (status.step === 'make_demo') {
    const select = (name, list) => `<label>${name}<select data-demo="${name}">${list.map((o) => `<option value="${o.id}">${escapeXml(o.label)}${o.text ? ` · ${escapeXml(o.text)}` : ''}</option>`).join('')}</select></label>`;
    action.innerHTML = `<div class="free-song-demo-form">${select('编曲', SONG_ARRANGEMENTS)}${select('速度', SONG_TEMPOS)}${select('情绪', SONG_MOODS)}</div>`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'free-top-btn is-accent';
    btn.textContent = `制作 Demo（${SONG_DEMO_COST.coins} 币 · ${SONG_DEMO_COST.minutes} 分钟）`;
    btn.addEventListener('click', () => {
      const value = (name) => action.querySelector(`[data-demo="${name}"]`).value;
      const res = produceSongDemo(state, entry.idolId, { arrangement: value('编曲'), tempo: value('速度'), mood: value('情绪') });
      if (!res.ok) {
        app.setChatStatus(res.reason, 'error');
        return;
      }
      state = writeFreeSandboxSave(res.state);
      app.setChatStatus(`${res.summary}找${entry.short}一起试听吧。`);
      renderHud();
      renderQuestModal();
    });
    action.append(btn);
  } else if (SONG_KIND_FOR_STEP[status.step]) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'free-top-btn is-accent';
    btn.textContent = SONG_STEP_BUTTON[status.step].replace('▸ ', '');
    btn.disabled = !here || sceneWriting();
    btn.addEventListener('click', () => closeAndRun(() => runSongScene(entry.idolId, SONG_KIND_FOR_STEP[status.step], { milestone: status.milestone })));
    action.append(btn);
    if (!here) action.append(relocateButton(entry, '📍 约她来这里'));
  } else if (status.step === 'practice') {
    const atRoom = SONG_PRACTICE_LOCATIONS.includes(state.currentLocationId);
    if (atRoom && here) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'free-top-btn is-accent';
      btn.textContent = `和她练一次（${SONG_PRACTICE_COST.minutes} 分钟 · 体力 -${SONG_PRACTICE_COST.energy}）`;
      btn.addEventListener('click', () => practiceSongHere(entry.idolId, presentIds));
      action.append(btn);
    } else {
      action.innerHTML = `<small>${atRoom ? `${escapeXml(entry.short)}不在这里，先去找她。` : '去声乐、舞蹈、表现力或综合训练教室，和她一起练。'}每次 +12～17%，三维越高、有羁绊帮助时涨得越多；进度到 34 / 67 / 100% 各有一段练习剧情。</small>`;
    }
  } else if (status.step === 'ready') {
    const live = evaluateFirstLiveReadiness(entry);
    const small = document.createElement('small');
    small.textContent = live.ready ? '接下来看下面的「初次公演」，按步骤筹备。' : `还差一点才能筹备公演：${live.reason}`;
    action.append(small);
  }
  return panel;
}

/** 把她叫到制作人现在所在的地方（主打歌剧情要她在场）。 */
function relocateButton(entry, label) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'free-top-btn';
  btn.textContent = label;
  btn.addEventListener('click', () => {
    const stays = { ...(state.worldOverrides?.stays || {}) };
    stays[entry.idolId] = { locationId: state.currentLocationId, activity: '应你的邀约过来了', pinned: true, lastSeenAt: state.clockMinutes, leaveAfterMins: 90 };
    state = writeFreeSandboxSave({ ...state, worldOverrides: { ...(state.worldOverrides || { schedules: [] }), stays } });
    app.setChatStatus(`${entry.short}说马上过来。`);
    renderHud();
    renderQuestModal();
  });
  return btn;
}

/** 主线任务里一位担当的羁绊剧情面板。 */
function bondPanel(entry, presentIds) {
  const status = freeBondStatus(entry);
  const panel = document.createElement('section');
  panel.className = 'free-main-block is-bond';
  const quest = (state.quests || []).find((q) => q.type === 'bond' && q.status === 'active' && q.bondTargetId === entry.idolId);
  const place = quest ? getSandboxLocation(quest.steps?.[0]?.trigger?.locationId)?.label : '';
  const next = status.rank
    ? (status.ready
      ? `第 ${status.rank.id} 话《${status.rank.title}》：她约你在「${place || '…'}」见面`
      : `第 ${status.rank.id} 话《${status.rank.title}》：${status.reason}`)
    : '五话羁绊剧情都看完了';
  panel.innerHTML = `
    <h4>💗 羁绊剧情 · Lv.${freeBondLevel(entry)}</h4>
    <p class="free-song-next"><b>${status.ready ? '可以看' : status.rank ? '下一话' : '完成'}</b>${escapeXml(next)}</p>
    <div class="free-song-action"></div>
    ${bondJournalHtml(entry)}
  `;
  const action = panel.querySelector('.free-song-action');
  if (status.ready && quest) {
    const atPlace = state.currentLocationId === quest.steps?.[0]?.trigger?.locationId;
    if (atPlace && presentIds.includes(entry.idolId)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'free-top-btn is-accent';
      btn.textContent = '观看羁绊剧情';
      btn.addEventListener('click', () => {
        $('freeQuestDialog').hidden = true;
        void runFreeBondEpisode(quest.id);
      });
      action.append(btn);
    } else {
      action.innerHTML = `<small>去「${escapeXml(place)}」赴约就能观看（地图里可以直接过去）。</small>`;
    }
  }
  return panel;
}

/** 主线任务：每位担当的羁绊剧情和主打歌。 */
function renderMainQuests(list) {
  const produced = Object.values(state.roster || {}).filter((entry) => entry.isProduced);
  if (!produced.length) {
    list.innerHTML = '<div class="free-roster-card">还没有担当。签下一位担当后，她的羁绊剧情和主打歌会出现在这里。</div>';
    return;
  }
  const presentIds = peopleAtFreeLocation(state, state.currentLocationId, { l1Resolver: resolveRealL1 }).map((p) => p.idolId);
  for (const entry of produced) {
    const card = document.createElement('article');
    card.className = 'free-main-card';
    card.style.setProperty('--idol', idolLook(entry.name).color);
    const live = evaluateFirstLiveReadiness(entry);
    card.innerHTML = `
      <header>${idolAvatarHtml(entry.name, { size: 40 })}<div><strong>${escapeXml(entry.name)}</strong><small>${presentIds.includes(entry.idolId) ? '就在这里' : '不在这里'} · 初次公演：${escapeXml(live.cleared ? '已完成' : live.ready ? '筹备中' : live.reason)}</small></div></header>
    `;
    card.append(bondPanel(entry, presentIds), songPanel(entry, presentIds));
    const debut = debutPanel(entry, presentIds);
    if (debut) card.append(debut);
    list.append(card);
  }
}

/** 主线里现在能推进的事（任务按钮上的数字）。 */
function mainQuestActionCount() {
  return Object.values(state.roster || {}).filter((entry) => entry.isProduced).reduce((count, entry) => {
    const song = freeSongStatus(entry).step;
    const debut = firstLivePlanStatus(state, entry.idolId).step;
    return count + (freeBondStatus(entry).ready ? 1 : 0)
      + (['give_lyrics', 'make_demo', 'listen_demo', 'milestone'].includes(song) ? 1 : 0)
      + (['apply', 'book', 'rehearse', 'missed', 'show'].includes(debut) ? 1 : 0);
  }, 0);
}

let questTab = 'main';

// ---------- 羁绊剧情（sandbox-free-bond.js，和育成模式同一套） ----------

function bondInviteCard(quest) {
  const entry = state.roster?.[quest.bondTargetId];
  const rank = entry ? freeBondStatus(entry).rank : null;
  const card = document.createElement('div');
  card.className = 'free-quest-hook-card is-bond';
  card.innerHTML = `
    <small>BOND · Lv.${entry ? freeBondLevel(entry) : 1} → ${entry ? freeBondLevel(entry) + 1 : 2}</small>
    <strong>${escapeXml(entry?.name || '')} · 第 ${rank?.id || ''} 话《${escapeXml(rank?.title || quest.title)}》</strong>
    <div>${escapeXml(rank?.stage || '')}　她在这里等你。</div>
  `;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = sceneWriting() ? '正在准备…' : '▸ 观看羁绊剧情';
  btn.disabled = sceneWriting();
  btn.addEventListener('click', () => void runFreeBondEpisode(quest.id));
  card.append(btn);
  return card;
}

function recentStoryForBond(entry) {
  const mem = state.storyMemory || {};
  const lines = [
    ...(mem.summaries || []).slice(-2).map((item) => `- ${String(item.text || '').slice(0, 200)}`),
    ...(mem.recentTurns || []).slice(-2).map((turn) => `- 第${turn.day}日 ${turn.location || ''}：${String(turn.text || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').slice(0, 160)}`),
    ...(entry.memoryHooks || []).slice(-4).map((hook) => `- 和${entry.short}的回忆：${hook}`),
  ];
  return lines.join('\n');
}

function fallbackBondScript(entry, rank, bg) {
  const lines = [
    ['旁白', `（${entry.name}约你出来，看上去有话想说。）`],
    [entry.name, '……制作人，我有件事想好好跟你说。'],
    ['旁白', `（${rank.stage}。两人聊了很久。）`],
    [entry.name, '谢谢你听我说完。以后也……请多关照。'],
  ];
  return lines.map(([speaker, line]) => `<beat speaker="${escapeXml(speaker === '旁白' ? 'narrator' : speaker)}" cue="talk" look="camera" background="${escapeXml(bg)}" shot="medium"><display lang="zh">${escapeXml(line)}</display></beat>`).join('\n');
}

let bondCardTimer = 0;
function showBondRankUp(view) {
  if (!view) return;
  clearTimeout(bondCardTimer);
  bondCardTimer = setTimeout(() => { $('freeBondDialog').hidden = true; }, 20000);
  $('freeBondTitle').textContent = `${view.name} · 羁绊 Lv.${view.level}《${view.title}》`;
  $('freeBondStage').textContent = view.stage;
  $('freeBondRelation').textContent = view.relation;
  $('freeBondPerk').textContent = `${view.perkLabel}：${view.perkText}`;
  $('freeBondDialog').hidden = false;
}

/**
 * Runs `callback` once the scene's last line has been up for a moment, or once another scene replaced it.
 * `full`: whatever comes next covers the screen, so wait until the line can be read and its voice is done;
 * clicking past the last line goes on at once.
 */
function whenSceneEnds(token, callback, { full = false } = {}) {
  const script = app.elements.script.value;
  let shownAt = 0;
  const check = () => {
    if (token !== sceneToken || script !== app.elements.script.value) return callback();
    if (full && scriptEndedToken === token) return callback();
    const beats = app.compiled?.beats || [];
    const atEnd = beats.length && app.state.current >= beats.length - 1 && !app.state.playing;
    // Give the last line a moment on screen before the card slides in.
    if (atEnd && !full) return setTimeout(callback, 2500);
    if (!atEnd || app.ttsLipSyncSpeaker) shownAt = 0;
    else if (!shownAt) shownAt = Date.now();
    else if (Date.now() - shownAt > Math.min(15000, 5000 + String(beats.at(-1)?.text || '').length * 200)) return callback();
    setTimeout(check, full ? 250 : 600);
  };
  setTimeout(check, full ? 250 : 1200);
}

/** 看一话羁绊剧情：AI 先写好整话，写成了才算看过、升级。 */
async function runFreeBondEpisode(questId) {
  if (sceneWriting()) return;
  const quest = (state.quests || []).find((q) => q.id === questId && q.status === 'active');
  const entry = quest && state.roster?.[quest.bondTargetId];
  const status = entry ? freeBondStatus(entry) : null;
  if (!status?.ready) {
    app.setChatStatus(status?.reason || '这一话现在还不能看。', 'error');
    return;
  }
  const rank = status.rank;
  const loc = getSandboxLocation(state.currentLocationId);
  const bg = locationBackgroundNow(loc.id);
  const settings = collectChatSettings();
  const transport = chatTransport(settings);
  const lock = beginSceneWriting();
  let script = '';
  let memory = '';
  try {
    if (transport.ready) {
      await worldbookReady;
      app.setChatStatus(`正在准备羁绊剧情《${rank.title}》…`, 'busy');
      const prompt = buildFreeBondEpisodePrompt({
        entry,
        rank,
        background: bg,
        placeLabel: loc.label,
        clockText: formatFreeClock(state.clockMinutes),
        producerName: normalizeProducerProfile(state.producerProfile).name || '制作人',
        recent: recentStoryForBond(entry),
        stageHint: beatStageHint(),
        guide: OUTING_GUIDE,
      });
      try {
        clearRetryBar();
        const reply = await localBridge.send(prompt, { useHistory: false, timeoutMs: 0 });
        const raw = reply?.rawText || reply?.text || '';
        const parts = extractFreeBondMemory(stripWorldDelta(raw).replace(/<options\b[^>]*>[\s\S]*?<\/options>/gi, ''));
        const norm = normalizeChatReply(parts.script, { background: bg, preserveStaging: true });
        if (norm.ok && norm.script) {
          script = norm.script;
          memory = parts.memory;
          recordStoryTurn({ kind: 'bond', playerText: `【羁绊剧情】${entry.name}《${rank.title}》`, rawReply: parts.script });
        }
      } catch (err) {
        const msg = String(err?.message || err);
        app.setChatStatus(`羁绊剧情没写成：${msg}。这一话还没算看过，可以再点一次。`, 'error');
        showRetryBar({
          text: `羁绊剧情《${rank.title}》生成失败：${msg}`,
          retry: () => runFreeBondEpisode(questId),
        });
        return;
      }
      if (!script) {
        app.setChatStatus('羁绊剧情没写成（回复里没有可播放的 beat）。这一话还没算看过，可以再点一次。', 'error');
        showRetryBar({
          text: `羁绊剧情《${rank.title}》格式异常，可以重试。`,
          retry: () => runFreeBondEpisode(questId),
        });
        return;
      }
    } else {
      script = fallbackBondScript(entry, rank, bg);
    }

    const res = completeQuestStep(state, quest.id, { chosenOption: '观看羁绊剧情', bondMemory: memory });
    let next = advanceFreeMinutes(res.state, 60);
    next = applyAffectionChange(next, entry.idolId, 5);
    // She stays for a while after the episode, no longer "waiting for you".
    const stays = { ...(next.worldOverrides?.stays || {}) };
    stays[entry.idolId] = { locationId: loc.id, activity: `刚和你聊完心事，还留在${loc.label}`, pinned: true, lastSeenAt: next.clockMinutes, leaveAfterMins: 30 };
    next = { ...next, worldOverrides: { ...(next.worldOverrides || { schedules: [] }), stays } };
    next = ensureBondBreakthroughQuests(next).state;
    state = writeFreeSandboxSave(pinPresentActors(next, state.currentLocationId, { l1Resolver: resolveRealL1 }));
    renderHud();
    const updated = state.roster[entry.idolId];
    const view = freeBondRankUpView(updated, rank);
    app.setChatStatus(`羁绊剧情《${rank.title}》`, 'busy');
    const current = await playWrittenScene(script, lock);
    const token = current ? sceneToken : -1; // replaced by another scene: show the card right away
    whenSceneEnds(token, () => {
      showBondRankUp(view);
      app.setChatStatus(`${entry.short}的羁绊升到 Lv.${view.level}，解锁「${view.perkLabel}」：${view.perkText}`);
    });
  } finally {
    endSceneWriting(lock);
  }
}

async function runQuestStepScene(quest, step, chosenOption, { targetStepIndex = null } = {}) {
  const loc = getSandboxLocation(state.currentLocationId);
  const bg = locationBackgroundNow(loc.id);
  const settings = collectChatSettings();
  const transport = chatTransport(settings);
  const fallbackQuestScript = () => {
    const leadId = quest.keyActors?.[0];
    const leadName = state.roster?.[leadId]?.name || '旁白';
    return [
      `<beat speaker="制作人" cue="talk" look="camera" background="${escapeXml(bg)}" shot="medium"><display lang="zh">${escapeXml(chosenOption)}</display></beat>`,
      `<beat speaker="${escapeXml(leadName)}" cue="greet" face="happy" look="camera" background="${escapeXml(bg)}" shot="medium"><display lang="zh">${escapeXml(`（围绕「${quest.title}」展开了交流——${quest.hiddenTruth}）`)}</display></beat>`,
    ].join('\n');
  };
  const finishQuestStep = (playedScript) => {
    const res = completeQuestStep(state, quest.id, { chosenOption, targetStepIndex });
    state = advanceFreeMinutes(res.state, 20);
    const bondCheck = ensureBondBreakthroughQuests(state);
    state = bondCheck.state;
    state = pinPresentActors(state, state.currentLocationId, { l1Resolver: resolveRealL1 });
    state = writeFreeSandboxSave(state);

    app.stop();
    app.elements.script.value = playedScript;
    hud.show('story');
    app.compile({ silent: true });
    app.preloadPromise?.then((ok) => ok && app.goTo(0, { autoplay: true })).catch(() => {});

    const note = res.completed
      ? `任务「${quest.title}」已完成！${quest.rewards?.gameplay?.note || ''}`
      : `任务「${quest.title}」已推进至下一步！`;
    app.setChatStatus(note);
    renderHud();
  };

  if (transport.ready) {
    await worldbookReady;
    clearRetryBar();
    app.setChatStatus(`正在演出任务「${quest.title}」…`, 'busy');
    try {
      const prompt = buildQuestScenePrompt({
        quest,
        step,
        background: bg,
        placeLabel: loc.label,
        clockText: formatFreeClock(state.clockMinutes),
        chosenOption,
      });
      const res = await localBridge.send(prompt, { useHistory: false, timeoutMs: 0, maxTokens: 4000 });
      const raw = res?.rawText || res?.text || '';
      const norm = normalizeChatReply(stripWorldDelta(raw).replace(/<options\b[^>]*>[\s\S]*?<\/options>/gi, ''), { background: bg, preserveStaging: true });
      if (norm.ok && norm.script) {
        rememberSuggestedActions(norm.options?.length ? norm.options : extractLooseOptions(raw));
        recordStoryTurn({ kind: 'quest', playerText: `【任务：${quest.title}】${chosenOption}`, rawReply: raw });
        finishQuestStep(norm.script);
        return;
      }
      showRetryBar({
        text: `任务「${quest.title}」剧情格式异常，可以重试或直接推进。`,
        retry: () => runQuestStepScene(quest, step, chosenOption, { targetStepIndex }),
        fallback: () => finishQuestStep(fallbackQuestScript()),
      });
      app.setChatStatus(`任务「${quest.title}」剧情格式异常，可点击下方重试。`, 'error');
      return;
    } catch (err) {
      const msg = String(err?.message || err);
      app.setChatStatus(`任务演出生成失败：${msg}`, 'error');
      showRetryBar({
        text: `任务「${quest.title}」生成失败：${msg}`,
        retry: () => runQuestStepScene(quest, step, chosenOption, { targetStepIndex }),
        fallback: () => finishQuestStep(fallbackQuestScript()),
      });
      return;
    }
  }

  finishQuestStep(fallbackQuestScript());
}

function renderQuestModal() {
  const keyEl = $('freeKeyItems');
  const items = state.keyItems || [];
  keyEl.textContent = items.length ? `关键道具：${items.map((i) => `【${i.name}】`).join(' ')}` : '关键道具：暂无（探索校园或触发任务时获得）';

  const list = $('freeQuestList');
  list.replaceChildren();
  document.querySelectorAll('#freeQuestTabs [data-quest-tab]').forEach((btn) => btn.classList.toggle('is-active', btn.dataset.questTab === questTab));
  keyEl.style.display = questTab === 'main' ? 'none' : '';
  $('freeGenQuestBtn').hidden = questTab === 'main';
  list.classList.toggle('is-main', questTab === 'main');
  if (questTab === 'main') {
    renderMainQuests(list);
    return;
  }
  const hiddenCount = (state.quests || []).filter((q) => q.status === 'hidden').length;
  const quests = (state.quests || [])
    .filter((q) => q.status !== 'hidden' && q.type !== 'bond')
    .sort((a, b) => (a.status === 'active' ? -1 : 1) - (b.status === 'active' ? -1 : 1));
  if (!quests.length) {
    list.innerHTML = `<div class="free-roster-card">当前没有已接取的公开任务。去手机「初星圈」看看线索，或四处逛逛触发隐藏支线${hiddenCount ? `（校园里目前藏着 ${hiddenCount} 个隐藏支线）` : ''}。</div>`;
    return;
  }
  if (hiddenCount > 0) {
    const hint = document.createElement('div');
    hint.className = 'free-roster-meta';
    hint.style.gridColumn = '1 / -1';
    hint.textContent = `校园各处还藏着 ${hiddenCount} 个未发现的隐藏支线，四处逛逛可能会偶遇它们（未完成的任务会一直保留，完成后次日补满至 ${DAILY_SIDE_QUEST_TARGET} 个）。`;
    list.append(hint);
  }
  for (const q of quests) {
    const step = q.steps?.[q.currentStepIndex];
    const card = document.createElement('div');
    card.className = 'free-roster-card';
    card.innerHTML = `
      <div class="free-roster-badges">
        <strong>${escapeXml(q.title)}</strong>
        <span class="free-badge ${q.status === 'completed' ? '' : 'is-produced'}">${q.status === 'completed' ? '已完成' : (q.type === 'bond' ? '羁绊突破' : '进行中')}</span>
        ${(q.mechanisms || []).map((m) => `<span class="free-badge is-l2">${escapeXml(m)}</span>`).join('')}
      </div>
      <div class="free-roster-meta">表面目标：${escapeXml(q.surfaceGoal)}</div>
      ${step && q.status === 'active' ? `<div><strong>当前步骤：</strong>${escapeXml(step.summary)}</div>` : ''}
      ${q.rewards?.gameplay?.note ? `<div class="free-roster-meta">回报：${escapeXml(q.rewards.gameplay.note)}</div>` : ''}
    `;
    if (q.status === 'active') {
      const btnRow = document.createElement('div');
      btnRow.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-top:4px;';
      const syncBtn = document.createElement('button');
      syncBtn.type = 'button';
      syncBtn.className = 'free-top-btn is-accent';
      syncBtn.textContent = '📍 安排当事人到场';
      syncBtn.addEventListener('click', () => {
        const res = relocateQuestActors(state, q.id);
        if (res.ok) {
          state = writeFreeSandboxSave(res.state);
          renderHud();
          renderQuestModal();
          app.setChatStatus(`已将任务「${q.title}」的关键角色安排到目标地点，去现场就能遇到她！`);
        }
      });
      btnRow.append(syncBtn);
      if (q.type !== 'bond') {
        const dropBtn = document.createElement('button');
        dropBtn.type = 'button';
        dropBtn.className = 'free-top-btn';
        dropBtn.textContent = '放弃任务';
        dropBtn.addEventListener('click', () => {
          if (!window.confirm(`确定放弃任务「${q.title}」吗？`)) return;
          const res = abandonQuest(state, q.id);
          if (res.ok) {
            state = writeFreeSandboxSave(res.state);
            renderHud();
            renderQuestModal();
            app.setChatStatus(`已放弃任务「${q.title}」。`);
          }
        });
        btnRow.append(dropBtn);
      }
      card.append(btnRow);
    }
    list.append(card);
  }
}

async function generateAiQuestBlueprint() {
  const settings = collectChatSettingsFor('questBlueprint');
  const transport = chatTransport(settings);
  if (!transport.ready) {
    app.setChatStatus('需要先在育成模式的设置里配置 AI 接口；也可以直接去中庭、舞蹈练习室体验内置支线。', 'error');
    return;
  }
  const btn = $('freeGenQuestBtn');
  btn.disabled = true;
  btn.textContent = '构思蓝图中…';
  try {
    const res = await transport.fetch(transport.url, {
      method: 'POST',
      headers: transport.headers,
      body: JSON.stringify({
        model: transport.model,
        messages: [
          { role: 'system', content: '你是初星学园自由沙盒的任务蓝图架构师，只输出严格 JSON。' },
          { role: 'user', content: buildQuestArchitectPrompt(state) },
        ],
        temperature: 0.85,
      }),
    });
    const json = await res.json();
    const raw = String(json?.choices?.[0]?.message?.content || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    const parsed = start >= 0 && end > start ? JSON.parse(raw.slice(start, end + 1)) : null;
    const checked = validateQuestBlueprint(parsed);
    if (!checked.ok) {
      app.setChatStatus(`AI 任务未通过质量闸门：${checked.errors.join('；')}`, 'error');
      return;
    }
    state = writeFreeSandboxSave(activateQuest(state, checked.quest));
    app.setChatStatus(`新支线任务「${checked.quest.title}」已加入任务栏！`);
    renderHud();
    renderQuestModal();
  } catch (err) {
    app.setChatStatus(`生成任务失败：${err?.message || err}`, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'AI 构思新支线';
  }
}

function toggleCompanion(idolId) {
  const existing = (state.companions || []).some((c) => c.idolId === idolId);
  if (existing) {
    // Keep the idol pinned at the current location in L2 stays instead of letting her
    // instantly teleport back to her L1 routine location!
    const now = state.clockMinutes;
    const until = Math.min(23 * 60 + 55, now + 90);
    const stays = {
      ...(state.worldOverrides?.stays || {}),
      [idolId]: {
        locationId: state.currentLocationId,
        activity: '刚结束同行，留在此处',
        pinned: true,
        lastSeenAt: now,
        leaveAfterMins: 90,
      },
    };
    const schedules = [
      ...(state.worldOverrides?.schedules || []).filter((s) => !(s.idolId === idolId && s.fromMinutes < until && now < s.untilMinutes)),
      {
        id: `ov-leave-${state.day}-${idolId}-${now}`,
        idolId,
        locationId: state.currentLocationId,
        activity: '刚结束同行，留在此处',
        fromMinutes: now,
        untilMinutes: until,
        source: 'stay_here',
      },
    ].slice(-32);
    state = writeFreeSandboxSave({
      ...state,
      companions: state.companions.filter((c) => c.idolId !== idolId),
      worldOverrides: {
        stays,
        schedules,
      },
    });
    state = writeFreeSandboxSave(pinPresentActors(state, state.currentLocationId, { l1Resolver: resolveRealL1 }));
    app.setChatStatus(`已结束与 ${state.roster[idolId]?.name || idolId} 的同行，她暂时留在这里。`);
  } else {
    if ((state.companions || []).length >= MAX_COMPANIONS) {
      app.setChatStatus(`最多同时带 ${MAX_COMPANIONS} 位偶像同行。`, 'error');
      return;
    }
    state = writeFreeSandboxSave({
      ...state,
      companions: [...(state.companions || []), { idolId, purpose: '受邀同行', sinceMinutes: state.clockMinutes }],
    });
    app.setChatStatus(`已邀请 ${state.roster[idolId]?.name || idolId} 同行！`);
  }
  renderHud();
}

let arrivalToken = 0;

async function triggerArrivalScene({
  loc,
  prevLoc = null,
  prevBg = '',
  prevLocals = [],
  newlyUnlocked = [],
  travelMins = 0,
  fallbackNote = '',
} = {}) {
  const token = ++arrivalToken;
  const present = peopleAtFreeLocation(state, loc.id, { l1Resolver: resolveRealL1 });
  const settings = collectChatSettingsFor('arrival');
  const transport = chatTransport(settings);
  const movedAcross = Boolean(prevLoc && prevLoc.id !== loc.id);
  const shouldGenerate = transport.ready && (present.length || newlyUnlocked.length || (movedAcross && prevLocals.length));
  if (!shouldGenerate) {
    presentLocationScene(fallbackNote);
    return;
  }

  const bg = locationBackgroundNow(loc.id);
  const compIds = new Set((state.companions || []).map((c) => c.idolId));
  const companionsHere = present.filter((p) => compIds.has(p.idolId));
  const localsHere = present.filter((p) => !compIds.has(p.idolId));
  const questHint = newlyUnlocked.length
    ? `刚到达这里时，制作人注意到了新支线契机「${newlyUnlocked[0].title}」：${newlyUnlocked[0].steps?.[0]?.summary || newlyUnlocked[0].surfaceGoal}。请把这个发现自然演出来，不要直接报系统名。`
    : '';

  const leadName = present[0]?.name || '藤田琴音';
  const prevLeadName = prevLocals[0]?.name || companionsHere[0]?.name || '';
  const hasTwoScenes = movedAcross && prevBg && prevBg !== bg;

  const transitionLines = movedAcross
    ? [
        `【跨地点转场演出 · 两段式连续剧本】`,
        `第一段（离开前地点「${prevLoc.label}」，1 到 2 个 <beat>，background 必须写 "${prevBg || bg}"）：`,
        prevLocals.length
          ? `- 刚才留在「${prevLoc.label}」的偶像有：${prevLocals.map((p) => p.name).join('、')}。先写出制作人${companionsHere.length ? `与同行伙伴（${companionsHere.map((c) => c.name).join('、')}）` : ''}向她们简单道别/结束刚才话题准备动身去「${loc.label}」的画面，以及她们的自然目送或回应（第一段严禁让新地点的角色提前出现）。`
          : `- 刚才「${prevLoc.label}」没有需要道别的其他偶像。用 1 个简短 Beat 写出制作人${companionsHere.length ? `与同行伙伴（${companionsHere.map((c) => c.name).join('、')}）` : ''}起身离开「${prevLoc.label}」、动身前往「${loc.label}」的过渡。`,
        `第二段（抵达新地点「${loc.label}」，3 到 5 个 <beat>，background 必须切换为 "${bg}"）：`,
        localsHere.length
          ? `- ${travelMins ? `步行 ${travelMins} 分钟后` : ''}抵达「${loc.label}」。这里有 ${localsHere.map((p) => `${p.name}（正在：${p.activity}）`).join('、')} 在场。写出推门/走近时眼前正在发生的小画面，以及她们注意到制作人后的自然反应或招呼（第二段严禁让留在旧地点的角色跟着出现）。`
          : companionsHere.length
            ? `- ${travelMins ? `步行 ${travelMins} 分钟后` : ''}抵达「${loc.label}」。这里没有其他路人偶像，写出同行伙伴（${companionsHere.map((c) => c.name).join('、')}）刚到这里的自然反应与开场话题。`
            : `- ${travelMins ? `步行 ${travelMins} 分钟后` : ''}抵达「${loc.label}」。此刻这里很安静，没有其他偶像；用旁白与制作人自语写出到达后的环境氛围。`,
      ]
    : [
        `【到场触发剧情】制作人${companionsHere.length ? `带着同行伙伴（${companionsHere.map((c) => c.name).join('、')}）` : '独自一人'}${travelMins ? `走了 ${travelMins} 分钟` : ''}刚来到「${loc.label}」。`,
        localsHere.length
          ? `这里原本就有 ${localsHere.map((p) => `${p.name}（正在：${p.activity}）`).join('、')} 在场。请写出制作人走近时眼前正在发生的小画面，以及她们注意到制作人后的自然反应或招呼。`
          : `这里没有其他路人偶像，请写出同行伙伴刚到「${loc.label}」时的自然反应与开场话题。`,
      ];

  const exampleBeats = hasTwoScenes
    ? [
        prevLeadName
          ? `<beat speaker="${prevLeadName}" cue="talk" face="happy" look="camera" position="center" background="${prevBg}" shot="medium"><display lang="zh">嗯，那制作人路上小心，回头见啦。</display><tts lang="ja">うん、プロデューサー気をつけてね、またあとで。</tts></beat>`
          : `<beat speaker="旁白" cue="idle" look="camera" position="center" background="${prevBg}" shot="wide"><display lang="zh">收拾好东西后，起身离开了${prevLoc.label}。</display></beat>`,
        present.length
          ? `<beat speaker="${leadName}" cue="talk" face="neutral" look="camera" position="center" background="${bg}" shot="medium"><display lang="zh">啊，制作人，你也来这里啦。</display><tts lang="ja">あ、プロデューサー、ここに来てたんですね。</tts></beat>`
          : `<beat speaker="旁白" cue="idle" look="camera" position="center" background="${bg}" shot="wide"><display lang="zh">来到了${loc.label}，四周安静得能听见风声。</display></beat>`,
      ].join('\n')
    : `<beat speaker="${leadName}" cue="talk" face="neutral" look="camera" position="center" background="${bg}" shot="medium"><display lang="zh">啊，制作人，你也来这里啦。</display><tts lang="ja">あ、プロデューサー、ここに来てたんですね。</tts></beat>`;

  const arrivalPrompt = [
    '[HATSU_OUTPUT_MODE:BEAT_CHAT]',
    buildFreeSandboxContext(state, { l1Resolver: resolveRealL1 }),
    '',
    ...transitionLines,
    questHint,
    beatStageHint(),
    hasTwoScenes
      ? `【强格式约束】严禁输出普通小说段落！必须全部由 4 到 7 个 <beat ...>...</beat> 标签组成：前 1~2 个 Beat 的 background 固定为 "${prevBg}"（离开旧地点），后 3~5 个 Beat 的 background 固定为 "${bg}"（进入新地点），最后把话头自然留给制作人回应。偶像说话时 speaker 必须写偶像全名，且同时写 <display lang="zh">中文台词</display><tts lang="ja">日语台词</tts>。`
      : `【强格式约束】严禁输出普通小说段落！必须全部由 3 到 5 个 <beat ...>...</beat> 标签组成，background 固定为 "${bg}"，最后把话头自然留给制作人回应（不要替制作人做决定）。偶像说话时 speaker 必须写偶像全名，且同时写 <display lang="zh">中文台词</display><tts lang="ja">日语台词</tts>。`,
    `格式样例：\n${exampleBeats}`,
    '本次为移动转场演出，无需在 <world_delta> 里额外扣时间（time_cost_mins 填 0 即可）。',
    suggestedActionPrompt(),
  ].filter(Boolean).join('\n');

  await worldbookReady;
  if (token !== arrivalToken) return;

  app.setChatStatus(
    movedAcross ? `正在演出离开「${prevLoc.label}」前往「${loc.label}」的转场剧情…` : `正在展开「${loc.label}」的现场剧情…`,
    'busy',
  );
  try {
    const payload = await localBridge.send(arrivalPrompt, {
      settings,
      useHistory: false,
      timeoutMs: 0,
      maxTokens: 4500,
    });
    if (token !== arrivalToken) return;
    const raw = payload?.rawText || payload?.text || '';
    const parsed = parseWorldDelta(raw);
    if (parsed.ok && parsed.delta) {
      state = applyWorldDelta(state, { ...parsed.delta, time_cost_mins: 0 }, { defaultMinutes: 0 });
      state = applyDeltaQuestProgress(state, parsed.delta).state;
      state = ensureBondBreakthroughQuests(state).state;
      state = pinPresentActors(state, state.currentLocationId, { l1Resolver: resolveRealL1 });
      state = writeFreeSandboxSave(state);
      renderHud();
    }
    const clean = stripWorldDelta(raw).replace(/<options\b[^>]*>[\s\S]*?<\/options>/gi, '');
    const norm = normalizeChatReply(clean, {
      background: bg,
      preserveStaging: true,
      preserveBackground: hasTwoScenes,
    });
    if (norm.ok && norm.script) {
      rememberSuggestedActions(norm.options?.length ? norm.options : extractLooseOptions(raw));
      recordStoryTurn({
        kind: 'travel',
        playerText: movedAcross ? `离开${prevLoc.label}，前往${loc.label}` : `来到${loc.label}`,
        rawReply: raw,
      });
      app.stop();
      app.elements.script.value = norm.script;
      hud.show('story');
      app.compile({ silent: true });
      const preload = app.preloadPromise;
      preload?.then((ok) => {
        if (ok && token === arrivalToken && app.preloadPromise === preload) return app.goTo(0, { autoplay: true });
        return undefined;
      }).catch(() => {});
      app.setChatStatus('');
    } else {
      showRetryBar({
        text: '转场剧情格式异常，可以重试或直接进入场景。',
        retry: () => triggerArrivalScene({ loc, prevLoc, prevBg, prevLocals, newlyUnlocked, travelMins, fallbackNote }),
        fallback: () => presentLocationScene(fallbackNote),
      });
      app.setChatStatus('');
    }
  } catch (err) {
    if (token === arrivalToken) {
      showRetryBar({
        text: `转场剧情生成失败：${err?.message || err}`,
        retry: () => triggerArrivalScene({ loc, prevLoc, prevBg, prevLocals, newlyUnlocked, travelMins, fallbackNote }),
        fallback: () => presentLocationScene(fallbackNote),
      });
      app.setChatStatus(`转场剧情生成失败：${err?.message || err}`, 'error');
    }
  }
}

function moveToLocation(locationId, { skipDeparture = false } = {}) {
  const targetId = canonicalFreeLocationId(locationId);
  if (!targetId) return;
  const prevLoc = skipDeparture ? null : getSandboxLocation(state.currentLocationId);
  const prevBg = prevLoc ? locationBackgroundNow(prevLoc.id) : '';
  const compIds = new Set((state.companions || []).map((c) => c.idolId));
  const prevLocals = prevLoc && prevLoc.id !== targetId
    ? peopleAtFreeLocation(state, prevLoc.id, { l1Resolver: resolveRealL1 }).filter((p) => !compIds.has(p.idolId))
    : [];

  const mins = travelMinutesBetween(state.currentLocationId, targetId);
  state = advanceFreeMinutes({ ...state, currentLocationId: targetId }, mins);
  const disc = discoverQuestsAtLocation(state, targetId);
  state = disc.state;
  state = pinPresentActors(state, targetId, { l1Resolver: resolveRealL1 });
  state = writeFreeSandboxSave(state);
  $('freeMapDialog').hidden = true;
  clearMovePicker();
  rememberSuggestedActions([]);
  guideTick('move', { quiet: true });
  renderHud();
  const loc = getSandboxLocation(targetId);
  const note = disc.newlyUnlocked.length
    ? `来到${loc.label}时触发了新任务「${disc.newlyUnlocked[0].title}」！（打开右上角「任务」，或手机里的「初星圈」看看）`
    : (mins ? `步行 ${mins} 分钟来到了${loc.label}。` : `停留在${loc.label}。`);
  void triggerArrivalScene({
    loc,
    prevLoc,
    prevBg,
    prevLocals,
    newlyUnlocked: disc.newlyUnlocked,
    travelMins: mins,
    fallbackNote: note,
  });
  riderArrived(targetId);
}

function areaPlacesForLocation(locationId) {
  if (!locationId) return { area: null, places: [] };
  const area = locationAreaFor(locationId);
  const places = locationAreaPlaces(area);
  return { area: places.length > 1 ? area : null, places: places.length > 1 ? places : [] };
}

function renderMapSubplaces(area) {
  const box = $('freeMapSubplaces');
  if (!box) return;
  const places = locationAreaPlaces(area);
  if (!area || places.length <= 1) {
    box.hidden = true;
    box.replaceChildren();
    return;
  }
  box.hidden = false;
  box.replaceChildren();

  const head = document.createElement('div');
  head.className = 'free-map-subplaces-head';
  const title = document.createElement('strong');
  title.innerHTML = `${escapeXml(area.label)}<small>${escapeXml(area.prompt || '选择要进入的子地点')}</small>`;
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'free-top-btn';
  closeBtn.textContent = '收起';
  closeBtn.addEventListener('click', () => {
    box.hidden = true;
    box.replaceChildren();
  });
  head.append(title, closeBtn);

  const list = document.createElement('div');
  list.className = 'free-map-subplaces-list';
  for (const place of places) {
    const isCurrent = place.locationId === state.currentLocationId;
    const people = peopleAtFreeLocation(state, place.locationId, { l1Resolver: resolveRealL1 });
    const mins = travelMinutesBetween(state.currentLocationId, place.locationId);
    const btn = document.createElement('button');
    btn.type = 'button';
    if (isCurrent) {
      btn.className = 'is-current';
      btn.disabled = true;
    }
    const who = people.length ? `（${people.map((p) => `${p.entry.short}${p.source === 'l2_schedule' ? '(约)' : ''}`).join('、')}）` : '';
    const suffix = isCurrent ? ' · 当前' : (mins ? ` · ${mins}m` : '');
    btn.textContent = `${place.label}${who}${suffix}`;
    btn.addEventListener('click', () => moveToLocation(place.locationId));
    list.append(btn);
  }
  box.append(head, list);
  box.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
}

function renderMapModal() {
  const surface = $('freeMapSurface');
  const city = mapMode === 'city';
  mapView?.dispose?.();
  mapView = renderSandboxMap(surface, {
    ...(city ? CITY_MAP_VIEW : {}),
    activeLocationId: state.currentLocationId,
    describePresence: (region) => {
      const { places } = areaPlacesForLocation(region?.locationId);
      const locIds = places.length ? places.map((p) => p.locationId) : (region?.locationId ? [region.locationId] : []);
      const seen = new Set();
      const labels = [];
      for (const locId of locIds) {
        const rows = peopleAtFreeLocation(state, locId, { l1Resolver: resolveRealL1 });
        for (const r of rows) {
          if (seen.has(r.idolId)) continue;
          seen.add(r.idolId);
          labels.push(`${r.entry.short}${r.source === 'l2_schedule' ? '(约)' : ''}`);
        }
      }
      return labels.join('、');
    },
    onSelect: (_regionId, region) => {
      if (region.switchTo) {
        mapMode = region.switchTo;
        syncMapTabs();
        renderMapModal();
        return;
      }
      if (!region.locationId) return;
      const { area } = areaPlacesForLocation(region.locationId);
      if (area) {
        renderMapSubplaces(area);
        return;
      }
      moveToLocation(region.locationId);
    },
  });

  // If the player is already inside an area with sub-locations on this map tab, show its rooms right away.
  const currentArea = areaPlacesForLocation(state.currentLocationId).area;
  const areaMatchesTab = currentArea && (city ? !currentArea.campus : Boolean(currentArea.campus));
  renderMapSubplaces(areaMatchesTab ? currentArea : null);

  const quick = $('freeQuickPlaces');
  quick.replaceChildren();
  const featured = [
    'home_classroom', 'school_cafeteria', 'dance_room', 'vocal_room', 'visual_room',
    'student_council', 'inner_garden', 'dorm_terrace', 'outing_shopping_street', APARTMENT_LOCATION_ID,
  ];
  for (const id of featured) {
    const loc = getSandboxLocation(id);
    const people = peopleAtFreeLocation(state, id, { l1Resolver: resolveRealL1 });
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = people.length ? `${loc.label}（${people.map((p) => p.entry.short).join('、')}）` : loc.label;
    btn.addEventListener('click', () => moveToLocation(id));
    quick.append(btn);
  }
}

function syncMapTabs() {
  document.querySelectorAll('[data-map-tab]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.mapTab === mapMode);
  });
}

// ---- Idol roster and relation network (avatars from assets/ui/avatar, theme colours) -----
function idolLook(name) {
  const profile = PHONE_IDOL_PROFILES[String(name || '').trim()];
  return { avatar: profile?.avatar || '', color: profile?.color || '#c9a98c' };
}

/** Round avatar with the idol's colour ring; `dim` for idols not met yet. */
function idolAvatarHtml(name, { size = 56, dim = false, cls = '' } = {}) {
  const look = idolLook(name);
  const initial = Array.from(String(name || '?').trim())[0] || '?';
  const inner = look.avatar
    ? `<img src="${escapeXml(look.avatar)}" alt="" loading="lazy" draggable="false">`
    : `<span>${escapeXml(initial)}</span>`;
  return `<span class="free-avatar${dim ? ' is-dim' : ''}${cls ? ` ${cls}` : ''}" style="--idol:${look.color};--size:${size}px">${inner}</span>`;
}

function rosterSourceLabel(locInfo) {
  switch (locInfo?.source) {
    case 'companion': return '和你同行';
    case 'l2_stay': return '还在那里';
    case 'l2_schedule': return '有约在先';
    case 'cohabiting': return '在家';
    default: return '日常作息';
  }
}

function meterHtml(label, value, max, color) {
  const pct = Math.max(0, Math.min(100, Math.round((Number(value) || 0) / Math.max(1, Number(max) || 1) * 100)));
  return `<div class="free-meter"><span>${escapeXml(label)}</span><i><b style="width:${pct}%;background:${color}"></b></i><em>${escapeXml(String(value))}${max ? `<small>/${escapeXml(String(max))}</small>` : ''}</em></div>`;
}

/** Affection out of 100, with a notch where the current relationship stage caps it. */
function affectionMeterHtml(e, color) {
  const value = Math.max(0, Math.min(100, Number(e.affection) || 0));
  const cap = Math.max(0, Math.min(100, Number(e.unlockedCap) || 20));
  const showCap = cap < 100 && cap >= value;
  const notch = showCap ? `<u style="left:${cap}%" title="当前关系阶段的上限 ${cap}"></u>` : '';
  return `<div class="free-meter is-affection"><span>好感</span><i><b style="width:${value}%;background:${color}"></b>${notch}</i><em>${value}<small>${showCap ? ` / 上限${cap}` : ''}</small></em></div>`;
}

function bondJournalHtml(e) {
  const rows = freeBondJournal(e, { placeLabel: (id) => getSandboxLocation(id)?.label || id });
  if (!rows.length) return '';
  const mark = { seen: '✓', ready: '!', need_bond: '·', need_condition: '·', locked: '·' };
  return `<details class="free-idol-bond"><summary>羁绊剧情 Lv.${freeBondLevel(e)} · 已看 ${rows.filter((row) => row.state === 'seen').length}/${rows.length}</summary><ol>${rows.map((row) => `
    <li class="is-${row.state}"><b>${mark[row.state] || '·'}</b><span>第${row.id}话《${escapeXml(row.title)}》<em>${escapeXml(row.reason)}</em>${row.state === 'seen' && row.perkLabel ? `<i>${escapeXml(row.perkLabel)}：${escapeXml(row.perkText)}</i>` : ''}</span></li>`).join('')}</ol></details>`;
}

function rosterCard(e, locInfo) {
  const tier = relationTierFor(e);
  const look = idolLook(e.name);
  const card = document.createElement('article');
  card.className = `free-idol-card${e.met || e.isProduced ? '' : ' is-unmet'}${e.isProduced ? ' is-produced' : ''}`;
  card.style.setProperty('--idol', look.color);
  const place = locInfo ? getSandboxLocation(locInfo.locationId)?.label : '';
  const ribbons = [
    e.isProduced ? '<span class="free-ribbon is-produced">担当</span>' : '',
    (e.isLover || e.cohabiting) ? `<span class="free-ribbon is-lover">${e.cohabiting ? '同居' : '恋人'}</span>` : '',
  ].join('');
  const live = e.isProduced ? evaluateFirstLiveReadiness(e) : null;
  const debutPlan = e.isProduced ? firstLivePlanStatus(state, e.idolId) : null;
  const known = e.met || e.isProduced;
  const memories = (e.memoryHooks || []).slice(-2).reverse();
  card.innerHTML = `
    <header class="free-idol-head">
      <div class="free-idol-portrait">${idolAvatarHtml(e.name, { size: 58, dim: !known })}${ribbons}</div>
      <div class="free-idol-title">
        <strong>${escapeXml(e.name)}</strong>
        <div class="free-idol-chips">
          <span class="free-chip is-tier">${escapeXml(tier.label)}</span>
          ${known ? `<span class="free-chip is-where">${escapeXml(rosterSourceLabel(locInfo))}</span>` : ''}
        </div>
        ${affectionMeterHtml(e, look.color)}
      </div>
    </header>
    <p class="free-idol-place">${known
      ? `<b>此刻</b>${escapeXml(place || '未知')}${locInfo?.activity ? `<span>${escapeXml(locInfo.activity)}</span>` : ''}`
      : `<b>常出没</b>${escapeXml(getSandboxLocation(SCOUT_PROFILES[e.idolId]?.locationId || 'toschool').label)}<span>还没有结识她</span>`}</p>
    ${e.isProduced ? `<div class="free-idol-stats">
      ${meterHtml('Vo', e.stats.Vo, 0, '#ff5d8f')}
      ${meterHtml('Da', e.stats.Da, 0, '#3fa7ff')}
      ${meterHtml('Vi', e.stats.Vi, 0, '#ffb531')}
      ${meterHtml('羁绊', e.bond ?? 0, e.bondCap ?? e.unlockedCap ?? 20, '#ff6b2b')}
      <p class="free-idol-live${live?.cleared ? ' is-cleared' : live?.ready ? ' is-ready' : ''}">初 Live · ${escapeXml(live?.cleared ? '已圆满通关' : debutPlan && debutPlan.step !== 'none' ? debutPlan.label : live?.reason || '')}</p>
    </div>` : ''}
    ${e.isProduced ? bondJournalHtml(e) : ''}
    ${memories.length ? `<ul class="free-idol-memories">${memories.map((m) => `<li>${escapeXml(m)}</li>`).join('')}</ul>` : ''}
    <footer class="free-idol-actions"></footer>
  `;
  // Stat meters have no maximum: scale them against the first-Live line of 240 total.
  card.querySelectorAll('.free-idol-stats .free-meter').forEach((meter, index) => {
    if (index > 2) return;
    const value = [e.stats.Vo, e.stats.Da, e.stats.Vi][index];
    const fill = meter.querySelector('b');
    if (fill) fill.style.width = `${Math.max(4, Math.min(100, Math.round((Number(value) || 0) / 120 * 100)))}%`;
  });
  const actions = card.querySelector('.free-idol-actions');
  if (debutPlan && !['none', 'cleared'].includes(debutPlan.step)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'free-idol-btn is-accent';
    btn.textContent = '筹备初次公演';
    btn.addEventListener('click', () => {
      $('freeRosterDialog').hidden = true;
      openQuests('main');
    });
    actions.append(btn);
  }
  if (e.isProduced) {
    const songBtn = document.createElement('button');
    songBtn.type = 'button';
    songBtn.className = 'free-idol-btn';
    songBtn.textContent = '主线任务（羁绊剧情 · 主打歌）';
    songBtn.addEventListener('click', () => {
      $('freeRosterDialog').hidden = true;
      openQuests('main');
    });
    actions.append(songBtn);
  }
  const ownedCountForIdol = shopItemsFor(e.name, 'outfit').filter((i) => i.owned || state.wardrobe?.owned?.[i.id]).length;
  if (ownedCountForIdol > 1) {
    const wearBtn = document.createElement('button');
    wearBtn.type = 'button';
    wearBtn.className = 'free-idol-btn';
    wearBtn.textContent = `衣柜换装（${ownedCountForIdol}套）`;
    wearBtn.addEventListener('click', () => {
      $('freeRosterDialog').hidden = true;
      openClothingShop({ mode: 'wardrobe', idolName: e.name });
    });
    actions.append(wearBtn);
  }
  if (!actions.children.length) actions.remove();
  return card;
}

function relationStrokeColor(edge) {
  if (edge.tension >= 45) return '#7c5cff'; // 竞争 / 心结
  if (edge.affinity >= 65) return '#ff6b2b'; // 亲密挚友
  if (edge.affinity >= 35) return '#f59e0b'; // 友好搭档
  return '#c4b5aa'; // 普通同学
}

function relationPairHtml(idA, idB, tagIcon = '↔') {
  const nameA = relationIdolLabel(idA);
  const nameB = relationIdolLabel(idB);
  return `<span class="free-rel-pair">${idolAvatarHtml(nameA, { size: 30 })}<i>${tagIcon}</i>${idolAvatarHtml(nameB, { size: 30 })}</span>`;
}

function renderRelationsView() {
  const host = $('freeRelationsView');
  if (!host) return;
  host.replaceChildren();
  const { nodes, edges } = listRelationsForGraph(state);

  const news = (state.dailyRelationNews || []).slice(0, 3);
  if (news.length) {
    const newsBox = document.createElement('div');
    newsBox.className = 'free-rel-news';
    newsBox.innerHTML = `<strong>近期校园关系小闻</strong>${news.map((n) => `<div><em>第 ${n.day} 日</em>${escapeXml(n.text)}</div>`).join('')}`;
    host.append(newsBox);
  }

  const layout = document.createElement('div');
  layout.className = 'free-rel-layout';
  const graphBox = document.createElement('div');
  graphBox.className = 'free-rel-graph-box';

  const size = 460;
  const cx = size / 2;
  const cy = size / 2;
  const ring = 176;
  const posById = new Map();
  nodes.forEach((n, idx) => {
    const angle = (-Math.PI / 2) + (idx / nodes.length) * Math.PI * 2;
    posById.set(n.id, { x: cx + Math.cos(angle) * ring, y: cy + Math.sin(angle) * ring });
  });
  const touches = (edge, id) => edge.idA === id || edge.idB === id;

  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('class', 'free-rel-svg');
  const defs = document.createElementNS(svgNS, 'defs');
  defs.innerHTML = `
    <radialGradient id="freeRelBg" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#fff6ec"/><stop offset="70%" stop-color="#fffaf5"/><stop offset="100%" stop-color="#fffaf5" stop-opacity="0"/>
    </radialGradient>
    <filter id="freeRelGlow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3"/></filter>`;
  svg.append(defs);
  const bg = document.createElementNS(svgNS, 'circle');
  bg.setAttribute('cx', String(cx));
  bg.setAttribute('cy', String(cy));
  bg.setAttribute('r', String(ring + 40));
  bg.setAttribute('fill', 'url(#freeRelBg)');
  svg.append(bg);
  const guide = document.createElementNS(svgNS, 'circle');
  guide.setAttribute('cx', String(cx));
  guide.setAttribute('cy', String(cy));
  guide.setAttribute('r', String(ring));
  guide.setAttribute('class', 'free-rel-orbit');
  svg.append(guide);

  // Links bow towards the centre, so neighbours' links do not run along the ring.
  const linkPath = (pA, pB) => {
    const mx = (pA.x + pB.x) / 2;
    const my = (pA.y + pB.y) / 2;
    const bend = 0.28;
    const qx = mx + (cx - mx) * bend;
    const qy = my + (cy - my) * bend;
    return `M${pA.x.toFixed(1)},${pA.y.toFixed(1)} Q${qx.toFixed(1)},${qy.toFixed(1)} ${pB.x.toFixed(1)},${pB.y.toFixed(1)}`;
  };
  const ordered = [...edges].sort((a, b) => (a.key === relSelectedKey) - (b.key === relSelectedKey));
  for (const edge of ordered) {
    const pA = posById.get(edge.idA);
    const pB = posById.get(edge.idB);
    if (!pA || !pB) continue;
    const touchesFocus = !relFocusIdolId || touches(edge, relFocusIdolId);
    const isSelected = edge.key === relSelectedKey;
    const color = relationStrokeColor(edge);
    const width = Math.max(1.6, Math.min(5, 1.3 + Math.max(0, edge.affinity) / 26));
    const d = linkPath(pA, pB);
    if (isSelected) {
      const glow = document.createElementNS(svgNS, 'path');
      glow.setAttribute('d', d);
      glow.setAttribute('class', 'free-rel-glow');
      glow.setAttribute('stroke', color);
      glow.setAttribute('stroke-width', String(width + 6));
      glow.setAttribute('filter', 'url(#freeRelGlow)');
      svg.append(glow);
    }
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('class', 'free-rel-link');
    path.setAttribute('stroke', color);
    path.setAttribute('stroke-width', String(isSelected ? width + 1.5 : width));
    path.setAttribute('stroke-opacity', isSelected ? '1' : (touchesFocus ? '0.72' : '0.1'));
    if (edge.tension >= 45) path.setAttribute('stroke-dasharray', '7 5');
    // A wide invisible twin makes thin links easy to click.
    const hit = document.createElementNS(svgNS, 'path');
    hit.setAttribute('d', d);
    hit.setAttribute('class', 'free-rel-hit');
    const select = () => { relSelectedKey = edge.key; renderRelationsView(); };
    hit.addEventListener('click', select);
    const title = document.createElementNS(svgNS, 'title');
    title.textContent = `${relationIdolShort(edge.idA)} ↔ ${relationIdolShort(edge.idB)} · ${edge.tag}`;
    hit.append(title);
    svg.append(path, hit);
  }

  const nodeR = 24;
  for (const node of nodes) {
    const p = posById.get(node.id);
    if (!p) continue;
    const name = relationIdolLabel(node.id);
    const look = idolLook(name);
    const isFocus = relFocusIdolId === node.id;
    const connected = !relFocusIdolId || isFocus || edges.some((e) => touches(e, relFocusIdolId) && touches(e, node.id));
    const g = document.createElementNS(svgNS, 'g');
    g.setAttribute('class', `free-rel-node${isFocus ? ' is-focus' : ''}`);
    g.setAttribute('opacity', connected ? '1' : '0.3');
    g.setAttribute('tabindex', '0');
    g.setAttribute('role', 'button');
    g.setAttribute('aria-label', `${name}的关系`);
    const r = isFocus ? nodeR + 5 : nodeR;
    const clipId = `freeRelClip-${node.id}`;
    const clip = document.createElementNS(svgNS, 'clipPath');
    clip.setAttribute('id', clipId);
    const clipCircle = document.createElementNS(svgNS, 'circle');
    clipCircle.setAttribute('cx', p.x.toFixed(1));
    clipCircle.setAttribute('cy', p.y.toFixed(1));
    clipCircle.setAttribute('r', String(r - 2));
    clip.append(clipCircle);
    defs.append(clip);
    const halo = document.createElementNS(svgNS, 'circle');
    halo.setAttribute('cx', p.x.toFixed(1));
    halo.setAttribute('cy', p.y.toFixed(1));
    halo.setAttribute('r', String(r + (isFocus ? 5 : 2.5)));
    halo.setAttribute('fill', isFocus ? look.color : '#ffffff');
    halo.setAttribute('class', 'free-rel-halo');
    const face = document.createElementNS(svgNS, 'circle');
    face.setAttribute('cx', p.x.toFixed(1));
    face.setAttribute('cy', p.y.toFixed(1));
    face.setAttribute('r', String(r));
    face.setAttribute('fill', look.color);
    face.setAttribute('stroke', look.color);
    face.setAttribute('stroke-width', '2.5');
    g.append(halo, face);
    if (look.avatar) {
      const img = document.createElementNS(svgNS, 'image');
      img.setAttribute('href', look.avatar);
      img.setAttribute('x', (p.x - r).toFixed(1));
      img.setAttribute('y', (p.y - r).toFixed(1));
      img.setAttribute('width', String(r * 2));
      img.setAttribute('height', String(r * 2));
      img.setAttribute('clip-path', `url(#${clipId})`);
      img.setAttribute('preserveAspectRatio', 'xMidYMid slice');
      g.append(img);
    }
    if (state.roster?.[node.id]?.isProduced) {
      const star = document.createElementNS(svgNS, 'text');
      star.setAttribute('x', (p.x + r * 0.72).toFixed(1));
      star.setAttribute('y', (p.y - r * 0.62).toFixed(1));
      star.setAttribute('class', 'free-rel-star');
      star.textContent = '★';
      g.append(star);
    }
    const label = document.createElementNS(svgNS, 'text');
    label.setAttribute('x', p.x.toFixed(1));
    label.setAttribute('y', (p.y + r + 15).toFixed(1));
    label.setAttribute('class', 'free-rel-label');
    label.textContent = node.short;
    g.append(label);
    const focus = () => {
      relFocusIdolId = relFocusIdolId === node.id ? '' : node.id;
      const firstMatch = edges.find((e) => !relFocusIdolId || touches(e, relFocusIdolId));
      relSelectedKey = firstMatch?.key || '';
      renderRelationsView();
    };
    g.addEventListener('click', focus);
    g.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); focus(); }
    });
    svg.append(g);
  }

  const legend = document.createElement('div');
  legend.className = 'free-rel-legend';
  legend.innerHTML = [
    '<span><i style="background:#ff6b2b"></i>亲密挚友</span>',
    '<span><i style="background:#f59e0b"></i>友好搭档</span>',
    '<span><i class="is-dash" style="color:#7c5cff"></i>竞争 / 心结</span>',
    '<span class="is-hint">点头像聚焦，点连线看详情</span>',
  ].join('');
  graphBox.append(svg, legend);

  const panel = document.createElement('div');
  panel.className = 'free-rel-panel';
  const visibleEdges = relFocusIdolId ? edges.filter((e) => touches(e, relFocusIdolId)) : edges;
  const activeEdge = visibleEdges.find((e) => e.key === relSelectedKey) || visibleEdges[0] || null;
  if (relFocusIdolId) {
    const focusName = relationIdolLabel(relFocusIdolId);
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'free-rel-focus-chip';
    chip.innerHTML = `${idolAvatarHtml(focusName, { size: 26 })}<span>只看${escapeXml(focusName)}的关系</span><b>×</b>`;
    chip.addEventListener('click', () => { relFocusIdolId = ''; renderRelationsView(); });
    panel.append(chip);
  }
  if (activeEdge) {
    relSelectedKey = activeEdge.key;
    const detail = document.createElement('div');
    detail.className = 'free-rel-detail';
    const affPct = Math.max(0, Math.min(100, Math.round((activeEdge.affinity + 100) / 2)));
    const tenPct = Math.max(0, Math.min(100, activeEdge.tension));
    const icon = activeEdge.tension >= 45 ? '⚡' : activeEdge.affinity >= 65 ? '♥' : '↔';
    const histHtml = activeEdge.history?.length
      ? `<ul class="free-rel-history">${activeEdge.history.slice().reverse().map((h) => `<li>${escapeXml(h)}</li>`).join('')}</ul>`
      : '<p class="free-rel-empty">还没有特别的记录。带她们多同场相处，就会留下共同的回忆。</p>';
    const nameA = relationIdolLabel(activeEdge.idA);
    const nameB = relationIdolLabel(activeEdge.idB);
    detail.innerHTML = `
      <div class="free-rel-duo">
        <figure>${idolAvatarHtml(nameA, { size: 60 })}<figcaption>${escapeXml(nameA)}</figcaption></figure>
        <span class="free-rel-duo-icon" style="color:${relationStrokeColor(activeEdge)}">${icon}</span>
        <figure>${idolAvatarHtml(nameB, { size: 60 })}<figcaption>${escapeXml(nameB)}</figcaption></figure>
      </div>
      <span class="free-rel-tag">${escapeXml(activeEdge.tag)}</span>
      <div class="free-rel-bars">
        ${meterHtml('亲密默契', activeEdge.affinity, 0, '#ff6b2b').replace(/width:\d+%/, `width:${affPct}%`)}
        ${meterHtml('竞争张力', activeEdge.tension, 0, '#7c5cff').replace(/width:\d+%/, `width:${tenPct}%`)}
      </div>
      ${histHtml}
    `;
    panel.append(detail);
  }
  const list = document.createElement('div');
  list.className = 'free-rel-list';
  for (const edge of visibleEdges) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = `free-rel-item${edge.key === relSelectedKey ? ' is-active' : ''}`;
    item.style.setProperty('--link', relationStrokeColor(edge));
    item.innerHTML = `
      ${relationPairHtml(edge.idA, edge.idB)}
      <span class="free-rel-item-text"><strong>${escapeXml(relationIdolShort(edge.idA))} · ${escapeXml(relationIdolShort(edge.idB))}</strong><small>${escapeXml(edge.tag)}</small></span>
      <span class="free-rel-item-nums"><b>亲密 ${edge.affinity}</b><b>张力 ${edge.tension}</b></span>
    `;
    item.addEventListener('click', () => { relSelectedKey = edge.key; renderRelationsView(); });
    list.append(item);
  }
  panel.append(list);
  layout.append(graphBox, panel);
  host.append(layout);
}

function renderRosterModal() {
  const grid = $('freeRosterGrid');
  const relView = $('freeRelationsView');
  if (rosterFilter === 'relations') {
    grid.hidden = true;
    if (relView) relView.hidden = false;
    renderRelationsView();
    return;
  }
  grid.hidden = false;
  if (relView) relView.hidden = true;
  const allLocs = resolveFreeWorldLocations(state, { l1Resolver: resolveRealL1 });
  grid.replaceChildren();
  grid.classList.add('free-idol-grid');
  const entries = Object.values(state.roster || {}).filter((e) => {
    if (rosterFilter === 'produced') return e.isProduced;
    if (rosterFilter === 'met') return e.met;
    if (rosterFilter === 'lover') return e.isLover || e.cohabiting;
    return true;
  });
  // 担当 first, then by affection; idols not met yet last.
  entries.sort((a, b) => (Number(b.isProduced) - Number(a.isProduced))
    || (Number(b.met || b.isProduced) - Number(a.met || a.isProduced))
    || ((Number(b.affection) || 0) - (Number(a.affection) || 0)));
  if (!entries.length) {
    const empty = document.createElement('p');
    empty.className = 'free-idol-empty';
    empty.textContent = rosterFilter === 'produced' ? '还没有担当。结识偶像后，在她名字旁点「劝诱」。'
      : rosterFilter === 'lover' ? '还没有恋人。' : '还没有结识任何偶像，去学园里走走吧。';
    grid.append(empty);
    return;
  }
  for (const e of entries) grid.append(rosterCard(e, allLocs[e.idolId]));
}

function renderSetupScreen() {
  const idolsEl = $('freeStartIdols');
  idolsEl.replaceChildren();
  for (const idol of FREE_SANDBOX_CAST) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `free-pill-btn${setupPickedIdol === idol.id ? ' is-active' : ''}`;
    btn.textContent = idol.name;
    btn.addEventListener('click', () => {
      setupPickedIdol = idol.id;
      renderSetupScreen();
    });
    idolsEl.append(btn);
  }
  idolsEl.hidden = setupStartMode !== 'picked';
  $('freeStartModeNote').textContent = setupStartMode === 'picked'
    ? '直接选一位偶像当你的第一位担当，从家教室和她一起开始。之后仍可以结识、邀请更多偶像。'
    : '从上学路出发，还没有担当。在学园里结识偶像、熟悉起来后，再邀请她成为你的担当。';
  $('freeRomanceNote').textContent = setupRomanceMode === 'poly'
    ? '可以同时和多位偶像发展亲密关系，撞见时会有吃醋和修罗场。'
    : '同一存档只能和一位偶像成为恋人，其他人最多是挚友。';
}

let dailyQuestBusy = false;

/**
 * Top up the daily 5-quest side pool (SNS-clue + hidden location-trigger).
 * Preserves all unfinished quests; uses a 1-shot AI batch call when API is ready
 * and fills any remaining slots with varied procedural templates so the pool is always 5.
 */
async function ensureDailySideQuests({ quiet = false } = {}) {
  if (dailyQuestBusy || !state) return;
  const missing = Math.max(0, DAILY_SIDE_QUEST_TARGET - countOpenSideQuests(state));
  if (missing === 0) return;
  dailyQuestBusy = true;
  try {
    let aiQuests = [];
    const settings = collectChatSettingsFor('dailyQuests');
    if (chatTransport(settings).ready) {
      await worldbookReady;
      try {
        const prompt = buildDailyQuestBatchPrompt(state, missing);
        const res = await localBridge.send(prompt, {
          settings,
          useHistory: false,
          timeoutMs: 0,
          maxTokens: 3200,
          systemPrompt: '你是初星自由沙盒的每日支线架构师，只输出合法 JSON 数组，严禁输出程序术语或 Markdown 围栏。',
          requestProtocol: 'standard',
          expectBeats: false,
        });
        aiQuests = parseDailyQuestBatch(res?.rawText || res?.text || '');
      } catch {
        aiQuests = [];
      }
    }
    const filled = replenishDailySideQuests(state, { aiQuests, target: DAILY_SIDE_QUEST_TARGET });
    if (filled.added.length) {
      state = writeFreeSandboxSave(syncAllActiveQuestSchedules(filled.state));
      renderHud();
      if (!$('freeQuestDialog')?.hidden) renderQuestModal();
      if (!quiet) {
        app.setChatStatus(`今日补充了 ${filled.added.length} 个新支线（${filled.snsAdded} 条在初星圈有线索，${filled.hiddenAdded} 个藏在校园各处等你偶遇）！`);
      }
    }
  } finally {
    dailyQuestBusy = false;
  }
}

function enterSandbox(initialState) {
  storySummaryRetryAt = 0;
  state = syncAllActiveQuestSchedules(ensureBondBreakthroughQuests(initialState).state);
  state = pinPresentActors(state, state.currentLocationId, { l1Resolver: resolveRealL1 });
  state = writeFreeSandboxSave(state);
  $('freeStart').hidden = true;
  renderHud();
  renderGuide();
  if (countOpenSideQuests(state) < DAILY_SIDE_QUEST_TARGET) {
    void ensureDailySideQuests({ quiet: true });
  }
  if (!state.guide?.introSeen) playOpening();
  else presentLocationScene();
}

function setBadge(id, count) {
  const el = $(id);
  if (!el) return;
  el.hidden = !count;
  el.textContent = count ? String(count) : '';
}

// ---- Opening scene and starter checklist (sandbox-free-guide.js) ------------------
function currentWhereabouts() {
  // Full resolution (companions, stays, appointments over the timetable): a picked 担当 walks with
  // the producer, so she is here, not at her timetable spot.
  return idolWhereabouts(state, resolveFreeWorldLocations(state, { l1Resolver: resolveRealL1 }), (id) => getSandboxLocation(id)?.label || '', {
    excludeLocationId: state.currentLocationId,
    limit: 3,
  });
}

function guideOptions() {
  return { stHost: isSillyTavernHost() };
}

function playOpening() {
  const lead = Object.values(state.roster || {}).find((entry) => entry.isProduced) || null;
  // Orientation with Asari-sensei takes place in the Producer Classroom.
  const classroomBg = locationBackgroundNow('home_classroom');
  const script = openingScript(state, {
    background: classroomBg,
    lead: lead ? { name: lead.name } : null,
    whereabouts: currentWhereabouts(),
    stHost: isSillyTavernHost(),
  });
  state = writeFreeSandboxSave(markIntroSeen(state));
  void playScript(script, { autoplay: true, mode: 'opening' });
  renderGuide();
}

let guideCollapsed = false;

function aiReady() {
  try {
    return Boolean(chatTransport(collectChatSettings()).ready);
  } catch {
    return false;
  }
}

function guideHint(step) {
  if (step.key === 'move') {
    const seen = currentWhereabouts();
    if (seen.length) return `${step.hint} 此刻${seen.map((w) => `${w.short}在${w.place}`).join('，')}。`;
  }
  if (step.key === 'talk' && !aiReady()) {
    return '和偶像对话需要 AI：先在菜单的「设置」里填好 AI 接口。暂时没有的话可以先跳过这一步。';
  }
  return step.hint;
}

function guideButton(step) {
  const go = document.createElement('button');
  go.type = 'button';
  if (step.action === 'profile') {
    go.textContent = '打开个人档案';
    go.addEventListener('click', openProfileDialog);
  } else if (step.action === 'settings') {
    go.textContent = '打开设置';
    go.addEventListener('click', openSettingsDialog);
  } else if (step.action === 'map') {
    go.textContent = '打开学园地图';
    go.addEventListener('click', openMap);
  } else if (step.action === 'roster') {
    go.textContent = '打开名录';
    go.addEventListener('click', openRoster);
  } else if (step.key === 'talk' && !aiReady()) {
    go.textContent = '跳过这一步';
    go.addEventListener('click', () => guideTick('talk'));
  } else if (step.key === 'talk') {
    go.textContent = '去输入框';
    go.addEventListener('click', hud.chat);
  } else {
    return null;
  }
  return go;
}

function renderGuide() {
  const card = $('freeGuideCard');
  if (!card) return;
  const opts = guideOptions();
  if (!state || !guideActive(state, opts)) {
    card.hidden = true;
    return;
  }
  const steps = guideSteps(state, opts);
  const current = nextGuideStep(state, opts);
  card.hidden = false;
  card.classList.toggle('is-collapsed', guideCollapsed);
  const toggle = $('freeGuideToggle');
  toggle.textContent = guideCollapsed ? '+' : '−';
  toggle.setAttribute('aria-expanded', String(!guideCollapsed));
  toggle.setAttribute('aria-label', guideCollapsed ? '展开开局引导' : '收起开局引导');
  $('freeGuideProgress').textContent = `${steps.filter((step) => step.done).length} / ${steps.length}`;
  const list = $('freeGuideList');
  list.replaceChildren();
  for (const step of steps) {
    const li = document.createElement('li');
    const isCurrent = current?.key === step.key;
    li.className = step.done ? 'is-done' : isCurrent ? 'is-current' : '';
    const title = document.createElement('strong');
    title.textContent = step.title;
    li.append(title);
    if (isCurrent) {
      const hint = document.createElement('p');
      hint.textContent = guideHint(step);
      li.append(hint);
      const go = guideButton(step);
      if (go) li.append(go);
    }
    list.append(li);
  }
}

/** Tick off a guide step; announces the next one unless `quiet` (the caller has its own status). */
function guideTick(key, { quiet = false } = {}) {
  if (!state) return;
  const opts = guideOptions();
  const res = markGuide(state, key, opts);
  if (!res.changed) return;
  state = writeFreeSandboxSave(res.state);
  if (res.completed) {
    app.setChatStatus(`开局引导完成！奖励 ${res.rewardCoins} 初星币。接下来就按你的节奏过学园生活吧。`);
  } else if (!quiet) {
    const next = nextGuideStep(state, opts);
    if (next) app.setChatStatus(`引导：${next.title}`);
  }
  renderHud();
  renderGuide();
}

function closeMenu() {
  hud.close();
}

$('freeReplayIntroBtn').addEventListener('click', () => {
  closeMenu();
  if (state) playOpening();
});
$('freeShowGuideBtn').addEventListener('click', () => {
  closeMenu();
  if (!state?.guide) return;
  state = writeFreeSandboxSave({ ...state, guide: { ...state.guide, dismissed: false } });
  guideCollapsed = false;
  renderGuide();
  if (guideActive(state, guideOptions())) hud.open('freeGuide');
  else app.setChatStatus('开局引导的步骤都已完成。');
});
$('freeGuideToggle').addEventListener('click', () => {
  guideCollapsed = !guideCollapsed;
  renderGuide();
});
$('freeGuideDismiss').addEventListener('click', () => {
  state = writeFreeSandboxSave(dismissGuide(state));
  renderGuide();
  app.setChatStatus('已关闭开局引导，可以在右上角菜单里重新打开。');
});

// ---- Phone: LINE, 初星圈 (quest clues), Hatsuboshi Today (whereabouts), music ----------
const FREE_PHONE_APPS = ['line', 'sns', 'today', 'music'];
let lineUnread = false;

function phoneLead() {
  const roster = Object.values(state?.roster || {});
  return roster.find((entry) => entry.isProduced) || roster.find((entry) => entry.met) || null;
}

/** The save's phone, with every idol the producer has met already in LINE. */
function freePhoneState() {
  let phone = normalizePhoneState(state?.phone, { defaultIdol: phoneLead()?.name || '藤田琴音' });
  for (const entry of Object.values(state?.roster || {})) {
    if (entry.met || entry.isProduced) phone = addPhoneFriend(phone, entry.name).phone;
  }
  return phone;
}

/** Unrecorded clue posts (with the record button), then the recorded ones, newest first. */
function freeSnsFeedPosts() {
  const clock = formatFreeClock(state.clockMinutes).replace(/^\S+\s/, '');
  const photos = (state.photoPosts || []).map((p) => ({
    key: `photo:${p.id}`,
    id: p.id,
    kind: 'idol_night',
    author: activeProducerProfile().name || '制作人',
    idolName: p.idolName,
    text: p.caption || `和 ${p.idolName} 在${p.locationLabel}拍的新照片 ✨`,
    time: p.day === state.day ? (p.timeLabel || clock) : `第${p.day}日`,
    note: `${p.idolName} · ${p.locationLabel}`,
    photoDataUrl: p.photoDataUrl,
    idolReaction: p.idolReaction,
    replies: p.comments || [],
    canLike: true,
    likes: p.likes,
    liked: Boolean(p.liked),
  }));
  const open = questSnsPosts(state).map((post) => ({
    key: `quest:${post.questId}:${post.stepId}`,
    id: post.questId,
    author: post.author,
    text: post.text,
    time: clock,
    note: post.questTitle,
    clueNote: '记下这条线索，任务会推进到下一步。',
    actionLabel: '记下这条线索',
    canLike: false,
  }));
  const openKeys = new Set(open.map((post) => post.key));
  const recorded = [...(state.snsArchive || [])].reverse()
    .filter((item) => !openKeys.has(item.key))
    .map((item) => ({
      key: item.key,
      id: item.questId,
      author: item.author,
      text: item.text,
      time: item.day === state.day ? item.time : `第${item.day}日`,
      note: item.questTitle,
      clueNote: `已记下${item.day === state.day ? '' : `（第${item.day}日）`}，进度看右上角「任务」。`,
      canLike: false,
    }));
  return [...photos, ...open, ...recorded];
}

function freeTodayFeed() {
  const clock = formatFreeClock(state.clockMinutes).replace(/^\S+\s/, '');
  const weather = weatherForDay(state.day);
  const items = [{ key: `today:${state.day}`, time: `第${state.day}日`, text: `${weekdayForDay(state.day).label}，${weather.label}。`, note: '天气' }];
  const locations = resolveFreeWorldLocations(state, { l1Resolver: resolveRealL1 });
  for (const [idolId, info] of Object.entries(locations)) {
    const entry = state.roster?.[idolId];
    if (!entry?.met && !entry?.isProduced) continue;
    const place = getSandboxLocation(info.locationId)?.label || '';
    items.push({ key: `today:${idolId}`, time: clock, text: `${entry.name}在${place}${info.activity ? `，${info.activity}` : ''}。`, note: '去向' });
  }
  if (items.length === 1) {
    items.push({ key: 'today:hint', time: clock, text: '结识偶像后，这里会显示她们此刻在哪里、在做什么。', note: '提示' });
  }
  for (const quest of (state.quests || []).filter((q) => q.status === 'active')) {
    const step = quest.steps?.[quest.currentStepIndex];
    if (step) items.push({ key: `today:quest:${quest.id}`, time: '任务', text: `${quest.title}：${step.summary}`, note: '进行中' });
  }
  return items;
}

function unseenSnsCount() {
  const seen = new Set(state?.snsSeen || []);
  return freeSnsFeedPosts().filter((post) => post.actionLabel && !seen.has(post.key)).length;
}

function renderPhoneBadge() {
  if (!state) return;
  const count = unseenSnsCount() + (lineUnread ? 1 : 0);
  setBadge('freePhoneBadge', count);
}

function lineContextFor(name) {
  const idolId = canonicalFreeIdolId(name);
  const entry = state?.roster?.[idolId];
  const here = getSandboxLocation(state.currentLocationId)?.label || '';
  const where = idolId ? resolveFreeWorldLocations(state, { l1Resolver: resolveRealL1 })[idolId] : null;
  const profile = activeProducerProfile();
  return [
    `【自由沙盒现状】第${state.day}日 ${formatFreeClock(state.clockMinutes)}，制作人在${here}。`,
    profile.name ? `制作人名称：${profile.name}。` : '',
    profile.bio ? `制作人额外设定：${profile.bio}` : '',
    entry ? `她与制作人的关系：${relationTierFor(entry).label}，好感 ${entry.affection}${entry.isProduced ? '；她是制作人的担当' : '；她还不是制作人的担当'}。` : '',
    where ? `她此刻在${getSandboxLocation(where.locationId)?.label || ''}${where.activity ? `（${where.activity}）` : ''}。` : '',
    entry ? debutContextLine(entry, { day: state.day, clockMinutes: state.clockMinutes }).trim() : '',
    '【手机约见面规则】如果制作人在消息里约你去某个具体地点见面（例如图书馆、声乐练习室、食堂、咖啡馆等），且你答应前往，请在回复里自然写出那个地点的名字（例如“好呀，我现在就去图书馆等你”），系统会自动把你安排过去。',
  ].filter(Boolean).join('\n');
}

const PHONE_REFUSE_RE = /不去|没空|没时间|不行|改天|下次吧|太忙|去不了|不了吧/;

function maybeScheduleFromPhoneLine(idolName, replyText) {
  if (!state || !idolName) return;
  const reply = String(replyText || '').trim();
  if (!reply || PHONE_REFUSE_RE.test(reply)) return;
  const thread = state.phone?.messages?.[idolName] || [];
  const lastUser = [...thread].reverse().find((m) => m.role === 'user')?.text || '';

  // Check destination in idol's reply first, then fall back to producer's invitation message.
  let intent = resolveLocationIntent(reply);
  if (intent.kind !== 'exact' && /来|去|见|等|到|过来|汇合|碰面/.test(lastUser)) {
    intent = resolveLocationIntent(lastUser);
  }
  if (intent.kind !== 'exact') return;
  // Require movement/meeting cue in either user invite or idol reply so casual mentions don't relocate her.
  if (!/来|去|见|等|过来|汇合|碰面|出发|过去|这就/.test(`${lastUser} ${reply}`)) return;

  const res = scheduleIdolMeeting(state, idolName, intent.locationId, {
    activity: `应制作人手机消息来到${intent.label}等你`,
  });
  if (!res.ok) return;
  state = writeFreeSandboxSave(res.state);
  renderHud();
  app.setChatStatus(`📱 ${idolName}已答应前往「${res.locationLabel}」等你！`);
}

// 初星速达 rider mini-program (inside 初星兼职 → 外卖骑手). Orders come from the four food shops;
// 导航 closes the phone and walks there, and arriving at a pickup/drop-off reopens the app.
// var, not let: moveToLocation can run before this line during boot.
var riderNavPending = ''; // eslint-disable-line no-var

const freeRiderApp = createRiderMiniProgram({
  getState: () => state,
  setState: (next, message = '') => {
    state = writeFreeSandboxSave(next);
    renderHud();
    if (message) app.setChatStatus(`🛵 ${message}`);
  },
  onNavigate: (locationId) => {
    if (!state || !locationId) return;
    riderNavPending = locationId;
    freePhone.close();
    if (state.currentLocationId === locationId) riderArrived(locationId);
    else moveToLocation(locationId);
  },
  isRainy: () => /雨/.test(weatherForDay(state?.day || 1)?.label || ''),
  idolAvatar: (name) => idolLook(name).avatar,
  onExit: () => freePartTimeApp.closeMiniProgram(),
});

function riderArrived(locationId) {
  const due = (state?.rider?.active || []).find((order) => riderOrderTarget(order) === locationId);
  const fromNav = riderNavPending === locationId;
  riderNavPending = '';
  if (!due) return;
  const shop = riderShop(due.shopId);
  const step = due.status === 'picked' ? `把${shop?.name || ''}的餐交给${due.recipient}` : `在${shop?.name || ''}取餐`;
  if (!fromNav) {
    app.setChatStatus(`🛵 到了配送点，打开手机「初星兼职 → 初星速达」${step}。`);
    return;
  }
  // Let the arrival scene start first, then bring the rider app back up on the order.
  setTimeout(() => {
    if (!state || state.currentLocationId !== locationId) return;
    freePhone.open('parttime');
    freePartTimeApp.openMiniProgram('delivery');
    freePhone.refresh();
  }, 700);
}

// 初星兼职: job list and detail pages. 快餐店员工 opens the 星汉堡 counter minigame;
// 外卖骑手 opens the 初星速达 mini-program; 神秘打工 still shows 「玩法制作中」.
// 神秘打工: a night shift at VA-11 HALL-A. Runs only where the local crossover folder and
// its game art are served (see va11-crossover/, kept out of the repo).
var va11Available = false; // eslint-disable-line no-var
checkVa11Available().then((ok) => { va11Available = ok; });

// The VA-11 regulars are played by the sandbox's own AI connection. No max_tokens (see memory).
// Settings are read per request, so fixing the API in 设置 mid-shift takes effect on 重试.
function va11AiBridge() {
  return {
    get ready() { return chatTransport(collectChatSettingsFor('va11')).ready; },
    request: async (messages, signal) => {
      const transport = chatTransport(collectChatSettingsFor('va11'));
      const res = await transport.fetch(transport.url, {
        method: 'POST',
        headers: transport.headers,
        signal,
        body: JSON.stringify({ model: transport.model, messages, temperature: 0.9 }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error?.message || `接口返回 ${res.status}`);
      const choice = json?.choices?.[0];
      const text = String(choice?.message?.content || '');
      if (!text.trim()) throw new Error(choice?.finish_reason === 'length' ? '回复被截断（达到了接口的输出上限）' : 'AI 没有返回内容');
      return text;
    },
  };
}

function startVa11Job() {
  if (!va11Available) return '这份委托需要本机的 VA-11 HALL-A 素材，暂时去不了。';
  freePhone.close();
  const clockAtStart = state.clockMinutes;
  const visits = (state.partTimeRecords || []).filter((rec) => rec.jobId === 'mystery').length + 1;
  const profile = activeProducerProfile();
  const pending = resumableVa11Shift(state);
  const shiftDay = state.day;
  const clearPending = () => { if (state?.va11Shift) state = writeFreeSandboxSave({ ...state, va11Shift: null }); };
  const producerName = profile.name || state.producerProfile?.name || '制作人';
  // A resumed night already has its guests (cameo included) in the snapshot.
  const picked = pending ? null : pickVa11Cameo({ cast: FREE_SANDBOX_CAST, roster: state.roster || {}, visits });
  const cameo = picked && {
    code: picked.code,
    name: picked.name,
    relation: picked.isLead
      ? `她是${producerName}现在负责的担当偶像`
      : picked.met ? `${producerName}在学园里认识她，打过不少交道` : `她在学园里见过这位制作人，但还不太熟`,
    lore: va11IdolLore(tavernBook, picked.name, { userName: producerName }),
  };
  startVa11Shift({
    producerName: profile.name || state.producerProfile?.name || '',
    producerBio: profile.bio || '',
    leadIdol: Object.values(state.roster || {}).find((entry) => entry.isProduced)?.name || '',
    day: state.day,
    visits,
    firstVisit: visits === 1,
    ai: va11AiBridge(),
    resume: pending?.snapshot || null,
    cameo,
    // Keep the latest snapshot in the save, so the night survives × and even a page reload.
    onProgress: (snapshot) => {
      if (!state || state.day !== shiftDay) return;
      state = writeFreeSandboxSave({ ...state, va11Shift: { day: shiftDay, snapshot } });
    },
    onFinish: (result) => {
      if (!state) return;
      clearPending();
      const coins = Math.max(0, Math.round(Number(result.coins) || 0));
      const minutes = Math.max(0, 23 * 60 + 45 - clockAtStart);
      const idols = Array.isArray(result.idols) ? result.idols.filter(Boolean) : [];
      const note = `VA-11 HALL-A · 服务 ${result.served || 0} 位${idols.length ? ` · 遇到${idols.join('、')}` : ''}${result.quit ? ' · 提前收工' : ''}`;
      state = writeFreeSandboxSave(finishPartTimeShift(state, { jobId: 'mystery', coins, energy: 40, minutes, note }));
      renderHud();
      app.setChatStatus(idols.length
        ? `从一家叫「VA-11 HALL-A」的酒吧回来了。${idols.join('、')}也在那里……明天见面要不要问问她？钱包倒是真的多了 ${coins} 币。`
        : `从一家叫「VA-11 HALL-A」的酒吧回来了。刚才那是梦吗……钱包倒是真的多了 ${coins} 币。`);
    },
    onQuit: (reason) => {
      if (!state) return;
      if (reason !== 'forced') clearPending();
      if (reason === 'forced' && resumableVa11Shift(state)) {
        app.setChatStatus('你推门溜了出来，又站在熟悉的街上。那扇门好像还开着——今晚 23:45 前从「神秘打工」回去，就能接着上班。');
        freePartTimeApp?.refresh?.();
        return;
      }
      app.setChatStatus(reason === 'forced'
        ? '你逃也似的离开了那家霓虹灯酒吧。回过神来，又站在熟悉的街上。'
        : '还没开工就溜了。那位叫 Dana 的老板好像也没在意。');
    },
  });
  return true;
}

function startPartTimeJob(jobId) {
  if (!state) return false;
  if (jobId === 'mystery') return startVa11Job();
  if (jobId !== 'fastfood') return false;
  freePhone.close();
  startFastfoodShift({
    onFinish: (result) => {
      if (!state) return;
      const vips = result.vipEncounters || [];
      const note = [`${result.orders} 单`, `评价 ${result.rank}`, vips.length ? `遇到${vips.join('、')}` : ''].filter(Boolean).join(' · ');
      state = writeFreeSandboxSave(finishPartTimeShift(state, { jobId: 'fastfood', coins: result.earned, energy: 25, minutes: 60, note }));
      renderHud();
      const met = vips.length ? `，还碰到了${vips.join('、')}来光顾` : '';
      app.setChatStatus(`在星汉堡打了一小时工：出餐 ${result.orders} 单，评价 ${result.rank}，收入 ${result.earned} 币（底薪 ${result.wage} + 小费 ${result.tips}）${met}。`);
    },
  });
  return true;
}

const freePartTimeApp = createPartTimeApp({
  getStatus: () => (state ? {
    coins: state.coins,
    energy: state.energy,
    maxEnergy: state.maxEnergy,
    clockMinutes: state.clockMinutes,
    day: state.day,
    weather: weatherForDay(state.day)?.label || '',
    locationId: state.currentLocationId,
    locationLabel: (id) => getSandboxLocation(id)?.label || '',
    resumeJobId: va11Available && resumableVa11Shift(state) ? 'mystery' : '',
  } : {}),
  getRecords: () => state?.partTimeRecords || [],
  onStart: (jobId) => startPartTimeJob(jobId),
  onNavigate: (locationId) => {
    if (!state) return;
    freePhone.close();
    moveToLocation(locationId);
  },
  miniPrograms: { delivery: freeRiderApp },
});

let giftModalIdolId = '';

function closeGiftModal() {
  giftModalIdolId = '';
  const modal = $('freeGiftModal');
  if (modal) modal.hidden = true;
}

function renderGiftModal() {
  const modal = $('freeGiftModal');
  if (!modal || !state || !giftModalIdolId) return;
  const entry = state.roster?.[giftModalIdolId];
  if (!entry) { closeGiftModal(); return; }
  const shop = state.shop || {};
  const inv = shop.inventory || {};
  const givenToday = Number(shop.giftToday?.[giftModalIdolId]) || 0;
  const mem = shop.giftMemory?.[giftModalIdolId] || {};
  const perfume = activePerfumeBuff(shop, state.day);

  const gifts = Object.entries(inv)
    .map(([id, qty]) => ({ item: shopItemById(id), qty: Number(qty) || 0 }))
    .filter((r) => r.item && r.item.kind === 'gift' && r.qty > 0);

  const rowsHtml = gifts.length
    ? gifts.map(({ item, qty }) => {
      const knownTier = mem[item.id];
      const prefHtml = knownTier && GIFT_TIER_META[knownTier]
        ? `<span class="free-gift-pref is-${knownTier}">${escapeXml(GIFT_TIER_META[knownTier].badge)}</span>`
        : '<span class="free-gift-pref is-unknown">？ 未知喜好</span>';
      const limitReached = givenToday >= DAILY_GIFT_LIMIT_PER_IDOL;
      return `<div class="free-gift-row">
        <div>
          <strong>${escapeXml(item.name)} <em>×${qty}</em>${prefHtml}</strong>
          <small>${escapeXml(item.desc || '')}</small>
        </div>
        <button type="button" class="free-gift-send" data-gift-send="${escapeXml(item.id)}"${limitReached ? ' disabled' : ''}>送出</button>
      </div>`;
    }).join('')
    : `<div class="free-gift-empty">
        <p>背包里还没有礼物。去手机「星选商城」买几件不同风格的礼物来猜她的喜好吧！</p>
        <button type="button" class="free-gift-send" data-gift-open-shop>打开星选商城买礼物</button>
      </div>`;

  modal.innerHTML = `<div class="free-gift-card">
    <header class="free-gift-head">
      <div>
        <h3>送礼物给 ${escapeXml(entry.name)}</h3>
        <p>今日已送 ${givenToday}/${DAILY_GIFT_LIMIT_PER_IDOL} 次 · 当前好感 ${entry.affection}${perfume ? ' · ✨香水加成生效中' : ''}</p>
      </div>
      <button type="button" class="free-top-btn" data-gift-close>关闭</button>
    </header>
    <div class="free-gift-body">${rowsHtml}</div>
  </div>`;
  modal.hidden = false;
}

function openGiftModal(idolId) {
  if (!state) return;
  giftModalIdolId = canonicalFreeIdolId(idolId);
  renderGiftModal();
}

async function runGiftReactionScene(giftRes) {
  if (!state || !giftRes?.idolId || !giftRes?.item) return;
  const idolId = giftRes.idolId;
  const entry = state.roster?.[idolId];
  if (!entry) return;
  const loc = getSandboxLocation(state.currentLocationId);
  const bg = locationBackgroundNow(loc.id);
  const tierId = giftRes.tier || 'neutral';
  const tierMeta = GIFT_TIER_META[tierId] || GIFT_TIER_META.neutral;
  const speaker = idolId === 'fktn' ? 'kotone' : (idolId === 'amao' ? 'mao' : (idolId === 'hrnm' ? 'rinami' : idolId));

  const fallbackGiftScript = () => {
    const cueMap = { loved: 'very-happy', liked: 'happy', neutral: 'talk', disliked: 'akireru' };
    const faceMap = { loved: 'very-happy', liked: 'happy', neutral: 'neutral', disliked: 'surprised' };
    const lineMap = {
      loved: `诶！？这个「${giftRes.item.name}」……制作人怎么知道我最喜欢这个！太开心了，我会好好珍惜的！`,
      liked: `哇，是「${giftRes.item.name}」呀！谢谢制作人，你挑礼物真有眼光呢。`,
      neutral: `「${giftRes.item.name}」吗？谢谢制作人的心意，我收下了。`,
      disliked: `唔……「${giftRes.item.name}」？稍微有点出乎意料呢……不过既然是制作人送的，我还是收下吧。`,
    };
    const eff = tierId === 'loved' ? ' effect="star-eyes"' : '';
    return `<beat id="g01" speaker="${escapeXml(speaker)}" cue="${cueMap[tierId] || 'talk'}" face="${faceMap[tierId] || 'happy'}"${eff} look="camera" position="center" background="${escapeXml(bg)}" shot="medium" wait="text">${escapeXml(lineMap[tierId] || lineMap.neutral)}</beat>`;
  };

  const playGiftScript = (script) => {
    const costumed = injectCostume(script, state.wardrobe?.equipped?.[idolId] || '');
    void playScript(costumed, { autoplay: true });
    app.setChatStatus(giftRes.summary);
  };

  const settings = collectChatSettings();
  const transport = chatTransport(settings);
  if (!transport.ready) {
    recordStoryTurn({
      kind: 'gift',
      playerText: `送给${giftRes.idolName}一份「${giftRes.item.name}」`,
      rawReply: giftRes.summary,
    });
    playGiftScript(fallbackGiftScript());
    return;
  }

  await worldbookReady;
  clearRetryBar();
  app.setChatStatus(`${giftRes.summary}（正在演出 ${giftRes.idolName} 的收礼反应…）`, 'busy');
  try {
    const contextText = buildFreeSandboxContext(state, {
      playerText: `制作人亲手递给${giftRes.idolName}一份礼物「${giftRes.item.name}」`,
      l1Resolver: resolveRealL1,
    });
    const tierHint = {
      loved: '这是她【最爱】的礼物！请让她掩饰不住惊喜与心动（可配 very-happy / happy / shy / star-eyes），眼神发亮、情绪饱满地表达欣喜。',
      liked: '这是她【喜欢】的礼物！请让她露出开心笑容，真诚道谢并自然夸赞制作人的细心。',
      neutral: '这是她觉得【普通】的礼物。请让她礼貌自然地收下并道谢，反应温和。',
      disliked: '这件礼物【不太合她的胃口】。请按她的性格演出微妙的反应（比如稍微愣住、委婉吐槽或强装镇定，但还是客气收下你的心意）。',
    }[tierId] || '';
    const prompt = [
      contextText,
      '',
      '【当前即时事件：制作人当面赠送礼物】',
      `- 收礼对象：${giftRes.idolName}（${speaker}）`,
      `- 礼物名称：「${giftRes.item.name}」（${giftRes.item.desc || ''}）`,
      `- 喜好判定：${tierMeta.label}（好感 +${giftRes.gain}${giftRes.perfumeBonus ? '，含男士香水加成' : ''}）`,
      `- 演出要求：${tierHint} 请用 3~5 个连续 <beat> 演出她接过礼物、拆看并回应制作人的生动过程（若同场还有其他偶像，也可自然插一句旁观反应），并在最后附 4 个 <option> 的 <choice>。背景固定为 background="${bg}"。`,
      beatStageHint(),
      suggestedActionPrompt(),
    ].join('\n');

    const reply = await localBridge.send(prompt, { useHistory: false, timeoutMs: 0, maxTokens: 3200 });
    const raw = reply?.rawText || reply?.text || '';
    const norm = normalizeChatReply(stripWorldDelta(raw).replace(/<options\b[^>]*>[\s\S]*?<\/options>/gi, ''), { background: bg, preserveStaging: true });
    if (norm.ok && norm.script) {
      rememberSuggestedActions(norm.options?.length ? norm.options : extractLooseOptions(raw));
      recordStoryTurn({
        kind: 'gift',
        playerText: `送给${giftRes.idolName}一份「${giftRes.item.name}」（${tierMeta.label}）`,
        rawReply: raw,
      });
      playGiftScript(norm.script);
      return;
    }
    showRetryBar({
      text: '收礼反应格式异常，可重试或看简短反应。',
      retry: () => runGiftReactionScene(giftRes),
      fallback: () => playGiftScript(fallbackGiftScript()),
    });
    app.setChatStatus('收礼反应格式异常，可点击下方重试。', 'error');
  } catch (err) {
    const msg = String(err?.message || err);
    app.setChatStatus(`收礼反应生成失败：${msg}`, 'error');
    showRetryBar({
      text: `收礼反应生成失败（${msg}），可重试或看简短反应。`,
      retry: () => runGiftReactionScene(giftRes),
      fallback: () => playGiftScript(fallbackGiftScript()),
    });
  }
}

$('freeGiftModal')?.addEventListener('click', (event) => {
  if (event.target === $('freeGiftModal') || event.target.closest('[data-gift-close]')) {
    closeGiftModal();
    return;
  }
  if (event.target.closest('[data-gift-open-shop]')) {
    closeGiftModal();
    freeShopApp.openCategory('gift');
    freePhone.open('shop');
    return;
  }
  const sendBtn = event.target.closest('[data-gift-send]');
  if (sendBtn && state && giftModalIdolId) {
    const res = giveShopGiftToIdol(state, giftModalIdolId, sendBtn.dataset.giftSend);
    if (!res.ok) {
      app.setChatStatus(res.reason, 'error');
      return;
    }
    state = writeFreeSandboxSave(res.state);
    closeGiftModal();
    renderHud();
    void runGiftReactionScene(res);
  }
});

const freeShopApp = createOnlineShopApp({
  getStatus: () => (state ? {
    coins: state.coins,
    energy: state.energy,
    maxEnergy: state.maxEnergy,
    day: state.day,
    producerName: state.producerProfile?.name || '制作人',
    address: '制作人公寓 · 初星学园前',
  } : {}),
  getShopState: () => state?.shop || {},
  onPurchase: (entries) => {
    if (!state) return { ok: false, reason: '请先开始游戏。' };
    const res = purchaseShopItems(state, entries);
    if (!res.ok) return res;
    state = writeFreeSandboxSave(res.state);
    app.setChatStatus(res.summary);
    renderHud();
    return res;
  },
  onUseItem: (itemId) => {
    if (!state) return { ok: false, reason: '请先开始游戏。' };
    const res = useShopInventoryItem(state, itemId);
    if (!res.ok) return res;
    state = writeFreeSandboxSave(res.state);
    app.setChatStatus(res.summary);
    renderHud();
    return res;
  },
});

const freePhone = mountSandboxPhone({
  apps: FREE_PHONE_APPS,
  customApps: [freePartTimeApp, freeShopApp],
  getClockLabel: () => (state ? formatFreeClock(state.clockMinutes).replace(/^\S+\s/, '') : ''),
  getDayLabel: () => (state ? `第${state.day}日 · ${weekdayForDay(state.day).label}` : ''),
  getSideFeed: () => (state ? { today: freeTodayFeed(), posts: freeSnsFeedPosts() } : { today: [], posts: [] }),
  onSideFeedSeen: (keys) => {
    if (!state || !keys?.length) return;
    const seen = new Set(state.snsSeen || []);
    const fresh = keys.filter((key) => key && String(key).startsWith('quest:') && !seen.has(key));
    if (!fresh.length) return;
    state = writeFreeSandboxSave({ ...state, snsSeen: [...seen, ...fresh] });
    renderPhoneBadge();
  },
  onPostAction: (questId) => {
    const post = questSnsPosts(state).find((item) => item.questId === questId);
    if (!post) return;
    // Keep the post in 初星圈 after the step moves on.
    state = archiveSnsPost(state, post, { time: formatFreeClock(state.clockMinutes).replace(/^\S+\s/, '') });
    const done = completeQuestStep(state, questId);
    state = writeFreeSandboxSave(done.state);
    app.setChatStatus(`从初星圈记下了线索，任务「${post.questTitle}」推进了！`);
    renderHud();
  },
  onPostLike: (postId) => {
    if (!state || !postId) return;
    state = writeFreeSandboxSave(togglePhotoPostLike(state, postId));
  },
  getPhone: () => freePhoneState(),
  setPhone: (nextPhone) => {
    if (!state) return;
    state = writeFreeSandboxSave({ ...state, phone: normalizePhoneState(nextPhone, { defaultIdol: phoneLead()?.name || '藤田琴音' }) });
  },
  getExtraContext: (name) => (state ? lineContextFor(name) : ''),
  getSettings: () => collectChatSettingsFor('phoneChat'),
  getWorldbookEntries: async () => {
    await worldbookReady;
    return tavernBook;
  },
  onIncomingMessage: ({ idol, text }) => {
    maybeScheduleFromPhoneLine(idol, text);
    if (!freePhone?.isViewingThread?.(idol)) {
      lineUnread = true;
      renderPhoneBadge();
    }
    try {
      freePhoneNotifier?.notify({ idol, text, time: formatFreeClock(state.clockMinutes).replace(/^\S+\s/, '') });
    } catch (error) {
      console.warn('[free-sandbox] 手机通知横幅显示失败', error);
    }
  },
  onThreadOpen: (idol) => {
    lineUnread = false;
    freePhoneNotifier?.drop(idol);
    renderPhoneBadge();
  },
});

const freePhoneNotifier = mountPhoneNotifier({
  container: document.querySelector('.sandbox-home-app') || document.body,
  isSuppressed: (idol) => Boolean(freePhone?.isViewingThread?.(idol)),
  onOpen: (idol) => {
    if (idol === DEBUT_CALENDAR) {
      openQuests('main');
      return;
    }
    lineUnread = false;
    freePhone.openThread(idol);
    renderPhoneBadge();
  },
});

$('freePhoneBtn').addEventListener('click', () => {
  if (!state) return;
  // Unseen clues: open straight into 初星圈; otherwise the home screen.
  freePhone.open(unseenSnsCount() ? 'sns' : '');
});

// Wire UI events
document.querySelectorAll('[data-start-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    setupStartMode = btn.dataset.startMode;
    document.querySelectorAll('[data-start-mode]').forEach((b) => b.classList.toggle('is-active', b === btn));
    renderSetupScreen();
  });
});

document.querySelectorAll('[data-romance-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    setupRomanceMode = btn.dataset.romanceMode;
    document.querySelectorAll('[data-romance-mode]').forEach((b) => b.classList.toggle('is-active', b === btn));
    renderSetupScreen();
  });
});

$('freeStartBtn').addEventListener('click', () => {
  const fresh = createFreeSandboxState({
    startMode: setupStartMode,
    initialIdolId: setupPickedIdol,
    romanceMode: setupRomanceMode,
  });
  enterSandbox(fresh);
});

function openMap() {
  $('freeMapDialog').hidden = false;
  syncMapTabs();
  renderMapModal();
}

$('freeMapBtn').addEventListener('click', openMap);
$('freePlaceChip').addEventListener('click', openMap);

function openQuests(tab = questTab) {
  questTab = tab;
  $('freeQuestDialog').hidden = false;
  renderQuestModal();
}

$('freeQuestBtn').addEventListener('click', () => openQuests());
document.querySelectorAll('#freeQuestTabs [data-quest-tab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    questTab = btn.dataset.questTab;
    renderQuestModal();
  });
});

$('freeGenQuestBtn').addEventListener('click', () => void generateAiQuestBlueprint());


$('freeBondCloseBtn').addEventListener('click', () => {
  clearTimeout(bondCardTimer);
  $('freeBondDialog').hidden = true;
});

$('freeLiveCloseBtn').addEventListener('click', () => {
  closeFirstLiveModal();
  app.setChatStatus('Live 还没看完，初次公演先不结算。再点「初次公演」可以直接从 Live 开始。');
});
$('freeLiveSkipBtn').addEventListener('click', finishFirstLive);
$('freeLiveFallbackSkipBtn').addEventListener('click', finishFirstLive);
$('freeLiveRetryBtn').addEventListener('click', () => { if (activeLiveIdolId) openFirstLiveModal(activeLiveIdolId); });
$('freeLiveFullscreenBtn').addEventListener('click', () => {
  if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => {});
  else void $('freeLiveDialog').requestFullscreen?.().catch(() => {});
});
// gakumas-live-player.js reports through postMessage.
window.addEventListener('message', (event) => {
  if (!activeLiveIdolId || event.source !== $('freeLiveFrame').contentWindow || event.data?.source !== 'gakumas-live') return;
  if (event.data.type === 'liveReady') $('freeLiveSkipBtn').hidden = true; // the player has its own from here on
  if (event.data.type === 'liveError') {
    $('freeLiveFallbackMsg').textContent = String(event.data.message || '3D Live 加载失败。');
    $('freeLiveFallback').hidden = false;
  }
  if (event.data.type === 'liveEnded') finishFirstLive();
});

function openRoster() {
  $('freeRosterDialog').hidden = false;
  renderRosterModal();
  guideTick('roster');
}

$('sandboxSuggestBtn')?.addEventListener('click', () => {
  const panel = $('sandboxSuggestPanel');
  if (!panel) return;
  panel.hidden = !panel.hidden;
  $('sandboxSuggestBtn')?.setAttribute('aria-expanded', panel.hidden ? 'false' : 'true');
});

$('freeRosterBtn').addEventListener('click', openRoster);

$('freeSleepBtn').addEventListener('click', () => {
  const pending = firstLivesLeftToday();
  if (pending.length && !window.confirm(`今天是${pending.map((entry) => entry.short || entry.name).join('、')}的初次公演，还没演。现在休息到第二天就错过了，要付 ${DEBUT_REBOOK_FEE} 币改期。确定休息吗？`)) return;
  state = sleepToNextDay(state);
  state = syncAllActiveQuestSchedules(state);
  state = pinPresentActors(state, state.currentLocationId, { l1Resolver: resolveRealL1 });
  state = writeFreeSandboxSave(state);
  guideTick('sleep', { quiet: true });
  renderHud();
  const latestNews = (state.dailyRelationNews || []).find((n) => n.day === state.day);
  const newsNote = latestNews ? `（校园小闻：${latestNews.text}）` : '';
  const morningNote = `第 ${state.day} 日清晨，在制作人公寓醒来，体力已恢复满值。准备出门去初星学园吧！${newsNote}`;
  const cohabitingHere = Object.values(state.roster || {}).filter((e) => e.cohabiting);
  if (cohabitingHere.length && state.currentLocationId === APARTMENT_LOCATION_ID) {
    void triggerCohabitationMorningScene(cohabitingHere, morningNote);
  } else {
    presentLocationScene(morningNote);
  }
  void ensureDailySideQuests({ quiet: false });
});

$('freeResetBtn').addEventListener('click', () => {
  if (!window.confirm('确定清空自由沙盒存档并重新开局吗？（不会影响育成模式存档）')) return;
  clearFreeSandboxSave();
  state = null;
  closeMenu();
  $('freeGuideCard').hidden = true;
  renderSetupScreen();
  $('freeStart').hidden = false;
});

document.querySelectorAll('[data-map-tab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    mapMode = btn.dataset.mapTab;
    syncMapTabs();
    renderMapModal();
  });
});

document.querySelectorAll('[data-roster-filter]').forEach((btn) => {
  btn.addEventListener('click', () => {
    rosterFilter = btn.dataset.rosterFilter;
    document.querySelectorAll('[data-roster-filter]').forEach((b) => b.classList.toggle('is-active', b === btn));
    renderRosterModal();
  });
});

document.querySelectorAll('[data-close-modal]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const el = $(btn.dataset.closeModal);
    if (el) el.hidden = true;
  });
});

function readSandboxPicture() {
  try {
    return normalizeSandboxPicture(JSON.parse(localStorage.getItem(SANDBOX_PICTURE_KEY) || '{}'));
  } catch {
    return normalizeSandboxPicture(null);
  }
}

function applySandboxDialogueFontSize(source) {
  const picture = normalizeSandboxPicture(source);
  const root = document.querySelector('.sandbox-home-app');
  const cssSize = `${picture.dialogueFontSize}px`;
  root?.style.setProperty('--sandbox-dialogue-font-size', cssSize);
  const input = $('sandboxDialogueFontSize');
  const output = $('sandboxDialogueFontSizeValue');
  if (input) input.value = String(picture.dialogueFontSize);
  if (output) output.textContent = cssSize;
}

function syncApiTransportFields() {
  const tavern = $('sandboxApiTransport')?.value === 'tavern';
  if ($('sandboxApiDirect')) $('sandboxApiDirect').hidden = tavern;
  if ($('sandboxApiTavern')) $('sandboxApiTavern').hidden = !tavern;
}

function syncFastApiFields() {
  const enabled = Boolean($('sandboxFastApiEnabled')?.checked);
  if ($('sandboxFastApiPanel')) $('sandboxFastApiPanel').hidden = !enabled;
  const tavern = $('sandboxFastApiTransport')?.value === 'tavern';
  if ($('sandboxFastApiDirect')) $('sandboxFastApiDirect').hidden = tavern;
  if ($('sandboxFastApiTavern')) $('sandboxFastApiTavern').hidden = !tavern;
}

function fillSandboxSettings() {
  const stored = readStoredFreeChatSettings();
  if ($('sandboxApiBase')) $('sandboxApiBase').value = stored.baseUrl || '';
  if ($('sandboxApiModel')) $('sandboxApiModel').value = stored.model || '';
  if ($('sandboxApiKey')) $('sandboxApiKey').value = stored.apiKey || '';
  const source = $('sandboxTavernSource');
  if (source && !source.options.length) {
    TAVERN_SOURCES.forEach(({ id, label }) => source.add(new Option(label, id)));
  }
  if ($('sandboxApiTransport')) $('sandboxApiTransport').value = normalizeChatTransport(stored.transport);
  if (source) source.value = normalizeTavernSource(stored.tavernSource);
  if ($('sandboxTavernProxy')) $('sandboxTavernProxy').value = stored.tavernProxy || '';
  if ($('sandboxTavernPassword')) $('sandboxTavernPassword').value = stored.tavernPassword || '';
  if ($('sandboxRequestProtocol')) $('sandboxRequestProtocol').checked = normalizeRequestProtocol(stored.requestProtocol) === 'meowssiah';
  syncApiTransportFields();
  const fast = normalizeFastApiSettings(stored.fastApi);
  const fastSource = $('sandboxFastTavernSource');
  if (fastSource && !fastSource.options.length) {
    fastSource.add(new Option('沿用主 API 来源', ''));
    TAVERN_SOURCES.forEach(({ id, label }) => fastSource.add(new Option(label, id)));
  }
  if ($('sandboxFastApiEnabled')) $('sandboxFastApiEnabled').checked = fast.enabled;
  if ($('sandboxFastApiTransport')) $('sandboxFastApiTransport').value = fast.transport;
  if ($('sandboxFastApiBase')) $('sandboxFastApiBase').value = fast.baseUrl;
  if ($('sandboxFastApiKey')) $('sandboxFastApiKey').value = fast.apiKey;
  if (fastSource) fastSource.value = fast.tavernSource || '';
  if ($('sandboxFastTavernProxy')) $('sandboxFastTavernProxy').value = fast.tavernProxy;
  if ($('sandboxFastTavernPassword')) $('sandboxFastTavernPassword').value = fast.tavernPassword;
  if ($('sandboxFastApiModel')) $('sandboxFastApiModel').value = fast.model;
  if ($('sandboxFastRequestProtocol')) $('sandboxFastRequestProtocol').value = fast.requestProtocol;
  for (const key of FAST_API_TASK_KEYS) {
    const el = $(`sandboxFastTask_${key}`);
    if (el) el.checked = Boolean(fast.tasks[key]);
  }
  syncFastApiFields();
  const voice = resolveFishTtsSettings();
  if ($('sandboxTtsEnabled')) $('sandboxTtsEnabled').checked = Boolean(voice.enabled);
  if ($('sandboxTtsProxy')) $('sandboxTtsProxy').value = voice.proxyUrl || '';
  if ($('sandboxTtsModel')) $('sandboxTtsModel').value = voice.model || '';
  if ($('sandboxTtsKey')) $('sandboxTtsKey').value = voice.apiKey || '';
  const picture = readSandboxPicture();
  if ($('sandboxTaaEnabled')) $('sandboxTaaEnabled').checked = picture.taa;
  if ($('sandboxPlateSharpen')) $('sandboxPlateSharpen').checked = picture.plateSharpen;
  applySandboxDialogueFontSize(picture);
}

function saveSandboxPicture() {
  const picture = normalizeSandboxPicture({
    ...applyPictureTaaToggle(readSandboxPicture(), Boolean($('sandboxTaaEnabled')?.checked)),
    plateSharpen: Boolean($('sandboxPlateSharpen')?.checked),
    dialogueFontSize: $('sandboxDialogueFontSize')?.value,
  });
  localStorage.setItem(SANDBOX_PICTURE_KEY, JSON.stringify(picture));
  setLivePictureOptions(picture);
  applySandboxDialogueFontSize(picture);
  if ($('sandboxSettingsStatus')) $('sandboxSettingsStatus').textContent = '画面设置已保存在本机。';
}

function saveSandboxSettings() {
  saveSandboxPicture();
  const stored = readStoredFreeChatSettings();
  const next = mergeStoredChatSettings(stored, {
    baseUrl: $('sandboxApiBase')?.value,
    model: $('sandboxApiModel')?.value,
    apiKey: $('sandboxApiKey')?.value,
  }, { allowEmpty: true });
  next.transport = normalizeChatTransport($('sandboxApiTransport')?.value);
  next.tavernSource = normalizeTavernSource($('sandboxTavernSource')?.value);
  next.tavernProxy = normalizeTavernProxy($('sandboxTavernProxy')?.value);
  next.tavernPassword = String($('sandboxTavernPassword')?.value || '').trim();
  next.requestProtocol = $('sandboxRequestProtocol')?.checked ? 'meowssiah' : 'standard';
  const fastTasks = {};
  for (const key of FAST_API_TASK_KEYS) {
    const el = $(`sandboxFastTask_${key}`);
    fastTasks[key] = el ? Boolean(el.checked) : true;
  }
  next.fastApi = normalizeFastApiSettings({
    enabled: Boolean($('sandboxFastApiEnabled')?.checked),
    transport: $('sandboxFastApiTransport')?.value,
    baseUrl: $('sandboxFastApiBase')?.value,
    apiKey: $('sandboxFastApiKey')?.value,
    tavernSource: $('sandboxFastTavernSource')?.value,
    tavernProxy: $('sandboxFastTavernProxy')?.value,
    tavernPassword: $('sandboxFastTavernPassword')?.value,
    model: $('sandboxFastApiModel')?.value,
    requestProtocol: $('sandboxFastRequestProtocol')?.value,
    tasks: fastTasks,
  });
  localStorage.setItem(SANDBOX_CHAT_SETTINGS_KEY, JSON.stringify(next));
  const voice = applyFishTtsSettings({
    enabled: Boolean($('sandboxTtsEnabled')?.checked),
    proxyUrl: $('sandboxTtsProxy')?.value || '',
    model: $('sandboxTtsModel')?.value || '',
    apiKey: $('sandboxTtsKey')?.value || '',
  }, {
    persist: true,
    onError: (message) => app.setChatStatus(String(message || '角色语音播放失败'), 'error'),
  });
  if ($('sandboxSettingsStatus')) {
    const proxyTyped = String($('sandboxTavernProxy')?.value || '').trim();
    const chatText = next.transport === 'tavern'
      ? (proxyTyped && !next.tavernProxy ? '反代地址要以 http:// 或 https:// 开头。' : next.model ? '经由 SillyTavern 转发。' : '还没填模型名。')
      : (next.baseUrl && next.model ? `API 与模型（${next.model}）已保存。` : 'API 或模型名未填写。');
    $('sandboxSettingsStatus').textContent = `设置已保存在本机。${chatText}${fishTtsStatus(voice)}`;
  }
  if (aiReady()) guideTick('api', { quiet: true });
}

function openSettingsDialog() {
  closeMenu();
  fillSandboxSettings();
  if ($('sandboxSettingsStatus')) $('sandboxSettingsStatus').textContent = '';
  $('freeSettingsDialog').hidden = false;
}

function updateProfileCount() {
  const bio = String($('freeProfileBio')?.value || '');
  if ($('freeProfileCount')) $('freeProfileCount').textContent = `${bio.length} / 1200 字`;
}

let memoryTab = 'summaries';
let editingMemoryIdx = -1;

function renderMemoryBadge() {
  const count = state?.storyMemory?.summaries?.length || 0;
  setBadge('freeMemoryBadge', count);
}

function renderMemoryModal() {
  const listEl = $('freeMemoryList');
  if (!listEl) return;
  const mem = state?.storyMemory || { summaries: [], recentTurns: [], totalTurns: 0 };
  const summaries = Array.isArray(mem.summaries) ? mem.summaries : [];
  const recentTurns = Array.isArray(mem.recentTurns) ? mem.recentTurns : [];
  const totalTurns = Number(mem.totalTurns) || 0;

  if ($('freeMemoryStats')) {
    $('freeMemoryStats').textContent = `已归档 ${summaries.length} 段总结 · 未总结 ${recentTurns.length} / ${STORY_MEMORY_WINDOW} 幕 · 累计 ${totalTurns} 幕`;
  }
  const sumBtn = $('freeMemorySummarizeBtn');
  if (sumBtn) {
    sumBtn.disabled = storySummaryBusy || recentTurns.length === 0;
    sumBtn.textContent = storySummaryBusy ? '总结中…' : `立即总结（${Math.min(recentTurns.length, STORY_MEMORY_WINDOW)}幕）`;
  }

  for (const btn of document.querySelectorAll('#freeMemoryTabs [data-memory-tab]')) {
    const active = btn.dataset.memoryTab === memoryTab;
    btn.classList.toggle('is-active', active);
    if (btn.dataset.memoryTab === 'summaries') btn.textContent = `历史总结 (${summaries.length})`;
    if (btn.dataset.memoryTab === 'recent') btn.textContent = `近期实录 (${recentTurns.length})`;
  }

  if (memoryTab === 'summaries') {
    if (!summaries.length) {
      listEl.innerHTML = `<div class="free-memory-empty">还没有历史总结。<br>每累积超过 <b>${STORY_MEMORY_WINDOW}</b> 幕对话会自动浓缩一段前情记忆（当前已累积 <b>${recentTurns.length}</b> 幕），也可以点右上角「立即总结」手动生成。</div>`;
      return;
    }
    const items = summaries.map((s, idx) => ({ s, idx })).reverse();
    listEl.innerHTML = items.map(({ s, idx }) => {
      const isEditing = editingMemoryIdx === idx;
      const body = isEditing
        ? `<textarea class="free-memory-editor" data-memory-edit-text="${idx}" rows="5" maxlength="1200">${escapeXml(s.text || '')}</textarea>
           <div style="display:flex;gap:6px;justify-content:flex-end;">
             <button type="button" class="kotone-mini-btn" data-memory-cancel>取消</button>
             <button type="button" class="kotone-mini-btn" data-memory-save="${idx}" style="border-color:#e9a83b;background:#fff4e2;">保存修改</button>
           </div>`
        : `<p class="free-memory-text">${escapeXml(s.text || '')}</p>`;
      return `
        <article class="free-memory-card">
          <div class="free-memory-card-head">
            <div class="free-memory-tags">
              <span class="free-memory-tag">${escapeXml(s.range || `第${idx + 1}段`)}</span>
              ${s.day ? `<span class="free-memory-tag is-sub">第 ${Number(s.day)} 日</span>` : ''}
            </div>
            <div style="display:flex;gap:6px;">
              ${isEditing ? '' : `<button type="button" class="kotone-mini-btn" data-memory-edit="${idx}">编辑</button>`}
              <button type="button" class="kotone-mini-btn" data-memory-delete="${idx}">删除</button>
            </div>
          </div>
          ${body}
        </article>`;
    }).join('');
    return;
  }

  if (!recentTurns.length) {
    listEl.innerHTML = '<div class="free-memory-empty">当前没有未总结的近期对话实录。</div>';
    return;
  }
  const turns = [...recentTurns].reverse();
  listEl.innerHTML = turns.map((t) => `
    <article class="free-memory-card">
      <div class="free-memory-card-head">
        <div class="free-memory-tags">
          <span class="free-memory-tag">第 ${Number(t.index) || 0} 幕</span>
          <span class="free-memory-tag is-sub">第 ${Number(t.day) || 1} 日 ${escapeXml(t.clock || '')}</span>
          ${t.location ? `<span class="free-memory-tag is-sub">${escapeXml(t.location)}</span>` : ''}
        </div>
      </div>
      ${t.playerText ? `<p class="free-memory-player">制作人：${escapeXml(t.playerText)}</p>` : ''}
      <p class="free-memory-text">${escapeXml(t.text || '')}</p>
    </article>`).join('');
}

function openMemoryDialog() {
  closeMenu();
  editingMemoryIdx = -1;
  if ($('freeMemoryStatus')) $('freeMemoryStatus').textContent = '';
  renderMemoryModal();
  $('freeMemoryDialog').hidden = false;
}

async function summarizeStoryMemoryNow() {
  if (storySummaryBusy || !state) return;
  const recent = state.storyMemory?.recentTurns || [];
  if (!recent.length) {
    if ($('freeMemoryStatus')) $('freeMemoryStatus').textContent = '当前没有可总结的近期对话。';
    return;
  }
  const settings = collectChatSettingsFor('storySummary');
  if (!chatTransport(settings).ready) {
    if ($('freeMemoryStatus')) $('freeMemoryStatus').textContent = '请先在设置里配置 AI 接口后再手动总结。';
    return;
  }
  const count = Math.min(recent.length, STORY_MEMORY_WINDOW);
  const batch = recent.slice(0, count);
  const prompt = buildStorySummaryPrompt(batch);
  if (!prompt) return;

  storySummaryBusy = true;
  if ($('freeMemoryStatus')) $('freeMemoryStatus').textContent = `正在浓缩第 ${batch[0]?.index || 1}~${batch[batch.length - 1]?.index || count} 幕的剧情记忆…`;
  renderMemoryModal();
  try {
    const res = await localBridge.send(prompt, {
      settings,
      useHistory: false,
      timeoutMs: 0,
      maxTokens: 900,
      systemPrompt: STORY_SUMMARY_SYSTEM_PROMPT,
      requestProtocol: 'standard',
      silent: true,
      useWorldbook: false,
      expectBeats: false,
    });
    const summaryText = stripWorldDelta(res?.rawText || res?.text || '')
      .replace(/<(?:beat|choice|options)\b[\s\S]*$/i, '')
      .replace(/<[^>]+>/g, '')
      .trim();
    if (!summaryText) throw new Error('AI 返回的总结为空');
    const front = state?.storyMemory?.recentTurns?.[0];
    if (front?.index !== batch[0].index || front?.text !== batch[0].text) return;
    state = writeFreeSandboxSave(commitStorySummary(state, { count, summaryText }));
    storySummaryRetryAt = 0;
    memoryTab = 'summaries';
    renderMemoryBadge();
    if ($('freeMemoryStatus')) $('freeMemoryStatus').textContent = `已成功归档第 ${batch[0]?.index || 1}~${batch[batch.length - 1]?.index || count} 幕的历史总结。`;
  } catch (err) {
    if ($('freeMemoryStatus')) $('freeMemoryStatus').textContent = `总结失败：${err?.message || err}`;
  } finally {
    storySummaryBusy = false;
    renderMemoryModal();
  }
}

function openProfileDialog() {
  closeMenu();
  const profile = activeProducerProfile();
  if ($('freeProfileName')) $('freeProfileName').value = profile.name;
  if ($('freeProfileBio')) $('freeProfileBio').value = profile.bio;
  updateProfileCount();
  if ($('freeProfileStatus')) $('freeProfileStatus').textContent = '';
  $('freeProfileDialog').hidden = false;
}

function saveProducerProfile() {
  const name = String($('freeProfileName')?.value || '').trim().slice(0, 32);
  const bio = String($('freeProfileBio')?.value || '').trim().slice(0, 1200);
  if (state) {
    state = writeFreeSandboxSave(updateProducerProfile(state, { name, bio }));
  }
  try {
    const stored = readStoredFreeChatSettings();
    const next = {
      ...stored,
      userName: name || '制作人',
      producerProfile: bio,
    };
    localStorage.setItem(SANDBOX_CHAT_SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  updateProfileCount();
  if ($('freeProfileStatus')) {
    $('freeProfileStatus').textContent = `已保存个人档案（${name || '制作人'}${bio ? ` · 额外设定 ${bio.length} 字` : ' · 暂无额外设定'}），后续 AI 对话、剧情与私聊会立刻生效。`;
  }
  guideTick('profile', { quiet: true });
}

function formatSaveTimestamp(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch {
    return '';
  }
}

function applyLoadedSandboxState(loadedState, label = '存档') {
  const saved = writeFreeSandboxSave(loadedState);
  $('freeSavesDialog').hidden = true;
  $('freeStart').hidden = true;
  enterSandbox(saved);
  app.setChatStatus(`已读取${label}：第 ${saved.day} 日 ${formatFreeClock(saved.clockMinutes)} · ${getSandboxLocation(saved.currentLocationId).label}`);
}

function renderSavesModal() {
  const grid = $('freeSaveSlotGrid');
  if (!grid) return;
  const slots = listFreeSaveSlots();
  const canSaveNow = Boolean(state && state.started);
  if ($('freeExportSaveBtn')) $('freeExportSaveBtn').disabled = !canSaveNow;
  grid.replaceChildren();

  for (const slot of slots) {
    const card = document.createElement('div');
    card.className = 'free-roster-card';
    if (slot.empty) {
      card.innerHTML = `
        <div class="free-roster-badges">
          <strong>槽位 ${slot.slotId}</strong>
          <span class="free-badge">空槽位</span>
        </div>
        <div class="free-roster-meta">尚未存入存档。</div>
      `;
    } else {
      const m = slot.meta || {};
      const produced = (m.producedNames || []).length ? `担当：${m.producedNames.join('、')}` : '暂无担当';
      const lovers = (m.loverNames || []).length ? `｜恋人：${m.loverNames.join('、')}` : '';
      const timeStr = formatSaveTimestamp(slot.savedAt);
      card.innerHTML = `
        <div class="free-roster-badges">
          <strong>槽位 ${slot.slotId}</strong>
          <span class="free-badge is-produced">第 ${m.day || 1} 日（${escapeXml(m.weekday || '')}）${escapeXml(m.clock || '')}</span>
          <span class="free-badge is-l2">${escapeXml(m.locationLabel || '')}</span>
        </div>
        ${slot.note ? `<div style="font-weight:700;color:#2f2419;">${escapeXml(slot.note)}</div>` : ''}
        <div class="free-roster-meta">${escapeXml(m.producerName || '制作人')}｜${escapeXml(produced)}${escapeXml(lovers)}｜${m.coins ?? 0} 币${m.totalTurns ? `｜已演出 ${m.totalTurns} 幕` : ''}</div>
        ${timeStr ? `<div class="free-roster-meta">保存于：${escapeXml(timeStr)}</div>` : ''}
      `;
    }

    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;';

    if (canSaveNow) {
      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'free-top-btn is-accent';
      saveBtn.textContent = slot.empty ? '存入此槽位' : '覆盖存档';
      saveBtn.addEventListener('click', () => {
        if (!slot.empty && !window.confirm(`确定覆盖「槽位 ${slot.slotId}」的现有存档吗？`)) return;
        const note = String($('freeSaveNoteInput')?.value || '').trim();
        const res = saveFreeSandboxToSlot(slot.slotId, state, { note });
        if (!res.ok) {
          if ($('freeSavesStatus')) $('freeSavesStatus').textContent = res.reason;
          return;
        }
        if ($('freeSaveNoteInput')) $('freeSaveNoteInput').value = '';
        if ($('freeSavesStatus')) $('freeSavesStatus').textContent = `已保存到「槽位 ${slot.slotId}」（第 ${res.meta.day} 日 ${res.meta.clock} · ${res.meta.locationLabel}）。`;
        renderSavesModal();
      });
      row.append(saveBtn);
    }

    if (!slot.empty) {
      const loadBtn = document.createElement('button');
      loadBtn.type = 'button';
      loadBtn.className = 'free-top-btn';
      loadBtn.textContent = '读取';
      loadBtn.addEventListener('click', () => {
        if (canSaveNow && !window.confirm(`确定读取「槽位 ${slot.slotId}」？当前未手动存入槽位的进度将被替换。`)) return;
        const res = loadFreeSandboxFromSlot(slot.slotId);
        if (!res.ok || !res.state) {
          if ($('freeSavesStatus')) $('freeSavesStatus').textContent = res.reason || '读档失败';
          return;
        }
        applyLoadedSandboxState(res.state, `槽位 ${slot.slotId}`);
      });
      row.append(loadBtn);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'free-top-btn';
      delBtn.textContent = '删除';
      delBtn.addEventListener('click', () => {
        if (!window.confirm(`确定删除「槽位 ${slot.slotId}」的存档吗？`)) return;
        deleteFreeSaveSlot(slot.slotId);
        if ($('freeSavesStatus')) $('freeSavesStatus').textContent = `已删除「槽位 ${slot.slotId}」。`;
        renderSavesModal();
      });
      row.append(delBtn);
    }

    card.append(row);
    grid.append(card);
  }
}

function openSavesDialog() {
  closeMenu();
  if ($('freeSavesStatus')) $('freeSavesStatus').textContent = '';
  renderSavesModal();
  $('freeSavesDialog').hidden = false;
}

$('freeSavesBtn')?.addEventListener('click', openSavesDialog);
$('freeMenuSavesBtn')?.addEventListener('click', openSavesDialog);
$('freeStartLoadBtn')?.addEventListener('click', openSavesDialog);

$('freeExportSaveBtn')?.addEventListener('click', () => {
  if (!state || !state.started) return;
  const jsonText = serializeFreeSandboxExport(state);
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
  a.href = url;
  a.download = `hatsu-free-sandbox-day${state.day}-${stamp}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  if ($('freeSavesStatus')) $('freeSavesStatus').textContent = `已导出存档文件：${a.download}`;
});

$('freeImportSaveBtn')?.addEventListener('click', () => {
  const input = $('freeImportSaveInput');
  if (!input) return;
  input.value = '';
  input.click();
});

$('freeImportSaveInput')?.addEventListener('change', async (ev) => {
  const file = ev.target?.files?.[0];
  if (!file) return;
  try {
    const raw = await file.text();
    const res = parseFreeSandboxImport(raw);
    if (!res.ok || !res.state) {
      if ($('freeSavesStatus')) $('freeSavesStatus').textContent = res.reason || '导入失败';
      return;
    }
    const summary = `第 ${res.meta.day} 日 ${res.meta.clock} · ${res.meta.locationLabel}`;
    if (state?.started && !window.confirm(`确定导入「${file.name}」（${summary}）并替换当前进度吗？`)) return;
    applyLoadedSandboxState(res.state, `导入存档（${file.name}）`);
  } catch (err) {
    if ($('freeSavesStatus')) $('freeSavesStatus').textContent = `读取文件失败：${err?.message || err}`;
  }
});

let editingPresetEntryId = '';

function renderPresetModal() {
  const list = $('freePresetChainList');
  if (!list) return;
  const preset = readKotonePreset();
  const entries = preset.entries || [];
  const enabledCount = countEnabledKotoneModules(preset);
  if ($('freePresetSummary')) {
    $('freePresetSummary').textContent = `${enabledCount} / ${entries.length} 条目启用 · 随 Kotone 协议按顺序注入 context`;
  }
  if ($('freePresetCustomPrompt')) {
    $('freePresetCustomPrompt').value = preset.customPrompt || '';
  }
  if ($('freePresetLastPsychology') && lastIdolPsychology) {
    $('freePresetLastPsychology').textContent = lastIdolPsychology;
  }
  if ($('freePresetLastThought') && lastKotoneThought) {
    $('freePresetLastThought').textContent = lastKotoneThought;
  }

  list.replaceChildren();
  entries.forEach((entry, idx) => {
    const isOn = Boolean(entry.enabled);
    const isEditing = editingPresetEntryId === entry.id;
    const card = document.createElement('div');
    card.className = `kotone-chain-item${isOn ? ' is-on' : ''}`;

    const topRow = document.createElement('div');
    topRow.className = 'kotone-chain-row';
    topRow.innerHTML = `
      <span class="kotone-chain-idx">${String(idx + 1).padStart(2, '0')}</span>
      <div class="kotone-chain-body">
        <div class="kotone-chain-title">
          <span>${escapeXml(entry.name)}</span>
          <span class="kotone-chain-cat">${escapeXml(entry.category || '自定义')}</span>
        </div>
        <div class="kotone-chain-desc">${escapeXml(entry.summary || entry.content.slice(0, 60))}</div>
      </div>
      <div class="kotone-chain-controls">
        <button type="button" class="kotone-mini-btn" data-edit-entry>${isEditing ? '收起' : '编辑'}</button>
        <label class="kotone-switch" aria-label="切换 ${escapeXml(entry.name)}">
          <input type="checkbox"${isOn ? ' checked' : ''}>
          <span></span>
        </label>
      </div>
    `;

    topRow.querySelector('[data-edit-entry]')?.addEventListener('click', () => {
      editingPresetEntryId = isEditing ? '' : entry.id;
      renderPresetModal();
    });

    const checkbox = topRow.querySelector('input[type="checkbox"]');
    checkbox?.addEventListener('change', () => {
      const res = updateKotonePresetEntry(readKotonePreset(), entry.id, { enabled: Boolean(checkbox.checked) });
      if (!res.ok) return;
      const saved = writeKotonePreset(res.preset);
      card.classList.toggle('is-on', Boolean(checkbox.checked));
      if ($('freePresetSummary')) {
        $('freePresetSummary').textContent = `${countEnabledKotoneModules(saved)} / ${saved.entries.length} 条目启用 · 随 Kotone 协议按顺序注入 context`;
      }
      if ($('freePresetStatus')) {
        $('freePresetStatus').textContent = `已${checkbox.checked ? '启用' : '关闭'}「${entry.name}」，下一轮对话生效。`;
      }
    });

    card.append(topRow);

    if (isEditing) {
      const editor = document.createElement('div');
      editor.className = 'kotone-chain-editor';
      editor.innerHTML = `
        <div class="kotone-chain-editor-grid">
          <input type="text" maxlength="48" data-field="name" value="${escapeXml(entry.name)}" placeholder="条目名称">
          <input type="text" maxlength="20" data-field="category" value="${escapeXml(entry.category || '自定义')}" placeholder="分类">
        </div>
        <input type="text" maxlength="120" data-field="summary" value="${escapeXml(entry.summary || '')}" placeholder="简短说明（选填）">
        <textarea rows="4" maxlength="2000" data-field="content" placeholder="提示词内容">${escapeXml(entry.content || '')}</textarea>
        <div class="kotone-chain-editor-actions">
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="kotone-mini-btn" data-move="-1"${idx === 0 ? ' disabled' : ''}>↑ 上移</button>
            <button type="button" class="kotone-mini-btn" data-move="1"${idx === entries.length - 1 ? ' disabled' : ''}>↓ 下移</button>
            <button type="button" class="kotone-mini-btn" data-delete-entry>删除</button>
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="free-top-btn" data-cancel-edit>取消</button>
            <button type="button" class="free-top-btn is-accent" data-save-edit>保存条目</button>
          </div>
        </div>
      `;

      editor.querySelector('[data-move="-1"]')?.addEventListener('click', () => {
        writeKotonePreset(moveKotonePresetEntry(readKotonePreset(), entry.id, -1));
        renderPresetModal();
      });
      editor.querySelector('[data-move="1"]')?.addEventListener('click', () => {
        writeKotonePreset(moveKotonePresetEntry(readKotonePreset(), entry.id, 1));
        renderPresetModal();
      });
      editor.querySelector('[data-delete-entry]')?.addEventListener('click', () => {
        if (!window.confirm(`确定删除条目「${entry.name}」吗？（内置条目可随时通过「恢复默认」找回）`)) return;
        const res = deleteKotonePresetEntry(readKotonePreset(), entry.id);
        if (res.ok) {
          writeKotonePreset(res.preset);
          editingPresetEntryId = '';
          if ($('freePresetStatus')) $('freePresetStatus').textContent = `已删除条目「${entry.name}」。`;
          renderPresetModal();
        }
      });
      editor.querySelector('[data-cancel-edit]')?.addEventListener('click', () => {
        editingPresetEntryId = '';
        renderPresetModal();
      });
      editor.querySelector('[data-save-edit]')?.addEventListener('click', () => {
        const res = updateKotonePresetEntry(readKotonePreset(), entry.id, {
          name: editor.querySelector('[data-field="name"]')?.value,
          category: editor.querySelector('[data-field="category"]')?.value,
          summary: editor.querySelector('[data-field="summary"]')?.value,
          content: editor.querySelector('[data-field="content"]')?.value,
        });
        if (!res.ok) {
          if ($('freePresetStatus')) $('freePresetStatus').textContent = res.reason;
          return;
        }
        writeKotonePreset(res.preset);
        editingPresetEntryId = '';
        if ($('freePresetStatus')) $('freePresetStatus').textContent = `已保存「${res.entry.name}」，下一轮对话生效。`;
        renderPresetModal();
      });
      card.append(editor);
    }

    list.append(card);
  });
}

function openPresetDialog() {
  closeMenu();
  if ($('freeSettingsDialog')) $('freeSettingsDialog').hidden = true;
  if ($('freePresetNewForm')) $('freePresetNewForm').hidden = true;
  editingPresetEntryId = '';
  if ($('freePresetStatus')) $('freePresetStatus').textContent = '';
  renderPresetModal();
  $('freePresetDialog').hidden = false;
}

$('freePresetAddBtn')?.addEventListener('click', () => {
  const form = $('freePresetNewForm');
  if (!form) return;
  form.hidden = !form.hidden;
  if (!form.hidden) $('freePresetNewName')?.focus();
});

$('freePresetNewCancelBtn')?.addEventListener('click', () => {
  if ($('freePresetNewForm')) $('freePresetNewForm').hidden = true;
});

$('freePresetNewSaveBtn')?.addEventListener('click', () => {
  const res = addKotonePresetEntry(readKotonePreset(), {
    name: $('freePresetNewName')?.value,
    category: $('freePresetNewCat')?.value || '自定义',
    summary: $('freePresetNewSummary')?.value,
    content: $('freePresetNewContent')?.value,
    enabled: true,
  });
  if (!res.ok) {
    if ($('freePresetStatus')) $('freePresetStatus').textContent = res.reason;
    return;
  }
  writeKotonePreset(res.preset);
  if ($('freePresetNewName')) $('freePresetNewName').value = '';
  if ($('freePresetNewSummary')) $('freePresetNewSummary').value = '';
  if ($('freePresetNewContent')) $('freePresetNewContent').value = '';
  if ($('freePresetNewForm')) $('freePresetNewForm').hidden = true;
  if ($('freePresetStatus')) $('freePresetStatus').textContent = `已添加并启用条目「${res.entry.name}」。`;
  renderPresetModal();
});

$('freeMenuPresetBtn')?.addEventListener('click', openPresetDialog);
$('freeOpenPresetFromSettingsBtn')?.addEventListener('click', openPresetDialog);
$('freePresetResetBtn')?.addEventListener('click', () => {
  if (!window.confirm('确定恢复为默认琴音剧场预设吗？所有自定义条目和修改将被重置。')) return;
  editingPresetEntryId = '';
  writeKotonePreset(defaultKotonePreset());
  renderPresetModal();
  if ($('freePresetStatus')) $('freePresetStatus').textContent = '已恢复为默认琴音剧场预设。';
});
$('freePresetCustomPrompt')?.addEventListener('change', () => {
  const cur = readKotonePreset();
  cur.customPrompt = String($('freePresetCustomPrompt')?.value || '').trim().slice(0, 1500);
  writeKotonePreset(cur);
  if ($('freePresetStatus')) $('freePresetStatus').textContent = '已保存自定义补充规则，下一轮对话生效。';
});

$('freeMemoryBtn')?.addEventListener('click', openMemoryDialog);
$('freeMemorySummarizeBtn')?.addEventListener('click', () => { void summarizeStoryMemoryNow(); });
$('freeMemoryTabs')?.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-memory-tab]');
  if (!btn) return;
  memoryTab = btn.dataset.memoryTab || 'summaries';
  editingMemoryIdx = -1;
  renderMemoryModal();
});
$('freeMemoryList')?.addEventListener('click', (event) => {
  const editBtn = event.target.closest('[data-memory-edit]');
  if (editBtn) {
    editingMemoryIdx = Number(editBtn.dataset.memoryEdit);
    renderMemoryModal();
    return;
  }
  if (event.target.closest('[data-memory-cancel]')) {
    editingMemoryIdx = -1;
    renderMemoryModal();
    return;
  }
  const saveBtn = event.target.closest('[data-memory-save]');
  if (saveBtn && state?.storyMemory?.summaries) {
    const idx = Number(saveBtn.dataset.memorySave);
    const ta = $('freeMemoryList')?.querySelector(`[data-memory-edit-text="${idx}"]`);
    const nextText = String(ta?.value || '').trim().slice(0, 1200);
    if (!nextText) {
      if ($('freeMemoryStatus')) $('freeMemoryStatus').textContent = '总结内容不能为空。';
      return;
    }
    const nextSummaries = state.storyMemory.summaries.map((item, i) => (i === idx ? { ...item, text: nextText } : item));
    state = writeFreeSandboxSave({ ...state, storyMemory: { ...state.storyMemory, summaries: nextSummaries } });
    editingMemoryIdx = -1;
    if ($('freeMemoryStatus')) $('freeMemoryStatus').textContent = '已保存修改后的历史记忆。';
    renderMemoryModal();
    return;
  }
  const delBtn = event.target.closest('[data-memory-delete]');
  if (delBtn && state?.storyMemory?.summaries) {
    const idx = Number(delBtn.dataset.memoryDelete);
    const target = state.storyMemory.summaries[idx];
    if (!target || !window.confirm(`确定删除「${target.range || '该段'}」的历史总结吗？`)) return;
    const nextSummaries = state.storyMemory.summaries.filter((_, i) => i !== idx);
    state = writeFreeSandboxSave({ ...state, storyMemory: { ...state.storyMemory, summaries: nextSummaries } });
    editingMemoryIdx = -1;
    renderMemoryBadge();
    if ($('freeMemoryStatus')) $('freeMemoryStatus').textContent = `已删除「${target.range || '该段'}」的历史总结。`;
    renderMemoryModal();
  }
});

$('freeProfileBtn')?.addEventListener('click', openProfileDialog);
$('freeMenuProfileBtn')?.addEventListener('click', openProfileDialog);
$('freeProfileSaveBtn')?.addEventListener('click', saveProducerProfile);
$('freeProfileBio')?.addEventListener('input', updateProfileCount);

$('freeSettingsBtn')?.addEventListener('click', openSettingsDialog);
$('freeMenuSettingsBtn')?.addEventListener('click', openSettingsDialog);
$('sandboxSaveSettingsBtn')?.addEventListener('click', saveSandboxSettings);
$('sandboxApiTransport')?.addEventListener('change', syncApiTransportFields);
$('sandboxFastApiEnabled')?.addEventListener('change', () => {
  syncFastApiFields();
  saveSandboxSettings();
});
$('sandboxFastApiTransport')?.addEventListener('change', () => {
  syncFastApiFields();
  saveSandboxSettings();
});
[
  'sandboxApiTransport', 'sandboxTavernSource', 'sandboxTavernProxy', 'sandboxTavernPassword',
  'sandboxApiBase', 'sandboxApiModel', 'sandboxApiKey', 'sandboxRequestProtocol',
  'sandboxFastTavernSource', 'sandboxFastTavernProxy', 'sandboxFastTavernPassword',
  'sandboxFastApiBase', 'sandboxFastApiModel', 'sandboxFastApiKey', 'sandboxFastRequestProtocol',
  ...FAST_API_TASK_KEYS.map((key) => `sandboxFastTask_${key}`),
  'sandboxTtsEnabled', 'sandboxTtsProxy', 'sandboxTtsModel', 'sandboxTtsKey',
].forEach((id) => {
  $(id)?.addEventListener('change', saveSandboxSettings);
});
['sandboxTaaEnabled', 'sandboxPlateSharpen'].forEach((id) => {
  $(id)?.addEventListener('change', saveSandboxPicture);
});
$('sandboxDialogueFontSize')?.addEventListener('input', () => {
  applySandboxDialogueFontSize({ ...readSandboxPicture(), dialogueFontSize: $('sandboxDialogueFontSize')?.value });
});
$('sandboxDialogueFontSize')?.addEventListener('change', saveSandboxPicture);

setLivePictureOptions(readSandboxPicture());
fillSandboxSettings();

const freeCardShop = createCardShopModal({
  modalEl: $('freeCardShopModal'),
  getState: () => state,
  onBuyPacks: (packCount) => {
    if (!state) return { ok: false, reason: '请先进入沙盒' };
    const res = buyTcgPacks(state, packCount);
    if (!res.ok) return res;
    state = writeFreeSandboxSave(res.state);
    renderHud();
    if (res.ssrCount > 0) {
      app.setChatStatus(`初星牌店：抽到 ${res.ssrCount} 张 SSR！（花费 ${res.totalCost} 初星币）`);
    }
    return res;
  },
  onSetDeckCard: (commanderId, cardId, delta) => {
    if (!state) return { ok: false, reason: '请先进入沙盒' };
    const res = setTcgDeckCard(state, commanderId, cardId, delta);
    if (!res.ok) return res;
    state = writeFreeSandboxSave(res.state);
    return res;
  },
  onAutoFill: (commanderId) => {
    if (!state) return { ok: false, reason: '请先进入沙盒' };
    const res = autoFillTcgDeck(state, commanderId);
    if (!res.ok) return res;
    state = writeFreeSandboxSave(res.state);
    return res;
  },
  onClearDeck: (commanderId) => {
    if (!state) return { ok: false, reason: '请先进入沙盒' };
    const res = clearTcgDeck(state, commanderId);
    if (!res.ok) return res;
    state = writeFreeSandboxSave(res.state);
    return res;
  },
  onSelectCommander: (commanderId) => {
    if (!state) return;
    state = writeFreeSandboxSave(setTcgActiveCommander(state, commanderId));
  },
});

let activeTcgDuelPayload = null;
let activeTcgDuelIframe = null;

function closeTcgDuelModal() {
  const modal = $('freeTcgDuelModal');
  if (!modal) return;
  modal.hidden = true;
  modal.replaceChildren();
  activeTcgDuelPayload = null;
  activeTcgDuelIframe = null;
}

function launchTcgDuelIframe() {
  const modal = $('freeTcgDuelModal');
  if (!modal || !activeTcgDuelPayload) return;
  modal.innerHTML = `<div class="tcgd-frame-wrap">
    <button type="button" class="tcgd-float-close" data-tcgd-force-close>✕ 收起牌桌</button>
    <iframe class="tcgd-iframe" src="./tcg-duel.html?sandbox=1&v=20261213-stage-ui-v3" title="初星牌对决"></iframe>
  </div>`;
  activeTcgDuelIframe = modal.querySelector('iframe');
  modal.querySelector('[data-tcgd-force-close]')?.addEventListener('click', () => {
    closeTcgDuelModal();
  });
}

function challengeIdolToTcgDuel(idolId) {
  if (!state) return;
  const modal = $('freeTcgDuelModal');
  if (!modal) return;
  const entry = state.roster?.[idolId];
  const idolName = entry?.name || idolId;
  const readyCmd = tcgReadyCommander(state.tcg);
  if (!readyCmd) {
    const activeCmd = state.tcg?.activeCommander || 'kotone';
    const curCount = (state.tcg?.decks?.[activeCmd] || []).length;
    const inShop = state.currentLocationId === 'outing_cardshop';
    modal.innerHTML = `<div class="tcgd-intro-card">
      <span class="tcgd-intro-badge">HATSUBOSHI TCG · 尚未组满卡组</span>
      <p class="tcgd-intro-opener">你下意识摸向口袋，却发现牌盒还没塞满……</p>
      <p class="tcgd-intro-nod">当前卡组进度 <b>${curCount} / ${TCG_DECK_SIZE} 张</b>。需在商场「初星牌店」抽卡包并组满 ${TCG_DECK_SIZE} 张卡组，才能随时向任意在场偶像发起「来把初星牌吧」对决！</p>
      <div class="tcgd-intro-actions">
        <button type="button" class="tcgs-btn-primary" data-tcgd-open-deck>${inShop ? '打开初星牌店组卡' : '查看当前卡组'}</button>
        <button type="button" class="tcgs-btn-ghost" data-tcgd-cancel>知道了</button>
      </div>
    </div>`;
    modal.hidden = false;
    modal.querySelector('[data-tcgd-open-deck]')?.addEventListener('click', () => {
      closeTcgDuelModal();
      freeCardShop.open('deck');
    });
    modal.querySelector('[data-tcgd-cancel]')?.addEventListener('click', closeTcgDuelModal);
    return;
  }

  const profile = tcgOpponentProfile(idolId);
  const opener = TCG_GWENT_OPENERS[Math.floor(Math.random() * TCG_GWENT_OPENERS.length)];
  const cmdLabels = { kotone: '藤田琴音', saki: '花海咲季', hiro: '筱泽广' };
  activeTcgDuelPayload = {
    playerCommander: readyCmd,
    playerDeckIds: [...(state.tcg.decks[readyCmd] || [])],
    oppCommander: profile.commander,
    oppIdolId: idolId,
    oppIdolName: idolName,
    oppQuoteStart: profile.nodLine.replace(/^[「“]|[」”]$/g, ''),
    locationLabel: getSandboxLocation(state.currentLocationId)?.label || '学园',
  };

  modal.innerHTML = `<div class="tcgd-intro-card">
    <span class="tcgd-intro-badge">HATSUBOSHI TCG // 突发约战</span>
    <p class="tcgd-intro-opener">${opener}</p>
    <p class="tcgd-intro-nod"><em>${idolName}${profile.nodAction}</em></p>
    <p class="tcgd-intro-line">${profile.nodLine}</p>
    <div class="tcgd-intro-meta">
      <span>我方卡组：${cmdLabels[readyCmd] || readyCmd}（30张）</span>
      <span>对手：${idolName}（${cmdLabels[profile.commander] || profile.commander}牌风）</span>
    </div>
    <div class="tcgd-intro-actions">
      <button type="button" class="tcgs-btn-accent" data-tcgd-start>展开牌桌！</button>
      <button type="button" class="tcgs-btn-ghost" data-tcgd-cancel>算了，先聊正事</button>
    </div>
  </div>`;
  modal.hidden = false;
  modal.querySelector('[data-tcgd-start]')?.addEventListener('click', launchTcgDuelIframe);
  modal.querySelector('[data-tcgd-cancel]')?.addEventListener('click', closeTcgDuelModal);
}

window.addEventListener('message', (event) => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'TCG_DUEL_READY' && activeTcgDuelPayload && activeTcgDuelIframe?.contentWindow) {
    activeTcgDuelIframe.contentWindow.postMessage({
      type: 'TCG_DUEL_START',
      payload: activeTcgDuelPayload,
    }, '*');
  } else if (msg.type === 'TCG_DUEL_RESULT' && msg.payload && state) {
    const res = resolveTcgDuelOutcome(state, {
      idolId: msg.payload.oppIdolId,
      won: Boolean(msg.payload.won),
      playerScore: Number(msg.payload.playerScore) || 0,
      oppScore: Number(msg.payload.oppScore) || 0,
      turns: Number(msg.payload.turns) || 1,
    });
    if (res?.ok) {
      state = writeFreeSandboxSave(res.state);
      renderHud();
      app.setChatStatus(res.summary);
    }
  } else if (msg.type === 'TCG_DUEL_CLOSE') {
    closeTcgDuelModal();
  }
});

const freeStateModifier = createStateModifierModal({
  modalEl: $('freeCheatModal'),
  getState: () => state,
  getPresentIdolIds: () => (state ? peopleAtFreeLocation(state, state.currentLocationId, { l1Resolver: resolveRealL1 }).map((p) => p.idolId) : []),
  onApplyState: (nextState, { refreshStage = false } = {}) => {
    state = writeFreeSandboxSave(nextState);
    renderHud();
    if (refreshStage) presentLocationScene();
  },
  onTeleport: (locId) => {
    if (!locId || !state) return;
    moveToLocation(locId, { skipDeparture: true });
  },
});

$('freeMenuCheatBtn')?.addEventListener('click', () => {
  closeMenu();
  freeStateModifier.open();
});

const freePhotoMode = createPhotoModeController({
  studioEl: $('freePhotoStudio'),
  editorModalEl: $('freePhotoEditorModal'),
  flashEl: $('freePhotoFlash'),
  getContext: () => {
    if (!state) return { presentIdols: [], locationLabel: '初星学园', timeLabel: '白天', day: 1 };
    const present = peopleAtFreeLocation(state, state.currentLocationId, { l1Resolver: resolveRealL1 });
    const loc = getSandboxLocation(state.currentLocationId);
    return {
      presentIdols: present.map((p) => {
        const equippedId = state.wardrobe?.equipped?.[p.idolId];
        const outfit = equippedId ? SHOP_ITEMS.find((i) => i.id === equippedId) : null;
        return {
          id: p.idolId,
          name: p.name,
          short: p.entry?.short || p.name,
          costumeLabel: outfit?.label || outfit?.name || '日常校服',
        };
      }),
      locationLabel: loc?.label || '初星学园',
      timeLabel: formatFreeClock(state.clockMinutes),
      day: state.day || 1,
    };
  },
  onEnterStudio: () => {
    document.body.classList.add('is-photo-studio-open');
  },
  onExitStudio: () => {
    document.body.classList.remove('is-photo-studio-open');
    if (state) presentLocationScene();
  },
  onApplyPose: async ({ idolId, cue, face, look, effect, shot, camera }) => {
    if (!state || !idolId) return;
    const bg = locationBackgroundNow(state.currentLocationId);
    const speaker = idolId === 'fktn' ? 'kotone' : (idolId === 'amao' ? 'mao' : (idolId === 'hrnm' ? 'rinami' : idolId));
    const attrs = [
      'id="photo01"',
      `speaker="${speaker}"`,
      `cue="${cue || 'piece'}"`,
      `face="${face || 'happy'}"`,
      `look="${look || 'camera'}"`,
      effect ? `effect="${effect}"` : '',
      'position="center"',
      `background="${bg}"`,
      `shot="${shot || 'medium'}"`,
      camera ? `camera="${camera}"` : '',
      'wait="none"',
    ].filter(Boolean).join(' ');
    const script = `<beat ${attrs}>（摆好拍照姿势中…）</beat>`;
    await playScript(injectCostume(script, state.wardrobe?.equipped?.[idolId] || ''), { autoplay: false });
  },
  getCameraTransform: (idolId) => {
    const speakerId = idolId === 'fktn' ? 'kotone' : (idolId === 'amao' ? 'mao' : (idolId === 'hrnm' ? 'rinami' : idolId));
    const dir = app.director;
    const player = dir?.entries?.get(idolId)?.player
      || dir?.entries?.get(speakerId)?.player
      || [...(dir?.stage?.actors || [])][0];
    const cam = player?.camera;
    if (!cam) return null;
    cam.rotation.order = 'YXZ';
    const RAD2DEG = 180 / Math.PI;
    return {
      x: cam.position.x,
      y: cam.position.y,
      z: cam.position.z,
      rx: cam.rotation.x * RAD2DEG,
      ry: cam.rotation.y * RAD2DEG,
      rz: cam.rotation.z * RAD2DEG,
    };
  },
  applyCameraTransform: (idolId, tf) => {
    if (!tf) return;
    const speakerId = idolId === 'fktn' ? 'kotone' : (idolId === 'amao' ? 'mao' : (idolId === 'hrnm' ? 'rinami' : idolId));
    const dir = app.director;
    const player = dir?.entries?.get(idolId)?.player
      || dir?.entries?.get(speakerId)?.player
      || [...(dir?.stage?.actors || [])][0];
    const cam = player?.camera;
    if (!cam) return;
    const DEG2RAD = Math.PI / 180;
    cam.position.set(Number(tf.x) || 0, Number(tf.y) || 0, Number(tf.z) || 0);
    cam.rotation.order = 'YXZ';
    cam.rotation.set(
      (Number(tf.rx) || 0) * DEG2RAD,
      (Number(tf.ry) || 0) * DEG2RAD,
      (Number(tf.rz) || 0) * DEG2RAD,
    );
    cam.updateMatrixWorld();
    dir?.stage?.invalidate?.();
  },
  onCaptureFrame: async () => {
    const stage = app.director?.stage;
    let dataUrl = '';
    try {
      if (stage?.compose && stage?.canvas) {
        stage.compose();
        dataUrl = stage.canvas.toDataURL('image/png');
      } else {
        const c = document.querySelector('#beatStage canvas');
        if (c) dataUrl = c.toDataURL('image/png');
      }
    } catch {
      dataUrl = '';
    }
    if (!dataUrl) return null;
    return await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
  },
  onPublishPhoto: async ({ photoDataUrl, meta, caption }) => {
    const entry = state?.roster?.[meta.idolId];
    const relTier = entry ? relationTierFor(entry).label : '初识';
    const prompt = buildPhotoSnsPrompt({
      ...meta,
      idolPersonalityHint: entry ? `当前关系：${relTier}（好感 ${entry.affection}${entry.isProduced ? '，制作人的担当偶像' : ''}）` : '',
    });

    let parsed = null;
    const settings = collectChatSettingsFor('phoneChat');
    if (chatTransport(settings).ready) {
      try {
        const res = await localBridge.send(prompt, {
          settings,
          useHistory: false,
          timeoutMs: 0,
          maxTokens: 700,
          systemPrompt: '你是「初星学园」SNS初星圈与偶像反应生成器。请严格依据照片的结构化元数据与角色性格，只输出合法 JSON 对象，包含 reaction（偶像第一人称反应）与 comments（4条风格各异的网友评论数组）。',
          requestProtocol: 'standard',
          silent: true,
          useWorldbook: true,
          expectBeats: false,
        });
        parsed = parsePhotoSnsResponse(res?.rawText || res?.text || '', meta);
      } catch {
        parsed = parsePhotoSnsResponse('', meta);
      }
    } else {
      parsed = parsePhotoSnsResponse('', meta);
    }

    const decoList = [
      ...(meta.stickerLabels || []),
      ...(meta.doodleTexts || []).map((t) => `手写“${t}”`),
    ];
    const richSummary = [
      `${meta.poseLabel}+${meta.faceLabel}`,
      meta.filterLabel && meta.filterLabel !== '原图直出' ? `${meta.filterLabel}滤镜` : '',
      decoList.length ? `修图:${decoList.join('、')}` : '',
    ].filter(Boolean).join('，');
    const saved = addPhotoSnsPost(state, {
      idolId: meta.idolId,
      idolName: meta.idolName,
      locationLabel: meta.locationLabel,
      timeLabel: formatFreeClock(state.clockMinutes).replace(/^\S+\s/, ''),
      caption,
      photoDataUrl,
      metaSummary: richSummary,
      idolReaction: parsed.reaction,
      comments: parsed.comments,
    });
    state = writeFreeSandboxSave(saved.state);
    renderHud();
    app.setChatStatus(`📷 已将 ${meta.idolName} 的拍立得照片发布到初星圈！（好感 +2）`);
    return { ok: true, reaction: parsed.reaction, comments: parsed.comments, postId: saved.post?.id };
  },
  onOpenPhoneSns: () => {
    freePhone?.open?.();
    setTimeout(() => {
      document.querySelector('#sandboxPhoneGrid [data-phone-app="sns"]')?.click();
    }, 60);
  },
});

// Debug handle, like window.hatsuSandboxHome on the produce page.
window.hatsuFreeSandbox = { app, get state() { return state; }, freeCardShop, challengeIdolToTcgDuel, freeStateModifier, freePhotoMode };

// Boot
if (state && state.started) {
  enterSandbox(state);
} else {
  renderSetupScreen();
  $('freeStart').hidden = false;
}

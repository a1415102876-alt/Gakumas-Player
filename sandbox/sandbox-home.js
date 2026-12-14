import { BeatPlayerApp } from '../beat-player.js?v=20261208-head-height-v1';
import { setLivePictureOptions } from '../live-portrait.js?v=20261202-profile-bytes';
import { beatActorId } from '../beat-player-core.js?v=20261112-custom-bg-transition-v1';
import { advanceSandboxMinutes, applyStoryMinutes, buildSandboxSnapshot, createSandboxState, parseSandboxAdvance, parseSandboxClockSet, parseTimeMark, setSandboxClock, validateAction } from './sandbox-core.js?v=20261202-save-export-v1';
import { buildActionBeat, runSandboxAction } from './sandbox-beat.js?v=20261125-calendar-v1';
import { commitLongPlan, parseLongPlan, validateLongPlan } from './sandbox-planner.js?v=20261125-calendar-v1';
import { applyQuestEffects, getQuestStatusSummary, isFirstLiveReady, parsePraiseFlag } from './sandbox-quests.js?v=20261125-calendar-v1';
import {
  DEBUT_CHEER_CHOICES, buildDebutBackstageFallback, buildDebutBackstagePrompt, buildDebutResultFallback, buildDebutResultPrompt,
  buildDebutWaitingRoomFallback, buildDebutWaitingRoomPrompt, buildMilestoneFallbackScene, buildMilestonePrompt, calendarPromptLine,
  calendarStatusLine, calendarView, closeCalendarDay, debutLiveLaunchSpec, evaluateMilestone, formatMilestoneRewards, isDebutSuccess,
  isRestDay, milestoneAt, recordMilestone, restDayPromptLine,
} from './sandbox-calendar.js?v=20261202-live-remote';
import {
  applyIssueMarkers, applyIssueSignal, buildIssueFallbackScene, buildIssuePrompt, buildIssueRevealScenePrompt, buildIssueStageNote,
  dueFallbackReveal, issueBoard, parseIssueMarkers, refreshIssueUnlocks, resolvedIssueCount, revealCandidate, revealIssue, unlockIssuesByEvent,
} from './sandbox-issues.js?v=20261202-calendar-time-v1';
import { applySandboxSaveImport, clearSandboxSave, exportSandboxSaveBundle, formatSaveFilename, readSandboxSave, writeSandboxSave as writeSaveRaw } from './sandbox-save.js?v=20261202-save-export-v1';
import { createLocalChatBridge, normalizeChatReply } from '../beat-chat.js?v=20261208-no-timeout-v1';
import { TAVERN_SOURCES, TRUNCATED_REPLY_MESSAGE, chatTransport, normalizeChatTransport, normalizeTavernProxy, normalizeTavernSource } from '../chat-transport.js?v=20261121-st-port-v4';
import { importTavernWorldbook, loadTavernWorldbook } from '../worldbook-scan.js?v=20261205-line-worldbook';
import { applyFishTtsSettings, fishTtsStatus, resolveFishTtsSettings } from '../free-chat-tts.js?v=20261107-tts-domain-v1';
import { SANDBOX_CHAT_SETTINGS_KEY, buildSandboxChatSettings, mergeStoredChatSettings, readStoredFreeChatSettings } from './sandbox-chat.js?v=20261121-st-port-v4';
import { addPhoneFriend, appendPhoneMessage, buildPhoneLineMessages, cleanPhoneReply, defaultPhoneState, mountSandboxPhone, normalizePhoneState, PHONE_IDOL_PROFILES, PHONE_LINE_FORMAT } from './sandbox-phone.js?v=20261208-phone-notify-v1';
import { mountPhoneNotifier } from './sandbox-phone-notify.js?v=20261208-phone-notify-v1';
import { createSandboxStBridge, isSillyTavernHost } from './sandbox-st-bridge.js?v=20261208-no-timeout-v1';
import {
  acceptInvite, applyConditionToTraining, attachedIncidentFor, buildIncidentFallbackScene, buildIncidentScenePrompt, conditionBlocksLocation,
  conditionCommissionBonus, conditionOnDay, conditionOutingTrust, conditionView, declineInvite, deliverPhoneMessage, duePhoneMessage,
  incidentAttachLine, incidentLog, incidentPromptLine, inviteForSlot, normalizeIncidents, planIncidentDay, rollAttachIncident,
} from './sandbox-incidents.js?v=20261203-misuzu-line-v1';
import {
  applyTrainingGrowth, buildTrainingFallbackScene, buildTrainingIntroBeat, buildTrainingScenePrompt, extractGrowthNote, gainsText,
  growthCardView, growthJournalView, growthStageLine, planTrainingSession, setGrowthNote,
} from './sandbox-growth.js?v=20261203-misuzu-v1';
import {
  bookendFallbackScene, buildFarewellLinePrompt, buildFarewellPrompt, buildGreetingLinePrompt, buildGreetingPrompt, cleanLineText,
  farewellDone, farewellFallback, greetingFallback, greetingPending, markFarewell, markGreeted, markGreetingPending, spokenText,
} from './sandbox-day-bookends.js?v=20261203-misuzu-v1';
import {
  REACTION_LABELS, applyGameResult, buildGameScenePrompt, buildGiftScenePrompt, buildOutfitScenePrompt, buyItem, canGiveGift, equipOutfit, gameFallbackLine, gameMove, gameScore,
  giftFallbackLine, giveGift, injectCostume, noteGameSaid, noteGiftSaid, outfitFallbackLine, ownsUnlock, playGameRound, setLocalOutfitsAvailable, shopContextLine, shopItem, shopView, wearingCostume,
} from './sandbox-shop.js?v=20261202-force-costume-v1';
import { CONSOLE_GAME, SHOP_ITEMS } from './sandbox-shop-catalog.js?v=20261203-misuzu-v1';
import { createDayFlip, dayFlipPage } from './sandbox-day-flip.js?v=20261205-day-flip-v1';
import { applyRestHour, restDayEndMinutes, restDayMorning, restHourPrompt, restHourView } from './sandbox-rest-day.js?v=20261130-rest-hours-v2';
import {
  bondContextLine, bondHookView, bondJournalView, bondLevel, bondPerkValue, bondRankStatus, bondRankUpView, bondTrustCap, bondTrustCapped, buildBondEpisodePrompt, capBondTrust, extractBondMemory, markBondRankSeen,
} from './sandbox-bond.js?v=20261129-bond-v2';
import {
  appendCommissionBuzz, applyNightActivityToMorning, buildNightActivityPrompt, extractCommissionBuzz, extractNightActivityTag, hasNightActivityForDay,
  markSnsSeen, morningNightObservation, parseNightActivityReply, planNightlyIdolPost, recordNightActivity, snsFeedKeys, snsPhonePosts, toggleSnsLike,
} from './sandbox-sns.js?v=20261203-misuzu-v1';
import { createAiQueue } from './sandbox-ai-queue.js?v=20261125-ai-queue-v1';
import { describeGenerationFailure, shouldAutoRetry } from './sandbox-retry.js?v=20261125-retry-v1';
import { confineScriptToScenes, describeWhereabouts, sameSceneGroup, sceneChoices, sceneGroupFor } from './sandbox-scenes.js?v=20261125-scenes-v2';
import { applySceneCastPatch, buildSandboxContactPrompt, canonicalCastIdol, extractSceneCastPatch, latestPendingContact } from './sandbox-cast.js?v=20261125-scenes-v2';
import { affinityStageLabel, affinityStageTag, applyAffinityDelta, buildSandboxAiContext, parseAffinityDelta } from './sandbox-affinity.js?v=20261203-misuzu-v1';
import {
  MISUZU_SKIP_CHOICES, applyMisuzuIntrusionRewards, buildMisuzuIntrusionFallback, buildMisuzuIntrusionPrompt,
  buildMisuzuSkipChoiceFallback, buildMisuzuSkipChoicePrompt, buildMisuzuSkipFoundFallback, buildMisuzuSkipFoundPrompt,
  isMisuzu, misuzuWeatherOnDay, rollMisuzuSkipClass, shouldTriggerMisuzuIntrusion, skipChoiceById,
} from './sandbox-misuzu-mechanics.js?v=20261203-misuzu-v1';
import {
  appendEventArchive,
  applyDailyEventPatch,
  buildEventPlanPrompt,
  closeDailyEvent,
  dailyEventNeedsPlan,
  emptyDailyEvent,
  loadCsprtReferences,
  markEventOpeningPlayed,
  markEventPlanAttempted,
  parseEventBlueprint,
  buildEventOpeningFallback,
  buildEventOpeningPrompt,
  recentCsprtIds,
  splitEventPatch,
  eventPlanCanRetry,
} from './sandbox-event.js?v=20261028-daily-event-v4';
import { isSandboxCampusLocation, formatSandboxPresenceLine, producedIdolSoloSpot, sandboxIdolsAt, sandboxIdolsHere, sandboxPeopleHere } from './sandbox-presence.js?v=20261125-calendar-v1';
import {
  COMPANION_MODES, HUB_LOCATION_ID, NIGHT_INDEX, SLOT_ACTIONS, TRAINING_SPOTS, cancelSlotAction, canTravelInSlot, chooseCompanion,
  emptySlotDay, finishSlotAction, nextSlotDay, recordSlotVisit, slotActionAvailability, slotAt, slotCanEnd, slotClockMinutes,
  slotIndexAtMinutes, slotPips, soloGrowthFor, startSlotAction,
} from './sandbox-slots.js?v=20261125-calendar-v1';
import { sceneIdolId } from '../scene-protocol.js?v=20261111-hkne-motions-v1';
import {
  buildProduceOpeningPrompt,
  coerceOpeningBackgrounds,
  listProduceIdols,
  markProduceOpeningSeen,
  produceOpeningContext,
  produceRunStarted,
} from './sandbox-opening.js?v=20261205-opening-bg';
import { mountSmashGame } from './sandbox-smash.js?v=20261204-smash-v2';
import { buildSmashPromptContext, smashRankForPoints } from './sandbox-smash-engine.js?v=20261204-smash-v2';
import {
  activeCommissionAt,
  buildCommissionPlanPrompt,
  buildCommissionResultFallback,
  buildCommissionResultPrompt,
  buildCommissionSceneFallback,
  buildCommissionScenePrompt,
  commissionBoardFromPool,
  commissionChoiceForText,
  commissionFameTier,
  commissionTagLabel,
  commissionTierLabel,
  commissionsNeedPlan,
  emptyCommissionBoard,
  formatCommissionReward,
  parseCommissionBoard,
  rememberCommissionScene,
  setActiveCommission,
  settleCommission,
} from './sandbox-commissions.js?v=20261202-calendar-time-v1';
import { closeSideStoryDay, combineRewards, settleSideStory, sideStoryAt, triggerSideStory, refreshSideStoryClock } from './sandbox-side-story.js?v=20261125-calendar-v1';
import {
  OUTING_TONES, applyOutingRewards, buildOutingEndingPrompt, buildOutingFallbackScene, buildOutingOpeningPrompt, buildOutingTurnPrompt,
  computeOutingRewards, createOuting, formatOutingReward, parseOutingChoices, parseOutingSummary, pickOutingChoice, pickOutingCustomChoice, recordOutingScene, summarizeBeats,
} from './sandbox-outing.js?v=20261125-calendar-v1';
import { applySideStoryClueText, buildSideStoryCluePrompt, buildSideStorySceneFallback, buildSideStoryScenePrompt, formatSideStoryReward, planSideStoryBoard, sideStoryCompanionBonus, sideStoryFeedKeys, sideStoryPhoneFeed } from './sandbox-side-story-plan.js?v=20261125-calendar-v1';
import { buildSandboxFirstLivePrompt, buildSandboxPlanPrompt, normalizeSandboxFirstLiveReply, normalizeSandboxPlanReply } from './sandbox-ai.js?v=20261125-calendar-v1';
import { buildDayMemoryPrompt, sanitizeDayMemory, settleSandboxDay } from './sandbox-day.js?v=20261202-calendar-time-v1';
import { STORY_IDOLS, appendStoryLog, buildStoryGuidePrompt, emptyStoryGuide, normalizeStoryGuide, normalizeStoryLog, parseStoryGuide } from './sandbox-story-guide.js?v=20261202-calendar-time-v1';
import { buildDailyBundlePrompt, parseDailyBundle } from './sandbox-daily-bundle.js?v=20261204-bundle-v1';
import { buildDayActionLog } from './sandbox-journal.js?v=20261202-calendar-time-v1';
import { FRONT_GATE_MENU, OUTING_MENU, canLocationHostAction, getSandboxLocation, listSandboxLocations, locationAreaFor, locationAreaPlaces, migrateSandboxLocationBackground, sandboxCameraLocked, sandboxLocationBackground, sandboxLocationCameraOptions, syncSandboxLocationBackground } from './sandbox-world.js?v=20261202-night-bg-v1';
import { buildArrivalPrompt, buildIdolOrderPrompt, describeIdolOrder, fallbackOrderScript, idolVisible, normalizeIdolOrder, orderCommandFromChoice, planIdolOrder, presenceOpening, resolveArrival, withoutIdolCast } from './sandbox-orders.js?v=20261203-orders-idol-v1';
import { CITY_MAP_VIEW, renderSandboxMap } from './sandbox-map.js?v=20261028-field-garden-v1';
import { produceActionSettlement, produceMeters, rankSpriteStyle, rollProduceSpCandidates } from './sandbox-produce-stats.js?v=20261202-sp-training-v1';
import { SANDBOX_PICTURE_KEY, applyPictureTaaToggle, normalizeSandboxPicture } from './sandbox-picture.js?v=20261105-floor-ssr-v1';
import { installSandboxResponsiveLayout } from './sandbox-layout.js?v=20261029-desktop-layout-v3';
const PRODUCE_UI = './assets/sandbox-ui/';
const PRODUCE_CARDS = Object.freeze([
  ['lesson', 'Vo', 'Vo公开课', 'Lesson_Vo.png'],
  ['lesson', 'Da', 'Da公开课', 'Lesson_Da.png'],
  ['lesson', 'Vi', 'Vi公开课', 'Lesson_Vi.png'],
  ['training', 'Vo', 'Vo训练', 'Vo.png'],
  ['training', 'Da', 'Da训练', 'Da.png'],
  ['training', 'Vi', 'Vi训练', 'Vi.png'],
]);
const MINI_ICONS = Object.freeze({ Vo: 'Vo_Mini.png', Da: 'Da_Mini.png', Vi: 'Vi_mini.png' });

const BACKGROUND = '3d-adv-classroom-00-00-noon';
// 所有 AI 请求一次只发一个：玩家在等的排前面，后台生成的排后面。
const aiQueue = createAiQueue();
// 在 SillyTavern (st.html) 内嵌运行时激活酒馆伪同层桥接；独立打开时为 null。
const stBridge = isSillyTavernHost()
  ? createSandboxStBridge({
      onRemoteState(remoteState) {
        if (!remoteState || typeof remoteState !== 'object') return;
        const applied = applySandboxSaveImport(remoteState);
        if (!applied?.ok || !applied.state) return;
        state = writeSaveRaw(applied.state);
        localBridge.restore(state.chatHistory);
        sandboxPhone?.refresh?.();
        render();
        renderStartScreen();
      },
      onTtsConfig(config) {
        if (!config || typeof config !== 'object') return;
        applyFishTtsSettings(config, {
          persist: true,
          onError: (message) => app.setChatStatus(String(message || '角色语音播放失败'), 'error'),
        });
      },
    })
  : null;
// 每日事件先停用：一天由四个时段、支线和委托推动。
const DAILY_EVENT_ENABLED = false;
let slotBusy = false;
const field = (id) => document.getElementById(id);
let tavernBook = [];
let worldbookLoad = Promise.resolve(tavernBook);

function collectChatSettings() {
  return buildSandboxChatSettings(readStoredFreeChatSettings(), {
    idolName: state?.idolId || '藤田琴音',
    worldbookEntries: tavernBook,
  });
}

const localBridge = createLocalChatBridge({
  getSettings: collectChatSettings,
  currentDay: () => state?.day || 1,
  onRemember(idolId, turn) {
    const history = [...(state.chatHistory || []), {
      day: state.day,
      idolId,
      role: turn.role === 'assistant' ? 'assistant' : 'user',
      text: String(turn.text || '').slice(0, 240),
      content: String(turn.content || '').slice(0, 8000),
      label: String(turn.label || ''),
    }];
    state = writeSandboxSave({ ...state, chatHistory: history });
  },
});
function extractReplySummaryForMemory(rawText) {
  const source = String(rawText || '')
    .replace(/<tts\b[^>]*>[\s\S]*?<\/tts>/gi, '')
    .replace(/<relationship_update>[\s\S]*?<\/relationship_update>/gi, '')
    .replace(/<scene_cast>[\s\S]*?<\/scene_cast>/gi, '')
    .replace(/<choice>[\s\S]*?<\/choice>/gi, '')
    .replace(/<outing_summary>[\s\S]*?<\/outing_summary>/gi, '');
  const parts = [];
  const re = /<beat\b[^>]*>([\s\S]*?)<\/beat>/gi;
  let m;
  while ((m = re.exec(source))) {
    const clean = m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    if (clean) parts.push(clean);
  }
  const text = (parts.length ? parts.join(' ') : source.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim());
  return text.slice(0, 240);
}

function rememberStDialogue(userText, rawReply) {
  if (!stBridge || !state) return;
  const replyText = extractReplySummaryForMemory(rawReply);
  const userLine = String(userText || '').replace(/\s+/g, ' ').trim().slice(0, 240);
  if (!replyText && !userLine) return;
  const additions = [];
  if (userLine) {
    additions.push({
      day: state.day,
      idolId: state.idolId,
      role: 'user',
      text: userLine,
      content: userLine,
      label: '制作人',
    });
  }
  if (replyText) {
    additions.push({
      day: state.day,
      idolId: state.idolId,
      role: 'assistant',
      text: replyText,
      content: replyText,
      label: producedShortLabel(),
    });
  }
  state = writeSandboxSave({
    ...state,
    chatHistory: [...(state.chatHistory || []), ...additions].slice(-120),
  });
}

function recentDayMemoriesText(limit = 7) {
  return (state?.dayMemories || [])
    .filter((item) => item?.text && Number(item.day) < Number(state?.day || 9999))
    .slice(-limit)
    .map((item) => `第${item.day}日：${item.text}`)
    .join('；');
}

function buildStUserSummary(prompt, label = '') {
  const day = Math.max(1, Number(state?.day) || 1);
  const place = getSandboxLocation(state?.currentLocationId || 'idol_classroom')?.label || '学园';
  const slot = slotRunActive() ? slotAt(slotDayNow().slotIndex).label : formatTimeLabel(state?.time?.clockMinutes || 0);
  const spoken = playerLineFrom(prompt);
  if (spoken) return `【第${day}日 · ${slot} · ${place}】制作人：${spoken}`;
  const cleanLabel = String(label || '').trim();
  if (cleanLabel) return `【第${day}日 · ${slot} · ${place}】${cleanLabel}（担当：${state?.idolId || '藤田琴音'}）`;
  return `【第${day}日 · ${slot} · ${place}】继续推进与${state?.idolId || '藤田琴音'}的互动`;
}

const bridge = {
  requestContext: (...args) => localBridge.requestContext(...args),
  historyFor: (idolName) => localBridge.historyFor(idolName),
  clear: (idolName) => localBridge.clear(idolName),
  dispose: () => localBridge.dispose(),
  async send(prompt, options) {
    // 休息日的对话推进每小时日程，属于正式剧情（写楼层、结算好感与时间）；
    // 仅普通工作日主页未选行动时的闲聊走静默通道（不计入楼层）。
    const isQuietHomeChat = options?.quiet === true
      || (String(options?.requestId || '').startsWith('beat-chat-') && !restHoursActive());
    const payload = await aiQueue.run(
      async () => {
        if (stBridge && isQuietHomeChat) {
          const text = await stBridge.sendQuietPrompt(prompt, {
            system: options?.systemPrompt || options?.system || '',
            timeoutMs: options?.timeoutMs,
          });
          return { ok: true, requestId: options?.requestId || '', text, rawText: text };
        }
        if (stBridge) {
          const userSummary = options?.userSummary || buildStUserSummary(prompt, options?.label || '剧情互动');
          const res = await stBridge.sendPrimaryPrompt(prompt, {
            ...options,
            userSummary,
            system: options?.systemPrompt || options?.system || '',
          });
          rememberStDialogue(userSummary, res?.rawText || res?.text || '');
          return { ...res, requestId: options?.requestId || res?.requestId || '' };
        }
        return localBridge.send(prompt, options);
      },
      { foreground: true, label: options?.label || (isQuietHomeChat ? '主页闲聊' : '对话') },
    );
    if (isQuietHomeChat) return payload;
    const raw = payload?.rawText || payload?.text || '';
    const idolHere = idolVisible(state?.idolOrder, state?.currentLocationId);
    let next = idolHere ? applyAffinityDelta(state, parseAffinityDelta(raw, state?.idolId || '藤田琴音')).state : state;
    let changed = next.stats.trust !== state.stats.trust;
    const scenePatch = extractSceneCastPatch(raw);
    if (scenePatch.ok) {
      const castResult = applySceneCastPatch(next, scenePatch.patch);
      if (castResult.applied.length) {
        next = castResult.state;
        changed = true;
      }
    }
    if (idolHere) {
      const marked = applyIssueMarkers(next, parseIssueMarkers(raw), { candidateId: revealCandidate(next)?.id || '' });
      if (marked.state !== next) {
        next = marked.state;
        changed = true;
        noteIssueEvents(marked);
      }
    }
    if (idolHere && parsePraiseFlag(raw)) {
      const praised = applyQuestEffects(next, { type: 'praise', count: 1 });
      const before = next.questState?.['kotone-confidence']?.progress || 0;
      const after = praised.questState?.['kotone-confidence']?.progress || 0;
      if (after !== before) {
        next = praised;
        changed = true;
      }
    }
    // 休息日每轮对话就是一小时，由前端推进（sandbox-rest-day.js）；时段模式按时段推进，
    // 时间标记只会被去掉；育成开始前按时间标记推进时钟。
    let restOver = false;
    if (restHoursActive()) {
      const hour = applyRestHour(next, { label: playerLineFrom(prompt) });
      if (hour.applied) {
        next = hour.state;
        changed = true;
        restOver = hour.over;
      }
    }
    const markedMinutes = slotRunActive() || restHoursActive() ? 0 : parseTimeMark(raw);
    if (markedMinutes) {
      const story = applyStoryMinutes(next, markedMinutes);
      if (story.rolled) {
        void beginNextDay(story.state, story.overflow || 0);
        return payload;
      }
      if (story.applied) {
        next = story.state;
        changed = true;
      }
    }
    if (changed) {
      state = writeSandboxSave(next);
      render();
    }
    if (restOver) {
      deliverDuePhone();
      deliverNightlySns();
    }
  return payload;
  },
};
const initialPicture = readSandboxPicture();
setLivePictureOptions(initialPicture);
const responsiveLayout = installSandboxResponsiveLayout(document.querySelector('.sandbox-home-app'));
applySandboxDialogueFontSize(initialPicture);
const app = new BeatPlayerApp(document, { loadSample: false, chatBridge: bridge });
const syncBeatViewport = () => {
  responsiveLayout.refresh();
  applySandboxDialogueFontSize(readSandboxPicture());
  const resizeRuntimes = () => {
    const entries = app.director?.allEntries?.();
    entries?.forEach((entry) => entry?.player?.resize?.());
  };
  if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(resizeRuntimes);
  else resizeRuntimes();
};
window.addEventListener('resize', syncBeatViewport, { passive: true });
app.fixedPresentation = null;
app.fixedCameraOptions = null;
app.baseFixedPresentation = null;
app.baseFixedCameraOptions = null;
app.chatStaging = true;
app.preserveChatStaging = true;
app.chatReplyTokens = 6000;
app.chatReplyTimeoutMs = 0;
app.suggestActions = true;
app.onSuggestedActions = (options) => rememberSuggestedActions(options);
app.rewriteReplySource = (source) => absorbEventPatch(source, `chat-${state.day}-${state.time?.clockMinutes || 0}`);

function applyStageCamera(mode, locationId = state?.currentLocationId) {
  if (!sandboxCameraLocked(mode, locationId)) {
    app.fixedPresentation = null;
    app.fixedCameraOptions = null;
    return;
  }
  app.fixedPresentation = app.baseFixedPresentation;
  app.fixedCameraOptions = sandboxLocationCameraOptions(locationId);
}
const rawSetChatControlsDisabled = app.setChatControlsDisabled.bind(app);
app.setChatControlsDisabled = (disabled) => {
  rawSetChatControlsDisabled(disabled);
  if (!disabled) syncHomeChatLock();
};
const rawSendChatMessage = app.sendChatMessage.bind(app);
app.sendChatMessage = (value, options) => {
  if (isOutingChoiceActive()) {
    const customText = String(value || '').trim();
    if (!customText) return Promise.resolve(false);
    if (app.elements?.chatInput) app.elements.chatInput.value = '';
    void chooseOutingOption(customText);
    return Promise.resolve(true);
  }
  if (!isHomeFreeChatAllowed()) return Promise.resolve(false);
  return rawSendChatMessage(value, options);
};
app.prepareInlineChatStage = () => applyStageCamera('chat');
app.idolPresent = () => idolVisible(state?.idolOrder, state?.currentLocationId);
app.companyPresent = () => sandboxPeopleHere(state).some((person) => !person.isProducedIdol);
app.rewriteAbsentScript = (script) => withoutIdolCast(script, state?.idolId);
applyFishTtsSettings(resolveFishTtsSettings(), {
  onError: message => app.setChatStatus(String(message || '角色语音播放失败'), 'error'),
});

let state = readSandboxSave();

/** 存档都走这里：好感停在下一话羁绊剧情的门槛上，看完才能继续涨（sandbox-bond.js）。 */
function writeSandboxSave(next, storage) {
  const saved = writeSaveRaw(capBondTrust(next, Number(state?.stats?.trust) || 0), storage);
  if (stBridge && !storage) stBridge.saveHostState(saved);
  return saved;
}

// 导出的游戏服装（outfit:<key>）：优先读取 gakumas-player 的 outfit-manifest.json（支持 R2 与本地镜像），再回退探测本地目录。
setLocalOutfitsAvailable(false);
{
  const probeItem = SHOP_ITEMS.find((item) => String(item.costume || '').startsWith('outfit:'));
  const probeKey = probeItem ? String(probeItem.costume).slice('outfit:'.length) : '';
  const applyAvailable = (ok) => {
    setLocalOutfitsAvailable(Boolean(ok));
    if (ok && panelKind === 'shop') renderShopPanel();
  };
  fetch(new URL('../outfit-manifest.json', import.meta.url), { method: 'HEAD' })
    .then((response) => {
      if (response.ok) {
        applyAvailable(true);
        return;
      }
      if (!probeKey) {
        applyAvailable(false);
        return;
      }
      return fetch(new URL(`../library/file/outfits/${probeKey}/${probeKey}.glb`, import.meta.url), { method: 'HEAD' })
        .then((localRes) => applyAvailable(localRes.ok))
        .catch(() => applyAvailable(false));
    })
    .catch(() => {
      if (!probeKey) return applyAvailable(false);
      return fetch(new URL(`../library/file/outfits/${probeKey}/${probeKey}.glb`, import.meta.url), { method: 'HEAD' })
        .then((localRes) => applyAvailable(localRes.ok))
        .catch(() => applyAvailable(false));
    });
}

// 担当穿着商店买的衣服：每段剧本播放前给她的第一个 beat 加上服装。
state = restDayMorning(state);

const parseScriptRaw = app.parseScript.bind(app);
app.parseScript = (source = app.elements.script.value) => {
  if (!produceRunStarted(state)) {
    app.defaultCostumes = {};
    return parseScriptRaw(source);
  }
  const activeCostume = String(wearingCostume(state) || 'Default').replace(/^outfit:/i, '') || 'Default';
  app.defaultCostumes = { [state.idolId]: activeCostume };
  return parseScriptRaw(injectCostume(source, state.idolId, activeCostume, { force: true }));
};
const migratedLocationState = migrateSandboxLocationBackground(state);
if (migratedLocationState !== state) state = writeSandboxSave(migratedLocationState);
localBridge.restore(state.chatHistory);
let panelKind = 'home';
let mapView = null;
function returnToStartScreen() {
  app.setDialogueRevealEnabled?.(false);
  app.stop();
  app.chatState.pending = false;
  app.chatState.active = false;
  showPanel('home');
  renderStartScreen();
  render();
}

/** 发一次 AI 请求。foreground 表示玩家正在等结果，会排在后台请求前面。 */
function requestSandboxCompletion(prompt, { system, foreground = false, label = '' } = {}) {
  return aiQueue.run(() => requestSandboxCompletionNow(prompt, { system }), { foreground, label });
}

async function requestSandboxCompletionNow(prompt, { system } = {}) {
  if (stBridge) {
    const text = await stBridge.sendQuietPrompt(prompt, {
      system: system || '你是初星学园沙盒的行动规划器。严格遵守用户提示的输出格式。',
    });
    if (!text) throw new Error('AI 没有返回内容');
    return text;
  }
  let settings = {};
  try { settings = JSON.parse(localStorage.getItem('hatsuFreeChatSettings') || '{}') || {}; } catch { settings = {}; }
  const transport = chatTransport(settings);
  const { url, model } = transport;
  if (!transport.ready) throw new Error(transport.missing);
  const controller = new AbortController();
  // 反代 playground 和思考模型都慢，给足时间。排队的时间不算在内。
  const timer = null;
  try {
    const response = await transport.fetch(url, {
      method: 'POST',
      headers: transport.headers,
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: system || '你是初星学园沙盒的行动规划器。严格遵守用户提示的输出格式。' },
          { role: 'user', content: String(prompt || '') },
        ],
        temperature: Number.isFinite(Number(settings.temperature)) ? Number(settings.temperature) : .75,
        // 不设 max_tokens：思考模型的思考也算在上限里，设低了会把回复截断。
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      const detail = (await response.text().catch(() => '')).trim().replace(/\s+/g, ' ').slice(0, 200);
      throw new Error(`AI 请求失败：HTTP ${response.status}${detail ? ` ${detail}` : ''}`);
    }
    const json = await response.json();
    if (json?.choices?.[0]?.finish_reason === 'length') throw new Error(TRUNCATED_REPLY_MESSAGE);
    const text = String(json?.choices?.[0]?.message?.content || '').trim();
    if (!text) throw new Error('AI 没有返回内容');
    return text;
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('AI 请求超时');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function requestSandboxCompletionForeground(prompt, options = {}) {
  return requestSandboxCompletion(prompt, { ...options, foreground: true });
}

function escapeBeatText(value) {
  return String(value || '').replace(/[&<>]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[char]));
}

function contactOutcomeScript({ idolId, status, reason, location }) {
  const place = location?.label || '当前地点';
  const text = status === 'accepted'
    ? `${idolId}答应了你的邀请，正在前往${place}。`
    : status === 'delayed'
      ? `${idolId}回复说现在还不能马上过来${place}：${reason || '她需要先处理手头的事情。'}`
      : `${idolId}暂时拒绝了前往${place}的邀请：${reason || '她现在有自己的安排。'}`;
  return `<beat id="sandbox-contact-outcome" speaker="narrator" cue="talk" look="camera" position="center" background="${escapeBeatText(location?.background || BACKGROUND)}" shot="medium" wait="text"><display lang="zh">${escapeBeatText(text)}</display></beat>`;
}

async function dispatchIdolToCurrentLocation({ idolId } = {}) {
  const canonicalId = canonicalCastIdol(idolId);
  const location = getSandboxLocation(state.currentLocationId);
  if (!canonicalId) throw new Error('这个联系人还没有接入校内行踪。');
  if (app.chatState.pending || orderBusy) throw new Error('当前剧情还没有结束。');
  const existing = latestPendingContact(state, canonicalId, location.id);
  if (existing) throw new Error('这份邀请还在等待回复。');
  const requestId = `phone-${state.day}-${state.time.clockMinutes}-${Date.now().toString(36)}`;
  const draft = {
    ...state,
    contactRequests: [...(state.contactRequests || []), {
      id: requestId,
      idolId: canonicalId,
      fromLocationId: state.currentLocationId,
      destinationLocationId: location.id,
      status: 'pending',
      message: `邀请前往${location.label}`,
      reason: '',
      etaMinutes: 0,
      createdAt: { day: state.day, minutes: state.time.clockMinutes },
      resolvedAt: null,
    }],
  };
  state = writeSandboxSave(draft);
  render();
  try {
    let parsed = null;
    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const raw = await requestSandboxCompletionForeground(buildSandboxContactPrompt({
          idolId: canonicalId,
          requestId,
          destinationLocationId: location.id,
          destinationLabel: location.label,
          context: buildSandboxAiContext(state, { locationLabel: location.label, soloAction: !idolVisible(state.idolOrder, state.currentLocationId) }),
        }));
        const nextParsed = extractSceneCastPatch(raw);
        if (!nextParsed.ok) throw new Error('AI 没有返回可确认的联络结果。');
        parsed = nextParsed;
        break;
      } catch (error) {
        lastError = error;
        if (attempt === 0 && (shouldAutoRetry(error, attempt) || /联络结果/.test(String(error?.message || '')))) continue;
        throw error;
      }
    }
    if (!parsed) throw lastError || new Error('AI 没有返回可确认的联络结果。');
    const result = applySceneCastPatch(state, parsed.patch);
    const request = result.state.contactRequests.find((item) => item.id === requestId);
    if (!request || !['accepted', 'delayed', 'rejected'].includes(request.status)) {
      throw new Error('联络结果缺少 accepted、delayed 或 rejected。');
    }
    let next = result.state;
    if (request.status === 'accepted' && canonicalId !== state.idolId && !next.sceneCast[canonicalId]) {
      const fallbackCast = applySceneCastPatch(next, {
        cast: [{
          id: canonicalId,
          source: 'ai',
          status: 'here',
          locationId: location.id,
          anchor: 'door',
          intent: `应邀来到${location.label}`,
        }],
      });
      next = fallbackCast.state;
    }
    if (request.status === 'accepted' && canonicalId === state.idolId) {
      next.idolOrder = { mode: 'stay', locationId: location.id };
      delete next.sceneCast[canonicalId];
    }
    state = writeSandboxSave(next);
    render();
    if (request.status === 'accepted') {
      await playReplyScript(contactOutcomeScript({ idolId: canonicalId, status: request.status, reason: request.reason, location }));
    }
    return {
      status: request.status,
      message: request.status === 'accepted'
        ? `已接受：${location.label}见。`
        : request.status === 'delayed'
          ? `她暂时来不了，预计 ${request.etaMinutes || 30} 分钟后再联系。`
          : `她拒绝了这次邀请${request.reason ? `：${request.reason}` : '。'}`,
    };
  } catch (error) {
    state = writeSandboxSave({
      ...state,
      contactRequests: (state.contactRequests || []).filter((item) => item.id !== requestId),
    });
    render();
    throw error;
  }
}

function formatClock(minutes) {
  const value = Math.max(0, Number(minutes) || 0);
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

function formatTimeLabel(minutes) {
  const value = Math.max(0, Number(minutes) || 0);
  const hour = Math.floor(value / 60);
  const period = hour < 12 ? '上午' : hour < 18 ? '下午' : '晚上';
  return `${period} ${formatClock(value)}`;
}

function confirmCustomTime() {
  const parsed = parseSandboxClockSet(field('sandboxCustomTimeInput')?.value, state);
  const status = field('sandboxCustomTimeStatus');
  if (!parsed.ok) {
    if (status) status.textContent = parsed.reason === 'empty' ? '写下钟点，或倒退多久。' : '请写成 09:00、第1日 22:00，或倒退 8小时。';
    return;
  }
  const beforeDay = state.day;
  const beforeClock = state.time.clockMinutes;
  const result = setSandboxClock(state, parsed);
  state = writeSandboxSave(result.state);
  if (state.day !== beforeDay) {
    localBridge.restore(state.chatHistory);
    void ensureDailyEvent();
    void ensureDailyBundle();
  }
  render();
  if (state.day !== beforeDay) playDayFlip(beforeDay);
  const message = `时间从第 ${beforeDay} 日 ${formatTimeLabel(beforeClock)} 调到第 ${state.day} 日 ${formatTimeLabel(state.time.clockMinutes)}。`;
  if (status) status.textContent = message;
  app.setChatStatus(message);
  showPanel('home');
}

function closePassDialog() {
  const dialog = field('sandboxPassDialog');
  if (dialog) dialog.hidden = true;
}

function withDayMemory(memories, day, text) {
  const clean = sanitizeDayMemory(text);
  const next = (Array.isArray(memories) ? memories : []).filter((item) => item.day !== day);
  if (clean) next.push({ day, text: clean });
  return next;
}

function absorbEventPatch(source, sceneId) {
  const split = splitEventPatch(source);
  if (!split.patch) return split.script;
  const next = applyDailyEventPatch(state, split.patch, { sceneId });
  if (next !== state) {
    state = writeSandboxSave(next);
    render();
  }
  return split.script;
}

let eventPlanRequest = null;
let eventPlanMessage = '';

function eventPlanContext(current) {
  const memories = (current.dayMemories || []).slice(-7).map((item) => `第${item.day}日：${item.text}`);
  const quests = getQuestStatusSummary(current).map((quest) => `${quest.title} ${quest.progress}/${quest.target}`);
  const places = listSandboxLocations().map((location) => ({
    id: location.id,
    label: location.label,
    shortLabel: location.shortLabel,
  }));
  const occupied = (current.storyGuide?.stories || []).map((story) => {
    const place = getSandboxLocation(story.locationId).label;
    return `${(story.idols || []).join('、')}在${place}：${story.premise}`;
  });
  return { memories, quests, places, occupied };
}

let eventOpeningRequest = null;
let deferEventOpening = false;

function eventOpeningDue() {
  const event = state.dailyEvent;
  return Boolean(event?.blueprint?.title)
    && event.blueprint.day === state.day
    && event.record?.status !== 'closed'
    && !event.record?.openingPlayed;
}

async function playPendingEventOpening({ fallback = false } = {}) {
  if (deferEventOpening || eventOpeningRequest || eventPlanRequest || orderBusy || !eventOpeningDue()) return eventOpeningRequest;
  const day = state.day;
  const blueprint = state.dailyEvent.blueprint;
  hideRetryBar('event');
  eventOpeningRequest = (async () => {
    const located = getSandboxLocation(blueprint.locationId);
    const place = located.id === blueprint.locationId ? located : getSandboxLocation(state.currentLocationId);
    const background = sandboxLocationBackground(place, state.time?.clockMinutes);
    const order = normalizeIdolOrder(state.idolOrder);
    const producedHere = (blueprint.participants || []).includes(state.idolId);
    state = writeSandboxSave({
      ...state,
      currentLocationId: place.id,
      currentBackground: background,
      idolOrder: producedHere && order.mode !== 'follow' ? { mode: 'stay', locationId: place.id } : order,
    });
    syncInlineChat();
    applyStageCamera(place.id === 'home_classroom' ? 'home' : 'outing', place.id);
    render();
    rememberSuggestedActions([]);
    const openingInput = {
      idolName: state.idolId,
      placeLabel: blueprint.locationLabel || place.label,
      background,
      title: blueprint.title,
      hook: blueprint.narrativeHook,
      premise: blueprint.premise,
      participants: blueprint.participants,
    };
    let script = '';
    const usedFallback = Boolean(fallback);
    if (usedFallback) {
      script = buildEventOpeningFallback(openingInput);
    } else {
      app.chatState.pending = true;
      app.setChatControlsDisabled(true);
      app.setChatStatus(`正在演「${blueprint.title}」…`, 'busy');
      let lastError = null;
      try {
        for (let attempt = 0; attempt < 2; attempt += 1) {
          try {
            const payload = await bridge.send(buildEventOpeningPrompt(openingInput), { maxTokens: 1800, timeoutMs: 0 });
            const normalized = normalizeChatReply(absorbEventPatch(payload?.rawText || payload?.text || '', `event-open-${day}-${place.id}`), { preserveBackground: true, preserveStaging: true });
            if (!normalized.ok) throw new Error(normalized.error || '开场缺少完整的 Beat。');
            script = normalized.script;
            app.setChatStatus('');
            break;
          } catch (error) {
            lastError = error;
            if (attempt === 0 && shouldAutoRetry(error, attempt)) {
              app.setChatStatus(`「${blueprint.title}」开场没写成，自动重试一次…`, 'busy');
              continue;
            }
            break;
          }
        }
      } finally {
        app.chatState.pending = false;
        app.setChatControlsDisabled(false);
      }
      if (!script) {
        const message = `事件「${blueprint.title}」开场没写成：${describeGenerationFailure(lastError)}`;
        app.setChatStatus(message, 'error');
        showRetryBar({
          scope: 'event',
          message,
          retry: () => playPendingEventOpening(),
          fallback: () => playPendingEventOpening({ fallback: true }),
          locationId: place.id,
        });
        return;
      }
    }
    if (state.day !== day || !eventOpeningDue()) return;
    state = writeSandboxSave({
      ...state,
      dailyEvent: markEventOpeningPlayed(state.dailyEvent, { sceneId: `event-open-${day}-${place.id}`, placeLabel: place.label }),
    });
    render();
    await playReplyScript(script);
    app.setChatStatus(usedFallback
      ? `今天的事件是「${blueprint.title}」。开场在${place.label}，先演了一段。`
      : `今天的事件是「${blueprint.title}」。开场在${place.label}。`);
  })().finally(() => {
    eventOpeningRequest = null;
    renderRetryBar();
  });
  return eventOpeningRequest;
}

async function ensureDailyEvent() {
  if (!DAILY_EVENT_ENABLED) return;
  const day = state.day;
  if (eventPlanRequest) {
    await eventPlanRequest;
    await playPendingEventOpening();
    return;
  }
  if (!dailyEventNeedsPlan(state.dailyEvent, day)) {
    await playPendingEventOpening();
    return;
  }
  const previous = state.dailyEvent;
  if (previous?.blueprint?.title && previous.blueprint.day !== day) {
    const closed = closeDailyEvent(previous, { reason: previous.record?.introduced ? 'carried_over' : 'missed' });
    state = writeSandboxSave({
      ...state,
      dailyEvent: emptyDailyEvent(day),
      eventArchive: appendEventArchive(state.eventArchive, closed),
    });
  }
  if (!dailyEventNeedsPlan(state.dailyEvent, day)) {
    await playPendingEventOpening();
    return;
  }
  eventPlanRequest = (async () => {
    eventPlanMessage = '';
    renderEventRetry();
    app.setChatStatus('正在想今天会碰上什么…', 'busy');
    let references = [];
    try {
      references = await loadCsprtReferences({
        idolName: state.idolId,
        day,
        recentIds: recentCsprtIds(state.eventArchive),
      });
    } catch (error) {
      console.info('[sandbox] 参考剧本这次没有读到', error);
      references = [];
    }
    if (state.day !== day) return;
    const context = eventPlanContext(state);
    const text = await requestSandboxCompletion(buildEventPlanPrompt({
      day,
      idolName: state.idolId,
      memories: context.memories,
      quests: context.quests,
      places: context.places,
      occupied: context.occupied,
      archive: state.eventArchive,
      references,
    }), {
      system: '你是初星学园的事件设计师。只输出一个 JSON 对象，不要解释。',
      maxTokens: 1800,
    });
    const parsed = parseEventBlueprint(text, {
      day,
      idolName: state.idolId,
      referenceIds: references.map((item) => item.id),
      places: context.places,
      fallbackLocationId: state.currentLocationId,
    });
    if (!parsed.ok) throw new Error(parsed.error);
    if (state.day !== day) return;
    eventPlanMessage = '';
    state = writeSandboxSave({ ...state, dailyEvent: parsed.event });
    render();
    const placeLabel = state.dailyEvent.blueprint.locationLabel || '这里';
    app.setChatStatus(`今天的事件是「${state.dailyEvent.blueprint.title}」。正在准备${placeLabel}的开场…`, 'busy');
  })().catch((error) => {
    if (state.day !== day) return;
    const message = String(error?.message || error);
    if (message.includes('尚未填写')) {
      eventPlanMessage = '请先在设置里填写闲聊 API';
      renderEventRetry();
      app.setChatStatus('今天的事件还没写：请先在设置里填写闲聊 API。', 'error');
      return;
    }
    eventPlanMessage = message;
    state = writeSandboxSave({ ...state, dailyEvent: markEventPlanAttempted(state.dailyEvent, day, message) });
    render();
    app.setChatStatus(`今天的事件没有写成：${message}`, 'error');
  }).finally(() => {
    eventPlanRequest = null;
    renderEventRetry();
    if (state.day !== day) {
      void ensureDailyEvent();
      void ensureDailyBundle();
    }
  });
  const request = eventPlanRequest;
  await request;
  await playPendingEventOpening();
}

let commissionRequest = null;
let commissionSceneRequest = null;
let dailyBundleRequest = null;

/** 把每日「故事指导 + 支线手机线索 + 对外商业委托」合并成同一次 AI 请求，避免多条提示词同时发出。 */
async function ensureDailyBundle({ forceStories = false } = {}) {
  if (!produceRunStarted(state)) return undefined;
  const day = state.day;
  if (dayMemoryRequest) {
    if (state.flags?.sideStoryPlannedDay !== day) setSideStoryStatus(day, { state: 'waiting' });
    return dayMemoryRequest;
  }
  const needCommissions = commissionsNeedPlan(state.commissions, day);
  const needStories = Boolean(forceStories) || state.flags?.sideStoryPlannedDay !== day;
  if (!needCommissions && !needStories) return undefined;
  if (dailyBundleRequest) return dailyBundleRequest;

  dailyBundleRequest = (async () => {
    const idolName = state.idolId;
    const fame = Number(state.wallet?.fame) || 0;
    const existingGuide = normalizeStoryGuide(state.storyGuide, day);
    const hasGuide = !forceStories && existingGuide.day === day && existingGuide.stories.length > 0;
    const requestStories = needStories && !hasGuide;

    if (needStories) setSideStoryStatus(day, { state: 'pending' });

    // 如果故事指导已存在（例如旧存档），且不需要请求 AI 写故事指导，只补委托或直接排支线
    if (!requestStories && !needCommissions) {
      const board = planSideStoryBoard(existingGuide, { day, now: state.time.clockMinutes, producedIdolId: idolName });
      state = writeSandboxSave({ ...state, sideStories: board, flags: { ...state.flags, sideStoryPlannedDay: day } });
      setSideStoryStatus(day, board.items.length
        ? { state: 'ready', count: board.items.length, clues: 'template' }
        : { state: 'empty', message: '故事指导里的小事都已经过了时段，或者都和担当有关' });
      render();
      return;
    }

    hideRetryBar('daily_bundle');
    let bundle = null;
    let errorMsg = '';
    const prompt = buildDailyBundlePrompt({
      state,
      includeMemory: false,
      includeMissedFarewell: false,
      includeStories: requestStories,
      includeCommissions: needCommissions,
      restDayLine: restDayPromptLine(state),
    });
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const reply = await requestSandboxCompletion(prompt, {
          label: '每日规划',
          system: '你是初星学园沙盒的每日规划器。严格按要求只输出一个 JSON 对象，不要解释。',
          maxTokens: 2600,
        });
        if (state.day !== day) return;
        const parsed = parseDailyBundle(reply, {
          day,
          now: state.time.clockMinutes,
          producedIdolId: idolName,
          fame,
          includeMemory: false,
          includeMissedFarewell: false,
          includeStories: requestStories,
          includeCommissions: needCommissions,
        });
        if (!parsed.ok || (requestStories && !parsed.storyGuide?.stories?.length)) {
          throw new Error('AI 回复里没有能用的故事指导（格式不对或地点、时段不合规）');
        }
        bundle = parsed;
        errorMsg = '';
        break;
      } catch (error) {
        errorMsg = describeGenerationFailure(error) || String(error?.message || error);
        console.info('[sandbox] 每日合并规划失败', error);
        if (attempt === 0 && (shouldAutoRetry(error, attempt) || /JSON|故事指导|格式/i.test(String(error?.message || '')))) {
          app.setChatStatus('每日规划没写成，自动重试一次…', 'busy');
          continue;
        }
        break;
      }
    }
    if (state.day !== day) return;

    const patch = {};
    if (needCommissions) {
      patch.commissions = bundle?.commissions || commissionBoardFromPool({ day, idolName, fame });
    }
    if (needStories) {
      const guide = requestStories ? (bundle?.storyGuide || emptyStoryGuide(day)) : existingGuide;
      const board = requestStories
        ? (bundle?.sideStories || planSideStoryBoard(guide, { day, now: state.time.clockMinutes, producedIdolId: idolName }))
        : planSideStoryBoard(guide, { day, now: state.time.clockMinutes, producedIdolId: idolName });
      patch.storyGuide = guide;
      patch.sideStories = board;
      patch.flags = { ...state.flags, sideStoryPlannedDay: day };
      state = writeSandboxSave({ ...state, ...patch });
      if (board.items.length) {
        setSideStoryStatus(day, { state: 'ready', count: board.items.length, clues: bundle?.cluesApplied ? 'ai' : 'template' });
        app.setChatStatus(`小手机上有 ${board.items.length} 件今天的事，看看 Hatsuboshi Today 和初星圈。`);
      } else if (!guide.stories.length) {
        setSideStoryStatus(day, { state: 'failed', message: errorMsg || '今天没有故事指导' });
        const retryMsg = `每日规划没写成：${errorMsg || '今天没有故事指导'}`;
        app.setChatStatus(retryMsg, 'error');
        showRetryBar({
          scope: 'daily_bundle',
          message: retryMsg,
          retry: () => { void ensureDailyBundle({ forceStories: true }); },
          locationId: state.currentLocationId,
        });
      } else {
        setSideStoryStatus(day, { state: 'empty', message: '故事指导里的小事都已经过了时段，或者都和担当有关' });
      }
    } else if (Object.keys(patch).length) {
      state = writeSandboxSave({ ...state, ...patch });
    }
    render();
  })().finally(() => {
    dailyBundleRequest = null;
    commissionRequest = null;
    sideStoryRequest = null;
  });
  commissionRequest = dailyBundleRequest;
  sideStoryRequest = dailyBundleRequest;
  return dailyBundleRequest;
}

async function ensureDailyCommissions() {
  return ensureDailyBundle();
}

const COMMISSION_SYSTEM = '你在写初星学园沙盒的外部商业委托演出。担当偶像是 {{idol}}。人物要点：{{core}}。严格按用户消息里的要求输出 <beat> 与指定标签，不要输出解释。';

/**
 * 委托开场 / 收尾共用生成：复用 bridge.send（带人设与世界书），支持偶发失败自动重试一次。
 * 返回 { ok: true, script, options, raw } 或 { ok: false, error }。
 */
async function writeCommissionScene(prompt, statusText, { needsFourOptions = false, extractBuzz = false } = {}) {
  let lastError = null;
  let withoutChoices = null;
  const sceneBg = state.currentBackground || BACKGROUND;
  app.chatState.pending = true;
  app.setChatControlsDisabled(true);
  app.setChatStatus(statusText, 'busy');
  renderRetryBar();
  try {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const payload = await bridge.send(prompt, {
          useHistory: false,
          characterName: state.idolId,
          systemPrompt: COMMISSION_SYSTEM,
          normalizeOptions: { background: sceneBg, preserveStaging: true },
          timeoutMs: 0,
        });
        const raw = payload?.rawText || payload?.text || '';
        const source = extractBuzz ? extractCommissionBuzz(raw).script : raw;
        const normalized = normalizeChatReply(source, { background: sceneBg, preserveStaging: true });
        if (!normalized.ok || !normalized.script) throw new Error(normalized.error || '委托演出缺少完整的 Beat。');
        const result = { ok: true, script: normalized.script, options: normalized.options || [], raw };
        if (needsFourOptions && result.options.length !== 4 && attempt === 0) {
          withoutChoices = result;
          app.setChatStatus(`${statusText}（回复里没有四个现场选项，重写一次）`, 'busy');
          continue;
        }
        app.setChatStatus('');
        return result;
      } catch (error) {
        lastError = error;
        console.info('[sandbox] 委托演出没写成', error);
        if (withoutChoices) break;
        if (!shouldAutoRetry(error, attempt)) break;
        app.setChatStatus(`${statusText}（没写成，自动重试一次）`, 'busy');
      }
    }
  } finally {
    app.chatState.pending = false;
    app.setChatControlsDisabled(false);
    renderRetryBar();
  }
  if (withoutChoices) {
    app.setChatStatus('');
    return withoutChoices;
  }
  return { ok: false, error: lastError || new Error('委托演出没写成') };
}

async function playCommissionScene(slotIndex, { fallback: useFallback = false } = {}) {
  if (commissionSceneRequest || app.chatState.pending || deferEventOpening) return commissionSceneRequest;
  const slot = state.commissions?.slots?.[Number(slotIndex)];
  if (!slot || slot.status === 'done') return null;
  const location = getSandboxLocation(slot.locationId);
  const day = state.day;
  hideRetryBar('commission');
  showPanel('home');
  commissionSceneRequest = (async () => {
    rememberSuggestedActions([]);
    const sceneBg = state.currentBackground || sandboxLocationBackground(location, state.time?.clockMinutes);
    const fallback = buildCommissionSceneFallback(slot, state.idolId, { background: sceneBg });
    let script = fallback.script;
    let options = fallback.options;
    if (!useFallback) {
      const written = await writeCommissionScene(buildCommissionScenePrompt({
        idolName: state.idolId,
        day: state.day,
        clockLabel: formatTimeLabel(state.time.clockMinutes),
        slot,
        locationLabel: location.label,
        locationDescription: location.description,
        background: sceneBg,
        calendarLine: calendarPromptLine(state),
      }), `正在写委托「${slot.title}」的现场开场…`, { needsFourOptions: true });
      if (state.day !== day || getSandboxLocation(state.currentLocationId).id !== location.id) return;
      if (!written.ok) {
        const message = `委托开场没写成：${describeGenerationFailure(written.error)}`;
        app.setChatStatus(message, 'error');
        showRetryBar({
          scope: 'commission',
          message,
          retry: () => playCommissionScene(slotIndex),
          fallback: () => playCommissionScene(slotIndex, { fallback: true }),
          locationId: location.id,
        });
        return;
      }
      script = written.script;
      if (written.options?.length === 4) options = written.options;
    }
    if (state.day !== day || getSandboxLocation(state.currentLocationId).id !== location.id) return;
    const remembered = rememberCommissionScene(state.commissions, slot.slotIndex, options);
    if (!remembered.ok) return;
    state = writeSandboxSave({ ...state, commissions: remembered.board });
    rememberSuggestedActions(remembered.options);
    render();
    app.setChatStatus(`「${slot.title}」的四个现场处理写在「选项」里。点一项就会结算。`, 'busy');
    await playReplyScript(script);
    app.setChatStatus(`「${slot.title}」的四个现场处理写在「选项」里。点一项就会结算。`);
  })().finally(() => {
    commissionSceneRequest = null;
    render();
  });
  return commissionSceneRequest;
}

async function playCommissionResultScene({
  slot,
  tier,
  choiceText,
  incident,
  bonus = 0,
  rolled = false,
  overflow = 0,
  fallback: useFallback = false,
}) {
  if (commissionSceneRequest || app.chatState.pending) return;
  const location = getSandboxLocation(slot.locationId);
  const day = state.day;
  hideRetryBar('commission');
  commissionSceneRequest = (async () => {
    const sceneBg = state.currentBackground || sandboxLocationBackground(location, state.time?.clockMinutes);
    const present = idolVisible(state.idolOrder, state.currentLocationId);
    const fallbackScript = [
      buildCommissionResultFallback(slot, tier, state.idolId, { background: sceneBg }),
      incident ? buildIncidentFallbackScene(state, incident, { background: sceneBg, present }) : '',
    ].filter(Boolean).join('\n');
    let script = fallbackScript;
    let buzzText = '';
    if (!useFallback) {
      const prompt = [buildCommissionResultPrompt({
        idolName: state.idolId,
        day: state.day,
        clockLabel: formatTimeLabel(state.time.clockMinutes),
        slot,
        tier,
        choiceText,
        background: sceneBg,
        calendarLine: calendarPromptLine(state),
      }), incidentPromptLine(state), incidentAttachLine(incident)].filter(Boolean).join('\n');
      const written = await writeCommissionScene(prompt, `正在写「${slot.title}」的现场收尾…`, { extractBuzz: true });
      if (state.day !== day) return;
      if (!written.ok) {
        const message = `委托收尾没写成（奖励已结算）：${describeGenerationFailure(written.error)}`;
        app.setChatStatus(message, 'error');
        showRetryBar({
          scope: 'commission',
          message,
          retry: () => playCommissionResultScene({ slot, tier, choiceText, incident, bonus, rolled, overflow }),
          fallback: () => playCommissionResultScene({ slot, tier, choiceText, incident, bonus, rolled, overflow, fallback: true }),
          locationId: state.currentLocationId,
        });
        return;
      }
      script = written.script;
      buzzText = extractCommissionBuzz(written.raw).buzz;
    }
    const buzzed = appendCommissionBuzz(state, { slot, tier, text: buzzText });
    state = writeSandboxSave(buzzed.state);
    renderPhoneBadge();
    const incidentText = incident ? ` · 碰上了「${incident.title}」${incident.effectsText ? `（${incident.effectsText}）` : ''}` : '';
    const summary = `${slot.title} · ${commissionTierLabel(tier)} · ${formatCommissionReward(tier)}${bonus ? ` · 今日状况 初星币 +${bonus}` : ''}${incidentText}`;
    app.setChatStatus(summary, 'busy');
    await playReplyScript(script);
    completeSlot({ label: slot.title, locationId: slot.locationId });
    app.setChatStatus(`${summary}${slotRunActive() ? '。点按钮进入下一个时段。' : '。'}`);
    if (rolled && !slotRunActive()) await beginNextDay(state, overflow || 0);
  })().finally(() => {
    commissionSceneRequest = null;
    render();
  });
  return commissionSceneRequest;
}

async function resolveCommissionChoice(slotIndex, tier, choiceText) {
  if (app.chatState.pending || commissionSceneRequest) return;
  const coinsBefore = Number(state.wallet?.coins) || 0;
  const result = settleCommission(state, slotIndex, tier);
  if (!result.ok) {
    app.setChatStatus('这份委托现在结不了。', 'error');
    return;
  }
  state = writeSandboxSave(result.state);
  const bonus = conditionCommissionBonus(state, (Number(state.wallet?.coins) || 0) - coinsBefore);
  if (bonus) state = writeSandboxSave({ ...state, wallet: { ...state.wallet, coins: (Number(state.wallet?.coins) || 0) + bonus } });
  noteCommissionForIssues();
  const incident = noteActionIncident('commission', { locationId: result.slot.locationId });
  rememberSuggestedActions([]);
  render();
  await playCommissionResultScene({
    slot: result.slot,
    tier,
    choiceText,
    incident,
    bonus,
    rolled: result.rolled,
    overflow: result.overflow,
  });
}

// ---------- 支线 ----------
let sideStoryRequest = null;
let sideGuideRequestedDay = 0;
let sideSceneBusy = false;

function syncSideStoryClock() {
  const board = state?.sideStories;
  if (!board?.items?.length || board.day !== state.day) return;
  const result = refreshSideStoryClock(board, state.time.clockMinutes);
  if (!result.hinted.length && !result.missed.length) return;
  state = writeSandboxSave({ ...state, sideStories: result.board });
}

/** 每天一次：复用每日合并规划，一次请求同时生成故事指导、支线手机线索与委托。 */
async function ensureDailySideStories() {
  return ensureDailyBundle();
}

function setSideStoryStatus(day, status) {
  const next = { day, state: status.state, count: Number(status.count) || 0, clues: status.clues || '', message: String(status.message || '').slice(0, 160) };
  state = writeSandboxSave({ ...state, flags: { ...state.flags, sideStoryStatus: next } });
}

/** 今天的支线没生成出来时重新来一次：单次请求生成故事指导与线索。 */
async function regenerateSideStories() {
  if (sideStoryRequest || dailyBundleRequest || !produceRunStarted(state)) return;
  if (state.sideStories?.day === state.day && state.sideStories.items?.length) return;
  sideGuideRequestedDay = 0;
  state = writeSandboxSave({
    ...state,
    storyGuide: emptyStoryGuide(state.day),
    flags: { ...state.flags, sideStoryPlannedDay: 0 },
  });
  setSideStoryStatus(state.day, { state: 'pending' });
  render();
  app.setChatStatus('正在重新生成今天的支线…', 'busy');
  await ensureDailyBundle({ forceStories: true });
  const status = state.flags?.sideStoryStatus;
  if (status?.state === 'ready') app.setChatStatus(`今天有 ${status.count} 条支线了，看看小手机。`);
  else if (status?.message) app.setChatStatus(`支线还是没生成：${status.message}`, 'error');
  render();
}

const SIDE_ITEM_STATUS = Object.freeze({ hidden: '还没出现', hinted: '等你去', triggered: '进行中', settled: '已完成', missed: '错过了', expired: '过期了' });

function sideStoryJournalMarkup(dayNumber, current) {
  if (!current) {
    const archived = (state.sideStoryArchive || []).filter((item) => item.day === dayNumber);
    if (!archived.length) return '';
    const rows = archived.map((item) => `<div class="sandbox-journal-entry">${escapeHtml(item.title)} · ${escapeHtml(item.cast.join('、'))} · ${escapeHtml(SIDE_ITEM_STATUS[item.status] || item.status)}${item.outcome ? `<br>${escapeHtml(item.outcome)}` : ''}</div>`).join('');
    return `<h3>支线</h3>${rows}`;
  }
  const status = state.flags?.sideStoryStatus?.day === dayNumber ? state.flags.sideStoryStatus : null;
  const board = state.sideStories?.day === dayNumber ? state.sideStories.items || [] : [];
  let head = '';
  if (board.length) {
    const clues = status?.clues === 'ai' ? 'AI 改写的线索' : '模板线索';
    head = `今天生成了 ${board.length} 条支线 · ${clues}${status?.message ? `<br>${escapeHtml(status.message)}` : ''}`;
  } else if (sideStoryRequest || status?.state === 'pending') {
    const queue = aiQueue.snapshot();
    const ours = ['故事指导', '支线线索', '每日规划', '跨日规划'];
    const where = queue.running && !ours.includes(queue.running) ? '排队中，前面还有别的请求' : '正在生成';
    head = `今天的支线${where}…`;
  } else if (status?.state === 'waiting' || dayMemoryRequest) {
    head = '正在整理昨天的记忆，写完后再生成今天的支线…';
  } else if (status?.state === 'failed') {
    head = `今天的支线没有生成：${escapeHtml(status.message || '原因不明')}`;
  } else if (status?.state === 'empty') {
    head = `今天没有能用的支线：${escapeHtml(status.message)}`;
  } else {
    head = '今天的支线还没开始生成。';
  }
  const canRetry = !board.length && !sideStoryRequest && !dayMemoryRequest;
  const retry = canRetry ? '<button type="button" class="sandbox-journal-retry" data-side-retry>重新生成今天的支线</button>' : '';
  const rows = board.map((item) => {
    const window = item.trigger?.window;
    const when = window ? slotAt(slotIndexAtMinutes(window.start)).label : '';
    const place = item.trigger?.locationId ? getSandboxLocation(item.trigger.locationId).label : '';
    return `<div class="sandbox-journal-entry">${escapeHtml(item.title)} · ${escapeHtml([when, place].filter(Boolean).join(' · '))} · ${escapeHtml(item.cast.join('、'))} · ${escapeHtml(SIDE_ITEM_STATUS[item.status] || item.status)}</div>`;
  }).join('');
  return `<h3>支线</h3><div class="sandbox-journal-entry sandbox-journal-status">${head}</div>${rows}${retry}`;
}

let journalMarkupCache = '';

function sideStoryHere() {
  if (!state?.sideStories?.items?.length || state.sideStories.day !== state.day) return null;
  const here = getSandboxLocation(state.currentLocationId).id;
  const ids = [here, ...sceneGroupFor(here).scenes.map((scene) => scene.locationId).filter((id) => id !== here)];
  for (const locationId of ids) {
    const found = sideStoryAt(state.sideStories, {
      locationId,
      minutes: state.time.clockMinutes,
      producedPresent: idolVisible(state.idolOrder, here),
      inventory: state.inventory,
    });
    if (found) return { ...found, locationId };
  }
  return null;
}

function renderSideStoryHook() {
  const button = field('sandboxSideStoryHook');
  if (!button) return;
  const found = sideSceneBusy ? null : sideStoryHere();
  const visible = !slotRunActive() && found?.phase === 'trigger';
  button.hidden = !visible;
  if (!visible) return;
  button.dataset.sideStoryId = found.story.id;
  const title = button.querySelector('strong');
  const hint = button.querySelector('em');
  if (title) title.textContent = found.story.title;
  if (hint) hint.textContent = `${found.story.cast.join('、')}就在附近`;
}

function combinedPhoneFeed() {
  const side = sideStoryPhoneFeed(state);
  return {
    today: side.today,
    posts: [...snsPhonePosts(state), ...side.posts],
  };
}

function renderPhoneBadge() {
  const seen = new Set(Array.isArray(state.flags?.sideFeedSeen) ? state.flags.sideFeedSeen : []);
  const keys = [...snsFeedKeys(state), ...sideStoryFeedKeys(state)];
  const unread = keys.filter((key) => !seen.has(key)).length + (state.flags?.lineUnread ? 1 : 0);
  ['sandboxPhoneCorner', 'sandboxPhoneBtn'].forEach((id) => {
    const button = field(id);
    if (!button) return;
    if (unread) button.dataset.badge = String(unread);
    else delete button.dataset.badge;
  });
}

function markSideFeedSeen(keys = []) {
  const seen = new Set(Array.isArray(state.flags?.sideFeedSeen) ? state.flags.sideFeedSeen : []);
  const before = seen.size;
  keys.forEach((key) => seen.add(String(key)));
  const withSns = markSnsSeen(state, keys);
  if (seen.size === before && withSns === state) return;
  state = writeSandboxSave({ ...withSns, flags: { ...withSns.flags, sideFeedSeen: [...seen].slice(-80) } });
  renderPhoneBadge();
  renderSlotUi();
}

function handleSnsPostLike(postId) {
  const result = toggleSnsLike(state, postId);
  if (!result.post) return;
  const trustBefore = Number(state.stats?.trust) || 0;
  state = writeSandboxSave(result.state);
  const gained = (Number(state.stats?.trust) || 0) - trustBefore;
  render();
  if (result.liked && gained > 0) {
    app.setChatStatus(`给${producedShortLabel()}的初星圈点了赞，好感 +${gained}。`);
  }
}

/** 触发、演出、结算一条直接赴约支线。生成失败时先弹出重试条，不悄悄落回兜底剧本。 */
async function playSideStoryScene(context, { fallback = false } = {}) {
  if (sideSceneBusy || app.chatState.pending || commissionSceneRequest) return false;
  const { id, story, location, producedPresent, background } = context;
  sideSceneBusy = true;
  hideRetryBar('side');
  render();
  try {
    let script = '';
    let minutes = 30;
    if (fallback) {
      script = buildSideStorySceneFallback({ story, background, placeLabel: location.label });
    } else {
      app.chatState.pending = true;
      app.setChatControlsDisabled(true);
      app.setChatStatus(`${story.cast.join('、')}就在${location.label}…`, 'busy');
      let written;
      try {
        written = await requestSceneBeat(buildSideStoryScenePrompt({
          story,
          background,
          placeLabel: location.label,
          clockText: formatTimeLabel(state.time.clockMinutes),
          producedIdolId: state.idolId,
          producedPresent,
        }), {
          system: '你是初星学园的演出编剧。只输出 beat，不要解释。',
          maxTokens: 1600,
          statusText: `${story.cast.join('、')}就在${location.label}…`,
        });
      } finally {
        app.chatState.pending = false;
        app.setChatControlsDisabled(false);
      }
      if (!written.ok) {
        const message = `支线「${story.title}」没写成：${describeGenerationFailure(written.error)}`;
        app.setChatStatus(message, 'error');
        showRetryBar({
          scope: 'side',
          message,
          retry: () => playSideStoryScene(context),
          fallback: () => playSideStoryScene(context, { fallback: true }),
          locationId: location.id,
        });
        return false;
      }
      script = written.script;
      minutes = parseTimeMark(written.raw) || 30;
    }
    const settled = settleSideStory(state, id, {
      minutes: state.time.clockMinutes,
      outcome: `今天在${location.label}，制作人也来了。`,
      extraRewards: producedPresent ? sideStoryCompanionBonus(story) : null,
    });
    if (settled.ok) state = writeSandboxSave(settled.state);
    // 休息日按 15 分钟时钟走，演出也过去一段时间；时段模式下时钟固定在时段起点。
    const passed = slotRunActive() ? { rolled: false, applied: false } : applyStoryMinutes(state, minutes);
    if (!passed.rolled && passed.applied) state = writeSandboxSave(passed.state);
    render();
    const reward = settled.ok ? formatSideStoryReward(settled.rewards) : '';
    app.setChatStatus(`「${story.title}」${reward ? ` · ${reward}` : ''}`, 'busy');
    await playReplyScript(script);
    if (reward) app.setChatStatus(`「${story.title}」 · ${reward}`);
    if (passed.rolled) await beginNextDay(passed.state, passed.overflow || 0);
    return true;
  } finally {
    sideSceneBusy = false;
    render();
  }
}

async function playSideStory(id) {
  if (sideSceneBusy || app.chatState.pending || commissionSceneRequest) return false;
  const found = sideStoryHere();
  if (found?.phase !== 'trigger' || found.story.id !== id) return false;
  const story = found.story;
  const location = getSandboxLocation(state.currentLocationId);
  const producedPresent = idolVisible(state.idolOrder, state.currentLocationId);
  const triggered = triggerSideStory(state.sideStories, id, { day: state.day, minutes: state.time.clockMinutes, inventory: state.inventory });
  if (!triggered.ok) return false;
  state = writeSandboxSave({ ...state, sideStories: triggered.board, inventory: triggered.inventory });
  render();
  return playSideStoryScene({ id, story, location, producedPresent, background: state.currentBackground });
}

// ---------- 时段 ----------
// 一天四个行动时段加一个夜晚。每个时段在家教室选一个行动，做完回到家教室。

/** 时段模式：育成开始后的普通日子。休息日不分时段，回到 15 分钟一格的自由模式。 */
function slotRunActive() {
  return produceRunStarted(state) && !isRestDay(state?.day);
}

/** 休息日：白天 10:00–20:00 按小时推进，每轮对话一小时（sandbox-rest-day.js）。 */
function restHoursActive(source = state) {
  return produceRunStarted(source) && isRestDay(source?.day);
}

/** 从对话提示词里取出玩家这一句（写进时间线当这一小时的名字）。 */
function playerLineFrom(prompt) {
  const match = String(prompt || '').match(/玩家(?:说|的行动)：([^\n]*)\s*$/);
  return match ? match[1].trim() : '';
}

function slotDayNow() {
  return state.slotDay || emptySlotDay(state.day);
}

function soloSpotNow(source = state) {
  return producedIdolSoloSpot(source);
}

/** 按今天的安排摆担当：一起行动时跟着制作人，自行活动时在她自己的地方。 */
function companionOrder(source = state) {
  const day = source.slotDay;
  if (day?.companion === 'solo' && day.slotIndex < NIGHT_INDEX) {
    return { mode: 'stay', locationId: soloSpotNow(source).locationId };
  }
  return { mode: 'follow', locationId: '' };
}

/** 时钟固定在当前时段的起点。行动和剧情里过去的分钟不会把时段推走。 */
function pinSlotClock() {
  if (!slotRunActive()) return;
  const minutes = slotClockMinutes(slotDayNow());
  if (state.time.clockMinutes === minutes) return;
  state = writeSandboxSave({ ...state, time: { ...state.time, clockMinutes: minutes } });
}

const NIGHT_LOCATION_ID = 'outing_producer_home';

/** 回到家教室：每个时段都从这里出发。 */
async function returnToHub() {
  const hub = getSandboxLocation(HUB_LOCATION_ID);
  hideTravelDialog();
  hideOrderDialog();
  state = writeSandboxSave({
    ...state,
    currentLocationId: hub.id,
    currentBackground: sandboxLocationBackground(hub, state.time?.clockMinutes),
    idolOrder: companionOrder(state),
    suggestedActions: [],
  });
  syncInlineChat();
  applyStageCamera('home', hub.id);
  app.stop();
  app.chatState.active = false;
  app.elements.script.value = presenceOpening(state).script;
  showPanel('home');
  document.querySelector('.sandbox-story-chrome')?.classList.add('is-visible');
  app.compile();
  render();
  // 场景在后台加载，不挡住时段选择：3D 模型可能要加载好一阵。
  const preload = app.preloadPromise;
  preload?.then((ready) => {
    if (ready && app.preloadPromise === preload) return app.goTo(0, { autoplay: false });
    return undefined;
  }).catch(() => {}).finally(() => render());
}

/** 傍晚道别后独自回到制作人的公寓：刷手机、看初星圈、网购或休息。 */
async function returnToNightHome() {
  const home = getSandboxLocation(NIGHT_LOCATION_ID);
  hideTravelDialog();
  hideOrderDialog();
  state = writeSandboxSave({
    ...state,
    currentLocationId: home.id,
    currentBackground: sandboxLocationBackground(home, 21 * 60),
    idolOrder: { mode: 'stay', locationId: 'dorm_terrace' },
    suggestedActions: [],
  });
  syncInlineChat();
  applyStageCamera('home', home.id);
  app.stop();
  app.chatState.active = false;
  app.elements.script.value = presenceOpening(state).script;
  showPanel('home');
  document.querySelector('.sandbox-story-chrome')?.classList.add('is-visible');
  app.compile();
  deliverDuePhone();
  flushPendingNightNotice();
  deliverNightlySns();
  render();
  const preload = app.preloadPromise;
  preload?.then((ready) => {
    if (ready && app.preloadPromise === preload) return app.goTo(0, { autoplay: false });
    return undefined;
  }).catch(() => {}).finally(() => {
    render();
    if (shouldTriggerMisuzuIntrusion(state)) {
      void playMisuzuIntrusionEvent();
    }
  });
}

function moveToSpot(locationId) {
  const location = getSandboxLocation(locationId);
  applyStageCamera(location.id === HUB_LOCATION_ID ? 'home' : 'outing', location.id);
  state = writeSandboxSave({
    ...state,
    currentLocationId: location.id,
    currentBackground: sandboxLocationBackground(location, state.time?.clockMinutes),
    idolOrder: companionOrder(state),
  });
  syncInlineChat();
  render();
}

async function chooseCompanionMode(mode) {
  if (slotBusy || app.chatState.pending) return;
  const result = chooseCompanion(slotDayNow(), mode);
  if (!result.ok) return;
  state = writeSandboxSave({ ...state, slotDay: result.slotDay });
  slotBusy = true;
  try {
    await returnToHub();
  } finally {
    slotBusy = false;
  }
  const slot = slotAt(state.slotDay.slotIndex);
  if (mode === 'solo') {
    const spot = soloSpotNow();
    app.setChatStatus(`今天${producedShortLabel()}自己安排。${slot.label}她在${getSandboxLocation(spot.locationId).label}：${spot.activity}。`);
  } else {
    app.setChatStatus(`今天和${producedShortLabel()}一起行动。${slot.label}想做什么？`);
  }
  render();
}

async function startSlot(action) {
  if (slotBusy || app.chatState.pending) return;
  const milestone = milestoneAt(state.day, slotDayNow().slotIndex);
  const result = startSlotAction(slotDayNow(), action, { milestone });
  if (!result.ok) {
    app.setChatStatus(result.reason, 'error');
    return;
  }
  if (inviteForSlot(state, slotDayNow().slotIndex)) state = declineInvite(state, slotDayNow().slotIndex, { outcome: 'missed' }).state;
  state = writeSandboxSave({ ...state, slotDay: result.slotDay });
  const slot = slotAt(state.slotDay.slotIndex);
  if (action === 'milestone') {
    void playMilestone();
    return;
  }
  if (action === 'explore') {
    app.setChatStatus(`${slot.label}：在地图上选一个地方。这个时段只能去一处。`);
    showPanel('map');
  } else if (action === 'training') {
    showPanel('actions');
    setText('sandboxProduceStatus', '选一项上课或训练，会带担当去对应的练习室。');
  } else {
    showPanel('commissions');
    setText('sandboxPanelStatus', '选一份委托，直接前往现场。');
  }
  render();
}

// ---------- 每日随机事件 ----------
// 前端从事件目录里挑：今日状况、训练/委托/外出时碰上的事、时段开始时的邀约、夜里的 LINE。AI 只负责演。

/** 每天第一次渲染时定下今天的事件计划（今日状况的开场效果也在这时结算）。 */
function ensureIncidentDay() {
  if (!produceRunStarted(state) || state.incidents?.day === state.day) return;
  const planned = planIncidentDay(state, { seed: Math.random().toString(36).slice(2, 10), roster: STORY_IDOLS });
  if (planned.planned) state = writeSandboxSave(planned.state);
}

/** 同场景组里除担当以外的偶像。 */
function othersHere() {
  return sceneGroupPeople(sceneGroupFor(state.currentLocationId)).map((person) => person.name).filter((name) => name && name !== state.idolId);
}

/** 训练或委托做完时，看看有没有碰上一件事。碰上了就结算、记下，返回事件信息。 */
function noteActionIncident(action, { attribute = '', locationId = state.currentLocationId } = {}) {
  if (!slotRunActive()) return null;
  const rolled = rollAttachIncident(state, {
    action,
    attribute,
    locationId: getSandboxLocation(locationId).id,
    slotIndex: slotDayNow().slotIndex,
    present: idolVisible(state.idolOrder, state.currentLocationId),
    others: othersHere(),
    roster: STORY_IDOLS,
  });
  if (!rolled.incident) return null;
  state = writeSandboxSave(rolled.state);
  noteIssueEvents({ progressed: rolled.issueResult?.progressed || [] });
  return rolled.incident;
}

/** 统一前台 Beat 剧本生成：偶发失败自动重试一次，失败返回 { ok: false, error } 而不悄悄退回模板。 */
async function requestSceneBeat(prompt, {
  system = '你是初星学园的演出编剧。只输出 beat，不要解释。',
  maxTokens,
  label = '',
  startId = '',
  extract = null,
  statusText = '',
} = {}) {
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const options = { system };
      if (Number(maxTokens) > 0) options.maxTokens = Number(maxTokens);
      if (label) options.label = label;
      const stUserSummary = stBridge ? buildStUserSummary(prompt, label || '场景演出') : '';
      const reply = stBridge
        ? (await aiQueue.run(
            () => stBridge.sendPrimaryPrompt(prompt, {
              system,
              userSummary: stUserSummary,
            }),
            { foreground: true, label: label || '演出' },
          ))?.rawText || ''
        : await requestSandboxCompletionForeground(prompt, options);
      if (stBridge && reply) rememberStDialogue(stUserSummary, reply);
      const extracted = typeof extract === 'function' ? extract(reply) : null;
      const rawScript = extracted && typeof extracted === 'object' && 'script' in extracted ? extracted.script : reply;
      const normalized = normalizeChatReply(rawScript, { preserveBackground: true, preserveStaging: true });
      if (!normalized.ok || !normalized.script) {
        throw new Error(normalized.error || '回复缺少完整的 Beat。');
      }
      const script = startId
        ? confineScriptToScenes(normalized.script, sceneGroupFor(startId), { minutes: state.time.clockMinutes, startId }).script
        : normalized.script;
      return { ok: true, script, raw: reply, extracted };
    } catch (error) {
      lastError = error;
      if (attempt === 0 && shouldAutoRetry(error, attempt)) {
        if (statusText) app.setChatStatus(`${statusText}（没写成，自动重试一次）`, 'busy');
        continue;
      }
      break;
    }
  }
  return { ok: false, error: lastError || new Error('剧情没写成') };
}

/** 让 AI 写一小段事件戏；失败返回 { ok: false, error }，由调用方先显示重试条。 */
function writeIncidentScene(incident, {
  kind = 'after_training',
  present = true,
  background = state.currentBackground,
  startId = getSandboxLocation(state.currentLocationId).id,
} = {}) {
  const prompt = buildIncidentScenePrompt(state, incident, {
    kind,
    background,
    present,
    slotLabel: slotRunActive() ? slotAt(slotDayNow().slotIndex).label : formatTimeLabel(state.time.clockMinutes),
    extra: [calendarPromptLine(state), buildIssuePrompt(state, { present: false })].filter(Boolean).join('\n'),
  });
  return requestSceneBeat(prompt, {
    system: '你是初星学园的演出编剧。只输出 beat，不要解释。',
    maxTokens: 1600,
    startId,
    statusText: incident?.title ? `「${incident.title}」…` : '',
  });
}

// ---------- 训练成长链 ----------

/** 碰上的事件的模板台词，换成训练模板戏能用的形状。 */
function incidentFallbackLines(incident) {
  if (!incident) return [];
  return (incident.fallback || []).map((row) => (row.who === 'other'
    ? { who: 'narrator', zh: incident.actorId ? `${incident.actorId}：「${row.zh}」` : row.zh }
    : row));
}

/** 让 AI 写这一次的训练戏，并取出「这次具体学到了什么」存进记录。失败返回 { ok: false, error }。 */
function writeTrainingScene(session, entry, incident, context = {}) {
  const background = context.background || state.currentBackground;
  const location = context.locationId ? getSandboxLocation(context.locationId) : getSandboxLocation(state.currentLocationId);
  const present = typeof context.present === 'boolean' ? context.present : idolVisible(state.idolOrder, location.id);
  const others = Array.isArray(context.others) ? context.others.slice() : othersHere();
  if (incident?.actorId && !others.includes(incident.actorId)) others.push(incident.actorId);
  const extra = [
    calendarPromptLine(state),
    incidentPromptLine(state),
    buildIssuePrompt(state, { present: false }),
    incident ? incidentAttachLine(incident) : '',
  ].filter(Boolean).join('\n');
  const prompt = buildTrainingScenePrompt(state, session, {
    background,
    slotLabel: slotRunActive() ? slotAt(slotDayNow().slotIndex).label : formatTimeLabel(state.time.clockMinutes),
    locationLabel: context.locationLabel || location.label,
    present,
    others,
    extra,
  });
  return requestSceneBeat(prompt, {
    system: '你是初星学园的演出编剧。只输出 beat 和最后一行 <growth>，不要解释。',
    startId: location.id,
    extract: extractGrowthNote,
    statusText: `${session.label}：${session.title}…`,
  }).then((result) => {
    if (result.ok && result.extracted?.note) {
      state = writeSandboxSave(setGrowthNote(state, entry.id, result.extracted.note));
      if (panelKind === 'journal') renderJournalPanel();
    }
    return result;
  });
}

let growthCardTimer = 0;

/** 训练一结算就弹出成长卡：这次学到 / 练熟了什么，能力涨了多少。 */
function showGrowthCard(view) {
  const card = field('sandboxGrowthCard');
  if (!card || !view) return;
  card.dataset.attribute = view.attribute;
  card.classList.toggle('is-sp', Boolean(view.sp));
  const kicker = view.sp ? `SP GROWTH · ${view.attributeLabel}` : `GROWTH · ${view.attributeLabel}`;
  card.innerHTML = `<small>${escapeHtml(kicker)}</small><strong><em>${escapeHtml(view.stepLabel)}</em>「${escapeHtml(view.title)}」</strong>${view.gains ? `<span>${escapeHtml(view.gains)}${view.tierLabel ? ` · 状态${escapeHtml(view.tierLabel)}` : ''}</span>` : ''}`;
  card.hidden = true;
  void card.offsetWidth;
  card.hidden = false;
  clearTimeout(growthCardTimer);
  growthCardTimer = setTimeout(() => { card.hidden = true; }, 8000);
}

async function playPreparedTraining(prepared, { fallback = false, after = null } = {}) {
  if (!prepared) return false;
  issueSceneBusy = true;
  hideRetryBar('training');
  render();
  let completed = false;
  try {
    app.setChatStatus(`${prepared.session.label}：${prepared.session.title}…`, 'busy');
    const written = fallback
      ? { ok: true, script: buildTrainingFallbackScene(state, prepared.session, { background: prepared.background || state.currentBackground, present: prepared.present, extraLines: incidentFallbackLines(prepared.incident) }) }
      : await (prepared.script || writeTrainingScene(prepared.session, prepared.entry, prepared.incident, prepared));
    if (!written?.ok) {
      const message = `${prepared.session.label}的演出没写成：${describeGenerationFailure(written?.error)}`;
      app.setChatStatus(message, 'error');
      showRetryBar({
        scope: 'training',
        message,
        retry: () => playPreparedTraining({ ...prepared, script: null }, { after }),
        fallback: () => playPreparedTraining(prepared, { fallback: true, after }),
        locationId: prepared.locationId || state.currentLocationId,
      });
      return false;
    }
    await playReplyScript(written.script);
    const incident = prepared.incident ? ` 碰上了「${prepared.incident.title}」${prepared.incident.effectsText ? `（${prepared.incident.effectsText}）` : ''}。` : '';
    app.setChatStatus(`${prepared.session.label}完成：${prepared.card.stepLabel}「${prepared.session.title}」${prepared.card.gains ? ` · ${prepared.card.gains}` : ''}。${incident}${slotRunActive() ? '点「回到家教室」进入下一个时段。' : ''}`);
    completed = true;
  } finally {
    issueSceneBusy = false;
    render();
  }
  if (completed && typeof after === 'function') await after();
  return completed;
}

// ---------- 每日问候与道别 ----------

let farewellBusy = false;
let greetingRequest = null;
// 新的一天刚开始时，问候要等昨天的记忆写好再写（记下等待的是第几日）。
let greetingWaitsForMemory = 0;

/** 写一条 LINE 进小手机（随主存档保存），并亮起未读。 */
function pushLineMessage(message) {
  const clean = String(message || '').trim();
  if (!clean) return;
  let phone = normalizePhoneState(state?.phone, { defaultIdol: state?.idolId });
  phone = addPhoneFriend(phone, state.idolId).phone;
  phone = appendPhoneMessage(phone, state.idolId, 'assistant', clean);
  state = writeSandboxSave({ ...state, phone, flags: { ...state.flags, lineUnread: true } });
  sandboxPhone?.refresh?.();
  renderPhoneBadge();
  notifyPhoneLine(state.idolId, phone.messages[state.idolId]?.at(-1)?.text || clean);
}

/** 让 AI 写问候、道别或商店互动小戏；失败返回 { ok: false, error }，由调用方先显示重试条。 */
function writeBookendScene(prompt, background, locationId, { statusText = '' } = {}) {
  return requestSceneBeat(prompt, {
    system: '你是初星学园的演出编剧。只输出 beat，不要解释。',
    startId: locationId,
    statusText,
  });
}

/** 让 AI 写一条早安 / 晚安 LINE；偶发失败自动重试一次，最终失败返回 { ok: false, error }。 */
async function writeBookendLine(prompt, { system = '你在扮演偶像发 LINE。只输出消息正文。', statusText = '' } = {}) {
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const reply = await requestSandboxCompletionForeground(prompt, { system });
      const text = cleanLineText(reply, '');
      if (!text) throw new Error('LINE 回复为空。');
      return { ok: true, text, raw: reply };
    } catch (error) {
      lastError = error;
      if (attempt === 0 && shouldAutoRetry(error, attempt)) {
        if (statusText) app.setChatStatus(`${statusText}（没写成，自动重试一次）`, 'busy');
        continue;
      }
      break;
    }
  }
  return { ok: false, error: lastError || new Error('LINE 消息没写成') };
}

let pendingNightNotice = null;

/** 吸收随道别同轮生成的 <night_activity>，等切回公寓后再弹出提醒。 */
function absorbCombinedNightPlan(plan, day) {
  if (!plan || state.day !== day || hasNightActivityForDay(state, day)) return false;
  const recorded = recordNightActivity(state, plan, { source: 'ai' });
  if (!recorded.entry) return false;
  state = writeSandboxSave(recorded.state);
  nightlyActivityDay = day;
  nightlyActivityError = '';
  hideRetryBar('night');
  console.info('[sandbox] 夜间活动（随道别同轮生成）完成', recorded.entry);
  pendingNightNotice = { day, channel: recorded.channel, post: recorded.post, entry: recorded.entry };
  return true;
}

/** 切回制作人公寓后，把道别同轮生成的夜间动态/私信提醒推送出来（零额外 API 请求）。 */
function flushPendingNightNotice() {
  const notice = pendingNightNotice;
  pendingNightNotice = null;
  if (!notice || notice.day !== state.day) return;
  if (notice.channel === 'line' && notice.post) {
    pushLineMessage(notice.post.text);
    const preview = notice.post.text.slice(0, 32);
    setTimeout(() => app.setChatStatus(`${producedShortLabel()}发来一条私信分享：「${preview}${notice.post.text.length > 32 ? '…' : ''}」`), 700);
  } else if (notice.channel === 'sns' && notice.post) {
    renderPhoneBadge();
    renderSlotUi();
    setTimeout(() => app.setChatStatus(`${producedShortLabel()}在初星圈发了一条新动态，打开小手机看看吧。`), 700);
  } else {
    renderPhoneBadge();
    renderSlotUi();
    setTimeout(() => app.setChatStatus(`今晚手机很安静，${producedShortLabel()}没有发初星圈。`), 700);
  }
}

/** 主动结束一天前：担当在身边就演一段道别，不在就发一条晚安 LINE；同轮一并生成 <night_activity>。失败先显示重试条。 */
async function playFarewell({ fallback = false, onResume = null, fromRetry = false } = {}) {
  const day = state.day;
  if (farewellDone(state, day)) {
    if (fromRetry && typeof onResume === 'function') setTimeout(() => { void onResume(); }, 0);
    return true;
  }
  if (farewellBusy) return false;
  farewellBusy = true;
  hideRetryBar('farewell');
  render();
  let completed = false;
  try {
    const location = getSandboxLocation(state.currentLocationId);
    const fallbackLine = farewellFallback(state, day);
    const withNight = !hasNightActivityForDay(state, day);
    if (!idolVisible(state.idolOrder, state.currentLocationId)) {
      let message = fallbackLine.zh;
      if (!fallback) {
        app.setChatStatus(`${producedShortLabel()}发晚安消息中…`, 'busy');
        let ok = false;
        let lastError = null;
        for (let attempt = 0; attempt < 2; attempt += 1) {
          try {
            const reply = await requestSandboxCompletionForeground(
              buildFarewellLinePrompt(state, day, { includeNightActivity: withNight }),
              { system: withNight ? '你在扮演偶像发 LINE，并在正文后另起一行按要求输出 <night_activity> JSON。' : '你在扮演偶像发 LINE。只输出消息正文。' },
            );
            const extracted = extractNightActivityTag(reply, state);
            const clean = cleanLineText(extracted.script, '');
            if (!clean) throw new Error('晚安 LINE 回复为空。');
            message = clean;
            if (extracted.plan) absorbCombinedNightPlan(extracted.plan, day);
            ok = true;
            break;
          } catch (error) {
            lastError = error;
            if (attempt === 0 && shouldAutoRetry(error, attempt)) continue;
            break;
          }
        }
        if (!ok) {
          const errMsg = `晚安 LINE 没写成：${describeGenerationFailure(lastError)}`;
          app.setChatStatus(errMsg, 'error');
          showRetryBar({
            scope: 'farewell',
            message: errMsg,
            retry: () => playFarewell({ onResume, fromRetry: true }),
            fallback: () => playFarewell({ fallback: true, onResume, fromRetry: true }),
            locationId: location.id,
          });
          return false;
        }
      }
      state = writeSandboxSave(markFarewell(state, day, message));
      pushLineMessage(message);
      app.setChatStatus(`${producedShortLabel()}发来一条 LINE：「${message}」`);
      completed = true;
      return true;
    }
    app.setChatStatus(`${producedShortLabel()}要回去了…`, 'busy');
    const background = state.currentBackground;
    let script = '';
    if (fallback) {
      script = bookendFallbackScene(state, fallbackLine, { background });
    } else {
      const prompt = buildFarewellPrompt(state, { background, locationLabel: location.label, includeNightActivity: withNight });
      const written = await requestSceneBeat(prompt, {
        system: withNight
          ? '你是初星学园的演出编剧。先输出 <beat>，再在末尾按要求输出 <night_activity> JSON，不要解释。'
          : '你是初星学园的演出编剧。只输出 beat，不要解释。',
        startId: location.id,
        extract: (reply) => extractNightActivityTag(reply, state),
        statusText: `${producedShortLabel()}要回去了…`,
      });
      if (!written.ok) {
        const errMsg = `道别演出没写成：${describeGenerationFailure(written.error)}`;
        app.setChatStatus(errMsg, 'error');
        showRetryBar({
          scope: 'farewell',
          message: errMsg,
          retry: () => playFarewell({ onResume, fromRetry: true }),
          fallback: () => playFarewell({ fallback: true, onResume, fromRetry: true }),
          locationId: location.id,
        });
        return false;
      }
      if (written.extracted?.plan) absorbCombinedNightPlan(written.extracted.plan, day);
      script = written.script;
    }
    await playReplyScript(script);
    state = writeSandboxSave(markFarewell(state, day, spokenText(script, state.idolId) || fallbackLine.zh));
    completed = true;
    return true;
  } finally {
    farewellBusy = false;
    render();
    if (completed && fromRetry && typeof onResume === 'function') setTimeout(() => { void onResume(); }, 0);
  }
}

/** 时间走到 24:00 自动进入第二天时，那天还没道别：补一条晚安 LINE。 */
function sendMissedFarewell(endingState, day) {
  if (farewellDone(endingState, day)) return;
  const fallbackText = farewellFallback(endingState, day).zh;
  state = writeSandboxSave(markFarewell(state, day));
  void writeBookendLine(buildFarewellLinePrompt(endingState, day)).then((result) => {
    const message = result.ok ? result.text : fallbackText;
    state = writeSandboxSave(markFarewell(state, day, message));
    pushLineMessage(message);
  });
}

/** 新的一天：记忆写好以后准备早上的问候。担当在身边就写一段戏，不在就发早安 LINE；失败先弹重试条。 */
function prepareGreeting({ retry = false, fallback = false } = {}) {
  if (!greetingPending(state)) return;
  if (!retry && !fallback && greetingRequest?.day === state.day) return;
  const day = state.day;
  const location = getSandboxLocation(state.currentLocationId);
  const fallbackLine = greetingFallback(state);
  hideRetryBar('greeting');
  if (!idolVisible(state.idolOrder, state.currentLocationId)) {
    if (fallback) {
      state = writeSandboxSave(markGreeted(state, day, fallbackLine.zh));
      pushLineMessage(fallbackLine.zh);
      app.setChatStatus(`${producedShortLabel()}发来早安 LINE：「${fallbackLine.zh}」`);
      return;
    }
    greetingRequest = { day, line: true };
    void writeBookendLine(buildGreetingLinePrompt(state), { statusText: `${producedShortLabel()}发早安消息中…` }).then((result) => {
      greetingRequest = null;
      if (state.day !== day || !greetingPending(state)) return;
      if (!result.ok) {
        const message = `早安 LINE 没写成：${describeGenerationFailure(result.error)}`;
        app.setChatStatus(message, 'error');
        showRetryBar({
          scope: 'greeting',
          message,
          retry: () => prepareGreeting({ retry: true }),
          fallback: () => prepareGreeting({ fallback: true }),
          locationId: location.id,
        });
        return;
      }
      state = writeSandboxSave(markGreeted(state, day, result.text));
      pushLineMessage(result.text);
      app.setChatStatus(`${producedShortLabel()}发来早安 LINE：「${result.text}」`);
    });
    return;
  }
  const background = state.currentBackground;
  const request = { day, locationId: location.id, fallbackLine, script: '', error: null, ready: false, playing: false };
  greetingRequest = request;
  if (fallback) {
    request.script = bookendFallbackScene(state, fallbackLine, { background });
    request.ready = true;
    scheduleGreeting();
    return;
  }
  void writeBookendScene(buildGreetingPrompt(state, { background, locationLabel: location.label }), background, location.id).then((result) => {
    if (greetingRequest !== request) return;
    if (result.ok) request.script = result.script;
    else request.error = result.error;
    request.ready = true;
    scheduleGreeting();
  });
}

let openingPlaybackBusy = false;

function stageBusy() {
  return Boolean(app.chatState?.pending || openingPlaybackBusy || slotBusy || sideSceneBusy || commissionSceneRequest || orderBusy || outingBusy || milestoneBusy || debutFlow?.phase === 'live_playing' || issueSceneBusy || farewellBusy || bondBusy || shopBusy);
}

/** 早上的问候写好了：等玩家回到主页、没有别的演出时再播；失败则显示重试条。 */
async function playGreetingWhenIdle() {
  const request = greetingRequest;
  if (!request || request.line || !request.ready || request.playing) return;
  if (request.day !== state.day) { greetingRequest = null; return; }
  const homeView = panelKind === 'home' || panelKind === 'chat';
  const choosing = !slotRunActive() || slotDayNow().phase === 'choose';
  if (stageBusy() || !homeView || !choosing) return;
  if (request.error) {
    const err = request.error;
    greetingRequest = null;
    const message = `早安问候没写成：${describeGenerationFailure(err)}`;
    app.setChatStatus(message, 'error');
    showRetryBar({
      scope: 'greeting',
      message,
      retry: () => prepareGreeting({ retry: true }),
      fallback: () => prepareGreeting({ fallback: true }),
      locationId: request.locationId,
    });
    return;
  }
  // 已经离开了写问候时的地方：改成一条早安 LINE。
  if (getSandboxLocation(state.currentLocationId).id !== request.locationId) {
    const message = spokenText(request.script, state.idolId) || request.fallbackLine.zh;
    greetingRequest = null;
    state = writeSandboxSave(markGreeted(state, request.day, message));
    pushLineMessage(message);
    return;
  }
  request.playing = true;
  issueSceneBusy = true;
  render();
  try {
    await playReplyScript(request.script);
    state = writeSandboxSave(markGreeted(state, request.day, spokenText(request.script, state.idolId) || request.fallbackLine.zh));
  } finally {
    greetingRequest = null;
    issueSceneBusy = false;
    render();
  }
}

function scheduleGreeting() {
  if (!greetingPending(state)) return;
  if (retryBar?.scope === 'greeting') return;
  if (!greetingRequest && !dayMemoryRequest && greetingWaitsForMemory !== state.day) prepareGreeting();
  if (greetingRequest?.ready && !greetingRequest.playing) setTimeout(() => { void playGreetingWhenIdle(); }, 0);
}

// ---------- 初星商店 ----------

let shopBusy = false;
let shopTab = 'gift';
let shopMarkupCache = '';

/** 公寓打游戏：有游戏机，放学后或傍晚、和她一起行动的时段开头；休息日随时。 */
function consoleGamePlayable() {
  if (!ownsUnlock(state, 'console')) return false;
  if (!slotRunActive()) return produceRunStarted(state) && isRestDay(state.day);
  const day = slotDayNow();
  if (day.companion !== 'together' || day.phase !== 'choose') return false;
  if (![2, 3].includes(day.slotIndex) || milestoneAt(state.day, day.slotIndex)) return false;
  return slotActionAvailability(day, 'explore').ok;
}

function renderShopPanel() {
  const box = field('sandboxShopView');
  if (!box) return;
  const view = shopView(state);
  const category = view.categories.find((row) => row.id === shopTab) || view.categories[0];
  const present = idolVisible(state.idolOrder, state.currentLocationId);
  const hintLabel = { love: '她非常喜欢', like: '她喜欢', dislike: '她不太喜欢' };
  const tabs = view.categories.map((row) => `<button type="button" data-shop-tab="${row.id}" aria-pressed="${row.id === category.id}"><small>${row.en}</small>${escapeHtml(row.label)}</button>`).join('');
  const items = category.items.map((item) => {
    const actions = [];
    if (category.id === 'gift') {
      actions.push(`<button type="button" data-shop-buy="${item.id}" ${item.canBuy ? '' : 'disabled'} title="${escapeHtml(item.buyReason)}">购买</button>`);
      if (item.count) actions.push(`<button type="button" class="is-primary" data-shop-gift="${item.id}" ${present && view.giftsLeft ? '' : 'disabled'}>送给她</button>`);
    } else if (category.id === 'outfit') {
      if (!item.owned) actions.push(`<button type="button" data-shop-buy="${item.id}" ${item.canBuy ? '' : 'disabled'} title="${escapeHtml(item.buyReason)}">购买</button>`);
      else actions.push(`<button type="button" class="is-primary" data-shop-wear="${item.id}" ${item.wearing ? 'disabled' : ''}>${item.wearing ? '穿着中' : '换上'}</button>`);
    } else if (!item.owned) {
      actions.push(`<button type="button" data-shop-buy="${item.id}" ${item.canBuy ? '' : 'disabled'} title="${escapeHtml(item.buyReason)}">购买</button>`);
    } else if (shopItem(item.id)?.unlock === 'console') {
      const nightFree = slotRunActive() && slotDayNow().slotIndex >= NIGHT_INDEX;
      actions.push(`<button type="button" class="is-primary" data-shop-game="play" ${(consoleGamePlayable() || nightFree) ? '' : 'disabled'}>${nightFree ? '玩初星大乱斗（自由游玩）' : '去公寓打游戏'}</button>`);
    }
    return `
      <article class="sandbox-shop-item${item.owned ? ' is-owned' : ''}${item.hint ? ` is-${item.hint}` : ''}">
        <header><strong>${escapeHtml(item.name)}</strong><b>${item.price ? `${item.price}<small> 初星币</small>` : '已拥有'}</b></header>
        <p>${escapeHtml(item.desc)}</p>
        <footer>
          ${item.hint ? `<em class="is-${item.hint}">${hintLabel[item.hint]}</em>` : ''}
          ${category.id === 'gift' && item.count ? `<i>背包 ×${item.count}</i>` : ''}
          ${category.id !== 'gift' && item.owned && item.price ? '<i>已拥有</i>' : ''}
          <span>${actions.join('')}</span>
        </footer>
      </article>`;
  }).join('');
  let note = category.hint;
  if (category.id === 'gift') note = `${category.hint} ${view.giftsLeft ? (present ? '今天还能送 1 次。' : `${producedShortLabel()}不在身边，找到她才能送。`) : '今天已经送过了。'}`;
  if (category.id === 'goods' && view.console) note = `${category.hint} 游戏机：${slotRunActive() ? '放学后或傍晚、和她一起行动时，在时段开头选「去公寓打游戏」。' : '休息日随时可以邀她去。'}`;
  const known = category.id === 'gift' && view.known.length
    ? `<div class="sandbox-shop-known"><small>摸清的喜好</small>${view.known.map((row) => `<span class="is-${row.reaction}">${escapeHtml(row.label)} · ${row.reactionLabel}</span>`).join('')}</div>`
    : '';
  const html = `
    <div class="sandbox-shop-wallet"><small>COINS</small><strong>${view.coins}</strong><span>初星币 · 完成委托会得到</span></div>
    <nav class="sandbox-shop-tabs">${tabs}</nav>
    <p class="sandbox-shop-note">${escapeHtml(note)}</p>
    ${known}
    <div class="sandbox-shop-grid">${items}</div>`;
  if (html === shopMarkupCache && box.innerHTML) return;
  shopMarkupCache = html;
  box.innerHTML = html;
}

function buyShopItem(id) {
  const result = buyItem(state, id);
  if (!result.ok) {
    app.setChatStatus(result.reason, 'error');
    return;
  }
  state = writeSandboxSave(result.state);
  app.setChatStatus(`买下了「${result.item.name}」，花了 ${result.item.price} 初星币。`);
  render();
  renderShopPanel();
}

/** 让 AI 写一小段商店相关的戏（送礼、换装、打游戏）；失败先显示重试条，避免重复扣除道具或重复结算。 */
async function playShopScene({ prompt, fallbackLine, statusText, locationId, background, onPlayed = null, fallback = false }) {
  if (shopBusy || issueSceneBusy) return false;
  shopBusy = true;
  issueSceneBusy = true;
  hideRetryBar('shop');
  render();
  try {
    app.setChatStatus(statusText, 'busy');
    const written = fallback
      ? { ok: true, script: bookendFallbackScene(state, fallbackLine, { background }) }
      : await writeBookendScene(prompt, background, locationId, { statusText });
    if (!written.ok) {
      const message = `这段演出没写成：${describeGenerationFailure(written.error)}`;
      app.setChatStatus(message, 'error');
      showRetryBar({
        scope: 'shop',
        message,
        retry: () => playShopScene({ prompt, fallbackLine, statusText, locationId, background, onPlayed }),
        fallback: () => playShopScene({ prompt, fallbackLine, statusText, locationId, background, onPlayed, fallback: true }),
        locationId,
      });
      return false;
    }
    await playReplyScript(written.script);
    const said = spokenText(written.script, state.idolId) || fallbackLine.zh;
    if (typeof onPlayed === 'function') onPlayed(said);
    return true;
  } finally {
    shopBusy = false;
    issueSceneBusy = false;
    render();
  }
}

async function giveShopGift(id) {
  if (shopBusy || stageBusy()) return;
  const check = canGiveGift(state, id, { present: idolVisible(state.idolOrder, state.currentLocationId) });
  if (!check.ok) {
    app.setChatStatus(check.reason, 'error');
    return;
  }
  const trustBefore = Number(state.stats?.trust) || 0;
  const given = giveGift(state, id);
  state = writeSandboxSave(given.state);
  const gained = (Number(state.stats?.trust) || 0) - trustBefore;
  showPanel('home');
  const location = getSandboxLocation(state.currentLocationId);
  const background = state.currentBackground;
  await playShopScene({
    prompt: buildGiftScenePrompt(state, given.gift, { background, locationLabel: location.label }),
    fallbackLine: giftFallbackLine(state, given.gift),
    statusText: `把「${given.gift.item.name}」递给${producedShortLabel()}…`,
    locationId: location.id,
    background,
    onPlayed: (said) => {
      state = writeSandboxSave(noteGiftSaid(state, said));
      const capped = given.gift.trust > gained;
      const found = given.gift.discovered.length ? `知道了：她${REACTION_LABELS[given.gift.reaction]}这类东西。` : '';
      const stressNote = given.gift.stress < 0 ? `，压力 ${given.gift.stress}` : '';
      app.setChatStatus(`「${given.gift.item.name}」：${REACTION_LABELS[given.gift.reaction]}，好感 +${gained}${stressNote}${capped ? '（好感到门槛了，看完羁绊剧情才能继续涨）' : ''}。${found}`);
    },
  });
}

async function wearShopOutfit(id) {
  if (shopBusy || stageBusy()) return;
  const trustBefore = Number(state.stats?.trust) || 0;
  const result = equipOutfit(state, id);
  if (!result.ok) {
    app.setChatStatus(result.reason, 'error');
    return;
  }
  state = writeSandboxSave(result.state);
  const gained = (Number(state.stats?.trust) || 0) - trustBefore;
  const capped = (result.trust || 0) > gained;
  const trustNote = result.trust > 0
    ? `，好感 +${gained}${capped ? '（好感到门槛了，看完羁绊剧情才能继续涨）' : ''}`
    : '';
  const present = idolVisible(state.idolOrder, state.currentLocationId);
  if (!result.firstTime || !present) {
    app.setChatStatus(`${producedShortLabel()}之后会穿着「${result.item.name}」出现${trustNote}。${present ? '' : '（她不在身边，下次见面就能看到）'}`);
    if (present && app.elements.script?.value) {
      app.compile({ silent: true });
      const preload = app.preloadPromise;
      preload?.then((ready) => (ready && app.preloadPromise === preload ? app.goTo(Math.max(0, app.state.current), { autoplay: false }) : undefined)).catch(() => {});
    }
    render();
    renderShopPanel();
    return;
  }
  showPanel('home');
  const location = getSandboxLocation(state.currentLocationId);
  const background = state.currentBackground;
  await playShopScene({
    prompt: buildOutfitScenePrompt(state, result.item, { background, locationLabel: location.label }),
    fallbackLine: outfitFallbackLine(result.item),
    statusText: `${producedShortLabel()}去换衣服了…`,
    locationId: location.id,
    background,
    onPlayed: () => {
      app.setChatStatus(`${producedShortLabel()}换上了「${result.item.name}」${trustNote}。之后的剧情里她都会穿着它。`);
    },
  });
}

/** 公寓对战的小游戏：初星大乱斗（2-Stock 平台格斗），返回与 CONSOLE_GAME 兼容的 rounds。 */
function runConsoleGame() {
  const dialog = field('sandboxGameDialog');
  const idol = producedShortLabel();
  return new Promise((resolve) => {
    dialog.classList.add('is-smash-dialog');
    dialog.innerHTML = '<div id="sandboxSmashMount"></div>';
    const mountEl = dialog.querySelector('#sandboxSmashMount');
    const onCancel = (event) => event.preventDefault();
    dialog.addEventListener('cancel', onCancel);
    pauseSandboxStageForLive();
    const instance = mountSmashGame(mountEl, {
      idolId: state.idolId,
      idolLabel: idol,
      day: state.day,
      stocks: CONSOLE_GAME.winsNeeded || 2,
      assetBase: './assets/smash/',
      allowIdolSelect: false,
      freePlay: false,
      initialMode: 'friend',
      smashProfile: state.smash,
      onMatchComplete: ({ profile }) => {
        state = writeSandboxSave({ ...state, smash: profile });
      },
      onFinish: (rounds) => {
        instance?.destroy?.();
        dialog.removeEventListener('cancel', onCancel);
        dialog.classList.remove('is-smash-dialog');
        dialog.close();
        resumeSandboxStageAfterLive();
        resolve(rounds);
      },
    });
    dialog.showModal();
  });
}

/** 夜晚公寓自由游玩初星大乱斗（排位赛升段 + 好友对战，不消耗时段，战绩自动写入存档与下次对话）。 */
function openNightSmashFreePlay() {
  if (!ownsUnlock(state, 'console')) {
    app.setChatStatus('先在初星商店买下游戏机，就能在夜晚公寓自由打初星大乱斗了。', 'error');
    return;
  }
  const dialog = field('sandboxGameDialog');
  const idol = producedShortLabel();
  showPanel('home');
  dialog.classList.add('is-smash-dialog');
  dialog.innerHTML = '<div id="sandboxSmashMount"></div>';
  const mountEl = dialog.querySelector('#sandboxSmashMount');
  const closeDialog = () => {
    instance?.destroy?.();
    dialog.removeEventListener('cancel', onCancel);
    dialog.classList.remove('is-smash-dialog');
    if (dialog.open) dialog.close();
    resumeSandboxStageAfterLive();
    render();
  };
  const onCancel = (event) => {
    event.preventDefault();
    closeDialog();
  };
  dialog.addEventListener('cancel', onCancel);
  pauseSandboxStageForLive();
  const instance = mountSmashGame(mountEl, {
    idolId: state.idolId,
    idolLabel: idol,
    day: state.day,
    stocks: CONSOLE_GAME.winsNeeded || 2,
    assetBase: './assets/smash/',
    allowIdolSelect: false,
    freePlay: true,
    initialMode: 'ranked',
    smashProfile: state.smash,
    onMatchComplete: ({ profile, entry, promoted, rankAfter }) => {
      state = writeSandboxSave({ ...state, smash: profile });
      const msg = promoted
        ? `初星大乱斗晋级到「${rankAfter.name}」！`
        : entry.mode === 'friend'
          ? `和${idol}的好友对战结束（${entry.score}），已记入战绩。`
          : `初星大乱斗排位结束（${entry.score}，当前 ${rankAfter.name}）。`;
      app.setChatStatus(msg);
    },
    onClose: closeDialog,
  });
  dialog.showModal();
}

async function playConsoleGame() {
  if (shopBusy || stageBusy()) return;
  if (ownsUnlock(state, 'console') && slotRunActive() && slotDayNow().slotIndex >= NIGHT_INDEX) {
    openNightSmashFreePlay();
    return;
  }
  if (!consoleGamePlayable()) {
    app.setChatStatus(ownsUnlock(state, 'console') ? '放学后或傍晚、和她一起行动时，在时段开头才能去公寓打游戏。' : '先在商店买游戏机。', 'error');
    return;
  }
  let gameResult = null;
  let gameLocation = null;
  let gameBackground = '';
  shopBusy = true;
  issueSceneBusy = true;
  try {
    if (slotRunActive()) {
      const started = startSlotAction(slotDayNow(), 'explore', { milestone: null });
      if (!started.ok) {
        app.setChatStatus(started.reason, 'error');
        return;
      }
      state = writeSandboxSave({ ...state, slotDay: started.slotDay });
    }
    moveToSpot(CONSOLE_GAME.locationId);
    state = writeSandboxSave({ ...state, idolOrder: { mode: 'stay', locationId: getSandboxLocation(state.currentLocationId).id } });
    showPanel('home');
    const rounds = await runConsoleGame();
    const trustBefore = Number(state.stats?.trust) || 0;
    gameResult = applyGameResult(state, rounds);
    state = writeSandboxSave(gameResult.state);
    gameResult.trustGained = (Number(state.stats?.trust) || 0) - trustBefore;
    gameLocation = getSandboxLocation(state.currentLocationId);
    gameBackground = state.currentBackground;
  } finally {
    shopBusy = false;
    issueSceneBusy = false;
    render();
  }
  if (!gameResult || !gameLocation) return;
  await playShopScene({
    prompt: buildGameScenePrompt(state, gameResult.game, { background: gameBackground, locationLabel: gameLocation.label }),
    fallbackLine: gameFallbackLine(gameResult.game),
    statusText: '对战结束…',
    locationId: gameLocation.id,
    background: gameBackground,
    onPlayed: (said) => {
      state = writeSandboxSave(noteGameSaid(state, said));
      if (slotRunActive()) {
        completeSlot({ label: `公寓打游戏 ${gameResult.game.score}`, locationId: gameLocation.id });
      } else {
        const time = state.time;
        state = writeSandboxSave({ ...state, time: { ...time, clockMinutes: Math.min(time.endMinutes - time.gridMinutes, time.clockMinutes + 60) } });
      }
      const statBonus = CONSOLE_GAME.stats || {};
      const statText = ['Vo', 'Da', 'Vi'].filter((k) => Number(statBonus[k]) > 0).map((k) => `${k} +${statBonus[k]}`).join('、');
      const expectedTrust = CONSOLE_GAME.trust[gameResult.game.result] || 0;
      const trustGained = Number.isFinite(gameResult.trustGained) ? gameResult.trustGained : expectedTrust;
      const capped = expectedTrust > trustGained ? '（好感到门槛了，看完羁绊剧情才能继续涨）' : '';
      app.setChatStatus(`公寓对战 ${gameResult.game.score}，压力 ${CONSOLE_GAME.stress}，好感 +${trustGained}${capped}${statText ? `，${statText}` : ''}。${slotRunActive() ? '点「回到家教室」进入下一个时段。' : ''}`);
    },
  });
}

// ---------- 好感升级剧情（羁绊） ----------

let bondBusy = false;
let bondCardTimer = 0;
let bondMarkupCache = '';

/** 现在能不能看下一话：好感和日程都到了，而且在一个时段的开头（休息日随时）。返回那一话。 */
function bondPlayable() {
  const status = bondRankStatus(state);
  if (!status?.ready) return null;
  if (slotRunActive()) {
    const day = slotDayNow();
    if (!day.companion || day.phase !== 'choose' || day.slotIndex >= NIGHT_INDEX) return null;
    if (milestoneAt(state.day, day.slotIndex)) return null;
    if (!slotActionAvailability(day, 'explore').ok) return null;
  }
  return status.rank;
}

function showBondCard(view) {
  const card = field('sandboxBondCard');
  if (!card || !view) return;
  card.innerHTML = `<small>BOND · Lv.${view.level}</small><strong>${escapeHtml(view.title)}</strong><span><b>解锁</b>${escapeHtml(view.perkLabel)}：${escapeHtml(view.perkText)}</span><em>${escapeHtml(view.relation)}</em>`;
  card.hidden = true;
  void card.offsetWidth;
  card.hidden = false;
  clearTimeout(bondCardTimer);
  bondCardTimer = setTimeout(() => { card.hidden = true; }, 12000);
}

/** 看下一话：先让 AI 写好，写成了才占用时段、带到地点去演。 */
async function playBondEpisode() {
  if (bondBusy || slotBusy || app.chatState.pending || issueSceneBusy) return;
  const rank = bondPlayable();
  if (!rank) {
    const status = bondRankStatus(state);
    app.setChatStatus(status && !status.ready
      ? `羁绊剧情《${status.rank.title}》：${status.reason}。`
      : '在家教室、一个时段的开头可以选「羁绊剧情」。', 'error');
    return;
  }
  bondBusy = true;
  issueSceneBusy = true;
  hideRetryBar('bond');
  render();
  try {
    const target = getSandboxLocation(rank.locationId);
    app.setChatStatus(`正在准备羁绊剧情《${rank.title}》…`, 'busy');
    const background = sandboxLocationBackground(target, state.time?.clockMinutes);
    const prompt = buildBondEpisodePrompt(state, rank, {
      // 按演出地点写在场名单：她和制作人一起在那里。
      aiContext: buildSandboxAiContext({ ...state, currentLocationId: target.id, currentBackground: background, idolOrder: { mode: 'stay', locationId: target.id } }, { locationLabel: target.label }),
      background,
      locationLabel: target.label,
    });
    const written = await requestSceneBeat(prompt, {
      system: '你是初星学园的演出编剧。只输出 beat，不要解释。',
      label: 'bond',
      startId: target.id,
      extract: extractBondMemory,
      statusText: `正在准备羁绊剧情《${rank.title}》…`,
    });
    if (!written.ok) {
      const message = `羁绊剧情《${rank.title}》没写成：${describeGenerationFailure(written.error)}。时段没有用掉。`;
      app.setChatStatus(message, 'error');
      showRetryBar({
        scope: 'bond',
        message,
        retry: () => playBondEpisode(),
      });
      return;
    }
    const memory = written.extracted?.memory || '';
    if (slotRunActive()) {
      const started = startSlotAction(slotDayNow(), 'explore', { milestone: null });
      if (!started.ok) {
        app.setChatStatus(started.reason, 'error');
        return;
      }
      state = writeSandboxSave({ ...state, slotDay: started.slotDay });
    }
    if (target.id !== getSandboxLocation(state.currentLocationId).id) moveToSpot(target.id);
    if (!idolVisible(state.idolOrder, state.currentLocationId)) {
      state = writeSandboxSave({ ...state, idolOrder: { mode: 'stay', locationId: getSandboxLocation(state.currentLocationId).id } });
    }
    showPanel('home');
    const script = written.script;
    app.setChatStatus(`羁绊剧情《${rank.title}》`, 'busy');
    await playReplyScript(script);
    state = writeSandboxSave(markBondRankSeen(state, rank, { day: state.day, memory }));
    if (slotRunActive()) {
      completeSlot({ label: `羁绊剧情：${rank.title}`, locationId: getSandboxLocation(state.currentLocationId).id });
    } else {
      const time = state.time;
      state = writeSandboxSave({ ...state, time: { ...time, clockMinutes: Math.min(time.endMinutes - time.gridMinutes, time.clockMinutes + 60) } });
    }
    const view = bondRankUpView(state, rank);
    playCutIn('RANK UP', `羁绊 Lv.${view.level} · ${view.title}`);
    showBondCard(view);
    app.setChatStatus(`羁绊升到 Lv.${view.level}，解锁「${view.perkLabel}」：${view.perkText}。${slotRunActive() ? '点「回到家教室」进入下一个时段。' : ''}`);
  } finally {
    bondBusy = false;
    issueSceneBusy = false;
    render();
  }
}

/** 主页左侧：好感到门槛了，提示有一话可以看（或者还在等日程）。 */
/** 休息日的小时进度：白天显示这一小时，20:00 以后变成「道别、结束今天」。 */
function renderRestHook() {
  const hook = field('sandboxRestHook');
  if (!hook) return;
  const view = restHoursActive() ? restHourView(state) : null;
  const homeView = panelKind === 'home' || panelKind === 'chat';
  hook.hidden = !view || !homeView;
  if (!view) return;
  // 点击时才检查是否正在演出，这里只看白天是不是过完了。
  const key = [view.index, view.startLabel, view.over].join('|');
  if (hook.dataset.key === key) return;
  hook.dataset.key = key;
  hook.dataset.ready = view.over ? 'true' : 'false';
  hook.innerHTML = view.over
    ? '<small>HOLIDAY · NIGHT</small><strong>休息日的白天过完了</strong><em>点这里道别，结束今天</em>'
    : `<small>HOLIDAY · ${view.index}/${view.total}</small><strong>${view.startLabel}–${view.endLabel} 想做什么？</strong><em>说一句或点选项 · 一轮就是一小时</em>`;
}

function renderBondHook() {
  const hook = field('sandboxBondHook');
  if (!hook) return;
  const view = produceRunStarted(state) ? bondHookView(state) : null;
  const homeView = panelKind === 'home' || panelKind === 'chat';
  hook.hidden = !view || stageBusy() || !homeView;
  if (!view) return;
  const playable = Boolean(bondPlayable());
  const hint = !view.ready ? view.hint : playable ? (slotRunActive() ? '点这里观看 · 占用这个时段' : '点这里观看') : '下一个时段的开头可以观看';
  const key = [view.level, view.title, hint, playable].join('|');
  if (hook.dataset.key === key) return;
  hook.dataset.key = key;
  hook.dataset.ready = playable ? 'true' : 'false';
  hook.innerHTML = `<small>RANK UP · Lv.${view.level} → ${view.level + 1}</small><strong>羁绊剧情《${escapeHtml(view.title)}》</strong><em>${escapeHtml(hint)}</em>`;
}

/** 日志里的羁绊一栏。 */
function renderBondTracks() {
  const box = field('sandboxBondTracks');
  if (!box) return;
  const view = bondJournalView(state);
  box.hidden = !view.ranks.length;
  if (!view.ranks.length) return;
  const statusLabel = { seen: '已观看', ready: '可以观看', need_condition: '等待日程', need_trust: '好感不足', locked: '未解锁' };
  const rows = view.ranks.map((rank) => `
    <li class="is-${rank.status}"><b>Lv.${rank.level}</b><div>
      <strong>${escapeHtml(rank.title)}</strong>
      <small>${escapeHtml(rank.stage)} · ${statusLabel[rank.status]}${rank.day ? ` · 第 ${rank.day} 日` : ''}</small>
      ${rank.reason ? `<em>${escapeHtml(rank.reason)}</em>` : ''}
      <span>${rank.status === 'seen' ? '已解锁' : '解锁'}「${escapeHtml(rank.perkLabel)}」：${escapeHtml(rank.perkText)}</span>
    </div></li>`).join('');
  const capNote = view.capped ? `<p class="sandbox-bond-cap">好感停在 ${view.cap}：看完下一话才能继续涨。</p>` : '';
  const html = `<h3 class="sandbox-growth-heading"><span>BOND</span>羁绊 Lv.${view.level}</h3>${capNote}<ol class="sandbox-bond-list">${rows}</ol>`;
  if (html === bondMarkupCache && box.innerHTML) return;
  bondMarkupCache = html;
  box.innerHTML = html;
}

/** 演一段邀约现场戏；生成失败时先显示重试条，避免重复结算奖励。 */
async function playInviteScene(context, { fallback = false } = {}) {
  if (slotBusy || app.chatState.pending || issueSceneBusy) return false;
  const { incident, view, present, background, startId } = context;
  issueSceneBusy = true;
  hideRetryBar('invite');
  render();
  try {
    app.setChatStatus(`邀约「${view.title}」…`, 'busy');
    const written = fallback
      ? { ok: true, script: buildIncidentFallbackScene(state, incident, { background, present }) }
      : await writeIncidentScene(incident, { kind: 'invite', present, background, startId });
    if (!written.ok) {
      const message = `邀约「${view.title}」没写成：${describeGenerationFailure(written.error)}`;
      app.setChatStatus(message, 'error');
      showRetryBar({
        scope: 'invite',
        message,
        retry: () => playInviteScene(context),
        fallback: () => playInviteScene(context, { fallback: true }),
        locationId: startId,
      });
      return false;
    }
    await playReplyScript(written.script);
    completeSlot({ label: `邀约：${view.title}`, locationId: getSandboxLocation(state.currentLocationId).id });
    app.setChatStatus(`邀约「${view.title}」${view.effectsText ? ` · ${view.effectsText}` : ''}。点「回到家教室」进入下一个时段。`);
    return true;
  } finally {
    issueSceneBusy = false;
    render();
  }
}

/** 接受这个时段的邀约：结算效果，去现场演一段，这个时段就算做完了。 */
async function playInvite() {
  if (slotBusy || app.chatState.pending || issueSceneBusy) return;
  const day = slotDayNow();
  const view = inviteForSlot(state, day.slotIndex);
  if (!view || day.phase !== 'choose' || !day.companion) return;
  const started = startSlotAction(day, 'explore', { milestone: null });
  if (!started.ok) {
    app.setChatStatus(started.reason, 'error');
    return;
  }
  const accepted = acceptInvite({ ...state, slotDay: started.slotDay }, day.slotIndex);
  state = writeSandboxSave(accepted.state);
  noteIssueEvents({ progressed: accepted.issueResult?.progressed || [] });
  const target = getSandboxLocation(view.locationId);
  if (view.locationId && target.id === view.locationId) moveToSpot(target.id);
  if (view.needsPresent && !idolVisible(state.idolOrder, state.currentLocationId)) {
    state = writeSandboxSave({ ...state, idolOrder: { mode: 'stay', locationId: getSandboxLocation(state.currentLocationId).id } });
  }
  showPanel('home');
  const startId = getSandboxLocation(state.currentLocationId).id;
  await playInviteScene({
    incident: accepted.incident || view,
    view,
    present: idolVisible(state.idolOrder, startId),
    background: state.currentBackground,
    startId,
  });
}

function declineSlotInvite() {
  if (slotBusy || app.chatState.pending) return;
  const declined = declineInvite(state, slotDayNow().slotIndex);
  if (!declined.incident) return;
  state = writeSandboxSave(declined.state);
  app.setChatStatus(`婉拒了「${declined.incident.title}」${declined.incident.declineText ? `（${declined.incident.declineText}）` : ''}。这个时段照常安排。`);
  render();
}

/** 到了夜里，把今天要发的 LINE 放进小手机。 */
function deliverDuePhone() {
  const night = slotRunActive()
    ? slotDayNow().slotIndex >= NIGHT_INDEX
    : Number(state.time?.clockMinutes) >= (restHoursActive() ? restDayEndMinutes() : 21 * 60);
  if (!night || !duePhoneMessage(state)) return;
  const delivered = deliverPhoneMessage(state);
  if (!delivered.message) return;
  let phone = normalizePhoneState(delivered.state?.phone, { defaultIdol: delivered.state?.idolId });
  phone = addPhoneFriend(phone, state.idolId).phone;
  phone = appendPhoneMessage(phone, state.idolId, 'assistant', delivered.message.text);
  state = writeSandboxSave({ ...delivered.state, phone, flags: { ...delivered.state.flags, lineUnread: true } });
  sandboxPhone?.refresh?.();
  renderPhoneBadge();
  notifyPhoneLine(state.idolId, phone.messages[state.idolId]?.at(-1)?.text || delivered.message.text);
  const text = `${producedShortLabel()}发来一条 LINE：「${delivered.message.text}」`;
  setTimeout(() => app.setChatStatus(text), 800);
}

let nightlyActivityRequest = null;
let nightlyActivityDay = 0;
let nightlyActivityError = '';

function applyNightlyFallback() {
  const fallback = planNightlyIdolPost(state, { seed: state.incidents?.seed || state.idolId });
  nightlyActivityError = '';
  hideRetryBar('night');
  if (!fallback.post) {
    renderSlotUi();
    return;
  }
  state = writeSandboxSave(fallback.state);
  if (fallback.channel === 'line') {
    pushLineMessage(fallback.post.text);
    const preview = fallback.post.text.slice(0, 32);
    app.setChatStatus(`${producedShortLabel()}发来一条私信分享：「${preview}${fallback.post.text.length > 32 ? '…' : ''}」`);
  } else {
    renderPhoneBadge();
    renderSlotUi();
    app.setChatStatus(`${producedShortLabel()}在初星圈发了一条新动态（模板兜底），打开小手机看看吧。`);
  }
}

/** 到了夜里，由 AI 推演担当的夜间自由活动：可发初星圈、高羁绊私信，也可偷偷做事不发动态并影响次日状态。支持自动重试一次与手动重试条。 */
function deliverNightlySns({ retry = false, fallback: useFallback = false } = {}) {
  if (!produceRunStarted(state)) return;
  const day = state.day;
  const night = slotRunActive()
    ? slotDayNow().slotIndex >= NIGHT_INDEX
    : Number(state.time?.clockMinutes) >= (restHoursActive() ? restDayEndMinutes() : 21 * 60);
  if (!night || hasNightActivityForDay(state, day)) return;
  if (useFallback) {
    applyNightlyFallback();
    return;
  }
  if (nightlyActivityRequest || (!retry && nightlyActivityDay === day)) return;
  nightlyActivityDay = day;
  nightlyActivityError = '';
  hideRetryBar('night');
  const snapshot = state;
  const core = collectChatSettings().idolCore || '';
  app.setChatStatus(`夜色渐深，正在推演${producedShortLabel()}今晚的动向…`, 'busy');
  nightlyActivityRequest = (async () => {
    let plan = null;
    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const reply = await requestSandboxCompletion(buildNightActivityPrompt(snapshot, { core }), {
          foreground: true,
          label: '夜间动态',
          system: '你是初星学园沙盒的夜间生活推演器。只输出要求的 JSON，不要输出解释或多余文字。',
        });
        plan = parseNightActivityReply(reply, snapshot);
        if (!plan) throw new Error('夜间动向回复不是有效的 JSON 格式。');
        break;
      } catch (error) {
        lastError = error;
        console.info('[sandbox] 夜间自由活动推演失败', error);
        const formatError = /JSON/i.test(String(error?.message || ''));
        if (attempt === 0 && (formatError || shouldAutoRetry(error, attempt))) {
          app.setChatStatus(`今晚动向推演没写成，自动重试一次…`, 'busy');
          continue;
        }
        break;
      }
    }
    if (state.day !== day || hasNightActivityForDay(state, day)) return;
    if (plan) {
      const recorded = recordNightActivity(state, plan, { source: 'ai' });
      state = writeSandboxSave(recorded.state);
      console.info('[sandbox] 夜间活动 AI 推演完成', recorded.entry);
      if (recorded.channel === 'line' && recorded.post) {
        pushLineMessage(recorded.post.text);
        const preview = recorded.post.text.slice(0, 32);
        app.setChatStatus(`${producedShortLabel()}发来一条私信分享：「${preview}${recorded.post.text.length > 32 ? '…' : ''}」`);
      } else if (recorded.channel === 'sns' && recorded.post) {
        renderPhoneBadge();
        renderSlotUi();
        app.setChatStatus(`${producedShortLabel()}在初星圈发了一条新动态，打开小手机看看吧。`);
      } else {
        renderPhoneBadge();
        renderSlotUi();
        app.setChatStatus(`今晚手机很安静，${producedShortLabel()}没有发初星圈。`);
      }
      return;
    }
    nightlyActivityError = describeGenerationFailure(lastError);
    const message = `今晚动向推演没写成：${nightlyActivityError}`;
    app.setChatStatus(message, 'error');
    showRetryBar({
      scope: 'night',
      message,
      retry: () => deliverNightlySns({ retry: true }),
      fallback: () => deliverNightlySns({ fallback: true }),
      locationId: state.currentLocationId,
    });
  })().finally(() => {
    nightlyActivityRequest = null;
    renderSlotUi();
    renderRetryBar();
  });
  renderSlotUi();
  renderRetryBar();
}

function openPhone() {
  if (state.flags?.lineUnread) {
    state = writeSandboxSave({ ...state, flags: { ...state.flags, lineUnread: false } });
    renderPhoneBadge();
    renderSlotUi();
  }
  sandboxPhone.open();
}

function phoneClockLabel() {
  return slotRunActive() ? slotAt(slotDayNow().slotIndex).label : formatTimeLabel(state?.time?.clockMinutes || 0);
}

/** 新 LINE 到达时弹顶部横幅；手机正停在这条对话时不弹。 */
function notifyPhoneLine(idol, text) {
  try {
    phoneNotifier?.notify({ idol, text, time: phoneClockLabel() });
  } catch (error) {
    console.warn('[sandbox] 手机通知横幅显示失败', error);
  }
}

/** 点了横幅：清掉未读，打开手机并跳到那条对话。 */
function openPhoneThread(idol) {
  if (state.flags?.lineUnread) {
    state = writeSandboxSave({ ...state, flags: { ...state.flags, lineUnread: false } });
    renderPhoneBadge();
    renderSlotUi();
  }
  if (!sandboxPhone.openThread(idol)) sandboxPhone.open();
}

function renderConditionChip() {
  const chip = field('sandboxConditionChip');
  if (chip) {
    const condition = produceRunStarted(state) ? conditionView(state) : null;
    chip.hidden = !condition;
    if (condition) {
      const html = `<b>${escapeHtml(condition.icon)}</b><span>${escapeHtml(condition.title)}</span>`;
      if (chip.innerHTML !== html) chip.innerHTML = html;
      chip.title = condition.text;
    }
  }
  const weatherChip = field('sandboxWeatherChip');
  if (weatherChip) {
    const showWeather = produceRunStarted(state) && isMisuzu(state?.idolId);
    weatherChip.hidden = !showWeather;
    if (showWeather) {
      const w = misuzuWeatherOnDay(state.day, normalizeIncidents(state.incidents).seed || '');
      const html = `<b>${escapeHtml(w.icon)}</b><span>${escapeHtml(w.label)}</span>`;
      if (weatherChip.innerHTML !== html) weatherChip.innerHTML = html;
      weatherChip.title = w.hudHint;
    }
  }
}

// ---------- 秦谷美铃专属机制：非雨天翘课打盹 & 高好感闯入公寓 ----------

let activeMisuzuSkip = null;
let misuzuEventBusy = false;
let misuzuSkipCardKey = '';

function renderMisuzuSkipCard(busy, homeView) {
  const card = field('sandboxMisuzuSkipCard');
  if (!card) return;
  const show = Boolean(activeMisuzuSkip && activeMisuzuSkip.phase === 'choose' && homeView && !busy && !misuzuEventBusy);
  card.hidden = !show;
  if (!show) {
    misuzuSkipCardKey = '';
    return;
  }
  const key = `${activeMisuzuSkip.skipInfo.spotId}|${activeMisuzuSkip.label}|${activeMisuzuSkip.skipInfo.weather.id}`;
  if (misuzuSkipCardKey === key) return;
  misuzuSkipCardKey = key;
  const { skipInfo, label } = activeMisuzuSkip;
  card.innerHTML = [
    `<div class="sandbox-slot-chooser-head"><strong>${escapeHtml(skipInfo.weather.icon)} ${escapeHtml(skipInfo.spotLabel)} · 美铃翘课了</strong><span>原定：${escapeHtml(label)}</span></div>`,
    '<div class="sandbox-slot-choices">',
    ...MISUZU_SKIP_CHOICES.map((choice) => (
      `<button type="button" class="sandbox-slot-choice" data-misuzu-skip-choice="${escapeHtml(choice.id)}"><strong>${escapeHtml(choice.label)}</strong><small>${escapeHtml(choice.desc)}</small></button>`
    )),
    '</div>',
  ].join('');
}

async function startMisuzuSkipEvent(payload) {
  if (misuzuEventBusy || app.chatState.pending) return;
  activeMisuzuSkip = { ...payload, phase: 'found' };
  misuzuSkipCardKey = '';
  moveToSpot(payload.skipInfo.spotId);
  showPanel('home');
  await playMisuzuSkipFoundScene();
}

async function playMisuzuSkipFoundScene({ fallback = false } = {}) {
  if (!activeMisuzuSkip || misuzuEventBusy || app.chatState.pending) return;
  misuzuEventBusy = true;
  hideRetryBar('misuzu-skip');
  render();
  try {
    const { skipInfo } = activeMisuzuSkip;
    const minutes = state.time?.clockMinutes;
    const group = sceneGroupFor(state.currentLocationId);
    const scenes = sceneChoices(group, minutes);
    const memory = recentDayMemoriesText(7);
    const written = fallback
      ? { ok: true, script: buildMisuzuSkipFoundFallback(state, skipInfo, { background: state.currentBackground }) }
      : await writeOutingScene(buildMisuzuSkipFoundPrompt(state, skipInfo, {
        background: state.currentBackground,
        scenes,
        memory,
      }), `${skipInfo.spotLabel} · 抓到美铃打盹…`);
    if (!written.ok) {
      app.setChatStatus(`翘课剧情没写成：${describeGenerationFailure(written.error)}`, 'error');
      showRetryBar({
        scope: 'misuzu-skip',
        message: '在茶室/中庭抓到美铃打盹的剧情没写成。',
        retry: () => playMisuzuSkipFoundScene(),
        fallback: () => playMisuzuSkipFoundScene({ fallback: true }),
      });
      return;
    }
    const confined = confineScriptToScenes(written.script, group, { minutes, startId: state.currentLocationId });
    await playReplyScript(confined.script);
    if (activeMisuzuSkip) {
      activeMisuzuSkip.phase = 'choose';
      app.setChatStatus(`${skipInfo.weather.icon} 在${skipInfo.spotLabel}找到了打盹的美铃，决定怎么处理吧。`);
    }
  } finally {
    misuzuEventBusy = false;
    render();
  }
}

async function resolveMisuzuSkipChoice(choiceId, { fallback = false } = {}) {
  if (!activeMisuzuSkip || misuzuEventBusy || app.chatState.pending) return;
  const choice = skipChoiceById(choiceId);
  misuzuEventBusy = true;
  hideRetryBar('misuzu-skip');
  if (!activeMisuzuSkip.settled) {
    const { kind, attribute, spActive, settlement, label, skipInfo } = activeMisuzuSkip;
    const scale = Number(choice.growthScale) || 1;
    const scaledRewards = {};
    for (const [k, v] of Object.entries(settlement.rewards || {})) {
      scaledRewards[k] = typeof v === 'number' ? Math.max(1, Math.round(v * scale)) : v;
    }
    const result = runSandboxAction({
      kind,
      attribute,
      label: `${label}（翘课小插曲）`,
      locationId: state.currentLocationId,
      background: state.currentBackground,
      costs: settlement.costs,
      rewards: scaledRewards,
    }, { state });
    if (result.ok) {
      storeActionResult(result);
    }
    const nextStress = Math.max(0, Math.min(100, (Number(state.stats?.stress) || 0) + (choice.stressDelta || 0)));
    const nextTrust = Math.max(0, Math.min(100, (Number(state.stats?.trust) || 0) + (choice.trustDelta || 0)));
    const signaled = applyIssueSignal({
      ...state,
      stats: { ...state.stats, stress: nextStress, trust: nextTrust },
    }, 'misuzu_skip', { day: state.day });
    state = writeSandboxSave(signaled.state);
    const slotIndex = slotRunActive() ? slotDayNow().slotIndex : -1;
    const session = planTrainingSession(state, {
      kind,
      attribute,
      sp: spActive,
      seed: normalizeIncidents(state.incidents).seed || state.idolId,
      slotIndex,
      staminaAfter: state.stats?.stamina,
      tierBonus: bondPerkValue(state, 'tier'),
    });
    const grown = applyTrainingGrowth(state, session, { slotIndex, gains: gainsText(scaledRewards) });
    state = writeSandboxSave(grown.state);
    const card = growthCardView(session, grown.entry, scaledRewards);
    showGrowthCard(card);
    if (slotRunActive()) {
      completeSlot({ label: `${label} · ${skipInfo.spotLabel}`, locationId: state.currentLocationId });
    }
    activeMisuzuSkip.settled = { choice, scaledRewards, gainsLabel: gainsText(scaledRewards), session, card };
  }
  activeMisuzuSkip.phase = 'resolving';
  activeMisuzuSkip.choiceId = choice.id;
  render();
  try {
    const { skipInfo, settled } = activeMisuzuSkip;
    const minutes = state.time?.clockMinutes;
    const group = sceneGroupFor(state.currentLocationId);
    const scenes = sceneChoices(group, minutes);
    const memory = recentDayMemoriesText(7);
    const written = fallback
      ? { ok: true, script: buildMisuzuSkipChoiceFallback(state, skipInfo, choice.id, { background: state.currentBackground }) }
      : await writeOutingScene(buildMisuzuSkipChoicePrompt(state, skipInfo, choice.id, {
        background: state.currentBackground,
        scenes,
        memory,
        gainsText: settled?.gainsLabel || '',
      }), '美铃翘课后续…');
    if (!written.ok) {
      app.setChatStatus(`后续剧情没写成：${describeGenerationFailure(written.error)}`, 'error');
      showRetryBar({
        scope: 'misuzu-skip',
        message: '翘课后续剧情没写成（训练与好感结算已保存）。',
        retry: () => resolveMisuzuSkipChoice(choice.id),
        fallback: () => resolveMisuzuSkipChoice(choice.id, { fallback: true }),
      });
      return;
    }
    const confined = confineScriptToScenes(written.script, group, { minutes, startId: state.currentLocationId });
    await playReplyScript(confined.script);
    const deltaText = [
      choice.stressDelta ? `压力 ${choice.stressDelta > 0 ? '+' : ''}${choice.stressDelta}` : '',
      choice.trustDelta ? `好感 +${choice.trustDelta}` : '',
      settled?.gainsLabel || '',
    ].filter(Boolean).join(' · ');
    activeMisuzuSkip = null;
    misuzuSkipCardKey = '';
    app.setChatStatus(`和美铃完成了这次小插曲：${deltaText}。`);
  } finally {
    misuzuEventBusy = false;
    render();
  }
}

async function playMisuzuIntrusionEvent({ fallback = false } = {}) {
  if (misuzuEventBusy || app.chatState.pending) return;
  if (!fallback && !shouldTriggerMisuzuIntrusion(state)) return;
  misuzuEventBusy = true;
  hideRetryBar('misuzu-intrusion');
  // 临时把美铃放到制作人公寓里，让立绘/3D 模型能正常出现在夜归场景中
  state = writeSandboxSave({
    ...state,
    idolOrder: { mode: 'stay', locationId: NIGHT_LOCATION_ID },
  });
  syncInlineChat();
  render();
  try {
    const group = sceneGroupFor(NIGHT_LOCATION_ID);
    const scenes = sceneChoices(group, 21 * 60);
    const memory = recentDayMemoriesText(7);
    const written = fallback
      ? { ok: true, script: buildMisuzuIntrusionFallback(state, { background: state.currentBackground }) }
      : await writeOutingScene(buildMisuzuIntrusionPrompt(state, {
        background: state.currentBackground,
        scenes,
        memory,
      }), '公寓里似乎有人在等你…');
    if (!written.ok) {
      app.setChatStatus(`夜归剧情没写成：${describeGenerationFailure(written.error)}`, 'error');
      showRetryBar({
        scope: 'misuzu-intrusion',
        message: '公寓夜归的专属剧情没写成。',
        retry: () => playMisuzuIntrusionEvent(),
        fallback: () => playMisuzuIntrusionEvent({ fallback: true }),
      });
      return;
    }
    const confined = confineScriptToScenes(written.script, group, { minutes: 21 * 60, startId: NIGHT_LOCATION_ID });
    await playReplyScript(confined.script);
    const rewarded = applyMisuzuIntrusionRewards(state);
    const signaled = applyIssueSignal({
      ...rewarded.state,
      idolOrder: { mode: 'stay', locationId: 'dorm_terrace' },
    }, 'misuzu_intrusion', { day: state.day });
    state = writeSandboxSave(signaled.state);
    syncInlineChat();
    const parts = [
      rewarded.staminaDelta ? `体力 +${rewarded.staminaDelta}` : '',
      rewarded.stressDelta ? `压力 ${rewarded.stressDelta}` : '',
      rewarded.trustDelta ? `好感 +${rewarded.trustDelta}` : '',
    ].filter(Boolean).join(' · ');
    app.setChatStatus(`美铃已经在公寓里等你回来${parts ? `（${parts}）` : ''}。`);
  } finally {
    misuzuEventBusy = false;
    render();
  }
}

function incidentJournalMarkup(dayNumber, current) {
  const rows = incidentLog(state, dayNumber).filter((row) => {
    if (row.channel === 'phone' && row.outcome === '还没收到') return false;
    if (current && row.channel === 'invite' && row.outcome === '没有回应') return false;
    return true;
  });
  if (!rows.length) return '';
  return `<div class="sandbox-journal-incidents">${rows.map((row) => `<div class="sandbox-journal-entry is-incident"><b>${escapeHtml(row.channelLabel)}</b> ${escapeHtml(row.title)}${row.outcome ? ` · ${escapeHtml(row.outcome)}` : ''}${row.effectsText ? ` · ${escapeHtml(row.effectsText)}` : ''}${row.text ? `<br><small>「${escapeHtml(row.text)}」</small>` : ''}</div>`).join('')}</div>`;
}

// ---------- 偶像课题 ----------
// 她身上的问题依次浮现（AI 在合适的情景里流露，到了时限前端补戏），怎么解决交给玩家。

let issueSceneBusy = false;
/** 最近一次课题变化，主页横幅上显示。 */
let issueNotice = null;

function noteIssueEvents({ revealed = null, progressed = [], resolved = [] } = {}) {
  const solved = resolved[0];
  if (solved) issueNotice = { kind: 'resolved', title: solved.title };
  else if (revealed) issueNotice = { kind: 'reveal', title: revealed.title };
  else if (progressed[0]) issueNotice = { kind: 'progress', title: progressed[0].issue.title, progress: progressed[0].item.progress, target: progressed[0].issue.target };
  else return;
  const text = issueNotice.kind === 'resolved'
    ? `课题「${issueNotice.title}」解决了。${producedShortLabel()}会慢慢变得不一样。`
    : issueNotice.kind === 'reveal'
      ? `新课题浮现：${issueNotice.title}。怎么解决，交给你。`
      : `课题「${issueNotice.title}」有了进展（${issueNotice.progress}/${issueNotice.target}）。`;
  // 剧情播放时状态栏会被占用，等一下再显示。
  setTimeout(() => app.setChatStatus(text), 1200);
}

function noteTrainingForIssues(attribute) {
  let next = unlockIssuesByEvent(state, 'training').state;
  if (attribute === 'Vo') {
    const signal = applyIssueSignal(next, 'training_vo');
    next = signal.state;
    noteIssueEvents({ progressed: signal.progressed });
  }
  if (next !== state) state = writeSandboxSave(next);
  const issue = dueFallbackReveal(state, { when: 'after_action', event: 'training' });
  return issue ? prepareIssueReveal(issue, 'after_action') : null;
}

function noteCommissionForIssues() {
  let next = unlockIssuesByEvent(state, 'commission').state;
  const signal = applyIssueSignal(next, 'commission');
  next = signal.state;
  noteIssueEvents({ progressed: signal.progressed });
  if (next !== state) state = writeSandboxSave(next);
}

function writeIssueRevealScene({ issue, when, background, startId }) {
  const prompt = buildIssueRevealScenePrompt(state, issue.id, {
    when,
    background,
    slotLabel: slotRunActive() ? slotAt(slotDayNow().slotIndex).label : formatTimeLabel(state.time.clockMinutes),
  });
  return requestSceneBeat(prompt, {
    system: '你是初星学园的演出编剧。只输出 beat，不要解释。',
    maxTokens: 1600,
    startId,
    statusText: `${producedShortLabel()}好像有点不对劲…`,
  });
}

/** 记下课题浮现，让 AI 写一小段暴露戏；失败不悄悄用模板，交由播放阶段弹重试条。 */
function prepareIssueReveal(issue, when) {
  state = writeSandboxSave(revealIssue(state, issue.id, { by: 'fallback' }));
  issueNotice = { kind: 'reveal', title: issue.title };
  render();
  const background = state.currentBackground;
  const startId = getSandboxLocation(state.currentLocationId).id;
  return {
    issue,
    when,
    background,
    startId,
    script: writeIssueRevealScene({ issue, when, background, startId }),
  };
}

async function playPreparedIssueReveal(prepared, { fallback = false, onDone = null, onResume = null, fromRetry = false } = {}) {
  if (!prepared) {
    if (typeof onDone === 'function') await onDone();
    if (fromRetry && typeof onResume === 'function') setTimeout(() => { void onResume(); }, 0);
    return true;
  }
  issueSceneBusy = true;
  hideRetryBar('issue');
  render();
  let completed = false;
  try {
    app.setChatStatus(`${producedShortLabel()}好像有点不对劲…`, 'busy');
    const written = fallback
      ? { ok: true, script: buildIssueFallbackScene(state, prepared.issue.id, { background: prepared.background || state.currentBackground }) }
      : await (prepared.script || writeIssueRevealScene(prepared));
    if (!written?.ok) {
      const message = `课题「${prepared.issue.title}」的演出没写成：${describeGenerationFailure(written?.error)}`;
      app.setChatStatus(message, 'error');
      showRetryBar({
        scope: 'issue',
        message,
        retry: () => playPreparedIssueReveal({ ...prepared, script: null }, { onDone, onResume, fromRetry: true }),
        fallback: () => playPreparedIssueReveal(prepared, { fallback: true, onDone, onResume, fromRetry: true }),
        locationId: prepared.startId || state.currentLocationId,
      });
      return false;
    }
    await playReplyScript(written.script);
    app.setChatStatus(`新课题浮现：${prepared.issue.title}。在「课题」里能看到。怎么解决，交给你。`);
    completed = true;
  } finally {
    issueSceneBusy = false;
    render();
  }
  if (completed && typeof onDone === 'function') await onDone();
  if (completed && fromRetry && typeof onResume === 'function') setTimeout(() => { void onResume(); }, 0);
  return completed;
}

async function playIssueReveal(issue, when, { onResume = null } = {}) {
  if (!issue || issueSceneBusy) return false;
  return playPreparedIssueReveal(prepareIssueReveal(issue, when), { onResume });
}

const ISSUE_STAGE_TEXT = { revealed: '问题还很明显', improving: '在好转', resolved: '刚刚解决', settled: '已经解决' };

function renderIssuePanel(list, board) {
  const name = producedShortLabel();
  const cards = board.rows.map(({ issue, item, stage }) => {
    const pips = Array.from({ length: issue.target }, (_, index) => `<i class="${index < item.progress ? 'is-on' : ''}"></i>`).join('');
    const notes = item.notes.length
      ? `<ul>${item.notes.map((note) => `<li>${escapeHtml(note.source === 'signal' ? note.text : `第 ${note.day} 日 · ${note.text}`)}</li>`).join('')}</ul>`
      : '<p class="sandbox-issue-empty">还没有找到办法。怎么帮她，交给你。</p>';
    const when = item.status === 'resolved' ? `第 ${item.revealedDay} 日浮现 · 第 ${item.resolvedDay} 日解决` : `第 ${item.revealedDay} 日浮现`;
    return `<article class="sandbox-issue-card is-${stage}">
      <header><strong>${escapeHtml(issue.title)}</strong><span class="sandbox-issue-pips" aria-label="进展 ${item.progress}/${issue.target}">${pips}</span></header>
      <small>${escapeHtml(ISSUE_STAGE_TEXT[stage])} · ${escapeHtml(when)}</small>
      <p>${escapeHtml(issue.symptom)}</p>
      ${notes}
    </article>`;
  }).join('');
  const hidden = board.hiddenCount
    ? `<article class="sandbox-issue-card is-hidden"><strong>？？？</strong><p>${name}身上还有 ${board.hiddenCount} 个问题没有浮现。和她相处下去，会慢慢看到。</p></article>`
    : '';
  list.innerHTML = cards + hidden;
}

function renderIssueBanner() {
  const banner = document.querySelector('.sandbox-banner');
  const badge = document.querySelector('.sandbox-side-actions [data-panel="quests"] i');
  const board = issueBoard(state);
  if (badge) {
    badge.hidden = board.hasPack && !board.openCount;
    if (board.hasPack) badge.textContent = String(board.openCount);
  }
  if (!banner || !board.hasPack) return;
  const open = board.rows.filter((row) => row.item.status === 'revealed');
  let small = '主线课题';
  let strong = `和${producedShortLabel()}<br>一起度过这一阶段`;
  let em = board.hiddenCount ? `还有 ${board.hiddenCount} 个问题没浮现` : '所有问题都浮现了';
  if (issueNotice?.kind === 'reveal') { small = 'NEW 课题浮现'; strong = escapeHtml(issueNotice.title); em = '怎么解决，交给你'; }
  else if (issueNotice?.kind === 'resolved') { small = '课题解决'; strong = escapeHtml(issueNotice.title); em = `${producedShortLabel()}在慢慢改变`; }
  else if (open.length) { small = '正在面对'; strong = escapeHtml(open.at(-1).issue.title); em = `进展 ${open.at(-1).item.progress}/${open.at(-1).issue.target}`; }
  const html = `<small>${small}</small><strong>${strong}</strong><em>${escapeHtml(em)}</em>`;
  if (banner.innerHTML !== html) banner.innerHTML = html;
}

// ---------- 育成日程：期中考试、初次公演（含 3D 舞台 Live） ----------

let milestoneBusy = false;
let debutFlow = null;
let debutCardKey = '';

function debutContextPacket(activeMilestoneId = 'debut') {
  const group = sceneGroupFor('hall_offstage');
  const minutes = state.time.clockMinutes;
  const startId = getSandboxLocation(state.currentLocationId).id;
  const scenes = sceneChoices(group, { minutes, currentId: startId });
  const fullMemory = (state.dayMemories || [])
    .filter((item) => item?.text)
    .map((item) => `第${item.day}日：${item.text}`)
    .join('；');
  const outfit = shopView(state).wearing;
  const outfitLabel = outfit?.name || '私服';
  const costume = wearingCostume(state);
  const liveSpec = debutLiveLaunchSpec(sceneIdolId(state.idolId), costume);
  const goal = [
    calendarPromptLine(state, { activeMilestoneId }),
    incidentPromptLine(state),
    bondContextLine(state),
    shopContextLine(state),
    buildIssueStageNote(state),
    growthStageLine(state),
  ].filter(Boolean).join('\n');
  return { group, minutes, startId, scenes, fullMemory, outfitLabel, costume, liveSpec, goal };
}

function pauseSandboxStageForLive() {
  app.stop?.();
  app.director?.stage?.pauseLoop?.();
  app.director?.allEntries?.().forEach((entry) => entry?.player?.pause?.());
}

function resumeSandboxStageAfterLive() {
  app.director?.allEntries?.().forEach((entry) => {
    if (entry?.present) entry?.player?.resume?.();
  });
  app.director?.stage?.resumeLoop?.();
  app.director?.stage?.invalidate?.();
}

function closeDebutLiveModal() {
  const modal = field('sandboxLiveModal');
  const frame = field('sandboxLiveFrame');
  const fallbackBox = field('sandboxLiveFallback');
  if (fallbackBox) fallbackBox.hidden = true;
  if (frame && frame.getAttribute('src') !== 'about:blank') {
    frame.src = 'about:blank';
  }
  if (modal) modal.hidden = true;
  resumeSandboxStageAfterLive();
}

function closeDebutResultModal() {
  const modal = field('sandboxDebutResultModal');
  if (modal) modal.hidden = true;
}

function renderDebutCard(busy, homeView) {
  const card = field('sandboxDebutCard');
  if (!card) return;
  const show = Boolean(
    debutFlow
    && (debutFlow.phase === 'backstage_cheer' || debutFlow.phase === 'waiting_ready')
    && homeView
    && !busy
    && !retryBar
    && !app.state.playing,
  );
  card.hidden = !show;
  if (!show) return;
  const key = `${debutFlow.phase}:${debutFlow.outfitLabel}:${debutFlow.liveSpec?.title || ''}`;
  if (debutCardKey === key) return;
  debutCardKey = key;
  const idol = producedShortLabel();
  if (debutFlow.phase === 'backstage_cheer') {
    card.innerHTML = [
      '<small>初次公演 · 大堂候场室</small>',
      `<strong>给${escapeHtml(idol)}加油打气</strong>`,
      `<p class="sandbox-debut-meta">当前登台服装：${escapeHtml(debutFlow.outfitLabel || '私服')}。挑一句或亲口写下鼓励的话，陪她走向舞台后台准备入场。</p>`,
      `<div class="sandbox-slot-options">${DEBUT_CHEER_CHOICES.map((line, index) => (
        `<button type="button" data-debut-cheer="${index}"><strong>${escapeHtml(line)}</strong><span>送出鼓励 · 前往舞台后台</span></button>`
      )).join('')}</div>`,
      '<form class="sandbox-debut-cheer-form" data-debut-cheer-form>',
      `<input type="text" maxlength="160" placeholder="也可以亲口对${escapeHtml(idol)}说一句加油…" autocomplete="off" data-debut-cheer-input>`,
      '<button type="submit">送出鼓励并前往舞台后台</button>',
      '</form>',
    ].join('');
    return;
  }
  const songLabel = debutFlow.liveSpec?.title ? `《${debutFlow.liveSpec.title}》` : '初次公演 Live';
  const has3dLive = Boolean(debutFlow.liveSpec);
  card.innerHTML = [
    '<small>初次公演 · 舞台后台</small>',
    `<strong>${escapeHtml(idol)}准备入场登台！</strong>`,
    `<p class="sandbox-debut-meta">演出曲目：${escapeHtml(songLabel)}<br>登台服装：${escapeHtml(debutFlow.outfitLabel || '私服')}（沿用当前穿着）</p>`,
    has3dLive
      ? '<button type="button" class="sandbox-debut-launch-btn" data-debut-launch-live>✨ 登台！播放 3D 舞台 Live</button>'
      : '<p class="sandbox-debut-meta">当前偶像暂未导出 3D Live 舞台资源，可直接进行结果发表。</p>',
    `<button type="button" class="sandbox-debut-skip-btn" data-debut-skip-live>${has3dLive ? '跳过 3D Live · 直接宣布结果' : '开始演出 · 宣布结果'}</button>`,
  ].join('');
}

/** 初次公演 · 阶段 1：大堂候场室开演前，准备为偶像加油打气。 */
async function startDebutBackstage({ fallback = false } = {}) {
  const day = slotDayNow();
  const milestone = milestoneAt(state.day, day.slotIndex);
  if (!milestone || milestone.id !== 'debut' || day.phase !== 'acting' || day.action !== 'milestone') return;
  if (milestoneBusy || app.chatState.pending) return;
  milestoneBusy = true;
  hideRetryBar('milestone');
  try {
    moveToSpot('hall_waiting');
    const ctx = debutContextPacket('debut');
    debutFlow = {
      phase: 'backstage_opening',
      outfitLabel: ctx.outfitLabel,
      costume: ctx.costume,
      liveSpec: ctx.liveSpec,
      waitingBackground: state.currentBackground,
      cheerText: '',
      record: null,
      trustBefore: Number(state.stats?.trust) || 0,
      trustAfter: Number(state.stats?.trust) || 0,
      stageBefore: affinityStageLabel(state.stats?.trust),
      stageAfter: affinityStageLabel(state.stats?.trust),
    };
    debutCardKey = '';
    render();
    const written = fallback
      ? { ok: true, script: buildDebutBackstageFallback({ idolName: state.idolId, background: state.currentBackground, outfitLabel: ctx.outfitLabel }), raw: '' }
      : await writeOutingScene(buildDebutBackstagePrompt({
        idolName: state.idolId,
        slotLabel: slotAt(day.slotIndex).label,
        background: state.currentBackground,
        scenes: ctx.scenes,
        memory: ctx.fullMemory,
        goal: ctx.goal,
        outfitLabel: ctx.outfitLabel,
      }), '初次公演 · 大堂候场室…');
    if (!written.ok) {
      app.setChatStatus(`初次公演候场室剧情没写成：${describeGenerationFailure(written.error)}`, 'error');
      showRetryBar({
        scope: 'milestone',
        message: '候场室加油打气剧情没写成。',
        retry: () => startDebutBackstage(),
        fallback: () => startDebutBackstage({ fallback: true }),
      });
      return;
    }
    const confined = confineScriptToScenes(written.script, ctx.group, { minutes: ctx.minutes, startId: 'hall_waiting' });
    await playReplyScript(confined.script);
    if (debutFlow) {
      debutFlow.phase = 'backstage_cheer';
      debutCardKey = '';
    }
    app.setChatStatus(`在候场室为${producedShortLabel()}加油打气，然后陪她前往舞台后台准备入场吧！`);
  } finally {
    milestoneBusy = false;
    render();
  }
}

/** 初次公演 · 阶段 2：接住鼓励并衔接至舞台后台，准备入场登台。 */
async function advanceDebutToWaitingRoom(cheerText, { fallback = false } = {}) {
  const cleanCheer = String(cheerText || '').trim() || DEBUT_CHEER_CHOICES[0];
  if (!debutFlow || milestoneBusy || app.chatState.pending) return;
  milestoneBusy = true;
  hideRetryBar('milestone');
  debutFlow.cheerText = cleanCheer;
  debutFlow.phase = 'waiting_transition';
  debutCardKey = '';
  render();
  try {
    const ctx = debutContextPacket('debut');
    const waitingBg = debutFlow.waitingBackground || sandboxLocationBackground('hall_waiting', ctx.minutes);
    const backstageBg = sandboxLocationBackground('hall_offstage', ctx.minutes);
    const written = fallback
      ? { ok: true, script: buildDebutWaitingRoomFallback({ idolName: state.idolId, waitingBackground: waitingBg, backstageBackground: backstageBg }), raw: '' }
      : await writeOutingScene(buildDebutWaitingRoomPrompt({
        idolName: state.idolId,
        cheerText: cleanCheer,
        waitingBackground: waitingBg,
        backstageBackground: backstageBg,
        scenes: ctx.scenes,
        memory: ctx.fullMemory,
        goal: ctx.goal,
        outfitLabel: ctx.outfitLabel,
        songTitle: ctx.liveSpec?.title || '',
      }), '前往舞台后台…');
    if (!written.ok) {
      debutFlow.phase = 'backstage_cheer';
      app.setChatStatus(`舞台后台衔接剧情没写成：${describeGenerationFailure(written.error)}`, 'error');
      showRetryBar({
        scope: 'milestone',
        message: '前往舞台后台的剧情没写成。',
        retry: () => advanceDebutToWaitingRoom(cleanCheer),
        fallback: () => advanceDebutToWaitingRoom(cleanCheer, { fallback: true }),
      });
      return;
    }
    const confined = confineScriptToScenes(written.script, ctx.group, { minutes: ctx.minutes, startId: 'hall_waiting' });
    await playReplyScript(confined.script);
    moveWithinScenes('hall_offstage');
    if (debutFlow) {
      debutFlow.phase = 'waiting_ready';
      debutFlow.outfitLabel = ctx.outfitLabel;
      debutFlow.liveSpec = ctx.liveSpec;
      debutCardKey = '';
    }
    app.setChatStatus(`已抵达舞台后台！点击「登台！播放 3D 舞台 Live」开始演出。`);
  } finally {
    milestoneBusy = false;
    render();
  }
}

/** 初次公演 · 阶段 3：打开嵌入式 3D 舞台 Live，沿用偶像当前服装。 */
function launchDebutLiveStage() {
  if (!debutFlow) return;
  const spec = debutLiveLaunchSpec(sceneIdolId(state.idolId), wearingCostume(state));
  debutFlow.liveSpec = spec;
  if (!spec) {
    announceDebutResult();
    return;
  }
  const modal = field('sandboxLiveModal');
  const frame = field('sandboxLiveFrame');
  const fallbackBox = field('sandboxLiveFallback');
  if (!modal || !frame) {
    announceDebutResult();
    return;
  }
  debutFlow.phase = 'live_playing';
  debutCardKey = '';
  render();
  pauseSandboxStageForLive();
  if (fallbackBox) fallbackBox.hidden = true;
  modal.hidden = false;
  frame.src = spec.url;
  app.setChatStatus(`初次公演 3D 舞台 Live 演出中：${spec.title}（${debutFlow.outfitLabel || '当前服装'}）`);
}

function handleDebutLiveMessage(event) {
  const data = event?.data;
  if (!data || data.source !== 'gakumas-live' || !debutFlow || debutFlow.phase !== 'live_playing') return;
  if (data.type === 'liveError') {
    const fallbackBox = field('sandboxLiveFallback');
    const msg = field('sandboxLiveFallbackMsg');
    if (msg) msg.textContent = String(data.message || '3D 舞台 Live 加载失败，可以重试或直接进入结果发表。');
    if (fallbackBox) fallbackBox.hidden = false;
    return;
  }
  if (data.type === 'liveEnded') {
    closeDebutLiveModal();
    announceDebutResult();
  }
}

/** 初次公演 · 阶段 4a：3D Live 结束后结算并弹出结果发表卡片（演出成功好感直接 +20 上升一个台阶）。 */
function announceDebutResult() {
  const evaluation = evaluateMilestone('debut', state, {
    questReady: isFirstLiveReady(state),
    resolvedIssues: resolvedIssueCount(state),
    bondBonus: bondPerkValue(state, 'debut'),
  });
  const recorded = recordMilestone(state, evaluation);
  const stageBefore = affinityStageLabel(recorded.trustBefore);
  const stageAfter = affinityStageLabel(recorded.trustAfter);
  // 演出成功的好感 +20 属于里程碑破壁跃升，直接写入，不被未看羁绊门槛截断。
  state = writeSaveRaw(recorded.state);
  const record = recorded.record;
  const succeeded = isDebutSuccess(record);
  if (!debutFlow) debutFlow = { outfitLabel: shopView(state).wearing?.name || '私服', liveSpec: null };
  debutFlow.phase = 'result_announced';
  debutFlow.record = record;
  debutFlow.trustBefore = recorded.trustBefore;
  debutFlow.trustAfter = recorded.trustAfter;
  debutFlow.trustGain = recorded.trustGain;
  debutFlow.stageBefore = stageBefore;
  debutFlow.stageAfter = stageAfter;
  debutCardKey = '';

  const modal = field('sandboxDebutResultModal');
  const card = field('sandboxDebutResultCard');
  if (modal && card && record) {
    const b = record.breakdown || {};
    const rewardBadges = [];
    if (record.rewards.coins) rewardBadges.push(`初星币 +${record.rewards.coins}`);
    if (record.rewards.fame) rewardBadges.push(`知名度 +${record.rewards.fame}`);
    if (record.rewards.trust) rewardBadges.push(`好感度 +${record.rewards.trust}`);
    const trustBanner = succeeded
      ? `<div class="sandbox-debut-trust-up">♥ 初次公演演出成功！好感度直接 +${record.rewards.trust || 20}，关系上升一个台阶（${escapeHtml(stageBefore)} → ${escapeHtml(stageAfter)} · ${recorded.trustBefore} → ${recorded.trustAfter}）</div>`
      : '<p class="sandbox-debut-meta">这次演出留下了一点遗憾，但她依然在舞台上迈出了第一步。</p>';
    card.innerHTML = [
      '<div class="sandbox-debut-result-head">',
      `<div><small>FIRST LIVE RESULT</small><h2>${escapeHtml(state.idolId)} · 初次公演结果发表</h2></div>`,
      `<div class="sandbox-debut-rank ${succeeded ? '' : 'is-miss'}"><b>${escapeHtml(record.rank)}</b><span>${escapeHtml(record.rankLabel)}</span></div>`,
      '</div>',
      '<div class="sandbox-debut-breakdown">',
      `<div><span>三项能力成长</span><strong>+${b.gain ?? record.gain ?? 0}</strong></div>`,
      `<div><span>期中考试加成</span><strong>+${b.examBonus ?? 0}</strong></div>`,
      `<div><span>好感羁绊加成</span><strong>+${(b.trustBonus ?? 0) + (b.bondBonus ?? 0)}</strong></div>`,
      `<div><span>课题解决加成</span><strong>+${(b.issueBonus ?? 0) + (b.questBonus ?? 0)}</strong></div>`,
      `<div><span>综合舞台评价</span><strong>${record.score}</strong></div>`,
      `<div><span>登台服装</span><strong>${escapeHtml(debutFlow.outfitLabel || '私服')}</strong></div>`,
      '</div>',
      rewardBadges.length ? `<div class="sandbox-debut-rewards">${rewardBadges.map((item) => `<span>${escapeHtml(item)}</span>`).join('')}</div>` : '',
      trustBanner,
      '<button type="button" class="sandbox-debut-result-btn" data-debut-enter-aftermath>进入后台 · 听听她的感想</button>',
    ].join('');
    modal.hidden = false;
  } else {
    void playDebutResultScene();
  }
  render();
}

/** 初次公演 · 阶段 4b：结果发表后的后台庆祝/感想剧情。 */
async function playDebutResultScene({ fallback = false } = {}) {
  if (!debutFlow?.record || milestoneBusy || app.chatState.pending) return;
  closeDebutResultModal();
  milestoneBusy = true;
  hideRetryBar('milestone');
  debutFlow.phase = 'result_scene';
  render();
  try {
    moveToSpot('hall_offstage');
    const ctx = debutContextPacket('debut');
    const record = debutFlow.record;
    const succeeded = isDebutSuccess(record);
    const written = fallback
      ? { ok: true, script: buildDebutResultFallback(record, { idolName: state.idolId, background: state.currentBackground }), raw: '' }
      : await writeOutingScene(buildDebutResultPrompt(record, {
        idolName: state.idolId,
        background: state.currentBackground,
        scenes: ctx.scenes,
        memory: ctx.fullMemory,
        goal: ctx.goal,
        songTitle: debutFlow.liveSpec?.title || ctx.liveSpec?.title || '',
        succeeded,
        trustBefore: debutFlow.trustBefore,
        trustAfter: debutFlow.trustAfter,
        stageBefore: debutFlow.stageBefore,
        stageAfter: debutFlow.stageAfter,
      }), '初次公演 · 后台感想…');
    if (!written.ok) {
      app.setChatStatus(`初次公演结果后剧情没写成：${describeGenerationFailure(written.error)}`, 'error');
      showRetryBar({
        scope: 'milestone',
        message: `初次公演感想剧情没写成。结果已保存：${record.rankLabel}。`,
        retry: () => playDebutResultScene(),
        fallback: () => playDebutResultScene({ fallback: true }),
      });
      return;
    }
    const confined = confineScriptToScenes(written.script, ctx.group, { minutes: ctx.minutes, startId: 'hall_offstage' });
    await playReplyScript(confined.script);
    moveWithinScenes(confined.lastLocationId);
    completeSlot({ label: `初次公演 · ${record.rankLabel}`, locationId: confined.lastLocationId });
    const rewards = formatMilestoneRewards(record);
    debutFlow = null;
    debutCardKey = '';
    app.setChatStatus(`初次公演结束：${record.rankLabel}${rewards ? `（${rewards}）` : ''}。点「道别并回公寓」进入夜晚。`);
  } finally {
    milestoneBusy = false;
    render();
  }
}

/**
 * 这个时段的日程：第 6 日期中考试走常规日程演出；第 10 日初次公演走「舞台后台打气 → 大堂候场室 → 3D Live → 结果发表与感想」。
 */
async function playMilestone({ fallback = false } = {}) {
  const day = slotDayNow();
  const milestone = milestoneAt(state.day, day.slotIndex);
  if (!milestone || day.phase !== 'acting' || day.action !== 'milestone') return;
  if (milestone.id === 'debut') {
    await startDebutBackstage({ fallback });
    return;
  }
  if (milestoneBusy || app.chatState.pending) return;
  milestoneBusy = true;
  hideRetryBar('milestone');
  try {
    const recorded = recordMilestone(state, evaluateMilestone(milestone.id, state, {
      questReady: isFirstLiveReady(state),
      resolvedIssues: resolvedIssueCount(state),
      bondBonus: bondPerkValue(state, 'debut'),
    }));
    state = writeSandboxSave(recorded.state);
    // 期中考试结束，唱歌的心结可以浮现了
    if (milestone.id === 'exam') state = writeSandboxSave(unlockIssuesByEvent(state, 'exam').state);
    const record = recorded.record;
    moveToSpot(milestone.locationId);
    const group = sceneGroupFor(milestone.locationId);
    const minutes = state.time.clockMinutes;
    const startId = getSandboxLocation(state.currentLocationId).id;
    const scenes = sceneChoices(group, { minutes, currentId: startId });
    const fullMemory = (state.dayMemories || [])
      .filter((item) => item?.text)
      .map((item) => `第${item.day}日：${item.text}`)
      .join('；');
    const written = fallback
      ? { ok: true, script: buildMilestoneFallbackScene(milestone.id, record, { idolName: state.idolId, background: state.currentBackground }), raw: '' }
      : await writeOutingScene(buildMilestonePrompt(milestone.id, record, {
        idolName: state.idolId,
        slotLabel: slotAt(day.slotIndex).label,
        background: state.currentBackground,
        scenes,
        memory: fullMemory,
        goal: [
          calendarPromptLine(state, { activeMilestoneId: milestone.id }),
          incidentPromptLine(state),
          bondContextLine(state),
          shopContextLine(state),
          buildIssueStageNote(state),
          growthStageLine(state),
        ].filter(Boolean).join('\n'),
      }), `${milestone.label}…`);
    if (!written.ok) {
      app.setChatStatus(`${milestone.label}的演出没写成：${describeGenerationFailure(written.error)}`, 'error');
      showRetryBar({
        scope: 'milestone',
        message: `${milestone.label}的演出没写成。结果已经定了：${record.rankLabel}。`,
        retry: () => playMilestone(),
        fallback: () => playMilestone({ fallback: true }),
      });
      return;
    }
    const confined = confineScriptToScenes(written.script, group, { minutes, startId });
    await playReplyScript(confined.script);
    moveWithinScenes(confined.lastLocationId);
    completeSlot({ label: `${milestone.label} · ${record.rankLabel}`, locationId: confined.lastLocationId });
    const rewards = formatMilestoneRewards(record);
    app.setChatStatus(`${milestone.label}结束：${record.rankLabel}${rewards ? `（${rewards}）` : ''}。点「回到家教室」进入下一个时段。`);
  } finally {
    milestoneBusy = false;
    render();
  }
}

function commissionSlotOpen() {
  const day = slotDayNow();
  return day.phase === 'acting' && day.action === 'commission';
}

function canCancelSlot(day = slotDayNow()) {
  if (day.phase !== 'acting' || day.visitedLocationId) return false;
  if (day.action === 'milestone') return false;
  if (day.action === 'commission' && (state.commissions?.pending || commissionSceneRequest)) return false;
  return true;
}

function completeSlot({ label = '', locationId = '' } = {}) {
  if (!slotRunActive()) return;
  const day = slotDayNow();
  if (day.phase !== 'acting') return;
  state = writeSandboxSave({ ...state, slotDay: finishSlotAction(day, { label, locationId }) });
  render();
}

async function cancelSlot() {
  if (slotBusy || app.chatState.pending || !canCancelSlot()) return;
  const result = cancelSlotAction(slotDayNow());
  if (!result.ok) return;
  state = writeSandboxSave({ ...state, slotDay: result.slotDay });
  slotBusy = true;
  try {
    if (getSandboxLocation(state.currentLocationId).id !== HUB_LOCATION_ID) await returnToHub();
    else showPanel('home');
  } finally {
    slotBusy = false;
  }
  app.setChatStatus(`换一个${slotAt(state.slotDay.slotIndex).label}的行动吧。`);
  render();
}

/** 结束这个时段：担当自行活动时结算她自己的练习；傍晚先补齐到期课题再道别、回制作人公寓进入夜晚，其余时段回家教室。 */
async function endSlot() {
  if (slotBusy || app.chatState.pending || !slotCanEnd(slotDayNow())) return;
  slotBusy = true;
  try {
    const before = slotDayNow();
    const enteringNight = before.slotIndex + 1 >= NIGHT_INDEX;
    let growthText = '';
    if (enteringNight) {
      const dueIssue = dueFallbackReveal(state, { when: 'night' });
      if (dueIssue) {
        const issueOk = await playIssueReveal(dueIssue, 'night', { onResume: () => endSlot() });
        if (!issueOk) return;
      }
      if (!farewellDone(state, state.day)) {
        const farewellOk = await playFarewell({ onResume: () => endSlot() });
        if (!farewellOk) return;
      }
    }
    let next = { ...state, slotDay: nextSlotDay(before), outing: null };
    if (before.companion === 'solo' && before.slotIndex < NIGHT_INDEX) {
      const spot = soloSpotNow();
      const gain = { ...soloGrowthFor(spot.locationId) };
      const soloBonus = bondPerkValue(state, 'solo');
      if (soloBonus) for (const key of Object.keys(gain)) gain[key] += soloBonus;
      const stats = { ...next.stats };
      for (const [key, value] of Object.entries(gain)) stats[key] = (Number(stats[key]) || 0) + value;
      next = { ...next, stats };
      const gainText = Object.entries(gain).map(([key, value]) => `${key} +${value}`).join('、');
      growthText = `${producedShortLabel()}在${getSandboxLocation(spot.locationId).label}${spot.activity}，${gainText}。`;
    }
    next = { ...next, time: { ...next.time, clockMinutes: slotClockMinutes(next.slotDay) } };
    state = writeSandboxSave(next);
    syncSideStoryClock();
    if (state.slotDay.slotIndex >= NIGHT_INDEX) await returnToNightHome();
    else await returnToHub();
    const slot = slotAt(state.slotDay.slotIndex);
    app.setChatStatus(state.slotDay.slotIndex >= NIGHT_INDEX
      ? `${growthText}回到了制作人的公寓。刷刷小手机、逛逛商店，或者休息进入明天。`
      : `${growthText}${slot.label}开始了。选一个行动。`);
  } finally {
    slotBusy = false;
    render();
  }
}

async function endSlotDay() {
  if (slotBusy || app.chatState.pending || issueSceneBusy || slotDayNow().slotIndex < NIGHT_INDEX) return;
  // 今晚该浮现的课题还没演（比如刷新过页面）：先演，再结束今天。
  const dueIssue = dueFallbackReveal(state, { when: 'night' });
  if (dueIssue) {
    await playIssueReveal(dueIssue, 'night');
    return;
  }
  slotBusy = true;
  try {
    if (nightlyActivityRequest) await nightlyActivityRequest;
    nightlyActivityError = '';
    hideRetryBar('night');
    if (!farewellDone(state, state.day)) {
      const farewellOk = await playFarewell({ onResume: () => endSlotDay() });
      if (!farewellOk) return;
    }
    await beginNextDay(state, 0);
  } finally {
    slotBusy = false;
    render();
  }
}

let slotChooserKey = '';

function slotOptionButton(attributes, title, hint, disabled = false) {
  return `<button type="button" ${attributes}${disabled ? ' disabled' : ''}><strong>${escapeHtml(title)}</strong><small>${escapeHtml(hint)}</small></button>`;
}

/** 3 秒晨间简报：硬目标倒计时与成长线、软目标课题与羁绊进度、今日状况或手机动态。 */
function morningBriefingMarkup() {
  const lines = [];
  const cal = calendarView(state);
  const nextMilestone = cal.milestones.find((item) => !item.record && item.daysLeft >= 0);
  if (nextMilestone) {
    const t = nextMilestone.thresholds;
    const target = cal.gain < t.B
      ? `合格线 +${t.B}`
      : cal.gain < t.A
        ? `良好线 +${t.A}`
        : `出色线 +${t.S}`;
    const when = nextMilestone.daysLeft === 0 ? '就是今天' : `还剩 ${nextMilestone.daysLeft} 天`;
    lines.push(['目标', `${nextMilestone.label}${when} · 能力成长 +${cal.gain} / ${target}`]);
  }
  const board = issueBoard(state);
  const open = board.rows.filter((row) => row.item.status === 'revealed');
  const trust = Math.round(Number(state.stats?.trust) || 0);
  const cap = bondTrustCap(state);
  if (open.length) {
    const current = open.at(-1);
    lines.push(['课题', `「${current.issue.title}」(${current.item.progress}/${current.item.target}) · 好感 ${trust}/${cap}`]);
  } else if (board.hasPack && board.hiddenCount) {
    lines.push(['线索', `还有 ${board.hiddenCount} 个隐藏课题未浮现 · 好感 ${trust}/${cap}`]);
  } else {
    lines.push(['羁绊', `Lv.${bondLevel(state)} · 好感 ${trust}/${cap}`]);
  }
  const condition = conditionView(state);
  const nightObs = morningNightObservation(state);
  const stress = Math.round(Number(state.stats?.stress) || 0);
  const seen = new Set(Array.isArray(state.flags?.sideFeedSeen) ? state.flags.sideFeedSeen : []);
  const unreadSns = snsFeedKeys(state).filter((key) => !seen.has(key)).length;
  if (nightObs && (nightObs.hint || nightObs.effectsText)) {
    const obsText = [nightObs.hint, nightObs.effectsText ? `（${nightObs.effectsText}）` : ''].filter(Boolean).join('');
    lines.push(['气色', obsText]);
  } else if (condition) {
    lines.push(['状况', `${condition.title}：${condition.text}`]);
  } else if (stress >= 30) {
    lines.push(['状态', `${producedShortLabel()}压力偏高（${stress}），适合抽空送礼、探索或打游戏放松`]);
  } else if (unreadSns || state.flags?.lineUnread) {
    lines.push(['手机', '小手机里有未读动态或消息，记得点开看看']);
  } else if (state.day === 1) {
    lines.push(['首日', '下午刚报到，今天先安排 2 个时段，傍晚道别后回公寓刷刷小手机']);
  }
  if (!lines.length) return '';
  return `<ul class="sandbox-morning-brief">${lines.slice(0, 3).map(([tag, body]) => `<li><b>${escapeHtml(tag)}</b><span>${escapeHtml(body)}</span></li>`).join('')}</ul>`;
}

function fillSlotChooser(chooser, day) {
  const name = producedShortLabel();
  let eyebrow = '';
  let title = '';
  let note = '';
  let brief = '';
  let options = '';
  if (!day.companion) {
    eyebrow = `第 ${state.day} 日 · 早上`;
    title = '今天怎么安排？';
    note = `决定今天${name}跟着你，还是按她自己的安排活动。`;
    brief = morningBriefingMarkup();
    options = Object.values(COMPANION_MODES)
      .map((mode) => slotOptionButton(`data-slot-companion="${mode.id}"`, mode.label, mode.hint))
      .join('');
  } else if (day.slotIndex >= NIGHT_INDEX) {
    eyebrow = `第 ${state.day} 日 · 制作人的公寓`;
    title = '夜晚 · 幕后时间';
    const seen = new Set(Array.isArray(state.flags?.sideFeedSeen) ? state.flags.sideFeedSeen : []);
    const hasUnread = snsFeedKeys(state).some((key) => !seen.has(key)) || Boolean(state.flags?.lineUnread);
    const nightMissing = !hasNightActivityForDay(state, state.day);
    if (nightlyActivityRequest) {
      note = `已经和${name}道别回到公寓。正在推演她今晚的动向… 可以先逛逛商店或稍等片刻。`;
    } else if (nightlyActivityError && nightMissing) {
      note = `今晚动向推演失败（${nightlyActivityError}）。可以重新推演，也可以直接用模板或休息进入明天。`;
    } else {
      note = hasUnread
        ? `已经和${name}道别回到公寓。手机亮了一下——初星圈或 LINE 有新动静。`
        : `已经和${name}道别回到公寓。可以刷刷小手机、逛逛初星商店，然后休息进入明天。`;
    }
    const nightSmashRank = smashRankForPoints(state.smash?.points);
    options = (nightlyActivityError && nightMissing
      ? slotOptionButton('data-slot-night="retry"', '重新推演今晚动向', '再次请求 AI 生成她今晚的活动与动态')
      : '')
      + (ownsUnlock(state, 'console')
        ? slotOptionButton('class="is-game" data-slot-night="smash"', '玩初星大乱斗（自由游玩）', `排位赛升段（当前：${nightSmashRank.name}）· 或拉${name}好友对战 · 不消耗时段`)
        : '')
      + slotOptionButton('data-slot-night="phone"', hasUnread ? '打开小手机（有新动态）' : '打开小手机', '查看初星圈动态、LINE 与今日播报')
      + slotOptionButton('data-slot-night="shop"', '逛初星商店（网购）', '为她挑礼物、演出服或公寓小物件')
      + slotOptionButton('data-slot-night="end"', '休息，进入明天', '整理今天的记忆，恢复体力与压力');
  } else {
    const slot = slotAt(day.slotIndex);
    eyebrow = `第 ${state.day} 日 · ${slot.label}`;
    title = '这个时段做什么？';
    if (state.day === 1 && day.slotIndex === 2 && !day.log.length) brief = morningBriefingMarkup();
    if (day.companion === 'solo') {
      const spot = soloSpotNow();
      note = `${name}自行活动：在${getSandboxLocation(spot.locationId).label}，${spot.activity}。`;
    } else {
      note = `${name}和你一起行动。`;
    }
    const milestone = milestoneAt(state.day, day.slotIndex);
    if (milestone) {
      title = `今天${slot.label}是${milestone.label}`;
      note = `育成日历上的日程。${name}会在大堂接受考验，结果按目前的能力成长结算。`;
      options = slotOptionButton('data-slot-action="milestone"', `前往大堂 · ${milestone.label}`, milestone.hint);
    } else {
      options = Object.values(SLOT_ACTIONS).filter((action) => !action.scheduled).map((action) => {
        const availability = slotActionAvailability(day, action.id);
        let hint = availability.ok ? action.hint : availability.reason;
        if (availability.ok && action.id === 'training') {
          const spAttrs = activeSpAttributes();
          if (spAttrs.length) hint = `✦ 本时段触发 ${spAttrs.join(' / ')} SP训练（高收益）· ${action.hint}`;
        }
        return slotOptionButton(`data-slot-action="${action.id}"`, action.label, hint, !availability.ok);
      }).join('');
      const invite = inviteForSlot(state, day.slotIndex);
      if (invite) {
        eyebrow = `第 ${state.day} 日 · ${slot.label} · 邀约`;
        title = invite.title;
        note = `${invite.premise} 接受会用掉这个时段；直接选别的行动就当作没有回应。`;
        options = slotOptionButton('class="is-invite" data-slot-invite="accept"', invite.acceptLabel, invite.effectsText ? `占用这个时段 · ${invite.effectsText}` : '占用这个时段')
          + slotOptionButton('class="is-invite-decline" data-slot-invite="decline"', invite.declineLabel, invite.declineText ? `婉拒：${invite.declineText}` : '照常安排这个时段')
          + options;
      }
      if (consoleGamePlayable()) {
        const trustGain = CONSOLE_GAME.trust?.win || 10;
        const statGain = CONSOLE_GAME.stats?.Vo || 20;
        options += slotOptionButton('class="is-game" data-slot-game="play"', '去公寓打游戏', `和${name}对战一局 · 压力 ${CONSOLE_GAME.stress} · 好感 +${trustGain} · 三维各 +${statGain} · 占用这个时段`);
      }
      const bond = bondPlayable();
      if (bond) {
        const level = bondLevel(state);
        options = slotOptionButton('class="is-bond" data-slot-bond="play"', `羁绊剧情《${bond.title}》`, `羁绊 Lv.${level} → ${level + 1} · 占用这个时段`) + options;
      }
    }
  }
  const key = [eyebrow, title, note, brief, options].join('|');
  if (key === slotChooserKey) return;
  slotChooserKey = key;
  chooser.innerHTML = `
    <header><small>${escapeHtml(eyebrow)}</small><h3>${escapeHtml(title)}</h3><p>${escapeHtml(note)}</p>${brief}</header>
    <div class="sandbox-slot-options">${options}</div>`;
}

function renderSlotUi() {
  const started = slotRunActive();
  const day = slotDayNow();
  const bar = field('sandboxSlotBar');
  if (bar) {
    bar.hidden = !started;
    const pips = started ? slotPips(day).map((pip) => `<span class="sandbox-slot-pip is-${pip.state}">${escapeHtml(pip.label)}</span>`).join('') : '';
    if (bar.innerHTML !== pips) bar.innerHTML = pips;
  }
  if (started) setText('sandboxClock', slotAt(day.slotIndex).label);
  noteSlotCutIn(started, day);
  const busy = Boolean(app.chatState?.pending || slotBusy || sideSceneBusy || commissionSceneRequest || orderBusy || outingBusy || milestoneBusy || issueSceneBusy || farewellBusy || bondBusy || shopBusy);
  const hereId = getSandboxLocation(state.currentLocationId).id;
  const atHub = day.slotIndex >= NIGHT_INDEX
    ? [NIGHT_LOCATION_ID, HUB_LOCATION_ID].includes(hereId)
    : hereId === HUB_LOCATION_ID;
  const homeView = panelKind === 'home' || panelKind === 'chat';
  const chooser = field('sandboxSlotChooser');
  const showChooser = started && !busy && atHub && homeView && day.phase === 'choose';
  if (chooser) {
    chooser.hidden = !showChooser;
    if (showChooser) fillSlotChooser(chooser, day);
  }
  const end = field('sandboxSlotEndBtn');
  if (end) {
    const canEnd = slotCanEnd(day);
    const canCancel = !canEnd && canCancelSlot(day);
    const milestone = day.phase === 'acting' && day.action === 'milestone' ? milestoneAt(state.day, day.slotIndex) : null;
    const resume = Boolean(milestone && !retryBar && !debutFlow);
    end.hidden = !started || busy || !homeView || !(canEnd || canCancel || resume);
    end.dataset.mode = canEnd ? 'end' : resume ? 'milestone' : 'cancel';
    const next = slotAt(Math.min(NIGHT_INDEX, day.slotIndex + 1));
    const enteringNight = canEnd && day.slotIndex === NIGHT_INDEX - 1;
    const title = end.querySelector('strong');
    const hint = end.querySelector('em');
    if (title) title.textContent = enteringNight ? '道别并回公寓' : canEnd ? '回到家教室' : resume ? `开始${milestone.label}` : '换个行动';
    if (hint) hint.textContent = enteringNight ? '今天行动结束 · 进入夜晚' : canEnd ? `接下来是${next.label}` : resume ? '日程还没演完' : '这个时段还没开始';
  }
  renderOutingCard(busy, homeView);
  renderDebutCard(busy, homeView);
  renderMisuzuSkipCard(busy, homeView);
  syncHomeChatLock();
}

function isHomeFreeChatAllowed() {
  if (!state || !produceRunStarted(state)) return false;
  const homeView = panelKind === 'home' || panelKind === 'chat';
  if (!homeView) return false;
  const busy = Boolean(
    app.chatState?.pending
    || app.state?.playing
    || app.resourceLoadingActive
    || slotBusy
    || sideSceneBusy
    || commissionSceneRequest
    || orderBusy
    || outingBusy
    || milestoneBusy
    || issueSceneBusy
    || farewellBusy
    || bondBusy
    || shopBusy,
  );
  if (busy) return false;
  // 休息日（10:00–20:00 每轮对话推进 1 小时）：移动到任意地点都开放自由对话与选项。
  if (restHoursActive()) return true;
  const hereId = getSandboxLocation(state.currentLocationId).id;
  if (hereId !== HUB_LOCATION_ID) return false;
  if (slotRunActive()) {
    const day = slotDayNow();
    if (day.slotIndex >= NIGHT_INDEX || day.phase !== 'choose') return false;
  }
  return idolVisible(state?.idolOrder, state?.currentLocationId);
}

function isOutingChoiceActive() {
  const outing = state?.outing;
  if (!outing || !slotRunActive()) return false;
  const waiting = (outing.stage === 'choice1' || outing.stage === 'choice2') && outing.options.length === 3;
  const here = sameSceneGroup(state.currentLocationId, outing.locationId);
  const homeView = panelKind === 'home' || panelKind === 'chat';
  if (!waiting || !here || !homeView) return false;
  const busy = Boolean(
    app.chatState?.pending
    || app.state?.playing
    || app.resourceLoadingActive
    || slotBusy
    || sideSceneBusy
    || commissionSceneRequest
    || orderBusy
    || outingBusy
    || milestoneBusy
    || issueSceneBusy
    || farewellBusy
    || bondBusy
    || shopBusy,
  );
  return !busy;
}

function syncHomeChatLock() {
  const input = field('chatInput');
  const sendBtn = field('sendChatBtn');
  const suggestBtn = field('sandboxSuggestBtn');
  const suggestPanel = field('sandboxSuggestPanel');
  const allowed = isHomeFreeChatAllowed();
  const outingChoiceActive = isOutingChoiceActive();
  const inputAllowed = allowed || outingChoiceActive;
  const hasCommissionChoices = Boolean(
    state?.commissions?.pending
    && Array.isArray(state.commissions.pending.options)
    && state.commissions.pending.options.length > 0
    && !commissionSceneRequest,
  );
  const suggestAllowed = allowed || hasCommissionChoices;
  if (input) {
    input.disabled = !inputAllowed;
    if (outingChoiceActive) {
      input.placeholder = '也可以直接写下你的自定义行动，按发送推进剧情…';
      input.setAttribute('aria-label', '自定义选项行动');
    } else if (allowed) {
      if (restHoursActive()) {
        const idolHere = idolVisible(state?.idolOrder, state?.currentLocationId);
        input.placeholder = idolHere
          ? `休息日 · 和${state?.idolId || '担当'}说点什么（每轮推进 1 小时）`
          : '休息日 · 写下你想做的事（每轮推进 1 小时）';
        input.setAttribute('aria-label', '休息日自由对话');
      } else {
        input.placeholder = `和${state?.idolId || '担当'}聊聊天（不计入楼层）`;
        input.setAttribute('aria-label', '在主页和担当闲聊');
      }
    } else {
      input.placeholder = app.chatState?.pending
        ? `${producedShortLabel()}正在回复…`
        : hasCommissionChoices
          ? '请点击右侧「选项」选择本次委托的现场处理'
          : '仅在主页未选择行动时可和担当闲聊';
      input.setAttribute('aria-label', '输入框已锁定');
    }
  }
  if (sendBtn) sendBtn.disabled = !inputAllowed;
  if (suggestBtn) suggestBtn.disabled = !suggestAllowed;
  if (!suggestAllowed && suggestPanel && !suggestPanel.hidden) {
    suggestPanel.hidden = true;
    suggestBtn?.setAttribute('aria-expanded', 'false');
  }
}

function slotNavMessage(day) {
  if (!day.companion) return '先决定今天和担当一起行动，还是让她自行活动。';
  if (day.slotIndex >= NIGHT_INDEX) return '夜晚不再行动。可以看看小手机，然后结束今天。';
  if (day.phase === 'done' || day.visitedLocationId) return '这个时段的安排做完了。点「回到家教室」进入下一个时段。';
  return `这个时段已经选了「${SLOT_ACTIONS[day.action]?.label || '行动'}」。想换的话点「换个行动」。`;
}

/** 底栏和顶栏入口：外出就是自由探索，训练就是训练。 */
function openPanelFromNav(kind) {
  if (slotRunActive()) {
    const day = slotDayNow();
    if (kind === 'plan') {
      showPanel('journal');
      return;
    }
    if (kind === 'map' || kind === 'actions') {
      const action = kind === 'map' ? 'explore' : 'training';
      if (day.phase === 'choose') {
        void startSlot(action);
        return;
      }
      if (day.phase === 'acting' && day.action === action && !day.visitedLocationId) {
        showPanel(kind);
        return;
      }
      app.setChatStatus(slotNavMessage(day), 'error');
      return;
    }
  }
  showPanel(kind);
}

// ---------- 外出事件 ----------
// 自由探索到一个地方 = 一个外出事件：开头、两次选择、结局。碰上支线时写成支线。

let outingBusy = false;
let outingUseFallback = false;

function takeOutingFallback() {
  const use = outingUseFallback;
  outingUseFallback = false;
  return use;
}

// ---- 生成失败后的重试条：闲聊和外出剧情共用 ----
let retryBar = null;
let chatAutoRetries = 0;

function showRetryBar(next) {
  retryBar = { locationId: state.currentLocationId, ...next };
  renderRetryBar();
}

function hideRetryBar(scope) {
  if (!retryBar || (scope && retryBar.scope !== scope)) return;
  retryBar = null;
  renderRetryBar();
}

function renderRetryBar() {
  const bar = field('sandboxRetryBar');
  if (!bar) return;
  if (retryBar && !sameSceneGroup(state.currentLocationId, retryBar.locationId)) retryBar = null;
  const busy = Boolean(
    app.chatState?.pending || outingBusy || commissionSceneRequest || nightlyActivityRequest
    || issueSceneBusy || farewellBusy || bondBusy || shopBusy || sideSceneBusy || orderBusy
    || milestoneBusy || slotBusy || eventOpeningRequest || misuzuEventBusy,
  );
  bar.hidden = !retryBar || busy;
  if (!retryBar) return;
  const textNode = bar.querySelector('[data-retry-text]');
  if (textNode && textNode.textContent !== retryBar.message) textNode.textContent = retryBar.message;
  const fallback = bar.querySelector('[data-retry-fallback]');
  if (fallback) fallback.hidden = typeof retryBar.fallback !== 'function';
}

app.onChatSending = ({ retry }) => {
  if (!retry) chatAutoRetries = 0;
  hideRetryBar('chat');
};
app.onChatFailed = ({ text, error }) => {
  if (!text) return;
  if (shouldAutoRetry(error, chatAutoRetries)) {
    chatAutoRetries += 1;
    app.setChatStatus(`这轮回复没生成好（${describeGenerationFailure(error)}），自动重试一次…`, 'busy');
    setTimeout(() => void app.sendChatMessage(text, { retry: true }), 0);
    return;
  }
  const message = `这轮回复没生成：${describeGenerationFailure(error)}`;
  app.setChatStatus(message, 'error');
  showRetryBar({ scope: 'chat', message, retry: () => app.sendChatMessage(text, { retry: true }) });
};

field('sandboxRetryBar')?.addEventListener('click', (event) => {
  const button = event.target.closest('[data-retry-run], [data-retry-fallback]');
  if (!button || !retryBar) return;
  const action = button.matches('[data-retry-fallback]') ? retryBar.fallback : retryBar.retry;
  retryBar = null;
  renderRetryBar();
  if (typeof action === 'function') void action();
});
const OUTING_SYSTEM = '你在写初星学园沙盒的外出事件。担当偶像是 {{idol}}。人物要点：{{core}}。严格按用户消息里的要求输出 Beat 和选项。';

/** 场景组里每个场景有谁（不含担当）。先看子场景再看入口，入口的名单会把整组的人都算进去。 */
function sceneGroupPeople(group) {
  const rows = [];
  const seen = new Set([state.idolId]);
  for (const scene of [...group.scenes].reverse()) {
    for (const person of sandboxPeopleHere({ ...state, currentLocationId: scene.locationId })) {
      if (person.isProducedIdol || seen.has(person.name)) continue;
      seen.add(person.name);
      rows.push({ ...person, sceneLabel: scene.label });
    }
  }
  return rows.reverse();
}

function outingContext(outing) {
  const group = sceneGroupFor(outing.locationId);
  const here = getSandboxLocation(state.currentLocationId).id;
  const scenes = group.scenes.length > 1
    ? sceneChoices(group, { minutes: state.time.clockMinutes, currentId: here })
    : [];
  const whereabouts = scenes.length
    ? describeWhereabouts(sceneGroupPeople(group).filter((row) => outing.people.includes(row.name)))
    : '';
  return {
    background: state.currentBackground,
    slotLabel: slotAt(outing.slotIndex).label,
    memory: recentDayMemoriesText(7),
    scenes,
    whereabouts,
    goal: [
      calendarPromptLine(state),
      incidentPromptLine(state),
      buildIssuePrompt(state, { present: idolVisible(state.idolOrder, state.currentLocationId) }),
      incidentAttachLine(attachedIncidentFor(state, { slotIndex: outing.slotIndex, action: 'explore' })),
    ].filter(Boolean).join('\n'),
  };
}

/** 在场景组里换一个场景：只换地点和背景，不算新的外出。 */
function moveWithinScenes(locationId, { showStage = false } = {}) {
  const location = getSandboxLocation(locationId);
  if (location.id === getSandboxLocation(state.currentLocationId).id) return;
  state = writeSandboxSave({
    ...state,
    currentLocationId: location.id,
    currentBackground: sandboxLocationBackground(location, state.time?.clockMinutes),
  });
  syncInlineChat();
  render();
  if (showStage) {
    const scene = escapeHtml(state.currentBackground);
    app.elements.script.value = `<beat speaker="旁白" cue="idle" face="neutral" look="camera" position="center" background="${scene}" shot="medium"><display lang="zh">来到了${escapeHtml(location.label)}。</display></beat>`;
    app.compile();
  }
}

/** 外出进行中，玩家自己点了同组的另一个场景。 */
function switchOutingScene(locationId) {
  if (outingBusy || app.chatState.pending || app.state?.playing) {
    app.setChatStatus('等这段剧情演完再换场景。', 'error');
    showPanel('home');
    return false;
  }
  const location = getSandboxLocation(locationId);
  moveWithinScenes(location.id, { showStage: true });
  showPanel('home');
  app.setChatStatus(`来到了${location.label}，接下来的剧情从这里继续。`);
  return true;
}

/** 外出进行中、所在场景组有好几个场景时，可以手动换场景。 */
function outingSceneSwitchOpen(locationId = state.currentLocationId) {
  const outing = state.outing;
  if (!outing || outing.stage === 'done' || !slotRunActive()) return false;
  return sameSceneGroup(outing.locationId, locationId) && sceneGroupFor(locationId).scenes.length > 1;
}

/** 把 AI 写的场景限制在场景组里，返回 { script, lastLocationId }。 */
function confineOutingScript(outing, script) {
  return confineScriptToScenes(script, sceneGroupFor(outing.locationId), {
    minutes: state.time.clockMinutes,
    startId: getSandboxLocation(state.currentLocationId).id,
  });
}

function outingSummaryOf(script) {
  const parsed = normalizeChatReply(script, { preserveBackground: true, preserveStaging: true });
  return parsed.ok ? summarizeBeats(parsed.beats) : '';
}

/**
 * 让 AI 写一段外出剧情，返回 { ok, script, raw } 或 { ok: false, error }。
 * 偶发失败（空回复、格式不对、截断、网络）自动重写一次；需要选项却没给时也重写一次，
 * 第二次还是没有选项就用第一次的剧情配模板选项。
 */
async function writeOutingScene(prompt, statusText, { needsChoice = false } = {}) {
  let lastError = null;
  let withoutChoice = null;
  app.chatState.pending = true;
  app.setChatControlsDisabled(true);
  app.setChatStatus(statusText, 'busy');
  try {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const payload = await bridge.send(prompt, {
          useHistory: false,
          characterName: state.idolId,
          systemPrompt: OUTING_SYSTEM,
          normalizeOptions: { preserveBackground: true, preserveStaging: true },
          timeoutMs: 0,
        });
        const raw = payload?.rawText || payload?.text || '';
        const normalized = normalizeChatReply(raw, { preserveBackground: true, preserveStaging: true });
        if (!normalized.ok) throw new Error(normalized.error || '外出剧情缺少完整的 Beat。');
        const result = { ok: true, script: normalized.script, raw };
        if (needsChoice && !parseOutingChoices(raw).length && attempt === 0) {
          withoutChoice = result;
          app.setChatStatus(`${statusText}（回复里没有三个选项，重写一次）`, 'busy');
          continue;
        }
        app.setChatStatus('');
        return result;
      } catch (error) {
        lastError = error;
        console.info('[sandbox] 外出剧情没写成', error);
        if (withoutChoice) break;
        if (!shouldAutoRetry(error, attempt)) break;
        app.setChatStatus(`${statusText}（没写成，自动重试一次）`, 'busy');
      }
    }
  } finally {
    app.chatState.pending = false;
    app.setChatControlsDisabled(false);
  }
  if (withoutChoice) {
    app.setChatStatus('');
    return withoutChoice;
  }
  return { ok: false, error: lastError || new Error('外出剧情没写成') };
}

/** 外出剧情最终没写成：给「重新生成」和「用简短版继续」两个按钮。 */
function reportOutingFailure(outing, error) {
  const message = `这段剧情没写成：${describeGenerationFailure(error)}`;
  app.setChatStatus(message, 'error');
  showRetryBar({
    scope: 'outing',
    message,
    retry: () => continueOuting(),
    fallback: () => {
      outingUseFallback = true;
      return continueOuting();
    },
    locationId: outing.locationId,
  });
}

/** 到了一个地方：有支线就开支线外出，没有就是普通外出。同一时段回到同一处时接着上次。 */
async function startOuting(location) {
  const day = slotDayNow();
  const existing = state.outing;
  if (existing && existing.slotIndex === day.slotIndex && sameSceneGroup(existing.locationId, location.id)) {
    await continueOuting();
    return;
  }
  const group = sceneGroupFor(location.id);
  const producedPresent = idolVisible(state.idolOrder, location.id);
  let people = sceneGroupPeople(group).map((person) => person.name);
  let mode = 'daily';
  let sideStoryId = '';
  let title = group.label;
  let premise = '';
  const side = sideStoryHere();
  if (side?.phase === 'trigger') {
    // 支线发生在组里的另一个场景：直接走过去，从那里开场。
    if (side.locationId && side.locationId !== location.id) moveWithinScenes(side.locationId);
    const triggered = triggerSideStory(state.sideStories, side.story.id, { day: state.day, minutes: state.time.clockMinutes, inventory: state.inventory });
    if (triggered.ok) {
      state = writeSandboxSave({ ...state, sideStories: triggered.board, inventory: triggered.inventory });
      mode = 'side';
      sideStoryId = side.story.id;
      title = side.story.title;
      premise = side.story.premise;
      people = [...side.story.cast, ...people];
    }
  }
  if (mode === 'daily') {
    // 普通外出：看看这次会不会碰上什么事。碰上了就由前端结算，AI 把它写进外出剧情。
    const rolled = rollAttachIncident(state, {
      action: 'explore',
      locationId: location.id,
      slotIndex: day.slotIndex,
      present: producedPresent,
      others: people.filter((name) => name !== state.idolId),
      roster: STORY_IDOLS,
    });
    if (rolled.incident) {
      state = writeSandboxSave(rolled.state);
      noteIssueEvents({ progressed: rolled.issueResult?.progressed || [] });
      if (rolled.incident.actorId) people.unshift(rolled.incident.actorId);
    }
  }
  if (producedPresent) people.unshift(state.idolId);
  people = [...new Set(people)].slice(0, 4);
  const outing = createOuting({
    day: state.day,
    slotIndex: day.slotIndex,
    locationId: location.id,
    placeLabel: group.label,
    mode,
    sideStoryId,
    title,
    premise,
    people,
    producedIdolId: state.idolId,
    producedPresent,
  });
  state = writeSandboxSave({ ...state, outing });
  await continueOuting();
}

/** 按当前阶段往下走：要写剧情就写，等选择就把选项卡片亮出来。 */
async function continueOuting() {
  const outing = state.outing;
  if (!outing || outingBusy) return;
  hideRetryBar('outing');
  if (outing.stage === 'choice1' || outing.stage === 'choice2' || outing.stage === 'done') {
    render();
    return;
  }
  outingBusy = true;
  try {
    if (outing.stage === 'ending') await playOutingEnding();
    else await playOutingScene(outing.stage === 'opening' ? 'opening' : 'turn');
  } finally {
    outingBusy = false;
    render();
  }
}

async function playOutingScene(kind) {
  const outing = state.outing;
  const context = outingContext(outing);
  let references = [];
  if (kind === 'opening' && outing.mode === 'side') {
    try {
      references = await loadCsprtReferences({ idolName: outing.people.find((name) => name !== state.idolId) || outing.people[0], day: state.day, recentIds: [], count: 1 });
    } catch (error) {
      references = [];
    }
  }
  const prompt = kind === 'opening'
    ? buildOutingOpeningPrompt(outing, { ...context, references })
    : buildOutingTurnPrompt(outing, context);
  const label = outing.mode === 'side' ? `「${outing.title}」` : `${outing.placeLabel}`;
  const result = takeOutingFallback()
    ? { ok: true, script: buildOutingFallbackScene(outing, { background: context.background, stage: kind }), raw: '' }
    : await writeOutingScene(prompt, kind === 'opening' ? `${label}…` : `${label}接下来…`, { needsChoice: true });
  if (!state.outing || state.outing.locationId !== outing.locationId) return;
  if (!result.ok) {
    reportOutingFailure(outing, result.error);
    return;
  }
  const { raw } = result;
  const confined = confineOutingScript(outing, result.script);
  const script = confined.script;
  state = writeSandboxSave({
    ...state,
    outing: recordOutingScene(state.outing, { summary: outingSummaryOf(script), options: parseOutingChoices(raw) }),
  });
  render();
  await playReplyScript(script);
  if (state.outing?.locationId === outing.locationId) moveWithinScenes(confined.lastLocationId);
}

/** 玩家选了一项（或通过下方输入框自定义行动）。第二次选择后马上结算奖励，再让 AI 写结局。 */
async function chooseOutingOption(choiceOrIndex) {
  if (outingBusy || app.chatState.pending) return;
  const result = typeof choiceOrIndex === 'string'
    ? pickOutingCustomChoice(state.outing, choiceOrIndex)
    : pickOutingChoice(state.outing, choiceOrIndex);
  if (!result.ok) return;
  let next = { ...state, outing: result.outing };
  if (result.next === 'ending') {
    const reward = computeOutingRewards(result.outing);
    const conditionTrust = conditionOutingTrust(state);
    if (conditionTrust && result.outing.producedPresent) reward.bond[state.idolId] = (reward.bond[state.idolId] || 0) + conditionTrust;
    let shown = reward;
    const story = result.outing.mode === 'side'
      ? (next.sideStories?.items || []).find((item) => item.id === result.outing.sideStoryId)
      : null;
    if (story) {
      const companion = result.outing.producedPresent ? sideStoryCompanionBonus(story) : null;
      const settled = settleSideStory(next, story.id, {
        minutes: next.time.clockMinutes,
        outcome: result.outing.picks.map((pick) => pick.text).join(' → '),
        extraRewards: combineRewards({ produced: reward.produced, bond: reward.bond, coins: reward.coins, fame: reward.fame }, companion),
      });
      if (settled.ok) {
        next = settled.state;
        shown = { ...settled.rewards, stress: reward.stress };
      }
      next = applyOutingRewards(next, reward, { includeSideParts: !settled.ok });
    } else {
      next = applyOutingRewards(next, reward);
    }
    next = { ...next, outing: { ...next.outing, rewards: shown } };
  }
  state = writeSandboxSave(next);
  await continueOuting();
}

async function playOutingEnding() {
  const outing = state.outing;
  const context = outingContext(outing);
  const tones = outing.picks.map((pick) => OUTING_TONES.find((tone) => tone.id === pick.tone)?.label).filter(Boolean).join('、');
  const prompt = buildOutingEndingPrompt(outing, { ...context, resultText: `制作人两次的做法是：${tones}。` });
  const label = outing.mode === 'side' ? `「${outing.title}」` : outing.placeLabel;
  const result = takeOutingFallback()
    ? { ok: true, script: buildOutingFallbackScene(outing, { background: context.background, stage: 'ending' }), raw: '' }
    : await writeOutingScene(prompt, `${label}的结局…`);
  if (!state.outing || state.outing.locationId !== outing.locationId) return;
  if (!result.ok) {
    reportOutingFailure(outing, result.error);
    return;
  }
  const { raw } = result;
  const confined = confineOutingScript(outing, result.script);
  const script = confined.script;
  const summary = parseOutingSummary(raw) || `${outing.placeLabel}：${outing.picks.map((pick) => pick.text).join(' → ')}`;
  const timeline = [...(state.dailyTimeline || []), {
    day: state.day,
    start: state.time.clockMinutes,
    duration: 15,
    end: state.time.clockMinutes + 15,
    kind: 'outing',
    label: summary,
    idolId: state.idolId,
    locationId: outing.locationId,
    commissionId: '',
    costs: {},
    rewards: {},
  }];
  state = writeSandboxSave({ ...state, dailyTimeline: timeline, outing: { ...state.outing, stage: 'done', summary } });
  completeSlot({ label: outing.mode === 'side' ? `支线：${outing.title}` : summary, locationId: outing.locationId });
  const rewardText = formatOutingReward(state.outing.rewards, state.idolId);
  const met = attachedIncidentFor(state, { slotIndex: outing.slotIndex, action: 'explore' });
  const metText = met ? ` · 碰上了「${met.title}」${met.effectsText ? `（${met.effectsText}）` : ''}` : '';
  const status = `${outing.mode === 'side' ? `「${outing.title}」` : summary}${rewardText ? ` · ${rewardText}` : ''}${metText}`;
  app.setChatStatus(status, 'busy');
  await playReplyScript(script);
  moveWithinScenes(confined.lastLocationId);
  app.setChatStatus(`${status}。点「回到家教室」进入下一个时段。`);
}

let outingCardKey = '';

function renderOutingCard(busy, homeView) {
  const card = field('sandboxOutingCard');
  if (!card) return;
  const outing = state.outing;
  const waiting = outing && (outing.stage === 'choice1' || outing.stage === 'choice2') && outing.options.length === 3;
  const here = outing && sameSceneGroup(state.currentLocationId, outing.locationId);
  const visible = Boolean(slotRunActive() && waiting && here && !busy && !outingBusy && homeView);
  card.hidden = !visible;
  if (!visible) return;
  const step = outing.stage === 'choice1' ? '第一次选择' : '第二次选择';
  const eyebrow = `${slotAt(outing.slotIndex).label} · ${outing.placeLabel} · ${step}`;
  const met = outing.mode === 'side' ? null : attachedIncidentFor(state, { slotIndex: outing.slotIndex, action: 'explore' });
  const title = outing.mode === 'side' ? `支线 · ${outing.title}` : met ? `碰上了：${met.title}` : '接下来怎么做？';
  const buttons = outing.options.map((option, index) => {
    const tone = OUTING_TONES[index];
    return `<button type="button" data-outing-choice="${index}"><strong>${escapeHtml(option)}</strong><small><span class="sandbox-outing-tone is-${tone.id}">${tone.label}</span>${escapeHtml(tone.hint)}</small></button>`;
  }).join('');
  const key = [eyebrow, title, buttons].join('|');
  if (key === outingCardKey) return;
  outingCardKey = key;
  card.innerHTML = `<header><small>${escapeHtml(eyebrow)}</small><h3>${escapeHtml(title)}</h3></header><div class="sandbox-slot-options">${buttons}</div><p class="sandbox-outing-custom-hint" style="margin:6px 2px 0;font-size:12px;color:rgba(74,56,42,.74);">也可以直接在下方输入框写下自定义行动并发送</p>`;
}

let dayMemoryRequest = null;

/** 休息日开始时的一句提示。 */
function restDayNote(day) {
  if (!isRestDay(day)) return '';
  return `今天是休息日：10:00 到 20:00，每轮对话就是一个小时，一共 10 轮。可以在地图上换地方，和${producedShortLabel()}一起休养、约会；20:00 以后点左边的提示道别、结束这一天。`;
}

async function beginNextDay(endingState, extraMinutes = 0) {
  const endingDay = endingState?.day || state.day;
  const entries = Array.isArray(endingState?.dailyTimeline) ? endingState.dailyTimeline : [];
  const questReady = applyQuestEffects(endingState, {
    type: 'day_settled',
    growthActions: entries.filter((entry) => entry.kind === 'lesson' || entry.kind === 'training').length,
    commissionCount: entries.filter((entry) => entry.kind === 'commission').length,
  });
  const growthToday = entries.filter((entry) => entry.kind === 'lesson' || entry.kind === 'training').length;
  const rested = growthToday === 0 ? applyIssueSignal(questReady, 'rest', { day: endingDay }).state : questReady;
  const result = settleSandboxDay(closeCalendarDay(rested, endingDay), { extraMinutes, staminaRecovery: 20 + bondPerkValue(endingState, 'rest') });
  const overnight = applyNightActivityToMorning(result.state, endingDay);
  const fallback = result.journal?.line || `第 ${endingDay} 日结束了。`;
  const sideClosed = closeSideStoryDay(endingState, overnight.state.day);
  const closedEvent = closeDailyEvent(endingState?.dailyEvent, {
    reason: endingState?.dailyEvent?.record?.introduced ? 'carried_over' : 'missed',
  });
  state = writeSandboxSave({
    ...overnight.state,
    dayMemories: withDayMemory(overnight.state.dayMemories, endingDay, fallback),
    storyLog: appendStoryLog(overnight.state.storyLog, endingState?.storyGuide),
    storyGuide: emptyStoryGuide(overnight.state.day),
    dailyEvent: emptyDailyEvent(overnight.state.day),
    commissions: emptyCommissionBoard(overnight.state.day),
    eventArchive: appendEventArchive(overnight.state.eventArchive, closedEvent),
    sideStories: sideClosed.sideStories,
    sideStoryArchive: sideClosed.sideStoryArchive,
    inventory: sideClosed.inventory,
  });
  const needMissedFarewell = !farewellDone(endingState, endingDay);
  const fallbackFarewell = needMissedFarewell ? farewellFallback(endingState, endingDay).zh : '';
  if (needMissedFarewell) state = writeSandboxSave(markFarewell(state, endingDay));
  state = writeSandboxSave(markGreetingPending(restDayMorning(state), state.day));
  greetingRequest = null;
  greetingWaitsForMemory = state.day;
  localBridge.restore(state.chatHistory);
  closePassDialog();
  render();
  playDayFlip(endingDay);
  void returnToHub();
  const endedAtMidnight = Number(endingState?.time?.clockMinutes) >= Number(endingState?.time?.endMinutes);
  app.setChatStatus(endedAtMidnight
    ? `第 ${endingDay} 日到 24:00 了，正在一次性整理昨日记忆与今日规划…`
    : `第 ${endingDay} 日结束了，正在一次性整理昨日记忆与今日规划…`);
  if (dayMemoryRequest) return result;
  const guideDay = state.day;
  const fame = Number(state.wallet?.fame) || 0;
  const idolName = state.idolId;
  const runCrossDayBundle = (isManualRetry = false) => {
    hideRetryBar('cross_day');
    setSideStoryStatus(guideDay, { state: 'waiting' });
    const bundlePrompt = buildDailyBundlePrompt({
      state,
      endingState,
      includeMemory: true,
      includeMissedFarewell: needMissedFarewell && !isManualRetry,
      includeStories: true,
      includeCommissions: true,
      restDayLine: restDayPromptLine(state),
    });
    dayMemoryRequest = (async () => {
      let bundle = null;
      let lastError = null;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const raw = await requestSandboxCompletion(bundlePrompt, {
            label: '跨日规划',
            system: '你是初星学园沙盒的跨日汇总与规划器。严格按要求只输出一个 JSON 对象，不要解释。',
            maxTokens: 3200,
          });
          const parsed = parseDailyBundle(raw, {
            day: guideDay,
            now: state.time.clockMinutes,
            producedIdolId: idolName,
            fame,
            includeMemory: true,
            includeMissedFarewell: needMissedFarewell && !isManualRetry,
            includeStories: true,
            includeCommissions: true,
            fallbackMemory: fallback,
            fallbackFarewell,
          });
          if (!parsed.ok) throw new Error('跨日规划回复不是有效的 JSON 格式。');
          bundle = parsed;
          break;
        } catch (error) {
          lastError = error;
          if (attempt === 0 && (shouldAutoRetry(error, attempt) || /JSON/i.test(String(error?.message || '')))) {
            app.setChatStatus('跨日规划没写成，自动重试一次…', 'busy');
            continue;
          }
          throw error;
        }
      }
      if (!bundle) throw lastError || new Error('跨日规划没有返回内容');
      const memory = bundle.memory || fallback;
      const guide = bundle.storyGuide || emptyStoryGuide(guideDay);
      const board = bundle.sideStories || planSideStoryBoard(guide, { day: guideDay, now: state.time.clockMinutes, producedIdolId: idolName });
      const commissions = bundle.commissions || commissionBoardFromPool({ day: guideDay, idolName, fame });
      let nextState = {
        ...state,
        dayMemories: withDayMemory(state.dayMemories, endingDay, memory),
        storyGuide: guide,
        sideStories: board,
        commissions,
        flags: { ...state.flags, sideStoryPlannedDay: guideDay },
      };
      if (needMissedFarewell && !isManualRetry) {
        const msg = bundle.missedFarewell || fallbackFarewell;
        nextState = markFarewell(nextState, endingDay, msg);
        state = writeSandboxSave(nextState);
        pushLineMessage(msg);
      } else {
        state = writeSandboxSave(nextState);
      }
      if (board.items.length) {
        setSideStoryStatus(guideDay, { state: 'ready', count: board.items.length, clues: bundle.cluesApplied ? 'ai' : 'template' });
      } else if (!guide.stories.length) {
        setSideStoryStatus(guideDay, { state: 'failed', message: '故事指导这次没有写成' });
      } else {
        setSideStoryStatus(guideDay, { state: 'empty', message: '故事指导里的小事都已经过了时段，或者都和担当有关' });
      }
      render();
      app.setChatStatus(`第 ${endingDay} 日的记忆已记下。第 ${guideDay} 日安排了 ${guide.stories.length} 件偶像之间的故事。${restDayNote(guideDay)}`);
    })().catch((error) => {
      const errText = describeGenerationFailure(error) || String(error?.message || error);
      let nextState = {
        ...state,
        dayMemories: withDayMemory(state.dayMemories, endingDay, fallback),
        storyGuide: emptyStoryGuide(guideDay),
        commissions: commissionBoardFromPool({ day: guideDay, idolName, fame }),
        flags: { ...state.flags, sideStoryPlannedDay: guideDay },
      };
      if (needMissedFarewell && !isManualRetry) {
        nextState = markFarewell(nextState, endingDay, fallbackFarewell);
        state = writeSandboxSave(nextState);
        pushLineMessage(fallbackFarewell);
      } else {
        state = writeSandboxSave(nextState);
      }
      setSideStoryStatus(guideDay, { state: 'failed', message: errText });
      render();
      const message = `跨日规划没写成：${errText}`;
      app.setChatStatus(`已经进入第 ${state.day} 日。${message}${restDayNote(state.day) ? ` ${restDayNote(state.day)}` : ''}`, 'error');
      showRetryBar({
        scope: 'cross_day',
        message,
        retry: () => { void runCrossDayBundle(true); },
        locationId: state.currentLocationId,
      });
    }).finally(() => {
      dayMemoryRequest = null;
      greetingWaitsForMemory = 0;
      // 跨日汇总落盘后再串行触发早安问候，绝不和后台请求同时发送。
      if (!isManualRetry) {
        prepareGreeting();
        void ensureDailyEvent();
      }
    });
    return dayMemoryRequest;
  };
  runCrossDayBundle(false);
  return result;
}

function openPassDialog() {
  if (getSandboxLocation(state.currentLocationId).id !== 'outing_producer_home') return;
  const dialog = field('sandboxPassDialog');
  if (!dialog) return;
  const input = field('sandboxPassInput');
  if (input) input.value = '';
  setText('sandboxPassNow', `现在是${formatTimeLabel(state.time.clockMinutes)}。推进到 24:00 会进入第二天，记下这一天的记忆，并写好下一天的故事指导。`);
  setText('sandboxPassStatus', '');
  dialog.hidden = false;
  input?.focus();
}

function passAdvanceMessage(reason) {
  if (reason === 'empty') return '写下要推进的分钟，或今天的钟点。';
  if (reason === 'past') return '这个时间已经过了。';
  if (reason === 'after_end' || reason === 'day_end') return '一天在 24:00 结束。写 24:00、明天，或足够的分钟数就会进入第二天。';
  return '请写成分钟数，或 18:00 这样的钟点。';
}

function confirmPassTime() {
  if (getSandboxLocation(state.currentLocationId).id !== 'outing_producer_home') {
    closePassDialog();
    return;
  }
  const parsed = parseSandboxAdvance(field('sandboxPassInput')?.value, state.time.clockMinutes, state.time.endMinutes);
  if (!parsed.ok) {
    setText('sandboxPassStatus', passAdvanceMessage(parsed.reason));
    return;
  }
  const before = state.time.clockMinutes;
  const result = advanceSandboxMinutes(state, parsed.minutes);
  if (!result.applied && !result.rolled) {
    setText('sandboxPassStatus', '请写要推进的时间。');
    return;
  }
  if (result.rolled) {
    closePassDialog();
    void beginNextDay(result.state, result.overflow || 0);
    return;
  }
  state = writeSandboxSave(result.state);
  render();
  const arrived = formatTimeLabel(state.time.clockMinutes);
  const status = parsed.capped
    ? `时间从 ${formatTimeLabel(before)} 推进到 ${arrived}。一次最多进入第二天。`
    : `时间从 ${formatTimeLabel(before)} 推进到 ${arrived}。`;
  closePassDialog();
  app.setChatStatus(status);
}

const BUMP_FIELDS = new Set(['sandboxDay', 'sandboxActivity', 'sandboxCoins', 'sandboxAffinity', 'sandboxStress']);

function setText(id, value) {
  const element = field(id);
  if (!element) return;
  const next = String(value);
  const changed = element.textContent !== next;
  element.textContent = next;
  // 顶栏数字变化时跳一下；第一次填值不跳。
  if (changed && BUMP_FIELDS.has(id) && element.dataset.filled) {
    element.classList.remove('gk-bump');
    void element.offsetWidth;
    element.classList.add('gk-bump');
  }
  element.dataset.filled = '1';
}

// ---------- 时段 / 日期切换的横幅 ----------
const SLOT_CUT_IN_EN = { 上午: 'MORNING', 午休: 'LUNCH BREAK', 放学后: 'AFTER SCHOOL', 傍晚: 'EVENING', 夜晚: 'NIGHT' };
let cutInKey = '';
let cutInTimer = 0;

function playCutIn(title, subtitle) {
  const cutIn = field('sandboxCutIn');
  if (!cutIn) return;
  cutIn.querySelector('strong').textContent = title;
  cutIn.querySelector('small').textContent = subtitle;
  cutIn.hidden = true;
  void cutIn.offsetWidth;
  cutIn.hidden = false;
  clearTimeout(cutInTimer);
  cutInTimer = setTimeout(() => { cutIn.hidden = true; }, 1900);
}

function noteSlotCutIn(started, day) {
  const slot = started ? slotAt(day.slotIndex) : null;
  const key = started ? `${state.day}|${day.slotIndex}` : '';
  const previous = cutInKey;
  cutInKey = key;
  // 刚打开页面时只记下当前时段，不放横幅。
  if (!key || !previous || previous === key) return;
  // 换日由日历翻页转场（playDayFlip）负责，这里只放同一天里的时段横幅。
  const newDay = previous.split('|')[0] !== String(state.day);
  if (!newDay) playCutIn(slot.label, SLOT_CUT_IN_EN[slot.label] || 'NEXT');
}

// ---------- 换日转场：撕页日历 ----------
let dayFlip = null;

/** 从 fromDay 那一页翻到今天。纯视觉，不等它放完；点一下可以跳过，连续换日会接着翻。 */
function playDayFlip(fromDay) {
  if (!produceRunStarted(state)) return;
  const toDay = Number(state.day);
  if (!Number.isFinite(Number(fromDay)) || Number(fromDay) === toDay) return;
  if (!dayFlip) {
    const host = field('sandboxCutIn')?.parentElement;
    if (!host) return;
    dayFlip = createDayFlip(host);
  }
  const fromPage = dayFlipPage(state, fromDay, { condition: conditionOnDay(state, fromDay) });
  const toPage = dayFlipPage(state, toDay, { condition: conditionView(state) });
  void dayFlip.play(fromPage, toPage);
}

function mapActiveLocationId() {
  const area = locationAreaFor(state.currentLocationId);
  const entry = area?.places?.[0]?.locationId;
  return entry || state.currentLocationId;
}

function followLocationClock() {
  const previous = state.currentBackground;
  const next = syncSandboxLocationBackground(state);
  if (next === state) return;
  state = writeSandboxSave(next);
  syncInlineChat();
  const script = app.elements?.script?.value || '';
  if (previous && script.includes(previous) && !app.chatState?.pending && !openingPlaybackBusy && !app.state?.playing && !app.resourceLoadingActive) {
    app.elements.script.value = script.split(previous).join(state.currentBackground);
    app.compile();
  }
}

function rememberSuggestedActions(options) {
  const next = Array.isArray(options) && options.length === 4
    ? options.map((item) => String(item || '').trim().slice(0, 80)).filter(Boolean)
    : [];
  const saved = next.length === 4 ? next : [];
  const current = Array.isArray(state.suggestedActions) ? state.suggestedActions : [];
  const same = current.length === saved.length && current.every((item, index) => item === saved[index]);
  if (!same) state = writeSandboxSave({ ...state, suggestedActions: saved });
  renderSuggestedActions();
}

function renderSuggestedActions() {
  const options = Array.isArray(state.suggestedActions) ? state.suggestedActions : [];
  const button = field('sandboxSuggestBtn');
  const panel = field('sandboxSuggestPanel');
  if (button) button.classList.toggle('is-ready', options.length === 4);
  if (!panel) return;
  panel.replaceChildren();
  if (options.length !== 4) {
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
      const choice = commissionChoiceForText(state.commissions, option);
      panel.hidden = true;
      button?.setAttribute('aria-expanded', 'false');
      if (choice) {
        void resolveCommissionChoice(choice.slotIndex, choice.tier, choice.text);
        return;
      }
      const input = field('chatInput');
      if (input && !input.disabled) {
        input.value = option;
        input.focus();
      }
    });
    panel.append(item);
  }
}

function render() {
  const unlockedToday = refreshIssueUnlocks(state);
  if (unlockedToday !== state) state = writeSandboxSave(unlockedToday);
  ensureIncidentDay();
  deliverDuePhone();
  deliverNightlySns();
  pinSlotClock();
  followLocationClock();
  syncSideStoryClock();
  const snapshot = buildSandboxSnapshot(state);
  setText('sandboxDay', snapshot.day);
  setText('sandboxClock', formatTimeLabel(snapshot.clockMinutes));
  setText('sandboxGrowthCount', `${snapshot.dailyGrowthCount}/${snapshot.dailyGrowthLimit}`);
  setText('sandboxStamina', snapshot.stats.stamina);
  setText('sandboxActivity', `${snapshot.stats.stamina}/100`);
  const stressValue = Math.round(Number(snapshot.stats.stress) || 0);
  const stressLevel = stressValue >= 60 ? 'high' : stressValue >= 30 ? 'mid' : 'low';
  const stressText = stressLevel === 'high' ? '紧绷 · 训练效率 -20%' : stressLevel === 'mid' ? '偏高 · 训练效率 -10%' : '轻松';
  setText('sandboxStress', stressValue);
  const stressChip = field('sandboxStressChip');
  if (stressChip) {
    stressChip.dataset.level = stressLevel;
    stressChip.title = `压力 ${stressValue}/100（${stressText}）。送礼、外出探索、公寓打游戏或休息可减压。`;
  }
  setText('sandboxCoins', snapshot.wallet.coins);
  const trustCap = bondTrustCap(state);
  const trustCapped = bondTrustCapped(state);
  setText('sandboxAffinity', trustCap < 100 ? `${snapshot.stats.trust}/${trustCap}` : snapshot.stats.trust);
  field('sandboxAffinity')?.parentElement?.setAttribute('title', `羁绊 Lv.${bondLevel(state)} · ${affinityStageLabel(snapshot.stats.trust)}${trustCap < 100 ? ` · 下一话门槛 ${trustCap}` : ''}${trustCapped ? '（已到门槛，看完羁绊剧情继续涨）' : ''}`);
  field('sandboxAffinity')?.parentElement?.classList.toggle('is-bond-capped', trustCapped);
  setText('sandboxFame', snapshot.wallet.fame);
  const calView = calendarView(state);
  const nextGoal = calView.milestones.find((item) => !item.record && item.daysLeft >= 0);
  const growthSummary = growthJournalView(state).tracks.reduce((acc, track) => ({
    mastered: acc.mastered + track.mastered,
    total: acc.total + track.total,
  }), { mastered: 0, total: 0 });
  const readinessParts = [calendarStatusLine(state)];
  if (nextGoal) readinessParts.push(`成长 ${calView.gain}/${nextGoal.thresholds.B}`);
  if (growthSummary.total) readinessParts.push(`招式 ${growthSummary.mastered}/${growthSummary.total}`);
  setText('sandboxReadiness', readinessParts.join(' · '));
  const location = getSandboxLocation(state.currentLocationId);
  setText('sandboxSceneLabel', location.label);
  renderEventHook();
  renderEventRetry();
  renderSideStoryHook();
  renderBondHook();
  renderRestHook();
  renderConditionChip();
  renderPhoneBadge();
  renderCampusPresence();
  if (panelKind === 'commissions') renderCommissionPanel();
  setText('sandboxProduceName', snapshot.idolId);
  setText('sandboxIdolCardName', snapshot.idolId);
  setText('sandboxIdolMeta', `第 ${snapshot.day} 日 · ${location.shortLabel || location.label}`);
  const areaButton = field('sandboxAreaBtn');
  const area = locationAreaFor(location.id);
  if (areaButton) {
    areaButton.hidden = !area || (slotRunActive() && !outingSceneSwitchOpen(location.id));
    if (area) areaButton.textContent = area.button;
  }
  const passButton = field('sandboxPassTimeBtn');
  const atProducerHome = location.id === 'outing_producer_home';
  if (passButton) passButton.hidden = !atProducerHome || slotRunActive();
  // 担当跟不跟着由每天早上的安排决定，不再用指令。
  const orderButton = field('sandboxOrderBtn');
  if (orderButton) orderButton.hidden = slotRunActive();
  if (!atProducerHome) field('sandboxPassDialog')?.setAttribute('hidden', '');
  const growth = snapshot.dailyGrowthCount >= snapshot.dailyGrowthLimit;
  document.querySelectorAll('[data-action-kind="lesson"], [data-action-kind="training"]').forEach((button) => {
    button.classList.toggle('is-disabled', growth);
  });
  if (!field('sandboxProduceBoard')?.hidden) renderProduceBoard();
  renderSuggestedActions();
  renderSlotUi();
  syncHomeChatLock();
  renderRetryBar();
  renderIssueBanner();
  if (panelKind === 'journal') renderJournalPanel();
  if (panelKind === 'calendar') renderCalendarPanel();
  if (panelKind === 'quests') renderQuestPanel();
  if (panelKind === 'shop') renderShopPanel();
  scheduleGreeting();
}

function renderCampusPresence() {
  const button = field('sandboxPresenceBtn');
  const dialog = field('sandboxPresenceDialog');
  const campus = isSandboxCampusLocation(state.currentLocationId);
  if (button) button.hidden = !campus;
  if (!campus) { if (dialog?.open) dialog.close(); return; }
  const people = sandboxIdolsHere(state);
  if (button) {
    button.textContent = `在场 ${people.length}`;
    button.setAttribute('aria-label', `查看当前在场偶像，共 ${people.length} 人`);
  }
  const location = getSandboxLocation(state.currentLocationId);
  setText('sandboxPresenceTitle', `${location.label} · 当前在场`);
  setText('sandboxPresenceTime', `第 ${state.day} 日 · ${formatTimeLabel(state.time.clockMinutes)}`);
  const list = field('sandboxPresenceList');
  if (!list) return;
  list.replaceChildren();
  if (!people.length) {
    const empty = document.createElement('li');
    empty.className = 'sandbox-presence-empty';
    empty.textContent = '这里暂时没有偶像在场。';
    list.append(empty);
  }
  for (const person of people) {
    const item = document.createElement('li'); item.className = 'sandbox-presence-person';
    const name = document.createElement('strong'); name.textContent = person.name;
    const detail = document.createElement('span'); detail.textContent = person.activity;
    const role = document.createElement('small'); role.textContent = person.isProducedIdol ? '担当' : '在场';
    item.append(name, role, detail); list.append(item);
  }
}

function currentProduceSp() {
  const seed = normalizeIncidents(state?.incidents).seed || state?.idolId || 'hatsu';
  const slotKey = slotRunActive()
    ? slotDayNow().slotIndex
    : buildSandboxSnapshot(state).dailyGrowthCount;
  return rollProduceSpCandidates({
    seed,
    day: state?.day || 1,
    slotIndex: slotKey,
    idolId: state?.idolId || '',
  });
}

function activeSpAttributes() {
  const sp = currentProduceSp();
  return ['Vo', 'Da', 'Vi'].filter((attr) => sp[attr]);
}

function renderProduceBoard() {
  const meters = field('sandboxStatMeters');
  const actions = field('sandboxProduceActions');
  if (!meters || !actions) return;
  const ratingUrl = `${PRODUCE_UI}rating-sprite-sheet.png`;
  meters.innerHTML = produceMeters(state.idolId, state.stats).map((meter) => {
    const sprite = rankSpriteStyle(meter.rank);
    return `
      <article class="sandbox-meter-card" style="--meter-color:${meter.color};--meter-progress:${meter.progress}">
        <div class="sandbox-meter-arc" aria-label="${meter.key} 评级 ${meter.rank}">
          <svg class="sandbox-meter-ring" viewBox="0 0 112 112" aria-hidden="true">
            <circle class="sandbox-meter-outline" cx="56" cy="56" r="43" pathLength="100"></circle>
            <circle class="sandbox-meter-track" cx="56" cy="56" r="43" pathLength="100"></circle>
            <circle class="sandbox-meter-progress" cx="56" cy="56" r="43" pathLength="100"></circle>
          </svg>
          <div class="sandbox-meter-rank" style="--rank-image:url('${ratingUrl}');--rank-x:${sprite.x}%;--rank-y:${sprite.y}%;--rank-shift-x:${sprite.shiftX}%;--rank-shift-y:${sprite.shiftY}%"></div>
        </div>
        <div class="sandbox-meter-value"><i class="sandbox-meter-icon" aria-hidden="true"><img src="${PRODUCE_UI}${MINI_ICONS[meter.key]}" alt="" draggable="false"></i><b>${meter.value}</b><small>/${meter.cap}</small></div>
        <div class="sandbox-meter-growth">${meter.growthText}</div>
      </article>`;
  }).join('');
  const growthBlocked = getDailyGrowthBlocked();
  const spMap = currentProduceSp();
  const spAttrs = ['Vo', 'Da', 'Vi'].filter((attr) => spMap[attr]);
  actions.innerHTML = PRODUCE_CARDS.map(([kind, attribute, label, image]) => {
    const spActive = kind === 'training' && Boolean(spMap[attribute]);
    const cardLabel = spActive ? `${attribute} SP训练` : label;
    const conditioned = applyConditionToTraining(state, produceActionSettlement(state.idolId, kind, attribute, state.stats, { sp: spActive }));
    const settlement = conditioned.settlement;
    const totalGain = ['Vo', 'Da', 'Vi'].reduce((sum, key) => sum + (Number(settlement.rewards?.[key]) || 0), 0);
    const blocked = growthBlocked || Number(state.stats?.stamina) < settlement.costs.stamina;
    const spBadge = spActive
      ? `<i class="sandbox-produce-sp" aria-hidden="true"><img src="${PRODUCE_UI}SP.png" alt="" draggable="false"></i>`
      : '';
    const gainText = totalGain ? (spActive ? `SP +${totalGain}` : `+${totalGain}`) : '';
    return `
      <button class="sandbox-produce-card${spActive ? ' is-sp' : ''}" type="button" data-produce-kind="${kind}" data-produce-attribute="${attribute}" ${blocked ? 'disabled' : ''} aria-label="${cardLabel}，${settlement.costText}${gainText ? `，预计成长 ${gainText}` : ''}">
        ${spBadge}
        <span class="sandbox-produce-visual">
          <img src="${PRODUCE_UI}${image}" alt="" draggable="false">
          <span class="sandbox-produce-cost">${settlement.costText}</span>
          ${gainText ? `<span class="sandbox-produce-gain${spActive ? ' is-sp' : ''}">${gainText}</span>` : ''}
          <span class="sandbox-produce-label">${cardLabel}</span>
        </span>
      </button>`;
  }).join('');
  const status = field('sandboxProduceStatus');
  if (status && (!status.textContent || status.dataset.spTip === '1')) {
    status.dataset.spTip = '1';
    status.textContent = spAttrs.length
      ? `✦ 本时段 SP 训练：${spAttrs.join(' / ')}（点 SP 训练收益最高；无 SP 时点公开课收益最高）`
      : '本时段未触发 SP 训练：点公开课收益最高，普通训练兼顾三围与招式熟练度。';
  }
}

function getDailyGrowthBlocked() {
  const snapshot = buildSandboxSnapshot(state);
  return snapshot.dailyGrowthCount >= snapshot.dailyGrowthLimit;
}

let mapMode = 'city';

function updateMapChrome() {
  const city = mapMode === 'city';
  setText('sandboxPanelEyebrow', city ? 'AMAGAWA' : 'CAMPUS MAP');
  setText('sandboxPanelTitle', city ? '天川市' : '学园地图');
  document.querySelectorAll('[data-map-mode]').forEach((button) => {
    const selected = button.dataset.mapMode === mapMode;
    button.classList.toggle('is-active', selected);
    button.setAttribute('aria-pressed', selected ? 'true' : 'false');
  });
  const switcher = field('sandboxMapSwitch');
  if (switcher) switcher.hidden = panelKind !== 'map';
}

function renderMapPanel() {
  const surface = field('sandboxMapSurface');
  const city = mapMode === 'city';
  mapView?.dispose();
  mapView = renderSandboxMap(surface, {
    ...(city ? CITY_MAP_VIEW : {}),
    activeLocationId: mapActiveLocationId(),
    describePresence: (region) => {
      const rows = sandboxIdolsAt(state, region?.locationId);
      if (slotRunActive() && state.slotDay?.companion === 'solo' && region?.locationId) {
        const spot = soloSpotNow();
        if (spot.locationId === region.locationId) rows.unshift({ name: state.idolId, activity: `担当 · ${spot.activity}` });
      }
      return formatSandboxPresenceLine(rows);
    },
    onSelect: (regionId, region) => {
      if (region.switchTo) {
        mapMode = region.switchTo;
        renderMapPanel();
        return;
      }
      if (!city && regionId === 'front_gate') {
        showTravelMenu('gate');
        return;
      }
      selectLocation(region.locationId);
    },
  });
  updateMapChrome();
  const list = field('sandboxMapList');
  if (!list) return;
  const active = getSandboxLocation(state.currentLocationId).id;
  list.innerHTML = listSandboxLocations().map((location) => `
    <button type="button" class="sandbox-map-item${location.id === active ? ' is-active' : ''}" data-sandbox-location="${location.id}">
      <strong>${location.label}</strong><small>${location.description}</small>
    </button>
  `).join('');
  list.querySelectorAll('[data-sandbox-location]').forEach((button) => {
    button.addEventListener('click', () => selectLocation(button.dataset.sandboxLocation));
  });
}

function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

function storyGuideMarkup(dayNumber, current) {
  const todayGuide = normalizeStoryGuide(state.storyGuide, state.day);
  const guide = current && todayGuide.day === dayNumber
    ? todayGuide
    : normalizeStoryLog(state.storyLog).find((item) => item.day === dayNumber);
  if (!guide?.stories?.length) {
    return current ? '<h3>故事指导</h3><div class="sandbox-journal-entry">进入这一天时会写好今天的故事指导。</div>' : '';
  }
  const now = Number(state.time?.clockMinutes) || 0;
  const rows = guide.stories.map((story) => {
    const place = getSandboxLocation(story.locationId).label;
    const when = `${formatClock(story.start)}–${formatClock(story.end)}`;
    const happened = !current || now >= story.end;
    const detail = happened ? `${story.premise} ${story.brief}` : story.premise;
    return `<div class="sandbox-journal-entry">${escapeHtml(when)} · ${escapeHtml(place)} · ${escapeHtml(story.idols.join('、'))}<br>${escapeHtml(detail)}</div>`;
  }).join('');
  return `<h3>故事指导</h3>${rows}`;
}

function eventStatusLabel(status) {
  if (status === 'introduced') return '已经知道';
  if (status === 'active') return '正在发生';
  if (status === 'closed') return '先到这里';
  return '还没说';
}

function renderEventHook() {
  const button = field('sandboxEventHook');
  if (!button) return;
  const event = state.dailyEvent;
  const visible = DAILY_EVENT_ENABLED && Boolean(event?.blueprint?.title) && event.blueprint.day === state.day && event.record?.status !== 'closed';
  button.hidden = !visible;
  if (!visible) return;
  const title = button.querySelector('strong');
  const hook = button.querySelector('em');
  if (title) title.textContent = event.blueprint.title;
  if (hook) hook.textContent = event.blueprint.narrativeHook;
  const where = button.querySelector('small');
  if (where) where.textContent = event.blueprint.locationLabel ? `今天 · ${event.blueprint.locationLabel}` : '今天';
}

function renderEventRetry() {
  const button = field('sandboxEventRetryBtn');
  if (!button) return;
  const event = state.dailyEvent;
  const hasToday = Boolean(event?.blueprint?.title) && event.blueprint.day === state.day;
  const visible = DAILY_EVENT_ENABLED && !eventPlanRequest && !hasToday && (Boolean(eventPlanMessage) || eventPlanCanRetry(event, state.day));
  button.hidden = !visible;
  if (!visible) return;
  const detail = button.querySelector('em');
  if (detail) detail.textContent = eventPlanMessage || event?.planError || '点这里再写一次';
}

function retryDailyEvent() {
  if (eventPlanRequest) return;
  if (state.dailyEvent?.blueprint?.title && state.dailyEvent.blueprint.day === state.day) return;
  eventPlanMessage = '';
  state = writeSandboxSave({ ...state, dailyEvent: emptyDailyEvent(state.day) });
  render();
  void ensureDailyEvent();
}

function eventJournalMarkup(dayNumber, current) {
  // 每日事件停用时，今天这一栏不再提它。
  if (current && !DAILY_EVENT_ENABLED) return '';
  if (current) {
    const event = state.dailyEvent;
    if (!event?.blueprint?.title || event.blueprint.day !== dayNumber) {
      return '<h3>今天的事件</h3><div class="sandbox-journal-entry">进入这一天时会写好今天的事件。</div>';
    }
    const located = event.blueprint.locationId ? getSandboxLocation(event.blueprint.locationId) : null;
    const place = event.blueprint.locationLabel || (located && located.id === event.blueprint.locationId ? located.label : '');
    const facts = event.record.facts.map((fact) => `<div class="sandbox-journal-entry">${escapeHtml(fact.summary)}</div>`).join('');
    const threads = event.record.openThreads.filter((thread) => !thread.resolved).map((thread) => thread.summary).join('；');
    return `<h3>今天的事件 · ${escapeHtml(eventStatusLabel(event.record.status))}</h3><div class="sandbox-journal-entry">${escapeHtml(event.blueprint.title)}${place ? ` · ${escapeHtml(place)}` : ''}<br>${escapeHtml(event.blueprint.narrativeHook)}</div>${facts}${threads ? `<div class="sandbox-journal-entry">还没解决：${escapeHtml(threads)}</div>` : ''}`;
  }
  const archived = (state.eventArchive || []).find((item) => item.day === dayNumber);
  if (!archived) return '';
  return `<h3>今天的事件</h3><div class="sandbox-journal-entry">${escapeHtml(archived.title)}<br>${escapeHtml(archived.outcome || '这件事先留到以后。')}</div>`;
}

let growthMarkupCache = '';

/** P 手账里的成长线：每条线的成长点和最近几次训练记录。 */
function renderGrowthTracks() {
  const box = field('sandboxGrowthTracks');
  if (!box) return;
  const view = growthJournalView(state);
  const statusLabel = { locked: '未解锁', learned: '学到', mastered: '练熟' };
  const tracks = view.tracks.map((track) => `
    <section class="sandbox-growth-track" data-attribute="${track.attribute}">
      <header><b>${track.attribute}</b><strong>${escapeHtml(track.label)}</strong><small>练熟 ${track.mastered} · 学到 ${track.learned} / ${track.total}</small></header>
      <ol>${track.points.map((point) => `<li class="is-${point.status}" title="${escapeHtml(point.note || point.sign)}"><i></i><span>${escapeHtml(point.title)}</span><em>${statusLabel[point.status]}</em></li>`).join('')}</ol>
    </section>`).join('');
  const recent = view.recent.length
    ? `<div class="sandbox-growth-log">${view.recent.map((entry) => `<p><b>第 ${entry.day} 日 · ${escapeHtml(entry.label)}</b><span>${escapeHtml(entry.stepLabel)}「${escapeHtml(entry.title)}」${entry.gains ? ` · ${escapeHtml(entry.gains)}` : ''}</span><em>${escapeHtml(entry.note)}</em></p>`).join('')}</div>`
    : '<p class="sandbox-growth-empty">还没有训练记录。上课学新东西，训练把学到的练熟。</p>';
  const html = `<h3 class="sandbox-growth-heading"><span>GROWTH</span>成长线</h3><div class="sandbox-growth-grid">${tracks}</div>${recent}`;
  if (html === growthMarkupCache && box.innerHTML) return;
  growthMarkupCache = html;
  box.innerHTML = html;
}

function renderJournalPanel() {
  const summary = field('sandboxJournalSummary');
  const entries = field('sandboxJournalEntries');
  const days = buildDayActionLog(state);
  if (summary) summary.textContent = '结束一天后会留下一段总结，也会写好下一天的故事指导。今天的支线生成情况写在当天这一栏。';
  renderBondTracks();
  renderGrowthTracks();
  if (!entries) return;
  const html = days.map((day) => {
    const stories = sideStoryJournalMarkup(day.day, day.current) + storyGuideMarkup(day.day, day.current);
    const eventMarkup = incidentJournalMarkup(day.day, day.current) + eventJournalMarkup(day.day, day.current);
    if (day.memory) {
      return `<section class="sandbox-journal-day"><h3>第 ${day.day} 日</h3><p>${escapeHtml(day.memory)}</p>${eventMarkup}${stories}</section>`;
    }
    if (day.current) {
      const actions = day.actions.length
        ? day.actions.map((action) => `<div class="sandbox-journal-entry">${escapeHtml(formatClock(action.start))} · ${escapeHtml(action.label || action.kind)} · ${Number(action.duration) || 0} 分钟</div>`).join('')
        : '<div class="sandbox-journal-entry">还没有行动。结束这一天后会写成一段总结。</div>';
      return `<section class="sandbox-journal-day"><h3>第 ${day.day} 日 · 进行中</h3>${actions}${eventMarkup}${stories}</section>`;
    }
    const actions = day.actions.length
      ? day.actions.map((action) => `<div class="sandbox-journal-entry">${escapeHtml(formatClock(action.start))} · ${escapeHtml(action.label || action.kind)} · ${Number(action.duration) || 0} 分钟</div>`).join('')
      : '';
    return `<section class="sandbox-journal-day"><h3>第 ${day.day} 日</h3><p>${escapeHtml(day.summary)}</p>${actions}${eventMarkup}${stories}</section>`;
  }).join('');
  if (html === journalMarkupCache && entries.innerHTML) return;
  journalMarkupCache = html;
  entries.innerHTML = html;
}


const WEEKDAY_LABELS = ['日', '一', '二', '三', '四', '五', '六'];
const CAL_SLOT_LABELS = { exam: '上午', debut: '傍晚' };
let calendarMarkupCache = '';

/** 铅笔划掉的叉、手写红圈。路径故意画得歪一点。 */
const CAL_CROSS_SVG = '<svg class="sandbox-cal-cross" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M22 24 C40 42, 58 60, 80 78"/><path d="M78 22 C60 40, 44 58, 24 80"/></svg>';
const CAL_CIRCLE_SVG = '<svg class="sandbox-cal-circle" viewBox="0 0 100 80" preserveAspectRatio="none" aria-hidden="true">'
  + '<path pathLength="1" d="M20 42 C14 20, 46 6, 72 12 C94 18, 98 46, 80 62 C62 78, 22 76, 11 57 C4 44, 13 24, 36 16 C44 13, 54 13, 63 16"/>'
  + '<path pathLength="1" class="is-second" d="M24 36 C26 18, 58 10, 80 20 C96 30, 92 56, 70 66 C50 74, 20 70, 14 50"/></svg>';

function calendarCellMarkup(cell, view) {
  if (cell.blank) return '<div class="sandbox-cal-cell is-blank" aria-hidden="true"></div>';
  const classes = ['sandbox-cal-cell', `is-${cell.status}`];
  if (cell.inStage) classes.push('is-stage');
  if (cell.weekday === 0) classes.push('is-sun');
  if (cell.weekday === 6) classes.push('is-sat');
  if (cell.milestone) classes.push(`is-${cell.milestone.id}`);
  if (cell.rest) classes.push('is-rest');
  const parts = [`<span class="sandbox-cal-date">${cell.date}</span>`];
  if (cell.day >= 1) parts.push(`<small class="sandbox-cal-dayno">Day ${cell.day}</small>`);
  if (cell.status === 'past' && cell.day >= 1) parts.push(CAL_CROSS_SVG);
  if (cell.status === 'today') parts.push('<i class="sandbox-cal-today">今天</i>');
  const condition = cell.day >= 1 ? conditionOnDay(state, cell.day) : null;
  if (condition) parts.push(`<span class="sandbox-cal-cond" title="${escapeHtml(condition.title)}">${escapeHtml(condition.icon)}</span>`);
  if (cell.rest) parts.push('<span class="sandbox-cal-rest">休息日</span>');
  if (cell.milestone?.id === 'exam') parts.push(`<span class="sandbox-cal-note">${escapeHtml(cell.milestone.label)}</span>`);
  if (cell.milestone?.id === 'debut') {
    parts.push(CAL_CIRCLE_SVG);
    parts.push(`<span class="sandbox-cal-hand">${escapeHtml(cell.milestone.label)}!</span>`);
  }
  if (cell.record) {
    parts.push(`<b class="sandbox-cal-stamp">${escapeHtml(cell.record.missed ? '缺席' : cell.record.rankLabel)}</b>`);
  }
  const label = `${view.month.month}月${cell.date}日${cell.day >= 1 ? ` 第 ${cell.day} 日` : ''}${cell.milestone ? ` ${cell.milestone.label}` : ''}${cell.rest ? ' 休息日' : ''}${cell.status === 'today' ? ' 今天' : ''}`;
  return `<div class="${classes.join(' ')}" role="gridcell" aria-label="${escapeHtml(label)}">${parts.join('')}</div>`;
}

function calendarGoalMarkup(item, view) {
  const weekday = WEEKDAY_LABELS[(view.month.firstWeekday + item.date - 1) % 7];
  const when = `第 ${item.day} 日 · ${view.month.month}月${item.date}日（${weekday}）${CAL_SLOT_LABELS[item.id] || ''}`;
  let status = '';
  if (item.record) {
    const rewards = formatMilestoneRewards(item.record);
    status = item.record.missed
      ? '<strong class="is-missed">缺席</strong>'
      : `<strong>${escapeHtml(item.record.rankLabel)}</strong>${rewards ? `<small>${escapeHtml(rewards)}</small>` : ''}`;
  } else if (item.daysLeft > 0) {
    status = `<strong>还有 ${item.daysLeft} 天</strong>`;
  } else if (item.daysLeft === 0) {
    status = '<strong class="is-today">就是今天</strong>';
  }
  const t = item.thresholds;
  const targets = `合格 +${t.B} · 良好 +${t.A} · 出色 +${t.S}`;
  const extra = item.id === 'debut' ? '<p>期中考试的结果、好感度和课题完成情况也会加分。</p>' : '';
  return `<article class="sandbox-cal-goal is-${item.id}${item.record ? ' is-done' : ''}">
    <header><span>${escapeHtml(item.label)}</span>${status}</header>
    <small>${escapeHtml(when)}</small>
    <p>能力成长目标：${escapeHtml(item.id === 'debut' ? targets.replace('合格', '完成').replace('良好', '成功').replace('出色', '大成功') : targets)}</p>${extra}
  </article>`;
}

function renderCalendarPanel() {
  const box = field('sandboxCalendarView');
  if (!box) return;
  const view = calendarView(state);
  const header = WEEKDAY_LABELS.map((label, index) => `<div class="sandbox-cal-weekday${index === 0 ? ' is-sun' : index === 6 ? ' is-sat' : ''}" role="columnheader">${label}</div>`).join('');
  const rows = view.weeks.map((week) => `<div class="sandbox-cal-row" role="row">${week.map((cell) => calendarCellMarkup(cell, view)).join('')}</div>`).join('');
  const markers = view.milestones.map((item) => `<i class="sandbox-cal-marker is-${item.id}" style="left:${((item.day - 1) / (view.stage.length - 1)) * 100}%"><span>${escapeHtml(item.label)}</span></i>`).join('');
  const progressText = view.stageDone
    ? `${view.stage.label}已经结束。之后的日子可以自由安排。`
    : `${view.stage.label} · 第 ${view.dayInStage} 日 / ${view.stage.length} 日`;
  const html = `
    <div class="sandbox-cal-paper">
      <div class="sandbox-cal-rings" aria-hidden="true">${'<span></span>'.repeat(10)}</div>
      <header class="sandbox-cal-head">
        <div class="sandbox-cal-month"><strong>${view.month.month}</strong><span>${view.month.name}</span></div>
        <div class="sandbox-cal-title"><small>初星学园 · 育成日程</small><h3>${escapeHtml(view.stage.label)}<em>目标：${escapeHtml(view.stage.goal)}</em></h3></div>
      </header>
      <div class="sandbox-cal-grid" role="grid" aria-label="${view.month.month}月育成日历"><div class="sandbox-cal-row" role="row">${header}</div>${rows}</div>
      <p class="sandbox-cal-memo">${view.stageDone ? '第一阶段，辛苦了！' : '考试前多练练！'}</p>
    </div>
    <section class="sandbox-cal-progress" aria-label="进度">
      <p>${escapeHtml(progressText)}<span>能力成长 +${view.gain}</span></p>
      <div class="sandbox-cal-track"><b style="width:${Math.round(view.progress * 100)}%"></b>${markers}</div>
    </section>
    <div class="sandbox-cal-goals">${view.milestones.map((item) => calendarGoalMarkup(item, view)).join('')}</div>`;
  if (html === calendarMarkupCache && box.innerHTML) return;
  calendarMarkupCache = html;
  box.innerHTML = html;
}

function renderQuestPanel() {
  const list = field('sandboxQuestList');
  if (!list) return;
  const board = issueBoard(state);
  if (board.hasPack) {
    renderIssuePanel(list, board);
    return;
  }
  const quests = getQuestStatusSummary(state);
  list.innerHTML = quests.map((quest) => `
    <div class="sandbox-quest-item${quest.status === 'completed' ? ' is-complete' : ''}">
      <strong>${quest.title}</strong><small>${quest.progress}/${quest.target}</small>
      <small>${quest.status === 'completed' ? '已完成' : '进行中'} · ${quest.consequence}</small>
    </div>
  `).join('');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'sandbox-first-live-button';
  button.disabled = !isFirstLiveReady(state);
  button.textContent = button.disabled ? '完成全部 Step1 课题后解锁 First Live' : '开始 First Live';
  button.addEventListener('click', startFirstLive);
  list.append(button);
}

function renderCommissionPanel() {
  const list = field('sandboxCommissionList');
  if (!list) return;
  list.replaceChildren();
  const board = state.commissions;
  const slots = Array.isArray(board?.slots) ? board.slots : [];
  const fame = Number(state.wallet?.fame) || 0;
  const tier = commissionFameTier(fame);
  const note = document.createElement('p');
  note.className = 'sandbox-commission-note';
  const remaining = slots.filter((slot) => slot.status !== 'done').length;
  note.textContent = slots.length
    ? `今日剩余 ${remaining}/3 · 知名度 ${fame} · ${tier.label} · 前往地点后从「选项」里选现场处理`
    : '今天的委托还在登记。';
  list.append(note);
  if (!slots.length) return;
  const here = getSandboxLocation(state.currentLocationId).id;
  slots.forEach((slot, index) => {
    const card = document.createElement('article');
    card.className = `sandbox-quest-item${slot.status === 'done' ? ' is-complete' : ''}`;
    const title = document.createElement('strong');
    title.textContent = slot.title;
    const meta = document.createElement('small');
    const active = board.activeSlotIndex === index;
    const status = slot.status === 'done'
      ? `已结算 · ${commissionTierLabel(slot.resultTier)}`
      : active ? '当前目标' : '待前往';
    meta.textContent = `${commissionTagLabel(slot.tag)} · ${slot.locationName} · ${status}`;
    const desc = document.createElement('small');
    desc.textContent = slot.desc;
    card.append(title, meta, desc);
    if (slot.status !== 'done') {
      const action = document.createElement('button');
      action.type = 'button';
      action.className = 'sandbox-first-live-button';
      const atPlace = here === slot.locationId;
      if (slot.scenePlayed && board.pending?.slotIndex === index) {
        action.textContent = '现场处理已写进「选项」';
        action.disabled = true;
      } else if (slotRunActive() && !commissionSlotOpen()) {
        action.textContent = '在家教室选「委托」后可前往';
        action.disabled = true;
      } else if (atPlace && active) {
        action.textContent = '开始这场委托';
        action.addEventListener('click', () => { void playCommissionScene(index); });
      } else {
        action.textContent = active || slotRunActive() ? `前往${slot.locationName}` : '设为目标';
        action.addEventListener('click', () => activateCommission(index));
      }
      card.append(action);
    }
    list.append(card);
  });
}

function activateCommission(slotIndex) {
  if (slotRunActive() && !commissionSlotOpen()) {
    setText('sandboxPanelStatus', '在家教室选「委托」后才能前往。');
    return;
  }
  const result = setActiveCommission(state.commissions, slotIndex, state.wallet?.fame);
  if (!result.ok) {
    setText('sandboxPanelStatus', '这份委托已经完成。');
    return;
  }
  state = writeSandboxSave({ ...state, commissions: result.board });
  if (!result.board.pending) rememberSuggestedActions([]);
  render();
  const slot = result.slot;
  if (slotRunActive()) {
    // 时段模式：选了就直接去现场，到场后委托演出自动开始。
    void selectLocation(slot.locationId, { force: true });
    return;
  }
  const here = getSandboxLocation(state.currentLocationId).id === slot.locationId;
  setText('sandboxPanelStatus', here ? `已经在${slot.locationName}。可以开始这场委托。` : `已设为目标。请前往${slot.locationName}。`);
  if (here && !slot.scenePlayed) void playCommissionScene(slot.slotIndex);
}

async function startFirstLive({ fallback = false } = {}) {
  if (!isFirstLiveReady(state) || issueSceneBusy) return;
  const fallbackScript = `<beat id="sandbox-first-live-pre" speaker="${producedChatKey()}" cue="talk" face="happy" look="camera" position="center" background="3d-adv-classroom-00-00-noon" shot="medium" wait="text"><display lang="zh">${producedShortLabel()}把完成课题后的成果整理好，终于有信心走向 First Live 了。制作人，我们一起把第一次舞台做好吧！</display></beat>`
    + `<beat id="sandbox-first-live-post" speaker="${producedChatKey()}" cue="kime" face="happy" look="camera" position="center" background="3d-adv-classroom-00-00-noon" shot="medium" wait="text"><display lang="zh">无论结果如何，这次站上舞台的准备已经成为我们共同完成的第一步。</display></beat>`;
  let script = '';
  hideRetryBar('first_live');
  if (fallback) {
    script = fallbackScript;
  } else {
    issueSceneBusy = true;
    render();
    app.setChatStatus('正在准备 First Live 演出…', 'busy');
    let lastError = null;
    try {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const reply = await requestSandboxCompletionForeground(buildSandboxFirstLivePrompt(state));
          const normalized = normalizeSandboxFirstLiveReply(reply);
          if (!normalized.ok || !normalized.script) throw new Error(normalized.error || 'First Live 演出缺少完整的 Beat。');
          script = normalized.script;
          break;
        } catch (error) {
          lastError = error;
          if (attempt === 0 && shouldAutoRetry(error, attempt)) continue;
          break;
        }
      }
    } finally {
      issueSceneBusy = false;
      render();
    }
    if (!script) {
      const message = `First Live 演出没写成：${describeGenerationFailure(lastError)}`;
      app.setChatStatus(message, 'error');
      showRetryBar({
        scope: 'first_live',
        message,
        retry: () => startFirstLive(),
        fallback: () => startFirstLive({ fallback: true }),
      });
      return;
    }
  }
  app.elements.script.value = script;
  document.querySelector('.sandbox-story-chrome')?.classList.add('is-visible');
  field('sandboxPanel').hidden = true;
  applyStageCamera('story');
  app.compile();
  const ready = await app.preloadPromise;
  if (ready) await app.goTo(0, { autoplay: false });
}

// Beat-player chat options are keyed by actor id (kotone, hski, …), not by the
// Chinese name the save stores, so other idols map through the scene id.
function producedChatKey() {
  const name = String(state?.idolId || '藤田琴音');
  if (name === '藤田琴音') return 'kotone';
  return sceneIdolId(name) || 'kotone';
}

function producedShortLabel() {
  const name = String(state?.idolId || '藤田琴音');
  if (name === '藤田琴音') return '琴音';
  if (name === '秦谷美铃') return '美铃';
  if (name === '花海咲季') return '咲季';
  if (name === '月村手毬') return '手毬';
  if (name === '葛城莉莉娅') return '莉莉娅';
  if (name === '花海佑芽') return '佑芽';
  if (name === '筱泽广') return '广';
  if (name === '仓本千奈') return '千奈';
  return name;
}

function producedActorId() {
  return beatActorId(producedChatKey()) || sceneIdolId(state?.idolId) || beatActorId('kotone');
}

function idolEntry() {
  return app.director.entries.get(producedActorId()) || null;
}

async function playIdolEnter() {
  const entry = idolEntry();
  if (!entry?.player) return false;
  try {
    return await Promise.race([
      entry.player.playStageTransition('enter', {
        isCurrent: () => true,
        onStart: () => {
          entry.present = true;
          entry.canvas.style.visibility = 'visible';
          entry.canvas.style.opacity = '1';
          entry.player.setPresentationActive?.(true);
          entry.player.resume();
        },
      }),
      new Promise((resolve) => setTimeout(resolve, 6000)),
    ]);
  } catch (error) {
    console.warn('[sandbox] 入场动作不可用', error);
    return false;
  }
}

async function playIdolExit() {
  const entry = idolEntry();
  if (!entry?.player) return false;
  entry.player.resume?.();
  try {
    await Promise.race([
      entry.player.playStageTransition('exit', {
        isCurrent: () => true,
        onStart: () => entry.player.resume?.(),
      }),
      new Promise((resolve) => setTimeout(resolve, 6000)),
    ]);
  } catch (error) {
    console.warn('[sandbox] 离开动作不可用', error);
  }
  entry.present = false;
  if (entry.canvas) {
    entry.canvas.style.visibility = 'hidden';
    entry.canvas.style.opacity = '0';
  }
  entry.player.setPresentationActive?.(false);
  entry.player.pause?.();
  return true;
}

function waitUntilPlaybackSettles() {
  return new Promise((resolve) => {
    let phaseStart = Date.now();
    let sawPlaying = false;
    const preload = app.preloadPromise;
    let preloadDone = !preload;
    let preloadReady = !preload;
    if (preload) {
      preload.then((ready) => {
        preloadDone = true;
        preloadReady = Boolean(ready);
        phaseStart = Date.now();
      }).catch(() => {
        preloadDone = true;
        preloadReady = false;
      });
    }
    const tick = () => {
      if (app.state.playing && !sawPlaying) {
        sawPlaying = true;
        phaseStart = Date.now();
      }
      if (sawPlaying && !app.state.playing) return resolve();
      if (preloadDone && !preloadReady && !app.resourceLoadingActive) return resolve();
      // 玩家手动逐句阅读（未开自动播放）时不设硬超时，避免第一话或长剧情中途被强行打断回教室。
      // 仅在预加载已结束但始终没能进入播放态时兜底退出，防止死等。
      if (!sawPlaying && preloadDone && !app.resourceLoadingActive && Date.now() - phaseStart > 15000) {
        return resolve();
      }
      setTimeout(tick, 200);
    };
    setTimeout(tick, 200);
  });
}

async function playReplyScript(script) {
  applyStageCamera('chat');
  app.stop();
  app.chatState.active = true;
  app.chatState.introPending = false;
  app.chatState.idolKey = producedChatKey();
  app.elements.script.value = script;
  showPanel('home');
  document.querySelector('.sandbox-story-chrome')?.classList.add('is-visible');
  app.compile();
  await waitUntilPlaybackSettles();
}

async function playArrivalTalk(location, arrival, { fallback = false } = {}) {
  let script = '';
  hideRetryBar('arrival');
  if (fallback) {
    script = arrival.script;
    rememberSuggestedActions([]);
    app.setChatStatus('');
  } else if (!app.chatState.pending && !orderBusy) {
    app.chatState.pending = true;
    app.setChatControlsDisabled(true);
    app.setChatStatus(arrival.returning ? `${producedShortLabel()}看到你回来了…` : `${producedShortLabel()}正在说这个地方…`, 'busy');
    let lastError = null;
    try {
      const outing = OUTING_MENU.choices.some((choice) => choice.locationId === location.id);
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const payload = await bridge.send(buildArrivalPrompt({
            idolName: state.idolId || '藤田琴音',
            background: location.background,
            placeLabel: location.label,
            context: buildSandboxAiContext(state, { locationLabel: location.label }),
            arriving: arrival.enter,
            returning: arrival.returning,
            outing,
          }), { maxTokens: arrival.returning ? 1200 : 6000, timeoutMs: 0 });
          const normalized = normalizeChatReply(absorbEventPatch(payload?.rawText || payload?.text || '', `arrival-${state.day}-${location.id}`), { preserveBackground: true, preserveStaging: true });
          if (!normalized.ok) throw new Error(normalized.error || '到场对话缺少完整的 Beat。');
          script = normalized.script;
          rememberSuggestedActions(normalized.options);
          app.setChatStatus('');
          break;
        } catch (error) {
          lastError = error;
          if (attempt === 0 && shouldAutoRetry(error, attempt)) continue;
          break;
        }
      }
    } finally {
      app.chatState.pending = false;
      app.setChatControlsDisabled(false);
    }
    if (!script) {
      rememberSuggestedActions([]);
      if (getSandboxLocation(state.currentLocationId).id !== location.id) return;
      const message = `到场对话没写成：${describeGenerationFailure(lastError)}`;
      app.setChatStatus(message, 'error');
      showRetryBar({
        scope: 'arrival',
        message,
        retry: () => playArrivalTalk(location, arrival),
        fallback: () => playArrivalTalk(location, arrival, { fallback: true }),
        locationId: location.id,
      });
      return;
    }
  } else {
    return;
  }
  // 等回复的时候玩家可能已经回了家教室，那就不再播到场的话。
  if (getSandboxLocation(state.currentLocationId).id !== location.id) return;
  await playReplyScript(script);
}

async function selectLocation(locationId, { force = false } = {}) {
  if (!locationId) return false;
  const blocked = !force && produceRunStarted(state) ? conditionBlocksLocation(state, getSandboxLocation(locationId).id) : '';
  if (blocked) {
    app.setChatStatus(blocked, 'error');
    return false;
  }
  let exploring = false;
  if (!force && slotRunActive()) {
    const target = getSandboxLocation(locationId).id;
    const day = slotDayNow();
    if (day.phase === 'acting' && day.action === 'explore' && outingSceneSwitchOpen(target)) {
      return switchOutingScene(target);
    }
    if (!canTravelInSlot(day, target)) {
      app.setChatStatus(day.phase === 'choose'
        ? '先在家教室选这个时段的行动。想出门就选「自由探索」。'
        : slotNavMessage(day), 'error');
      showPanel('home');
      return false;
    }
    state = writeSandboxSave({ ...state, slotDay: recordSlotVisit(day, target) });
    exploring = true;
  }
  if (field('sandboxPresenceDialog')?.open) field('sandboxPresenceDialog').close();
  const location = getSandboxLocation(locationId);
  const previousId = getSandboxLocation(state.currentLocationId).id;
  const wasVisible = idolVisible(state.idolOrder, previousId);
  const arrival = resolveArrival(state, location);
  const meet = arrival.talk && (previousId !== location.id || !wasVisible);
  applyStageCamera(location.id === 'home_classroom' ? 'home' : 'outing', location.id);
  state = writeSandboxSave({
    ...state,
    currentLocationId: location.id,
    currentBackground: sandboxLocationBackground(location, state.time?.clockMinutes),
    idolOrder: arrival.order,
  });
  syncInlineChat();
  render();
  app.elements.script.value = arrival.script;
  document.querySelector('.sandbox-story-chrome')?.classList.add('is-visible');
  app.compile();
  // 时段模式：出发后马上收起地图，场景在后台加载。
  if (slotRunActive()) showPanel('home');
  if (exploring) {
    // 自由探索：这一趟就是一个外出事件。AI 先写着，场景在后台加载。
    await startOuting(location);
    showPanel('home');
    return true;
  }
  const ready = await app.preloadPromise;
  if (getSandboxLocation(state.currentLocationId).id !== location.id) return false;
  const postedHere = arrival.visible && arrival.order.mode === 'stay' && !idolEntry()?.present;
  if (ready && (arrival.enter || postedHere)) await playIdolEnter();
  const sideHere = sideStoryHere();
  if (!slotRunActive() && sideHere?.phase === 'trigger' && !deferEventOpening && !eventOpeningDue() && !app.chatState.pending) {
    if (await playSideStory(sideHere.story.id)) {
      showPanel('home');
      return;
    }
  }
  const commissionHere = activeCommissionAt(state.commissions, location.id);
  if (commissionHere && !commissionHere.scenePlayed && !deferEventOpening && !eventOpeningDue() && !app.chatState.pending) {
    await playCommissionScene(commissionHere.slotIndex);
    showPanel('home');
    return;
  }
  const pendingCommission = state.commissions?.pending;
  if (commissionHere?.scenePlayed && pendingCommission?.slotIndex === commissionHere.slotIndex && pendingCommission.options?.length === 4) {
    // 现场已经演过（比如中途刷新了页面）：把四个处理方式放回「选项」，不用重演。
    rememberSuggestedActions(pendingCommission.options);
    app.setChatStatus(`「${commissionHere.title}」的四个现场处理写在「选项」里。点一项就会结算。`, 'busy');
    showPanel('home');
    return;
  }
  if (meet) {
    await playArrivalTalk(location, arrival);
    showPanel('home');
    return;
  }
  if (ready) await app.goTo(0, { autoplay: false });
  showPanel('home');
}

function hideTravelDialog() {
  const dialog = field('sandboxTravelDialog');
  if (dialog) dialog.hidden = true;
}

function showAreaMenu(area) {
  const dialog = field('sandboxTravelDialog');
  const choices = field('sandboxTravelChoices');
  if (!dialog || !choices || !area) return;
  const here = getSandboxLocation(state.currentLocationId).id;
  dialog.hidden = false;
  dialog.dataset.menu = 'area';
  dialog.dataset.area = area.id;
  setText('sandboxTravelTitle', area.label);
  setText('sandboxTravelText', area.prompt);
  choices.innerHTML = locationAreaPlaces(area).map((place) => {
    const current = place.locationId === here;
    return `<button type="button" data-travel-choice="${place.id}"${current ? ' class="is-current" disabled' : ''}>${place.label}${current ? ' · 当前' : ''}</button>`;
  }).join('');
  const back = field('sandboxTravelBack');
  if (back) back.hidden = true;
}

function openCurrentArea() {
  const area = locationAreaFor(state.currentLocationId);
  if (!area) return;
  if (area.openMap) {
    mapMode = area.openMap;
    showPanel('map');
    return;
  }
  showAreaMenu(area);
}

function showTravelMenu(kind) {
  const dialog = field('sandboxTravelDialog');
  const choices = field('sandboxTravelChoices');
  if (!dialog || !choices) return;
  const menu = kind === 'outing' ? OUTING_MENU : FRONT_GATE_MENU;
  dialog.hidden = false;
  dialog.dataset.menu = kind === 'outing' ? 'outing' : 'gate';
  delete dialog.dataset.area;
  setText('sandboxTravelTitle', menu.title);
  setText('sandboxTravelText', menu.prompt);
  choices.innerHTML = menu.choices.map((choice) => `<button type="button" data-travel-choice="${choice.id}">${choice.label}</button>`).join('');
  const back = field('sandboxTravelBack');
  if (back) back.hidden = kind !== 'outing';
}

function chooseTravel(choiceId) {
  const dialog = field('sandboxTravelDialog');
  if (dialog?.dataset.menu === 'area') {
    const area = locationAreaFor(state.currentLocationId);
    const place = locationAreaPlaces(area).find((item) => item.id === choiceId);
    if (!place || place.locationId === getSandboxLocation(state.currentLocationId).id) return;
    hideTravelDialog();
    selectLocation(place.locationId);
    return;
  }
  const menu = dialog?.dataset.menu === 'outing' ? OUTING_MENU : FRONT_GATE_MENU;
  const choice = menu.choices.find((item) => item.id === choiceId);
  if (!choice) return;
  if (choice.menu) {
    showTravelMenu(choice.menu);
    return;
  }
  hideTravelDialog();
  selectLocation(choice.locationId);
}

function hideOrderDialog() {
  const dialog = field('sandboxOrderDialog');
  if (dialog) dialog.hidden = true;
}

function showOrderMenu(kind) {
  const dialog = field('sandboxOrderDialog');
  const choices = field('sandboxOrderChoices');
  if (!dialog || !choices) return;
  dialog.hidden = false;
  const here = getSandboxLocation(state.currentLocationId);
  if (kind === 'places') {
    dialog.dataset.menu = 'places';
    setText('sandboxOrderTitle', '前往地点');
    setText('sandboxOrderText', `${describeIdolOrder(state)}选择要让她去的地点。到达之前画面上不会出现她。`);
    choices.classList.add('sandbox-order-choices');
    choices.innerHTML = listSandboxLocations().map((location) => `<button type="button" data-order-place="${location.id}">${location.label}</button>`).join('');
    const back = field('sandboxOrderBack');
    if (back) back.hidden = false;
    return;
  }
  dialog.dataset.menu = 'root';
  setText('sandboxOrderTitle', '指令');
  setText('sandboxOrderText', `${describeIdolOrder(state)}可以让她跟随、留在${here.label}，或前往别的地点。`);
  choices.classList.remove('sandbox-order-choices');
  choices.innerHTML = '<button type="button" data-order-kind="follow">跟随</button><button type="button" data-order-kind="stay">停留在这里</button><button type="button" data-order-kind="places">前往地点</button>';
  const back = field('sandboxOrderBack');
  if (back) back.hidden = true;
}

let orderBusy = false;

async function playIdolOrderReply(context, { fallback = false } = {}) {
  if (orderBusy || app.chatState.pending) return false;
  const { plan, hereId, location } = context;
  orderBusy = true;
  hideRetryBar('order');
  const button = field('sandboxOrderBtn');
  if (button) button.disabled = true;
  app.chatState.pending = true;
  app.setChatControlsDisabled(true);
  app.setChatStatus('正在根据指令生成短回复…', 'busy');
  try {
    let script = '';
    if (fallback) {
      script = fallbackOrderScript({
        idolName: state.idolId || '藤田琴音',
        background: location.background,
        playerLine: plan.playerLine,
      });
      rememberSuggestedActions([]);
      app.setChatStatus('');
    } else {
      let lastError = null;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const payload = await bridge.send(buildIdolOrderPrompt({
            idolName: state.idolId || '藤田琴音',
            background: location.background,
            context: buildSandboxAiContext(state, { locationLabel: location.label }),
            directive: plan.directive,
            playerLine: plan.playerLine,
          }), { maxTokens: 900, timeoutMs: 0 });
          const normalized = normalizeChatReply(absorbEventPatch(payload?.rawText || payload?.text || '', `order-${state.day}-${location.id}`), { preserveBackground: true, preserveStaging: true });
          if (!normalized.ok) throw new Error(normalized.error || '指令回复缺少完整的 Beat。');
          script = normalized.script;
          rememberSuggestedActions(normalized.options);
          app.setChatStatus('');
          break;
        } catch (error) {
          lastError = error;
          if (attempt === 0 && shouldAutoRetry(error, attempt)) continue;
          break;
        }
      }
      if (!script) {
        rememberSuggestedActions([]);
        const message = `指令短回复没写成：${describeGenerationFailure(lastError)}`;
        app.setChatStatus(message, 'error');
        showRetryBar({
          scope: 'order',
          message,
          retry: () => playIdolOrderReply(context),
          fallback: () => playIdolOrderReply(context, { fallback: true }),
          locationId: hereId,
        });
        return false;
      }
    }
    if (!plan.presentForReply && !plan.revealAfter) script = withoutIdolCast(script, state?.idolId);
    await playReplyScript(script);
    if (plan.shouldExit && state.currentLocationId === hereId) await playIdolExit();
    if (!plan.revealAfter) state = writeSandboxSave({ ...state, idolOrder: plan.nextOrder });
    return true;
  } finally {
    orderBusy = false;
    app.chatState.pending = false;
    app.setChatControlsDisabled(false);
    if (button) button.disabled = false;
    render();
  }
}

async function issueIdolOrder(command) {
  if (orderBusy || app.chatState.pending) return;
  const plan = planIdolOrder(state, command);
  if (!plan.ok) {
    hideOrderDialog();
    app.setChatStatus(plan.reason === 'absent' ? `${producedShortLabel()}不在这里，没法让她停留。` : '这个地点现在去不了。', 'error');
    return;
  }
  hideOrderDialog();
  const hereId = state.currentLocationId;
  const location = getSandboxLocation(hereId);
  if (plan.revealAfter) {
    orderBusy = true;
    try {
      state = writeSandboxSave({ ...state, idolOrder: plan.nextOrder });
      const arrival = resolveArrival({ ...state, idolOrder: { mode: 'travel', locationId: location.id } }, location);
      app.stop();
      app.chatState.active = false;
      app.elements.script.value = arrival.script;
      document.querySelector('.sandbox-story-chrome')?.classList.add('is-visible');
      app.compile();
      const ready = await app.preloadPromise;
      if (ready) await playIdolEnter();
    } finally {
      orderBusy = false;
    }
  }
  await playIdolOrderReply({ plan, hereId, location });
}

function showPanel(kind) {
  if (field('sandboxPresenceDialog')?.open) field('sandboxPresenceDialog').close();
  closePassDialog();
  panelKind = String(kind || 'actions');
  const panel = field('sandboxPanel');
  if (!panel) return;
  const homeApp = document.querySelector('.sandbox-home-app');
  homeApp?.classList.toggle('is-map-open', panelKind === 'map');
  panel.dataset.panelKind = panelKind;
  if (panelKind !== 'map') {
    mapView?.dispose();
    mapView = null;
    hideTravelDialog();
    const switcher = field('sandboxMapSwitch');
    if (switcher) switcher.hidden = true;
  }
  hideOrderDialog();
  const selectedNav = ['chat', 'actions', 'home', 'map', 'shop'].includes(panelKind) ? panelKind : 'home';
  document.querySelectorAll('.sandbox-bottom-nav [data-panel]').forEach((button) => {
    const selected = button.dataset.panel === selectedNav;
    button.classList.toggle('is-active', selected);
    if (selected) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  const produceBoard = field('sandboxProduceBoard');
  const actionsOpen = panelKind === 'actions';
  homeApp?.classList.toggle('is-actions-open', actionsOpen);
  homeApp?.classList.remove('is-chat-open');
  if (produceBoard) produceBoard.hidden = !actionsOpen;
  if (actionsOpen) {
    panel.hidden = true;
    renderProduceBoard();
    renderSlotUi();
    return;
  }
  if (panelKind === 'home') {
    panel.hidden = true;
    document.querySelector('.sandbox-story-chrome')?.classList.add('is-visible');
    renderSlotUi();
    return;
  }
  if (panelKind === 'chat') {
    panel.hidden = true;
    document.querySelector('.sandbox-story-chrome')?.classList.add('is-visible');
    renderSlotUi();
    queueMicrotask(() => field('chatInput')?.focus());
    return;
  }
  panel.hidden = false;
  const labels = {
    map: ['CAMPUS MAP', '学园地图', '选择地点后会切换到对应场景，并作为下一次行动的默认地点。'],
    actions: ['DAILY ACTION', '今天做什么', '选择一个行动，前端会先检查时长、体力和每日次数。'],
    quests: ['CURRENT QUESTS', '当前课题', issueBoard(state).hasPack
      ? `${producedShortLabel()}身上的问题会在相处中一个个浮现。怎么解决交给你；解决之后，她会慢慢变得不一样。解决的课题越多，初次公演越顺利。`
      : `完成课题会逐步解锁${producedShortLabel()}的第一次 First Live。`],
    commissions: ['EXTERNAL WORK', '外部委托', '每天 3 条对外商演。设为目标后前往地点，现场四个行动会写进「选项」，点一项就结算。'],
    shop: ['HOSHIBOSHI SHOP', '初星商店', '用委托赚来的初星币买礼物、衣服和小物件。'],
    journal: ['DAY LOG', '行动日志', '结束一天后，当天总结会留在这里。今天的故事指导也写在这里。'],
    calendar: ['PRODUCE CALENDAR', '育成日历', '第一阶段用 10 天，目标是初次公演。第 6 日上午期中考试，第 10 日傍晚初次公演；第 5、8 日是休息日，从 10:00 到 20:00 按小时和担当一起休养、约会，每轮对话一小时。'],
    chat: ['IDOL CHAT', `和${producedShortLabel()}闲聊`, '闲聊会复用现有 free-chat 的 Beat 和 TTS 流程。'],
    plan: ['TIME SKIP', '快速度过今天', '写下这段时间怎么过。确认后会按 15 分钟时间线一次推进，不必逐项点选。'],
    info: ['SANDBOX', 'Step1 日常沙盒', '一天分上午、午休、放学后、傍晚四个时段和夜晚。每个时段在家教室选一个行动：自由探索、训练或委托。'],
    settings: ['SETTINGS', '设置', 'API、语音和画面分开存放。密钥只留在这台浏览器里。'],
  };
  const [eyebrow, title, description] = labels[panelKind] || labels.actions;
  setText('sandboxPanelEyebrow', eyebrow);
  setText('sandboxPanelTitle', title);
  setText('sandboxPanelDescription', description);
  field('sandboxActionList').hidden = panelKind !== 'actions';
  field('sandboxLongPlan').hidden = panelKind !== 'plan';
  field('sandboxQuestList').hidden = panelKind !== 'quests';
  field('sandboxCommissionList').hidden = panelKind !== 'commissions';
  field('sandboxMapSurface').hidden = panelKind !== 'map';
  // Map is intentionally explored through the image regions; keep the old
  // card list populated only as a non-visual fallback for future accessibility work.
  field('sandboxMapList').hidden = true;
  field('sandboxJournalView').hidden = panelKind !== 'journal';
  const calendarBox = field('sandboxCalendarView');
  if (calendarBox) calendarBox.hidden = panelKind !== 'calendar';
  const shopBox = field('sandboxShopView');
  if (shopBox) shopBox.hidden = panelKind !== 'shop';
  if (panelKind === 'shop') {
    shopMarkupCache = '';
    renderShopPanel();
  }
  field('sandboxSettingsView').hidden = panelKind !== 'settings';
  if (panelKind === 'map') renderMapPanel();
  if (panelKind === 'quests') renderQuestPanel();
  if (panelKind === 'commissions') renderCommissionPanel();
  if (panelKind === 'journal') renderJournalPanel();
  if (panelKind === 'calendar') {
    calendarMarkupCache = '';
    renderCalendarPanel();
  }
  if (panelKind === 'settings') fillSandboxSettings();
  setText('sandboxPanelStatus', panelKind === 'actions' || panelKind === 'settings' ? '' : '');
  renderSlotUi();
}

function fillSandboxSettings() {
  const stored = readStoredFreeChatSettings();
  const base = field('sandboxApiBase');
  const model = field('sandboxApiModel');
  const key = field('sandboxApiKey');
  if (base) base.value = stored.baseUrl || '';
  if (model) model.value = stored.model || '';
  if (key) key.value = stored.apiKey || '';
  const transport = field('sandboxApiTransport');
  const source = field('sandboxTavernSource');
  if (source && !source.options.length) {
    TAVERN_SOURCES.forEach(({ id, label }) => source.add(new Option(label, id)));
  }
  if (transport) transport.value = normalizeChatTransport(stored.transport);
  if (source) source.value = normalizeTavernSource(stored.tavernSource);
  if (field('sandboxTavernProxy')) field('sandboxTavernProxy').value = stored.tavernProxy || '';
  if (field('sandboxTavernPassword')) field('sandboxTavernPassword').value = stored.tavernPassword || '';
  syncApiTransportFields();
  const voice = resolveFishTtsSettings();
  const enabled = field('sandboxTtsEnabled');
  const proxy = field('sandboxTtsProxy');
  const voiceModel = field('sandboxTtsModel');
  const voiceKey = field('sandboxTtsKey');
  if (enabled) enabled.checked = Boolean(voice.enabled);
  if (proxy) proxy.value = voice.proxyUrl || '';
  if (voiceModel) voiceModel.value = voice.model || '';
  if (voiceKey) voiceKey.value = voice.apiKey || '';
  const picture = readSandboxPicture();
  const taa = field('sandboxTaaEnabled');
  const sharpen = field('sandboxPlateSharpen');
  if (taa) taa.checked = picture.taa;
  if (sharpen) sharpen.checked = picture.plateSharpen;
  applySandboxDialogueFontSize(picture);
}

function syncApiTransportFields() {
  const tavern = field('sandboxApiTransport')?.value === 'tavern';
  const direct = field('sandboxApiDirect');
  const relay = field('sandboxApiTavern');
  if (direct) direct.hidden = tavern;
  if (relay) relay.hidden = !tavern;
}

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
  const isDesktop = root?.classList.contains('is-desktop-layout');
  document.querySelectorAll('.sandbox-dialogue-card p').forEach((node) => {
    if (isDesktop) node.style.setProperty('font-size', cssSize, 'important');
    else node.style.removeProperty('font-size');
  });
  const input = field('sandboxDialogueFontSize');
  const output = field('sandboxDialogueFontSizeValue');
  if (input) input.value = String(picture.dialogueFontSize);
  if (output) output.textContent = `${picture.dialogueFontSize}px`;
}

function saveSandboxPicture() {
  const picture = normalizeSandboxPicture({
    ...applyPictureTaaToggle(readSandboxPicture(), Boolean(field('sandboxTaaEnabled')?.checked)),
    plateSharpen: Boolean(field('sandboxPlateSharpen')?.checked),
    dialogueFontSize: field('sandboxDialogueFontSize')?.value,
  });
  localStorage.setItem(SANDBOX_PICTURE_KEY, JSON.stringify(picture));
  setLivePictureOptions(picture);
  applySandboxDialogueFontSize(picture);
  const status = field('sandboxPanelStatus');
  if (status) status.textContent = '画面设置已记在本机。';
}

function saveSandboxSettings() {
  if (panelKind !== 'settings') return;
  saveSandboxPicture();
  const stored = readStoredFreeChatSettings();
  const next = mergeStoredChatSettings(stored, {
    baseUrl: field('sandboxApiBase')?.value,
    model: field('sandboxApiModel')?.value,
    apiKey: field('sandboxApiKey')?.value,
  }, { allowEmpty: true });
  next.transport = normalizeChatTransport(field('sandboxApiTransport')?.value);
  next.tavernSource = normalizeTavernSource(field('sandboxTavernSource')?.value);
  next.tavernProxy = normalizeTavernProxy(field('sandboxTavernProxy')?.value);
  next.tavernPassword = String(field('sandboxTavernPassword')?.value || '').trim();
  localStorage.setItem(SANDBOX_CHAT_SETTINGS_KEY, JSON.stringify(next));
  const voice = applyFishTtsSettings({
    enabled: Boolean(field('sandboxTtsEnabled')?.checked),
    proxyUrl: field('sandboxTtsProxy')?.value || '',
    model: field('sandboxTtsModel')?.value || '',
    apiKey: field('sandboxTtsKey')?.value || '',
  }, {
    persist: true,
    onError: message => app.setChatStatus(String(message || '角色语音播放失败'), 'error'),
  });
  const status = field('sandboxPanelStatus');
  if (status) {
    const proxyTyped = String(field('sandboxTavernProxy')?.value || '').trim();
    const chatText = next.transport === 'tavern'
      ? (proxyTyped && !next.tavernProxy ? '反代地址要以 http:// 或 https:// 开头。' : next.model ? '闲聊经由 SillyTavern 转发，需要从 SillyTavern 打开本页。' : '还没填模型名。')
      : (next.baseUrl && next.model ? '闲聊 API 已记下。' : '闲聊 API 未填写，之后再补也可以。');
    status.textContent = `设置已保存在本机。${chatText}${fishTtsStatus(voice)}`;
  }
}

function syncInlineChat() {
  app.inlineChat = true;
  app.chatBackground = state?.currentBackground || BACKGROUND;
  app.chatState.idolKey = producedChatKey();
  const location = getSandboxLocation(state?.currentLocationId);
  const idolHere = idolVisible(state?.idolOrder, state?.currentLocationId);
  app.chatContext = () => [
    buildSandboxAiContext(state, { locationLabel: location?.label || '', soloAction: !idolHere }),
    idolHere ? produceOpeningContext(state) : '',
    restHoursActive()
      ? restHourPrompt(state, { present: idolHere || sandboxPeopleHere(state).some((person) => !person.isProducedIdol) })
      : '【主页闲聊】现在在主页等待选择行动，和制作人轻松聊 1 到 3 句 <beat> 即可。不要推进时间、不要换场景、不要让其他偶像出场，也不要输出任何标记。',
  ].filter(Boolean).join('\n\n');
}

let startIdolId = '藤田琴音';
const START_MODE_KEY = 'hatsuSandboxStartModeV1';
const START_FREE_SAVE_KEY = 'hatsuTrueFreeSandboxStateV1';
const START_IDOL_LINES = Object.freeze({
  藤田琴音: '制作人，今天也一起加油吧。',
  花海咲季: '目标当然是第一名，跟上来。',
  月村手毬: '……别一直盯着我看。',
  花海佑芽: '制作人！我今天也精神满满！',
  有村麻央: '呵呵，今天要聊点什么呢？',
  仓本千奈: '我准备了很多话题哦。',
  葛城莉莉娅: '一起来想想接下来的计划吧。',
  紫云清夏: '来吧，今天也要全力以赴！',
  筱泽广: '嗯……我在听，你说吧。',
  姬崎莉波: '辛苦了，要不要休息一下？',
  十王星南: '给我听好了，制作人。',
  秦谷美铃: '今天的天气，很适合发呆呢。',
  雨夜燕: '……有什么事吗？',
});
let startMode = (() => {
  try { return localStorage.getItem(START_MODE_KEY) === 'free' ? 'free' : 'produce'; } catch { return 'produce'; }
})();

function startIdolLook(name) {
  const profile = PHONE_IDOL_PROFILES[name] || {};
  const avatar = profile.avatar || '';
  return {
    avatar,
    art: avatar ? avatar.replace('/avatar/', '/key/') : '',
    sprite: avatar ? avatar.replace('/avatar/', '/sd/') : '',
    color: profile.color || '#ff7a2f',
  };
}

/** Day and 担当 of the free-sandbox autosave, read without touching it. */
function readFreeSandboxSummary() {
  try {
    const saved = JSON.parse(localStorage.getItem(START_FREE_SAVE_KEY) || 'null');
    if (!saved || typeof saved !== 'object') return null;
    const produced = Object.values(saved.roster || {}).filter((entry) => entry?.isProduced).map((entry) => entry.name).filter(Boolean);
    return { day: Math.max(1, Math.round(Number(saved.day) || 1)), produced };
  } catch {
    return null;
  }
}

function renderStartCrowd(host, idols) {
  if (!host || host.childElementCount) return;
  // Chibis spread along the campus ground line; sprite sheets hold two poses, the left one is shown.
  const spots = [
    [4, 30, 16], [18, 37, 14], [32, 28, 17], [46, 36, 15], [60, 27, 17], [74, 35, 14], [84, 29, 16],
  ];
  const pick = idols.filter((name) => startIdolLook(name).sprite).slice(0, spots.length);
  pick.forEach((name, index) => {
    const [x, y, w] = spots[index];
    const cell = document.createElement('span');
    cell.className = 'sh-crowd-sprite';
    cell.style.cssText = `--x:${x}%;--y:${y}%;--w:${w}%;--d:${(-index * 0.4).toFixed(1)}s`;
    const img = document.createElement('img');
    img.src = startIdolLook(name).sprite;
    img.alt = '';
    img.loading = 'lazy';
    img.draggable = false;
    cell.append(img);
    host.append(cell);
  });
}

function renderStartScreen() {
  const screen = field('sandboxStart');
  if (!screen) return;
  const started = produceRunStarted(state);
  screen.hidden = started;
  const list = field('sandboxStartIdols');
  const idols = listProduceIdols();
  if (list && !list.childElementCount) {
    for (const name of idols) {
      const look = startIdolLook(name);
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.idol = name;
      button.title = name;
      button.setAttribute('role', 'option');
      button.style.setProperty('--c', look.color);
      const face = look.avatar ? `<img src="${look.avatar}" alt="" draggable="false">` : `<i>${Array.from(name)[name.length > 3 ? 2 : 0] || '?'}</i>`;
      button.innerHTML = `<span class="sh-idol-face${look.avatar ? '' : ' is-blank'}">${face}</span><span class="sh-idol-name">${name}</span>`;
      list.append(button);
    }
  }
  if (!idols.includes(startIdolId)) startIdolId = idols[0] || '藤田琴音';
  list?.querySelectorAll('button').forEach((button) => {
    const selected = button.dataset.idol === startIdolId;
    button.classList.toggle('is-selected', selected);
    button.setAttribute('aria-pressed', selected ? 'true' : 'false');
    button.setAttribute('aria-selected', selected ? 'true' : 'false');
  });
  if (started) return;

  const look = startIdolLook(startIdolId);
  const free = readFreeSandboxSummary();
  screen.dataset.mode = startMode;
  if (startMode === 'produce') screen.style.setProperty('--idol', look.color);
  else screen.style.removeProperty('--idol');
  screen.querySelectorAll('[data-start-mode]').forEach((card) => {
    const active = card.dataset.startMode === startMode;
    card.classList.toggle('is-active', active);
    card.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  screen.querySelectorAll('[data-start-pane]').forEach((pane) => { pane.hidden = pane.dataset.startPane !== startMode; });

  const art = field('sandboxStartArt');
  screen.classList.toggle('is-artless', startMode === 'produce' && !look.art);
  if (art && !look.art) {
    art.removeAttribute('src');
    art.dataset.idol = startIdolId;
  }
  if (art && look.art && art.dataset.idol !== startIdolId) {
    const swap = () => {
      art.src = look.art;
      art.dataset.idol = startIdolId;
      art.classList.remove('is-swapping');
    };
    if (art.dataset.idol) {
      art.classList.add('is-swapping');
      window.setTimeout(swap, 180);
    } else {
      swap();
    }
  }
  renderStartCrowd(field('sandboxStartCrowd'), idols);
  const tag = field('sandboxStartHeroTag');
  const heroName = field('sandboxStartHeroName');
  const heroLine = field('sandboxStartHeroLine');
  if (startMode === 'produce') {
    if (tag) tag.textContent = 'YOUR IDOL';
    if (heroName) heroName.textContent = startIdolId;
    if (heroLine) heroLine.textContent = START_IDOL_LINES[startIdolId] || '制作人，请多指教。';
  } else {
    if (tag) tag.textContent = 'HATSUBOSHI GAKUEN';
    if (heroName) heroName.textContent = '初星学园';
    if (heroLine) heroLine.textContent = free ? `第 ${free.day} 日的学园，还在等你回来。` : '今天，会在哪里遇见谁呢？';
  }
  const picked = field('sandboxStartPicked');
  if (picked) picked.textContent = startIdolId;
  const goBtn = field('sandboxStartBtn');
  if (goBtn) goBtn.innerHTML = `开始育成<small>· 担当 ${startIdolId}</small>`;

  const badge = field('sandboxStartFreeBadge');
  if (badge) {
    badge.hidden = !free;
    badge.textContent = free ? `第 ${free.day} 日` : '';
  }
  const saveBox = field('sandboxStartFreeSave');
  if (saveBox) {
    saveBox.hidden = !free;
    if (free) {
      const lead = free.produced[0] ? startIdolLook(free.produced[0]).avatar : '';
      const who = free.produced.length ? `担当：${free.produced.join('、')}` : '还没有担当';
      saveBox.innerHTML = `${lead ? `<img src="${lead}" alt="">` : ''}<span>有进行中的存档 · 第 ${free.day} 日 · ${who}</span>`;
    }
  }
  const freeLink = field('sandboxStartFreeLink');
  if (freeLink) freeLink.innerHTML = free ? `继续自由沙盒<small>· 第 ${free.day} 日</small>` : '进入自由沙盒';
}

function setStartMode(mode) {
  startMode = mode === 'free' ? 'free' : 'produce';
  try { localStorage.setItem(START_MODE_KEY, startMode); } catch { /* storage unavailable */ }
  renderStartScreen();
}

async function beginProduce() {
  if (app.chatState.pending || produceRunStarted(state)) return;
  const idols = listProduceIdols();
  const idolId = idols.includes(startIdolId) ? startIdolId : (idols[0] || '藤田琴音');
  const next = createSandboxState({ idolId });
  next.flags = { produceStarted: true };
  // 黄金第一天：报到后从「放学后」起直接和担当一起行动，当天 2 个行动时段即可体验完整一日循环与夜间初星圈。
  next.slotDay = { ...emptySlotDay(1, 2), companion: 'together' };
  next.time = { ...next.time, clockMinutes: slotClockMinutes(next.slotDay) };
  next.phone = defaultPhoneState(idolId);
  clearSandboxSave();
  state = writeSandboxSave(next);
  localBridge.restore([]);
  sandboxPhone?.close?.();
  phoneNotifier?.clear?.();
  sandboxPhone?.refresh?.();
  pendingLongPlan = null;
  nightlyActivityRequest = null;
  nightlyActivityDay = 0;
  nightlyActivityError = '';
  pendingNightNotice = null;
  renderStartScreen();
  render();
  syncInlineChat();
  await playProduceOpening();
  void ensureDailyEvent();
  void ensureDailyBundle();
  if (slotRunActive() && state.day === 1 && slotDayNow().slotIndex === 2 && !slotDayNow().log.length) {
    await returnToHub();
    app.setChatStatus(`第一天下午报到完成！今天先体验 2 个行动时段，傍晚道别后回公寓看看小手机。`);
  }
}

async function playProduceOpening() {
  const button = field('sandboxBondEpisodeBtn');
  if (app.chatState.pending) return;
  hideRetryBar('opening');
  rememberSuggestedActions([]);
  deferEventOpening = true;
  openingPlaybackBusy = true;
  if (button) button.disabled = true;
  app.stop();
  app.chatState.pending = true;
  app.setChatControlsDisabled(true);
  app.setChatStatus('正在准备第一话…', 'busy');
  let played = false;
  try {
    const location = getSandboxLocation(state.currentLocationId);
    // 每个担当的开场都和琴音一样交给 AI。嵌在酒馆里时 bridge.send 会变成 sandboxStoryPrompt。
    let normalized = null;
    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const payload = await bridge.send(buildProduceOpeningPrompt(state, { locationLabel: location.label }), { maxTokens: 12000, timeoutMs: 0 });
        normalized = normalizeChatReply(absorbEventPatch(payload?.rawText || payload?.text || '', `bond-${state.day}-${state.idolId}`), { preserveBackground: true, preserveStaging: true });
        if (!normalized.ok) throw new Error(normalized.error || '第一话没有写成可播放的 Beat。');
        break;
      } catch (error) {
        lastError = error;
        if (attempt === 0 && shouldAutoRetry(error, attempt)) continue;
        throw lastError;
      }
    }
    if (!normalized?.ok) throw new Error(normalized?.error || '第一话没有写成可播放的 Beat。');
    state = writeSandboxSave(markProduceOpeningSeen(state));
    syncInlineChat();
    app.chatState.active = true;
    app.chatState.introPending = false;
    app.chatState.idolKey = producedChatKey();
    app.elements.script.value = coerceOpeningBackgrounds(normalized.script, state.idolId);
    showPanel('home');
    document.querySelector('.sandbox-story-chrome')?.classList.add('is-visible');
    applyStageCamera('story');
    app.compile();
    await waitUntilPlaybackSettles();
    played = true;
  } catch (error) {
    const message = `第一话没写成：${describeGenerationFailure(error)}`;
    app.setChatStatus(message, 'error');
    showRetryBar({
      scope: 'opening',
      message,
      retry: () => playProduceOpening(),
    });
  } finally {
    app.chatState.pending = false;
    app.setChatControlsDisabled(false);
    if (button) button.disabled = false;
    openingPlaybackBusy = false;
    deferEventOpening = false;
    renderRetryBar();
  }
  if (played) await playPendingEventOpening();
}

function loadSandboxWorldbook() {
  worldbookLoad = (async () => {
    try {
      const loaded = await loadTavernWorldbook('初星学园');
      tavernBook = Array.isArray(loaded) ? loaded : [];
    } catch (error) {
      tavernBook = [];
      console.warn('[sandbox] 初星学园世界书没有读到', error);
    }
    return tavernBook;
  })();
  return worldbookLoad;
}

function describePlanPreview(preview) {
  if (!preview) return '';
  const labels = preview.segments.map((entry) => `${entry.label} ${entry.duration}分钟`).join('、');
  return `预计 ${formatClock(preview.startMinutes)}～${formatClock(preview.endMinutes)}：${labels}；成长 ${preview.segments.filter((entry) => entry.kind === 'lesson' || entry.kind === 'training').length} 次；初星币 +${preview.rewards.coins || 0}`;
}

let pendingLongPlan = null;
field('sandboxCustomTimeBtn')?.addEventListener('click', confirmCustomTime);
field('sandboxCustomTimeInput')?.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') confirmCustomTime();
});
field('sandboxPreviewPlanBtn')?.addEventListener('click', () => {
  const text = field('sandboxPlanInput')?.value || '';
  const parsed = parseLongPlan(text, state);
  const result = validateLongPlan(parsed, state);
  pendingLongPlan = result.ok ? parsed : null;
  field('sandboxCommitPlanBtn').disabled = !result.ok;
  field('sandboxPlanPreview').textContent = result.ok
    ? describePlanPreview(result.preview)
    : (result.errors?.[0]?.message || '计划无法执行，请调整安排。');
});
field('sandboxAiPlanBtn')?.addEventListener('click', async () => {
  const input = field('sandboxPlanInput');
  const button = field('sandboxAiPlanBtn');
  const status = field('sandboxPlanPreview');
  if (!input?.value.trim()) {
    if (status) status.textContent = '先写下你想安排的时间段。';
    return;
  }
  hideRetryBar('plan');
  button.disabled = true;
  if (status) status.textContent = '正在让 AI 整理安排…';
  try {
    let normalized = null;
    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const res = normalizeSandboxPlanReply(await requestSandboxCompletionForeground(buildSandboxPlanPrompt(state, input.value)));
        if (!res.ok) throw new Error(res.errors?.[0]?.message || 'AI 计划无法解析');
        normalized = res;
        break;
      } catch (error) {
        lastError = error;
        if (attempt === 0 && (shouldAutoRetry(error, attempt) || /无法解析/.test(String(error?.message || '')))) {
          if (status) status.textContent = 'AI 整理安排失败，正在自动重试一次…';
          continue;
        }
        throw error;
      }
    }
    if (!normalized) throw lastError || new Error('AI 计划无法解析');
    const validation = validateLongPlan(normalized.plan, state);
    pendingLongPlan = validation.ok ? normalized.plan : null;
    field('sandboxCommitPlanBtn').disabled = !validation.ok;
    if (status) status.textContent = validation.ok ? describePlanPreview(validation.preview) : (validation.errors?.[0]?.message || 'AI 计划无法执行。');
  } catch (error) {
    const errText = describeGenerationFailure(error) || String(error?.message || error);
    if (status) status.textContent = `AI 暂不可用，已保留手动预览：${errText}`;
    showRetryBar({
      scope: 'plan',
      message: `AI 整理安排失败：${errText}`,
      retry: () => { field('sandboxAiPlanBtn')?.click(); },
      locationId: state.currentLocationId,
    });
  } finally {
    button.disabled = false;
  }
});
field('sandboxCommitPlanBtn')?.addEventListener('click', async () => {
  if (!pendingLongPlan) return;
  const result = commitLongPlan(pendingLongPlan, state);
  if (!result.ok) {
    field('sandboxPanelStatus').textContent = result.errors?.[0]?.message || '长时计划无法提交。';
    return;
  }
  state = applyQuestEffects(result.state, { type: 'sync_from_timeline' });
  state = writeSandboxSave(state);
  pendingLongPlan = null;
  field('sandboxCommitPlanBtn').disabled = true;
  field('sandboxPlanPreview').textContent = '';
  render();
  field('sandboxPanelStatus').textContent = `已推进 ${result.entries.length} 段行动，时间来到 ${formatClock(state.time.clockMinutes)}。`;
  if (state.time.clockMinutes >= state.time.endMinutes) void beginNextDay(state, 0);
});

/** 道别，然后结束今天（日志里的按钮、休息日晚上的提示都走这里）。 */
async function settleTodayWithFarewell() {
  if (farewellBusy || slotBusy) return;
  if (nightlyActivityRequest) await nightlyActivityRequest;
  nightlyActivityError = '';
  hideRetryBar('night');
  showPanel('home');
  const farewellOk = await playFarewell({ onResume: () => settleTodayWithFarewell() });
  if (!farewellOk) return;
  await beginNextDay(state, 0);
}

field('sandboxSettleDayBtn')?.addEventListener('click', () => { void settleTodayWithFarewell(); });
field('sandboxRestHook')?.addEventListener('click', () => {
  const view = restHoursActive() ? restHourView(state) : null;
  if (!view || stageBusy()) return;
  if (view.over) {
    void settleTodayWithFarewell();
    return;
  }
  app.setChatStatus(`休息日的 ${view.startLabel}–${view.endLabel}：在下面说一句想做什么，或点一个选项。一轮就是一小时，今天还剩 ${view.remaining} 小时。`);
  queueMicrotask(() => field('chatInput')?.focus());
});

function storeActionResult(result) {
  const previous = result.state.currentBackground;
  state = writeSandboxSave(syncSandboxLocationBackground(applyQuestEffects(result.state, { type: 'sync_from_timeline' })));
  if (result.beatScript && previous && previous !== state.currentBackground) {
    result.beatScript = result.beatScript.split(previous).join(state.currentBackground);
  }
}

async function playActionBeat(result) {
  applyStageCamera('chat');
  let script = result.beatScript || buildActionBeat(result.action, result.state);
  if (!idolVisible(state.idolOrder, state.currentLocationId)) script = withoutIdolCast(script, state?.idolId);
  app.elements.script.value = script;
  document.querySelector('.sandbox-story-chrome')?.classList.add('is-visible');
  app.compile();
  const ready = await app.preloadPromise;
  if (ready) await app.goTo(0, { autoplay: false });
}

function produceFailureText(reason, kind) {
  if (reason === 'daily_growth_limit') return '今天的上课和训练已经到上限。';
  if (reason === 'day_end_exceeded') return '今天剩下的时间不够完成这项行动。';
  if (reason === 'low_stamina') return '体力不足，当前体力不足以进行该行动。';
  if (reason === 'wrong_location') {
    const location = getSandboxLocation(state.currentLocationId);
    return `${location.label}不适合进行${kind === 'lesson' ? '上课' : '训练'}，请先从地图切换地点。`;
  }
  return '当前行动无法执行。';
}

async function runProduceAction(kind, attribute) {
  const status = field('sandboxProduceStatus');
  if (status) delete status.dataset.spTip;
  const spActive = kind === 'training' && Boolean(currentProduceSp()[attribute]);
  const conditioned = applyConditionToTraining(state, produceActionSettlement(state.idolId, kind, attribute, state.stats, { sp: spActive }));
  const settlement = conditioned.settlement;
  if (slotRunActive()) {
    const day = slotDayNow();
    if (day.phase !== 'acting' || day.action !== 'training') {
      if (status) status.textContent = '在家教室选「训练」后才能上课或训练。';
      return;
    }
    if (Number(state.stats?.stamina) < settlement.costs.stamina) {
      if (status) status.textContent = produceFailureText('low_stamina', kind);
      return;
    }
    const spot = TRAINING_SPOTS[kind]?.[attribute];
    if (spot && getSandboxLocation(state.currentLocationId).id !== spot) moveToSpot(spot);
  }
  if (!canLocationHostAction(state.currentLocationId, kind)) {
    if (status) status.textContent = produceFailureText('wrong_location', kind);
    return;
  }
  if (Number(state.stats?.stamina) < settlement.costs.stamina) {
    if (status) status.textContent = produceFailureText('low_stamina', kind);
    return;
  }
  const label = spActive ? `${attribute} SP训练` : `${attribute}${kind === 'lesson' ? '公开课' : '训练'}`;
  // 秦谷美铃专属机制：非雨天上课/训练可能翘课溜去茶室/中庭/天台打盹
  if (isMisuzu(state.idolId)) {
    const slotIndex = slotRunActive() ? slotDayNow().slotIndex : -1;
    const skipInfo = rollMisuzuSkipClass(state, {
      kind,
      attribute,
      slotIndex,
      seed: normalizeIncidents(state.incidents).seed || state.idolId,
    });
    if (skipInfo.skipped) {
      if (status) status.textContent = '';
      await startMisuzuSkipEvent({ kind, attribute, spActive, conditioned, settlement, label, skipInfo });
      return;
    }
  }
  const result = runSandboxAction({
    kind,
    attribute,
    label,
    locationId: state.currentLocationId,
    background: state.currentBackground,
    costs: settlement.costs,
    rewards: settlement.rewards,
  }, { state });
  if (!result.ok) {
    if (status) status.textContent = produceFailureText(result.reason, kind);
    renderProduceBoard();
    return;
  }
  storeActionResult(result);
  // 这一次的成长：练哪个点、上次的收获、状态和阻碍都由前端定好，先记下来，再让 AI 写戏。
  const slotIndex = slotRunActive() ? slotDayNow().slotIndex : -1;
  const session = planTrainingSession(state, {
    kind,
    attribute,
    sp: spActive,
    seed: normalizeIncidents(state.incidents).seed || state.idolId,
    slotIndex,
    staminaAfter: state.stats?.stamina,
    tierBonus: bondPerkValue(state, 'tier'),
  });
  const grown = applyTrainingGrowth(state, session, { slotIndex, gains: gainsText(settlement.rewards) });
  state = writeSandboxSave(grown.state);
  const card = growthCardView(session, grown.entry, settlement.rewards);
  render();
  if (status) status.textContent = '';
  showPanel('home');
  showGrowthCard(card);
  const issueReveal = noteTrainingForIssues(attribute);
  // 课题暴露戏另演；没有的话，碰上的事件直接写进这段训练戏里。
  const incident = issueReveal ? null : noteActionIncident('training', { attribute });
  const trainLocation = getSandboxLocation(state.currentLocationId);
  const trainContext = {
    background: state.currentBackground,
    locationId: trainLocation.id,
    locationLabel: trainLocation.label,
    present: idolVisible(state.idolOrder, trainLocation.id),
    others: othersHere(),
  };
  const training = {
    ...trainContext,
    session,
    entry: grown.entry,
    card,
    incident,
    script: writeTrainingScene(session, grown.entry, incident, trainContext),
  };
  // 训练戏写好之前先锁住时段按钮；开场旁白最多等几秒（场景可能加载很久），然后接着演。
  issueSceneBusy = true;
  const intro = { ...result, beatScript: buildTrainingIntroBeat(state, session, { background: state.currentBackground }) };
  const introBeat = Promise.race([playActionBeat(intro), new Promise((resolve) => setTimeout(resolve, 6000))]);
  if (slotRunActive()) {
    // 奖励已经结算，先记下这个时段做完了，场景慢慢加载也不会卡住。
    completeSlot({ label, locationId: state.currentLocationId });
    const extraNotes = [conditioned.note, settlement.stressNote].filter(Boolean).join('；');
    app.setChatStatus(`${label}：${card.stepLabel}「${session.title}」。${extraNotes ? `${extraNotes}。` : ''}`);
    await introBeat;
    await playPreparedTraining(training, {
      after: () => playPreparedIssueReveal(issueReveal),
    });
    return;
  }
  await introBeat;
  await playPreparedTraining(training, {
    after: () => playPreparedIssueReveal(issueReveal, {
      onDone: async () => {
        if (state.time.clockMinutes >= state.time.endMinutes) await beginNextDay(state, 0);
      },
    }),
  });
}

async function runAction(kind) {
  if (!canLocationHostAction(state.currentLocationId, kind)) {
    const location = getSandboxLocation(state.currentLocationId);
    const status = field('sandboxPanelStatus');
    if (status) status.textContent = `${location.label}不适合进行${kind === 'lesson' ? '上课' : kind === 'training' ? '训练' : '这项行动'}，请先从地图切换地点。`;
    return false;
  }
  const result = runSandboxAction(
    { kind, locationId: state.currentLocationId, background: state.currentBackground },
    { state },
  );
  const status = field('sandboxPanelStatus');
  if (!result.ok) {
    if (status) status.textContent = `当前行动无法执行：${result.reason}`;
    return false;
  }
  storeActionResult(result);
  render();
  if (status) status.textContent = `${result.action.label}完成，时间推进到 ${formatClock(state.time.clockMinutes)}。`;
  await playActionBeat(result);
  if (state.time.clockMinutes >= state.time.endMinutes) await beginNextDay(state, 0);
  return true;
}

document.querySelectorAll('[data-panel]').forEach((button) => {
  button.addEventListener('click', () => openPanelFromNav(button.dataset.panel));
});
document.querySelectorAll('[data-action-kind]').forEach((button) => {
  button.addEventListener('click', () => {
    if (button.dataset.actionKind === 'commission') {
      showPanel('commissions');
      return;
    }
    runAction(button.dataset.actionKind);
  });
});
field('sandboxProduceActions')?.addEventListener('click', (event) => {
  const button = event.target.closest('[data-produce-kind]');
  if (!button || button.disabled) return;
  runProduceAction(button.dataset.produceKind, button.dataset.produceAttribute);
});
field('sandboxNotebookBtn')?.addEventListener('click', () => showPanel('journal'));
field('sandboxGrowthCard')?.addEventListener('click', () => { field('sandboxGrowthCard').hidden = true; showPanel('journal'); });
field('sandboxBondCard')?.addEventListener('click', () => { field('sandboxBondCard').hidden = true; showPanel('journal'); });
field('sandboxBondHook')?.addEventListener('click', () => { void playBondEpisode(); });
field('sandboxShopView')?.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button || button.disabled) return;
  if (button.dataset.shopTab) {
    shopTab = button.dataset.shopTab;
    renderShopPanel();
  } else if (button.dataset.shopBuy) buyShopItem(button.dataset.shopBuy);
  else if (button.dataset.shopGift) void giveShopGift(button.dataset.shopGift);
  else if (button.dataset.shopWear) void wearShopOutfit(button.dataset.shopWear);
  else if (button.dataset.shopGame) void playConsoleGame();
});
function phoneWorldbookEntries() {
  const text = String(readStoredFreeChatSettings().worldbook || '').trim();
  let pasted = [];
  if (text.startsWith('{') || text.startsWith('[')) {
    try { pasted = importTavernWorldbook(JSON.parse(text)); } catch { pasted = []; }
  }
  return [...(Array.isArray(tavernBook) ? tavernBook : []), ...pasted];
}

function phoneWorldbookScanHint(idol) {
  const name = String(idol || state?.idolId || '').trim();
  const score = name && name === state?.idolId
    ? Number(state?.stats?.trust) || 0
    : Number(state?.idolAffinity?.[name]) || 0;
  const tag = affinityStageTag(name, score);
  return [
    name ? `当前偶像：${name}` : '',
    `当前担当：${state?.idolId || name}`,
    tag ? `好感度阶段标签：${tag}` : '',
  ].filter(Boolean).join('\n');
}

const sandboxPhone = mountSandboxPhone({
  getClockLabel: () => phoneClockLabel(),
  onIncomingMessage: ({ idol, text }) => {
    if (!sandboxPhone?.isViewingThread?.(idol)) {
      state = writeSandboxSave({ ...state, flags: { ...state.flags, lineUnread: true } });
      renderPhoneBadge();
    }
    notifyPhoneLine(idol, text);
  },
  onThreadOpen: (idol) => phoneNotifier?.drop(idol),
  getDayLabel: () => `第${state?.day || 1}日`,
  getDispatchLabel: () => getSandboxLocation(state?.currentLocationId || 'home_classroom').label,
  onDispatch: dispatchIdolToCurrentLocation,
  getSideFeed: () => combinedPhoneFeed(),
  onSideFeedSeen: markSideFeedSeen,
  onPostLike: handleSnsPostLike,
  getPhone: () => normalizePhoneState(state?.phone, { defaultIdol: state?.idolId }),
  setPhone: (nextPhone) => {
    state = writeSandboxSave({ ...state, phone: normalizePhoneState(nextPhone, { defaultIdol: state?.idolId }) });
  },
  runAi: (task) => aiQueue.run(task, { foreground: true, label: 'LINE' }),
  getExtraContext: (targetIdol) => buildSmashPromptContext(state?.smash, { idolId: targetIdol || state?.idolId, day: state?.day || 1 }),
  getWorldbookEntries: async () => {
    await worldbookLoad;
    return phoneWorldbookEntries();
  },
  getWorldbookScanHint: (targetIdol) => phoneWorldbookScanHint(targetIdol),
  requestReply: stBridge
    ?       async ({ idol, history, extraContext, scanHint }) => {
        await worldbookLoad;
        const messages = buildPhoneLineMessages({
          idol,
          history,
          extraContext,
          worldbookEntries: phoneWorldbookEntries(),
          scanHint: scanHint || phoneWorldbookScanHint(idol),
        });
        const sys = messages[0]?.content || '';
        const convo = messages.slice(1).map((m) => `${m.role === 'assistant' ? idol : '制作人'}：${m.content}`).join('\n');
        const lastUser = [...history].reverse().find((item) => item?.role !== 'assistant');
        const spoken = String(lastUser?.text || '').trim() || '（一条消息）';
        const prompt = `${convo}\n请以${idol}的口吻回复制作人最后一条 LINE。${PHONE_LINE_FORMAT}`;
        let lastError = null;
        for (let attempt = 0; attempt < 2; attempt += 1) {
          try {
            // 静默生成：不走对话补全预设，世界书已写在 system 里。
            const raw = await stBridge.sendQuietPrompt(prompt, { system: sys, allowPresetFallback: false });
            const reply = cleanPhoneReply(raw);
            if (!reply) throw new Error('没有收到回复。');
            rememberStDialogue(`【LINE · ${idol}】制作人：${spoken}`, reply);
            return reply;
          } catch (error) {
            lastError = error;
            if (attempt === 0 && (shouldAutoRetry(error, attempt) || /没有收到回复/.test(String(error?.message || '')))) continue;
            throw error;
          }
        }
        throw lastError || new Error('没有收到回复。');
      }
    : null,
});
// 新消息横幅挂在沙盒主框里，位于顶部（盖在手机之上，不挡底部对话框）。
const phoneNotifier = mountPhoneNotifier({
  container: document.querySelector('.sandbox-home-app') || document.body,
  isSuppressed: (idol) => Boolean(sandboxPhone?.isViewingThread?.(idol)),
  onOpen: (idol) => openPhoneThread(idol),
});
field('sandboxPhoneBtn')?.addEventListener('click', () => openPhone());
field('sandboxPhoneCorner')?.addEventListener('click', () => openPhone());
field('sandboxConditionChip')?.addEventListener('click', () => {
  const condition = conditionView(state);
  if (condition) app.setChatStatus(`今日状况：${condition.title}。${condition.text}`);
});
field('sandboxPanelClose')?.addEventListener('click', () => showPanel('home'));
document.querySelectorAll('[data-map-mode]').forEach((button) => {
  button.addEventListener('click', () => {
    if (button.dataset.mapMode === mapMode) return;
    mapMode = button.dataset.mapMode;
    if (panelKind === 'map') renderMapPanel();
  });
});
field('sandboxTravelChoices')?.addEventListener('click', (event) => {
  const choice = event.target.closest('[data-travel-choice]');
  if (choice) chooseTravel(choice.dataset.travelChoice);
});
field('sandboxTravelBack')?.addEventListener('click', () => showTravelMenu('gate'));
field('sandboxTravelClose')?.addEventListener('click', hideTravelDialog);
field('sandboxTravelDialog')?.addEventListener('click', (event) => {
  if (event.target === field('sandboxTravelDialog')) hideTravelDialog();
});
field('sandboxBondEpisodeBtn')?.addEventListener('click', () => { playProduceOpening(); });
field('sandboxSuggestBtn')?.addEventListener('click', () => {
  const panel = field('sandboxSuggestPanel');
  if (!panel) return;
  panel.hidden = !panel.hidden;
  field('sandboxSuggestBtn')?.setAttribute('aria-expanded', panel.hidden ? 'false' : 'true');
});
field('sandboxStartIdols')?.addEventListener('click', (event) => {
  const button = event.target.closest('[data-idol]');
  if (!button) return;
  startIdolId = button.dataset.idol || startIdolId;
  renderStartScreen();
});
field('sandboxStartBtn')?.addEventListener('click', () => { beginProduce(); });
field('sandboxStart')?.addEventListener('click', (event) => {
  const card = event.target.closest('[data-start-mode]');
  if (card) setStartMode(card.dataset.startMode);
});
field('sandboxAreaBtn')?.addEventListener('click', openCurrentArea);
field('sandboxOrderBtn')?.addEventListener('click', () => showOrderMenu('root'));
field('sandboxOrderChoices')?.addEventListener('click', (event) => {
  const place = event.target.closest('[data-order-place]');
  const kind = event.target.closest('[data-order-kind]');
  const command = orderCommandFromChoice({
    orderKind: kind?.dataset.orderKind || '',
    orderPlace: place?.dataset.orderPlace || '',
  });
  if (!command) return;
  if (command.menu) showOrderMenu(command.menu);
  else issueIdolOrder(command);
});
field('sandboxPassTimeBtn')?.addEventListener('click', openPassDialog);
field('sandboxPassClose')?.addEventListener('click', closePassDialog);
field('sandboxPassConfirm')?.addEventListener('click', confirmPassTime);
field('sandboxPassInput')?.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') confirmPassTime();
});
document.querySelectorAll('[data-pass-minutes]').forEach((button) => {
  button.addEventListener('click', () => {
    const input = field('sandboxPassInput');
    if (input) input.value = button.dataset.passMinutes || '';
    setText('sandboxPassStatus', '');
    input?.focus();
  });
});
field('sandboxPassDialog')?.addEventListener('click', (event) => {
  if (event.target === field('sandboxPassDialog')) closePassDialog();
});
field('sandboxOrderBack')?.addEventListener('click', () => showOrderMenu('root'));
field('sandboxOrderClose')?.addEventListener('click', hideOrderDialog);
field('sandboxOrderDialog')?.addEventListener('click', (event) => {
  if (event.target === field('sandboxOrderDialog')) hideOrderDialog();
});
field('sandboxSaveSettingsBtn')?.addEventListener('click', saveSandboxSettings);
field('sandboxSettingsHomeBtn')?.addEventListener('click', returnToStartScreen);
field('sandboxApiTransport')?.addEventListener('change', syncApiTransportFields);
['sandboxApiTransport', 'sandboxTavernSource', 'sandboxTavernProxy', 'sandboxTavernPassword', 'sandboxApiBase', 'sandboxApiModel', 'sandboxApiKey', 'sandboxTtsEnabled', 'sandboxTtsProxy', 'sandboxTtsModel', 'sandboxTtsKey'].forEach((id) => {
  field(id)?.addEventListener('change', saveSandboxSettings);
});
['sandboxTaaEnabled', 'sandboxPlateSharpen'].forEach((id) => {
  field(id)?.addEventListener('change', saveSandboxPicture);
});
field('sandboxDialogueFontSize')?.addEventListener('input', () => {
  const picture = readSandboxPicture();
  applySandboxDialogueFontSize({ ...picture, dialogueFontSize: field('sandboxDialogueFontSize')?.value });
});
field('sandboxDialogueFontSize')?.addEventListener('change', saveSandboxPicture);
fillSandboxSettings();
// ---------- 调试控制台 ----------
// 直接改存档里的好感、三项能力和初星币。按 ` 键或设置里的按钮打开。
// 好感不受羁绊门槛限制（门槛只拦之后的自然增长，不会把这里改高的值压回去）。

const DEBUG_FIELDS = Object.freeze([
  Object.freeze({ id: 'trust', label: '好感', group: 'stats', key: 'trust', max: 100, steps: [-10, -1, 1, 10] }),
  Object.freeze({ id: 'stress', label: '压力', group: 'stats', key: 'stress', max: 100, steps: [-15, -5, 5, 15] }),
  Object.freeze({ id: 'Vo', label: 'Vo 声乐', group: 'stats', key: 'Vo', max: 99999, steps: [-100, -10, 10, 100] }),
  Object.freeze({ id: 'Da', label: 'Da 舞蹈', group: 'stats', key: 'Da', max: 99999, steps: [-100, -10, 10, 100] }),
  Object.freeze({ id: 'Vi', label: 'Vi 表现', group: 'stats', key: 'Vi', max: 99999, steps: [-100, -10, 10, 100] }),
  Object.freeze({ id: 'coins', label: '初星币', group: 'wallet', key: 'coins', max: 999999, steps: [-1000, -100, 100, 1000] }),
]);

function debugFieldValue(source, row) {
  return Math.round(Number(source?.[row.group]?.[row.key]) || 0);
}

function debugClamp(row, value) {
  return Math.max(0, Math.min(row.max, Math.round(Number(value) || 0)));
}

function debugStepLabel(step) {
  return step > 0 ? `+${step}` : String(step);
}

function renderDebugConsole() {
  const dialog = field('sandboxDebugDialog');
  if (!dialog) return;
  const cap = bondTrustCap(state);
  const rows = DEBUG_FIELDS.map((row) => `
    <label class="sandbox-debug-row">
      <span>${escapeHtml(row.label)}<small>0–${row.max}</small></span>
      <input type="number" min="0" max="${row.max}" step="1" data-debug-field="${row.id}" value="${debugFieldValue(state, row)}">
      <span class="sandbox-debug-steps">${row.steps.map((step) => `<button type="button" data-debug-step="${row.id}" data-step="${step}">${debugStepLabel(step)}</button>`).join('')}</span>
    </label>`).join('');
  dialog.innerHTML = `
    <form method="dialog" class="sandbox-debug-form">
      <header><div><small>DEBUG CONSOLE</small><h2 id="sandboxDebugTitle">调试控制台</h2></div><button type="button" data-debug-close aria-label="关闭">×</button></header>
      <div class="sandbox-debug-body">
        <p class="sandbox-debug-meta">第 ${state.day} 日 · ${escapeHtml(formatTimeLabel(state.time?.clockMinutes))} · ${escapeHtml(producedShortLabel())}${cap < 100 ? ` · 好感门槛 ${cap}（下一话羁绊剧情），这里改的值不受门槛限制` : ''}</p>
        ${rows}
        <p class="sandbox-debug-status" data-debug-status></p>
      </div>
      <footer><button type="button" data-debug-reset>撤销修改</button><button type="button" class="is-primary" data-debug-apply>应用</button></footer>
    </form>`;
}

function openDebugConsole() {
  const dialog = field('sandboxDebugDialog');
  if (!dialog || dialog.open) return;
  renderDebugConsole();
  dialog.showModal();
  dialog.querySelector('[data-debug-field]')?.select();
}

function applyDebugConsole() {
  const dialog = field('sandboxDebugDialog');
  if (!dialog) return;
  const next = { ...state, stats: { ...state.stats }, wallet: { ...state.wallet } };
  const changes = [];
  for (const row of DEBUG_FIELDS) {
    const input = dialog.querySelector(`[data-debug-field="${row.id}"]`);
    if (!input) continue;
    const value = debugClamp(row, input.value);
    input.value = String(value);
    const before = debugFieldValue(state, row);
    if (value === before) continue;
    next[row.group][row.key] = value;
    changes.push(`${row.label} ${before}→${value}`);
  }
  const status = dialog.querySelector('[data-debug-status]');
  if (!changes.length) {
    if (status) status.textContent = '没有改动。';
    return;
  }
  // 绕过羁绊门槛直接存（writeSaveRaw），调试时可以把好感拉到任意值。
  state = writeSaveRaw(next);
  render();
  if (status) status.textContent = `已应用：${changes.join('，')}。`;
  app.setChatStatus(`调试：${changes.join('，')}。`);
}

field('sandboxDebugOpenBtn')?.addEventListener('click', openDebugConsole);
field('sandboxDebugDialog')?.addEventListener('click', (event) => {
  const dialog = field('sandboxDebugDialog');
  const button = event.target.closest('button');
  if (!button || !dialog) return;
  if (button.matches('[data-debug-close]')) dialog.close();
  else if (button.matches('[data-debug-apply]')) applyDebugConsole();
  else if (button.matches('[data-debug-reset]')) renderDebugConsole();
  else if (button.dataset.debugStep) {
    const row = DEBUG_FIELDS.find((item) => item.id === button.dataset.debugStep);
    const input = dialog.querySelector(`[data-debug-field="${button.dataset.debugStep}"]`);
    if (row && input) input.value = String(debugClamp(row, Number(input.value) + Number(button.dataset.step)));
  }
});
field('sandboxDebugDialog')?.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && event.target.matches?.('[data-debug-field]')) {
    event.preventDefault();
    applyDebugConsole();
  }
});
document.addEventListener('keydown', (event) => {
  if (event.code !== 'Backquote' || event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target;
  if (target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
  event.preventDefault();
  const dialog = field('sandboxDebugDialog');
  if (dialog?.open) dialog.close();
  else openDebugConsole();
});

function downloadTextFile(filename, content, mimeType = 'application/json;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function setSaveTransferStatus(message, isError = false) {
  const note = field('sandboxSaveTransferStatus');
  if (note) note.textContent = message;
  const panelStatus = field('sandboxPanelStatus');
  if (panelStatus) panelStatus.textContent = message;
  app.setChatStatus(message, isError ? 'error' : '');
}

function buildCurrentSaveBundle() {
  const location = getSandboxLocation(state.currentLocationId);
  const aiContext = buildSandboxAiContext(state, { locationLabel: location.label });
  return exportSandboxSaveBundle(state, {
    storage: localStorage,
    locationLabel: location.label,
    aiContext,
    phone: normalizePhoneState(state?.phone, { defaultIdol: state?.idolId }),
  });
}

function exportCurrentSave() {
  const bundle = buildCurrentSaveBundle();
  const filename = formatSaveFilename(state, 'json');
  downloadTextFile(filename, JSON.stringify(bundle, null, 2), 'application/json;charset=utf-8');
  const { counts } = bundle.meta;
  setSaveTransferStatus(
    `已导出完整存档（${bundle.meta.idolId} · 第 ${bundle.meta.day} 日 · 含 ${counts.chatTurns} 条对话、${counts.dayMemories} 日记忆、${counts.phoneMessages} 条手机消息与可读上下文）。`,
  );
  return bundle;
}

function exportReadableContext() {
  const bundle = buildCurrentSaveBundle();
  const filename = formatSaveFilename(state, 'md');
  downloadTextFile(filename, bundle.readableContext.markdown, 'text/markdown;charset=utf-8');
  setSaveTransferStatus(`已导出可读上下文（${filename}），包含档案、记忆、对话、初星圈、手机 LINE 与当前 AI 上下文。`);
  return bundle.readableContext.markdown;
}

function resetTransientRuntimeState() {
  app.stop();
  hideRetryBar();
  pendingLongPlan = null;
  nightlyActivityRequest = null;
  nightlyActivityDay = 0;
  nightlyActivityError = '';
  pendingNightNotice = null;
  greetingRequest = null;
  greetingWaitsForMemory = 0;
  dayMemoryRequest = null;
  eventPlanRequest = null;
  eventOpeningRequest = null;
  deferEventOpening = false;
  commissionRequest = null;
  commissionSceneRequest = null;
  sideStoryRequest = null;
  sideGuideRequestedDay = 0;
  sideSceneBusy = false;
  slotBusy = false;
  issueSceneBusy = false;
  farewellBusy = false;
  bondBusy = false;
  shopBusy = false;
  orderBusy = false;
  outingBusy = false;
  milestoneBusy = false;
  if (debutFlow?.phase === 'live_playing') closeDebutLiveModal();
  closeDebutResultModal();
  debutFlow = null;
  debutCardKey = '';
  outingUseFallback = false;
  issueNotice = null;
  shopMarkupCache = '';
  bondMarkupCache = '';
  journalMarkupCache = '';
  growthMarkupCache = '';
  calendarMarkupCache = '';
  outingCardKey = '';
  slotChooserKey = '';
  const commitBtn = field('sandboxCommitPlanBtn');
  if (commitBtn) commitBtn.disabled = true;
  const planPreview = field('sandboxPlanPreview');
  if (planPreview) planPreview.textContent = '';
}

function importSavePayload(input) {
  const imported = applySandboxSaveImport(input, localStorage);
  if (!imported.ok) {
    setSaveTransferStatus(`存档读取失败：${imported.error}`, true);
    return imported;
  }
  resetTransientRuntimeState();
  state = writeSaveRaw(imported.state);
  startIdolId = state.idolId;
  localBridge.restore(state.chatHistory);
  sandboxPhone?.close?.();
  phoneNotifier?.clear?.();
  sandboxPhone?.refresh?.();
  syncInlineChat();
  const restoredLocation = getSandboxLocation(state.currentLocationId);
  applyStageCamera(restoredLocation.id === 'home_classroom' ? 'home' : 'outing', restoredLocation.id);
  const reopened = presenceOpening(state);
  app.elements.script.value = reopened.script;
  document.querySelector('.sandbox-story-chrome')?.classList.add('is-visible');
  app.compile();
  const reopenPreload = app.preloadPromise;
  reopenPreload?.then((ready) => (ready && app.preloadPromise === reopenPreload ? app.goTo(0, { autoplay: false }) : undefined)).catch(() => {});
  const pendingOptions = state.commissions?.pending?.options;
  rememberSuggestedActions(pendingOptions?.length === 4 ? pendingOptions : state.suggestedActions);
  showPanel('home');
  render();
  renderStartScreen();
  if (produceRunStarted(state)) {
    void ensureDailyEvent();
    void ensureDailyBundle();
    if (state.outing && state.outing.stage !== 'done' && sameSceneGroup(state.currentLocationId, state.outing.locationId)) {
      void continueOuting();
    }
  }
  const { counts } = imported.meta;
  setSaveTransferStatus(
    `已完整读取存档：${state.idolId} · 第 ${state.day} 日 · 含 ${counts.chatTurns} 条对话、${counts.dayMemories} 日记忆、${counts.phoneMessages} 条手机消息。`,
  );
  return imported;
}

function triggerImportSavePicker() {
  const input = field('sandboxImportSaveInput');
  if (!input) return;
  input.value = '';
  input.click();
}

field('sandboxExportSaveBtn')?.addEventListener('click', () => { exportCurrentSave(); });
field('sandboxExportContextBtn')?.addEventListener('click', () => { exportReadableContext(); });
field('sandboxImportSaveBtn')?.addEventListener('click', () => { triggerImportSavePicker(); });
field('sandboxStartImportBtn')?.addEventListener('click', () => { triggerImportSavePicker(); });
field('sandboxImportSaveInput')?.addEventListener('change', async (event) => {
  const file = event.target?.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    importSavePayload(text);
  } catch (error) {
    setSaveTransferStatus(`无法读取存档文件：${error?.message || error}`, true);
  } finally {
    if (event.target) event.target.value = '';
  }
});

field('sandboxResetBtn')?.addEventListener('click', () => {
  clearSandboxSave();
  localBridge.restore([]);
  resetTransientRuntimeState();
  state = createSandboxState({ idolId: startIdolId || '藤田琴音' });
  writeSandboxSave(state);
  sandboxPhone?.close?.();
  sandboxPhone?.refresh?.();
  showPanel('home');
  render();
  renderStartScreen();
  setSaveTransferStatus('沙盒存档与手机聊天记录已全部重置。');
});

field('sandboxPresenceBtn')?.addEventListener('click', () => {
  renderCampusPresence();
  if (isSandboxCampusLocation(state.currentLocationId)) field('sandboxPresenceDialog')?.showModal();
});
field('sandboxPresenceClose')?.addEventListener('click', () => field('sandboxPresenceDialog')?.close());
field('sandboxEventHook')?.addEventListener('click', () => showPanel('journal'));
field('sandboxEventRetryBtn')?.addEventListener('click', () => retryDailyEvent());
field('sandboxSlotChooser')?.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button || button.disabled) return;
  if (button.dataset.slotCompanion) void chooseCompanionMode(button.dataset.slotCompanion);
  else if (button.dataset.slotAction) void startSlot(button.dataset.slotAction);
  else if (button.dataset.slotBond) void playBondEpisode();
  else if (button.dataset.slotGame) void playConsoleGame();
  else if (button.dataset.slotInvite === 'accept') void playInvite();
  else if (button.dataset.slotInvite === 'decline') declineSlotInvite();
  else if (button.dataset.slotNight === 'retry') deliverNightlySns({ retry: true });
  else if (button.dataset.slotNight === 'smash') openNightSmashFreePlay();
  else if (button.dataset.slotNight === 'phone') openPhone();
  else if (button.dataset.slotNight === 'shop') showPanel('shop');
  else if (button.dataset.slotNight === 'end') void endSlotDay();
});
field('sandboxJournalEntries')?.addEventListener('click', (event) => {
  const button = event.target.closest('[data-side-retry]');
  if (!button) return;
  button.disabled = true;
  button.textContent = '正在重新生成…';
  void regenerateSideStories();
});
field('sandboxOutingCard')?.addEventListener('click', (event) => {
  const button = event.target.closest('[data-outing-choice]');
  if (button && !button.disabled) void chooseOutingOption(Number(button.dataset.outingChoice));
});
field('sandboxDebutCard')?.addEventListener('click', (event) => {
  const cheerBtn = event.target.closest('[data-debut-cheer]');
  if (cheerBtn) {
    const choice = DEBUT_CHEER_CHOICES[Number(cheerBtn.dataset.debutCheer)] || DEBUT_CHEER_CHOICES[0];
    void advanceDebutToWaitingRoom(choice);
    return;
  }
  if (event.target.closest('[data-debut-launch-live]')) {
    launchDebutLiveStage();
    return;
  }
  if (event.target.closest('[data-debut-skip-live]')) {
    announceDebutResult();
  }
});
field('sandboxDebutCard')?.addEventListener('submit', (event) => {
  if (!event.target.matches('[data-debut-cheer-form]')) return;
  event.preventDefault();
  const input = event.target.querySelector('[data-debut-cheer-input]');
  const line = String(input?.value || '').trim() || DEBUT_CHEER_CHOICES[0];
  void advanceDebutToWaitingRoom(line);
});
field('sandboxMisuzuSkipCard')?.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-misuzu-skip-choice]');
  if (btn && !btn.disabled) void resolveMisuzuSkipChoice(btn.dataset.misuzuSkipChoice);
});
field('sandboxLiveRetryBtn')?.addEventListener('click', () => {
  launchDebutLiveStage();
});
field('sandboxLiveSkipBtn')?.addEventListener('click', () => {
  closeDebutLiveModal();
  announceDebutResult();
});
field('sandboxDebutResultModal')?.addEventListener('click', (event) => {
  if (event.target.closest('[data-debut-enter-aftermath]')) {
    void playDebutResultScene();
  }
});
window.addEventListener('message', handleDebutLiveMessage);
field('sandboxSlotEndBtn')?.addEventListener('click', (event) => {
  const mode = event.currentTarget.dataset.mode;
  if (mode === 'cancel') void cancelSlot();
  else if (mode === 'milestone') void playMilestone();
  else void endSlot();
});
// 对话播完、聊天回复结束这类时刻不一定会 render，定时刷新时段按钮的显隐。
setInterval(() => {
  if (document.visibilityState === 'visible') renderSlotUi();
}, 500);
field('sandboxSideStoryHook')?.addEventListener('click', (event) => {
  const id = event.currentTarget.dataset.sideStoryId;
  if (id) void playSideStory(id);
});

syncInlineChat();
const opening = presenceOpening(state);
const savedOrder = normalizeIdolOrder(state.idolOrder);
if (opening.order.mode !== savedOrder.mode || opening.order.locationId !== savedOrder.locationId) {
  state = writeSandboxSave({ ...state, idolOrder: opening.order });
}
app.elements.script.value = opening.script;
app.compile();
const initialPreload = app.preloadPromise;
initialPreload?.then((ready) => {
  if (ready && app.preloadPromise === initialPreload) return app.goTo(0, { autoplay: false });
  return undefined;
}).catch(() => {});
render();
renderStartScreen();
showPanel(panelKind);
if (stBridge) stBridge.requestHostState();
loadSandboxWorldbook();
if (produceRunStarted(state)) {
  void ensureDailyEvent();
  void ensureDailyBundle();
  if (slotRunActive() && slotDayNow().phase === 'choose') {
    const hereId = getSandboxLocation(state.currentLocationId).id;
    if (slotDayNow().slotIndex >= NIGHT_INDEX && hereId !== NIGHT_LOCATION_ID) void returnToNightHome();
    else if (slotDayNow().slotIndex < NIGHT_INDEX && hereId !== HUB_LOCATION_ID) void returnToHub();
  }
  if (state.outing && state.outing.stage !== 'done' && sameSceneGroup(state.currentLocationId, state.outing.locationId)) void continueOuting();
}

window.hatsuSandboxHome = {
  app,
  get state() { return state; },
  refresh() {
    state = readSandboxSave();
    localBridge.restore(state.chatHistory);
    sandboxPhone?.refresh?.();
    render();
    renderStartScreen();
    return state;
  },
  resetSave() {
    clearSandboxSave();
    localBridge.restore([]);
    resetTransientRuntimeState();
    state = createSandboxState({ idolId: '藤田琴音' });
    writeSandboxSave(state);
    sandboxPhone?.close?.();
    sandboxPhone?.refresh?.();
    render();
    renderStartScreen();
    return state;
  },
  exportSave() {
    return buildCurrentSaveBundle();
  },
  exportReadableContext() {
    return buildCurrentSaveBundle().readableContext;
  },
  importSave(input) {
    return importSavePayload(input);
  },
  validateAction(kind) {
    return validateAction(state, { kind });
  },
  selectLocation,
  aiQueue,
  settleDay() {
    const result = settleSandboxDay(state, { staminaRecovery: 20 + bondPerkValue(state, 'rest') });
    state = writeSandboxSave(result.state);
    render();
    return result;
  },
};

window.addEventListener('beforeunload', () => { responsiveLayout.disconnect(); mapView?.dispose(); bridge.dispose(); app.dispose(); }, { once: true });

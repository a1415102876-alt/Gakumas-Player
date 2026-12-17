import { beatVoiceFingerprint, canExportBeatVoice, getExportedBeatVoice, listBeatJobs, listExportedBeatVoices, loadBeatJob, normalizeBeatJobName, synthesizeBeatVoice, writeExportedBeatVoice } from './beat-local-jobs.js?v=20261214-browser-jobs-v1';
import { actorPoseFromObject, cameraPoseFromObject } from './scene-free-look.js?v=20261102-actor-pose-v1';
import { BeatPlayerApp } from './beat-player.js?v=20261214-editor-player-v1';
import { beatBackgroundLabel } from './beat-background-labels.js';
import { BEAT_BGM_STOP, loadBeatAudioCatalog } from './beat-audio.js';
import { BEAT_BACKGROUND_NAMES } from './beat-backgrounds.js?v=20261017-browser-cache-v1';
import { BEAT_SCENE_ASSETS } from './beat-scene-assets.js?v=20261027-scene-library-v1';
import { BEAT_CUES, BEAT_EFFECTS, BEAT_FACES, BEAT_OVERLAYS, BEAT_POSITIONS, BEAT_SHOTS, BEAT_CAMERA_PRESETS, BEAT_SPEAKER_NAMES, beatActorId } from './beat-player-core.js?v=20261214-editor-player-v1';
import { BEAT_BODY_CUE_SPECS, BEAT_CUE_ALIASES, BEAT_KEEP_CUE, beatMotionFileKey, isBeatMotionFile, isBeatPairedCue } from './beat-cues.js?v=20261212-seated-posture-v1';
import { MOTION_BUCKETS } from './core.js?v=20261011-stage-cue-rules-v4';
import { createEditorBeat, cloneEditorBeat, editorPlaybackEntries, moveBeat, parseBeatEditorSource, serializeBeatEditorScript, updateBeat, validateEditorDocument } from './beat-editor-model.js?v=20261214-editor-player-v1';
import { createActorPoseGizmo } from './beat-actor-gizmo.js?v=20261103-actor-gizmo-v1';
import { deleteCustomBackgroundItem, listCustomBackgrounds, prepareCustomBackgroundFile, saveCustomBackgroundItem } from './custom-background.js?v=20261112-custom-background-v3';
import { FORMATION_IDS } from './stage-formation.js';
import { CAMERA_MOTION_IDS } from './stage-camera-motion.js';
import { locationSpots, sceneFamily } from './stage-location-presets.js?v=20261208-location-spots-v1';
import { OUTFIT_GROUPS, OUTFIT_SHOP_ITEMS } from './sandbox/sandbox-shop-outfits.js?v=20261202-all-outfits-v1';

const qs = (id) => document.getElementById(id);
const unique = (values) => [...new Set((values || []).map(value => String(value ?? '').trim()).filter(Boolean))];
const CUE_LABELS = Object.freeze({
    ...BEAT_CUE_ALIASES,
    'talk-neutral': '平静说话', 'talk-inspecting': '打量着说话', 'talk-excited': '兴奋说话', 'talk-concerned': '担心着说话', 'talk-proud': '抱胸说话',
    greet: '尊敬鞠躬', akkanbe: '做鬼脸', kakutou: '格斗姿势', niramu: '瞪视', tanoshimu: '享受', yarukinashi: '没干劲',
});
const withId = (name, id) => (name && name !== id ? `${name} ${id}` : id);
const motionCatalog = [];
const motionByKey = new Map();
const labelFor = (value) => {
    const key = String(value ?? '');
    const fixed = { auto: '自动', camera: '镜头', none: '无' };
    if (fixed[key]) return fixed[key];
    if (BEAT_SPEAKER_NAMES[key]) return withId(BEAT_SPEAKER_NAMES[key], key);
    const motion = motionByKey.get(beatMotionFileKey(key));
    if (motion) return withId(motion.title, motion.label);
    return withId(CUE_LABELS[key], key);
};
const clone = (value) => JSON.parse(JSON.stringify(value));
const EDITOR_SOURCE_KEY = 'hatsuBeatEditorSource';
const EDITOR_NAME_KEY = 'hatsuBeatEditorName';
const EDITOR_RESULT_KEY = 'hatsuBeatEditorResult';
const EDITOR_RESULT_NAME_KEY = 'hatsuBeatEditorResultName';
const PREVIEW_SETTINGS_KEY = 'hatsuBeatEditorPreviewSettings';
const DEFAULT_PREVIEW_SETTINGS = Object.freeze({ stageWidth: 900, dialogueWidth: 760 });
let customBackgroundRecords = [];
const customPreviewUrls = new Map();
const CUSTOM_BACKGROUND_ID = /^custom[1-9]\d*$/iu;

const elementMap = {
    stage: qs('beatEditorStage'), background: qs('beatEditorStageBackground'), script: qs('beatScript'),
    dialogueCard: qs('beatEditorDialogueCard'), portrait: qs('beatEditorSpeakerPortrait'), choices: qs('beatEditorChoices'), choiceList: qs('beatEditorChoiceList'),
    play: qs('beatEditorPlay'), previous: qs('beatEditorPrevious'), next: qs('beatEditorNext'), stop: qs('beatEditorStop'), auto: qs('beatEditorAuto'),
    progress: qs('beatEditorProgress'), speaker: qs('beatEditorSpeaker'), text: qs('beatEditorText'), shot: qs('beatEditorShotPreview'), status: qs('beatEditorStatus'),
    diagnostics: qs('beatDiagnostics'),
};

const state = {
    document: parseBeatEditorSource(sessionStorage.getItem(EDITOR_SOURCE_KEY) || ''),
    scriptName: sessionStorage.getItem(EDITOR_NAME_KEY) || '',
    jobActionPending: false,
    selectedIndex: 0,
    undo: [],
    redo: [],
    dirty: false,
    previewToken: 0,
    previewSettings: loadPreviewSettings(),
};
if (!state.document.beats.length) state.document = { ...state.document, beats: [createEditorBeat()], source: '' };

let previewTimer = 0;
let previewSilent = true;
let previewNeedsResources = true;
let savedVoiceCatalog = null;
let savedVoiceSelection = null;
let savedVoiceRender = 0;
let savedJobsVersion = 0;
let previewPreservesBeatAudio = true;
let audioCatalog = { bgm: [], sfx: [] };

function clampPreviewWidth(value, fallback, min, max) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.min(max, Math.max(min, Math.round(number / 20) * 20)) : fallback;
}

function loadPreviewSettings() {
    try {
        const raw = JSON.parse(localStorage.getItem(PREVIEW_SETTINGS_KEY) || '{}');
        return {
            stageWidth: clampPreviewWidth(raw.stageWidth, DEFAULT_PREVIEW_SETTINGS.stageWidth, 620, 1600),
            dialogueWidth: clampPreviewWidth(raw.dialogueWidth, DEFAULT_PREVIEW_SETTINGS.dialogueWidth, 420, 1320),
        };
    } catch {
        return { ...DEFAULT_PREVIEW_SETTINGS };
    }
}

function savePreviewSettings() {
    try { localStorage.setItem(PREVIEW_SETTINGS_KEY, JSON.stringify(state.previewSettings)); } catch { /* embedded previews may deny storage */ }
}

function applyPreviewSettings() {
    const stage = qs('beatEditorStage');
    if (stage) {
        stage.style.setProperty('--editor-stage-width', `${state.previewSettings.stageWidth}px`);
        stage.style.setProperty('--editor-dialogue-width', `${state.previewSettings.dialogueWidth}px`);
    }
    const stageField = qs('beatEditorStageWidth');
    const dialogueField = qs('beatEditorDialogueWidth');
    const stageValue = qs('beatEditorStageWidthValue');
    const dialogueValue = qs('beatEditorDialogueWidthValue');
    if (stageField) stageField.value = String(state.previewSettings.stageWidth);
    if (dialogueField) dialogueField.value = String(state.previewSettings.dialogueWidth);
    if (stageValue) stageValue.textContent = `${state.previewSettings.stageWidth}px`;
    if (dialogueValue) dialogueValue.textContent = `${state.previewSettings.dialogueWidth}px`;
    requestAnimationFrame(() => {
        for (const entry of app?.director?.allEntries?.() || []) {
            if (entry.present) entry.player?.renderFrame?.();
        }
        app?.scenePool?.activePlayer?.renderFrame?.();
    });
}

function updatePreviewSetting(key, value) {
    const [min, max] = key === 'stageWidth' ? [620, 1600] : [420, 1320];
    state.previewSettings[key] = clampPreviewWidth(value, DEFAULT_PREVIEW_SETTINGS[key], min, max);
    savePreviewSettings();
    applyPreviewSettings();
}

const options = {
    speaker: Object.keys(BEAT_SPEAKER_NAMES),
    cue: unique(BEAT_CUES), face: unique(BEAT_FACES), overlay: unique(BEAT_OVERLAYS), effects: unique(BEAT_EFFECTS),
    position: unique(BEAT_POSITIONS), shot: unique(BEAT_SHOTS), camera: unique(BEAT_CAMERA_PRESETS),
    look: ['auto', 'camera', 'producer', ...Object.keys(BEAT_SPEAKER_NAMES)], wait: ['text', 'none', 'voice'],
    background: unique([...BEAT_BACKGROUND_NAMES, ...(BEAT_SCENE_ASSETS || []).map(item => item?.name)]),
};

function pushHistory() {
    state.undo.push(editorHistorySnapshot());
    if (state.undo.length > 40) state.undo.shift();
    state.redo = [];
}

function setDirty(value = true) {
    state.dirty = Boolean(value); state.document.dirty = state.dirty;
    const node = qs('beatEditorDirty'); if (node) { node.textContent = state.dirty ? '未保存修改' : '未修改'; node.dataset.state = state.dirty ? 'dirty' : 'clean'; }
    qs('beatEditorUndoBtn').disabled = !state.undo.length; qs('beatEditorRedoBtn').disabled = !state.redo.length;
}

function setStatus(message, level = '') {
    const node = qs('beatEditorPreviewStatus'); if (node) { node.textContent = message; node.dataset.level = level; }
    const footer = qs('beatEditorStatus'); if (footer) footer.textContent = message;
}

function populateSelect(select, values, includeBlank = false, optionLabel = labelFor) {
    if (!select) return;
    select.replaceChildren();
    if (includeBlank) select.append(new Option('（无）', ''));
    values.forEach(value => select.append(new Option(optionLabel(value), value)));
}

function refreshBackgroundOptions() {
    const select = qs('beatEditorBackground');
    if (!select) return;
    const selected = select.value || state.document.beats[state.selectedIndex]?.background || '';
    options.background = unique([
        ...BEAT_BACKGROUND_NAMES,
        ...(BEAT_SCENE_ASSETS || []).map(item => item?.name),
        ...customBackgroundRecords.map(record => record.id),
        ...state.document.beats.map(beat => beat.background).filter(value => CUSTOM_BACKGROUND_ID.test(String(value || ''))),
    ]);
    populateSelect(select, options.background, true, beatBackgroundLabel);
    select.options[0].label = '（沿用上一段场景）';
    if (selected) select.value = selected;
}

function renderCustomBackgroundLibrary() {
    const list = qs('beatEditorCustomList');
    if (!list) return;
    customPreviewUrls.forEach(url => URL.revokeObjectURL(url));
    customPreviewUrls.clear();
    list.replaceChildren();
    if (!customBackgroundRecords.length) {
        list.append(Object.assign(document.createElement('span'), { className: 'editor-custom-empty', textContent: '尚未上传 Custom 图。' }));
        refreshBackgroundOptions();
        return;
    }
    const fragment = document.createDocumentFragment();
    for (const record of customBackgroundRecords) {
        const card = document.createElement('article');
        card.className = 'editor-custom-card';
        const image = document.createElement('img');
        image.alt = `${record.id} 本地背景预览`;
        image.loading = 'lazy';
        const url = URL.createObjectURL(record.blob);
        customPreviewUrls.set(record.id, url);
        image.src = url;
        const body = document.createElement('div');
        body.className = 'editor-custom-card-body';
        body.innerHTML = `<code></code><span class="editor-custom-card-actions"><button type="button" data-custom-action="select" data-custom-id="${record.id}">选用</button><button type="button" data-custom-action="delete" data-custom-id="${record.id}" aria-label="删除 ${record.id}">删</button></span>`;
        body.querySelector('code').textContent = record.id;
        card.append(image, body);
        fragment.append(card);
    }
    list.append(fragment);
    refreshBackgroundOptions();
}

async function refreshCustomBackgroundLibrary() {
    try {
        customBackgroundRecords = await listCustomBackgrounds();
        await app.setCustomBackgrounds(customBackgroundRecords);
        renderCustomBackgroundLibrary();
    } catch (error) {
        setStatus(`Custom 图仓库读取失败：${error?.message || error}`, 'warn');
    }
}

async function uploadCustomBackground() {
    const input = qs('beatEditorCustomFile');
    const file = input?.files?.[0];
    if (!file) return;
    setStatus(`正在处理 ${file.name}…`);
    try {
        const prepared = await prepareCustomBackgroundFile(file);
        const record = await saveCustomBackgroundItem({ blob: prepared.blob, name: file.name, width: prepared.width, height: prepared.height });
        await refreshCustomBackgroundLibrary();
        mutate({ background: record.id });
        setStatus(`已保存 ${record.id}，并应用到当前 Beat。`);
    } catch (error) {
        setStatus(`Custom 图片保存失败：${error?.message || error}`, 'warn');
    } finally {
        if (input) input.value = '';
    }
}

function motionFileOption(item) {
    const suffix = item.character && item.character !== 'cmmn' ? ` · ${item.character}` : '';
    const option = new Option(`${item.title}${suffix} ${item.label}`, item.label);
    option.dataset.key = beatMotionFileKey(item.label);
    return option;
}

function renderMotionFiles() {
    const select = qs('beatEditorMotionFile');
    if (!select) return;
    const bucket = qs('beatEditorMotionBucket')?.value || 'all';
    const query = (qs('beatEditorMotionSearch')?.value || '').trim().toLowerCase();
    const current = beatMotionFileKey(qs('beatEditorMotionName')?.value || state.document.beats[state.selectedIndex]?.cue);
    const items = motionCatalog.filter(item => (bucket === 'all' || item.bucket === bucket)
        && (!query || item.label.toLowerCase().includes(query) || item.title?.toLowerCase().includes(query)));
    const placeholder = !motionCatalog.length ? '动作列表载入中'
        : items.length ? '（从列表选择原文件）' : '（没有匹配的动作）';
    select.replaceChildren(new Option(placeholder, ''), ...items.map(motionFileOption));
    const match = [...select.options].find(option => option.dataset.key && option.dataset.key === current);
    select.value = match ? match.value : '';
}

function syncMotionPicker(cue) {
    const file = isBeatMotionFile(cue);
    const name = qs('beatEditorMotionName');
    if (name && document.activeElement !== name) name.value = file ? cue : '';
    const cueSelect = qs('beatEditorCue');
    if (cueSelect && file) {
        if (![...cueSelect.options].some(option => option.value === cue)) cueSelect.append(new Option(labelFor(cue), cue));
        cueSelect.value = cue;
    }
    const select = qs('beatEditorMotionFile');
    const match = select && [...select.options].find(option => option.dataset.key === beatMotionFileKey(file ? cue : ''));
    if (select) select.value = match ? match.value : '';
}

function renderFaceFiles() {
    const select = qs('beatEditorFaceFile');
    if (!select) return;
    const items = motionCatalog.filter(item => item.bucket === 'faceOnly');
    select.replaceChildren(new Option(items.length ? '（不另选表情文件）' : '表情列表载入中', ''), ...items.map(motionFileOption));
    syncFaceFile(state.document.beats[state.selectedIndex]?.face);
}

function syncFaceFile(face) {
    const select = qs('beatEditorFaceFile');
    if (!select) return;
    const key = beatMotionFileKey(isBeatMotionFile(face) ? face : '');
    const match = [...select.options].find(option => option.dataset.key && option.dataset.key === key);
    select.value = match ? match.value : '';
}

function cueKeepsSeparateFace(cue) {
    const token = String(cue || '').trim().toLowerCase();
    if (!token) return false;
    if (isBeatPairedCue(token)) return true;
    if (isBeatMotionFile(cue)) return motionByKey.get(beatMotionFileKey(cue))?.bucket !== 'faceOnly';
    return token === 'talk' || token === 'shy' || Boolean(BEAT_BODY_CUE_SPECS[token]);
}

function applyMotionFile(label) {
    const entry = motionByKey.get(beatMotionFileKey(label));
    const beat = state.document.beats[state.selectedIndex];
    if (entry?.bucket === 'faceOnly' && cueKeepsSeparateFace(beat?.cue)) {
        mutate({ face: label });
        return;
    }
    mutate({ cue: label });
}

async function loadMotionCatalog() {
    try {
        const response = await fetch(new URL('./gakumas-motion-map.json?v=20261111-hkne-motions-v1', import.meta.url));
        if (!response.ok) throw new Error(response.statusText);
        const map = await response.json();
        motionCatalog.length = 0;
        motionByKey.clear();
        for (const bucket of map.buckets || []) {
            for (const family of bucket.families || []) {
                for (const item of family.items || []) {
                    if (!item?.label && !item?.stem) continue;
                    const entry = { bucket: bucket.id, bucketLabel: bucket.label || bucket.id, title: item.title || item.label, label: item.label || item.stem, character: item.character || '' };
                    motionCatalog.push(entry);
                    motionByKey.set(beatMotionFileKey(entry.label), entry);
                }
            }
        }
        const bucketSelect = qs('beatEditorMotionBucket');
        if (bucketSelect) {
            const counts = new Map();
            motionCatalog.forEach(item => counts.set(item.bucket, (counts.get(item.bucket) || 0) + 1));
            bucketSelect.replaceChildren(new Option(`全部分类 ${motionCatalog.length}`, 'all'));
            for (const bucket of map.buckets || []) {
                if (!counts.get(bucket.id)) continue;
                bucketSelect.append(new Option(`${MOTION_BUCKETS[bucket.id]?.label || bucket.label || bucket.id} ${counts.get(bucket.id)}`, bucket.id));
            }
        }
        renderMotionFiles();
        renderFaceFiles();
        renderAll();
    } catch (error) {
        const select = qs('beatEditorMotionFile');
        if (select) select.replaceChildren(new Option('动作列表读取失败，可手动填写文件名', ''));
        setStatus(`完整动作列表读取失败：${error?.message || error}`, 'warn');
    }
}

const STAGING_RELATIONSHIP_OPTIONS = Object.freeze([
    ['', '默认'],
    ['talking', '面对面交谈 talking'],
    ['address_camera', '面向制作人/镜头 address_camera'],
    ['front_back', '前后纵深 front_back'],
    ['one_vs_two', '一对二 one_vs_two'],
]);
const STAGING_TRANSITION_OPTIONS = Object.freeze([
    ['', '默认'],
    ['glide_cut', '平滑滑切 glide_cut'],
    ['whip_pan', '快速甩镜 whip_pan'],
    ['none', '直接硬切 none'],
]);
const OUTFIT_GROUP_LABEL = new Map(OUTFIT_GROUPS.map(g => [g.id, g.label]));

function populatePairs(select, pairs) {
    if (!select) return;
    select.replaceChildren(...pairs.map(([val, text]) => new Option(text, val)));
}

function effectiveBackgroundForIndex(index) {
    for (let i = index; i >= 0; i -= 1) {
        const bg = String(state.document.beats[i]?.background || '').trim();
        if (bg && bg.toLowerCase() !== 'none') return bg;
    }
    return '';
}

function renderCostumeOptions(beat) {
    const select = qs('beatEditorCostumeSelect');
    if (!select) return;
    const speakerName = BEAT_SPEAKER_NAMES[beat?.speaker] || beat?.speaker || '';
    const actorId = beatActorId(beat?.speaker);
    const items = speakerName ? OUTFIT_SHOP_ITEMS.filter(item => item.idols?.includes(speakerName)) : [];
    select.replaceChildren(new Option('（沿用 / 默认服装）', ''));
    const seen = new Set(['']);
    const pushOpt = (label, value, parent = select) => {
        const clean = String(value || '').replace(/^outfit:/i, '').trim();
        if (!clean || seen.has(clean)) return;
        seen.add(clean);
        parent.append(new Option(label, clean));
    };
    if (actorId === 'hkne') {
        pushOpt('默认 Default', 'Default');
        pushOpt('温泉服 Onsen', 'Onsen');
    } else if (items.length) {
        const byGroup = new Map();
        for (const item of items) {
            const g = item.group || 'other';
            if (!byGroup.has(g)) byGroup.set(g, []);
            byGroup.get(g).push(item);
        }
        for (const [groupId, groupItems] of byGroup.entries()) {
            const group = document.createElement('optgroup');
            group.label = OUTFIT_GROUP_LABEL.get(groupId) || groupId;
            for (const item of groupItems) pushOpt(item.name, item.costume, group);
            if (group.children.length) select.append(group);
        }
    } else if (actorId) {
        pushOpt('默认 Default', 'Default');
        pushOpt('演出服 Solo1', 'Solo1');
    }
    const current = String(beat?.costume || '').replace(/^outfit:/i, '').trim();
    if (current && !seen.has(current)) select.append(new Option(`自定义：${current}`, current));
    select.value = current;
    select.disabled = !actorId;
}

function renderSpotOptions(beat) {
    const select = qs('beatEditorSpot');
    if (!select) return;
    const bg = effectiveBackgroundForIndex(state.selectedIndex);
    const family = bg ? sceneFamily(bg) : '';
    const spots = family ? locationSpots(family) : [];
    select.replaceChildren(new Option('默认点位', ''));
    for (const spot of spots) {
        const label = spot.label ? `${spot.label} (${spot.id})` : spot.id;
        select.append(new Option(label, spot.id));
    }
    const current = String(beat?.spot || '').trim();
    if (current && !spots.some(s => s.id === current)) select.append(new Option(current, current));
    select.value = current;
}

function setupFields() {
    populateSelect(qs('beatEditorSpeakerField'), options.speaker);
    populateSelect(qs('beatEditorCue'), options.cue);
    populateSelect(qs('beatEditorFace'), options.face, true);
    refreshBackgroundOptions();
    populateSelect(qs('beatEditorPosition'), options.position, true);
    populateSelect(qs('beatEditorLook'), options.look, true);
    populateSelect(qs('beatEditorShot'), options.shot);
    populateSelect(qs('beatEditorCamera'), options.camera, true);
    populatePairs(qs('beatEditorFormation'), [['', '默认'], ...FORMATION_IDS.map(id => [id, id])]);
    populatePairs(qs('beatEditorRelationship'), STAGING_RELATIONSHIP_OPTIONS);
    populatePairs(qs('beatEditorCameraMotion'), [['', '默认（无）'], ...CAMERA_MOTION_IDS.filter(id => id !== 'glide_cut' && id !== 'whip_pan').map(id => [id, id])]);
    populatePairs(qs('beatEditorCameraTransition'), STAGING_TRANSITION_OPTIONS);
    populateToggleGroup(qs('beatEditorOverlays'), options.overlay);
    populateToggleGroup(qs('beatEditorEffects'), options.effects);
    populateSelect(qs('beatEditorWait'), options.wait);
    qs('beatEditorCostumeSelect')?.addEventListener('change', (e) => {
        mutate({ costume: e.target.value });
    });
}

function populateToggleGroup(group, values) {
    if (!group) return;
    group.replaceChildren();
    values.forEach(value => {
        const button = document.createElement('button');
        button.type = 'button';
        button.value = value;
        button.textContent = labelFor(value);
        button.setAttribute('aria-pressed', 'false');
        group.append(button);
    });
}

function toggleFieldOption(event) {
    const field = event.currentTarget;
    const button = event.target.closest('button');
    if (!button || button.disabled || button.parentElement !== field) return;
    const values = fieldValue(field);
    const next = values.includes(button.value)
        ? values.filter(value => value !== button.value)
        : field.dataset.selection === 'single' ? [button.value] : [...values, button.value];
    mutate({ [field.dataset.field]: next });
}

function fieldValue(field) {
    if (!field) return '';
    if (field.dataset.selection) return [...field.querySelectorAll('button[aria-pressed="true"]')].map(button => button.value);
    if (field.multiple) return [...field.selectedOptions].map(option => option.value);
    return field.value;
}

function setField(field, value) {
    if (!field) return;
    if (field.dataset.selection) {
        const values = new Set(Array.isArray(value) ? value : []);
        field.querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed', String(values.has(button.value))));
    }
    else if (field.multiple) { const values = new Set(Array.isArray(value) ? value : []); [...field.options].forEach(option => { option.selected = values.has(option.value); }); }
    else field.value = value == null ? '' : String(value);
}

function renderBackgroundField(value) {
    const select = qs('beatEditorBackground');
    const imported = select.querySelector('option[data-imported]');
    if (imported && imported.value !== value) imported.remove();
    if (value && !options.background.includes(value) && imported?.value !== value) {
        const option = new Option(beatBackgroundLabel(value), value);
        option.dataset.imported = '';
        select.append(option);
    }
    select.value = value;
}

function renderAudioFields(beat = state.document.beats[state.selectedIndex]) {
    if (!beat) return;
    for (const [key, id] of [['bgm', 'beatEditorBgm'], ['sfx', 'beatEditorSfx']]) {
        const select = qs(id);
        const available = audioCatalog[key];
        const selected = select.multiple ? beat[key] : [beat[key]];
        const missing = selected.filter(name => name && name !== BEAT_BGM_STOP && !available.includes(name));
        const items = key === 'sfx' ? [] : [['', '（无）'], [BEAT_BGM_STOP, '停止播放']];
        available.forEach(name => items.push([name, name]));
        missing.forEach(name => items.push([name, `${name}（本地未找到）`]));
        const optionsChanged = select.options.length !== items.length || items.some(([value, label], index) => {
            const option = select.options[index];
            return option.value !== value || option.text !== label;
        });
        if (optionsChanged) select.replaceChildren(...items.map(([value, label]) => new Option(label, value)));
        setField(select, beat[key]);
    }
}

async function refreshAudioCatalog() {
    const button = qs('beatEditorRefreshAudio');
    const status = qs('beatEditorAudioStatus');
    button.disabled = true;
    status.textContent = '正在读取音频列表…';
    try {
        audioCatalog = await loadBeatAudioCatalog();
        renderAudioFields();
        const { bgm, sfx } = audioCatalog;
        status.textContent = bgm.length || sfx.length
            ? `可选 ${bgm.length} 首 BGM、${sfx.length} 个音效。`
            : '音频文件夹为空。放入音频后，点击「刷新音频列表」。';
    } catch {
        status.textContent = '无法读取本地音频列表。请确认本地播放器服务已启动，再刷新。';
    } finally {
        button.disabled = false;
    }
}

function renderProperties() {
    const beat = state.document.beats[state.selectedIndex];
    const name = qs('beatEditorSelection'); if (name) name.textContent = beat ? `#${state.selectedIndex + 1}` : '—';
    if (!beat) return;
    const map = { beatEditorId: beat.id, beatEditorSpeakerField: beat.speaker, beatEditorCue: beat.cue, beatEditorFace: isBeatMotionFile(beat.face) ? '' : beat.face, beatEditorPosition: beat.position, beatEditorLook: beat.look, beatEditorShot: beat.shot, beatEditorCostume: beat.costume, beatEditorCamera: beat.camera, beatEditorFormation: beat.formation, beatEditorRelationship: beat.relationship, beatEditorCameraMotion: beat.cameraMotion, beatEditorCameraTransition: beat.cameraTransition, beatEditorOverlays: beat.overlay, beatEditorEffects: beat.effects, beatEditorWait: beat.wait, beatEditorTransition: beat.transition, beatEditorTextField: beat.text, beatEditorTts: beat.ttsText, beatEditorIrodoriCaption: beat.irodoriCaption };
    Object.entries(map).forEach(([id, value]) => setField(qs(id), value));
    renderBackgroundField(beat.background);
    renderCostumeOptions(beat);
    renderSpotOptions(beat);
    const holdsAction = beat.cue === BEAT_KEEP_CUE && Boolean(beatActorId(beat.speaker));
    qs('beatEditorFace').disabled = holdsAction;
    qs('beatEditorFaceFile').disabled = holdsAction;
    qs('beatEditorOverlays').querySelectorAll('button').forEach(button => { button.disabled = holdsAction; });
    renderAudioFields(beat);
    syncMotionPicker(beat.cue);
    syncFaceFile(beat.face);
    syncCameraPoseFields();
    syncLensFields();
    syncActorPoseFields();
    syncCameraMoveFields();
    syncActorMoveFields();
    const hideDialogue = qs('beatEditorHideDialogue'); if (hideDialogue) hideDialogue.checked = beat.hideDialogue === true;
    const hideActors = qs('beatEditorHideActors'); if (hideActors) hideActors.checked = beat.hideActors === true;
}

function renderList() {
    const list = qs('beatEditorList'); list.replaceChildren();
    state.document.beats.forEach((beat, index) => {
        const button = document.createElement('button'); button.type = 'button'; button.className = `beat-list-item${index === state.selectedIndex ? ' is-selected' : ''}`; button.setAttribute('role', 'option'); button.setAttribute('aria-selected', String(index === state.selectedIndex));
        button.innerHTML = `<span class="beat-list-index">${index + 1}</span><span><strong class="beat-list-title"></strong><small class="beat-list-meta"></small></span>`;
        button.querySelector('.beat-list-title').textContent = beat.text || '(空台词)'; button.querySelector('.beat-list-meta').textContent = `${beat.speaker ? labelFor(beat.speaker) : '未指定'} · ${labelFor(beat.cue || 'talk')} · ${beat.shot || 'medium'}`;
        button.addEventListener('click', () => {
            state.selectedIndex = index;
            renderAll();
            if (app.compiled?.beats?.length === state.document.beats.length && !app.resourceLoadingActive) {
                void app.goTo(index, { autoplay: false });
                setStatus(`已预览第 ${index + 1} 段`);
            } else {
                app.applyBeatAudio(beat);
                schedulePreviewRefresh({ silent: true, preserveBeatAudio: true });
            }
        }); list.append(button);
    });
}

function renderAll() {
    renderList(); renderProperties(); setDirty(state.dirty);
    renderJobControls();
    void refreshSavedVoicePreview();
    const report = validateEditorDocument(state.document);
    const validation = qs('beatEditorValidation');
    if (validation) {
        validation.textContent = report.ok ? '当前 Beat 序列可以导出并播放。' : report.errors.join(' ');
        validation.dataset.level = report.ok ? 'ok' : 'warn';
    }
}

function patchNeedsResources(patch) {
    // Text, camera and attention edits can reuse the prepared stage. Motion,
    // facial effect and overlay edits may introduce a new clip/effect union,
    // so keep those on the resource-safe compile path as well.
    const resourceKeys = ['speaker', 'background', 'costume', 'cue', 'face', 'overlay', 'effects'];
    return Object.keys(patch || {}).some(key => resourceKeys.includes(key));
}

function schedulePreviewRefresh({ silent = false, immediate = false, requiresResources = false, preserveBeatAudio = false } = {}) {
    previewNeedsResources ||= Boolean(requiresResources);
    previewSilent = previewSilent && Boolean(silent);
    previewPreservesBeatAudio &&= preserveBeatAudio;
    clearTimeout(previewTimer);
    const run = () => {
        const nextSilent = previewSilent;
        const nextNeedsResources = previewNeedsResources;
        const nextPreservesBeatAudio = previewPreservesBeatAudio;
        previewSilent = true;
        previewNeedsResources = false;
        previewPreservesBeatAudio = true;
        previewTimer = 0;
        void refreshPreview({ silent: nextSilent, needsResources: nextNeedsResources, preserveBeatAudio: nextPreservesBeatAudio });
    };
    if (immediate) run();
    else previewTimer = window.setTimeout(run, 90);
}

function mutate(patch) {
    if (!state.document.beats[state.selectedIndex]) return;
    pushHistory();
    state.document = updateBeat(state.document, state.selectedIndex, patch);
    setDirty(true); renderList(); renderProperties();
    renderJobControls();
    void refreshSavedVoicePreview();
    const requiresResources = patchNeedsResources(patch);
    const audioKind = ['bgm', 'sfx'].find(key => Object.hasOwn(patch, key));
    if (audioKind) app.applyBeatAudio(state.document.beats[state.selectedIndex], { kind: audioKind });
    schedulePreviewRefresh({ silent: !requiresResources, requiresResources, immediate: Boolean(audioKind), preserveBeatAudio: true });
}

function currentPatchFromEvent(event) {
    const field = event.currentTarget; const key = field.dataset.field; let value = fieldValue(field);
    if (key === 'cameraDuration') value = Number(value) || 0;
    if (key === 'cue' && value === BEAT_KEEP_CUE && beatActorId(state.document.beats[state.selectedIndex]?.speaker)) {
        return { cue: value, face: '', overlay: [] };
    }
    return { [key]: value };
}

function serializeAndStore() {
    const script = serializeBeatEditorScript(state.document); qs('beatScript').value = script; return script;
}

function editorParseOptions() {
    return { allowOtherSpeakers: true, customBackgrounds: customBackgroundRecords.map(record => record.id) };
}

async function refreshPreview({ silent = false, needsResources = true, preserveBeatAudio = false } = {}) {
    const token = ++state.previewToken;
    serializeAndStore();
    setStatus(silent ? '正在刷新预览…' : '正在解析并预加载资源…');
    const canReusePreparedPreview = !needsResources
        && app.compiled?.beats?.length === state.document.beats.length
        && (app.resourceLoadingActive || (app.resources && !app.resources.disposed));
    const scriptName = editorScriptName();
    if (canReusePreparedPreview) app.refreshCompiledPreview({ scriptName });
    else app.compile({ silent, preserveBeatAudio, scriptName });
    try {
        const ready = await app.preloadPromise;
        if (token !== state.previewToken) return;
        if (!ready) { setStatus('资源加载失败，请检查背景或角色资源。', 'warn'); return; }
        await app.goTo(Math.min(state.selectedIndex, Math.max(0, app.compiled.beats.length - 1)), { autoplay: false, playAudio: false });
        syncCameraPoseFields();
        refreshActorGizmo();
        setStatus(`已预览第 ${state.selectedIndex + 1} 段`);
    } catch (error) { if (token === state.previewToken) setStatus(`预览失败：${error?.message || error}`, 'warn'); }
}

function addBeat() {
    pushHistory();
    const beats = state.document.beats;
    const index = beats.length;
    const next = createEditorBeat({
        id: `b${String(index + 1).padStart(2, '0')}`,
        shot: beats.at(-1)?.shot || 'medium',
    });
    state.document = { ...state.document, beats: [...beats, next] };
    state.selectedIndex = index;
    setDirty(true);
    renderAll();
    schedulePreviewRefresh({ silent: false, immediate: true, requiresResources: true });
}
function deleteBeat() { if (state.document.beats.length <= 1) return; pushHistory(); const beats = state.document.beats.filter((_, index) => index !== state.selectedIndex); state.document = { ...state.document, beats }; state.selectedIndex = Math.min(state.selectedIndex, beats.length - 1); setDirty(true); renderAll(); schedulePreviewRefresh({ silent: false, immediate: true, requiresResources: true }); }
function duplicateBeat() { const beat = state.document.beats[state.selectedIndex]; if (!beat) return; pushHistory(); const beats = [...state.document.beats]; beats.splice(state.selectedIndex + 1, 0, cloneEditorBeat(beat, state.selectedIndex + 1)); state.document = { ...state.document, beats }; state.selectedIndex += 1; setDirty(true); renderAll(); schedulePreviewRefresh({ silent: false, immediate: true, requiresResources: true }); }
function shiftBeat(delta) { const target = state.selectedIndex + delta; if (target < 0 || target >= state.document.beats.length) return; pushHistory(); state.document = moveBeat(state.document, state.selectedIndex, target); state.selectedIndex = target; setDirty(true); renderAll(); schedulePreviewRefresh({ silent: true, immediate: true, requiresResources: true }); }
function editorHistorySnapshot() {
    return { document: clone(state.document), scriptName: state.scriptName };
}

function restoreEditorHistory(snapshot) {
    state.document = snapshot.document;
    setEditorScriptName(snapshot.scriptName);
    state.selectedIndex = Math.min(state.selectedIndex, state.document.beats.length - 1);
    setDirty(true);
    renderAll();
    schedulePreviewRefresh({ immediate: true, requiresResources: true });
}

function undo() {
    const previous = state.undo.pop();
    if (!previous) return;
    state.redo.push(editorHistorySnapshot());
    restoreEditorHistory(previous);
}

function redo() {
    const next = state.redo.pop();
    if (!next) return;
    state.undo.push(editorHistorySnapshot());
    restoreEditorHistory(next);
}

function setEditorScriptName(name) {
    state.scriptName = name;
    qs('beatEditorJobName').value = name;
}

function editorScriptName({ required = false } = {}) {
    const field = qs('beatEditorJobName');
    try {
        return normalizeBeatJobName(field.value);
    } catch (error) {
        if (!required) return '';
        field.focus();
        throw error;
    }
}

function selectedPlaybackEntry(source = serializeBeatEditorScript(state.document)) {
    return editorPlaybackEntries(source, editorParseOptions()).find(item => item.editorIndex === state.selectedIndex);
}

function setSavedVoicePreview(message, url = '') {
    const panel = qs('beatEditorSavedVoicePreview');
    const label = qs('beatEditorSavedVoiceLabel');
    const audio = qs('beatEditorSavedVoice');
    if (label.textContent !== message) label.textContent = message;
    if ((audio.getAttribute('src') || '') !== url) {
        audio.pause();
        if (url) audio.src = url;
        else {
            audio.removeAttribute('src');
            audio.load();
        }
    }
    audio.hidden = !url;
    panel.hidden = !message;
}

async function refreshSavedVoicePreview({ reload = false } = {}) {
    const render = ++savedVoiceRender;
    const name = editorScriptName();
    const authored = state.document.beats[state.selectedIndex];
    const entry = name && canExportBeatVoice(authored) ? selectedPlaybackEntry() : null;
    const selection = entry ? JSON.stringify([name, state.selectedIndex, entry.index]) : null;
    if (reload || selection !== savedVoiceSelection) {
        savedVoiceSelection = selection;
        setSavedVoicePreview('');
    }
    if (savedVoiceCatalog && (reload || savedVoiceCatalog.name !== name)) {
        savedVoiceCatalog.controller.abort();
        savedVoiceCatalog = null;
    }
    if (!entry) return;

    if (!savedVoiceCatalog) {
        const controller = new AbortController();
        savedVoiceCatalog = { name, controller, clips: listExportedBeatVoices(name, { signal: controller.signal }) };
    }
    try {
        const clips = await savedVoiceCatalog.clips;
        if (render !== savedVoiceRender) return;
        const clip = clips.find(({ index }) => index === entry.index);
        if (!clip) {
            setSavedVoicePreview('本句尚未导出语音。');
            return;
        }
        const matches = clip.fingerprint === await beatVoiceFingerprint(entry.beat);
        if (render === savedVoiceRender) {
            setSavedVoicePreview(matches ? '已导出的语音' : '已导出的语音（与当前台词设置不同）', clip.url);
        }
    } catch {
        if (render === savedVoiceRender) {
            savedVoiceCatalog = null;
            setSavedVoicePreview('读取已导出的语音失败。');
        }
    }
}

function importSource(source, { scriptName = state.scriptName, saved = false } = {}) {
    const parsed = parseBeatEditorSource(source, editorParseOptions());
    if (!parsed.beats.length) {
        qs('beatEditorValidation').textContent = '没有找到可导入的 <beat> 段落。';
        qs('beatEditorValidation').dataset.level = 'warn';
        return false;
    }
    pushHistory();
    state.document = parsed;
    setEditorScriptName(scriptName);
    state.selectedIndex = 0;
    setDirty(!saved);
    renderAll();
    schedulePreviewRefresh({ immediate: true, requiresResources: true });
    return true;
}

function storeEditorSource(script, name) {
    sessionStorage.setItem(EDITOR_SOURCE_KEY, script);
    sessionStorage.setItem(EDITOR_NAME_KEY, name);
}

function storeEditorResult() {
    const script = serializeAndStore();
    sessionStorage.setItem(EDITOR_RESULT_KEY, script);
    sessionStorage.setItem(EDITOR_RESULT_NAME_KEY, editorScriptName());
    return script;
}

function returnToSandbox() {
    storeEditorResult();
    window.location.href = sessionStorage.getItem('hatsuBeatEditorReturn') || './gakumas-player.html';
}

async function exportScript() {
    const script = storeEditorResult();
    try {
        await navigator.clipboard.writeText(script);
        setStatus('脚本已复制到剪贴板。');
    } catch {
        qs('beatEditorImportSource').value = script;
        setStatus('脚本已生成，请从导入框复制。');
    }
}

function renderJobControls() {
    const busy = state.jobActionPending;
    const savedJobs = qs('beatEditorSavedJob');
    qs('beatEditorSaveJob').disabled = busy;
    qs('beatEditorExportVoices').disabled = busy;
    qs('beatEditorExportVoice').disabled = busy || !canExportBeatVoice(state.document.beats[state.selectedIndex]);
    savedJobs.disabled = busy || savedJobs.options.length < 2;
    qs('beatEditorOpenJob').disabled = busy || !savedJobs.value;
}

async function refreshSavedJobs(preferredName = '') {
    const version = ++savedJobsVersion;
    const jobs = await listBeatJobs();
    if (version !== savedJobsVersion) return;
    const select = qs('beatEditorSavedJob');
    const selected = preferredName || select.value || editorScriptName();
    select.replaceChildren(new Option('选择脚本', ''), ...jobs.map(job => new Option(job.name, job.name)));
    select.value = jobs.some(job => job.name === selected) ? selected : '';
    renderJobControls();
}

async function runJobAction(errorLabel, action, statusId = 'beatEditorJobStatus') {
    if (state.jobActionPending) return;
    const status = qs(statusId);
    const report = (message, level = '') => {
        status.textContent = message;
        status.dataset.level = level;
    };
    state.jobActionPending = true;
    renderJobControls();
    try {
        await action(report);
    } catch (error) {
        report(`${errorLabel}。${error?.message || error}`, 'warn');
    } finally {
        state.jobActionPending = false;
        renderJobControls();
    }
}

// Hand the script to the browser as a download (<name>.txt). The browser
// decides where it lands (usually the Downloads folder, or asks); reopen it
// with 「打开文件」.
function downloadScriptFile(name, script) {
    const url = URL.createObjectURL(new Blob([script], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${name}.txt`;
    link.hidden = true;
    document.body.append(link);
    try {
        link.click();
    } finally {
        link.remove();
        // Revoking in the same task can cancel the download in some browsers.
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
    }
}

function saveNamedScript() {
    return runJobAction('保存脚本失败', async report => {
        const name = editorScriptName({ required: true });
        const script = serializeAndStore();
        downloadScriptFile(name, script);
        setEditorScriptName(name);
        setDirty(false);
        storeEditorSource(script, name);
        report(`已下载「${name}.txt」，在浏览器的下载位置。`, 'ok');
    });
}

function openSavedScript() {
    const name = qs('beatEditorSavedJob').value;
    if (!name) return;
    return runJobAction('打开脚本失败', async report => {
        const editorDocument = state.document;
        const nameInput = qs('beatEditorJobName');
        const currentName = nameInput.value;
        report(`正在打开「${name}」…`);
        const source = await loadBeatJob(name);
        if (state.document !== editorDocument || nameInput.value !== currentName) {
            report(`当前脚本在读取期间有新修改，请重新打开「${name}」。`, 'warn');
            return;
        }
        if (!importSource(source, { scriptName: name, saved: true })) throw new Error('脚本中没有 Beat 段落。');
        qs('beatEditorImportSource').value = source;
        storeEditorSource(source, name);
        void refreshSavedVoicePreview({ reload: true });
        report(`已打开「${name}」。`, 'ok');
    });
}

function reloadEditorVoices(name) {
    if (editorScriptName() !== name) return;
    void refreshSavedVoicePreview({ reload: true });
    schedulePreviewRefresh({ silent: true });
}

function exportAllVoices() {
    return runJobAction('导出语音失败', async report => {
        const name = editorScriptName({ required: true });
        const entries = editorPlaybackEntries(serializeAndStore(), editorParseOptions()).filter(({ beat }) => canExportBeatVoice(beat));
        if (!entries.length) throw new Error('没有可导出的日语台词。');
        const failed = [];
        let written = 0;
        for (const [position, { beat, index, editorIndex }] of entries.entries()) {
            report(`正在为「${name}」导出语音（${position + 1}/${entries.length}）…`);
            try {
                const blob = await synthesizeBeatVoice(beat);
                await writeExportedBeatVoice(name, beat, index, blob);
                written++;
            } catch (error) {
                failed.push(`第 ${(editorIndex ?? index) + 1} 段 ${error?.message || error}`);
            }
        }
        if (written) reloadEditorVoices(name);
        if (failed.length) {
            report(`「${name}」已导出 ${written}/${entries.length} 句，${failed.length} 句失败。${failed.slice(0, 3).join('；')}`, 'warn');
            return;
        }
        report(`「${name}」的 ${written} 句语音已导出。`, 'ok');
    });
}

async function compareVoices(entry, oldBlob, newBlob) {
    const dialog = qs('beatEditorVoiceComparison');
    const samples = [qs('beatEditorOldVoice'), qs('beatEditorNewVoice')];
    const { beat, editorIndex } = entry;
    qs('beatEditorComparisonLine').textContent = `第 ${editorIndex + 1} 段 · ${BEAT_SPEAKER_NAMES[beat.speaker] || beat.speaker} · ${beat.ttsText}`;
    qs('beatEditorSavedVoice').pause();
    app.stop();
    try {
        samples[0].src = URL.createObjectURL(oldBlob);
        samples[1].src = URL.createObjectURL(newBlob);
        dialog.returnValue = '';
        dialog.showModal();
        await new Promise(resolve => dialog.addEventListener('close', resolve, { once: true }));
        return dialog.returnValue;
    } finally {
        for (const audio of samples) {
            const url = audio.getAttribute('src');
            if (!url) continue;
            audio.pause();
            audio.removeAttribute('src');
            audio.load();
            URL.revokeObjectURL(url);
        }
    }
}

function exportCurrentVoice() {
    return runJobAction('导出本句失败', async report => {
        const name = editorScriptName({ required: true });
        const entry = selectedPlaybackEntry(serializeAndStore());
        if (!entry || !canExportBeatVoice(entry.beat)) throw new Error('当前段没有可导出的日语台词。');
        const { beat, index, editorIndex } = entry;
        const line = `第 ${editorIndex + 1} 段`;
        report(`正在生成${line}的语音…`);
        const previous = await getExportedBeatVoice(name, index);
        const blob = await synthesizeBeatVoice(beat);
        if (previous) {
            const choice = await compareVoices(entry, previous.blob, blob);
            if (choice === 'keep') {
                if (previous.fingerprint !== await beatVoiceFingerprint(beat)) {
                    await writeExportedBeatVoice(name, beat, index, previous.blob, { expectedRevision: previous.revision });
                    reloadEditorVoices(name);
                }
                report(`已保留${line}的原有语音。`, 'ok');
                return;
            }
            if (choice !== 'replace') {
                report(`已取消${line}的语音导出。`);
                return;
            }
        }
        await writeExportedBeatVoice(name, beat, index, blob, { expectedRevision: previous?.revision ?? '' });
        reloadEditorVoices(name);
        report(`${line}的语音已导出到「${name}」。`, 'ok');
    }, 'beatEditorVoiceStatus');
}

const CAMERA_POSE_FIELDS = [['beatEditorCamX', 'x'], ['beatEditorCamY', 'y'], ['beatEditorCamZ', 'z'], ['beatEditorCamYaw', 'yaw'], ['beatEditorCamPitch', 'pitch']];
let cameraPoseHistoryOpen = false;
let lensHistoryOpen = false;

function liveBeatCamera() {
    const pool = app.scenePool;
    if (pool?.freeLook?.enabled) {
        const posed = pool.freeLook.readPose?.();
        if (posed) return posed;
    }
    const found = app.sceneCamera?.();
    return found?.camera ? cameraPoseFromObject(found.camera) : null;
}

function syncCameraPoseFields() {
    const pose = state.document.beats[state.selectedIndex]?.cameraPose || null;
    const toggle = qs('beatEditorFreeLook');
    const panel = qs('beatEditorFreeLookPanel');
    if (!toggle) return;
    if (document.activeElement !== toggle) toggle.checked = Boolean(pose);
    if (panel) panel.hidden = !pose;
    for (const id of ['beatEditorCamera', 'beatEditorShot']) {
        const field = qs(id);
        if (field) field.disabled = Boolean(pose);
    }
    if (!pose) return;
    for (const [id, key] of CAMERA_POSE_FIELDS) {
        const field = qs(id);
        if (!field || document.activeElement === field) continue;
        const digits = key === 'yaw' || key === 'pitch' ? 1 : 3;
        field.value = Number(pose[key]).toFixed(digits);
    }
}

function syncLensFields() {
    const beat = state.document.beats[state.selectedIndex];
    const focal = qs('beatEditorFocal');
    const toggle = qs('beatEditorDof');
    const panel = qs('beatEditorDofPanel');
    const aperture = qs('beatEditorDofAperture');
    const focus = qs('beatEditorDofFocus');
    const dof = beat?.dof || null;
    if (focal && document.activeElement !== focal) focal.value = beat?.focal ? String(Math.round(beat.focal * 10) / 10) : '';
    if (toggle && document.activeElement !== toggle) toggle.checked = Boolean(dof);
    if (panel) panel.hidden = !dof;
    if (aperture && document.activeElement !== aperture) aperture.value = dof ? String(Math.round(dof.aperture * 10) / 10) : '';
    if (focus && document.activeElement !== focus) focus.value = Number.isFinite(dof?.focus) ? String(Math.round(dof.focus * 1000) / 1000) : '';
}

function commitLens({ history = false } = {}) {
    if (!state.document.beats[state.selectedIndex]) return;
    const focalText = String(qs('beatEditorFocal')?.value ?? '').trim();
    const focal = focalText === '' ? null : Number(focalText);
    if (focalText !== '' && !Number.isFinite(focal)) return;
    let dof = null;
    if (qs('beatEditorDof')?.checked) {
        const aperture = Number(qs('beatEditorDofAperture')?.value);
        const focusText = String(qs('beatEditorDofFocus')?.value ?? '').trim();
        dof = { aperture: Number.isFinite(aperture) && aperture > 0 ? aperture : 8 };
        if (focusText) {
            const focus = Number(focusText);
            if (!Number.isFinite(focus) || focus <= 0) return;
            dof.focus = focus;
        }
    }
    if (history) pushHistory();
    state.document = updateBeat(state.document, state.selectedIndex, { focal, dof });
    setDirty(true);
    serializeAndStore();
    const saved = state.document.beats[state.selectedIndex] || {};
    const beat = app.compiled?.beats?.[state.selectedIndex];
    if (beat) {
        if (saved.focal) beat.focal = saved.focal;
        else delete beat.focal;
        if (saved.dof) beat.dof = { ...saved.dof };
        else delete beat.dof;
        app.applyShot(beat);
    }
    syncLensFields();
}

function commitCameraPose(pose, { history = false } = {}) {
    if (!state.document.beats[state.selectedIndex]) return;
    app.scenePool?.freeLook?.setEnabled(false);
    if (history) pushHistory();
    state.document = updateBeat(state.document, state.selectedIndex, { cameraPose: pose });
    setDirty(true);
    serializeAndStore();
    const saved = state.document.beats[state.selectedIndex]?.cameraPose || null;
    const beat = app.compiled?.beats?.[state.selectedIndex];
    if (beat) {
        if (saved) beat.cameraPose = { ...saved };
        else delete beat.cameraPose;
        app.applyShot(beat);
    }
    syncCameraPoseFields();
}

function poseFromFields() {
    const pose = {};
    for (const [id, key] of CAMERA_POSE_FIELDS) {
        const raw = qs(id)?.value ?? '';
        if (raw.trim() === '') return null;
        const value = Number(raw);
        if (!Number.isFinite(value)) return null;
        pose[key] = value;
    }
    return pose;
}

const app = new BeatPlayerApp(document, { elements: elementMap, bindEvents: false, loadSample: false });
// Keep the editor preview inspectable from DevTools and smoke tests, matching
// the existing window.beatPlayer hook on the standalone player page.
window.beatEditorApp = app;
setupFields();
applyPreviewSettings();
setEditorScriptName(state.scriptName);
if (state.document.source) qs('beatEditorImportSource').value = state.document.source;
document.querySelectorAll('[data-field]').forEach(field => {
    if (field.dataset.selection) {
        field.addEventListener('click', toggleFieldOption);
        return;
    }
    const eventName = field.tagName === 'SELECT' ? 'change' : 'input';
    field.addEventListener(eventName, event => mutate(currentPatchFromEvent(event)));
});
qs('beatEditorNewBtn').addEventListener('click', addBeat); qs('beatEditorDeleteBtn').addEventListener('click', deleteBeat); qs('beatEditorDuplicateBtn').addEventListener('click', duplicateBeat); qs('beatEditorUpBtn').addEventListener('click', () => shiftBeat(-1)); qs('beatEditorDownBtn').addEventListener('click', () => shiftBeat(1)); qs('beatEditorUndoBtn').addEventListener('click', undo); qs('beatEditorRedoBtn').addEventListener('click', redo);
qs('beatEditorImportBtn').addEventListener('click', () => importSource(qs('beatEditorImportSource').value));
qs('beatEditorFile').addEventListener('change', async event => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (file) importSource(await file.text(), { scriptName: file.name.replace(/\.(?:txt|xml|html?|md)$/i, '') });
    input.value = '';
});
qs('beatEditorMotionBucket')?.addEventListener('change', renderMotionFiles);
qs('beatEditorMotionSearch')?.addEventListener('input', () => {
    if (motionCatalog.length) renderMotionFiles();
});
qs('beatEditorMotionFile')?.addEventListener('change', event => { if (event.currentTarget.value) applyMotionFile(event.currentTarget.value); });
qs('beatEditorMotionName')?.addEventListener('change', event => { const value = event.currentTarget.value.trim(); if (value) applyMotionFile(value); });
qs('beatEditorFaceFile')?.addEventListener('change', event => mutate({ face: event.currentTarget.value }));
qs('beatEditorCustomUploadBtn')?.addEventListener('click', () => qs('beatEditorCustomFile')?.click());
qs('beatEditorCustomFile')?.addEventListener('change', () => { void uploadCustomBackground(); });
qs('beatEditorCustomList')?.addEventListener('click', async event => {
    const button = event.target.closest('button[data-custom-action]');
    if (!button) return;
    const id = button.dataset.customId;
    if (button.dataset.customAction === 'select') {
        mutate({ background: id });
        return;
    }
    if (button.dataset.customAction === 'delete') {
        if (!window.confirm(`删除 ${id}？使用它的 Beat 会保留这个编号，并在播放时提示背景缺失。`)) return;
        try {
            const wasUsed = state.document.beats[state.selectedIndex]?.background?.toLowerCase() === String(id).toLowerCase();
            await deleteCustomBackgroundItem(id);
            await refreshCustomBackgroundLibrary();
            // Reparse immediately so a Beat that still references the deleted
            // ID gets the same unknown-background diagnostic as a fresh load.
            await refreshPreview({ silent: true, needsResources: false });
            if (wasUsed) setStatus(`${id} 已删除，当前 Beat 仍引用它，播放时会提示资源缺失。`, 'warn');
        } catch (error) {
            setStatus(`Custom 图片删除失败：${error?.message || error}`, 'warn');
        }
    }
});
qs('beatEditorFreeLook')?.addEventListener('change', () => {
    const toggle = qs('beatEditorFreeLook');
    if (!toggle) return;
    if (!toggle.checked) {
        cameraPoseHistoryOpen = false;
        commitCameraPose(null, { history: true });
        return;
    }
    const pose = liveBeatCamera();
    if (!pose) {
        toggle.checked = false;
        setStatus('当前画面还没有 3D 摄像机，不能写入机位。', 'warn');
        return;
    }
    cameraPoseHistoryOpen = false;
    commitCameraPose(pose, { history: true });
});
qs('beatEditorFreeActor')?.addEventListener('change', () => {
    const toggle = qs('beatEditorFreeActor');
    if (!toggle) return;
    if (!toggle.checked) {
        actorPoseHistoryOpen = false;
        commitActorPose(null, { history: true });
        return;
    }
    const pose = liveActorPose();
    if (!pose) {
        toggle.checked = false;
        setStatus('当前画面还没有 3D 角色，不能写入站位。', 'warn');
        return;
    }
    actorPoseHistoryOpen = false;
    commitActorPose(pose, { history: true });
});
qs('beatEditorCameraMove')?.addEventListener('change', () => {
    const toggle = qs('beatEditorCameraMove');
    if (!toggle) return;
    if (!toggle.checked) {
        cameraMoveHistoryOpen = false;
        commitCameraMove(null, { history: true });
        return;
    }
    let pose = liveBeatCamera();
    if (!pose) {
        const beat = app.compiled?.beats?.[state.selectedIndex];
        if (beat) app.applyShot(beat);
        pose = liveBeatCamera();
    }
    if (!pose) {
        toggle.checked = false;
        setStatus('当前画面还没有 3D 摄像机，不能写入运动。', 'warn');
        return;
    }
    cameraMoveHistoryOpen = false;
    commitCameraMove({ from: pose, to: { ...pose }, duration: 1.2 }, { history: true });
});
qs('beatEditorHideDialogue')?.addEventListener('change', event => mutate({ hideDialogue: event.currentTarget.checked }));
qs('beatEditorHideActors')?.addEventListener('change', event => mutate({ hideActors: event.currentTarget.checked }));
qs('beatEditorCameraWalk')?.addEventListener('change', () => {
    const move = withCameraWalk(moveFromFields(CAMERA_MOVE_FIELDS));
    if (!move) return;
    cameraMoveHistoryOpen = false;
    commitCameraMove(move, { history: true });
});
qs('beatEditorActorMove')?.addEventListener('change', () => {
    const toggle = qs('beatEditorActorMove');
    if (!toggle) return;
    if (!toggle.checked) {
        actorMoveHistoryOpen = false;
        commitActorMove(null, { history: true });
        return;
    }
    const pose = liveActorPose();
    if (!pose) {
        toggle.checked = false;
        setStatus('当前画面还没有 3D 角色，不能写入运动。', 'warn');
        return;
    }
    actorMoveHistoryOpen = false;
    commitActorMove({ from: pose, to: { ...pose }, duration: 1.2 }, { history: true });
});
qs('beatEditorDof')?.addEventListener('change', () => {
    const toggle = qs('beatEditorDof');
    const aperture = qs('beatEditorDofAperture');
    if (toggle?.checked && aperture && !String(aperture.value).trim()) aperture.value = '8';
    lensHistoryOpen = false;
    commitLens({ history: true });
});
for (const id of ['beatEditorFocal', 'beatEditorDofAperture', 'beatEditorDofFocus']) {
    const field = qs(id);
    field?.addEventListener('input', () => {
        if (!lensHistoryOpen) {
            lensHistoryOpen = true;
            commitLens({ history: true });
            return;
        }
        commitLens();
    });
    field?.addEventListener('blur', () => { lensHistoryOpen = false; syncLensFields(); });
}
qs('beatEditorStageWidth').addEventListener('input', event => updatePreviewSetting('stageWidth', event.currentTarget.value));
qs('beatEditorDialogueWidth').addEventListener('input', event => updatePreviewSetting('dialogueWidth', event.currentTarget.value));
for (const [id] of CAMERA_POSE_FIELDS) {
    const field = qs(id);
    field?.addEventListener('input', () => {
        const pose = poseFromFields();
        if (!pose) return;
        if (!cameraPoseHistoryOpen) {
            cameraPoseHistoryOpen = true;
            commitCameraPose(pose, { history: true });
            return;
        }
        commitCameraPose(pose);
    });
    field?.addEventListener('blur', () => { cameraPoseHistoryOpen = false; syncCameraPoseFields(); });
}

const ACTOR_POSE_FIELDS = [['beatEditorActorX', 'x'], ['beatEditorActorY', 'y'], ['beatEditorActorZ', 'z'], ['beatEditorActorYaw', 'yaw']];
let actorPoseHistoryOpen = false;

function liveActorPose() {
    const beat = state.document.beats[state.selectedIndex];
    const idolId = beatActorId(beat?.speaker);
    const model = idolId ? app.director?.entries?.get(idolId)?.player?.model : null;
    return model ? actorPoseFromObject(model) : null;
}

function syncActorPoseFields() {
    const pose = state.document.beats[state.selectedIndex]?.actorPose || null;
    const toggle = qs('beatEditorFreeActor');
    const panel = qs('beatEditorFreeActorPanel');
    if (!toggle) return;
    if (document.activeElement !== toggle) toggle.checked = Boolean(pose);
    if (panel) panel.hidden = !pose;
    const position = qs('beatEditorPosition');
    if (position) position.disabled = Boolean(pose);
    if (!pose) {
        refreshActorGizmo();
        return;
    }
    for (const [id, key] of ACTOR_POSE_FIELDS) {
        const field = qs(id);
        if (!field || document.activeElement === field) continue;
        const digits = key === 'yaw' ? 1 : 3;
        field.value = Number(pose[key]).toFixed(digits);
    }
    refreshActorGizmo();
}

function commitActorPose(pose, { history = false, apply = true } = {}) {
    if (!state.document.beats[state.selectedIndex]) return;
    if (history) pushHistory();
    state.document = updateBeat(state.document, state.selectedIndex, { actorPose: pose });
    setDirty(true);
    serializeAndStore();
    const saved = state.document.beats[state.selectedIndex]?.actorPose || null;
    const beat = app.compiled?.beats?.[state.selectedIndex];
    if (apply && beat) {
        if (saved) beat.actorPose = { ...saved };
        else delete beat.actorPose;
        app.applyShot(beat);
    }
    syncActorPoseFields();
}

function actorPoseFromFields() {
    const pose = {};
    for (const [id, key] of ACTOR_POSE_FIELDS) {
        const raw = qs(id)?.value ?? '';
        if (raw.trim() === '') return null;
        const value = Number(raw);
        if (!Number.isFinite(value)) return null;
        pose[key] = value;
    }
    return pose;
}
for (const [id] of ACTOR_POSE_FIELDS) {
    const field = qs(id);
    field?.addEventListener('input', () => {
        const pose = actorPoseFromFields();
        if (!pose) return;
        if (!actorPoseHistoryOpen) {
            actorPoseHistoryOpen = true;
            commitActorPose(pose, { history: true });
            return;
        }
        commitActorPose(pose);
    });
    field?.addEventListener('blur', () => { actorPoseHistoryOpen = false; syncActorPoseFields(); });
}

const CAMERA_MOVE_FIELDS = [['beatEditorCamMoveFromX', 'from', 'x', 3], ['beatEditorCamMoveFromY', 'from', 'y', 3], ['beatEditorCamMoveFromZ', 'from', 'z', 3], ['beatEditorCamMoveFromYaw', 'from', 'yaw', 1], ['beatEditorCamMoveFromPitch', 'from', 'pitch', 1], ['beatEditorCamMoveToX', 'to', 'x', 3], ['beatEditorCamMoveToY', 'to', 'y', 3], ['beatEditorCamMoveToZ', 'to', 'z', 3], ['beatEditorCamMoveToYaw', 'to', 'yaw', 1], ['beatEditorCamMoveToPitch', 'to', 'pitch', 1], ['beatEditorCamMoveDuration', 'duration', '', 1]];
const ACTOR_MOVE_FIELDS = [['beatEditorActorMoveFromX', 'from', 'x', 3], ['beatEditorActorMoveFromY', 'from', 'y', 3], ['beatEditorActorMoveFromZ', 'from', 'z', 3], ['beatEditorActorMoveFromYaw', 'from', 'yaw', 1], ['beatEditorActorMoveToX', 'to', 'x', 3], ['beatEditorActorMoveToY', 'to', 'y', 3], ['beatEditorActorMoveToZ', 'to', 'z', 3], ['beatEditorActorMoveToYaw', 'to', 'yaw', 1], ['beatEditorActorMoveDuration', 'duration', '', 1]];
let cameraMoveHistoryOpen = false;
let actorMoveHistoryOpen = false;

function syncMoveFields(move, toggleId, panelId, fields) {
    const toggle = qs(toggleId);
    const panel = qs(panelId);
    if (!toggle) return;
    if (document.activeElement !== toggle) toggle.checked = Boolean(move);
    if (panel) panel.hidden = !move;
    if (!move) return;
    for (const [id, group, key, digits] of fields) {
        const field = qs(id);
        if (!field || document.activeElement === field) continue;
        const value = group === 'duration' ? move.duration : move[group]?.[key];
        field.value = Number(value).toFixed(digits);
    }
}

function moveFromFields(fields) {
    const move = { from: {}, to: {} };
    for (const [id, group, key] of fields) {
        const raw = qs(id)?.value ?? '';
        if (raw.trim() === '') return null;
        const value = Number(raw);
        if (!Number.isFinite(value)) return null;
        if (group === 'duration') move.duration = value;
        else move[group][key] = value;
    }
    if (!(move.duration > 0)) return null;
    return move;
}

function commitCameraMove(move, { history = false } = {}) {
    if (!state.document.beats[state.selectedIndex]) return;
    if (history) pushHistory();
    state.document = updateBeat(state.document, state.selectedIndex, { cameraMove: move });
    setDirty(true);
    serializeAndStore();
    const saved = state.document.beats[state.selectedIndex]?.cameraMove || null;
    const beat = app.compiled?.beats?.[state.selectedIndex];
    if (beat) {
        if (saved) {
            beat.cameraMove = { from: { ...saved.from }, to: { ...saved.to }, duration: saved.duration };
            if (saved.walk) beat.cameraMove.walk = true;
        } else delete beat.cameraMove;
        app.applyShot(beat);
    }
    syncCameraMoveFields();
}

function commitActorMove(move, { history = false } = {}) {
    if (!state.document.beats[state.selectedIndex]) return;
    if (history) pushHistory();
    state.document = updateBeat(state.document, state.selectedIndex, { actorMove: move });
    setDirty(true);
    serializeAndStore();
    const saved = state.document.beats[state.selectedIndex]?.actorMove || null;
    const beat = app.compiled?.beats?.[state.selectedIndex];
    if (beat) {
        if (saved) beat.actorMove = { from: { ...saved.from }, to: { ...saved.to }, duration: saved.duration };
        else delete beat.actorMove;
        app.applyShot(beat);
    }
    syncActorMoveFields();
}

function withCameraWalk(move) {
    if (!move) return null;
    if (qs('beatEditorCameraWalk')?.checked) move.walk = true;
    return move;
}

function syncCameraMoveFields() {
    const move = state.document.beats[state.selectedIndex]?.cameraMove || null;
    syncMoveFields(move, 'beatEditorCameraMove', 'beatEditorCameraMovePanel', CAMERA_MOVE_FIELDS);
    const walk = qs('beatEditorCameraWalk');
    if (walk && document.activeElement !== walk) walk.checked = Boolean(move?.walk);
}

function syncActorMoveFields() {
    syncMoveFields(state.document.beats[state.selectedIndex]?.actorMove || null, 'beatEditorActorMove', 'beatEditorActorMovePanel', ACTOR_MOVE_FIELDS);
}

function bindMoveInputs(fields, read, commit, historyFlag) {
    for (const [id] of fields) {
        const field = qs(id);
        field?.addEventListener('input', () => {
            const move = read();
            if (!move) return;
            if (!historyFlag.open) {
                historyFlag.open = true;
                commit(move, { history: true });
                return;
            }
            commit(move);
        });
        field?.addEventListener('blur', () => { historyFlag.open = false; });
    }
}
bindMoveInputs(CAMERA_MOVE_FIELDS, () => withCameraWalk(moveFromFields(CAMERA_MOVE_FIELDS)), commitCameraMove, { get open() { return cameraMoveHistoryOpen; }, set open(value) { cameraMoveHistoryOpen = value; } });
bindMoveInputs(ACTOR_MOVE_FIELDS, () => moveFromFields(ACTOR_MOVE_FIELDS), commitActorMove, { get open() { return actorMoveHistoryOpen; }, set open(value) { actorMoveHistoryOpen = value; } });

let actorGizmoMode = 'translate';
let actorGizmoHistory = false;
let actorGizmoOrigin = null;
let actorGizmoPlayer = null;
let actorGizmoStage = null;
let actorGizmoRenderHook = null;
const actorGizmo = createActorPoseGizmo(qs('beatEditorStage'), {
    onDragStart() {
        actorGizmoOrigin = state.document.beats[state.selectedIndex]?.actorPose
            ? { ...state.document.beats[state.selectedIndex].actorPose }
            : null;
        actorGizmoHistory = false;
        speakerPlayer()?.attention?.hold(true);
        app.stopPoseMove();
    },
    onChange() {
        const pose = poseFromGizmo();
        if (!pose) return;
        if (!actorGizmoHistory) {
            actorGizmoHistory = true;
            commitActorPose(pose, { history: true, apply: false });
        } else {
            commitActorPose(pose, { apply: false });
        }
        speakerPlayer()?.renderFrame?.();
    },
    onDragEnd({ cancelled = false } = {}) {
        if (cancelled && actorGizmoHistory) state.undo.pop();
        actorGizmoHistory = false;
        const player = speakerPlayer();
        const pose = cancelled ? actorGizmoOrigin : poseFromGizmo();
        if (pose) commitActorPose(pose, { apply: true });
        player?.attention?.hold(false);
        player?.attention?.update?.(1);
        player?.renderFrame?.();
        actorGizmoOrigin = null;
    },
});

function speakerPlayer() {
    const beat = state.document.beats[state.selectedIndex];
    const idolId = beatActorId(beat?.speaker);
    return idolId ? app.director?.entries?.get(idolId)?.player || null : null;
}

function poseFromGizmo() {
    const player = speakerPlayer();
    const live = player?.model ? actorPoseFromObject(player.model) : null;
    if (!live) return null;
    const saved = state.document.beats[state.selectedIndex]?.actorPose;
    if (actorGizmoMode === 'translate') return { x: live.x, y: live.y, z: live.z, yaw: Number(saved?.yaw) || 0 };
    return { x: live.x, y: live.y, z: live.z, yaw: live.yaw - (player.attention?.lookYawDegrees?.() || 0) };
}

function setActorGizmoMode(mode) {
    actorGizmoMode = mode === 'rotate' ? 'rotate' : 'translate';
    actorGizmo.setMode(actorGizmoMode);
    qs('beatEditorActorGizmoMove')?.setAttribute('aria-pressed', String(actorGizmoMode === 'translate'));
    qs('beatEditorActorGizmoRotate')?.setAttribute('aria-pressed', String(actorGizmoMode === 'rotate'));
    speakerPlayer()?.renderFrame?.();
}

function clearActorGizmoRenderHook() {
    if (actorGizmoPlayer?.afterRender === actorGizmoRenderHook) actorGizmoPlayer.afterRender = null;
    if (actorGizmoStage?.afterCompose === actorGizmoRenderHook) actorGizmoStage.afterCompose = null;
    actorGizmoStage = null;
    actorGizmoRenderHook = null;
    actorGizmoPlayer = null;
}

function refreshActorGizmo() {
    if (actorGizmo.dragging) return;
    const beat = state.document.beats[state.selectedIndex];
    const player = speakerPlayer();
    const active = Boolean(beat?.actorPose && player?.model && player?.camera && player?.renderer);
    const nextPlayer = active ? player : null;
    const nextStage = nextPlayer?.sharedStage || null;
    if (actorGizmoPlayer !== nextPlayer || actorGizmoStage !== nextStage) clearActorGizmoRenderHook();
    if (nextPlayer && !actorGizmoRenderHook) {
        actorGizmoPlayer = nextPlayer;
        actorGizmoStage = nextStage;
        actorGizmoRenderHook = () => {
            const current = actorGizmoPlayer;
            if (current?.camera && current?.renderer
                && (!actorGizmoStage || actorGizmoStage.isVisible(current))) {
                actorGizmo.render(current.renderer, current.camera);
            }
        };
        if (actorGizmoStage) {
            // Shared-stage actors render into intermediate targets. Draw editor
            // controls after the complete composition so they remain a crisp
            // UI overlay and never enter TAA, bloom, or the group accumulation.
            actorGizmoStage.afterCompose = actorGizmoRenderHook;
        } else {
            // Private stages still own one canvas, so the actor's post-render
            // callback remains the right place for the editor overlay.
            actorGizmoPlayer.afterRender = actorGizmoRenderHook;
        }
    }
    actorGizmo.setEnabled(active, player?.model, player?.camera);
    if (active) player.renderFrame();
}

qs('beatEditorActorGizmoMove')?.addEventListener('click', () => setActorGizmoMode('translate'));
qs('beatEditorActorGizmoRotate')?.addEventListener('click', () => setActorGizmoMode('rotate'));
qs('beatEditorPreviewReset').addEventListener('click', () => { state.previewSettings = { ...DEFAULT_PREVIEW_SETTINGS }; savePreviewSettings(); applyPreviewSettings(); });
qs('beatEditorExportBtn').addEventListener('click', exportScript); qs('beatEditorBackBtn').addEventListener('click', returnToSandbox);
qs('beatEditorJobName').addEventListener('change', event => {
    const name = event.currentTarget.value;
    if (name === state.scriptName) return;
    pushHistory();
    state.scriptName = name;
    setDirty(true);
    void refreshSavedVoicePreview();
    schedulePreviewRefresh({ silent: true });
});
qs('beatEditorJobName').addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    event.currentTarget.blur();
    void saveNamedScript();
});
qs('beatEditorSaveJob').addEventListener('click', saveNamedScript);
qs('beatEditorSavedJob').addEventListener('change', renderJobControls);
qs('beatEditorOpenJob').addEventListener('click', openSavedScript);
qs('beatEditorExportVoices').addEventListener('click', exportAllVoices);
qs('beatEditorExportVoice').addEventListener('click', exportCurrentVoice);
void refreshSavedJobs().catch(() => {});
void loadMotionCatalog();
qs('beatEditorRefreshAudio').addEventListener('click', () => { void refreshAudioCatalog(); });
void refreshAudioCatalog();
qs('beatEditorPlay').addEventListener('click', () => { qs('beatEditorAuto').checked = true; void app.togglePlay(); }); qs('beatEditorPrevious').addEventListener('click', () => { state.selectedIndex = Math.max(0, state.selectedIndex - 1); renderAll(); void app.goTo(state.selectedIndex, { autoplay: false }); }); qs('beatEditorNext').addEventListener('click', () => { state.selectedIndex = Math.min(state.document.beats.length - 1, state.selectedIndex + 1); renderAll(); void app.goTo(state.selectedIndex, { autoplay: false }); }); qs('beatEditorStop').addEventListener('click', () => app.stop()); qs('beatEditorAdvance').addEventListener('click', () => { state.selectedIndex = Math.min(state.document.beats.length - 1, state.selectedIndex + 1); renderAll(); void app.goTo(state.selectedIndex, { autoplay: false }); });
window.addEventListener('beforeunload', () => app.dispose?.(), { once: true });
renderAll();
void (async () => {
    // Load the browser-local image IDs before compiling the initial script so
    // existing customN references are available to both the editor and preview.
    await refreshCustomBackgroundLibrary();
    await refreshPreview({ silent: false, needsResources: true });
})();

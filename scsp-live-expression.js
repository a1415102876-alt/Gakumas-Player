// SCSP event semantics are retargeted to Gakumas' numbered face morphs.
// See SCSP_LIVE_HANDOFF_FOR_CLAUDE.md for verified geometry and assumptions.
const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const clamp = value => Math.min(1, Math.max(0, finite(value)));
const EYES = ['eyes', 'smileEyes', 'winkRight', 'winkLeft', 'winkRightSmile', 'winkLeftSmile'];
const BROWS = ['browUp', 'browDown', 'browSad', 'browSerious'];
const EYE_EVENTS = new Set(['CloseEye', 'OpenEye', 'CloseEyeSmile', 'WinkR', 'WinkL', 'WinkRSmile', 'WinkLSmile']);
const BROW_EVENTS = new Set(['EyebrowAddUp', 'EyebrowAddDown', 'EyebrowSad', 'EyebrowSerious', 'EyebrowNormal']);
const MOUTH_EVENTS = new Set(['MouthNormal', 'MouthLipSerious']);

function curveValue(curve, frame) {
    let low = 0, high = curve.length - 1, found = -1;
    while (low <= high) {
        const mid = (low + high) >> 1;
        if (curve[mid].frame <= frame) { found = mid; low = mid + 1; }
        else high = mid - 1;
    }
    if (found < 0) return 0;
    const key = curve[found];
    const t = key.duration ? clamp((frame - key.frame) / key.duration) : 1;
    return key.from + (key.to - key.from) * t;
}

export function createFaceExpressionTrack(source = {}, fps = 60) {
    const frameRate = finite(source.frameRate ?? source.events?.[0]?.['<FrameRate>k__BackingField'], fps);
    const events = (Array.isArray(source.events) ? source.events : [])
        .map((event, index) => ({
            eventName: String(event?.eventName || ''),
            frame: Math.max(0, finite(event?.startFrame)),
            arg1: Math.max(0, finite(event?.arg1)), arg2: Math.max(0, finite(event?.arg2)), index,
        }))
        .filter(event => EYE_EVENTS.has(event.eventName) || BROW_EVENTS.has(event.eventName) || MOUTH_EVENTS.has(event.eventName))
        .sort((a, b) => a.frame - b.frame || a.index - b.index);
    // Wink arg1 is interpreted as total duration, arg2 as fade-in/out frames.
    // Release keys belong to that wink only: subsequent eye commands cancel them.
    const operations = events.flatMap(event => event.eventName.startsWith('Wink') ? [event, {
        ...event, release: true, frame: event.frame + Math.max(event.arg1 - event.arg2, event.arg2),
    }] : [event]).sort((a, b) => a.frame - b.frame || Number(!a.release) - Number(!b.release) || a.index - b.index);
    const curves = new Map();
    const write = (channel, event, value, duration) => {
        const curve = curves.get(channel) || [];
        curve.push({ frame: event.frame, duration, from: curveValue(curve, event.frame), to: value });
        curves.set(channel, curve);
    };
    let eyeOwner = -1;
    for (const event of operations) {
        const name = event.eventName;
        if (EYE_EVENTS.has(name)) {
            if (event.release && eyeOwner !== event.index) continue;
            if (!event.release) eyeOwner = event.index;
            const wink = name.startsWith('Wink');
            const duration = wink ? event.arg2 : event.arg1;
            const channel = { CloseEye: 'eyes', CloseEyeSmile: 'smileEyes', WinkR: 'winkRight', WinkL: 'winkLeft', WinkRSmile: 'winkRightSmile', WinkLSmile: 'winkLeftSmile' }[name];
            for (const key of EYES) write(key, event, !event.release && key === channel ? (wink ? 1 : clamp(event.arg2 / 100)) : 0, duration);
        } else if (BROW_EVENTS.has(name)) {
            const values = { EyebrowAddUp: 'browUp', EyebrowAddDown: 'browDown', EyebrowSad: 'browSad', EyebrowSerious: 'browSerious' };
            const keys = name === 'EyebrowNormal' ? BROWS : name.startsWith('EyebrowAdd') ? BROWS.slice(0, 2) : BROWS.slice(2);
            for (const key of keys) write(key, event, key === values[name] ? clamp(event.arg1 / 100) : 0, event.arg2);
        } else {
            write('mouthSerious', event, name === 'MouthLipSerious' ? clamp(event.arg2 / 100) : 0, event.arg1);
        }
    }
    return {
        fps: frameRate > 0 ? frameRate : 60, events, channels: [...curves.keys()],
        valueAt(channel, frame) { return curveValue(curves.get(channel) || [], finite(frame)); },
    };
}

export const VOWELS = Object.freeze(['a', 'i', 'u', 'e', 'o']);
export const DEFAULT_LIVE_VISEMES = Object.freeze({ a: 'mouth_032', i: 'mouth_025+mouth_026', u: 'mouth_021', e: 'mouth_025', o: 'mouth_023' });

/** Positive offsetFrame delays sample zero; adjustmentFrames adds an explicit delay. */
export function createMouthTrack(source = {}, { adjustmentFrames = 0 } = {}) {
    const fps = finite(source.frameRate, 60) > 0 ? finite(source.frameRate, 60) : 60;
    const offset = finite(source.offsetFrame) + finite(adjustmentFrames);
    const samples = Array.isArray(source.datas) ? source.datas : [];
    return {
        fps, offset, length: samples.length,
        sampleAt(time) {
            const frame = finite(time) * fps - offset;
            const result = Object.fromEntries(VOWELS.map(key => [key, 0]));
            if (frame < 0 || frame > samples.length - 1) return result;
            const a = Math.floor(frame), b = Math.min(a + 1, samples.length - 1), t = frame - a;
            for (const key of VOWELS) result[key] = clamp(finite(samples[a]?.[key]) * (1 - t) + finite(samples[b]?.[key]) * t);
            // db is not a voice activity gate: the export has vowels at db=-96.
            return result;
        },
    };
}

const MORPHS = Object.freeze({
    eyes: 'eye_001', smileEyes: 'eye_003',
    // glTF face looks +Z: negative X is the character's right side.
    winkRight: 'eye_004', winkLeft: 'eye_005', winkRightSmile: 'eye_011', winkLeftSmile: 'eye_012',
    browUp: 'brow_013', browDown: 'brow_014', browSad: 'brow_001', browSerious: 'brow_003',
});
const morphName = name => String(name).toLowerCase().replace(/^b_(?:eye|brow|mouth)\./, '');

/** Absolute-time face layer; it owns only the categories with imported tracks. */
export class LiveFaceRig {
    constructor(player, { expression = null, mouth = null, visemes = DEFAULT_LIVE_VISEMES, mouthExpressionMorph = '' } = {}) {
        this.expression = expression;
        this.mouth = mouth;
        // LipSerious has no verified equivalent. Enable only with an explicit mapping.
        this.mouthExpressionMorph = morphName(mouthExpressionMorph);
        this.visemes = Object.fromEntries(VOWELS.map(key => [key, String(visemes[key] ?? visemes[key.toUpperCase()] ?? '').split('+').filter(Boolean).map(morphName)]));
        const channels = expression?.channels || [];
        this.ownsEyes = EYES.some(channel => channels.includes(channel));
        this.ownsBrows = BROWS.some(channel => channels.includes(channel));
        this.ownsMouth = Boolean(mouth || (this.mouthExpressionMorph && channels.includes('mouthSerious')));
        this.bindings = (player?.talkMorphBindings?.() || []).map(binding => {
            const entries = Object.entries(binding.dictionary || {}).filter(([, index]) => Number.isInteger(index)).map(([name, index]) => ({ name: morphName(name), index, base: finite(binding.influences[index]) }));
            return {
                influences: binding.influences,
                entries: entries.filter(({ name }) => (this.ownsEyes && /^eye_\d+$/.test(name)) || (this.ownsBrows && /^brow_\d+$/.test(name)) || (this.ownsMouth && /^mouth_\d+$/.test(name))),
            };
        }).filter(binding => binding.entries.length);
        this.lastTime = null;
    }

    apply(time) {
        const frame = finite(time) * (this.expression?.fps || 60);
        const values = new Map(Object.entries(MORPHS).map(([channel, morph]) => [morph, this.expression?.valueAt(channel, frame) || 0]));
        if (this.mouth) {
            const vowels = this.mouth.sampleAt(time);
            // A/E/I shapes overlap; normalize competing vowels to avoid overshoot.
            const scale = 1 / Math.max(1, VOWELS.reduce((sum, key) => sum + vowels[key], 0));
            for (const key of VOWELS) for (const name of this.visemes[key]) values.set(name, clamp((values.get(name) || 0) + vowels[key] * scale));
        }
        if (this.mouthExpressionMorph) {
            const amount = this.expression?.valueAt('mouthSerious', frame) || 0;
            const opening = Math.max(0, ...[...values].filter(([name]) => name.startsWith('mouth_')).map(([, value]) => value));
            values.set(this.mouthExpressionMorph, clamp((values.get(this.mouthExpressionMorph) || 0) + amount * (1 - opening)));
        }
        for (const binding of this.bindings) {
            for (const entry of binding.entries) binding.influences[entry.index] = values.get(entry.name) || 0;
        }
        this.lastTime = finite(time);
        return this.bindings.length > 0;
    }

    restore() {
        for (const binding of this.bindings) for (const entry of binding.entries) binding.influences[entry.index] = entry.base;
        this.lastTime = null;
    }
}

// Plays an exported Unity Timeline (activation + animation tracks) on a
// converted stage. Data comes from E:\SCSP_Live\work\export_timeline.py:
// tracks bind to stage nodes by GameObject id (node.userData.goId); animation
// clips are Unity AnimationCurves (Hermite keys with in/out slopes).
import * as THREE from './vendor/three/build/three.module.js';

const STEPPED = 1e8;
const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);
const DEG = Math.PI / 180;
// Game MonoBehaviour fields animated by the timeline. The export keeps only
// their hashed names. 0xD0E0396A is the stage fade script: an output gain on
// its renderer (light cones 0.5-1, spot cones 0-2, lyric texts 0/1 in
// アイノウ); additive One One beams ignore alpha, so it scales colour too.
// PRISM.Module.MaterialPropertyReceiver.ColorReceiver's `color` (r, g, b, a)
// sets its renderer's _Color: Summer Night Paradise's floating ball lamps
// (blue, green, pink, default) share one material and differ only by it.
// Unity constraint components whose m_Weight clips animate (class id -> type).
const CONSTRAINT_CLASSES = { 895512359: 'aim', 1818360608: 'position', 1818360609: 'rotation', 1818360610: 'scale' };

// Keyed by the hash, which is crc32 of the script's field path ("alpha",
// "color.r", "mainTexST.z", ...); AssetRipper's suffix after it varies.
const SCRIPT_FLOATS = {
    '0xD0E0396A': '_ScriptAlpha', // AlphaReceiver.alpha
    '0x36EEC92': '_ReceiverColor.r', // ColorReceiver.color
    '0x6EB30879': '_ReceiverColor.g',
    '0x1ED9FCF6': '_ReceiverColor.b',
    '0x87D0AD4C': '_ReceiverColor.a',
    '0x9B01F251': '_LightInfluence', // LightInfluenceReceiver.lightInfluence
    // MainTexSTReceiver.mainTexST: the star and heart "drawing" scrolls the
    // stroke texture across the mesh by its X offset.
    '0x5A96AEAA': '_MainTex_ST.x',
    '0x2D919E3C': '_MainTex_ST.y',
    '0xB498CF86': '_MainTex_ST.z',
    '0xCA29B33B': '_MainTex_ST.w',
};
/** The material value a hashed script field drives ("script_0xHASH_suffix"), or undefined. */
export function scriptFloat(attribute) {
    const match = /^script_(0x[0-9A-Fa-f]+)_/.exec(attribute || '');
    return match ? SCRIPT_FLOATS[`0x${match[1].slice(2).toUpperCase()}`] : undefined;
}

/** Evaluate a Unity AnimationCurve: keys are [time, value, inSlope, outSlope]. */
export function evalCurve(keys, time, component = -1) {
    const pick = v => (component >= 0 ? v[component] : v);
    if (!keys.length) return 0;
    if (time <= keys[0][0]) return pick(keys[0][1]);
    const last = keys[keys.length - 1];
    if (time >= last[0]) return pick(last[1]);
    let lo = 0;
    let hi = keys.length - 1;
    while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (keys[mid][0] <= time) lo = mid; else hi = mid;
    }
    const a = keys[lo];
    const b = keys[hi];
    const v0 = pick(a[1]);
    const v1 = pick(b[1]);
    const out0 = pick(a[3]);
    const in1 = pick(b[2]);
    if (Math.abs(out0) >= STEPPED || Math.abs(in1) >= STEPPED) return v0;
    const dt = b[0] - a[0];
    const s = (time - a[0]) / dt;
    const s2 = s * s;
    const s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * v0 + (s3 - 2 * s2 + s) * out0 * dt + (-2 * s3 + 3 * s2) * v1 + (s3 - s2) * in1 * dt;
}

/**
 * Local clip time at timeline `time`, honouring Unity's extrapolation modes
 * (0 none, 1 hold, 2 loop, 3 ping-pong, 4 continue). Returns null when the
 * clip does not affect this time. `inside` tells a real clip from a gap fill.
 */
function clipTime(clip, time, last = false) {
    const end = clip.start + clip.duration;
    let local;
    let inside = true;
    if (time < clip.start) {
        if (!clip.pre || time < clip.start - clip.preTime) return null;
        inside = false;
        local = clip.pre === 1 ? 0 : clip.pre === 4 ? time - clip.start : wrap(time - clip.start, clip.duration, clip.pre === 3);
    } else if (time >= end) {
        // A track's last clip extrapolates to the end of the timeline (Unity
        // serializes its m_PostExtrapolationTime as 0).
        if (!clip.post || (!last && time > end + clip.postTime)) return null;
        inside = false;
        local = clip.post === 1 ? clip.duration : clip.post === 4 ? time - clip.start : wrap(time - clip.start, clip.duration, clip.post === 3);
    } else {
        local = time - clip.start;
    }
    return { local: local * (clip.timeScale || 1) + (clip.clipIn || 0), inside };
}

function wrap(value, length, pingPong) {
    if (!(length > 0)) return 0;
    if (!pingPong) return ((value % length) + length) % length;
    const cycle = ((value % (2 * length)) + 2 * length) % (2 * length);
    return cycle <= length ? cycle : 2 * length - cycle;
}

/**
 * The clip governing a track at `time`, as Unity resolves it: inside clips the
 * latest-starting one wins (overlaps are crossfades); in a gap the previous
 * clip's post-extrapolation applies; before the first clip, its pre-extrapolation.
 */
export function activeClip(track, time) {
    track.sorted ||= [...track.clips].sort((a, b) => a.start - b.start);
    const clips = track.sorted;
    let inside = null;
    let before = null;
    for (const clip of clips) {
        if (clip.start > time) break;
        if (time < clip.start + clip.duration) inside = clip;
        else before = clip;
    }
    if (inside) return { clip: inside, local: clipTime(inside, time).local };
    const candidate = before || clips[0];
    const at = candidate ? clipTime(candidate, time, candidate === clips[clips.length - 1]) : null;
    return at ? { clip: candidate, local: at.local } : null;
}

/**
 * Clips contributing to an animation track at `time`, with mix weights.
 * Overlapping clips crossfade: the later clip's weight ramps linearly from 0
 * at its start to 1 where the earlier one ends. Outside every clip, the
 * governing clip's extrapolation applies at full weight.
 */
export function blendedClips(track, time) {
    track.sorted ||= [...track.clips].sort((a, b) => a.start - b.start);
    const inside = track.sorted.filter(clip => clip.start <= time && time < clip.start + clip.duration);
    if (inside.length >= 2) {
        const a = inside[inside.length - 2];
        const b = inside[inside.length - 1];
        const overlapEnd = Math.min(a.start + a.duration, b.start + b.duration);
        const span = overlapEnd - b.start;
        const weight = span > 1e-6 ? Math.min(1, Math.max(0, (time - b.start) / span)) : 1;
        return [
            { clip: a, local: clipTime(a, time).local, weight: 1 - weight },
            { clip: b, local: clipTime(b, time).local, weight },
        ].filter(entry => entry.weight > 0);
    }
    const hit = activeClip(track, time);
    return hit ? [{ ...hit, weight: 1 }] : [];
}

function unityEulerToGltf(x, y, z, out) {
    // Unity applies Z, then X, then Y; glTF mirrors X: (qx, -qy, -qz, qw).
    const q = new THREE.Quaternion().setFromAxisAngle(AXIS_Y, y * DEG)
        .multiply(new THREE.Quaternion().setFromAxisAngle(AXIS_X, x * DEG))
        .multiply(new THREE.Quaternion().setFromAxisAngle(AXIS_Z, z * DEG));
    return out.set(q.x, -q.y, -q.z, q.w);
}

/** Crossfade effect parameters: numbers and numeric arrays mix, anything else switches halfway. */
export function blendParams(a, b, weight) {
    const out = {};
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
        const x = a[key];
        const y = b[key];
        if (typeof x === 'number' && typeof y === 'number' && key !== 'enable') out[key] = x + (y - x) * weight;
        else if (Array.isArray(x) && Array.isArray(y) && x.length === y.length && x.every(v => typeof v === 'number')) out[key] = x.map((v, i) => v + (y[i] - v) * weight);
        else out[key] = weight < 0.5 ? (x ?? y) : (y ?? x);
    }
    return out;
}

/** Crossfade two clip poses (`weight` is b's share). Values only one clip sets are kept as they are. */
export function blendPoses(a, b, weight) {
    const out = new Map();
    for (const node of new Set([...a.keys(), ...b.keys()])) {
        const x = a.get(node) || {};
        const y = b.get(node) || {};
        const values = {};
        if (x.position && y.position) values.position = x.position.clone().lerp(y.position, weight);
        else values.position = x.position || y.position;
        if (x.scale && y.scale) values.scale = x.scale.clone().lerp(y.scale, weight);
        else values.scale = x.scale || y.scale;
        if (x.quaternion && y.quaternion) values.quaternion = x.quaternion.clone().slerp(y.quaternion, weight);
        else values.quaternion = x.quaternion || y.quaternion;
        if (x.visible != null && y.visible != null) values.visible = weight < 0.5 ? x.visible : y.visible;
        else values.visible = x.visible ?? y.visible;
        if (x.constraintActive || y.constraintActive) values.constraintActive = weight < 0.5 ? { ...y.constraintActive, ...x.constraintActive } : { ...x.constraintActive, ...y.constraintActive };
        if (x.constraintWeight || y.constraintWeight) {
            values.constraintWeight = { ...(x.constraintWeight || {}) };
            for (const [type, value] of Object.entries(y.constraintWeight || {})) {
                values.constraintWeight[type] = type in values.constraintWeight
                    ? values.constraintWeight[type] + (value - values.constraintWeight[type]) * weight : value;
            }
        }
        if (x.constraintOffset || y.constraintOffset) {
            values.constraintOffset = { ...(x.constraintOffset || {}) };
            for (const [axis, value] of Object.entries(y.constraintOffset || {})) {
                values.constraintOffset[axis] = axis in values.constraintOffset
                    ? values.constraintOffset[axis] + (value - values.constraintOffset[axis]) * weight : value;
            }
        }
        if (x.material || y.material) {
            values.material = { ...(x.material || {}) };
            for (const [key, value] of Object.entries(y.material || {})) {
                values.material[key] = key in values.material ? values.material[key] + (value - values.material[key]) * weight : value;
            }
        }
        out.set(node, values);
    }
    return out;
}

/**
 * A Unity child by name. GLTFLoader sanitizes names (spaces, dots, ...) and
 * makes repeated ones unique with a "_<n>" suffix ("offset" -> "offset_15"),
 * so an exact match is tried first, then the suffixed form.
 */
export function childNamed(node, name) {
    const want = THREE.PropertyBinding.sanitizeNodeName(name);
    return node.children.find(child => child.name === want)
        || node.children.find(child => child.name.startsWith(`${want}_`) && /^\d+$/.test(child.name.slice(want.length + 1)))
        || null;
}

function findPath(root, path) {
    if (!path) return root;
    let node = root;
    for (const part of path.split('/')) {
        node = childNamed(node, part);
        if (!node) return null;
    }
    return node;
}

/**
 * Which of a Live's variant tracks the game plays. Track groups hold
 * alternatives the game picks at runtime, and the asset's mute flags only
 * record the authoring state (often the lowest quality):
 *  - quality grades: sibling groups Grade_01, Grade_02, Grade_03 (possibly
 *    under GradeHigh): the highest plays (the MV is the top quality);
 *  - lineup variants: sibling groups Name_<idol> (Bloom_Mei, Grade_03_Mei,
 *    PersonalLight_Mei) play when that idol is in the song's original lineup
 *    (`characters`, lower-case names); otherwise the plain Name or Name_Other.
 * Returns the tracks with `muted` resolved for every track inside such a
 * group; tracks outside variant groups keep their authored flag.
 */
// Shiny Colors idols as SCSP names them in asset and track names (cs_*_01mano ... 28haruki).
const SCSP_IDOLS = new Set(['mano', 'hiori', 'meguru', 'kogane', 'mamimi', 'sakuya', 'yuika', 'kiriko', 'kaho', 'chiyoko',
    'juri', 'rinze', 'natsuha', 'amana', 'tenka', 'chiyuki', 'asahi', 'fuyuko', 'mei', 'toru', 'madoka', 'koito', 'hinana',
    'nichika', 'mikoto', 'luca', 'hana', 'haruki']);

export function resolveTrackVariants(tracks, characters = []) {
    const cast = new Set(characters.map(name => String(name).toLowerCase()));
    const paths = tracks.map(track => String(track.group || '').split('/'));
    const allSegments = new Set(paths.flat());
    const isGrade = segment => /^Grade/i.test(segment);
    const gradeOf = parts => Math.max(0, ...parts.map(segment => Number(/^Grade_?0*(\d+)/i.exec(segment)?.[1] || 0)));
    // Name_<idol|Other> is a lineup variant when the plain Name or another Name_<x> exists.
    const split = segment => {
        const m = /^(.+?)_([A-Za-z]+)$/.exec(segment);
        if (!m || isGrade(segment) && !/^Grade_?\d+_/i.test(segment)) return { base: segment, suffix: null };
        // Only idol names and Other mark lineup variants (Type_A / Type_B are not).
        if (!SCSP_IDOLS.has(m[2].toLowerCase()) && m[2].toLowerCase() !== 'other') return { base: segment, suffix: null };
        const base = m[1];
        const variant = allSegments.has(base) || [...allSegments].some(other => other !== segment && other.startsWith(base + '_'));
        return variant ? { base, suffix: m[2].toLowerCase() } : { base: segment, suffix: null };
    };
    const info = paths.map((parts, index) => {
        let suffix = null;
        const key = parts.filter(segment => !isGrade(segment) || /^Grade_?\d+_/i.test(segment)).map(segment => {
            const part = split(segment);
            if (part.suffix) suffix = part.suffix;
            return isGrade(part.base) ? '' : part.base;
        }).filter(Boolean).join('/');
        // Variants are alternatives for the same object: grade groups hold different
        // effects (Laser_B only at Grade_01/02), so the target is part of the key.
        // Quality variants can also be separate objects (Laser_B_Grade_01/_02,
        // Bubble_Grade_01/_GradeHigh): compare them by their name without it.
        const target = tracks[index].kind === 'effect' ? ''
            : String(tracks[index].targetName || tracks[index].target).replace(/_Grade(?:High|_?\d+)$/i, '');
        return { key: `${tracks[index].kind}|${tracks[index].effect || ''}|${target}|${key}`, grade: gradeOf(parts), suffix, variant: suffix != null || parts.some(isGrade) };
    });
    const groups = new Map();
    info.forEach((entry, index) => {
        if (!groups.has(entry.key)) groups.set(entry.key, []);
        groups.get(entry.key).push(index);
    });
    const muted = tracks.map(track => track.muted);
    for (const members of groups.values()) {
        if (members.length < 2 || !members.some(index => info[index].variant)) continue;
        const inCast = members.filter(index => info[index].suffix && info[index].suffix !== 'other' && cast.has(info[index].suffix));
        let chosen = inCast.length ? inCast : members.filter(index => !info[index].suffix || info[index].suffix === 'other');
        if (!chosen.length) chosen = members;
        const top = Math.max(...chosen.map(index => info[index].grade));
        chosen = chosen.filter(index => info[index].grade === top);
        for (const index of members) muted[index] = !chosen.includes(index);
    }
    return tracks.map((track, index) => (muted[index] === track.muted ? track : { ...track, muted: muted[index] }));
}

export class StageTimeline {
    constructor(root, data, { characters = [] } = {}) {
        this.root = root;
        this.anims = data.anims || {};
        this.volume = data.volume || {};
        this.nodeByGo = new Map();
        root.traverse(node => { if (node.userData?.goId != null) this.nodeByGo.set(node.userData.goId, node); });
        data = { ...data, tracks: resolveTrackVariants(data.tracks || [], characters) };
        const usable = (data.tracks || []).filter(track => !track.muted && this.nodeByGo.has(track.target));
        this.activation = usable.filter(track => track.kind === 'activation');
        this.animation = usable.filter(track => track.kind === 'animation');
        this.activationTargets = new Map();
        for (const track of this.activation) {
            const node = this.nodeByGo.get(track.target);
            if (!this.activationTargets.has(node)) this.activationTargets.set(node, []);
            this.activationTargets.get(node).push(track);
        }
        // An activation track sets its object's state every frame it plays, so
        // where one exists it governs; an EffectPlayMarker's lifetime only
        // switches the object on (nightp's heart: marker life 10 s, activation
        // clip 31.7-33.6 s; it stayed on until 41.7 s).
        for (const [node, tracks] of this.activationTargets) {
            const explicit = tracks.filter(track => track.source !== 'effectPlayMarker');
            if (explicit.length && explicit.length < tracks.length) this.activationTargets.set(node, explicit);
        }
        // Effect objects (export_timeline.py effectControllers) show only while
        // an effect-play track runs them; one without any is never played.
        this.idleEffects = (data.effectControllers || []).map(go => this.nodeByGo.get(go))
            .filter(node => node && !this.activationTargets.has(node));
        // Post-processing and lighting clips (bloom, grading, vignette, ...):
        // one unmuted track per effect, plus per-idol personal lights.
        // Effect/FocusCamera and Effect/FixedCamera hold the game's other
        // camera modes (one static clip each). Some Lives leave them unmuted;
        // they would override the MV's own Effect/NormalCamera tracks.
        const effects = (data.tracks || []).filter(track => track.kind === 'effect' && !track.muted);
        const normal = effects.some(track => /\/NormalCamera\//.test(track.group || ''));
        this.effectTracks = normal ? effects.filter(track => !/\/(FocusCamera|FixedCamera)\//.test(track.group || '')) : effects;
        this.rest = new Map();
        this.bindings = new Map();
        this.materialState = new Map();
        this.stats = { activation: this.activation.length, animation: this.animation.length, skipped: (data.tracks || []).length - usable.length };
        // PRISM MaterialPropertyReceiver values (export_timeline.py receivers) are
        // NOT a resting state: nightp's MV shows the logo (AlphaReceiver 0) and the
        // pool spotlights (ColorReceiver black) at 2 s with no clip driving them.
        // Receivers apply only when the timeline animates them (SCRIPT_FLOATS).
        // `?receivers=1` applies them anyway, for comparison.
        this.receiverProps = new Map();
        const applyDefaults = typeof location !== 'undefined' && new URLSearchParams(location.search).get('receivers') === '1';
        for (const receiver of applyDefaults ? data.receivers || [] : []) {
            const node = this.nodeByGo.get(receiver.go);
            if (node) this.receiverProps.set(node, { ...(this.receiverProps.get(node) || {}), ...receiver.props });
        }
        for (const node of this.receiverProps.keys()) this.materialsOf(node);
        this.stats.receivers = this.receiverProps.size;
    }

    remember(node) {
        if (!this.rest.has(node)) {
            this.rest.set(node, { position: node.position.clone(), quaternion: node.quaternion.clone(), scale: node.scale.clone(), visible: node.visible,
                constraintOffset: node.userData.unityParentOffset ? { ...node.userData.unityParentOffset } : null });
        }
    }

    /** Curve -> node binding, cached per (track target, curve). */
    bind(target, curve) {
        let byTarget = this.bindings.get(target);
        if (!byTarget) { byTarget = new Map(); this.bindings.set(target, byTarget); }
        if (!byTarget.has(curve)) {
            const node = findPath(target, curve.path);
            if (node) this.remember(node);
            byTarget.set(curve, node);
        }
        return byTarget.get(curve);
    }

    materialsOf(node) {
        let state = this.materialState.get(node);
        if (!state) {
            // This GameObject's own renderer: the node itself, or (for several
            // materials) the primitive meshes GLTFLoader puts directly under it.
            const meshes = node.isMesh ? [node] : node.children.filter(child => child.isMesh && child.userData?.goId == null);
            state = [];
            for (const mesh of meshes) {
                // Game shaders translated from a capture (live-captured-shaders.js)
                // keep their own material; their colours live in constant buffers.
                if ([mesh.material].flat().some(material => material.userData?.capturedShader)) continue;
                const list = [mesh.material].flat().map(material => {
                    const copy = material.clone();
                    // clone() drops shader patches (scrolling, masks); keep them.
                    const originalHook = material.onBeforeCompile;
                    const originalUniforms = originalHook?.gkAllInOneUniforms;
                    if (originalUniforms) {
                        // Timeline-controlled values belong to this renderer, even
                        // when several meshes originally shared one material.
                        const uniforms = {
                            gkGain: { value: originalUniforms.gkGain.value },
                            gkMainAlpha: { value: originalUniforms.gkMainAlpha.value },
                            gkMainST: { value: originalUniforms.gkMainST.value.clone() },
                        };
                        copy.onBeforeCompile = function (shader, renderer) {
                            originalHook.call(this, shader, renderer);
                            Object.assign(shader.uniforms, uniforms);
                        };
                        copy.onBeforeCompile.gkAllInOneUniforms = uniforms;
                        copy.onBeforeCompile.gkReceivers = originalHook.gkReceivers;
                    } else {
                        copy.onBeforeCompile = originalHook;
                    }
                    copy.customProgramCacheKey = material.customProgramCacheKey;
                    return { material: copy, color: copy.color.clone(), opacity: copy.opacity,
                        mainAlpha: originalUniforms?.gkMainAlpha.value, mainST: originalUniforms?.gkMainST.value.clone() };
                });
                mesh.material = Array.isArray(mesh.material) ? list.map(entry => entry.material) : list[0].material;
                state.push(...list);
            }
            this.materialState.set(node, state);
            // A PRISM receiver's serialized value is this renderer's resting state.
            const base = this.receiverProps?.get(node);
            if (base) {
                this.applyMaterial(node, base);
                for (const entry of state) {
                    entry.color.copy(entry.material.color);
                    entry.opacity = entry.material.opacity;
                    entry.gain = entry.material.onBeforeCompile?.gkAllInOneUniforms?.gkGain?.value ?? 1;
                }
            }
        }
        return state;
    }

    apply(time) {
        // Activation: an object is on only inside one of its clips.
        for (const [node, tracks] of this.activationTargets) {
            node.visible = tracks.some(track => track.clips.some(clip => time >= clip.start && time < clip.start + clip.duration));
        }
        // PRISM EffectController objects that no playing track starts stay off
        // (e.g. the quality variant whose marker track is muted).
        for (const node of this.idleEffects) node.visible = false;
        // Animated nodes return to their scene pose before the clips write.
        for (const [node, rest] of this.rest) {
            node.position.copy(rest.position);
            node.quaternion.copy(rest.quaternion);
            node.scale.copy(rest.scale);
            if (rest.constraintOffset) Object.assign(node.userData.unityParentOffset, rest.constraintOffset);
            // Unity constraint weights fall back to the scene value outside their clips.
            delete node.userData.unityConstraintWeight;
            delete node.userData.unityConstraintActive;
        }
        for (const state of this.materialState.values()) {
            for (const entry of state) {
                entry.material.color.copy(entry.color);
                entry.material.opacity = entry.opacity;
                const gain = entry.material.onBeforeCompile?.gkAllInOneUniforms?.gkGain;
                if (gain) gain.value = entry.gain ?? 1;
                const mainAlpha = entry.material.onBeforeCompile?.gkAllInOneUniforms?.gkMainAlpha;
                if (mainAlpha) mainAlpha.value = entry.mainAlpha;
                const mainST = entry.material.onBeforeCompile?.gkAllInOneUniforms?.gkMainST;
                if (mainST && entry.mainST) mainST.value.copy(entry.mainST);
            }
        }
        for (const track of this.animation) {
            const hits = blendedClips(track, time);
            const poses = hits.map(hit => ({ weight: hit.weight, pose: this.evaluate(track, hit) })).filter(entry => entry.pose);
            if (!poses.length) continue;
            const pose = poses.length === 1 ? poses[0].pose : blendPoses(poses[0].pose, poses[1].pose, poses[1].weight);
            for (const [node, values] of pose) {
                if (values.position) node.position.copy(values.position);
                if (values.quaternion) node.quaternion.copy(values.quaternion);
                if (values.scale) node.scale.copy(values.scale);
                if (values.visible != null) node.visible = values.visible;
                if (values.constraintWeight) node.userData.unityConstraintWeight = { ...node.userData.unityConstraintWeight, ...values.constraintWeight };
                if (values.constraintActive) node.userData.unityConstraintActive = { ...node.userData.unityConstraintActive, ...values.constraintActive };
                if (values.constraintOffset && node.userData.unityParentOffset) {
                    Object.assign(node.userData.unityParentOffset, values.constraintOffset);
                }
                if (values.material) this.applyMaterial(node, values.material);
            }
        }
    }

    /** One clip's values at its local time: Map(node -> { position, quaternion, scale, visible, material }). */
    evaluate(track, hit) {
        const anim = this.anims[hit.clip.anim];
        if (!anim) return null;
        // AnimationPlayableAsset.m_Loop: 0 follows the clip, 1 on, 2 off.
        const loops = hit.clip.loop === '1' || (hit.clip.loop !== '2' && anim.loop);
        const t = loops && anim.stop > 0 ? wrap(hit.local, anim.stop, false) : Math.min(hit.local, anim.stop || hit.local);
        const target = this.nodeByGo.get(track.target);
        const pose = new Map();
        const entry = node => {
            if (!pose.has(node)) pose.set(node, {});
            return pose.get(node);
        };
        for (const curve of anim.curves) {
            const node = this.bind(target, curve);
            if (!node) continue;
            if (curve.prop === 'position') {
                const position = new THREE.Vector3(-evalCurve(curve.keys, t, 0), evalCurve(curve.keys, t, 1), evalCurve(curve.keys, t, 2));
                if (!curve.path && hit.clip.removeStartOffset) {
                    // Root motion (the bound object's own curve) with Remove Start
                    // Offset: relative to the clip's first frame, from the track
                    // offset (TransformOffsets) or the object's scene position
                    // (SceneOffsets / Auto). nightp's floats only bob in Y; their
                    // absolute X/Z (-10, -9) moved them 10 m off.
                    const first = curve.keys[0][1];
                    position.sub(new THREE.Vector3(-first[0], first[1], first[2]));
                    const offset = track.offsetMode === 0 && Array.isArray(track.offsetPosition)
                        ? new THREE.Vector3(-track.offsetPosition[0], track.offsetPosition[1], track.offsetPosition[2])
                        : this.rest.get(node)?.position;
                    if (offset) position.add(offset);
                }
                entry(node).position = position;
            } else if (curve.prop === 'scale') {
                entry(node).scale = new THREE.Vector3(evalCurve(curve.keys, t, 0), evalCurve(curve.keys, t, 1), evalCurve(curve.keys, t, 2));
            } else if (curve.prop === 'euler') {
                entry(node).quaternion = unityEulerToGltf(evalCurve(curve.keys, t, 0), evalCurve(curve.keys, t, 1), evalCurve(curve.keys, t, 2), new THREE.Quaternion());
            } else if (curve.prop === 'rotation') {
                entry(node).quaternion = new THREE.Quaternion(evalCurve(curve.keys, t, 0), -evalCurve(curve.keys, t, 1), -evalCurve(curve.keys, t, 2), evalCurve(curve.keys, t, 3)).normalize();
            } else if (curve.prop === 'float') {
                const value = evalCurve(curve.keys, t);
                if (curve.attribute === 'm_IsActive') {
                    entry(node).visible = value > 0.5;
                } else if (curve.attribute === 'm_Active' && CONSTRAINT_CLASSES[curve.classID]) {
                    // Is Active off: the constraint stops and its object keeps its pose.
                    const values = entry(node);
                    values.constraintActive ||= {};
                    values.constraintActive[CONSTRAINT_CLASSES[curve.classID]] = value > 0.5;
                } else if (curve.attribute === 'm_Weight' && CONSTRAINT_CLASSES[curve.classID]) {
                    const values = entry(node);
                    values.constraintWeight ||= {};
                    values.constraintWeight[CONSTRAINT_CLASSES[curve.classID]] = value;
                } else if (/^m_TranslationOffsets\.Array\.data\[0\]\.[xyz]$/.test(curve.attribute)) {
                    const values = entry(node);
                    values.constraintOffset ||= {};
                    values.constraintOffset[curve.attribute.at(-1)] = value;
                } else if (curve.attribute.startsWith('material.')) {
                    const values = entry(node);
                    values.material ||= {};
                    values.material[curve.attribute.slice(9)] = value;
                } else if (scriptFloat(curve.attribute)) {
                    const values = entry(node);
                    values.material ||= {};
                    values.material[scriptFloat(curve.attribute)] = value;
                }
            }
        }
        return pose;
    }

    /**
     * Effect values at `time`: { effectName: params } from each effect track's
     * governing clip. Personal lights are listed per bound object.
     */
    effects(time) {
        const out = { personalLight: [] };
        for (const track of this.effectTracks) {
            // Overlapping effect clips crossfade like animation clips.
            const hits = blendedClips(track, time);
            if (!hits.length) continue;
            const params = hits.length === 1
                ? hits[0].clip.params || {}
                : blendParams(hits[0].clip.params || {}, hits[1].clip.params || {}, hits[1].weight);
            if (track.effect === 'personalLight') {
                // PersonalLight/CharacterN lights the idol at stage position N + 1.
                const character = /Character(\d+)/.exec(track.group || '');
                out.personalLight.push({ target: track.targetName, character: character ? Number(character[1]) : null, params });
            }
            else out[track.effect] = params;
        }
        // The scene's Volume profile underneath (export_timeline.py `volume`):
        // what no clip overrides still applies, e.g. nightp's 0.2 vignette.
        for (const [effect, base] of Object.entries(this.volume)) {
            out[effect] = out[effect] ? { ...base, ...out[effect] } : { ...base };
        }
        return out;
    }

    applyMaterial(node, props) {
        for (const entry of this.materialsOf(node)) {
            const material = entry.material;
            for (const key of ['_BaseColor', '_Color']) {
                if (props[`${key}.r`] == null) continue;
                // Serialized (sRGB) colour values, decoded as Unity does.
                material.color.setRGB(props[`${key}.r`], props[`${key}.g`] ?? 1, props[`${key}.b`] ?? 1).convertSRGBToLinear();
                if (props[`${key}.a`] != null) material.opacity = entry.opacity * props[`${key}.a`];
            }
            if (props['_ReceiverColor.r'] != null) {
                material.color.setRGB(props['_ReceiverColor.r'], props['_ReceiverColor.g'] ?? 1, props['_ReceiverColor.b'] ?? 1).convertSRGBToLinear();
                // Opaque Giken shaders read _Color.rgb only (blue and pink lamps carry a = 0).
                // Only shaders whose _Color carries alpha read it (AllinOne, Unlit/Transparent);
                // Giken light panels and LightObjectAdjust take _Color.rgb.
                if (props['_ReceiverColor.a'] != null && material.transparent && /AllinOne|Transparent/.test(material.userData?.unity?.shader || '')) {
                    material.opacity = entry.opacity * props['_ReceiverColor.a'];
                }
            }
            if (props._Alpha != null) material.opacity *= props._Alpha;
            // Receiver-set uniforms (live-stage-materials gkReceivers): the water's
            // _LightInfluence and scrolled _MainTex_ST, the stage light influence.
            const hooks = material.onBeforeCompile?.gkReceivers;
            if (hooks?.lightInfluence && props._LightInfluence != null) {
                const [target, key] = hooks.lightInfluence;
                if (key === 'value') target.value = props._LightInfluence; else target.value[key] = props._LightInfluence;
            }
            const mainST = hooks?.mainST || material.onBeforeCompile?.gkAllInOneUniforms?.gkMainST;
            if (mainST) {
                // A MainTexSTReceiver writes whichever components its clip animates.
                ['x', 'y', 'z', 'w'].forEach(axis => { if (props[`_MainTex_ST.${axis}`] != null) mainST.value[axis] = props[`_MainTex_ST.${axis}`]; });
            }
            if (props._MainAlpha != null) {
                const mainAlpha = material.onBeforeCompile?.gkAllInOneUniforms?.gkMainAlpha;
                if (mainAlpha) mainAlpha.value = props._MainAlpha;
            }
            // The game's fade script (SCRIPT_FLOATS): an output gain on
            // AllinOne effects (additive beams ignore alpha), alpha elsewhere.
            if (props._ScriptAlpha != null) {
                const gain = material.onBeforeCompile?.gkAllInOneUniforms?.gkGain;
                if (gain) gain.value = Math.max(0, props._ScriptAlpha);
                else material.opacity = Math.max(0, props._ScriptAlpha);
            }
            if (material.opacity < 1) material.transparent = true;
        }
    }
}

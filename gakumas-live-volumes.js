// Gakumas live Volume timeline (pure, no three.js): which PostEffect Volumes are on,
// with what weight and priority, at a given time. Mirrors the decompiled
// CampusVolumeTimelineMixerBehaviour.ProcessFrame (see scripts/gakumas-live/volumes.py):
// per track, one active clip -> weight = clip weight; two overlapping clips -> the earlier
// one at weight 1, the later one at the clip weight and priority + 1.
// The result feeds gakumas-scene-core.js resolveVolumeStack together with the stage's own
// scene volumes, so the stage grade / fog / post / actor light code is reused unchanged.
import { clipWeight } from './gakumas-live-equipment-core.js?v=20261130-equipment-v2';
import { volumeContains } from './gakumas-scene-core.js?v=20261123-scsp-bloom-cover';

// Unity VolumeParameter.Interp: numbers (and colours / vectors field by field) lerp,
// everything else switches as soon as t > 0. Nested settings such as VLParaffin's
// FlareSetting blend their colours too (F9 capture, _Flare_Color0/1 during crossfades),
// which the stage's one-level lerpValue does not do.
export function interpolate(from, to, t) {
    if (typeof to === 'number' && typeof from === 'number') return from + (to - from) * t;
    if (to && typeof to === 'object' && from && typeof from === 'object' && Array.isArray(to) === Array.isArray(from)) {
        const out = Array.isArray(to) ? [...to] : { ...to };
        for (const key of Object.keys(to)) out[key] = interpolate(from[key], to[key], t);
        return out;
    }
    return t > 0 ? to : from;
}

// resolveVolumeStack (gakumas-scene-core.js) with deep interpolation: defaults from every
// profile, then enabled volumes containing `point` in ascending priority, lerped by weight.
export function resolveStack(volumes, point = [0, 0, 0]) {
    const stack = {};
    for (const volume of volumes) {
        for (const [name, fields] of Object.entries(volume.profile?.components || {})) {
            stack[name] ||= {};
            for (const [field, entry] of Object.entries(fields)) {
                if (entry && typeof entry === 'object' && 'override' in entry && !(field in stack[name])) stack[name][field] = entry.value;
            }
        }
    }
    const active = volumes
        .map((volume, index) => ({ volume, index }))
        .filter(({ volume }) => volume.enabled !== false && (volume.weight ?? 1) > 0 && volumeContains(volume, point))
        .sort((a, b) => (a.volume.priority - b.volume.priority) || (a.index - b.index));
    const activeComponents = {};
    for (const { volume } of active) {
        const weight = Math.max(0, Math.min(1, volume.weight ?? 1));
        for (const [name, fields] of Object.entries(volume.profile?.components || {})) {
            if (fields.active === 0 || fields.active === false) continue;
            activeComponents[name] = true;
            for (const [field, entry] of Object.entries(fields)) {
                if (!entry || typeof entry !== 'object' || !entry.override) continue;
                stack[name][field] = interpolate(stack[name][field], entry.value, weight);
            }
        }
    }
    return { stack, volumes: active.map(({ volume }) => volume.path), activeComponents };
}

export class LiveVolumeTimeline {
    constructor(data, baseVolumes = []) {
        this.byId = new Map(data.volumes.map(volume => [volume.id, volume]));
        this.tracks = data.tracks;
        this.base = baseVolumes.filter(volume => volume.enabled !== false);
        // A volume a timeline clip switches is off outside its clips, even when the prefab left its
        // GameObject active (kllj-001 cut-077: always on, its useFNumber 0 / smoothness 12.4 took
        // over every later cut's depth of field).
        const timed = new Set(data.tracks.flatMap(track => track.clips.map(clip => clip.volume)));
        this.alwaysOn = data.volumes.filter(volume => volume.enabled && !timed.has(volume.id));
    }

    // [{volume, weight, priority}] switched on by the timeline at `time`.
    activeAt(time) {
        const out = [];
        for (const track of this.tracks) {
            const active = [];
            for (const clip of track.clips) {
                if (time < clip.start || time >= clip.end) continue;
                const weight = clipWeight(clip, time);
                if (weight > 0) active.push({ clip, weight });
                if (active.length === 2) break;
            }
            if (!active.length) continue;
            if (active.length === 1) {
                const volume = this.byId.get(active[0].clip.volume);
                if (volume) out.push({ volume, weight: active[0].weight, priority: volume.priority });
                continue;
            }
            const [a, b] = active;
            const [older, newer] = a.clip.start > b.clip.start ? [b, a] : [a, b];
            const oldVolume = this.byId.get(older.clip.volume);
            const newVolume = this.byId.get(newer.clip.volume);
            if (oldVolume) out.push({ volume: oldVolume, weight: 1, priority: oldVolume.priority });
            if (newVolume) out.push({ volume: newVolume, weight: newer.weight, priority: newVolume.priority + 1 });
        }
        return out;
    }

    // Resolved stack for `time`: stage volumes, the always-on live default, then the timeline's.
    // `key` changes only when the set of volumes or their weights / priorities change.
    resolve(time, point = [0, 0, 0]) {
        const active = this.activeAt(time);
        const volumes = [
            ...this.base,
            ...this.alwaysOn,
            ...active.map(({ volume, weight, priority }) => ({ ...volume, enabled: true, weight, priority })),
        ];
        const key = active.map(({ volume, weight, priority }) => `${volume.id}:${weight.toFixed(4)}:${priority}`).join('|');
        return { ...resolveStack(volumes, point), key, active };
    }
}

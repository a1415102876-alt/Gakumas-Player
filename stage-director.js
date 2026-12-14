// Deterministic staging choices for a later player or LLM planner.
// There is no model call in this path.
//
// Hookup (not wired in this change):
//
// 1. Formations from stage-formation.js are metres and degrees in a local frame
//    (+X right, +Y up, +Z toward the camera, yaw 0 facing +Z). To sit one on a
//    scene, take the actor station applyBeatLayout already resolves from the
//    exported generic-* cameras (or a calibrated layout) and pass it to
//    placeFormation(). The anchor yaw is atan2(forwardX, forwardZ) converted
//    from radians to degrees, the same angle scene-placement-overrides.js uses
//    when it rebases a camera. Do not
//    replace getShotPreset. When a Beat tag is ready to carry a formation id,
//    map the chosen camera's `size` onto wide / medium / close / reaction and
//    leave `keep` meaning "hold the current staging camera".
// 2. Camera `dof` is an intent, not a finished beat.dof. `aperture` is an
//    f-number hint inside the parser's 1.2–22 range. `focus: 'subject'` or
//    `'background'` still needs a distance in metres once the view exists;
//    background_blur and foreground_blur_background_focus say which way that
//    distance should fall. BEAT_CAMERA_MOTIONS stays empty — these presets are
//    not the removed camera-motion protocol.
// 3. Call selectStaging again on a speaker change and pass the current
//    formation id plus previousSpeaker. The formation stays; only cameraId
//    changes (OTS, shot-reverse-shot, or who is in close-up). Change formation
//    when the actor count or the relationship changes.
// 4. StageAttentionController still yaws the whole model root. Feed the other
//    actor's position to solveLayeredLookAt (stage-look-at.js) and apply `body`
//    as a small root yaw. Leave `head` and `eye` for a rig. This layer names
//    no bones and does not import Three.js.
//
// Preview hookup lives at staging-preview.html + staging-hookup.js.
// These modules are still not imported by the main player / Beat path.
//
// Tests:
//   node --test tests/stage-formation.test.mjs tests/stage-director.test.mjs tests/stage-look-at.test.mjs

import { getFormation, resolveFormationForMedium } from './stage-formation.js';

export const RELATIONSHIPS = Object.freeze([
    'address_camera',
    'talking',
    'front_back',
    'one_vs_two',
]);

const RELATIONSHIP_ALIASES = Object.freeze({
    address_camera: 'address_camera',
    camera: 'address_camera',
    producer: 'address_camera',
    audience: 'address_camera',
    to_camera: 'address_camera',
    present: 'address_camera',
    talking: 'talking',
    conversation: 'talking',
    each_other: 'talking',
    dialogue: 'talking',
    talk: 'talking',
    front_back: 'front_back',
    depth: 'front_back',
    one_vs_two: 'one_vs_two',
    one_v_two: 'one_vs_two',
    '1_vs_2': 'one_vs_two',
    '1v2': 'one_vs_two',
    versus: 'one_vs_two',
    confrontation: 'one_vs_two',
});

function normalizeToken(value) {
    return String(value ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
}

function normalizeMedium(medium) {
    const token = normalizeToken(medium);
    return token === '3d' || token === '2d' ? token : '';
}

function normalizeCount(value) {
    const count = Number(value);
    return Number.isInteger(count) ? count : null;
}

function normalizeRelationship(value, actorCount) {
    const alias = RELATIONSHIP_ALIASES[normalizeToken(value)];
    if (alias) return alias;
    return actorCount >= 3 ? 'talking' : 'address_camera';
}

// The 3D picture of the relationship. resolveFormationForMedium swaps in the
// 2D equivalent (and the reverse) when that id is not available.
function preferredFormation(actorCount, relationship) {
    if (actorCount <= 1) return 'single';
    if (actorCount === 2) {
        if (relationship === 'talking') return 'duo_face_to_face';
        if (relationship === 'front_back') return 'duo_front_back';
        return 'duo_side_by_side';
    }
    if (relationship === 'one_vs_two') return 'trio_one_vs_two';
    // Three people facing the camera use the V (native on both 3D and 2D).
    if (relationship === 'address_camera') return 'trio_v_shape';
    return 'trio_circle';
}

function safeResolve(id, medium) {
    try {
        return resolveFormationForMedium(id, medium);
    } catch {
        return null;
    }
}

function cameraById(formation, id) {
    if (!formation || id == null || id === '') return null;
    return formation.cameras.find(camera => camera.id === id) || null;
}

function matchSlot(formation, speaker) {
    if (!formation || speaker == null || speaker === '') return null;
    if (typeof speaker === 'number' && Number.isInteger(speaker)) {
        return formation.slots[speaker]?.id || null;
    }
    const token = normalizeToken(speaker);
    if (/^\d+$/.test(token)) return formation.slots[Number(token)]?.id || null;
    const slot = formation.slots.find(entry => entry.id === token || entry.aliases.includes(token));
    return slot?.id || null;
}

/**
 * Camera that features `speakerSlot`, keeping the current shot size when the
 * formation has both a medium and a close version. Establishing shots (no
 * subject) give way to that speaker's shot.
 * @param {ReturnType<typeof getFormation>} formation
 * @param {string|null} speakerSlot
 * @param {string} [currentCameraId]
 */
export function cameraForSpeaker(formation, speakerSlot, currentCameraId) {
    const current = cameraById(formation, currentCameraId);
    const subjectCameras = speakerSlot
        ? formation.cameras.filter(camera => camera.subjectSlot === speakerSlot)
        : [];
    if (!subjectCameras.length) return current || cameraById(formation, formation.defaultCameraId);
    if (current) {
        const sameSize = subjectCameras.find(camera => camera.size === current.size && camera.family === current.family)
            || subjectCameras.find(camera => camera.size === current.size);
        if (sameSize) return sameSize;
    }
    return subjectCameras.find(camera => camera.speakerShot) || subjectCameras[0];
}

/**
 * Keep the speaker in frame. A camera tied to a standing position (subjectSlot,
 * e.g. between_two_to_left) only means "close on whoever stands there", and the
 * script writer does not know who stands where. If it features someone else, or
 * shows the speaker only as a blurred foreground shoulder, switch to the same
 * kind of shot on the speaker. Cameras without a subject (wide, pair shots that
 * include the speaker) stay as they are.
 * @param {ReturnType<typeof getFormation>} formation
 * @param {object} camera
 * @param {string|null} speakerSlot
 */
export function cameraFeaturingSpeaker(formation, camera, speakerSlot) {
    if (!formation || !camera || !speakerSlot) return camera;
    const featuresOther = Boolean(camera.subjectSlot && camera.subjectSlot !== speakerSlot);
    const speakerIsBackOnly = !camera.subjectSlot && camera.foregroundSlot === speakerSlot;
    if (!featuresOther && !speakerIsBackOnly) return camera;
    const sameKind = formation.cameras.find(entry => entry.subjectSlot === speakerSlot
        && entry.family === camera.family && entry.size === camera.size);
    return sameKind || cameraForSpeaker(formation, speakerSlot, camera.id) || camera;
}

function invalid(reason) {
    return {
        ok: false,
        reason,
        medium: null,
        actorCount: null,
        relationship: null,
        formationId: null,
        variant: null,
        formation: null,
        cameraId: null,
        camera: null,
        formationChanged: false,
        speakerChanged: false,
        cameraChanged: false,
        speakerSlot: null,
        fallbackFrom: null,
    };
}

/**
 * Pick a formation and a camera.
 *
 * A new count or an explicit relationship selects the formation and its
 * default camera. A speaker change (pass `formation` and `previousSpeaker`)
 * keeps the formation and switches camera inside it. Omitting `relationship`
 * does not retarget a formation that still fits the actor count.
 *
 * @param {{
 *   medium: '3d'|'2d',
 *   actorCount: number,
 *   relationship?: string,
 *   formation?: string,
 *   camera?: string,
 *   speaker?: string|number,
 *   previousSpeaker?: string|number,
 *   variant?: string,
 * }} [input]
 */
export function selectStaging(input = {}) {
    const medium = normalizeMedium(input.medium);
    const actorCount = normalizeCount(input.actorCount);
    if (!medium) return invalid('medium');
    if (actorCount == null || actorCount < 1 || actorCount > 3) return invalid('actor-count');

    const relationshipText = String(input.relationship ?? '').trim();
    const relationshipExplicit = relationshipText !== '';
    const current = input.formation ? safeResolve(input.formation, medium) : null;
    const currentFits = Boolean(current && current.formation.slots.length === actorCount);

    let resolved;
    let relationship = null;
    if (!relationshipExplicit && currentFits) {
        resolved = current;
    } else {
        relationship = normalizeRelationship(relationshipText, actorCount);
        resolved = resolveFormationForMedium(preferredFormation(actorCount, relationship), medium);
    }

    const formation = getFormation(resolved.id, { variant: input.variant });
    const formationChanged = !currentFits || current.id !== formation.id;
    const speakerSlot = matchSlot(formation, input.speaker);
    const previousSlot = matchSlot(formation, input.previousSpeaker);
    const speakerChanged = !formationChanged && Boolean(speakerSlot && previousSlot && speakerSlot !== previousSlot);

    let camera;
    if (!formationChanged && speakerChanged) {
        camera = cameraForSpeaker(formation, speakerSlot, input.camera);
    } else if (!formationChanged && cameraById(formation, input.camera)) {
        camera = cameraById(formation, input.camera);
    } else {
        camera = cameraById(formation, formation.defaultCameraId);
    }

    return {
        ok: true,
        medium,
        actorCount,
        relationship,
        formationId: formation.id,
        variant: formation.variant,
        formation,
        cameraId: camera.id,
        camera,
        formationChanged,
        speakerChanged,
        cameraChanged: Boolean(input.camera) && input.camera !== camera.id,
        speakerSlot,
        fallbackFrom: resolved.fallbackFrom,
    };
}

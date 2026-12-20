// Thin adapter: formations / director / layered look-at → local Beat player.
// Preview-only. Does not replace getShotPreset, Beat shots, or StageAttentionController.
// Used by staging-preview.js.

import { placeFormation, forwardFromYaw } from './stage-formation.js';
import { selectStaging } from './stage-director.js';
import { ACTOR_GAZE_REACH, createLookAtState, solveLayeredLookAt, stepLookAtState } from './stage-look-at.js?v=20261208-gaze-reach-v1';
import { MathUtils, Euler, Quaternion, Vector3 } from './vendor/three/build/three.module.js';

const SHOT_FROM_SIZE = Object.freeze({
    wide: 'wide',
    medium: 'medium',
    half: 'medium',
    close: 'close',
    reaction: 'reaction',
});

const DISTANCE_FROM_SIZE = Object.freeze({
    wide: 3.6,
    medium: 2.25,
    half: 1.85,
    close: 1.2,
    reaction: 1.55,
});

// Director entries are keyed by scene idol ids (fktn/amao/hrnm), not Beat aliases.
const IDOL_BY_SLOT_COUNT = Object.freeze({
    1: Object.freeze(['fktn']),
    2: Object.freeze(['fktn', 'amao']),
    3: Object.freeze(['fktn', 'amao', 'hrnm']),
});

const EYE_BONE_NAMES = Object.freeze([
    'LeftEye', 'RightEye', '左目', '右目', 'Eye_L', 'Eye_R', 'eye_l', 'eye_r',
]);
const NECK_BONE_NAMES = Object.freeze(['Neck', '首']);
const CHEST_BONE_NAMES = Object.freeze(['Spine2', 'UpperChest', '上半身2']);

/**
 * The scene root is already transformed so the calibrated actor station sits
 * at the world origin facing +Z, and both the room and GLB idols are scaled
 * (typically 12.5). Formation metres therefore become world = metres * scale.
 */
export function stageWorldScale(stage) {
    const scale = Number(stage?.transform?.scale ?? stage?.scale);
    return scale > 0 ? scale : 12.5;
}

export function worldFromLocalMeters(stage, point = {}) {
    const scale = stageWorldScale(stage);
    return {
        x: (Number(point.x) || 0) * scale,
        y: (Number(point.y) || 0) * scale,
        z: (Number(point.z) || 0) * scale,
    };
}

export function scaleCameraPose(pose, scale) {
    if (!pose) return null;
    const s = Number(scale) || 1;
    return {
        ...pose,
        x: pose.x * s,
        y: pose.y * s,
        z: pose.z * s,
        focusDistance: Number(pose.focusDistance) > 0 ? pose.focusDistance * s : pose.focusDistance,
        target: pose.target ? {
            x: pose.target.x * s,
            y: pose.target.y * s,
            z: pose.target.z * s,
        } : pose.target,
        fov: pose.fov,
    };
}

/** Beat shot tag for a formation camera size. `keep` is left to the caller. */
export function beatShotFromFormationCamera(camera) {
    const size = String(camera?.size || 'medium').toLowerCase();
    return SHOT_FROM_SIZE[size] || 'medium';
}

/** Calibrated (or generic) actor station as a placeFormation anchor. */
export function anchorFromStage(stage) {
    const layouts = stage?.sidecar?.layouts || {};
    const layout = layouts['calibrated-councilroom']
        || layouts['calibrated-lesson-danceroom']
        || layouts['generic-medium']
        || Object.values(layouts)[0];
    const actor = layout?.actors?.[0];
    if (!actor?.position || !actor?.forward) {
        return { x: 0, y: 0, z: 0, yaw: 0 };
    }
    return {
        x: Number(actor.position[0]) || 0,
        y: Number(actor.position[1]) || 0,
        z: Number(actor.position[2]) || 0,
        yaw: MathUtils.radToDeg(Math.atan2(
            Number(actor.forward[0]) || 0,
            Number(actor.forward[2]) || 0,
        )),
    };
}

export function idolsForActorCount(count) {
    return IDOL_BY_SLOT_COUNT[Math.min(3, Math.max(1, Number(count) || 1))] || IDOL_BY_SLOT_COUNT[2];
}

const _headTmp = new Vector3();
const _baseTmp = new Vector3();

/**
 * Measure each slotted actor's eye-level height in formation metres from their
 * actual rigged Head bone so tall idols (e.g. 170 cm Sena) and shorter idols
 * (e.g. 148 cm Lilja) receive consistent headroom without clipping.
 */
export function measureSlotEyeHeights(director, idols, slots, scale = 12.5) {
    const heights = {};
    const unit = Number(scale) > 0 ? Number(scale) : 12.5;
    if (!director?.entries || !Array.isArray(idols) || !Array.isArray(slots)) return heights;
    const count = Math.min(idols.length, slots.length);
    for (let i = 0; i < count; i++) {
        const entry = director.entries.get(idols[i]);
        const player = entry?.player;
        const model = player?.model;
        const head = player?.gakumasHeadBone || model?.getObjectByName?.('Head');
        if (!model || !head) continue;
        model.updateMatrixWorld?.(true);
        head.getWorldPosition(_headTmp);
        model.getWorldPosition(_baseTmp);
        const headMeters = (_headTmp.y - _baseTmp.y) / unit;
        if (Number.isFinite(headMeters) && headMeters > 0.8 && headMeters < 2.2) {
            // Head bone sits near jaw/skull base; +0.06 m reaches eye level.
            heights[slots[i].id] = Math.min(1.68, Math.max(1.20, headMeters + 0.06));
        }
    }
    return heights;
}

/**
 * World-space camera pose for a formation camera. Metres / degrees, YXZ.
 * OTS / orbit families sit near a non-subject slot; others stand on the
 * formation forward axis at a size-based distance.
 */
export function cameraPoseFromFormation(placed, camera, anchor = {}, options = {}) {
    const slots = placed?.slots || [];
    if (!slots.length || !camera) return null;
    const subject = (camera.subjectSlot && slots.find(slot => slot.id === camera.subjectSlot))
        || slots[0];
    const others = slots.filter(slot => slot.id !== subject.id);
    // Both sides of the pair look over the lone actor's shoulder.
    const near = (camera.automatic && camera.family === 'ots_pair' && others.find(slot => slot.id === 'single'))
        || others[0] || null;
    const size = String(camera.size || 'medium').toLowerCase();
    const distance = DISTANCE_FROM_SIZE[size] || DISTANCE_FROM_SIZE.medium;
    const headHeights = options?.headHeightBySlot || null;
    const eyeYForSlot = slot => {
        const h = headHeights && Number.isFinite(Number(headHeights[slot.id]))
            ? Number(headHeights[slot.id])
            : 1.42;
        return (Number(slot.position.y) || 0) + h;
    };
    const groupEyeY = group => {
        if (!group.length) return 1.42;
        const ys = group.map(eyeYForSlot);
        const avg = ys.reduce((a, b) => a + b, 0) / ys.length;
        const max = Math.max(...ys);
        return avg * 0.6 + max * 0.4;
    };
    const headY = (slots.length === 1 || camera.subjectSlot)
        ? eyeYForSlot(subject)
        : groupEyeY(slots);
    const target = {
        x: Number(subject.position.x) || 0,
        y: headY,
        z: Number(subject.position.z) || 0,
    };

    let camX;
    let camY = headY + (Number(camera.orbitPitchDegrees) || 0) * 0.012;
    let camZ;
    const family = String(camera.family || '');

    let lensFov = null;
    let focusDistance = null;
    if (family === 'between_pair' && slots.length >= 3) {
        // Telephoto medium-close shooting through the gap between two blurred
        // foreground shoulders/heads onto the centered subject (Ref: double-OTS).
        const pair = slots.filter(s => s.id !== subject.id);
        const fg0 = pair[0];
        const fg1 = pair[1] || pair[0];
        const midX = ((Number(fg0.position.x) || 0) + (Number(fg1.position.x) || 0)) / 2;
        const midZ = ((Number(fg0.position.z) || 0) + (Number(fg1.position.z) || 0)) / 2;
        const alongX = (Number(subject.position.x) || 0) - midX;
        const alongZ = (Number(subject.position.z) || 0) - midZ;
        const pairToSubj = Math.hypot(alongX, alongZ) || 1;
        const ux = alongX / pairToSubj;
        const uz = alongZ / pairToSubj;
        const halfPairWidth = Math.max(0.45, Math.hypot(
            (Number(fg1.position.x) || 0) - (Number(fg0.position.x) || 0),
            (Number(fg1.position.z) || 0) - (Number(fg0.position.z) || 0),
        ) / 2);
        // Scale camera setback with pair width so both foreground heads/shoulders
        // consistently frame the outer ~20% on both left & right edges while the
        // centered subject fills waist-to-head (~0.92m visible height).
        const back = Math.min(3.3, Math.max(2.2, halfPairWidth * 4.3));
        const subjDist = pairToSubj + back;
        const halfVisibleHeight = halfPairWidth > 0.68 ? 0.50 : 0.45;
        camX = midX - ux * back;
        camZ = midZ - uz * back;
        camY = headY - 0.04;
        target.x = Number(subject.position.x) || 0;
        target.y = headY - 0.12;
        target.z = Number(subject.position.z) || 0;
        lensFov = Math.min(20, Math.max(12.5, MathUtils.radToDeg(2 * Math.atan(halfVisibleHeight / subjDist))));
        focusDistance = Math.hypot(target.x - camX, (headY - 0.03) - camY, target.z - camZ);
    } else if (family === 'behind_center' && slots.length >= 3) {
        // Ref #2 (centered back-of-head foreground with pair flanking left & right):
        const fg = (camera.foregroundSlot && slots.find(s => s.id === camera.foregroundSlot)) || slots[0];
        const pair = slots.filter(s => s.id !== fg.id);
        const midX = pair.reduce((s, p) => s + (Number(p.position.x) || 0), 0) / pair.length;
        const midZ = pair.reduce((s, p) => s + (Number(p.position.z) || 0), 0) / pair.length;
        const alongX = midX - fg.position.x;
        const alongZ = midZ - fg.position.z;
        const len = Math.hypot(alongX, alongZ) || 1;
        const ux = alongX / len;
        const uz = alongZ / len;
        const back = 0.85;
        camX = fg.position.x - ux * back;
        camZ = fg.position.z - uz * back;
        camY = headY + 0.02;
        target.x = midX;
        target.y = headY - 0.06;
        target.z = midZ;
        lensFov = 26.0;
        focusDistance = Math.hypot(target.x - camX, target.y - camY, target.z - camZ);
    } else if (family === 'ots_pair' && camera.foregroundSlot && slots.length >= 3 && !camera.subjectSlot) {
        // Ref #1 / #6 (over 1 blurred foreground shoulder framing the other 2 actors):
        const fg = slots.find(s => s.id === camera.foregroundSlot) || slots[0];
        const pair = slots.filter(s => s.id !== fg.id);
        const midX = pair.reduce((s, p) => s + (Number(p.position.x) || 0), 0) / pair.length;
        const midZ = pair.reduce((s, p) => s + (Number(p.position.z) || 0), 0) / pair.length;
        const alongX = midX - fg.position.x;
        const alongZ = midZ - fg.position.z;
        const len = Math.hypot(alongX, alongZ) || 1;
        const ux = alongX / len;
        const uz = alongZ / len;
        const px = -uz;
        const pz = ux;
        const back = 0.95;
        const side = 0.50;
        // Place foreground shoulder on the left third (Ref #1 & #6).
        const placeSide = sign => ({
            cx: fg.position.x - ux * back + px * side * sign,
            cz: fg.position.z - uz * back + pz * side * sign,
            tx: midX - px * 0.08 * sign,
            tz: midZ - pz * 0.08 * sign,
        });
        let picked = placeSide(1);
        const fx = picked.tx - picked.cx;
        const fz = picked.tz - picked.cz;
        const flen = Math.hypot(fx, fz) || 1;
        const fgOnRight = ((fg.position.x - picked.cx) * (-fz / flen)
            + (fg.position.z - picked.cz) * (fx / flen)) > 0;
        if (fgOnRight) picked = placeSide(-1);
        camX = picked.cx;
        camZ = picked.cz;
        camY = headY - 0.03;
        target.x = picked.tx;
        target.y = headY - 0.10;
        target.z = picked.tz;
        lensFov = 24.0;
        focusDistance = Math.hypot(target.x - camX, target.y - camY, target.z - camZ);
    } else if (near && /^(ots|orbit|ots_pair|fake_ots|pov)$/.test(family)) {
        // Stand behind / beside the near actor, looking toward the subject.
        // Ref #13 (duo OTS medium) uses ~22 deg FOV with restrained foreground blur;
        // close OTS stays tighter (~16.5 deg).
        const tightOts = family === 'ots';
        const closeOts = tightOts && size === 'close';
        const alongX = target.x - near.position.x;
        const alongZ = target.z - near.position.z;
        const len = Math.hypot(alongX, alongZ) || 1;
        const ux = alongX / len;
        const uz = alongZ / len;
        const px = -uz;
        const pz = ux;
        const back = tightOts ? (closeOts ? 0.94 : 1.05) : 0.42;
        // At this short setback the foreground head can cover the speaker.
        // Move automatic shots out past the shoulder, retaining named presets.
        const side = tightOts ? (closeOts ? 0.56 : 0.58)
            : camera.automatic ? 0.38 : (family === 'fake_ots' ? 0.18 : 0.28);
        const aimShift = tightOts ? (closeOts ? 0.17 : 0.16) : 0;
        // Official still has the foreground head on the right (`ots_on_left_*`
        // looks at the left actor over the right actor's shoulder); the reverse
        // shot (`ots_on_right_*`) mirrors it on the same 180° side.
        const wantFgRight = !String(camera.id || '').includes('right');
        const placeSide = sign => ({
            cx: near.position.x - ux * back + px * side * sign,
            cz: near.position.z - uz * back + pz * side * sign,
            tx: subject.position.x - px * aimShift * sign,
            tz: subject.position.z - pz * aimShift * sign,
        });
        let placedSide = placeSide(1);
        // Camera right in XZ: look-forward × up.
        const fx = placedSide.tx - placedSide.cx;
        const fz = placedSide.tz - placedSide.cz;
        const flen = Math.hypot(fx, fz) || 1;
        const onRight = ((near.position.x - placedSide.cx) * (-fz / flen)
            + (near.position.z - placedSide.cz) * (fx / flen)) > 0;
        if (onRight !== wantFgRight) {
            placedSide = placeSide(-1);
        }
        camX = placedSide.cx;
        camZ = placedSide.cz;
        target.x = placedSide.tx;
        target.z = placedSide.tz;
        if (tightOts) {
            camY = eyeYForSlot(near) - 0.04;
            target.y = closeOts ? headY - 0.07 : headY - 0.10;
            lensFov = closeOts ? 17.5 : 22.0;
            // Project the subject's face onto the camera view axis (depth buffer
            // stores view-space Z, not Euclidean distance to the off-center subject).
            const fdx = target.x - camX;
            const fdy = target.y - camY;
            const fdz = target.z - camZ;
            const flen = Math.hypot(fdx, fdy, fdz) || 1;
            const sdx = subject.position.x - camX;
            const sdy = (headY - 0.03) - camY;
            const sdz = subject.position.z - camZ;
            focusDistance = Math.max(0.2, (sdx * fdx + sdy * fdy + sdz * fdz) / flen);
        } else {
            camY = headY + 0.05;
        }
    } else {
        const center = slots.reduce((acc, slot) => ({
            x: acc.x + (Number(slot.position.x) || 0) / slots.length,
            y: acc.y + (Number(slot.position.y) || 0) / slots.length,
            z: acc.z + (Number(slot.position.z) || 0) / slots.length,
        }), { x: 0, y: 0, z: 0 });
        const look = camera.subjectSlot ? subject.position : center;
        const isSingleSubject = slots.length === 1 || Boolean(camera.subjectSlot);
        let effDistance = distance;
        if (isSingleSubject) {
            if (size === 'close') {
                effDistance = 1.62;
                lensFov = 22.0;
                target.y = headY - 0.06;
            } else if (size === 'reaction') {
                effDistance = 1.70;
                lensFov = 23.0;
                target.y = headY - 0.09;
            } else if (size === 'medium' || size === 'half') {
                effDistance = 1.85;
                lensFov = 26.0;
                target.y = headY - 0.14;
            }
        }
        target.x = look.x;
        target.z = look.z;
        const anchorYaw = Number(anchor.yaw) || 0;
        const orbitYaw = Number.isFinite(camera.orbitYawDegrees)
            ? anchorYaw + camera.orbitYawDegrees
            : anchorYaw;
        const orbitPitch = Number(camera.orbitPitchDegrees) || 0;
        const forward = forwardFromYaw(orbitYaw);
        // Formation +Z faces the camera, so the lens sits on +forward.
        camX = look.x + forward.x * effDistance;
        camZ = look.z + forward.z * effDistance;
        const baseCamY = isSingleSubject ? target.y + 0.04 : headY;
        camY = baseCamY - Math.tan(MathUtils.degToRad(orbitPitch)) * effDistance * 0.35;
    }

    // Automatic Beat cuts keep the same amount of the subject in frame
    // across different formation distances. Named cameras keep their own lens.
    if (camera.frameHeight > 0) {
        const range = Math.hypot(target.x - camX, target.z - camZ);
        target.y = headY - (size === 'medium' ? 0.26 : 0.06);
        lensFov = MathUtils.radToDeg(2 * Math.atan2(camera.frameHeight / 2, range));
    }

    const dx = target.x - camX;
    const dy = target.y - camY;
    const dz = target.z - camZ;
    const horizontal = Math.hypot(dx, dz) || 1;
    return {
        x: camX,
        y: camY,
        z: camZ,
        yaw: MathUtils.radToDeg(Math.atan2(dx, dz)),
        pitch: MathUtils.radToDeg(Math.atan2(dy, horizontal)),
        focusDistance: focusDistance ?? Math.hypot(dx, dy, dz),
        target,
        fov: lensFov,
    };
}

/** Map formation dof intent onto beat.dof when focus distance is known.
 *  Always uses `mode: 'bokeh'` (URP BokehDepthOfField) instead of the legacy streaky lens DoF.
 */
export function beatDofFromFormationCamera(camera, focusDistance, fov = null) {
    const intent = camera?.dof?.intent;
    const family = String(camera?.family || '');
    const isOts = family === 'ots' || family === 'ots_pair' || family === 'behind_center' || family === 'between_pair';
    const isDepth = intent === 'foreground_blur_background_focus';
    let aperture = Number(camera?.dof?.aperture);
    if (!intent || intent === 'none') {
        if (!isOts) return null;
        aperture = 2.6;
    }
    if (!(aperture > 0)) return null;
    const focus = Number(focusDistance);
    const size = String(camera?.size || '').toLowerCase();
    const isClose = size === 'close';
    const defaultFov = isOts ? (isClose ? 16.5 : 22.0) : (isClose ? 24.0 : 30.0);
    const resolvedFov = Number(fov) > 0 ? Number(fov) : defaultFov;
    const focalLength = 24 / (2 * Math.tan(MathUtils.degToRad(resolvedFov) / 2));

    const result = {
        mode: 'bokeh',
        intent: intent || 'background_blur',
        focusTarget: camera?.dof?.focus || (isDepth ? 'background' : 'subject'),
        aperture: isOts ? (isClose ? Math.max(aperture, 2.8) : 3.6) : (isClose ? Math.max(aperture, 2.8) : Math.max(aperture, 3.6)),
        focalLength: Math.round(focalLength * 10) / 10,
        maxBlurSpread: isOts ? (isClose ? 0.55 : 0.42) : (isClose ? 0.48 : 0.35),
        foregroundBlurExtrude: (isOts || isDepth) ? 0.35 : 0.0,
        fgBlurFraction: (isOts || isDepth) ? (isClose ? 0.0042 : 0.0032) : 0,
    };
    if (focus > 0) result.focus = focus;
    return result;
}

export function resolveStagingState(input = {}) {
    const actorCount = Math.min(3, Math.max(1, Number(input.actorCount) || 2));
    const staging = selectStaging({
        medium: '3d',
        actorCount,
        relationship: input.relationship,
        formation: input.formation,
        camera: input.camera,
        speaker: input.speaker,
        previousSpeaker: input.previousSpeaker,
        variant: input.variant,
    });
    if (!staging.ok) return staging;
    return {
        ...staging,
        idols: idolsForActorCount(actorCount),
        beatShot: beatShotFromFormationCamera(staging.camera),
    };
}

/**
 * Place formation slots onto director entries. Returns slot→idol assignment.
 * Holds StageAttentionController so layered look owns the root yaw.
 * When `cameraPose` is supplied, draw order is sorted farthest-first so closer
 * actors always composite cleanly in front of farther actors and the 3D room.
 */
export function applyFormationPoses(director, placed, idols, lookByIdol = {}, cameraPose = null, soloSlot = null) {
    const assignment = [];
    const slots = placed?.slots || [];
    for (let index = 0; index < slots.length; index += 1) {
        const slot = slots[index];
        const idolId = idols[index];
        if (!idolId) continue;
        const entry = director?.entries?.get(idolId);
        if (!entry?.player?.model) continue;
        const look = lookByIdol[idolId] || { yaw: { body: 0 }, pitch: { body: 0 } };
        // The body-follow layer (look.yaw.body) is eased by the look-at hook and
        // applied at draw time on top of this station yaw. Baking the raw target
        // in here snapped the whole body on every beat while the head eased.
        const pose = {
            x: slot.position.x,
            y: slot.position.y,
            z: slot.position.z,
            yaw: slot.yaw,
        };
        const visible = !soloSlot || slot.id === soloSlot;
        entry.present = true;
        entry.view?.show?.(visible);
        entry.player.setPresentationActive?.(visible);
        entry.player.attention?.hold?.(true);
        entry.player.setActorPose?.(pose);
        entry.player.setShotFrame?.({ scale: 1, shiftX: 0, originY: 0.5 });
        const distSq = cameraPose && Number.isFinite(cameraPose.x) && Number.isFinite(cameraPose.z)
            ? (pose.x - cameraPose.x) ** 2 + (pose.z - cameraPose.z) ** 2
            : null;
        assignment.push({ idolId, slot, pose, look, index, distSq, order: index + 1 });
    }
    const drawOrder = [...assignment].sort((a, b) => {
        if (a.distSq != null && b.distSq != null && Math.abs(b.distSq - a.distSq) > 1e-6) {
            return b.distSq - a.distSq;
        }
        return a.index - b.index;
    });
    drawOrder.forEach((item, rank) => {
        item.order = rank + 1;
        const entry = director?.entries?.get(item.idolId);
        entry?.view?.setOrder?.(item.order);
    });
    // Hide unused loaded idols so a duo does not leave a third in frame.
    for (const [idolId, entry] of director?.entries || []) {
        if (assignment.some(item => item.idolId === idolId)) continue;
        entry.present = false;
        entry.view?.hide?.();
        entry.player.setPresentationActive?.(false);
    }
    return assignment;
}

function findBones(model, names) {
    const found = [];
    if (!model) return found;
    model.traverse?.(child => {
        if (child?.isBone && names.includes(child.name)) found.push(child);
    });
    return found;
}

function ensureLookRig(player) {
    const previous = player.__stagingLookRig;
    if (previous && previous.model === player.model) {
        return previous;
    }
    const model = player.model;
    const chest = findBones(model, CHEST_BONE_NAMES)[0] || null;
    const neck = findBones(model, NECK_BONE_NAMES)[0] || null;
    const head = player.gakumasHeadBone
        || findBones(model, ['Head', '頭', '頭部'])[0]
        || null;
    const eyes = findBones(model, EYE_BONE_NAMES);
    const rig = {
        model,
        chest,
        neck,
        head,
        eyes,
        // A new model (costume swap) keeps the current gaze instead of snapping to neutral.
        state: previous?.state || createLookAtState(),
        prevApplied: new Map(),
        drawSaved: [],
        drawApplied: false,
        scratch: new Quaternion(),
        invScratch: new Quaternion(),
        euler: new Euler(0, 0, 0, 'YXZ'),
    };
    player.__stagingLookRig = rig;
    return rig;
}

/** Undo the previous frame's look-at bone offsets so unkeyed bones (eyes/paused clips) never accumulate. */
export function undoLayeredLookBones(player) {
    const rig = player?.__stagingLookRig;
    if (!rig || rig.model !== player.model || !rig.prevApplied.size) return;
    for (const [bone, prevQuat] of rig.prevApplied) {
        rig.invScratch.copy(prevQuat).invert();
        bone.quaternion.multiply(rig.invScratch);
    }
    rig.prevApplied.clear();
}

function applyBoneOffset(rig, bone, yawDeg, pitchDeg) {
    if (!bone) return false;
    if (Math.abs(yawDeg) < 1e-4 && Math.abs(pitchDeg) < 1e-4) return false;
    rig.euler.set(
        MathUtils.degToRad(-pitchDeg),
        MathUtils.degToRad(yawDeg),
        0,
        'YXZ',
    );
    rig.scratch.setFromEuler(rig.euler);
    bone.quaternion.multiply(rig.scratch);
    const stored = rig.prevApplied.get(bone) || new Quaternion();
    stored.copy(rig.scratch);
    rig.prevApplied.set(bone, stored);
    return true;
}

/**
 * Persistent variant: leave chest / neck / head / eye offsets on the bones until
 * undoLayeredLookBones. installLookFrameHook no longer uses it (it applies offsets
 * only for the draw, see applyLookForDraw); kept for one-off posing tools.
 */
export function applyLayeredLookBones(player, look) {
    if (!player?.model || !look) return { chest: false, neck: false, head: false, eyes: 0 };
    const rig = ensureLookRig(player);
    const chestApplied = applyBoneOffset(rig, rig.chest, Number(look.yaw?.chest) || 0, Number(look.pitch?.chest) || 0);
    const neckApplied = applyBoneOffset(rig, rig.neck, Number(look.yaw?.neck) || 0, Number(look.pitch?.neck) || 0);
    const headApplied = applyBoneOffset(rig, rig.head, Number(look.yaw?.head) || 0, Number(look.pitch?.head) || 0);

    let eyeCount = 0;
    const eyeYaw = Number(look.yaw?.eye) || 0;
    const eyePitch = Number(look.pitch?.eye) || 0;
    if (rig.eyes.length && (Math.abs(eyeYaw) >= 1e-4 || Math.abs(eyePitch) >= 1e-4)) {
        for (const bone of rig.eyes) {
            if (applyBoneOffset(rig, bone, eyeYaw, eyePitch)) eyeCount += 1;
        }
    }
    return { chest: chestApplied, neck: neckApplied, head: headApplied, eyes: eyeCount };
}

const LOOK_EPSILON_DEGREES = 1e-3;
const NEUTRAL_LOOK = createLookAtState();

function lookIsNeutral(look) {
    if (!look) return true;
    for (const axis of ['yaw', 'pitch']) {
        for (const layer of ['eye', 'head', 'neck', 'chest', 'body']) {
            if (Math.abs(Number(look[axis]?.[layer]) || 0) > LOOK_EPSILON_DEGREES) return false;
        }
    }
    return true;
}

function offsetQuaternion(rig, yawDeg, pitchDeg) {
    rig.euler.set(MathUtils.degToRad(-pitchDeg), MathUtils.degToRad(yawDeg), 0, 'YXZ');
    return rig.scratch.setFromEuler(rig.euler);
}

function pushDrawOffset(rig, object, yawDeg, pitchDeg, { world = false } = {}) {
    if (!object) return;
    if (Math.abs(yawDeg) < 1e-4 && Math.abs(pitchDeg) < 1e-4) return;
    rig.drawSaved.push({ object, quaternion: object.quaternion.clone() });
    const offset = offsetQuaternion(rig, yawDeg, pitchDeg);
    if (world) object.quaternion.premultiply(offset);
    else object.quaternion.multiply(offset);
}

/**
 * Put the smoothed look offsets on the rig for one draw: chest / neck / head /
 * eyes as local offsets after animation, body as a yaw on the model root.
 * Returns true when something was applied; pair with restoreLookAfterDraw.
 */
export function applyLookForDraw(player) {
    const rig = player?.__stagingLookRig;
    if (!rig || !player.model || rig.model !== player.model || rig.drawApplied) return false;
    const look = rig.state;
    if (lookIsNeutral(look)) return false;
    rig.drawSaved.length = 0;
    pushDrawOffset(rig, rig.chest, Number(look.yaw?.chest) || 0, Number(look.pitch?.chest) || 0);
    pushDrawOffset(rig, rig.neck, Number(look.yaw?.neck) || 0, Number(look.pitch?.neck) || 0);
    pushDrawOffset(rig, rig.head, Number(look.yaw?.head) || 0, Number(look.pitch?.head) || 0);
    const eyeYaw = Number(look.yaw?.eye) || 0;
    const eyePitch = Number(look.pitch?.eye) || 0;
    for (const bone of rig.eyes) pushDrawOffset(rig, bone, eyeYaw, eyePitch);
    pushDrawOffset(rig, player.model, Number(look.yaw?.body) || 0, 0, { world: true });
    rig.drawApplied = rig.drawSaved.length > 0;
    return rig.drawApplied;
}

/** Put back the exact pre-draw quaternions saved by applyLookForDraw. */
export function restoreLookAfterDraw(player) {
    const rig = player?.__stagingLookRig;
    if (!rig?.drawApplied) return false;
    for (let index = rig.drawSaved.length - 1; index >= 0; index -= 1) {
        const { object, quaternion } = rig.drawSaved[index];
        object.quaternion.copy(quaternion);
    }
    rig.drawSaved.length = 0;
    rig.drawApplied = false;
    return true;
}

/**
 * Drive the layered look from a player's own frame loop. Safe to call repeatedly
 * (later calls only swap the target getter).
 *
 * updateFrame only advances the eye-leads-head smoothing. The offsets exist on
 * the bones (and the body yaw on the model root) only while renderFrame draws,
 * then the exact animated pose is restored. Between frames the rig therefore
 * always holds the clean animated pose, so the AnimationMixer never captures a
 * looked-at pose as its "original" state when a new motion starts, crossfades
 * never blend the offset back in, and no inverse-rotation undo can drift or
 * strip a pose someone else just wrote. A missing target eases back to
 * neutral instead of snapping.
 */
export function installLookFrameHook(player, lookRef) {
    if (!player || player.__stagingLookHooked) {
        if (player) player.__stagingLookRef = lookRef;
        return;
    }
    player.__stagingLookRef = lookRef;
    player.__stagingLookHooked = true;
    // Offsets from the previous bone-persistent implementation, if any.
    undoLayeredLookBones(player);
    const originalUpdate = player.updateFrame.bind(player);
    player.updateFrame = (step, options) => {
        restoreLookAfterDraw(player);
        originalUpdate(step, options);
        if (!player.model) return;
        const target = player.__stagingLookRef?.() || null;
        const existing = player.__stagingLookRig;
        if (!target && (!existing || lookIsNeutral(existing.state))) return;
        const rig = ensureLookRig(player);
        const dt = Number.isFinite(step) && step > 0 ? Math.min(step, 0.1) : 1 / 60;
        rig.state = stepLookAtState(rig.state, target || NEUTRAL_LOOK, dt);
        if (!target && lookIsNeutral(rig.state)) rig.state = createLookAtState();
    };
    // A merged guest is drawn by its host (live-portrait beginMergedGuests):
    // the look offsets go on while the host draws, then come off again.
    player.beforeMergedDraw = () => { player.__mergedLookApplied = applyLookForDraw(player); };
    player.afterMergedDraw = () => {
        if (player.__mergedLookApplied) restoreLookAfterDraw(player);
        player.__mergedLookApplied = false;
    };
    if (typeof player.renderFrame === 'function') {
        const originalRender = player.renderFrame.bind(player);
        player.renderFrame = (...args) => {
            const shared = player.sharedStage;
            // Outside a shared-stage composition renderFrame only schedules one.
            if ((shared && !shared.composing) || player.__stagingLookDrawing || player.isMergedGuest?.()) return originalRender(...args);
            player.__stagingLookDrawing = true;
            const applied = applyLookForDraw(player);
            try {
                return originalRender(...args);
            } finally {
                if (applied) restoreLookAfterDraw(player);
                player.__stagingLookDrawing = false;
            }
        };
    }
}

/**
 * Solve look-at for one actor toward a world target (or a yaw offset demo).
 * facingYaw is the slot yaw already applied to the body (without body follow).
 * `atActor` uses the partial conversational reach (ACTOR_GAZE_REACH): the
 * head turns partway toward the partner and the eyes do the rest.
 */
export function solveActorLook({ origin, facingYaw, target, targetYaw, targetPitch, atActor = false }) {
    return solveLayeredLookAt({
        origin,
        facingYaw,
        facingPitch: 0,
        target,
        targetYaw,
        targetPitch,
        yawReach: atActor ? ACTOR_GAZE_REACH : null,
    });
}

export function lookTargetForMode(mode, { slot, otherSlots, cameraPose, anchor }) {
    const headOrigin = {
        x: slot.position.x,
        y: (slot.position.y || 0) + 1.42,
        z: slot.position.z,
    };
    if (mode === 'eyes') {
        return { origin: headOrigin, facingYaw: slot.yaw, targetYaw: slot.yaw + 8, targetPitch: 2 };
    }
    if (mode === 'head') {
        return { origin: headOrigin, facingYaw: slot.yaw, targetYaw: slot.yaw + 35, targetPitch: 4 };
    }
    if (mode === 'body') {
        return { origin: headOrigin, facingYaw: slot.yaw, targetYaw: slot.yaw + 62, targetPitch: 0 };
    }
    if (mode === 'camera' && cameraPose?.target) {
        return {
            origin: headOrigin,
            facingYaw: slot.yaw,
            target: { x: cameraPose.x, y: cameraPose.y, z: cameraPose.z },
        };
    }
    // Default: look at another slot (partner) or slight camera bias.
    const other = otherSlots?.[0];
    if (other) {
        return {
            origin: headOrigin,
            facingYaw: slot.yaw,
            atActor: true,
            target: {
                x: other.position.x,
                y: (other.position.y || 0) + 1.42,
                z: other.position.z,
            },
        };
    }
    const forward = forwardFromYaw((anchor?.yaw || 0));
    return {
        origin: headOrigin,
        facingYaw: slot.yaw,
        target: {
            x: headOrigin.x + forward.x,
            y: headOrigin.y,
            z: headOrigin.z + forward.z,
        },
    };
}

export {
    placeFormation,
    selectStaging,
    solveLayeredLookAt,
};

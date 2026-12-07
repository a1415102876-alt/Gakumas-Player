// Thin adapter: formations / director / layered look-at → local Beat player.
// Preview-only. Does not replace getShotPreset, Beat shots, or StageAttentionController.
// Used by staging-preview.js.

import { placeFormation, forwardFromYaw } from './stage-formation.js';
import { selectStaging } from './stage-director.js';
import { solveLayeredLookAt } from './stage-look-at.js';
import { MathUtils, Euler, Quaternion } from './vendor/three/build/three.module.js';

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

/**
 * World-space camera pose for a formation camera. Metres / degrees, YXZ.
 * OTS / orbit families sit near a non-subject slot; others stand on the
 * formation forward axis at a size-based distance.
 */
export function cameraPoseFromFormation(placed, camera, anchor = {}) {
    const slots = placed?.slots || [];
    if (!slots.length || !camera) return null;
    const subject = (camera.subjectSlot && slots.find(slot => slot.id === camera.subjectSlot))
        || slots[0];
    const others = slots.filter(slot => slot.id !== subject.id);
    const near = others[0] || null;
    const size = String(camera.size || 'medium').toLowerCase();
    const distance = DISTANCE_FROM_SIZE[size] || DISTANCE_FROM_SIZE.medium;
    const headY = (Number(subject.position.y) || 0) + 1.42;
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
    if (near && /^(ots|orbit|ots_pair|fake_ots|pov)$/.test(family)) {
        // Stand behind / beside the near actor, looking toward the subject.
        // Duo face-to-face `ots` matches the official telephoto two-shot:
        // keep camera near eye level (not chest height), step farther back
        // with a tighter vertical FOV, and shift aim toward the foreground
        // side so the subject fills the upper left/right third while the
        // foreground head frames the opposite outer third cleanly.
        const tightOts = family === 'ots';
        const closeOts = tightOts && size === 'close';
        const alongX = target.x - near.position.x;
        const alongZ = target.z - near.position.z;
        const len = Math.hypot(alongX, alongZ) || 1;
        const ux = alongX / len;
        const uz = alongZ / len;
        const px = -uz;
        const pz = ux;
        const back = tightOts ? (closeOts ? 0.94 : 1.0) : 0.42;
        const side = family === 'fake_ots'
            ? 0.18
            : (tightOts ? (closeOts ? 0.56 : 0.65) : 0.28);
        const aimShift = tightOts ? (closeOts ? 0.17 : 0.20) : 0;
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
            camY = headY - 0.06;
            target.y = closeOts ? headY - 0.095 : headY - 0.135;
            lensFov = closeOts ? 15.0 : 17.6;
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
        target.x = look.x;
        target.z = look.z;
        const orbitYaw = Number.isFinite(camera.orbitYawDegrees)
            ? camera.orbitYawDegrees
            : (Number(anchor.yaw) || 0);
        const orbitPitch = Number(camera.orbitPitchDegrees) || 0;
        const forward = forwardFromYaw(orbitYaw);
        // Formation +Z faces the camera, so the lens sits on +forward.
        camX = look.x + forward.x * distance;
        camZ = look.z + forward.z * distance;
        camY = headY - Math.tan(MathUtils.degToRad(orbitPitch)) * distance * 0.35;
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

/** Map formation dof intent onto beat.dof when focus distance is known. */
export function beatDofFromFormationCamera(camera, focusDistance, fov = null) {
    const intent = camera?.dof?.intent;
    const isOts = camera?.family === 'ots';
    let aperture = Number(camera?.dof?.aperture);
    if (!intent || intent === 'none') {
        if (!isOts) return null;
        aperture = 2.4;
    }
    if (!(aperture > 0)) return null;
    const focus = Number(focusDistance);
    if (isOts) {
        const closeOts = String(camera?.size || '').toLowerCase() === 'close';
        const resolvedFov = Number(fov) > 0 ? Number(fov) : (closeOts ? 15.0 : 17.6);
        const focalLength = 24 / (2 * Math.tan(MathUtils.degToRad(resolvedFov) / 2));
        const otsAperture = closeOts ? Math.min(aperture, 2.0) : 2.4;
        const result = {
            mode: 'bokeh',
            aperture: otsAperture,
            focalLength: Math.round(focalLength * 10) / 10,
            maxBlurSpread: closeOts ? 1.0 : 0.85,
            fgBlurFraction: closeOts ? 0.008 : 0.006,
        };
        if (focus > 0) result.focus = focus;
        return result;
    }
    if (!(focus > 0)) return { aperture };
    return { aperture, focus };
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
export function applyFormationPoses(director, placed, idols, lookByIdol = {}, cameraPose = null) {
    const assignment = [];
    const slots = placed?.slots || [];
    for (let index = 0; index < slots.length; index += 1) {
        const slot = slots[index];
        const idolId = idols[index];
        if (!idolId) continue;
        const entry = director?.entries?.get(idolId);
        if (!entry?.player?.model) continue;
        const look = lookByIdol[idolId] || { yaw: { body: 0 }, pitch: { body: 0 } };
        const bodyYaw = Number(look.yaw?.body) || 0;
        const pose = {
            x: slot.position.x,
            y: slot.position.y,
            z: slot.position.z,
            yaw: slot.yaw + bodyYaw,
        };
        entry.present = true;
        entry.view?.show?.(true);
        entry.player.setPresentationActive?.(true);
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
    if (player.__stagingLookRig) return player.__stagingLookRig;
    const model = player.model;
    const head = player.gakumasHeadBone
        || findBones(model, ['Head', '頭', '頭部'])[0]
        || null;
    const eyes = findBones(model, EYE_BONE_NAMES);
    const rig = {
        head,
        eyes,
        scratch: new Quaternion(),
        euler: new Euler(0, 0, 0, 'YXZ'),
    };
    player.__stagingLookRig = rig;
    return rig;
}

/** Apply head / eye layers after animation. Body is already in setActorPose.
 *  Animation resets bone quaternions each frame, so we multiply the live pose.
 */
export function applyLayeredLookBones(player, look) {
    if (!player?.model || !look) return { head: false, eyes: 0 };
    const rig = ensureLookRig(player);
    const headYaw = Number(look.yaw?.head) || 0;
    const headPitch = Number(look.pitch?.head) || 0;
    const eyeYaw = Number(look.yaw?.eye) || 0;
    const eyePitch = Number(look.pitch?.eye) || 0;

    if (rig.head) {
        rig.euler.set(
            MathUtils.degToRad(-headPitch),
            MathUtils.degToRad(headYaw),
            0,
            'YXZ',
        );
        rig.scratch.setFromEuler(rig.euler);
        rig.head.quaternion.multiply(rig.scratch);
    }

    let eyeCount = 0;
    if (rig.eyes.length && (eyeYaw || eyePitch)) {
        rig.euler.set(
            MathUtils.degToRad(-eyePitch),
            MathUtils.degToRad(eyeYaw),
            0,
            'YXZ',
        );
        rig.scratch.setFromEuler(rig.euler);
        for (const bone of rig.eyes) {
            bone.quaternion.multiply(rig.scratch);
            eyeCount += 1;
        }
    }
    return { head: Boolean(rig.head), eyes: eyeCount };
}

/**
 * Install a one-shot wrap so layered look runs after each updateFrame.
 * Safe to call repeatedly; keeps the latest look map.
 */
export function installLookFrameHook(player, lookRef) {
    if (!player || player.__stagingLookHooked) {
        if (player) player.__stagingLookRef = lookRef;
        return;
    }
    player.__stagingLookRef = lookRef;
    player.__stagingLookHooked = true;
    const original = player.updateFrame.bind(player);
    player.updateFrame = (step, options) => {
        original(step, options);
        const look = player.__stagingLookRef?.();
        if (look) applyLayeredLookBones(player, look);
    };
}

/**
 * Solve look-at for one actor toward a world target (or a yaw offset demo).
 * facingYaw is the slot yaw already applied to the body (without body follow).
 */
export function solveActorLook({ origin, facingYaw, target, targetYaw, targetPitch }) {
    return solveLayeredLookAt({
        origin,
        facingYaw,
        facingPitch: 0,
        target,
        targetYaw,
        targetPitch,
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

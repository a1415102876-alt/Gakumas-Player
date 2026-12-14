// Standing formations for the Beat player. Poses are local to an origin that
// a later pass can drop on a scene anchor. This file does not move actors.
//
// Local frame, metres: +X right, +Y up, +Z toward the camera. Yaw is degrees,
// the same convention as atan2(forwardX, forwardZ) in scene-placement-overrides.js:
// 0 faces +Z, positive yaw turns toward +X. placeFormation() uses that rotation.
//
// Camera entries are compatible presets (id, framing intent, DOF intent). They
// are not Beat shots and they do not fill BEAT_CAMERA_MOTIONS. Mapping them onto
// getShotPreset / beat.dof / applyBeatLayout is described in stage-director.js.

/** Distances and facings from the staging design. Change these to retune a layout. */
export const FORMATION_SPACING = Object.freeze({
    duoSideBySideMeters: 0.9,
    duoInwardToeDegrees: 15,
    duoFaceToFaceMeters: 0.9,
    duoFrontBackMeters: 1.2,
    trioCircleRadiusMeters: 0.9,
    trioOneVsTwoDepthMeters: 1.2,
    trioOneVsTwoWidthMeters: 0.9,
    duoStaggeredDepthMeters: 1.0,
    duoStaggeredWidthMeters: 0.9,
    trioVDepthMeters: 1.0,
    trioVWidthMeters: 1.1,
    trioVInwardToeDegrees: 8,
    trioRowWidthMeters: 1.84,
    trioRowDepthMeters: 0.40,
    trioRowInwardToeDegrees: 12,
});

/** Rough camera angles. Fake OTS stays inside fakeOtsYawLimitDegrees. */
export const FORMATION_CAMERA = Object.freeze({
    fakeOtsYawDegrees: 16,
    fakeOtsYawLimitDegrees: 20,
    sideHalfYawDegrees: 70,
    obliqueYawDegrees: 35,
    lowAnglePitchDegrees: -12,
    highAnglePitchDegrees: 12,
    backgroundBlurAperture: 2,
    depthAperture: 2.2,
});

export const FORMATION_IDS = Object.freeze([
    'single',
    'duo_side_by_side',
    'duo_face_to_face',
    'duo_front_back',
    'trio_circle',
    'trio_one_vs_two',
    'duo_staggered',
    'trio_v_shape',
    'trio_row',
]);

const DOF_NONE = Object.freeze({ intent: 'none' });
const DOF_BACKGROUND_BLUR = Object.freeze({
    intent: 'background_blur',
    aperture: FORMATION_CAMERA.backgroundBlurAperture,
    focus: 'subject',
});
const DOF_FOREGROUND_BLUR_BACKGROUND_FOCUS = Object.freeze({
    intent: 'foreground_blur_background_focus',
    aperture: FORMATION_CAMERA.depthAperture,
    focus: 'background',
});

// 3D-only layouts fall back to the 2D picture of the same relationship.
// duo_staggered (ref #4) and trio_v_shape (ref #3) are native on both 3D and 2D.
const FORMATION_FALLBACK = Object.freeze({
    duo_face_to_face: Object.freeze({ '2d': 'duo_staggered' }),
    duo_front_back: Object.freeze({ '2d': 'duo_staggered' }),
    trio_circle: Object.freeze({ '2d': 'trio_v_shape' }),
    trio_one_vs_two: Object.freeze({ '2d': 'trio_v_shape' }),
});

const VARIANTS = Object.freeze({
    one_front: 'one_front',
    front: 'one_front',
    one_front_two_back: 'one_front',
    '1_front_2_back': 'one_front',
    two_front: 'two_front',
    back: 'two_front',
    two_front_one_back: 'two_front',
    '2_front_1_back': 'two_front',
});

const cache = new Map();

function roundMeters(value) {
    return Math.round(value * 1e6) / 1e6;
}

function normalizeToken(value) {
    return String(value ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
}

/** Unit forward on the ground plane for a yaw in degrees. */
export function forwardFromYaw(yawDegrees) {
    const radians = (Number(yawDegrees) || 0) * Math.PI / 180;
    return { x: Math.sin(radians), y: 0, z: Math.cos(radians) };
}

function wrapDegrees(degrees) {
    if (!Number.isFinite(degrees)) return 0;
    let value = degrees % 360;
    if (value > 180) value -= 360;
    if (value <= -180) value += 360;
    return value;
}

function yawToward(fromX, fromZ, toX, toZ) {
    return roundMeters(Math.atan2(toX - fromX, toZ - fromZ) * 180 / Math.PI);
}

function makeSlot(id, x, z, yaw, aliases = []) {
    return {
        id,
        position: { x: roundMeters(x), y: 0, z: roundMeters(z) },
        yaw: roundMeters(yaw),
        aliases,
    };
}

function indexSlots(slots) {
    return slots.map((slot, index) => ({ ...slot, index }));
}

function makeCamera({
    id,
    framing,
    subjectSlot = null,
    foregroundSlot = null,
    size,
    family,
    orbitYawDegrees = 0,
    orbitPitchDegrees = 0,
    dof = DOF_NONE,
    speakerShot = false,
}) {
    return {
        id,
        framing,
        subjectSlot,
        foregroundSlot,
        size,
        family,
        orbitYawDegrees,
        orbitPitchDegrees,
        dof,
        speakerShot,
    };
}

function closeups(slots) {
    return slots.map(slot => makeCamera({
        id: `telephoto_closeup_${slot.id}`,
        framing: `telephoto close-up on ${slot.id.replaceAll('_', ' ')}`,
        subjectSlot: slot.id,
        size: 'close',
        family: 'closeup',
        dof: DOF_BACKGROUND_BLUR,
        speakerShot: true,
    }));
}

function freezeFormation(formation) {
    formation.slots.forEach(slot => {
        Object.freeze(slot.position);
        Object.freeze(slot.aliases);
        Object.freeze(slot);
    });
    formation.cameras.forEach(camera => {
        Object.freeze(camera.dof);
        Object.freeze(camera);
    });
    Object.freeze(formation.slots);
    Object.freeze(formation.cameras);
    Object.freeze(formation.media);
    return Object.freeze(formation);
}

function finish(formation) {
    if (!formation.cameras.some(camera => camera.id === formation.defaultCameraId)) {
        throw new Error(`Formation ${formation.id} is missing default camera ${formation.defaultCameraId}`);
    }
    formation.actorCount = formation.slots.length;
    return freezeFormation(formation);
}

function buildSingle() {
    const center = makeSlot('center', 0, 0, 0);
    return finish({
        id: 'single',
        variant: null,
        media: ['3d', '2d'],
        summary: 'One actor at the origin, facing the camera.',
        defaultCameraId: 'telephoto_closeup',
        slots: indexSlots([center]),
        cameras: [
            makeCamera({
                id: 'telephoto_closeup',
                framing: 'telephoto close-up',
                subjectSlot: 'center',
                size: 'close',
                family: 'closeup',
                dof: DOF_BACKGROUND_BLUR,
                speakerShot: true,
            }),
            makeCamera({
                id: 'medium_bust',
                framing: 'standard chest-up medium close',
                subjectSlot: 'center',
                size: 'medium',
                family: 'medium',
                dof: DOF_BACKGROUND_BLUR,
            }),
            makeCamera({
                id: 'oblique_medium',
                framing: 'three-quarter oblique medium with soft background blur',
                subjectSlot: 'center',
                size: 'medium',
                family: 'oblique',
                orbitYawDegrees: -28,
                dof: DOF_BACKGROUND_BLUR,
            }),
            makeCamera({
                id: 'side_half_body',
                framing: 'side half-body',
                subjectSlot: 'center',
                size: 'half',
                family: 'side',
                orbitYawDegrees: FORMATION_CAMERA.sideHalfYawDegrees,
            }),
            makeCamera({
                id: 'slight_low_angle',
                framing: 'slight low angle',
                subjectSlot: 'center',
                size: 'medium',
                family: 'angle',
                orbitPitchDegrees: FORMATION_CAMERA.lowAnglePitchDegrees,
            }),
            makeCamera({
                id: 'slight_high_angle',
                framing: 'slight high angle',
                subjectSlot: 'center',
                size: 'medium',
                family: 'angle',
                orbitPitchDegrees: FORMATION_CAMERA.highAnglePitchDegrees,
            }),
        ],
    });
}

function buildDuoSideBySide() {
    const half = FORMATION_SPACING.duoSideBySideMeters / 2;
    const toe = FORMATION_SPACING.duoInwardToeDegrees;
    const slots = indexSlots([
        makeSlot('left', -half, 0, toe),
        makeSlot('right', half, 0, -toe),
    ]);
    return finish({
        id: 'duo_side_by_side',
        variant: null,
        media: ['3d', '2d'],
        summary: 'Two actors 0.9 m apart, facing the camera with a 15° inward toe.',
        defaultCameraId: 'dual_medium',
        slots,
        cameras: [
            makeCamera({
                id: 'dual_medium',
                framing: 'dual medium',
                size: 'medium',
                family: 'two_shot',
            }),
            makeCamera({
                id: 'oblique_front_side',
                framing: 'oblique front-side',
                size: 'medium',
                family: 'oblique',
                orbitYawDegrees: FORMATION_CAMERA.obliqueYawDegrees,
            }),
            ...closeups(slots),
        ],
    });
}

function buildDuoFaceToFace() {
    const half = FORMATION_SPACING.duoFaceToFaceMeters / 2;
    const slots = indexSlots([
        makeSlot('left', -half, 0, 90),
        makeSlot('right', half, 0, -90),
    ]);
    return finish({
        id: 'duo_face_to_face',
        variant: null,
        media: ['3d'],
        summary: 'Two actors 0.9 m apart on the X axis, facing each other.',
        defaultCameraId: 'ots_on_left_medium',
        slots,
        cameras: [
            makeCamera({
                id: 'ots_on_left_medium',
                framing: 'over-the-shoulder medium on the left actor',
                subjectSlot: 'left',
                size: 'medium',
                family: 'ots',
                speakerShot: true,
            }),
            makeCamera({
                id: 'ots_on_right_medium',
                framing: 'over-the-shoulder medium on the right actor',
                subjectSlot: 'right',
                size: 'medium',
                family: 'ots',
                speakerShot: true,
            }),
            makeCamera({
                id: 'ots_on_left_close',
                framing: 'shot-reverse-shot close-up on the left actor',
                subjectSlot: 'left',
                size: 'close',
                family: 'ots',
                dof: DOF_BACKGROUND_BLUR,
            }),
            makeCamera({
                id: 'ots_on_right_close',
                framing: 'shot-reverse-shot close-up on the right actor',
                subjectSlot: 'right',
                size: 'close',
                family: 'ots',
                dof: DOF_BACKGROUND_BLUR,
            }),
            makeCamera({
                id: 'side_two_shot_low',
                framing: 'side two-shot framing both actors with slight low angle',
                size: 'wide',
                family: 'two_shot',
                orbitPitchDegrees: -8,
            }),
        ],
    });
}

function buildDuoFrontBack() {
    const half = FORMATION_SPACING.duoFrontBackMeters / 2;
    // Both face +Z. The front actor's back points at the actor behind them.
    const slots = indexSlots([
        makeSlot('front', 0, half, 0),
        makeSlot('back', 0, -half, 0),
    ]);
    return finish({
        id: 'duo_front_back',
        variant: null,
        media: ['3d'],
        summary: 'Two actors 1.2 m apart in depth. The front actor backs onto the one behind.',
        defaultCameraId: 'depth_two_shot',
        slots,
        cameras: [
            makeCamera({
                id: 'depth_two_shot',
                framing: 'depth two-shot, foreground bokeh and background focus',
                size: 'medium',
                family: 'depth',
                dof: DOF_FOREGROUND_BLUR_BACKGROUND_FOCUS,
            }),
            ...closeups(slots),
        ],
    });
}

function buildTrioCircle() {
    const radius = FORMATION_SPACING.trioCircleRadiusMeters;
    const layout = [
        ['front', 0],
        ['right', 120],
        ['left', 240],
    ];
    const slots = indexSlots(layout.map(([id, angle]) => {
        const radians = angle * Math.PI / 180;
        const x = radius * Math.sin(radians);
        const z = radius * Math.cos(radians);
        return makeSlot(id, x, z, yawToward(x, z, 0, 0));
    }));
    return finish({
        id: 'trio_circle',
        variant: null,
        media: ['3d'],
        summary: 'Equilateral triangle, circumradius 0.9 m. Everyone faces the center.',
        defaultCameraId: 'trio_wide',
        slots,
        cameras: [
            makeCamera({
                id: 'trio_wide',
                framing: 'trio wide',
                size: 'wide',
                family: 'wide',
            }),
            ...slots.map(slot => makeCamera({
                id: `orbit_ots_on_${slot.id}`,
                framing: `orbiting over-the-shoulder on ${slot.id}`,
                subjectSlot: slot.id,
                size: 'medium',
                family: 'orbit',
                speakerShot: true,
            })),
            ...slots.map(slot => makeCamera({
                id: `ots_over_${slot.id}_to_pair`,
                framing: `over ${slot.id}'s blurred shoulder framing the other two actors`,
                foregroundSlot: slot.id,
                size: 'medium',
                family: 'ots_pair',
                dof: DOF_BACKGROUND_BLUR,
            })),
            ...slots.map(slot => makeCamera({
                id: `between_two_to_${slot.id}`,
                framing: `telephoto medium-close on ${slot.id} framed between the other two actors' blurred shoulders`,
                subjectSlot: slot.id,
                size: 'medium',
                family: 'between_pair',
                dof: DOF_BACKGROUND_BLUR,
            })),
        ],
    });
}

function buildTrioOneVsTwo() {
    const depth = FORMATION_SPACING.trioOneVsTwoDepthMeters;
    const width = FORMATION_SPACING.trioOneVsTwoWidthMeters;
    const apex = { x: 0, z: depth / 2 };
    const pairLeft = { x: -width / 2, z: -depth / 2 };
    const pairRight = { x: width / 2, z: -depth / 2 };
    const slots = indexSlots([
        makeSlot('single', apex.x, apex.z, yawToward(apex.x, apex.z, 0, pairLeft.z), ['front']),
        makeSlot('pair_left', pairLeft.x, pairLeft.z, yawToward(pairLeft.x, pairLeft.z, apex.x, apex.z), ['left']),
        makeSlot('pair_right', pairRight.x, pairRight.z, yawToward(pairRight.x, pairRight.z, apex.x, apex.z), ['right']),
    ]);
    return finish({
        id: 'trio_one_vs_two',
        variant: null,
        media: ['3d'],
        summary: 'Inverted triangle: one actor in front, two behind, the groups facing each other.',
        defaultCameraId: 'ots_on_pair',
        slots,
        cameras: [
            makeCamera({
                id: 'ots_on_pair',
                framing: 'over-the-shoulder of the single, both of the pair in frame',
                foregroundSlot: 'single',
                size: 'medium',
                family: 'ots_pair',
                dof: DOF_BACKGROUND_BLUR,
            }),
            makeCamera({
                id: 'behind_single_center',
                framing: 'centered behind the single actor with the pair flanking left and right',
                foregroundSlot: 'single',
                size: 'medium',
                family: 'behind_center',
                dof: DOF_BACKGROUND_BLUR,
            }),
            makeCamera({
                id: 'ots_on_pair_left',
                framing: 'over-the-shoulder of the single, favoring the left of the pair',
                subjectSlot: 'pair_left',
                size: 'medium',
                family: 'ots_pair',
                speakerShot: true,
            }),
            makeCamera({
                id: 'ots_on_pair_right',
                framing: 'over-the-shoulder of the single, favoring the right of the pair',
                subjectSlot: 'pair_right',
                size: 'medium',
                family: 'ots_pair',
                speakerShot: true,
            }),
            makeCamera({
                id: 'between_pair_to_single',
                framing: 'telephoto medium-close on the single actor framed between both pair shoulders',
                subjectSlot: 'single',
                size: 'medium',
                family: 'between_pair',
                dof: DOF_BACKGROUND_BLUR,
                speakerShot: true,
            }),
            makeCamera({
                id: 'pair_pov_low_on_single',
                framing: 'two-person POV, slight low angle on the single',
                subjectSlot: 'single',
                size: 'medium',
                family: 'pov',
                orbitPitchDegrees: FORMATION_CAMERA.lowAnglePitchDegrees,
                dof: DOF_BACKGROUND_BLUR,
            }),
        ],
    });
}

function buildDuoStaggered() {
    const depth = FORMATION_SPACING.duoStaggeredDepthMeters;
    const width = FORMATION_SPACING.duoStaggeredWidthMeters;
    const left = { x: -width / 2, z: depth / 2 };
    const right = { x: width / 2, z: -depth / 2 };
    const slots = indexSlots([
        makeSlot('left_front', left.x, left.z, yawToward(left.x, left.z, right.x, right.z), ['left']),
        makeSlot('right_back', right.x, right.z, yawToward(right.x, right.z, left.x, left.z), ['right']),
    ]);
    const ots = FORMATION_CAMERA.fakeOtsYawDegrees;
    return finish({
        id: 'duo_staggered',
        variant: null,
        media: ['3d', '2d'],
        summary: 'Left-front and right-back, 1.0 m of depth, three-quarter faces looking at each other.',
        defaultCameraId: 'depth_dual_medium',
        slots,
        cameras: [
            makeCamera({
                id: 'depth_dual_medium',
                framing: 'depth dual medium',
                size: 'medium',
                family: 'two_shot',
            }),
            makeCamera({
                id: 'fake_ots_on_left_front',
                framing: 'fake over-the-shoulder on the left-front actor',
                subjectSlot: 'left_front',
                size: 'medium',
                family: 'fake_ots',
                orbitYawDegrees: -ots,
                speakerShot: true,
            }),
            makeCamera({
                id: 'fake_ots_on_right_back',
                framing: 'fake over-the-shoulder on the right-back actor',
                subjectSlot: 'right_back',
                size: 'medium',
                family: 'fake_ots',
                orbitYawDegrees: ots,
                speakerShot: true,
            }),
        ],
    });
}

function buildTrioV(variant) {
    const depth = FORMATION_SPACING.trioVDepthMeters;
    const halfWidth = FORMATION_SPACING.trioVWidthMeters / 2;
    const toe = FORMATION_SPACING.trioVInwardToeDegrees;
    const frontZ = depth / 2;
    const backZ = -depth / 2;
    const slots = variant === 'two_front'
        ? indexSlots([
            makeSlot('front_left', -halfWidth, frontZ, toe, ['left']),
            makeSlot('front_right', halfWidth, frontZ, -toe, ['right']),
            makeSlot('back', 0, backZ, 0),
        ])
        : indexSlots([
            makeSlot('front', 0, frontZ, 0),
            makeSlot('back_left', -halfWidth, backZ, toe, ['left']),
            makeSlot('back_right', halfWidth, backZ, -toe, ['right']),
        ]);
    const summary = variant === 'two_front'
        ? 'V with two actors in front and one behind. Everyone roughly faces the camera.'
        : 'V with one actor in front and two behind. Everyone roughly faces the camera.';
    return finish({
        id: 'trio_v_shape',
        variant,
        media: ['3d', '2d'],
        summary,
        defaultCameraId: 'trio_front_wide',
        slots,
        cameras: [
            makeCamera({
                id: 'trio_front_wide',
                framing: 'trio front wide',
                size: 'wide',
                family: 'wide',
            }),
            ...slots.map(slot => makeCamera({
                id: `telephoto_closeup_${slot.id}`,
                framing: `telephoto close-up with background blur on ${slot.id.replaceAll('_', ' ')}`,
                subjectSlot: slot.id,
                size: 'close',
                family: 'closeup',
                dof: DOF_BACKGROUND_BLUR,
                speakerShot: true,
            })),
        ],
    });
}

function buildTrioRow() {
    const halfWidth = FORMATION_SPACING.trioRowWidthMeters / 2;
    const halfDepth = FORMATION_SPACING.trioRowDepthMeters / 2;
    const toe = FORMATION_SPACING.trioRowInwardToeDegrees;
    const slots = indexSlots([
        makeSlot('left', -halfWidth, halfDepth, toe),
        makeSlot('center', 0, -halfDepth, 0),
        makeSlot('right', halfWidth, halfDepth, -toe),
    ]);
    return finish({
        id: 'trio_row',
        variant: null,
        media: ['3d', '2d'],
        summary: 'Three actors in a shallow concave arc facing the camera/producer (left & right slightly forward, center slightly recessed).',
        defaultCameraId: 'trio_row_wide',
        slots,
        cameras: [
            makeCamera({
                id: 'trio_row_wide',
                framing: 'trio shallow-arc row wide facing the camera',
                size: 'wide',
                family: 'wide',
            }),
            makeCamera({
                id: 'trio_row_oblique',
                framing: 'oblique three-quarter wide of the trio arc',
                size: 'wide',
                family: 'oblique',
                orbitYawDegrees: 18,
            }),
            ...slots.map(slot => makeCamera({
                id: `telephoto_closeup_${slot.id}`,
                framing: `telephoto close-up with background blur on ${slot.id}`,
                subjectSlot: slot.id,
                size: 'close',
                family: 'closeup',
                dof: DOF_BACKGROUND_BLUR,
                speakerShot: true,
            })),
        ],
    });
}

const BUILDERS = Object.freeze({
    single: () => buildSingle(),
    duo_side_by_side: () => buildDuoSideBySide(),
    duo_face_to_face: () => buildDuoFaceToFace(),
    duo_front_back: () => buildDuoFrontBack(),
    trio_circle: () => buildTrioCircle(),
    trio_one_vs_two: () => buildTrioOneVsTwo(),
    duo_staggered: () => buildDuoStaggered(),
    trio_v_shape: variant => buildTrioV(variant || 'one_front'),
    trio_row: () => buildTrioRow(),
});

function normalizeMedium(medium) {
    const token = normalizeToken(medium);
    return token === '3d' || token === '2d' ? token : '';
}

function normalizeVariant(variant) {
    return VARIANTS[normalizeToken(variant)] || 'one_front';
}

/**
 * Formation poses and the cameras that can shoot them.
 * `trio_v_shape` accepts `variant`: `one_front` (default, 1 front / 2 back)
 * or `two_front` (2 front / 1 back).
 * @param {string} id
 * @param {{ variant?: string }} [options]
 */
export function getFormation(id, options = {}) {
    const key = normalizeToken(id);
    const builder = BUILDERS[key];
    if (!builder) throw new Error(`Unknown formation: ${id}`);
    const variant = key === 'trio_v_shape' ? normalizeVariant(options.variant) : '';
    const cacheKey = variant ? `${key}:${variant}` : key;
    if (!cache.has(cacheKey)) cache.set(cacheKey, builder(variant));
    return cache.get(cacheKey);
}

/** Formations whose `media` includes `medium`. Omit `medium` for the full list. */
export function listFormations(medium) {
    const resolved = medium == null || medium === '' ? '' : normalizeMedium(medium);
    if (medium != null && medium !== '' && !resolved) return [];
    return FORMATION_IDS
        .filter(id => !resolved || getFormation(id).media.includes(resolved))
        .map(id => getFormation(id));
}

/**
 * Use the formation on this medium, or the single-step fallback when it is
 * 3D-only or 2D-only. `fallbackFrom` is the id that was replaced.
 * @param {string} id
 * @param {'3d'|'2d'} medium
 */
export function resolveFormationForMedium(id, medium) {
    const resolvedMedium = normalizeMedium(medium);
    if (!resolvedMedium) throw new Error(`Unknown medium: ${medium}`);
    const formation = getFormation(id);
    if (formation.media.includes(resolvedMedium)) {
        return { id: formation.id, formation, fallbackFrom: null };
    }
    const fallbackId = FORMATION_FALLBACK[formation.id]?.[resolvedMedium];
    if (!fallbackId) throw new Error(`No ${resolvedMedium} fallback for ${formation.id}`);
    return {
        id: fallbackId,
        formation: getFormation(fallbackId),
        fallbackFrom: formation.id,
    };
}

/**
 * Move a formation onto an anchor. `anchor.yaw` is degrees and uses the same
 * rotation as scene-placement-overrides.js: x' = x cos + z sin, z' = -x sin + z cos.
 * Slot yaw and camera orbit yaw rotate with the anchor. Spacing is unchanged.
 * @param {ReturnType<typeof getFormation>} formation
 * @param {{ x?: number, y?: number, z?: number, yaw?: number }} [anchor]
 */
export function placeFormation(formation, anchor = {}) {
    const originX = Number(anchor.x) || 0;
    const originY = Number(anchor.y) || 0;
    const originZ = Number(anchor.z) || 0;
    const yaw = Number(anchor.yaw) || 0;
    const radians = yaw * Math.PI / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    const rotate = (x, z) => ({
        x: x * cos + z * sin,
        z: -x * sin + z * cos,
    });
    return {
        ...formation,
        media: [...formation.media],
        slots: formation.slots.map(slot => {
            const rotated = rotate(slot.position.x, slot.position.z);
            return {
                ...slot,
                aliases: [...slot.aliases],
                position: {
                    x: originX + rotated.x,
                    y: originY + slot.position.y,
                    z: originZ + rotated.z,
                },
                yaw: wrapDegrees(slot.yaw + yaw),
            };
        }),
        cameras: formation.cameras.map(camera => ({
            ...camera,
            dof: { ...camera.dof },
            orbitYawDegrees: wrapDegrees(camera.orbitYawDegrees + yaw),
        })),
    };
}

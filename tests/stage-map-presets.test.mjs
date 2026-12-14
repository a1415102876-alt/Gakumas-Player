import test from 'node:test';
import assert from 'node:assert/strict';
import {
    anchorFromScene,
    anchorToScene,
    buildMapPreset,
    deleteMapPreset,
    isMapPreset,
    localSlotOffset,
    parseMapPresetImport,
    presetAnchorForRoot,
    readMapPresets,
    rotateSlotOffset,
    saveMapPreset,
    scenePointToStage,
} from '../stage-map-presets.js';
import { placeFormation, getFormation } from '../stage-formation.js';

const ROOT = { position: [3.5, -0.25, 12], rotationY: 0.6, scale: 12.5 };

function memoryStorage() {
    const data = new Map();
    return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)) };
}

function preset(overrides = {}) {
    return buildMapPreset({
        id: 'p1',
        name: '教室 · 讲台前',
        createdAt: '2026-12-08T00:00:00.000Z',
        background: 'env_3d_adv_classroom-00-00-noon',
        sceneId: 'env_3d_adv_classroom-00-00',
        layoutId: 'generic-medium',
        root: ROOT,
        anchor: { x: 1.2, y: 0, z: -0.8, yaw: 30 },
        staging: { actorCount: 2, relationship: 'talking', formationId: 'duo_face_to_face', cameraId: 'ots_on_left_medium' },
        slotOffsets: { left: { x: 0.1, y: 0, z: 0, yaw: 0 }, right: { x: 0, y: 0, z: 0, yaw: 0 } },
        ...overrides,
    });
}

test('anchor scene coordinates round-trip and keep the facing direction', () => {
    const anchor = { x: 1.2, y: 0.05, z: -0.8, yaw: 30 };
    const scene = anchorToScene(anchor, ROOT);
    const back = anchorFromScene(scene, ROOT);
    for (const key of ['x', 'y', 'z', 'yaw']) assert.ok(Math.abs(back[key] - anchor[key]) < 1e-9, key);
    // The scene-frame forward, mapped to the stage, is the anchor's forward.
    const yaw = scene.yawDegrees * Math.PI / 180;
    const ahead = scenePointToStage([scene.position[0] + Math.sin(yaw), scene.position[1], scene.position[2] + Math.cos(yaw)], ROOT);
    const here = scenePointToStage(scene.position, ROOT);
    const stageYaw = Math.atan2(ahead[0] - here[0], ahead[2] - here[2]) * 180 / Math.PI;
    assert.ok(Math.abs(stageYaw - anchor.yaw) < 1e-9);
});

test('presets validate, drop zero slot offsets and survive storage', () => {
    const record = preset();
    assert.equal(isMapPreset(record), true);
    assert.deepEqual(Object.keys(record.slotOffsets), ['left']);
    const storage = memoryStorage();
    saveMapPreset(storage, record);
    saveMapPreset(storage, { ...record, name: '改名' });
    const stored = readMapPresets(storage);
    assert.equal(stored.length, 1);
    assert.equal(stored[0].name, '改名');
    assert.deepEqual(deleteMapPreset(storage, 'p1'), []);
    assert.throws(() => preset({ root: null }), /场景变换无效/);
    assert.throws(() => preset({ name: '' }), /不完整/);
});

test('a changed map layout re-derives the stage anchor from the scene point', () => {
    const record = preset();
    assert.deepEqual(presetAnchorForRoot(record, ROOT), { anchor: record.anchor.stage, converted: false });
    const moved = { position: [0, 0, 0], rotationY: 0, scale: 12.5 };
    const { anchor, converted } = presetAnchorForRoot(record, moved);
    assert.equal(converted, true);
    const again = anchorToScene(anchor, moved);
    record.anchor.scene.position.forEach((value, i) => assert.ok(Math.abs(again.position[i] - value) < 1e-9));
    assert.ok(Math.abs(again.yawDegrees - record.anchor.scene.yawDegrees) < 1e-9);
});

test('slot offsets rotate with the anchor exactly like placeFormation', () => {
    const formation = getFormation('duo_side_by_side');
    const yaw = 40;
    const placed = placeFormation(formation, { x: 0, y: 0, z: 0, yaw });
    const local = formation.slots[0].position;
    const rotated = rotateSlotOffset(local, yaw);
    assert.ok(Math.abs(rotated.x - placed.slots[0].position.x) < 1e-9);
    assert.ok(Math.abs(rotated.z - placed.slots[0].position.z) < 1e-9);
    const back = localSlotOffset(rotated, yaw);
    assert.ok(Math.abs(back.x - local.x) < 1e-9 && Math.abs(back.z - local.z) < 1e-9);
});

test('import accepts a single preset, a list or a wrapped export', () => {
    const record = preset();
    assert.equal(parseMapPresetImport(JSON.stringify(record)).length, 1);
    assert.equal(parseMapPresetImport(JSON.stringify([record, { bogus: true }])).length, 1);
    assert.equal(parseMapPresetImport(JSON.stringify({ presets: [record] })).length, 1);
});

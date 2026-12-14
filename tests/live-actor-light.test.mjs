import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/build/three.module.js';
import { sceneActorLight } from '../gakumas-scene-core.js';
import { applySceneActorUniforms, createGakumasLookUniformValues, matcapKeyDirection } from '../gakumas-look.js';
import { LiveStageLights } from '../gakumas-live-lights.js';
import { LiveActorShadow } from '../gakumas-live-actor-shadow.js';

test('Live volumes keep the timeline shade, HDR rim and eye colours in shader space', () => {
    const actor = sceneActorLight({ VLActorParameter: {
        mainLightAngle: { x: -35, y: 128 },
        lightColor: { r: 0.58, g: 0.62, b: 0.8 },
        shadeColorMultiply: { r: 0.318, g: 0.365, b: 0.494 },
        shadeColorAdditive: { r: 0.02, g: 0.01, b: 0 },
        skinSaturation: 0.1, matCapOffset: 0.3, shadeApplyRatio: 0.75,
        rimColor: { r: 2.18, g: 2.69, b: 4.54 },
        rimAngle: { x: -10, y: 15 },
        eyeHighlightColor: { r: 0.46, g: 0.51, b: 0.57 },
        eyeReflectionColor: { r: 1.4, g: 2.4, b: 4.6 },
    } }, { live: true });
    const u = {
        ...createGakumasLookUniformValues(),
        gkShadeApply: { value: 0 }, gkAddLightPhysical: { value: 0 },
        gkLightColor: { value: new THREE.Color() }, gkLightDirection: { value: new THREE.Vector3() },
        gkRimColor: { value: new THREE.Color() }, gkRimDirection: { value: new THREE.Vector3() },
        gkEyeHighlightColor: { value: new THREE.Color() }, gkEyeReflectionColor: { value: new THREE.Color() },
    };
    applySceneActorUniforms(u, { actorLight: actor, actorLightRaw: true, actorShadeTint: 1, actorLightPhysical: true });
    assert.deepEqual(u.gkLightColor.value.toArray(), [0.58, 0.62, 0.8]);
    assert.deepEqual(u.gkShadeMultiply.value.toArray(), [0.318, 0.365, 0.494]);
    assert.deepEqual(u.gkShadeAdditive.value.toArray(), [0.02, 0.01, 0]);
    assert.deepEqual(u.gkRimColor.value.toArray(), [2.18, 2.69, 4.54]);
    assert.deepEqual(u.gkEyeHighlightColor.value.toArray(), [0.46, 0.51, 0.57]);
    assert.deepEqual(u.gkEyeReflectionColor.value.toArray(), [1.4, 2.4, 4.6]);
    assert.equal(u.gkLightTermOffset.value, 0.3);
    assert.equal(u.gkShadeApply.value, 0.75);
    assert.equal(u.gkSkinSaturation.value, 1.1);
    assert.ok(u.gkLightDirection.value.equals(matcapKeyDirection(-35, 128)));
    assert.ok(u.gkRimDirection.value.equals(matcapKeyDirection(-10, -15)));
    applySceneActorUniforms(u, { actorLight: sceneActorLight({ VLActorParameter: { shadeApplyRatio: 0 } }, { live: true }) });
    assert.equal(u.gkShadeApply.value, 0);
    assert.deepEqual(u.gkShadeAdditive.value.toArray(), [0, 0, 0]);
    assert.equal(u.gkSkinSaturation.value, 1);
});

const hips = new THREE.Vector3(0, 0.9, 0);
const head = new THREE.Vector3(0, 1.55, 0);
const point = (path, position, range, layers = 4) => ({
    path, type: 'point', position, range, layers, color: [0.06, 0.08, 0.09], forward: new THREE.Vector3(0, 0, -1),
});

test('a short head fill survives selection alongside the hip light and a shared light uses one slot', () => {
    const lights = new LiveStageLights({}, new Float32Array());
    lights.visibleLights = [
        point('head', head.clone().add(new THREE.Vector3(-0.015, 0.154, -0.082)), 0.28),
        point('hips', hips.clone().add(new THREE.Vector3(0, 0, 0.2)), 0.28),
        point('shared', new THREE.Vector3(0, 1.2, 1), 3),
        point('set only', head.clone(), 2, 1),
        point('too far', new THREE.Vector3(0, 5, 0), 0.5),
    ];
    const names = (targets, limit) => lights.actorEntries(targets, limit).map(l => l.path);
    assert.deepEqual(names(hips), ['hips', 'shared']);
    assert.deepEqual(names([hips, head]), ['head', 'hips', 'shared']);
    assert.deepEqual(names([null, head, head], 1), ['head']);
    assert.deepEqual(names([null, null]), []);
    lights.enabled = false;
    assert.deepEqual(names([hips, head]), []);
});

test('Live spot lights test the cone at each candidate, including face height', () => {
    const lights = new LiveStageLights({}, new Float32Array());
    const spot = { ...point('face', new THREE.Vector3(0, 1.55, 1), 3), type: 'spot', spot: 18, inner: 12 };
    lights.visibleLights = [spot, { ...spot, path: 'away', forward: spot.forward.clone().negate() }];
    assert.equal(lights.actorEntries(hips).length, 0);
    assert.deepEqual(lights.actorEntries([hips, head]).map(l => l.path), ['face']);
});

test('Live shadow projection accounts for stage units and uses the depth pass for all idols', () => {
    const shadow = new LiveActorShadow({ size: 64, units: 12.5 });
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 1, 25);
    const stage = new THREE.Group();
    stage.scale.setScalar(12.5);
    stage.position.set(0, -4, 1);
    stage.updateMatrixWorld();
    const models = [new THREE.Mesh(new THREE.BoxGeometry()), new THREE.Mesh(new THREE.BoxGeometry())];
    const previous = {};
    let clears = 0;
    const drawn = [];
    const renderer = {
        autoClear: true, shadowMap: { autoUpdate: true },
        getRenderTarget: () => previous, setRenderTarget(target) { this.target = target; },
        clear() { clears++; },
        render(model) { assert.equal(this.autoClear, false); drawn.push(model); },
    };
    shadow.setVolume({ lightDirectional: { x: 2, y: 102 }, shadowStrength: 0.893 });
    shadow.update(renderer, camera, models, stage);
    assert.equal(clears, 1);
    assert.equal(drawn.length, 2);
    assert.equal(renderer.target, previous);
    assert.equal(renderer.autoClear, true);
    assert.equal(renderer.shadowMap.autoUpdate, true);
    const room = { liveActorShadow: shadow, shared: { gkWorldToScene: { value: stage.matrixWorld.clone().invert() } } };
    const u = {
        gkCharacterShadowEnabled: { value: 1 }, gkCharacterShadowMap: { value: null },
        gkCharacterShadowMatrix: { value: new THREE.Matrix4() }, gkWorldToScene: { value: new THREE.Matrix4() },
        gkCharacterShadowContact: {}, gkCharacterShadowSize: {}, gkShadowStrength: {},
    };
    applySceneActorUniforms(u, room);
    assert.equal(u.gkCharacterShadowEnabled.value, 2);
    assert.equal(u.gkCharacterShadowMap.value, shadow.target.depthTexture);
    assert.equal(u.gkCharacterShadowSize.value, 64);
    assert.equal(u.gkShadowStrength.value, 0.893);
    const world = new THREE.Vector3(1, 0.25, 0);
    const expected = world.clone().project(shadow.camera).multiplyScalar(0.5).addScalar(0.5);
    assert.ok(world.applyMatrix4(u.gkCharacterShadowMatrix.value).distanceTo(expected) < 1e-10);
    shadow.setVolume({ shadowStrength: 0 });
    shadow.update(renderer, camera, models, stage);
    applySceneActorUniforms(u, room);
    assert.equal(u.gkCharacterShadowEnabled.value, 0);
    shadow.dispose();
});

test('LiveActorShadow omits non-caster face meshes and hides non-caster slots on multi-material meshes', () => {
    const shadow = new LiveActorShadow({ size: 64, units: 12.5 });
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 1, 25);
    const stage = new THREE.Group();
    stage.scale.setScalar(12.5);
    stage.updateMatrixWorld();

    const idol = new THREE.Group();
    const face = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial());
    face.userData.gakumasShadowMaterialMask = [false];
    const hair = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial());
    hair.userData.gakumasShadowMaterialMask = [true];
    const pmxMat0 = new THREE.MeshBasicMaterial();
    const pmxMat1 = new THREE.MeshBasicMaterial();
    const pmx = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), [pmxMat0, pmxMat1]);
    pmx.userData.gakumasShadowMaterialMask = [false, true];
    idol.add(face, hair, pmx);

    let seenFaceVisible = null;
    let seenHairMaterial = null;
    let seenPmxMaterials = null;
    const renderer = {
        autoClear: true, shadowMap: { autoUpdate: true },
        getRenderTarget: () => null, setRenderTarget() {}, clear() {},
        render() {
            seenFaceVisible = face.visible;
            seenHairMaterial = hair.material;
            seenPmxMaterials = pmx.material.slice();
        },
    };
    shadow.setVolume({ lightDirectional: { x: 0, y: 15 }, shadowStrength: 0.9 });
    shadow.update(renderer, camera, [idol], stage);

    assert.equal(seenFaceVisible, false);
    assert.equal(face.visible, true);
    assert.equal(seenHairMaterial, shadow.material);
    assert.equal(seenPmxMaterials[0], shadow.skipMaterial);
    assert.equal(seenPmxMaterials[1], shadow.material);
    assert.equal(pmx.material[0], pmxMat0);
    assert.equal(pmx.material[1], pmxMat1);
    shadow.dispose();
});

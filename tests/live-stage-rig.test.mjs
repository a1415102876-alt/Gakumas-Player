import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/build/three.module.js';
import { LiveStageRig, LAYER_FRONT, LAYER_STAGE, LAYER_OVERLAY } from '../live-stage-rig.js';
import { blendedClips, blendParams, blendPoses, childNamed } from '../live-stage-timeline.js';
import { isLightSheen, unityBlend, upgradeStageMaterials } from '../live-stage-materials.js';
import { effectEnvelope } from '../live-stage-particles.js';

const near = (actual, expected, tolerance = 1e-5) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} vs ${expected}`);

function node(name, goId, parent) {
    const object = new THREE.Group();
    object.name = name;
    object.userData.goId = goId;
    parent?.add(object);
    return object;
}

function plane(parent, z) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), new THREE.MeshBasicMaterial());
    mesh.position.z = z;
    parent.add(mesh);
    return mesh;
}

function scene() {
    const root = new THREE.Group();
    root.scale.setScalar(10);
    const director = node('189_TokyoG', 1, root);
    const live = node('LiveCamera', 2, director);
    node('DP_Camera', 3, live);
    const effects = node('Effects', 4, root);
    const deco = node('Constraint', 5, effects);
    const near = plane(deco, 0.5); // 0.5 m in front of the lens (Unity +Z)
    const far = plane(deco, 9);
    const overlay = node('Camera_Overlay', 6, effects);
    const overlayCamera = node('Camera', 7, overlay);
    overlayCamera.position.y = -100;
    node('Camera_DP', 8, overlay).position.y = -100;
    const blade = plane(overlay, 0);
    const other = node('SS_Camera', 9, root);
    const split = node('SplitConstraint', 10, effects);
    root.updateMatrixWorld(true);
    const all = [1, 1, 1];
    const off = [0, 0, 0];
    const follow = (go, target, scale = off) => ({
        go, enabled: true, weight: 1, targets: [{ go: target, weight: 1 }],
        position: { mask: all, offset: off }, rotation: { mask: all, offset: off }, scale: { mask: scale, offset: off },
    });
    const data = {
        constraints: [follow(5, 3), follow(7, 8, all), follow(10, 9)],
        cameras: [{ go: 7, orthographic: true, orthographicSize: 0.42, near: 0.1, far: 1000 }],
    };
    return { root, live, deco, near, far, blade, split, overlayCamera, other, data };
}

test('live rig: decorations follow the live camera, held in front of the lens', () => {
    const s = scene();
    const rig = new LiveStageRig(s.root, s.data, { unit: 10 });
    assert.equal(rig.stats.constraints, 2);
    // The split-screen rig follows a camera the player does not drive: hidden.
    assert.equal(s.split.visible, false);
    const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 1000);
    camera.position.set(40, 15, -20);
    camera.lookAt(0, 10, 0);
    camera.updateMatrixWorld(true);
    rig.update(camera, 16 / 9);
    // LiveCamera sits on the three camera; its +Z (Unity forward) is the view direction.
    const forward = camera.getWorldDirection(new THREE.Vector3());
    const livePosition = s.live.getWorldPosition(new THREE.Vector3());
    near(livePosition.distanceTo(camera.position), 0);
    const nearPoint = s.near.getWorldPosition(new THREE.Vector3()).sub(camera.position);
    near(nearPoint.dot(forward), 0.5 * 10);
    near(nearPoint.length(), 0.5 * 10);
    // The overlay camera is orthographic, Unity size 0.42 in world units.
    near(rig.overlayCamera.top, 4.2);
    near(rig.overlayCamera.right, 4.2 * 16 / 9);
    assert.equal(s.blade.layers.mask, 1 << LAYER_OVERLAY);
});

test('native parent constraint follows the live camera and its animated offset', () => {
    const s = scene();
    const display = node('Monitor', 11, s.root);
    const mesh = plane(display, 0);
    s.data.parentConstraints = [{ go: 11, target: 3, offset: [0, -2, 3], rotation: [0, 0, 0] }];
    const rig = new LiveStageRig(s.root, s.data, { unit: 10 });
    const camera = new THREE.PerspectiveCamera();
    camera.updateMatrixWorld(true);
    rig.update(camera);
    const first = display.getWorldPosition(new THREE.Vector3());
    near(first.y, -20);
    near(first.z, -30);
    assert.ok(rig.cameraLocked.has(mesh));
    display.userData.unityParentOffset.y = -2.6;
    rig.update(camera);
    near(display.getWorldPosition(new THREE.Vector3()).y, -26);
});

test('live rig: meshes wholly in front of the nearest idol go to the foreground layer', () => {
    const s = scene();
    const rig = new LiveStageRig(s.root, s.data, { unit: 10 });
    const prop = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    prop.position.set(0, 0, -2); // root space (x10): 20 world units ahead
    s.root.add(prop);
    const backdrop = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    backdrop.position.set(0, 0, -20);
    s.root.add(backdrop);
    s.root.updateMatrixWorld(true);
    rig.meshes.push(prop, backdrop);
    prop.geometry.computeBoundingSphere();
    backdrop.geometry.computeBoundingSphere();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 5000);
    camera.position.set(0, 0, 0);
    camera.lookAt(0, 0, -1);
    camera.updateMatrixWorld(true);
    rig.update(camera);
    rig.classify(camera, 50); // nearest idol 50 world units away
    assert.equal(prop.layers.mask, 1 << LAYER_FRONT);
    assert.equal(backdrop.layers.mask, 1 << LAYER_STAGE);
    // Camera-locked decorations: centre depth decides (0.5 m in front, 9 m behind).
    assert.equal(s.near.layers.mask, 1 << LAYER_FRONT);
    assert.equal(s.far.layers.mask, 1 << LAYER_STAGE);
    rig.classify(camera, Infinity); // no idols: everything is stage
    assert.equal(prop.layers.mask, 1 << LAYER_STAGE);
});

test('camera-locked decorations ignore off-screen actors when choosing the foreground layer', () => {
    const s = scene();
    const frame = plane(s.live, 0.2);
    const rig = new LiveStageRig(s.root, s.data, { unit: 10 });
    const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 1000);
    camera.position.set(0, 0, 0);
    camera.lookAt(0, 0, -1);
    camera.updateMatrixWorld(true);
    rig.update(camera);

    // An off-screen extra is nearer than the on-screen performer. It must not
    // send the camera frame behind the performer in the layer composite.
    rig.classify(camera, 2, [50]);
    assert.ok(rig.cameraLocked.has(frame));
    assert.equal(frame.layers.mask, 1 << LAYER_FRONT);
    assert.equal(s.near.layers.mask, 1 << LAYER_FRONT);
    assert.equal(s.far.layers.mask, 1 << LAYER_STAGE);

    rig.classify(camera, 2, []);
    assert.equal(s.near.layers.mask, 1 << LAYER_FRONT);

    rig.classify(camera, Infinity);
    assert.equal(s.near.layers.mask, 1 << LAYER_STAGE);
});

test('a screen designated as actor background stays behind during close-ups', () => {
    const s = scene();
    const rig = new LiveStageRig(s.root, s.data, { unit: 10, backgroundMeshes: [s.near] });
    const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 1000);
    camera.updateMatrixWorld(true);
    rig.update(camera);
    rig.classify(camera, 50, [50]);
    assert.equal(s.near.layers.mask, 1 << LAYER_STAGE);
    assert.equal(s.far.layers.mask, 1 << LAYER_STAGE);
    rig.classify(camera, 2, []);
    assert.equal(s.near.layers.mask, 1 << LAYER_STAGE);
    assert.equal(s.far.layers.mask, 1 << LAYER_FRONT);
});

test('timeline particle envelopes are deterministic and bounded by clip time', () => {
    assert.equal(effectEnvelope(9.9, 10, 1), 0);
    near(effectEnvelope(10.06, 10, 1), 0.5);
    assert.equal(effectEnvelope(10.5, 10, 1), 1);
    near(effectEnvelope(10.92, 10, 1), 0.5);
    assert.equal(effectEnvelope(11, 10, 1), 0);
});

test('timeline: overlapping clips crossfade and renamed glTF nodes still bind', () => {
    const clip = (start, duration, id) => ({ id, start, duration, clipIn: 0, timeScale: 1, pre: 1, post: 1, preTime: 0, postTime: 1e9 });
    const track = { clips: [clip(57.22, 1, 'zoom'), clip(57.18, 1, 'small')] };
    const hits = blendedClips(track, 57.7);
    assert.deepEqual(hits.map(hit => hit.clip.id), ['small', 'zoom']);
    near(hits[1].weight, (57.7 - 57.22) / (58.18 - 57.22));
    near(hits[0].weight + hits[1].weight, 1);
    assert.equal(blendedClips(track, 58.5).length, 1);

    const target = new THREE.Group();
    const a = new Map([[target, { scale: new THREE.Vector3(0.24, 0.24, 0.24) }]]);
    const b = new Map([[target, { scale: new THREE.Vector3(1, 1, 1) }]]);
    near(blendPoses(a, b, 0.5).get(target).scale.x, 0.62);
    const fx = blendParams({ enable: 1, intensity: 1, color: [0, 0, 0, 1], dirtTexture: null }, { enable: 0, intensity: 4, color: [1, 0.5, 0, 1] }, 0.25);
    near(fx.intensity, 1.75);
    assert.deepEqual(fx.color, [0.25, 0.125, 0, 1]);
    assert.equal(fx.enable, 1);

    const parent = new THREE.Group();
    const renamed = new THREE.Group();
    renamed.name = 'offset_15'; // GLTFLoader's unique name for a repeated "offset"
    const exact = new THREE.Group();
    exact.name = 'Blades_01';
    parent.add(renamed, exact);
    assert.equal(childNamed(parent, 'offset'), renamed);
    assert.equal(childNamed(parent, 'Blades_01'), exact);
    assert.equal(childNamed(parent, 'missing'), null);
});

test('stage materials: depth bias, render queue and glass sheen', () => {
    const root = new THREE.Group();
    const floorText = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial());
    floorText.material.userData.unity = { shader: 'Giken/3d/GroundPlane', queue: 2100, floats: { _ZBias: -0.04, _SrcBlend: 1, _DstBlend: 10 }, keywords: ['_ALPHAPREMULTIPLY_ON'] };
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial());
    glass.material.name = 'M_Stage_001960_transparent_glass_Bside01';
    glass.material.userData.unity = { shader: 'Giken/3d/Texture_Add_Scroll_LightAdjust', queue: 2123, floats: { _SrcBlend: 1, _DstBlend: 10, _Intensity: 0.35 }, keywords: ['_ALPHAPREMULTIPLY_ON', '_SURFACE_TYPE_TRANSPARENT'] };
    root.add(floorText, glass);
    const result = upgradeStageMaterials(root, './stage/', { unit: 12.5 });
    assert.equal(result.counts.zbias, 1);
    assert.equal(floorText.renderOrder, 2100);
    // Ordinary blending covers what is behind by alpha in the layer's alpha.
    assert.equal(floorText.material.blendSrcAlpha, THREE.OneFactor);
    assert.equal(floorText.material.blendDstAlpha, THREE.OneMinusSrcAlphaFactor);
    const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <project_vertex>', fragmentShader: '#include <common>\n#include <map_fragment>' };
    floorText.material.onBeforeCompile(shader);
    near(shader.uniforms.gkZBias.value, -0.04 * 12.5);
    assert.match(shader.vertexShader, /gl_Position\.z = gkBiased\.z \/ gkBiased\.w \* gl_Position\.w/);
    // The opaque-textured glass layer becomes an additive sheen at _Intensity.
    assert.ok(isLightSheen(glass.material.userData.unity));
    assert.deepEqual(unityBlend(glass.material.userData.unity), { src: 5, dst: 1 });
    assert.equal(glass.material.blendDst, THREE.OneFactor);
    assert.equal(glass.material.blendSrcAlpha, THREE.ZeroFactor);
    near(glass.material.color.r, 0.35);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { activeClip, evalCurve } from '../live-stage-timeline.js';
import { unityBlend, upgradeStageMaterials } from '../live-stage-materials.js';
import * as THREE from '../vendor/three/build/three.module.js';

const near = (actual, expected, tolerance = 1e-6) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} vs ${expected}`);

test('Unity curves: Hermite between keys, held outside, stepped on infinite slopes', () => {
    // Linear ramp written as Hermite keys (slope 1).
    const ramp = [[0, 0, 1, 1], [2, 2, 1, 1]];
    near(evalCurve(ramp, 0.5), 0.5);
    near(evalCurve(ramp, -1), 0);
    near(evalCurve(ramp, 5), 2);
    // Flat tangents give an ease: halfway is exactly between the values.
    const ease = [[0, 0, 0, 0], [1, 1, 0, 0]];
    near(evalCurve(ease, 0.5), 0.5);
    assert.ok(evalCurve(ease, 0.25) < 0.25);
    // Stepped keys (Unity writes Infinity tangents, exported as 1e9).
    const step = [[0, 3, 0, 1e9], [1, 7, 1e9, 0]];
    near(evalCurve(step, 0.99), 3);
    near(evalCurve(step, 1), 7);
    // Vector keys pick a component.
    near(evalCurve([[0, [1, 2, 3], [0, 0, 0], [0, 0, 0]]], 0, 2), 3);
});

test('timeline clips: latest-starting clip wins, gaps use the previous clip\'s hold', () => {
    const clip = (start, duration, extra = {}) => ({ start, duration, clipIn: 0, timeScale: 1, pre: 1, post: 1, preTime: 0, postTime: 1e9, ...extra });
    // Unsorted, overlapping like the exported tracks (crossfades).
    const track = { clips: [clip(79.1, 1.2, { id: 'T100' }), clip(0, 1, { id: 'afternoon' }), clip(79.0, 1.2, { id: 'T000' })] };
    assert.equal(activeClip(track, 0.5).clip.id, 'afternoon');
    assert.equal(activeClip(track, 79.05).clip.id, 'T000');
    assert.equal(activeClip(track, 79.5).clip.id, 'T100');
    // In the gap after a clip, post-extrapolation "hold" keeps its last frame.
    const held = activeClip(track, 40);
    assert.equal(held.clip.id, 'afternoon');
    near(held.local, 1);
    // A looping clip (post 2) wraps.
    const loop = { clips: [clip(10, 4, { post: 2, id: 'loop' })] };
    near(activeClip(loop, 15).local, 1);
    // No extrapolation: nothing outside the clip.
    assert.equal(activeClip({ clips: [clip(5, 1, { pre: 0, post: 0 })] }, 7), null);
});

test('stage materials: Unity blend factors, premultiplied alpha as ordinary blending', () => {
    assert.equal(unityBlend({ floats: { _SrcBlend: 1, _DstBlend: 0 } }), null);
    assert.deepEqual(unityBlend({ floats: { _BlendSrc: 1, _BlendDst: 1 } }), { src: 1, dst: 1 });
    assert.deepEqual(unityBlend({ floats: { _BlendSrc: 5, _BlendDst: 10 } }), { src: 5, dst: 10 });
    // URP multiplies colour by alpha in the shader for _ALPHAPREMULTIPLY_ON.
    assert.deepEqual(unityBlend({ floats: { _SrcBlend: 1, _DstBlend: 10 }, keywords: ['_ALPHAPREMULTIPLY_ON'] }), { src: 5, dst: 10 });
    // A shader can carry an opaque pair and a blending pair; the blending one counts.
    assert.deepEqual(unityBlend({ floats: { _SrcBlend: 1, _DstBlend: 0, _BlendSrc: 5, _BlendDst: 1 } }), { src: 5, dst: 1 });
    // The transparent shader can carry unrelated opaque URP properties.
    assert.deepEqual(unityBlend({ shader: 'Prism/Unlit/Transparent', floats: { _SrcBlend: 1, _DstBlend: 0 } }), { src: 5, dst: 10 });
});

test('SCSP lens flares use transparent additive camera-facing quads', () => {
    const material = new THREE.MeshBasicMaterial({ map: new THREE.Texture() });
    material.userData.unity = {
        shader: 'Giken/3d/BillBoard LensFlare',
        floats: { _BaseColorRGBIntensity: 0.6, _UsePreMultiplyAlpha: 0 },
        colors: { _BaseColor: [1, 0.5, 0.25, 0.8] },
    };
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
    const root = new THREE.Group();
    root.add(mesh);

    const result = upgradeStageMaterials(root, './stage/');

    assert.equal(result.counts.lensflare, 1);
    assert.equal(mesh.frustumCulled, false);
    assert.equal(material.transparent, true);
    assert.equal(material.depthWrite, false);
    assert.equal(material.blending, THREE.CustomBlending);
    assert.equal(material.blendSrc, THREE.SrcAlphaFactor);
    assert.equal(material.blendDst, THREE.OneFactor);
    assert.ok(Math.abs(material.color.r - 0.6) < 1e-6);
    // Serialized 0.5 is decoded to linear (0.2140) before the intensity.
    assert.ok(Math.abs(material.color.g - 0.2140411 * 0.6) < 1e-6);
    assert.ok(Math.abs(material.opacity - 0.8) < 1e-6);

    const shader = {
        vertexShader: '#include <project_vertex>',
        fragmentShader: '#include <map_fragment>',
    };
    material.onBeforeCompile(shader);
    assert.match(shader.vertexShader, /modelViewMatrix \* vec4\(0\.0, 0\.0, 0\.0, 1\.0\)/);
    assert.match(shader.vertexShader, /gkBillboardScale/);
    assert.match(shader.fragmentShader, /diffuseColor\.a \*= gkFlareMap\.a/);
});

test('effect tracks: NormalCamera wins over unmuted Focus/Fixed camera modes; personal lights by stage position', async () => {
    const { StageTimeline } = await import('../live-stage-timeline.js');
    const clip = (start, duration, params) => ({ start, duration, clipIn: 0, timeScale: 1, pre: 1, post: 1, preTime: 0, postTime: 1e9, params });
    const effect = (group, name, clips) => ({ kind: 'effect', effect: name, group, muted: false, target: 0, targetName: '', clips });
    const data = {
        anims: {},
        tracks: [
            effect('Effect/NormalCamera/PostProcess', 'lighting', [clip(0, 10, { color: [0.2, 0.2, 0.2, 1] }), clip(10, 10, { color: [0.8, 1, 0.9, 1] })]),
            // the alternate camera mode: one static clip, listed later
            effect('Effect/FocusCamera/PostProcess', 'lighting', [clip(0, 100, { color: [1, 0.5, 1, 1] })]),
            effect('Effect/NormalCamera/PersonalLight/Character2', 'personalLight', [clip(0, 100, { color: [0.5, 0.5, 0.5, 1] })]),
            effect('Effect/FocusCamera/PersonalLight/Character0', 'personalLight', [clip(0, 100, { color: [0.9, 0.9, 0.9, 1] })]),
        ],
    };
    const timeline = new StageTimeline(new THREE.Group(), data);
    const fx = timeline.effects(15);
    assert.deepEqual(fx.lighting.color, [0.8, 1, 0.9, 1]);
    assert.equal(fx.personalLight.length, 1);
    assert.equal(fx.personalLight[0].character, 2);
    // Without NormalCamera tracks every unmuted track still counts.
    const only = new StageTimeline(new THREE.Group(), { anims: {}, tracks: [data.tracks[1]] });
    assert.deepEqual(only.effects(5).lighting.color, [1, 0.5, 1, 1]);
});

test('the stage fade script field sets its renderer\'s alpha', async () => {
    const { StageTimeline } = await import('../live-stage-timeline.js');
    const root = new THREE.Group();
    const holder = new THREE.Group();
    holder.userData.goId = 7;
    const cone = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0 }));
    cone.name = 'Conelight00';
    holder.add(cone);
    root.add(holder);
    const keys = [[0, 0, 0, 0], [1, 2, 0, 0]];
    const data = {
        anims: { spot: { stop: 2, loop: false, curves: [{ path: 'Conelight00', prop: 'float', attribute: 'script_0xD0E0396A_PSQrpHH', keys }] } },
        tracks: [{ kind: 'animation', group: 'Effect/NormalCamera/Spot_Group', muted: false, target: 7, targetName: 'spot', clips: [{ start: 0, duration: 2, clipIn: 0, timeScale: 1, pre: 1, post: 1, preTime: 0, postTime: 1e9, anim: 'spot' }] }],
    };
    const timeline = new StageTimeline(root, data);
    timeline.apply(1.5);
    near(cone.material.opacity, 2);
    timeline.apply(0);
    near(cone.material.opacity, 0);
});

test('AllinOne overlay colour mode and the fade script as an output gain', () => {
    const root = new THREE.Group();
    const cone = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ map: new THREE.Texture(), transparent: true }));
    cone.material.userData.unity = {
        shader: 'Custom/AllinOne(ParticleSystem)', colors: { _Color: [1, 1, 1, 0] },
        floats: { _ColorSwitch: 1, _ColMode: 3, _FresnelSwitch: 1, _Inb: 1, _BlendSrc: 1, _BlendDst: 1 },
    };
    root.add(cone);
    upgradeStageMaterials(root, './', { unit: 1 });
    const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <project_vertex>', fragmentShader: '#include <common>\n#include <map_fragment>' };
    cone.material.onBeforeCompile(shader);
    // overlay against (_Color, opacity), then fresnel on rgba, then the gain
    assert.match(shader.fragmentShader, /step\(0\.5, gkResult\)/);
    assert.match(shader.fragmentShader, /diffuseColor \*= clamp\(gkFresnel\.w > 0\.5 \? gkRim : 1\.0 - gkRim/);
    assert.match(shader.fragmentShader, /diffuseColor \*= gkGain;/);
    assert.equal(shader.uniforms.gkGain.value, 1);
});

test('timeline material animation isolates uniforms on shared AllinOne materials', async () => {
    const { StageTimeline } = await import('../live-stage-timeline.js');
    const root = new THREE.Group();
    const shared = new THREE.MeshBasicMaterial({ transparent: true });
    shared.userData.unity = { shader: 'Custom/AllinOne(ParticleSystem)', floats: { _MainAlpha: 0.8 } };
    const animated = new THREE.Mesh(new THREE.PlaneGeometry(), shared);
    const unanimated = new THREE.Mesh(new THREE.PlaneGeometry(), shared);
    animated.userData.goId = 1;
    unanimated.userData.goId = 2;
    root.add(animated, unanimated);
    upgradeStageMaterials(root, './');
    const curve = (attribute, value) => ({ path: '', prop: 'float', attribute, keys: [[0, value, 0, 0]] });
    const clip = { start: 0, duration: 2, anim: 'fade' };
    const timeline = new StageTimeline(root, {
        tracks: [{ kind: 'animation', target: 1, clips: [clip] }],
        anims: { fade: { stop: 2, curves: [curve('script_0xD0E0396A_PSQrpHH', 0), curve('material._MainAlpha', 0.25)] } },
    });
    timeline.apply(1);
    const animatedUniforms = animated.material.onBeforeCompile.gkAllInOneUniforms;
    const originalUniforms = unanimated.material.onBeforeCompile.gkAllInOneUniforms;
    assert.equal(animatedUniforms.gkGain.value, 0);
    assert.equal(animatedUniforms.gkMainAlpha.value, 0.25);
    assert.equal(originalUniforms.gkGain.value, 1);
    assert.equal(originalUniforms.gkMainAlpha.value, 0.8);
    const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <project_vertex>', fragmentShader: '#include <common>\n#include <map_fragment>' };
    animated.material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.gkGain, animatedUniforms.gkGain);
    assert.equal(shader.uniforms.gkMainAlpha, animatedUniforms.gkMainAlpha);
    timeline.apply(3);
    assert.equal(animatedUniforms.gkMainAlpha.value, 0.8);
    assert.equal(animatedUniforms.gkGain.value, 1);
});

test('timeline updates parent constraint offsets', async () => {
    const { StageTimeline } = await import('../live-stage-timeline.js');
    const root = new THREE.Group();
    const target = new THREE.Group();
    target.userData.goId = 4;
    target.userData.unityParentOffset = { x: 0, y: -2, z: 0 };
    root.add(target);
    const timeline = new StageTimeline(root, {
        tracks: [{ kind: 'animation', target: 4, clips: [{ start: 0, duration: 2, anim: 'motion' }] }],
        anims: { motion: { stop: 2, curves: [
            { path: '', prop: 'float', attribute: 'm_TranslationOffsets.Array.data[0].y', keys: [[0, -2.6, 0, 0]] },
        ] } },
    });
    timeline.apply(1);
    assert.equal(target.userData.unityParentOffset.y, -2.6);
    timeline.apply(3);
    assert.equal(target.userData.unityParentOffset.y, -2);
});

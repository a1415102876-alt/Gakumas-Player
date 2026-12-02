import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/build/three.module.js';
import { LiveFloor, unityLightDirection } from '../live-floor.js';
import { createCyalume } from '../live-cyalume.js';
import { upgradeStageMaterials } from '../live-stage-materials.js';

const near = (actual, expected, tolerance = 1e-5) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} vs ${expected}`);

test('timeline light rotation: Unity Euler to a glTF direction the light shines along', () => {
    // Pitched 90 degrees down: straight down.
    const down = unityLightDirection([90, 0, 0]);
    near(down.y, -1);
    // The Live's daylight rig (120, -90): down and towards glTF -x... shining from the audience side.
    const day = unityLightDirection([120, -90, 0]);
    near(day.x, -0.5);
    near(day.y, -0.8660254);
    near(day.z, 0);
    const floor = new LiveFloor();
    floor.setShadow({ direction: new THREE.Vector3(1, 0.2, 0), color: [0, 0, 0, 0.3] });
    assert.ok(floor.shadowDirection.value.y < 0, 'a light from below is clamped to graze the floor');
    near(floor.shadowMaterial.opacity, 0.3); // planeDropShadowColor.a
    const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <project_vertex>', fragmentShader: '#include <alphatest_fragment>' };
    floor.shadowMaterial.onBeforeCompile(shader);
    assert.match(shader.vertexShader, /gkWorld\.y = gkShadowFloor/);
    assert.match(shader.fragmentShader, /mix\(vec3\(1\.0\), diffuseColor\.rgb, opacity\)/); // uniform shadow once coverage passes
    // Multiplicative, so a shadow colour lighter than the floor still darkens it.
    assert.equal(floor.shadowMaterial.blendSrc, THREE.DstColorFactor);
    assert.equal(floor.shadowMaterial.blendDst, THREE.ZeroFactor);
    assert.equal(floor.shadowMaterial.depthWrite, false);
    assert.equal(floor.shadowMaterial.stencilWrite, true); // each pixel darkens once
    assert.equal(floor.shadowMaterial.stencilFunc, THREE.NotEqualStencilFunc);
    // Hair cards: "_alp" colour maps cut the silhouette.
    const hairMap = new THREE.Texture();
    hairMap.name = 't_chr_fktn-base-0000_hir_col_alp_GLBExport';
    const hair = new THREE.MeshBasicMaterial({ map: hairMap, alphaTest: 0.35 });
    const hairShadow = floor.getShadowMaterial(hair);
    assert.equal(hairShadow.map, hair.map);
    assert.equal(hairShadow.alphaTest, 0.35);
    near(hairShadow.opacity, 0.3);
    // Body: alpha holds data, and every idol material has alphaTest 0.33; a solid shadow.
    const bodyMap = new THREE.Texture();
    bodyMap.name = 't_chr_fktn-casl-0000_bdy_col';
    const body = new THREE.MeshBasicMaterial({ map: bodyMap, alphaTest: 0.33 });
    const bodyShadow = floor.getShadowMaterial(body);
    assert.equal(bodyShadow.map, null);
    assert.equal(bodyShadow.alphaTest, 0);
    floor.dispose();
    hair.dispose();
    body.dispose();
});

test('shadow rendering restores source materials and renderer flags after a draw failure', () => {
    const floor = new LiveFloor();
    const coverage = new THREE.Texture();
    coverage.name = 'hair_col_alp';
    const source = new THREE.MeshBasicMaterial({ map: coverage, alphaTest: 0.5 });
    const mesh = { isMesh: true, material: source };
    const scene = { traverse: visit => visit(mesh) };
    const renderer = {
        autoClear: true,
        shadowMap: { autoUpdate: true, needsUpdate: false },
        render() {
            assert.equal(mesh.material.map, source.map);
            assert.equal(mesh.material.alphaTest, 0.5);
            throw new Error('test render failure');
        },
    };
    assert.throws(() => floor.renderShadows(renderer, {}, [scene]), /test render failure/);
    assert.equal(mesh.material, source);
    assert.equal(renderer.autoClear, true);
    assert.equal(renderer.shadowMap.autoUpdate, true);
    assert.equal(renderer.shadowMap.needsUpdate, false);
    source.dispose();
    floor.dispose();
});

test('stage light: lit Giken materials take the scene light by _LightInfluence; particles run on _Time.x', () => {
    const root = new THREE.Group();
    const lit = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial());
    lit.material.userData.unity = { shader: 'Giken/3d/Texture', floats: { _LightInfluence: 0.75 } };
    const unlit = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial());
    unlit.material.userData.unity = { shader: 'Prism/Unlit/Color', floats: {} };
    const particle = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ map: new THREE.Texture() }));
    particle.material.userData.unity = { shader: 'Custom/AllinOne(ParticleSystem)', floats: { _MainAutoScrollX: -2 } };
    root.add(lit, unlit, particle);
    const materials = upgradeStageMaterials(root, './', { unit: 1 });
    assert.equal(materials.counts.lit, 1);
    materials.setLight([0.2, 0.3, 0.4]);
    materials.update(40);
    const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <project_vertex>', fragmentShader: '#include <common>\n#include <map_fragment>\n#include <color_fragment>' };
    lit.material.onBeforeCompile(shader);
    near(shader.uniforms.gkLightInfluence.value, 0.75);
    near(shader.uniforms.gkStageLight.value.b, 0.4);
    const particleShader = { uniforms: {}, vertexShader: '', fragmentShader: '#include <common>\n#include <map_fragment>' };
    particle.material.onBeforeCompile(particleShader);
    near(particleShader.uniforms.gkTime.value, 2); // 40 s / 20
});

test('GroundPlane with its compiled pass: own main-light PBR and floor mirror, no stage-light tint', () => {
    const root = new THREE.Group();
    const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ map: new THREE.Texture() }));
    floorMesh.material.userData.unity = {
        shader: 'Giken/3d/GroundPlane',
        floats: { _Roughness: 0.35, _Metallic: 0.1, _LightInfluence: 1, _BumpScale: 0.5, _UseNormalMap: 1 },
        texs: { _MainTex: { uri: 'floor.png', st: [10, 10, 0, 0] }, _BumpMap: { uri: 'floor_normal.png' } },
    };
    root.add(floorMesh);
    const shaders = { 'Giken/3d/GroundPlane': { passes: [{ main: true, blend: { src: 1, dst: 0 }, zWrite: 1 }] } };
    const materials = upgradeStageMaterials(root, './', { unit: 1, shaders });
    assert.equal(materials.counts.ground, 1);
    assert.equal(materials.counts.lit, 0); // not also tinted by patchStageLight
    assert.deepEqual(materials.groundMeshes, [floorMesh]);
    const map = new THREE.Texture();
    const matrix = new THREE.Matrix4().makeTranslation(1, 2, 3);
    materials.setFloorReflection(map, matrix);
    materials.setMainLight({ color: [0.533, 0.589, 0.85] });
    const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <project_vertex>', fragmentShader: '#include <common>\n#include <map_fragment>\n#include <color_fragment>' };
    floorMesh.material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.gkReflectMap.value, map);
    assert.equal(shader.uniforms.gkReflectMatrix.value, matrix);
    near(shader.uniforms.gkLightColor.value.y, 0.589);
    near(shader.uniforms.gkGround.value.x, 0.35);
    near(shader.uniforms.gkGround.value.w, 0.5);
    assert.match(shader.fragmentShader, /sqrt\(D \* F \* Vis\)/);
    assert.match(shader.fragmentShader, /gkLightColor \* mix\(vec3\(1\.0\), gkLightColor, gkGround\.z\)/);
    assert.doesNotMatch(shader.fragmentShader, /gkStageLight/);
    // The timeline's _LightInfluence receiver drives the shader's influence.
    const [target, key] = floorMesh.material.onBeforeCompile.gkReceivers.lightInfluence;
    assert.equal(target, shader.uniforms.gkGround);
    assert.equal(key, 'z');
});

test('AllinOne: sRGB colours decoded, per-texture Unity tiling, sub layer, mask and Fresnel', () => {
    const root = new THREE.Group();
    const base = { _UVSwitch: 1, _MaskSwitch: 1, _MainMaskMode: 1, _MainAutoRotate: -0.5, _MaskAutoRotate: 2 };
    const leaves = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.5, 0.5, 0.5, THREE.LinearSRGBColorSpace), map: new THREE.Texture() }));
    leaves.material.userData.unity = {
        shader: 'Custom/AllinOne(ParticleSystem)', floats: base,
        texs: { _MainTex: { uri: 'dot.png', st: [24, 12, 0, 0] }, _MaskTex: { uri: 'dot.png', st: [24, 12, 0, -1.25] } },
    };
    const clouds = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ map: new THREE.Texture() }));
    clouds.material.userData.unity = {
        shader: 'Custom/AllinOne(ParticleSystem)', floats: { ...base, _SubSwitch: 1, _MainMode: 2, _MainAlpha: 0.3 },
        texs: { _MainTex: { uri: 'rainbow.png' }, _MaskTex: { uri: 'e.png' }, _SubTex: { uri: 'e.png' } },
    };
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ map: new THREE.Texture() }));
    beam.material.userData.unity = { shader: 'Custom/AllinOne(ParticleSystem)', floats: { _FresnelSwitch: 1, _Pow: 0.4, _Con: 1, _Off: 0, _Inb: 1, _UVSwitch: 0, _MainAutoScrollX: 32 } };
    root.add(leaves, clouds, beam);
    upgradeStageMaterials(root, './', { unit: 1 });
    near(leaves.material.color.r, 0.2140411, 1e-5); // serialized 0.5 -> linear
    const compile = material => {
        const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <project_vertex>', fragmentShader: '#include <common>\n#include <map_fragment>' };
        material.onBeforeCompile(shader);
        return shader;
    };
    const leafShader = compile(leaves.material);
    assert.deepEqual(leafShader.uniforms.gkMaskST.value.toArray(), [24, 12, 0, -1.25]);
    near(leafShader.uniforms.gkMaskMotion.value.z, 2);
    assert.match(leafShader.fragmentShader, /gkMainA = gkMain\.a \* gkMainAlpha \* gkMask/);
    const cloudShader = compile(clouds.material);
    // Multiply as the captured AllinOne composes it (sub * mix(1, main, mainA) for an opaque sub).
    assert.match(cloudShader.fragmentShader, /gkMain\.rgb \* gkMainA \* gkSub\.rgb \* gkSubA \+ \(1\.0 - gkMainA\) \* gkSub\.rgb/);
    assert.match(cloudShader.fragmentShader, /gkA = gkMainA \+ gkSubA \* \(1\.0 - gkMainA\)/);
    const beamShader = compile(beam.material);
    // Captured Fresnel: signed N.V, pow(max(N.V * _Con + _Off, 0), _Pow); _Inb keeps f.
    assert.match(beamShader.fragmentShader, /gkNdv \* gkFresnel\.y \+ gkFresnel\.z/);
    assert.match(beamShader.fragmentShader, /gkFresnel\.w > 0\.5 \? gkRim : 1\.0 - gkRim/);
    assert.doesNotMatch(beamShader.fragmentShader, /abs\(dot\(normalize\(vGkViewNormal\)/);
    near(beamShader.uniforms.gkMainMotion.value.x, 0); // _UVSwitch off: no scroll
    assert.match(beamShader.vertexShader, /vGkViewNormal = normalMatrix \* normal/);
});

test('glow sticks: one per seat of each audience block grid, under the audience root', () => {
    const root = new THREE.Group();
    const audienceRoot = new THREE.Group();
    audienceRoot.name = 'kyakuseki_005';
    root.add(audienceRoot);
    const block = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
    // A 10 m x 8 m quad on the floor, the stage towards -x.
    block.geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 10, 8, 0, 10, 8, 0, 0], 3));
    block.userData.goId = 5;
    audienceRoot.add(block);
    const look = new THREE.Group();
    look.position.set(-100, 0, 5);
    look.userData.goId = 2;
    root.add(look);
    const result = createCyalume(root, { blocks: [{ go: 5, nYokos: [2, 4, 2], nTates: [6, 6], isleX: 1, isleZ: 1, lookAt: 2 }] });
    assert.equal(result.count, 8 * 12);
    assert.equal(result.mesh.parent, audienceRoot);
    const seats = result.mesh.geometry.getAttribute('seat');
    // Seats across run along z (perpendicular to the stage direction), rows along x.
    const zs = new Set();
    for (let i = 0; i < seats.count; i += 4) zs.add(seats.getZ(i).toFixed(3));
    assert.equal(zs.size, 8);
    result.update(10, { id: 3, local: 0.326, duration: 0.652 });
    near(result.mesh.material.uniforms.gkClip.value, 0.5);
});

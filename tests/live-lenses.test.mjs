import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/build/three.module.js';
import { bindFixtureLenses, lensStreakCompression } from '../gakumas-live-lenses.js';

function lamp(path, index = 5) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ map: new THREE.Texture() }));
    mesh.userData.unity = { path };
    mesh.userData.gkSourceMaterial = { userData: { unity: {
        shader: 'Environment/Default', textures: { _DefMap: { texture: index } },
    } } };
    return mesh;
}

const lights = (...paths) => paths.map(renderer => ({ type: 'light', beam: {}, renderer }));

test('the lamp mesh uses its own UVs and the green emitter mask, with one texture and independent colours', async () => {
    const prefab = new THREE.Group();
    const left = lamp('L/body'), right = lamp('R/body'), stand = lamp('L/stand');
    const parent = new THREE.Group();
    parent.userData.unity = right.userData.unity;
    delete right.userData.unity;
    parent.add(right);
    prefab.add(left, parent, stand);
    const mask = new THREE.Texture();
    const requests = [];
    const parser = { getDependency(...args) { requests.push(args); return Promise.resolve(mask); } };
    const colors = await bindFixtureLenses(prefab, parser, lights('L/body', 'R/body'));
    assert.deepEqual(requests, [['texture', 5]]);
    assert.equal(colors.size, 2);
    assert.equal(stand.material.onBeforeCompile, THREE.Material.prototype.onBeforeCompile);
    const shader = { uniforms: {}, fragmentShader: THREE.ShaderLib.basic.fragmentShader };
    left.material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.gkLensDef.value, mask);
    assert.match(shader.fragmentShader, /texture2D\(gkLensDef, vMapUv\)\.g/);
    assert.match(shader.fragmentShader, /outgoingLight \+= lensMask \* gkLensEmission/);
    const emission = shader.uniforms.gkLensEmission.value;
    colors.get('L/body').setRGB(2, 1, 0);
    assert.deepEqual(emission.toArray(), [2, 1, 0]);
    assert.deepEqual(colors.get('R/body').toArray(), [0, 0, 0]);
    colors.get('L/body').setRGB(0, 0, 0);
    assert.deepEqual(emission.toArray(), [0, 0, 0]);
});

test('missing, invalid or unusable maps keep the old glow without disabling other lamps', async () => {
    const prefab = new THREE.Group();
    const noMap = lamp('plain');
    delete noMap.userData.gkSourceMaterial.userData.unity.textures._DefMap;
    const noUv = lamp('noUV');
    noUv.geometry.deleteAttribute('uv');
    prefab.add(noMap, noUv, lamp('invalid', 1), lamp('missing', 2), lamp('ok'));
    const parser = { getDependency(type, index) {
        if (index === 1) throw new Error('bad texture index');
        if (index === 2) return Promise.reject(new Error('image not found'));
        return Promise.resolve(new THREE.Texture());
    } };
    const colors = await bindFixtureLenses(prefab, parser, lights('plain', 'noUV', 'invalid', 'missing', 'absent', 'ok'));
    assert.deepEqual([...colors.keys()], ['ok']);
});

test('only the padded long white flare is narrowed', () => {
    assert.equal(lensStreakCompression('Streak_LongWhite', 1 / 3), 25 * (1 / 3));
    assert.equal(lensStreakCompression('Streak_LongWhite', 1 / 40), 1);
    assert.equal(lensStreakCompression('Glow_Chroma2', 1), 1);
});

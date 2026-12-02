import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/build/three.module.js';
import { HairCoverStage, drawnByMainPass } from '../gakumas-hair-cover.js';

test('HairCover skips meshes the main pass culled (their bone texture is stale)', () => {
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    camera.position.set(0, 0, 5);
    camera.updateMatrixWorld(true);
    const inView = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    const outOfView = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    outOfView.position.set(40, 0, 0);
    const notCulled = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    notCulled.position.set(40, 0, 0);
    notCulled.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(inView, outOfView, notCulled);
    scene.updateMatrixWorld(true);
    const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    assert.equal(drawnByMainPass(inView, frustum), true);
    assert.equal(drawnByMainPass(outOfView, frustum), false);
    assert.equal(drawnByMainPass(notCulled, frustum), true);

    const stage = new HairCoverStage();
    for (const mesh of [inView, outOfView]) {
        stage.entries.push({ mesh, source: mesh.material, material: new THREE.MeshBasicMaterial(), groups: [{ start: 0, count: 36, materialIndex: 0 }] });
    }
    const drawn = [];
    stage.draw({ renderBufferDirect: (_camera, _scene, _geometry, _material, mesh) => drawn.push(mesh) }, scene, camera);
    assert.deepEqual(drawn, [inView]);
});

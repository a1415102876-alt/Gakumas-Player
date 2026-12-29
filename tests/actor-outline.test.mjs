import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three/build/three.module.js';

test('skinned outline tangents use the same mesh-local skin matrix as normals', async () => {
    // Resolve the browser import map's "three" entry for Node.
    const three = new URL('../vendor/three/build/three.module.js', import.meta.url);
    const effect = new URL('../vendor/three/examples/jsm/effects/OutlineEffect.js', import.meta.url);
    const source = readFileSync(effect, 'utf8').replace("from 'three'", "from '" + three.href + "'");
    const { OutlineEffect } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
    const mesh = new THREE.SkinnedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    mesh.material.userData.gakumasVertexColorEnabled = true;
    mesh.material.userData.gakumasOutlineUseTangent = true;
    let shader;
    const renderer = {
        shadowMap: { enabled: false },
        render(scene, camera) {
            mesh.onBeforeRender(this, scene, camera, mesh.geometry, mesh.material);
            assert.equal(mesh.material.uniforms.gakumasOutlineUseTangent.value, 1);
            shader = mesh.material.vertexShader.replace('#include <skinnormal_vertex>', THREE.ShaderChunk.skinnormal_vertex);
        },
    };
    new OutlineEffect(renderer).renderOutline(new THREE.Scene().add(mesh), new THREE.PerspectiveCamera());
    assert.match(shader, /skinMatrix = bindMatrixInverse \* skinMatrix \* bindMatrix;[\s\S]*mat3\(\s*skinMatrix\s*\) \* tangent\.xyz/);
});

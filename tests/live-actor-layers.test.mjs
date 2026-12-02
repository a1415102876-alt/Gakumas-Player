import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/build/three.module.js';
import { actorIntersectsCamera, orderActorLayers } from '../live-actor-layers.js';

function actor(name, x, z) {
    const model = new THREE.Group();
    model.position.set(x, 0, z);
    const chest = new THREE.Object3D();
    chest.name = 'Spine2';
    chest.position.y = 1;
    model.add(chest);
    const entry = { view: { order: 0, setOrder(order) { this.order = order; } } };
    return { id: name, player: { model }, entry };
}

test('actor layers sort by camera-space depth, not lateral distance', () => {
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    const near = actor('near', 0, -2);
    const farFromSide = actor('far-side', 4, -5);
    const farFromCenter = actor('far-center', 0, -6);

    const ordered = orderActorLayers([near, farFromSide, farFromCenter], camera);

    assert.deepEqual(ordered.map(item => item.id), ['far-center', 'far-side', 'near']);
    assert.equal(farFromCenter.entry.view.order, 1);
    assert.equal(farFromSide.entry.view.order, 2);
    assert.equal(near.entry.view.order, 3);
});

test('actor layer depth follows a rotated camera', () => {
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.set(10, 0, 0);
    camera.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
    const near = actor('near', 8, 0);
    const far = actor('far', 5, 0);

    assert.deepEqual(orderActorLayers([near, far], camera).map(item => item.id), ['far', 'near']);
});

test('close-up visibility includes a head in frame when the chest is outside', () => {
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    camera.updateProjectionMatrix();
    const performer = actor('close-up', 0, -2);
    performer.chest = performer.player.model.getObjectByName('Spine2');
    performer.chest.position.y = -3;
    performer.head = new THREE.Object3D();
    performer.head.position.y = 0;
    performer.player.model.add(performer.head);
    assert.equal(actorIntersectsCamera(performer, camera), true);
    performer.head.position.x = 10;
    assert.equal(actorIntersectsCamera(performer, camera), false);
    performer.head.position.x = 1;
    assert.equal(actorIntersectsCamera(performer, camera), true);
});

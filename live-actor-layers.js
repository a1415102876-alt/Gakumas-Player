import * as THREE from './vendor/three/build/three.module.js';

const cameraPosition = new THREE.Vector3();
const cameraForward = new THREE.Vector3();
const actorPosition = new THREE.Vector3();
const cameraFrustum = new THREE.Frustum();
const projectionView = new THREE.Matrix4();
const actorBounds = new THREE.Sphere();

/** Test the visible extent around the head and chest for close-up shots. */
export function actorIntersectsCamera(actor, camera, unit = 1) {
    camera.updateWorldMatrix(true, false);
    projectionView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    cameraFrustum.setFromProjectionMatrix(projectionView);
    for (const [bone, radius] of [[actor.head, 0.3], [actor.chest, 0.4]]) {
        if (!bone) continue;
        bone.getWorldPosition(actorBounds.center);
        actorBounds.radius = radius * unit;
        if (cameraFrustum.intersectsSphere(actorBounds)) return true;
    }
    return false;
}

/** Order separately rendered actor layers from farthest to nearest in camera space. */
export function orderActorLayers(actors, camera) {
    camera.updateWorldMatrix(true, false);
    camera.getWorldPosition(cameraPosition);
    camera.getWorldDirection(cameraForward);

    const ordered = actors.map((actor, index) => {
        actor.chest ||= actor.player.model.getObjectByName('Spine2') || actor.player.model;
        actor.chest.getWorldPosition(actorPosition);
        const depth = actorPosition.sub(cameraPosition).dot(cameraForward);
        return { actor, index, depth };
    }).sort((a, b) => b.depth - a.depth || a.index - b.index);

    ordered.forEach(({ actor }, index) => actor.entry.view.setOrder?.(index + 1));
    return ordered.map(({ actor }) => actor);
}

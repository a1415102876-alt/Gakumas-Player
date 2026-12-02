import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/build/three.module.js';
import { compileParticleTracks, effectWindows, LiveParticleTracks, particleAt, particleSystemActiveAt, readStageEmitters } from '../live-stage-particles.js';
import { StageTimeline } from '../live-stage-timeline.js';

test('adjacent and duplicate activation clips form one continuous window', () => {
    const tracks = [
        { targetName: 'H', clips: [{ start: 2, duration: 1 }, { start: 1, duration: 1 }] },
        { targetName: 'H', clips: [{ start: 1, duration: 1 }, { start: 5, duration: 1 }] },
        { targetName: 'G', clips: [{ start: 0, duration: 10 }] },
    ];
    assert.deepEqual(effectWindows(tracks, 'H'), [{ start: 1, end: 3 }, { start: 5, end: 6 }]);
    assert.deepEqual(effectWindows([], 'H', [[10, 2]]), [{ start: 10, end: 12 }]);
});

test('pooled particles are deterministic on seek and respect window and lifetime', () => {
    const window = { start: 10, end: 12 };
    const first = particleAt(10.25, window, 2, 10, 0.326, 4);
    assert.equal(first.birth, 2);
    assert.ok(Math.abs(first.age - 0.05) < 1e-9);
    particleAt(11.8, window, 2, 10, 0.326, 4);
    assert.deepEqual(particleAt(10.25, window, 2, 10, 0.326, 4), first);
    assert.equal(particleAt(9.9, window, 2, 10, 0.326, 4), null);
    assert.equal(particleAt(12, window, 2, 10, 0.326, 4), null);
    assert.equal(particleAt(10.04, window, 2, 10, 0.326, 4), null);
    assert.equal(particleAt(10.55, window, 2, 10, 0.326, 4), null);
});

test('serialized scene particle bursts honor activation windows and start delay', () => {
    const row = {
        data: {
            startDelay: { scalar: 0.25 },
            InitialModule: { startLifetime: { scalar: 1 }, maxNumParticles: 8 },
            EmissionModule: {
                rateOverTime: { scalar: 0 },
                m_Bursts: [{ time: 0.1, countCurve: { scalar: 2 } }],
            },
        },
    };
    const windows = [{ start: 2, end: 3 }];
    assert.equal(particleSystemActiveAt(row, 2.34, windows), false);
    assert.equal(particleSystemActiveAt(row, 2.35, windows), true);
    assert.equal(particleSystemActiveAt(row, 3.1, windows), true);
    assert.equal(particleSystemActiveAt(row, 3.36, windows), false);
});

test('exported emitter inherits timeline gates and reads its size and burst from the data', () => {
    const root = new THREE.Group();
    root.userData.goId = 10;
    const node = new THREE.Object3D();
    node.userData.goId = 11;
    root.add(node);
    const timeline = new StageTimeline(root, { tracks: [
        { kind: 'activation', target: 10, clips: [{ start: 3, duration: 1 }] },
        { kind: 'activation', target: 11, clips: [{ start: 2, duration: 4 }] },
        { kind: 'activation', target: 10, muted: true, clips: [{ start: 2, duration: 4 }] },
    ] });
    const dump = [{
        go: 11, path: 'Effects/PTL_Star_A_BH_Burst', renderer: { m_MaxParticleSize: 0.11 },
        data: {
            InitialModule: { startLifetime: { scalar: 0.5 }, maxNumParticles: 12 },
            EmissionModule: { rateOverTime: { scalar: 0 }, m_Bursts: [{ time: 0.3, countCurve: { scalar: 3 } }] },
            ShapeModule: { type: 10, radius: { value: 0.2 }, m_Scale: { x: 2, y: 1, z: 1 }, m_Position: { x: 0, y: 0, z: 0 } },
        },
    }];
    const [emitter] = readStageEmitters(timeline, dump, { position: [], lookAt: [] });
    assert.equal(emitter.node, node);
    assert.equal(emitter.width, 0.11);
    assert.deepEqual(emitter.windows, [{ start: 3, end: 4 }]);
    assert.deepEqual(emitter.bursts, [0.3, 0.3, 0.3]);
});

test('authored particle tracks follow the active node, interpolate keys, and seek directly into atlas playback', () => {
    const scene = new THREE.Scene();
    const node = new THREE.Object3D();
    node.userData.goId = 10;
    node.position.set(2, 0, -4);
    scene.add(node);
    const timeline = new StageTimeline(scene, { tracks: [
        { kind: 'activation', target: 10, clips: [{ start: 3, duration: 2 }] },
        { kind: 'activation', target: 10, muted: true, clips: [{ start: 0, duration: 2 }] },
    ] });
    const tracks = compileParticleTracks({ version: 1, emitters: [{
        texture: 'sample.png', track: 10, anchor: { type: 'node', id: 10 },
        bursts: [[0.25, 1]], lifetime: 1, velocity: [0, 1, 0], atlas: [1, 2],
        offsetKeys: [[0, [0, 0, 0]], [2, [2, 0, 0]]],
        sizeKeys: [[0, [0.2, 0.1]], [2, [0.4, 0.2]]], sizeSpace: 'screen',
    }] }, timeline);
    const camera = new THREE.PerspectiveCamera(90, 16 / 9, 0.5, 100);
    const player = new LiveParticleTracks(camera, scene, timeline, tracks, new Map([['sample.png', new THREE.Texture()]]));
    const [{ sprites: [sprite], frames }] = player.emitters;
    const seek = time => { timeline.apply(time); player.update(time); };
    seek(4);
    assert.equal(player.visible, true);
    assert.deepEqual(sprite.position.toArray(), [3, 0.75, -4]);
    assert.ok(Math.abs(sprite.scale.x - 2.4) < 1e-8);
    assert.equal(sprite.material.map, frames[1]);
    seek(5);
    assert.equal(player.visible, false);
    seek(1);
    assert.equal(player.visible, false);
    seek(3.375);
    assert.equal(sprite.material.map, frames[0]);
    seek(4);
    assert.deepEqual(sprite.position.toArray(), [3, 0.75, -4]);
    assert.equal(sprite.material.map, frames[1]);
});

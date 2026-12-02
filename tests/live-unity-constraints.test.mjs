import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/build/three.module.js';
import { UnityConstraints, aimRotation, updateMountPoints } from '../live-unity-constraints.js';
import { scriptFloat, activeClip } from '../live-stage-timeline.js';

const near = (actual, expected, tolerance = 1e-4) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} vs ${expected}`);

test('script field hashes: crc32 of the receiver field path, any AssetRipper suffix', () => {
    assert.equal(scriptFloat('script_0xD0E0396A_PSQrpHH'), '_ScriptAlpha');
    assert.equal(scriptFloat('script_0xB498CF86_anything'), '_MainTex_ST.z'); // mainTexST.z: the star/heart drawing
    assert.equal(scriptFloat('script_0x36EEC92_qJmHpPL'), '_ReceiverColor.r');
    assert.equal(scriptFloat('script_0x9B01F251_x'), '_LightInfluence');
    assert.equal(scriptFloat('script_0xD63177A8_WlwkLiH'), undefined); // WaveSwitchReceiver: not mapped yet
});

test("a track's last clip holds past its end (Unity serializes its postTime as 0)", () => {
    const track = { clips: [{ start: 0, duration: 0.5, post: 1, postTime: 0, clipIn: 0, timeScale: 1 }, { start: 2, duration: 0.5, post: 1, postTime: 0, clipIn: 0, timeScale: 1 }] };
    assert.equal(activeClip(track, 60).clip, track.clips[1]);
    near(activeClip(track, 60).local, 0.5);
});

test('aim rotation turns the aim axis to the target with up kept upright', () => {
    const q = aimRotation(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0));
    const aim = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    near(aim.x, 1);
    near(new THREE.Vector3(0, 1, 0).applyQuaternion(q).y, 1);
});

test('Unity constraints: position follows a source per axis, weight blends from rest, m_Active freezes', () => {
    const root = new THREE.Group();
    const source = new THREE.Object3D();
    source.position.set(4, 5, 6);
    const follower = new THREE.Object3D();
    root.add(source, follower);
    root.updateMatrixWorld(true);
    const nodeByGo = new Map([[1, source], [2, follower]]);
    const constraints = new UnityConstraints(nodeByGo, [{
        type: 'position', go: 2, enabled: true, active: true, weight: 1, axes: [1, 0, 1],
        sources: [{ go: 1, weight: 1 }], rest: [0, 0.5, 0], offset: [0, 0, 0],
    }]);
    constraints.update();
    near(follower.position.x, 4);
    near(follower.position.y, 0.5); // unaffected axis: at rest
    near(follower.position.z, 6);
    follower.userData.unityConstraintWeight = { position: 0.5 };
    constraints.update();
    near(follower.position.x, 2);
    follower.userData.unityConstraintActive = { position: false };
    source.position.set(10, 0, 10);
    root.updateMatrixWorld(true);
    constraints.update();
    near(follower.position.x, 2); // keeps the pose it last had
});

test('mount points follow the idol bone; a bare mtp_char_NN is the right hand', () => {
    const root = new THREE.Group();
    const spine = new THREE.Object3D();
    spine.name = 'mtp_char_01_Spine';
    const hand = new THREE.Object3D();
    hand.name = 'mtp_char_00';
    root.add(spine, hand);
    const bones = { '1:Spine': new THREE.Vector3(1, 2, 3), '0:RightHand': new THREE.Vector3(-1, 1.5, 0.5) };
    const resolve = (index, bone) => {
        const at = bones[`${index}:${bone}`];
        if (!at) return null;
        const node = new THREE.Object3D();
        node.position.copy(at);
        return node;
    };
    updateMountPoints(root, resolve);
    near(spine.position.y, 2);
    near(hand.position.x, -1);
});

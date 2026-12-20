import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { Group, PerspectiveCamera, MathUtils, Vector3 } from '../vendor/three/build/three.module.js';
import { parseBeatScript } from '../beat-protocol.js';

// Mirror the player's import map for the bokeh pass.
const three = new URL('../vendor/three/build/three.module.js', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(`
    export const resolve = (name, context, next) => name === 'three'
        ? { url: '${three}', shortCircuit: true } : next(name, context);
`));
const { BeatStagingV2 } = await import('../beat-staging-v2.js');

function stage(ids, scene3d) {
    const staging = new BeatStagingV2();
    const stageElement = { dataset: {} };
    const director = { entries: new Map(ids.map(id => [id, {
        present: true,
        view: { show(visible = true) { this.visible = visible; } },
        player: {
            ready: true, model: new Group(), updateFrame() {},
            camera: new PerspectiveCamera(36, 16 / 9, 0.1, 500),
        },
    }])) };
    const scenePool = { currentStage: {}, present() { return true; } };
    return (speakerId, effectiveShot, beat = {}, { focusId = speakerId, interaction = false } = {}) => {
        staging.apply({ look: 'camera', ...beat }, {
            director, scenePool, stageElement, scene3d, speakerId, effectiveShot, focusId, interaction,
        });
        const { host, cameraMeta, assignment, basePose, scale } = staging.motion;
        const subject = assignment.find(item => item.slot.id === cameraMeta.subjectSlot);
        const visible = ids.filter(id => director.entries.get(id).view.visible);
        const headX = assignment.map(({ pose }) =>
            new Vector3(pose.x, pose.y + 1.42 * scale, pose.z).project(host.camera).x);
        assert.ok(ids.every(id => director.entries.get(id).present), 'off-camera actors stay in the formation');
        return {
            shot: stageElement.dataset.shot, preset: stageElement.dataset.cameraPreset,
            subject: subject?.idolId, visible, headX,
            host: ids.find(id => director.entries.get(id).player === host),
            height: 2 * basePose.focusDistance / scale * Math.tan(MathUtils.degToRad(host.camera.fov) / 2),
        };
    };
}

for (const scene3d of [false, true]) {
    const kind = scene3d ? '3D' : '2D';
    test(`${kind} first medium, wide and close have distinct framing even with a fixed single formation`, () => {
        const cut = stage(['fktn'], scene3d);
        const first = cut('fktn', 'medium');
        const close = cut('fktn', 'close');
        const medium = cut('fktn', 'medium', { formation: 'single' });
        const wide = cut('fktn', 'wide');
        assert.equal(first.shot, 'medium');
        assert.deepEqual(medium, first);
        assert.equal(close.shot, 'close');
        assert.equal(wide.shot, 'wide');
        assert.ok(close.height < medium.height && medium.height < wide.height);
    });

    for (const ids of [['fktn', 'amao'], ['fktn', 'amao', 'hrnm']]) {
        test(`${kind} ${ids.length} actors follow the speaker at medium distance and return to wide`, () => {
            const cut = stage(ids, scene3d);
            const first = cut(ids[0], 'medium');
            assert.equal(first.shot, 'medium');
            assert.deepEqual(first.visible, [ids[0]]);
            const second = cut(ids[1], 'medium');
            assert.equal(second.subject, ids[1]);
            assert.equal(second.host, ids[1]);
            assert.ok(Math.abs(second.headX[1]) < 0.01, 'speaker is centered');
            assert.deepEqual(second.visible, [ids[1]]);
            const close = cut(ids[1], 'close');
            assert.equal(close.shot, 'close');
            assert.ok(second.height > close.height);
            assert.deepEqual(cut(ids[1], 'medium'), second);
            const wide = cut(ids[0], 'wide');
            assert.deepEqual(wide.visible, ids);
            assert.equal(wide.shot, 'wide');
            assert.ok(wide.height > second.height);
            assert.deepEqual(cut('', 'medium', {}, { focusId: ids[1] }), second, 'narration follows the scripted focus');
            assert.deepEqual(cut(ids[0], 'medium'), first);
        });
    }
}

test('over-the-shoulder dialogue uses the requested distance, preserving named cameras and reactions', () => {
    const cut = stage(['fktn', 'amao'], true);
    const close = cut('fktn', 'close', { formation: 'duo_face_to_face' });
    const medium = cut('amao', 'medium');
    assert.equal(close.preset, 'ots_on_left_close');
    assert.equal(medium.preset, 'ots_on_right_medium');
    assert.ok(medium.height > close.height);
    assert.equal(cut('amao', 'medium', { stagingCamera: 'ots_on_left_close' }).preset, 'ots_on_right_close');
    assert.equal(cut('amao', 'reaction', { stagingCamera: 'ots_on_left_close' }).subject, 'fktn');
});

test('a named group camera still includes both actors, and keep retains a medium cut', () => {
    const cut = stage(['fktn', 'amao'], false);
    const pair = cut('fktn', 'medium', { stagingCamera: 'dual_medium' });
    assert.deepEqual(pair.visible, ['fktn', 'amao']);
    const medium = cut('amao', 'medium');
    assert.deepEqual(cut('amao', 'keep'), medium);
    const reverse = cut('fktn', 'keep');
    assert.equal(reverse.shot, 'medium');
    assert.deepEqual(reverse.visible, ['fktn']);
    const interaction = cut('fktn', 'medium', { cue: 'pinch' }, { interaction: true });
    assert.deepEqual(interaction.visible, ['fktn', 'amao']);
});

test('staggered 2D shots keep the foreground clear of the speaker and reset the wide lens', () => {
    const cut = stage(['fktn', 'amao'], false);
    const wide = cut('fktn', 'wide', { formation: 'duo_staggered' });
    const medium = cut('amao', 'medium');
    assert.ok(Math.abs(medium.headX[0]) > 0.85);
    assert.ok(Math.abs(medium.headX[1]) < 0.01);
    assert.ok(cut('amao', 'close').height < medium.height);
    assert.deepEqual(cut('fktn', 'wide'), wide);
});

test('all formation variants keep a medium speaker shot distinct from close and wide', () => {
    for (const formation of ['duo_front_back', 'trio_row', 'trio_circle', 'trio_one_vs_two']) {
        const ids = formation === 'duo_front_back' ? ['fktn', 'amao'] : ['fktn', 'amao', 'hrnm'];
        const cut = stage(ids, true);
        for (const id of ids) {
            const wide = cut(id, 'wide', { formation });
            const close = cut(id, 'close');
            const medium = cut(id, 'medium');
            assert.equal(medium.subject, id);
            assert.equal(medium.shot, 'medium');
            assert.ok(close.height < medium.height && medium.height < wide.height, formation);
            if (formation === 'duo_front_back') assert.ok(Math.abs(wide.headX[0] - wide.headX[1]) > 0.1);
        }
    }
});

test('unquoted shot=medium overrides the previous shot without parsing text inside other attributes', () => {
    const { beats } = parseBeatScript([
        '<beat speaker="kotone" shot="close">a</beat>',
        '<beat speaker="kotone" shot=medium>b</beat>',
        '<beat speaker="kotone" id="test shot=wide">c</beat>',
    ].join('\n'));
    assert.deepEqual(beats.map(beat => beat.shot), ['close', 'medium', 'medium']);
});

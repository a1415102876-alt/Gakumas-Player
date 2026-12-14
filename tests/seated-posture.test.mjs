import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    composeSeatedBodyTracks,
    computeActorPosturesBeforeBeat,
    filterUpperBodyTracks,
    isSeatedLowerOrHipsBone,
    isSeatedLowerOrHipsTrack,
    postureActionFromCue,
} from '../seated-posture.js';
import { parseBeatScript, resolveBeatCue } from '../beat-protocol.js';
import { parsePortraitCue, selectPortraitPerformance } from '../portrait-cues.js';
import { beatActorId, beatBackgroundChanged } from '../beat-player-core.js';
import { beatStageHint } from '../beat-chat.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

class FakeTrack {
    constructor(name, times, values) {
        this.name = name;
        this.times = Float32Array.from(times);
        this.values = Float32Array.from(values);
    }
    getValueSize() {
        return Math.round(this.values.length / Math.max(1, this.times.length));
    }
    clone() {
        return new FakeTrack(this.name, this.times, this.values);
    }
}

function loadMotionCatalog() {
    const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'gakumas-motion-map.json'), 'utf8'));
    return (raw.buckets || []).flatMap(bucket =>
        (bucket.families || []).flatMap(family =>
            (family.items || []).map(item => ({
                ...item,
                key: item.stem,
                catalog: {
                    bucket: bucket.id,
                    family: family.id,
                    pairing: item.pairing,
                    character: item.character,
                    phase: item.phase,
                    additive: item.additive,
                    index: item.index,
                    variant: item.variant,
                },
            })),
        ),
    );
}

test('Beat parser resolves sit-001, sit-002, 站起001, 站起002 and Chinese aliases without errors', () => {
    const script = [
        '<beat id="b01" speaker="kotone" cue="sit-001" look="camera" position="center" background="学生会室-午" shot="medium" wait="text">我先坐椅子上休息一下。</beat>',
        '<beat id="b02" speaker="kotone" cue="happy" look="camera" position="center" shot="medium" wait="text">坐着聊天也很舒服呢！</beat>',
        '<beat id="b03" speaker="kotone" cue="站起001" look="camera" position="center" shot="medium" wait="text">好，站起来继续练习吧！</beat>',
        '<beat id="b04" speaker="kotone" cue="sit-002" look="camera" position="center" shot="medium" wait="text">地上好凉快，干脆坐地上吧。</beat>',
        '<beat id="b05" speaker="kotone" cue="站起002" look="camera" position="center" shot="medium" wait="text">拍拍裙子站起来啦。</beat>',
        '<beat id="b06" speaker="kotone" cue="坐椅子" look="camera" position="center" shot="medium" wait="text">再坐回椅子。</beat>',
        '<beat id="b07" speaker="kotone" cue="坐地上" look="camera" position="center" shot="medium" wait="text">又坐地上。</beat>',
    ].join('\n');

    const parsed = parseBeatScript(script);
    assert.equal(parsed.errors.length, 0, `Unexpected errors: ${JSON.stringify(parsed.errors)}`);
    assert.deepEqual(
        parsed.beats.map(b => b.cue),
        ['sit-001', 'happy', 'standup-001', 'sit-002', 'standup-002', 'sit-001', 'sit-002'],
    );
});

test('sit-001/sit-002/standup-001/standup-002 select exact stems in gakumas-motion-map.json', () => {
    const catalog = loadMotionCatalog();
    const cases = [
        ['sit-001', 'mot-all-chr-cmmn-sit-001-in'],
        ['sit-002', 'mot-all-chr-cmmn-sit-002-in'],
        ['standup-001', 'mot-all-chr-cmmn-standup-001-in'],
        ['standup-002', 'mot-all-chr-cmmn-standup-002-in'],
    ];
    for (const [cueName, expectedStem] of cases) {
        const token = resolveBeatCue(cueName);
        const parsedCue = parsePortraitCue(`藤田琴音(${token})`, 'dialogue', 'fktn');
        assert.ok(parsedCue, `Failed to parse cue ${cueName}`);
        assert.equal(postureActionFromCue(parsedCue), cueName);
        const selected = selectPortraitPerformance(parsedCue, catalog, 'fktn', { random: () => 0 });
        assert.equal(selected?.stem, expectedStem, `${cueName} should select ${expectedStem}`);
    }
});

test('composeSeatedBodyTracks locks Hips/Pelvis/legs to final seated frame and keeps upper-body motion', () => {
    const upperActionTracks = [
        new FakeTrack('.bones[Hips].position', [0, 1], [0, 0.9, 0, 0.2, 0.95, 0.1]),
        new FakeTrack('.bones[Hips].quaternion', [0, 1], [0, 0, 0, 1, 0, 0.5, 0, 0.866]),
        new FakeTrack('.bones[LeftUpLeg].quaternion', [0, 1], [0, 0, 0, 1, 0.1, 0, 0, 0.99]),
        new FakeTrack('.bones[Spine1].quaternion', [0, 0.5, 1], [0, 0, 0, 1, 0.1, 0.2, 0, 0.97, 0.2, 0.3, 0, 0.93]),
        new FakeTrack('.bones[Head].quaternion', [0, 1], [0, 0, 0, 1, 0, 0.3, 0, 0.95]),
        new FakeTrack('.bones[RightArm].quaternion', [0, 1], [0, 0, 0, 1, 0.4, 0, 0, 0.91]),
    ];
    const sit001Tracks = [
        new FakeTrack('.bones[Reference].position', [0, 1], [0, 0, 0, 0, 0, 0]),
        new FakeTrack('.bones[Hips].position', [0, 0.5, 1], [0, 0.9, 0, 0, 0.7, -0.05, 0, 0.48, -0.12]),
        new FakeTrack('.bones[Hips].quaternion', [0, 1], [0, 0, 0, 1, 0.05, 0, 0, 0.998]),
        new FakeTrack('.bones[Pelvis].quaternion', [0, 1], [0, 0, 0, 1, 0.08, 0, 0, 0.996]),
        new FakeTrack('.bones[LeftUpLeg].quaternion', [0, 1], [0, 0, 0, 1, -0.7, 0, 0, 0.714]),
        new FakeTrack('.bones[RightUpLeg].quaternion', [0, 1], [0, 0, 0, 1, -0.7, 0, 0, 0.714]),
        new FakeTrack('.bones[Spine1].quaternion', [0, 1], [0, 0, 0, 1, 0.01, 0, 0, 0.999]),
    ];

    const composed = composeSeatedBodyTracks(upperActionTracks, sit001Tracks, 2.0);
    const byName = new Map(composed.map(t => [t.name, t]));

    // Hips position is locked to sit-001's final frame [0, 0.48, -0.12] across [0, 2.0]
    assert.deepEqual(Array.from(byName.get('.bones[Hips].position').times), [0, 2]);
    assert.deepEqual(
        Array.from(byName.get('.bones[Hips].position').values).map(v => Number(v.toFixed(2))),
        [0, 0.48, -0.12, 0, 0.48, -0.12],
    );
    // Hips quaternion, Pelvis, Reference, LeftUpLeg, RightUpLeg are all locked to sit-001 final frame
    assert.deepEqual(
        Array.from(byName.get('.bones[LeftUpLeg].quaternion').values).map(v => Number(v.toFixed(3))),
        [-0.7, 0, 0, 0.714, -0.7, 0, 0, 0.714],
    );
    assert.ok(byName.has('.bones[Pelvis].quaternion'));
    assert.ok(byName.has('.bones[Reference].position'));
    // Upper body tracks come from the target action (3 keyframes on Spine1 preserved)
    assert.equal(byName.get('.bones[Spine1].quaternion').times.length, 3);
    assert.ok(byName.has('.bones[Head].quaternion'));
    assert.ok(byName.has('.bones[RightArm].quaternion'));

    // Idle additive filter strips Hips and legs while keeping upper body
    const filtered = filterUpperBodyTracks(upperActionTracks);
    assert.deepEqual(filtered.map(t => t.name), [
        '.bones[Spine1].quaternion',
        '.bones[Head].quaternion',
        '.bones[RightArm].quaternion',
    ]);
    assert.equal(isSeatedLowerOrHipsBone('Hips'), true);
    assert.equal(isSeatedLowerOrHipsBone('Spine'), false);
    assert.equal(isSeatedLowerOrHipsTrack('.bones[Hips].position'), true);
    assert.equal(isSeatedLowerOrHipsTrack('.bones[Head].quaternion'), false);
});

test('computeActorPosturesBeforeBeat tracks sit/standup/scene-change deterministically', () => {
    const beats = [
        { speaker: 'kotone', cue: 'sit-001', background: '学生会室-午', backgroundExplicit: true },
        { speaker: 'kotone', cue: 'talk', background: '学生会室-午', backgroundExplicit: false },
        { speaker: 'kotone', cue: 'standup-001', background: '学生会室-午', backgroundExplicit: false },
        { speaker: 'kotone', cue: 'sit-002', background: '学生会室-午', backgroundExplicit: false },
        { speaker: 'kotone', cue: 'talk', background: '宿舍门口-夕', backgroundExplicit: true },
    ];
    const opts = { backgroundChanged: beatBackgroundChanged };
    assert.equal(computeActorPosturesBeforeBeat(beats, 0, beatActorId, opts).get('fktn'), undefined);
    assert.equal(computeActorPosturesBeforeBeat(beats, 1, beatActorId, opts).get('fktn'), 'sit-001');
    assert.equal(computeActorPosturesBeforeBeat(beats, 2, beatActorId, opts).get('fktn'), 'sit-001');
    assert.equal(computeActorPosturesBeforeBeat(beats, 3, beatActorId, opts).get('fktn'), undefined);
    assert.equal(computeActorPosturesBeforeBeat(beats, 4, beatActorId, opts).get('fktn'), 'sit-002');
    // After background changes at beat 4, posture resets
    assert.equal(computeActorPosturesBeforeBeat(beats, 5, beatActorId, opts).get('fktn'), undefined);
});

test('Prompt hint and worldbook uid 217 document sit-001/sit-002, eat-001..003, drink-sit and mandatory standup', () => {
    const hint = beatStageHint();
    assert.match(hint, /sit-001/);
    assert.match(hint, /站起001/);
    assert.match(hint, /sit-002/);
    assert.match(hint, /站起002/);
    assert.match(hint, /eat-001/);
    assert.match(hint, /drink-sit/);
    assert.match(hint, /务必起身|必须明确输出对应的起身动作/);

    const wb = JSON.parse(fs.readFileSync(path.join(ROOT, 'worldbook', '初星学园.json'), 'utf8'));
    const content = wb.entries['217'].content;
    assert.match(content, /sit-001/);
    assert.match(content, /站起001/);
    assert.match(content, /sit-002/);
    assert.match(content, /站起002/);
    assert.match(content, /eat-001/);
    assert.match(content, /drink-sit/);
    assert.match(content, /务必起身/);
});

test('eat-001/002/003 and drink-sit (喝东西04) resolve to exact stems and enter chair-seated posture', () => {
    const script = [
        '<beat id="b01" speaker="kotone" cue="吃东西1" look="camera" position="center" background="学生会室-午" shot="medium" wait="text">我先吃一口便当！</beat>',
        '<beat id="b02" speaker="kotone" cue="talk" look="camera" position="center" shot="medium" wait="text">嗯，味道真不错。</beat>',
        '<beat id="b03" speaker="kotone" cue="喝东西04" look="camera" position="center" shot="medium" wait="text">再喝口茶。</beat>',
        '<beat id="b04" speaker="kotone" cue="happy" look="camera" position="center" shot="medium" wait="text">好满足呀！</beat>',
        '<beat id="b05" speaker="kotone" cue="站起001" look="camera" position="center" shot="medium" wait="text">吃饱了，起身去练习吧！</beat>',
        '<beat id="b06" speaker="kotone" cue="吃东西2" look="camera" position="center" shot="medium" wait="text">再尝一个甜点。</beat>',
        '<beat id="b07" speaker="kotone" cue="吃东西3" look="camera" position="center" shot="medium" wait="text">最后一个！</beat>',
    ].join('\n');

    const parsed = parseBeatScript(script);
    assert.equal(parsed.errors.length, 0, `Unexpected errors: ${JSON.stringify(parsed.errors)}`);
    assert.deepEqual(
        parsed.beats.map(b => b.cue),
        ['eat-001', 'talk', 'drink-sit', 'happy', 'standup-001', 'eat-002', 'eat-003'],
    );

    const catalog = loadMotionCatalog();
    const stems = [
        ['eat-001', 'mot-all-chr-cmmn-eat-001-in'],
        ['eat-002', 'mot-all-chr-cmmn-eat-002-in'],
        ['eat-003', 'mot-all-chr-cmmn-eat-003-in'],
        ['drink-sit', 'mot-all-chr-cmmn-nomu-004-in'],
    ];
    for (const [cueName, expectedStem] of stems) {
        const token = resolveBeatCue(cueName);
        const parsedCue = parsePortraitCue(`藤田琴音(${token})`, 'dialogue', 'fktn');
        assert.equal(postureActionFromCue(parsedCue), 'sit-001', `${cueName} should enter sit-001 posture`);
        const selected = selectPortraitPerformance(parsedCue, catalog, 'fktn', { random: () => 0 });
        assert.equal(selected?.stem, expectedStem, `${cueName} should select ${expectedStem}`);
    }

    const opts = { backgroundChanged: beatBackgroundChanged };
    // Before b01 (eat-001): standing
    assert.equal(computeActorPosturesBeforeBeat(parsed.beats, 0, beatActorId, opts).get('fktn'), undefined);
    // After eat-001 (before b02 talk): chair-seated
    assert.equal(computeActorPosturesBeforeBeat(parsed.beats, 1, beatActorId, opts).get('fktn'), 'sit-001');
    // After drink-sit (before b04 happy): still chair-seated
    assert.equal(computeActorPosturesBeforeBeat(parsed.beats, 3, beatActorId, opts).get('fktn'), 'sit-001');
    // After standup-001 (before b06): standing again
    assert.equal(computeActorPosturesBeforeBeat(parsed.beats, 5, beatActorId, opts).get('fktn'), undefined);
    // After eat-002 (before b07): chair-seated again
    assert.equal(computeActorPosturesBeforeBeat(parsed.beats, 6, beatActorId, opts).get('fktn'), 'sit-001');
});

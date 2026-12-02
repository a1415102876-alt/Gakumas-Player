import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createFaceExpressionTrack, createMouthTrack, LiveFaceRig } from '../scsp-live-expression.js';

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} != ${expected}`);
const event = (eventName, startFrame, arg1, arg2) => ({ eventName, startFrame, arg1: String(arg1), arg2: String(arg2) });
const track = events => createFaceExpressionTrack({ events });
function model(names, weights = names.map(() => 0)) {
    const influences = [...weights];
    const dictionary = Object.fromEntries(names.map((name, index) => [name, index]));
    const binding = { child: {}, dictionary, influences };
    return { player: { talkMorphBindings: () => [binding] }, influences };
}

test('eye transitions interpolate from the interrupted value and support arbitrary seeks', () => {
    const t = track([event('CloseEye', 12, 6, 100), event('OpenEye', 15, 6, 100)]);
    near(t.valueAt('eyes', 11), 0);
    near(t.valueAt('eyes', 15), .5);
    near(t.valueAt('eyes', 18), .25);
    near(t.valueAt('eyes', 21), 0);
    near(t.valueAt('eyes', 18), .25);
});

test('same-frame eye commands keep source order and use the event frame rate', () => {
    const t = createFaceExpressionTrack({ events: [
        { ...event('OpenEye', 0, 0, 100), '<FrameRate>k__BackingField': 30 }, event('CloseEye', 0, 0, 10),
    ] });
    assert.equal(t.fps, 30);
    near(t.valueAt('eyes', 0), .1);
});

test('wink fades in, holds, releases and is cleared by OpenEye', () => {
    const t = track([event('WinkRSmile', 10, 40, 8)]);
    near(t.valueAt('winkRightSmile', 14), .5);
    near(t.valueAt('winkRightSmile', 30), 1);
    near(t.valueAt('winkRightSmile', 46), .5);
    near(t.valueAt('winkRightSmile', 50), 0);
    const interrupted = track([event('WinkRSmile', 10, 40, 8), event('OpenEye', 20, 4, 100)]);
    near(interrupted.valueAt('winkRightSmile', 22), .5);
    near(interrupted.valueAt('winkRightSmile', 24), 0);
});

test('an old wink release cannot cancel a subsequent blink', () => {
    const t = track([event('WinkL', 10, 40, 8), event('CloseEye', 30, 4, 100)]);
    near(t.valueAt('eyes', 48), 1);
    near(t.valueAt('winkLeft', 48), 0);
});

test('OpenEye clears closed smiling eyes as well as ordinary closures', () => {
    const t = track([event('CloseEyeSmile', 0, 0, 100), event('OpenEye', 10, 4, 100)]);
    near(t.valueAt('smileEyes', 12), .5);
    near(t.valueAt('smileEyes', 14), 0);
    near(t.valueAt('eyes', 0), 0);
});

test('brow strength is arg1, transition is arg2, and lowering uses a distinct shape', () => {
    const t = track([event('EyebrowAddUp', 0, 30, 0), event('EyebrowAddDown', 10, 60, 8), event('EyebrowSad', 20, 50, 10), event('EyebrowNormal', 40, 100, 10)]);
    near(t.valueAt('browUp', 14), .15);
    near(t.valueAt('browDown', 14), .3);
    near(t.valueAt('browSad', 25), .25);
    for (const key of ['browUp', 'browDown', 'browSad', 'browSerious']) near(t.valueAt(key, 50), 0);
});

test('vowel sampling honors delay, frame rate, interpolation and neutral boundaries', () => {
    const t = createMouthTrack({ frameRate: 30, offsetFrame: 8, datas: [{ a: 0, i: 1, db: -96 }, { a: 1, i: 0, db: -96 }] });
    near(t.sampleAt(7 / 30).i, 0);
    near(t.sampleAt(8 / 30).i, 1);
    near(t.sampleAt(8.5 / 30).a, .5);
    near(t.sampleAt(8.5 / 30).i, .5);
    near(t.sampleAt(9 / 30).a, 1);
    near(t.sampleAt(10 / 30).a, 0);
    near(t.sampleAt(-1).a, 0);
    const shifted = createMouthTrack({ frameRate: 30, offsetFrame: 8, datas: [{ a: 1 }] }, { adjustmentFrames: -8 });
    near(shifted.sampleAt(0).a, 1);
});

test('malformed/empty mouth samples remain finite and clamped', () => {
    const t = createMouthTrack({ datas: [{ a: 5, i: -2, u: 'x' }] });
    assert.deepEqual(t.sampleAt(0), { a: 1, i: 0, u: 0, e: 0, o: 0 });
    assert.deepEqual(createMouthTrack().sampleAt(0), { a: 0, i: 0, u: 0, e: 0, o: 0 });
});

test('Live replaces idle face and mouths without touching unrelated effects; restore is exact', () => {
    const initial = [1, 0, 0, .2, 1, .8, .5, .9];
    const { player, influences } = model(['b_eye.eye_001', 'b_eye.eye_003', 'b_eye.eye_011', 'b_brow.brow_013', 'b_mouth.mouth_016', 'mouth_032', 'mouth_025', 'highlight'], initial);
    const face = new LiveFaceRig(player, {
        expression: track([event('OpenEye', 0, 0, 100), event('EyebrowNormal', 0, 0, 0), event('CloseEyeSmile', 30, 0, 100)]),
        mouth: createMouthTrack({ frameRate: 1, datas: [{ a: .6 }, { i: 1 }] }),
    });
    face.apply(0);
    assert.deepEqual(influences, [0, 0, 0, 0, 0, .6, 0, .9]);
    face.apply(.5);
    near(influences[1], 1);
    near(influences[5], .3);
    near(influences[6], .5);
    // Simulate normal runtime restoring an old talk/idle overlay, then the hook.
    influences[4] = 1;
    face.apply(0);
    assert.deepEqual(influences, [0, 0, 0, 0, 0, .6, 0, .9]);
    face.restore();
    assert.deepEqual(influences, initial);
});

test('wink uses real unilateral eye geometry and never a mouth smile or zero eye101', () => {
    const { player, influences } = model(['eye_004', 'eye_005', 'eye_011', 'eye_012', 'eye_101', 'mouth_002'], [0, 0, 0, 0, 0, .4]);
    const face = new LiveFaceRig(player, { expression: track([event('WinkRSmile', 0, 40, 8), event('WinkL', 60, 40, 8)]) });
    face.apply(20 / 60);
    assert.deepEqual(influences, [0, 0, 1, 0, 0, .4]);
    face.apply(80 / 60);
    assert.deepEqual(influences, [0, 1, 0, 0, 0, .4]);
});

test('mouth-only tracks preserve eyes/brows and independently drive each actor', () => {
    const a = model(['eye_001', 'brow_013', 'mouth_032', 'mouth_025', 'mouth_026'], [.2, .3, 0, 0, 0]);
    const b = model(['eye_001', 'mouth_032', 'mouth_025', 'mouth_026']);
    const rigA = new LiveFaceRig(a.player, { mouth: createMouthTrack({ datas: [{ a: 1 }] }) });
    const rigB = new LiveFaceRig(b.player, { mouth: createMouthTrack({ datas: [{ i: 1 }] }) });
    rigA.apply(0); rigB.apply(0);
    assert.deepEqual(a.influences, [.2, .3, 1, 0, 0]);
    assert.deepEqual(b.influences, [0, 0, 1, 1]);
});

test('overlapping vowels are normalized while I combines two shapes', () => {
    const { player, influences } = model(['mouth_032', 'mouth_025', 'mouth_026']);
    const face = new LiveFaceRig(player, { mouth: createMouthTrack({ datas: [{ a: .8, i: .8, e: .4 }] }) });
    face.apply(0);
    near(influences[0], .4); near(influences[1], .6); near(influences[2], .4);
});

test('pause/seek/replay use absolute time with no accumulated facial state', () => {
    const { player, influences } = model(['eye_001', 'eye_003', 'mouth_032']);
    const face = new LiveFaceRig(player, {
        expression: track([event('CloseEye', 20, 10, 100), event('OpenEye', 60, 10, 100)]),
        mouth: createMouthTrack({ frameRate: 1, datas: [{ a: 0 }, { a: 1 }, { a: 0 }] }),
    });
    const at = time => { face.apply(time); return [...influences]; };
    const paused = at(.5);
    assert.deepEqual(at(.5), paused);
    at(2); at(0);
    assert.deepEqual(at(.5), paused);
    assert.deepEqual(at(3), [0, 0, 0]);
});

test('bundled slots reference original expression and mouth data in unit order', async () => {
    const base = new URL('../output/scsp-live/', import.meta.url);
    const live = JSON.parse(await readFile(new URL('live.json', base), 'utf8'));
    const expected = [
        ['rinze', 12, 'fd1fe72625dc6691676dea283f7d80f584a0b442c40e7e073a7659143eb14012'],
        ['amana', 14, '2383afd2317e01c4687f2d4e91aa1dcc9749d18f2321340f10f7c3be740c6123'],
        ['yuika', 7, 'abfd8e2d2d13ec15e4d3979528f7df3141f2a35790bb2f46c2a9ed322a1fcbf3'],
        ['koito', 22, '14c82dd5f3acc795c8a32e0a74d724f446dbf07a7323fd5b5e9aefc1cd055ab1'],
    ];
    const samples = [];
    for (const [index, slot] of live.slots.entries()) {
        const [name, id, hash] = expected[index];
        assert.deepEqual(slot.sourceCharacter, { id, name });
        const expression = JSON.parse(await readFile(new URL(slot.expression, base), 'utf8'));
        assert.ok(createFaceExpressionTrack(expression).events.length > 100);
        const bytes = await readFile(new URL(slot.mouth, base));
        assert.equal(createHash('sha256').update(bytes).digest('hex'), hash);
        const mouth = createMouthTrack(JSON.parse(bytes));
        assert.equal(mouth.length, 8765);
        assert.equal(mouth.offset, 8);
        samples.push(mouth.sampleAt(20));
    }
    assert.notDeepEqual(samples[0], samples[1]);
});

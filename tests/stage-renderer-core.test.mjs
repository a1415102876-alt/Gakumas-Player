import test from 'node:test';
import assert from 'node:assert/strict';
import { FLAT_PLATE_POST, flatPlatePostSettings, rendererLogicalSize, resetRendererCanvasViewport, shouldAccumulateStageLayers } from '../stage-renderer-core.js';

function makeRenderer(pixelRatio = 1) {
    const calls = [];
    return {
        calls,
        getPixelRatio: () => pixelRatio,
        setViewport: (...args) => calls.push(['viewport', ...args]),
        setScissor: (...args) => calls.push(['scissor', ...args]),
        setScissorTest: value => calls.push(['scissorTest', value]),
    };
}

test('renderer viewport reset restores the whole logical canvas and disables stale scissor', () => {
    const renderer = makeRenderer(2);
    const canvas = { clientWidth: 1280, clientHeight: 720, width: 2560, height: 1440 };

    resetRendererCanvasViewport(renderer, canvas);

    assert.deepEqual(renderer.calls, [
        ['viewport', 0, 0, 1280, 720],
        ['scissor', 0, 0, 1280, 720],
        ['scissorTest', false],
    ]);
});

test('renderer viewport reset derives logical dimensions from the drawing buffer when CSS size is unavailable', () => {
    const renderer = makeRenderer(2);
    const canvas = { clientWidth: 0, clientHeight: 0, width: 1920, height: 1080 };

    resetRendererCanvasViewport(renderer, canvas);

    assert.deepEqual(renderer.calls, [
        ['viewport', 0, 0, 960, 540],
        ['scissor', 0, 0, 960, 540],
        ['scissorTest', false],
    ]);
});

test('renderer viewport reset follows the active output buffer instead of the smaller CSS preview', () => {
    const renderer = makeRenderer(1);
    renderer.gkOutputSize = { width: 2400, height: 1171 };
    const canvas = { clientWidth: 1920, clientHeight: 937, width: 2400, height: 1171 };

    resetRendererCanvasViewport(renderer, canvas);

    assert.deepEqual(renderer.calls, [
        ['viewport', 0, 0, 2400, 1171],
        ['scissor', 0, 0, 2400, 1171],
        ['scissorTest', false],
    ]);
});

test('shared renderer export size overrides its smaller CSS preview and falls back when inactive', () => {
    const canvas = { clientWidth: 1280, clientHeight: 720, parentElement: { clientWidth: 1000, clientHeight: 700 } };
    assert.deepEqual(rendererLogicalSize(canvas, { width: 1920, height: 1080 }), { width: 1920, height: 1080 });
    assert.deepEqual(rendererLogicalSize(canvas), { width: 1280, height: 720 });
});

test('2D plate frames accumulate only through a ready plate pass, with or without actors', () => {
    assert.equal(shouldAccumulateStageLayers({ hasFlatPlate: true, plateReady: true }), true);
    assert.equal(shouldAccumulateStageLayers({ hasFlatPlate: true, plateReady: false }), false);
    // 3D scene compatibility does not decide a plate frame.
    assert.equal(shouldAccumulateStageLayers({ hasFlatPlate: true, compatible: true }), false);
});

test('2D plate post profile matches the shape of a scene post and leaves grading to LookPass', () => {
    const settings = flatPlatePostSettings();
    assert.equal(settings.grading, null);
    assert.equal(settings.sceneId, null);
    for (const name of ['bloom', 'diffusion', 'chromatic']) assert.equal(settings[name].enabled, true, name);
    for (const name of ['paraffin', 'vignette', 'starStreak']) assert.equal(settings[name].enabled, false, name);
    assert.equal(settings.diffusion.blend, 0.52);
    assert.equal(settings.bloom.threshold, 0.95);
    // Each call returns a copy the post pass may keep.
    settings.bloom.intensity = 9;
    assert.equal(flatPlatePostSettings().bloom.intensity, 2);
    assert.ok(Object.isFrozen(FLAT_PLATE_POST.bloom));
});

test('3D/background accumulation remains available when no 2D plate is present', () => {
    assert.equal(shouldAccumulateStageLayers({ hasFlatPlate: false, compatible: true }), true);
    assert.equal(shouldAccumulateStageLayers({ hasFlatPlate: false, compatible: false }), false);
});

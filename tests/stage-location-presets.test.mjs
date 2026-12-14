import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBeatScript } from '../beat-protocol.js';
import { preferredSceneFamily, resolveBeatBackgroundAsset } from '../beat-background-assets.js';
import { beatStageHint } from '../beat-chat.js';
import { BEAT_BACKGROUND_NAMES } from '../beat-backgrounds.js';
import {
    locationSpotChoices,
    locationSpotPrompt,
    locationSpots,
    matchLocationSpot,
    resolveLocationAnchor,
    sceneFamily,
    spotLabel,
} from '../stage-location-presets.js';
import { STAGE_LOCATION_PRESET_RECORDS } from '../stage-location-presets-data.js';

const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

test('scene names normalise to a map family and spot labels drop the location', () => {
    assert.equal(sceneFamily('3d-adv-councilroom-00-00-noon'), 'env_3d_adv_councilroom-00-00');
    assert.equal(sceneFamily('env_3d_adv_councilroom-00-00-evening'), 'env_3d_adv_councilroom-00-00');
    assert.equal(sceneFamily('env_2d_adv_school-councilroom-00-noon.png'), '');
    assert.equal(spotLabel('学生会室——窗前'), '窗前');
    assert.equal(spotLabel('河岸'), '河岸');
});

test('a map with one preset uses it as the default anchor, converted to the playing layout', () => {
    const record = STAGE_LOCATION_PRESET_RECORDS.find(entry => entry.name === '河岸');
    // Same root as the preset: the stored stage anchor.
    const same = resolveLocationAnchor('env_3d_adv_riverbed-00-00-evening', '', record.root);
    assert.equal(same.converted, false);
    assert.deepEqual(same.anchor, record.anchor.stage);
    assert.equal(same.choices, 1);
    // Another layout: the same glTF point, expressed in that layout's stage frame.
    const root = { position: [3, 0, -2], rotationY: 0.4, scale: 12.5 };
    const moved = resolveLocationAnchor('env_3d_adv_riverbed-00-00-noon', '', root);
    assert.equal(moved.converted, true);
    const [sx, , sz] = record.anchor.scene.position;
    const c = Math.cos(root.rotationY);
    const s = Math.sin(root.rotationY);
    assert.ok(near(moved.anchor.x, (sx * c + sz * s) + root.position[0] / root.scale));
    assert.ok(near(moved.anchor.z, (-sx * s + sz * c) + root.position[2] / root.scale));
    // A map without presets keeps the layout station.
    assert.equal(resolveLocationAnchor('env_3d_adv_rooftop-00-00-noon', '', root), null);
});

test('a map with several presets lets the script pick a spot, first one by default', () => {
    const scene = 'env_3d_adv_councilroom-00-00-noon';
    assert.deepEqual(locationSpots(scene).map(entry => entry.spot), ['门口', '窗前']);
    assert.equal(resolveLocationAnchor(scene, '', null).spot, '门口');
    assert.equal(resolveLocationAnchor(scene, '窗前', null).spot, '窗前');
    assert.equal(resolveLocationAnchor(scene, '天花板', null).spot, '门口');
    assert.equal(matchLocationSpot(scene, '学生会室——窗前')?.spot, '窗前');
    assert.equal(matchLocationSpot(scene, '学生会室-窗前')?.spot, '窗前');
    // A layout variant without presets of its own borrows the other variant's spots.
    assert.deepEqual(locationSpots('env_3d_adv_hallexterior-00-00-noon').map(entry => entry.spot), ['走廊', '入口']);
    assert.deepEqual(locationSpots('env_3d_adv_classroom-00-01-noon').map(entry => entry.spot), ['窗边', '门前']);
});

test('the AI is told the spots of every multi-spot location by its routing name', () => {
    const labels = Object.fromEntries(locationSpotChoices().map(group => [group.label, group.spots]));
    assert.deepEqual(labels['学生会室'], ['门口', '窗前']);
    assert.deepEqual(labels['礼堂外'], ['走廊', '入口']);
    assert.equal(labels['河岸'], undefined, 'single-spot locations are not listed');
    const line = locationSpotPrompt();
    assert.match(line, /^- spot/);
    assert.match(line, /学生会室（门口、窗前）/);
    assert.ok(beatStageHint().includes(line));
});

test('Beat spot follows the scene and resets on another map', () => {
    const { beats, errors } = parseBeatScript([
        '<beat speaker="kotone" cue="talk" background="学生会室-午" spot="窗前">一。</beat>',
        '<beat speaker="kotone" cue="talk">二。</beat>',
        '<beat speaker="kotone" cue="talk" background="学生会室-夕">三。</beat>',
        '<beat speaker="kotone" cue="talk" spot="烟囱">四。</beat>',
        '<beat speaker="kotone" cue="talk" background="河岸-午">五。</beat>',
        '<beat speaker="kotone" cue="talk" background="学生会室-午">六。</beat>',
    ].join('\n'), { backgrounds: BEAT_BACKGROUND_NAMES });
    assert.deepEqual(beats.map(beat => beat.spot || ''),['窗前', '窗前', '窗前', '窗前', '', '']);
    assert.ok(errors.some(error => error.code === 'unknown-spot'));
    assert.match(beats[0].background, /^env_3d_adv_councilroom-00-00-noon/);
});

test('a 2D location with the same place in 3D plays the 3D scene when that time exists', () => {
    assert.equal(preferredSceneFamily('env_2d_adv_school-councilroom-00'), 'env_3d_adv_councilroom-00-00');
    const council = resolveBeatBackgroundAsset('学生会室-夕');
    assert.equal(council.kind, '3d');
    assert.equal(council.name, 'env_3d_adv_councilroom-00-00-evening');
    // The requested time wins even when the 2D set lacks it.
    assert.equal(resolveBeatBackgroundAsset('制作人课室-夜').name, 'env_3d_adv_classroom-00-00-night');
    // No 3D evening for the dorm gate: keep the 2D evening plate.
    assert.equal(resolveBeatBackgroundAsset('宿舍门口-夕').kind, '2d');
    assert.equal(resolveBeatBackgroundAsset('宿舍门口-夜').name, 'env_3d_adv_dormterrace-00-00-night');
    // Context permission is checked on the 2D name the AI wrote.
    assert.equal(resolveBeatBackgroundAsset('学生会室-夕', { context: 'communication.campus' }).kind, '3d');
    // Explicit 2D files and opt-out stay 2D; places without 3D stay 2D.
    assert.equal(resolveBeatBackgroundAsset('env_2d_adv_school-councilroom-00-evening.png').kind, '2d');
    assert.equal(resolveBeatBackgroundAsset('学生会室-夕', { prefer3d: false }).kind, '2d');
    assert.equal(resolveBeatBackgroundAsset('食堂-午').kind, '2d');
});

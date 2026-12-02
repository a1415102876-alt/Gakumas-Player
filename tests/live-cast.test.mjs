import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_LIVE_CAST, parseLiveCast, parseLiveCostumes, isValidLiveCast, isValidLiveCostumes, buildLiveCastUrl } from '../live-cast.js';

const allowed = ['fktn', 'hski', 'ttmr', 'kllj', 'hkne'];

test('cast parsing keeps supported unique choices and falls back for an empty selection', () => {
    assert.deepEqual(parseLiveCast('hkne,ttmr,hkne,missing', allowed), ['hkne', 'ttmr']);
    assert.deepEqual(parseLiveCast('', allowed), [...DEFAULT_LIVE_CAST.filter(id => allowed.includes(id))]);
    assert.deepEqual(parseLiveCast('missing', allowed), [...DEFAULT_LIVE_CAST.filter(id => allowed.includes(id))]);
});

test('a three-slot manifest caps the default cast and the URL override at three', () => {
    assert.deepEqual(parseLiveCast('', allowed, undefined, 3), ['fktn', 'hski', 'ttmr']);
    assert.deepEqual(parseLiveCast('missing,hkne,ttmr,hski,kllj', allowed, undefined, 3), ['hkne', 'ttmr', 'hski']);
    assert.deepEqual(parseLiveCast('hkne,ttmr', allowed, undefined, 3), ['hkne', 'ttmr']);
});

test('an eight-position Live gets eight idols: the default cast, then the others in order', () => {
    const many = ['fktn', 'hski', 'hume', 'hrnm', 'ssmk', 'kllj', 'jsna', 'hmsz', 'atbm', 'ttmr'];
    assert.deepEqual(parseLiveCast('', many, undefined, 8), ['fktn', 'hski', 'ttmr', 'kllj', 'hume', 'hrnm', 'ssmk', 'jsna']);
    assert.deepEqual(parseLiveCast('atbm,hmsz,jsna,ssmk,hrnm,hume,kllj,ttmr,hski', many, undefined, 8),
        ['atbm', 'hmsz', 'jsna', 'ssmk', 'hrnm', 'hume', 'kllj', 'ttmr']);
    // fewer idols than positions: every idol once
    assert.deepEqual(parseLiveCast('', allowed, undefined, 8), ['fktn', 'hski', 'ttmr', 'kllj', 'hkne']);
});

test('cast validation rejects duplicates, unsupported idols, and more actors than positions', () => {
    assert.equal(isValidLiveCast(['fktn', 'hkne'], allowed), true);
    assert.equal(isValidLiveCast(['fktn', 'fktn'], allowed), false);
    assert.equal(isValidLiveCast(['missing'], allowed), false);
    assert.equal(isValidLiveCast(['fktn', 'hski', 'ttmr', 'kllj', 'hkne'], allowed), true);
    assert.equal(isValidLiveCast(['fktn', 'hski', 'ttmr', 'kllj', 'hkne'], allowed, 4), false);
});

test('Agitato outfit choices are limited to its three supported idols', () => {
    const cast = ['hski', 'hume', 'kllj', 'ttmr'];
    assert.deepEqual(parseLiveCostumes('Agitato,Agitato,Agitato,Agitato', cast), ['Agitato', 'Agitato', 'Agitato', 'Default']);
    assert.deepEqual(parseLiveCostumes('Agitato,invalid', ['hski', 'ttmr']), ['Agitato', 'Default']);
    assert.equal(isValidLiveCostumes(cast, ['Agitato', 'Default', 'Agitato', 'Default']), true);
    assert.equal(isValidLiveCostumes(cast, ['Agitato', 'Agitato', 'Agitato', 'Agitato']), false);
});

test('cast URL preserves data and quality while carrying the current playhead', () => {
    const url = buildLiveCastUrl('http://127.0.0.1:4173/live-player.html?data=./output/scsp-live/&quality=high#preview', ['hkne', 'ttmr'], 22.587, ['Onsen', 'Default']);
    assert.equal(url.searchParams.get('data'), './output/scsp-live/');
    assert.equal(url.searchParams.get('quality'), 'high');
    assert.equal(url.searchParams.get('cast'), 'hkne,ttmr');
    assert.equal(url.searchParams.get('costumes'), 'Onsen,Default');
    assert.equal(url.searchParams.get('t'), '22.59');
    assert.equal(url.hash, '#preview');
});

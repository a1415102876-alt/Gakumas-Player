import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { exportedOutfits, mergeOutfitManifest, outfitGroup } from '../outfit-library.js';
import { idolCostumeVariant, resolveBeatCostume } from '../beat-costumes.js';
import { liveCostumeOptions, parseLiveCostumes, isValidLiveCostumes } from '../live-cast.js';
import { secondaryMotionProfileForModel } from '../secondary-motion-profile.js';

const hash = char => char.repeat(64);
const config = {
    localBase: 'library/file',
    packs: { 'idols/hski': { r2Prefix: 'idols/hski' } },
    idols: [{ id: 'hski', pack: 'idols/hski', model: 'hski.glb', costumes: { Agitato: { pack: 'idols/hski-agitato', model: 'a.glb' } } }],
};
const manifest = { assets: {}, status: { packs: {} }, profiles: [] };
const outfits = {
    r2Prefix: 'outfits',
    outfits: [
        { key: 'hski-cstm-0002', idol: 'hski', name: '初声', glb: [10, hash('a')], tex: [['t_chr_hski-cstm-0002_bdy_sdw.png', 5, hash('b')]],
          profile: ['secondary-motion-profiles/bundle-derived/hski-cstm-0002.json', 7, hash('c'), 'hski-cstm-0002'] },
        { key: 'fktn-casl-0000', idol: 'fktn', name: 'not in library', glb: [1, hash('d')], tex: [], profile: ['p.json', 1, hash('e'), 'x'] },
        { key: 'ttmr-cstm-0001', idol: 'hski', name: 'wrong idol', glb: [1, hash('f')], tex: [], profile: ['q.json', 1, hash('0'), 'y'] },
    ],
};

test('exported costumes become packs, verified assets, hash profiles and idol variants', () => {
    const merged = mergeOutfitManifest(config, manifest, outfits);
    const idol = merged.config.idols[0];
    assert.equal(merged.config.packs['outfits/hski-cstm-0002'].r2Prefix, 'outfits/hski-cstm-0002');
    assert.deepEqual(merged.manifest.status.packs['outfits/hski-cstm-0002'].files,
        ['hski-cstm-0002.glb', 'Texture2D/t_chr_hski-cstm-0002_bdy_sdw.png']);
    assert.deepEqual(merged.manifest.assets['outfits/hski-cstm-0002/hski-cstm-0002.glb'],
        { size: 10, hash: hash('a'), type: 'model/gltf-binary', local: 'library/file/outfits/hski-cstm-0002/hski-cstm-0002.glb' });
    assert.equal(merged.manifest.assets['secondary-motion-profiles/bundle-derived/hski-cstm-0002.json'].hash, hash('c'));
    assert.equal(secondaryMotionProfileForModel(merged.manifest.profiles, 'whatever', hash('a')).profileId, 'hski-cstm-0002');
    assert.deepEqual(exportedOutfits(idol), [{ key: 'hski-cstm-0002', name: '初声', group: 'cstm' }]);
    // Unknown idols and keys that belong to another idol are ignored; inputs stay untouched.
    assert.equal(merged.config.idols.length, 1);
    assert.equal(idol.costumes['ttmr-cstm-0001'], undefined);
    assert.equal(config.idols[0].costumes['hski-cstm-0002'], undefined);
    assert.deepEqual(manifest.assets, {});
});

test('a Beat costume ID resolves to the merged variant only for its own idol', () => {
    const merged = mergeOutfitManifest(config, manifest, outfits);
    const idol = merged.config.idols[0];
    assert.equal(resolveBeatCostume('HSKI-CSTM-0002', 'hski'), 'hski-cstm-0002');
    assert.equal(resolveBeatCostume('hski-cstm-0002', 'ttmr'), '');
    const variant = idolCostumeVariant(idol, 'hski-cstm-0002');
    assert.equal(variant.pack, 'outfits/hski-cstm-0002');
    assert.equal(variant.model, 'hski-cstm-0002.glb');
    assert.equal(variant.id, 'hski');
    assert.equal(idolCostumeVariant(idol, 'hski-cstm-9999'), null);
    assert.equal(mergeOutfitManifest(config, manifest, null).config, config);
});

test('Live costume choices add exported IDs after the built-in variants', () => {
    const keys = { hski: ['hski-cstm-0002', 'Agitato'], ttmr: ['ttmr-casl-0000'] };
    const optionsFor = id => liveCostumeOptions(id, keys[id] || []);
    assert.deepEqual(optionsFor('hski'), ['Default', 'Agitato', 'hski-cstm-0002']);
    assert.deepEqual(parseLiveCostumes('hski-cstm-0002,hski-cstm-0002', ['hski', 'ttmr'], optionsFor), ['hski-cstm-0002', 'Default']);
    assert.equal(isValidLiveCostumes(['hski', 'ttmr'], ['hski-cstm-0002', 'ttmr-casl-0000'], optionsFor), true);
    assert.equal(isValidLiveCostumes(['hski', 'ttmr'], ['ttmr-casl-0000', 'Default'], optionsFor), false);
    assert.equal(outfitGroup('hume-othr-0000'), '');
});

test('the published outfit manifest only names costumes of library idols', () => {
    const library = JSON.parse(readFileSync(new URL('../library.json', import.meta.url), 'utf8'));
    const published = JSON.parse(readFileSync(new URL('../outfit-manifest.json', import.meta.url), 'utf8'));
    const ids = new Set(library.idols.map(idol => idol.id));
    const usable = published.outfits.filter(outfit => ids.has(outfit.idol));
    assert.ok(usable.length > 500);
    for (const outfit of usable) {
        assert.match(outfit.glb[1], /^[a-f0-9]{64}$/);
        assert.ok(outfit.profile[0].startsWith('secondary-motion-profiles/'));
        assert.ok(outfit.tex.every(([name, size, sha]) => /\.png$/i.test(name) && size > 0 && /^[a-f0-9]{64}$/.test(sha)));
    }
});

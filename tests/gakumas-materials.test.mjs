import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { materialSpecularScale, selectMaterialTextures, textureDescriptor, textureUsesColorSpace } from '../gakumas-materials.js';

const shaderPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'gakumas-shader.js');
const shaderSource = fs.readFileSync(shaderPath, 'utf8');

test('Agitato specular reduction is limited to Lilia clothing materials', () => {
    assert.equal(materialSpecularScale('kllj-cstm-0179', 'body'), 0.45);
    assert.equal(materialSpecularScale('kllj-cstm-0179', 'bodyAccessory'), 0.45);
    assert.equal(materialSpecularScale('kllj-cstm-0179', 'hair'), 1);
    assert.equal(materialSpecularScale('hski-cstm-0179', 'body'), 1);
    assert.equal(materialSpecularScale('hume-cstm-0181', 'body'), 1);
});

test('actor shader applies the per-material scale to direct and environment specular', () => {
    assert.match(shaderSource, /uniform float gkMaterialSpecularScale;/);
    assert.match(shaderSource, /gkSpecMask \*= gkMaterialSpecularScale;/);
});

test('actor def RGB is decoded on upload and the anisotropic data stays linear', () => {
    assert.equal(textureUsesColorSpace('def'), true);
    assert.equal(textureUsesColorSpace('anisotropic'), false);
});

test('world lighting compares both face normals with the key in scene space', () => {
    assert.match(shaderSource, /gkReflScene = normalize\(mat3\(gkWorldToScene\) \* gkReflWS\)/);
    assert.match(shaderSource, /gkNdlRefl = gkMainLightWorld > 0\.5 \? dot\(gkReflScene, gkLight\) : dot\(gkReflMat, gkLight\)/);
});

test('a missing ramp still shades materials with a shade map', () => {
    assert.match(shaderSource, /if \(gkHasRamp > 0\.5\) \{\s*gkRamp = texture2D\(gkRampMap,[^}]*\} else \{[^}]*smoothstep\([^)]*gkLighting\)[^}]*gkRamp = vec4\(/);
});

const textureEntries = names => names.map(name => ({ ...textureDescriptor(name), name }));
const faceMaterial = col => ({ name: 'm_fce', map: { userData: { sourceName: col } } });

test('a costume face takes def, layer and ramp from the base face it depends on', () => {
    // ssmk-cstm-0043: own col/sdw; the game binds ssmk-base-0000 def/lyr/rmp.
    const ssmk = selectMaterialTextures(faceMaterial('t_chr_ssmk-cstm-0043_fce_col'), textureEntries([
        't_chr_ssmk-cstm-0043_fce_sdw.png', 't_chr_ssmk-base-0000_fce_sdw.png', 't_chr_ssmk-base-0000_fce_def.png',
        't_chr_ssmk-base-0000_fce_lyr.png', 't_chr_ssmk-base-0000_rmp.png',
    ]));
    assert.equal(ssmk.bindings.shade.name, 't_chr_ssmk-cstm-0043_fce_sdw.png');
    assert.equal(ssmk.bindings.def.name, 't_chr_ssmk-base-0000_fce_def.png');
    assert.equal(ssmk.bindings.layer.name, 't_chr_ssmk-base-0000_fce_lyr.png');
    assert.equal(ssmk.bindings.ramp.name, 't_chr_ssmk-base-0000_rmp.png');
    // hrnm-cstm-0043: def and ramp from base-0001, the layer from base-0000.
    const hrnm = selectMaterialTextures(faceMaterial('t_chr_hrnm-cstm-0043_fce_col'), textureEntries([
        't_chr_hrnm-cstm-0043_fce_sdw.png', 't_chr_hrnm-base-0001_fce_def.png', 't_chr_hrnm-base-0000_fce_lyr.png',
        't_chr_hrnm-base-0000_rmp.png', 't_chr_hrnm-base-0001_rmp.png',
    ]));
    assert.equal(hrnm.bindings.def.name, 't_chr_hrnm-base-0001_fce_def.png');
    assert.equal(hrnm.bindings.ramp.name, 't_chr_hrnm-base-0001_rmp.png');
    assert.equal(hrnm.bindings.layer.name, 't_chr_hrnm-base-0000_fce_lyr.png');
});

test('a base face and a costume body keep exact-stem bindings only', () => {
    const entries = textureEntries(['t_chr_ssmk-base-0000_fce_def.png', 't_chr_ssmk-base-0001_fce_def.png', 't_chr_ssmk-cstm-0043_bdy_sdw.png']);
    const base = selectMaterialTextures(faceMaterial('t_chr_ssmk-base-0001_fce_col'), entries);
    assert.equal(base.bindings.def.name, 't_chr_ssmk-base-0001_fce_def.png');
    const body = selectMaterialTextures({ name: 'm_bdy', map: { userData: { sourceName: 't_chr_ssmk-cstm-0043_bdy_col' } } }, entries);
    assert.equal(body.bindings.def, undefined);
});

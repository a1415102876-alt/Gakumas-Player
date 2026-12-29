import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/build/three.module.js';
import { actorStencilState, classifyActorPass, configureEyeLayer, shouldReceiveCharacterShadow } from '../gakumas-passes.js';
import { injectActorShader } from '../gakumas-shader.js';
import { FacialEffectsStage } from '../facial-effects-stage.js';

test('eye glints have their own pass and are limited to the same stencil area as the iris', () => {
    assert.equal(classifyActorPass('m_eye'), 'eye');
    for (const [name, texture] of [['m_ehl'], ['M_EHL [GLB]'], ['material', 't_chr_ttmr-base-0000_ehl_col.png']]) {
        const pass = classifyActorPass(name, texture);
        assert.equal(pass, 'eyeHighlight');
        assert.equal(shouldReceiveCharacterShadow(pass), false);
        assert.deepEqual(actorStencilState(name, pass), actorStencilState('m_eye', 'eye'));
    }
    assert.equal(classifyActorPass('m_hir+'), 'hairHighlight');
});

test('GLB adds highlight RGB after iris while preserving target alpha and PMX group ordering', () => {
    const eye = new THREE.Mesh();
    const glint = new THREE.Mesh();
    configureEyeLayer(eye, eye.material, 'eye');
    configureEyeLayer(glint, glint.material, 'eyeHighlight');
    assert.ok(glint.renderOrder > eye.renderOrder);
    assert.equal(eye.material.blending, THREE.NormalBlending);
    const m = glint.material;
    assert.equal(m.blending, THREE.CustomBlending);
    assert.equal(m.blendEquation, THREE.AddEquation);
    assert.deepEqual([m.blendSrc, m.blendDst], [THREE.OneFactor, THREE.OneFactor]);
    assert.deepEqual([m.blendSrcAlpha, m.blendDstAlpha], [THREE.ZeroFactor, THREE.OneFactor]);
    assert.equal(m.alphaTest, 0);
    assert.equal(m.depthWrite, false);
    assert.equal(m.transparent, true);
    const pmx = { material: [eye.material, m], renderOrder: 4 };
    configureEyeLayer(pmx, m, 'eyeHighlight');
    assert.equal(pmx.renderOrder, 4);
});

test('no-highlight expression disables the additive contribution and restores the previous opacity', () => {
    const material = new THREE.MeshStandardMaterial({ name: 'm_ehl', opacity: 0.75 });
    configureEyeLayer({ material }, material, 'eyeHighlight');
    const stage = new FacialEffectsStage();
    stage.materialEntries = [{ material }];
    stage.state.noHighlight = true;
    stage.applyEyeMaterials();
    assert.equal(material.opacity, 0);
    stage.state.noHighlight = false;
    stage.applyEyeMaterials();
    assert.equal(material.opacity, 0.75);
    assert.equal(material.blending, THREE.CustomBlending);
});

test('injected highlight shader uses the captured HDR multiplier, scene tint and expression opacity', () => {
    const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
    injectActorShader(shader, {});
    const glsl = shader.fragmentShader;
    assert.match(glsl, /#ifdef GK_EYE_HIGHLIGHT\s+if \(opacity <= 0\.0\) discard;/);
    assert.match(glsl, /gkAlbedo = diffuseColor\.rgb \* 2\.99607849 \* gkEyeHighlightColor \* opacity;/);
    assert.match(glsl, /#ifdef GK_EYE_HIGHLIGHT\s+(?:\/\/.*\n\s*)*gkEnvBrdf = vec3\(0\.0\)/);
    assert.match(glsl, /#ifndef GK_EYE_HIGHLIGHT[^#]*directDiffuse \+= gkRimLit[^#]*#endif/);
    assert.doesNotMatch(glsl, /gkEyeHighlightMask/);
});

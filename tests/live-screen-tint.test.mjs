import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveScreenTint } from '../live-screen-tint.js';

test('paraffin keeps reversed edges and the rotation as cos/sin (game composite pass)', () => {
    const tint = new LiveScreenTint();
    tint.set({ paraffin: { enable: 1, color: [0.91, 1, 0.98, 1], rotate: -135, edge0: 1.75, edge1: 0 } });
    const u = tint.paraffinUniforms;
    assert.ok(tint.paraffinOn);
    // edge0 > edge1 is a valid HLSL smoothstep (brightest at the anchor), not clamped into a hard step
    assert.deepEqual([u.gkEdges.value.x, u.gkEdges.value.y], [1.75, 0]);
    assert.ok(Math.abs(u.gkRotation.value.x + Math.SQRT1_2) < 1e-9 && Math.abs(u.gkRotation.value.y + Math.SQRT1_2) < 1e-9);
    // additive, like the game's composite (rgb += color * amount)
    assert.equal(tint.paraffin.material.blendDst, tint.paraffin.material.blendSrc);
    tint.set({ paraffin: { enable: 0, color: [1, 1, 1, 1] } });
    assert.ok(!tint.paraffinOn);
});

test('glitch uses KinoGlitch\'s mapping, matching the captured composite constants', () => {
    const tint = new LiveScreenTint();
    tint.setGlitch({ enable: 1, scanLineJitter: 0.5, verticalJump: 0, horizontalShake: -0.25, colorDrift: 0.25 }, 10);
    const u = tint.glitchUniforms;
    assert.ok(tint.glitchOn);
    // cb0[135].yz = (0.00825, 0.4), cb0[136].z = -0.05, cb0[137].x = 0.01 in アイノウ cap2
    assert.ok(Math.abs(u.gkJitter.value.x - 0.00825) < 1e-9 && Math.abs(u.gkJitter.value.y - 0.4) < 1e-9);
    assert.ok(Math.abs(u.gkShake.value + 0.05) < 1e-9);
    assert.ok(Math.abs(u.gkDrift.value.x - 0.01) < 1e-9);
    assert.ok(Math.abs(u.gkTimeX.value - 0.5) < 1e-9);
    tint.setGlitch({ enable: 0, scanLineJitter: 0.5 }, 10);
    assert.ok(!tint.glitchOn);
    tint.setGlitch({ enable: 1, scanLineJitter: 0, verticalJump: 0, horizontalShake: 0, colorDrift: 0 }, 10);
    assert.ok(!tint.glitchOn, 'enabled but all zero: nothing to draw');
});

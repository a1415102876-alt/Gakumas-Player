import test from 'node:test';
import assert from 'node:assert/strict';
import { actorStencilState } from '../gakumas-passes.js';

// Eyes draw without a depth test where the face's eye area left stencil 68.
const eye = actorStencilState('m_eye', 'eye');
const eyeArea = actorStencilState('m_ebs', 'faceDetail');
const passes = (state, stencil) => {
    const masked = value => value & state.readMask;
    const funcs = { AlwaysStencilFunc: () => true, EqualStencilFunc: () => masked(state.ref) === masked(stencil) };
    return funcs[state.func](stencil);
};
const write = (state, stencil, depthPass) => {
    if (!state.write) return stencil;
    const op = depthPass ? state.zPass : state.zFail;
    if (op !== 'ReplaceStencilOp') return stencil;
    return (stencil & ~state.writeMask) | (state.ref & state.writeMask);
};

test('a hand drawn after the face hides the eyes behind it', () => {
    let stencil = write(eyeArea, 0, true);
    assert.equal(stencil, 68);
    assert.ok(passes(eye, stencil), 'eyes draw on the bare eye area');
    for (const pass of ['body', 'clothing', 'bodyAccessory']) {
        const covered = write(actorStencilState('m_bdy', pass), stencil, true);
        assert.ok(!passes(eye, covered), `${pass} in front clears the eye area`);
        const behind = write(actorStencilState('m_bdy', pass), stencil, false);
        assert.ok(passes(eye, behind), `${pass} behind the face leaves it`);
    }
});

test('hair and highlights keep their stencil rules', () => {
    assert.equal(actorStencilState('m_hir', 'hair').writeMask, 96);
    assert.equal(actorStencilState('m_hir+', 'hairHighlight').write, false);
    assert.equal(actorStencilState('m_mouth', 'internal').write, false);
});

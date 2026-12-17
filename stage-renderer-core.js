// Restore the default framebuffer's full CSS-pixel viewport after a renderer
// pass has used a smaller intermediate target or scissor rectangle.
export function resetRendererCanvasViewport(renderer, canvas) {
    if (!renderer || !canvas) return;
    const pixelRatio = renderer.getPixelRatio?.() || 1;
    const outputSize = renderer.gkOutputSize;
    const width = outputSize?.width || canvas.clientWidth || (canvas.width || 1) / pixelRatio;
    const height = outputSize?.height || canvas.clientHeight || (canvas.height || 1) / pixelRatio;
    renderer.setViewport(0, 0, width, height);
    renderer.setScissor(0, 0, width, height);
    renderer.setScissorTest(false);
}

export function rendererLogicalSize(canvas, outputSize = null) {
    if (outputSize?.width > 0 && outputSize?.height > 0) {
        return { width: outputSize.width, height: outputSize.height };
    }
    return {
        width: canvas?.clientWidth || canvas?.parentElement?.clientWidth || 0,
        height: canvas?.clientHeight || canvas?.parentElement?.clientHeight || 0,
    };
}

// Stage-wide post profile for a flat 2D plate, in the shape scenePost()
// returns for a 3D scene. Values are the commu volumes of the game's daytime
// rooms (env_3d_home_classroom: VLDiffusion, VLBloom, ChromaticAberration).
// Vignette is inactive there; VLParaffin flares are placed for each room's
// light and have no meaning over an arbitrary picture. No grading: the plate
// is a finished image and LookPass still applies the shared look.
export const FLAT_PLATE_POST = Object.freeze({
    sceneId: null,
    grading: null,
    bloom: Object.freeze({ enabled: true, intensity: 2, threshold: 0.95, diffusion: 6, color: Object.freeze([1, 1, 1]), knee: 0 }),
    starStreak: Object.freeze({ enabled: false }),
    diffusion: Object.freeze({ enabled: true, diffusion: 0.36, contrastThreshold: 0.5, contrastPower: 0.075, blend: 0.52 }),
    paraffin: Object.freeze({ enabled: false, flares: Object.freeze([]) }),
    chromatic: Object.freeze({ enabled: true, intensity: 0.05 }),
    vignette: Object.freeze({ enabled: false, color: Object.freeze([0, 0, 0]), center: Object.freeze([0.5, 0.5]), intensity: 0, smoothness: 0.2 }),
});

// A fresh, mutable copy for GakumasPostPass.apply().
export function flatPlatePostSettings() {
    return JSON.parse(JSON.stringify(FLAT_PLATE_POST));
}

// Whether the shared stage blends its layers into one target and runs the
// stage-wide post (diffusion, bloom, chromatic aberration) once over it.
// A 3D background needs compatible scene passes. A flat 2D plate uses its own
// plate pass: `plateReady` says that pass is usable and every actor layer of
// the frame can be captured without its own composite. Frames with and
// without actors then take the same path, so adding an idol does not change
// how the plate looks.
export function shouldAccumulateStageLayers({ hasFlatPlate = false, compatible = false, plateReady = false } = {}) {
    if (hasFlatPlate) return Boolean(plateReady);
    return Boolean(compatible);
}

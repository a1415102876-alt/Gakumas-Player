// Replace stage materials with the game's own shaders, translated from a
// RenderDoc capture (E:\SCSP_Live\work\build_captured.py, dxbc2glsl.py).
//
// Each pack is one captured draw matched to a stage mesh: translated VS/PS,
// the constant buffers of both stages (raw 32-bit rows), the PS textures (DDS)
// and samplers, and blend/depth/cull state. The shaders run in Unity space:
// the global rows that depend on the camera and time are rewritten every frame
// (view/projection, camera position, _Time, screen size) and each draw's
// ObjectToWorld follows its mesh, so lighting math stays the game's own.
//
// Constant buffers, textures and samplers are bound with raw GL from
// onBeforeRender on texture units 16+ and UBO binding points three.js leaves
// free, because r152 can neither upload raw u32 UBOs nor compressed cube maps.
import * as THREE from './vendor/three/build/three.module.js';
import { parseDDS, uploadDDS } from './live-dds.js?v=20261119-captured-v1';

const UNIT_BASE = 16;
const MIRROR = new THREE.Matrix4().makeScale(-1, 1, 1);
const ADDRESS = { 'AddressMode.Wrap': 'REPEAT', 'AddressMode.Mirror': 'MIRRORED_REPEAT', 'AddressMode.MirrorOnce': 'MIRRORED_REPEAT',
    'AddressMode.ClampEdge': 'CLAMP_TO_EDGE', 'AddressMode.ClampBorder': 'CLAMP_TO_EDGE' };
const BLEND = { 'BlendMultiplier.Zero': THREE.ZeroFactor, 'BlendMultiplier.One': THREE.OneFactor,
    'BlendMultiplier.SrcCol': THREE.SrcColorFactor, 'BlendMultiplier.InvSrcCol': THREE.OneMinusSrcColorFactor,
    'BlendMultiplier.SrcAlpha': THREE.SrcAlphaFactor, 'BlendMultiplier.InvSrcAlpha': THREE.OneMinusSrcAlphaFactor,
    'BlendMultiplier.DstAlpha': THREE.DstAlphaFactor, 'BlendMultiplier.InvDstAlpha': THREE.OneMinusDstAlphaFactor,
    'BlendMultiplier.DstCol': THREE.DstColorFactor, 'BlendMultiplier.InvDstCol': THREE.OneMinusDstColorFactor };
const OPERATION = { 'BlendOperation.Add': THREE.AddEquation, 'BlendOperation.Subtract': THREE.SubtractEquation,
    'BlendOperation.ReversedSubtract': THREE.ReverseSubtractEquation, 'BlendOperation.Minimum': THREE.MinEquation,
    'BlendOperation.Maximum': THREE.MaxEquation };
// Global ($Globals) rows the shaders read that follow the camera and clock.
const ROW = { screen: 3, mipBias: 4, lightDirection: 5, lightColor: 6, cameraPos: 21, projection: 62, view: 66, inverseView: 70, viewProjection: 78,
    stageLight: 129, stageLight2: 131, time: 132 };

function writeMatrix(f32, row, matrix) {
    // Unity cbuffers hold float4x4 column by column. A shader declares only
    // the rows it reads, so a shorter buffer simply has no such row.
    if ((row + 4) * 4 <= f32.length) f32.set(matrix.elements, row * 4);
}

function writeRow(f32, row, values) {
    if (row * 4 + values.length <= f32.length) f32.set(values, row * 4);
}

export async function applyCapturedShaders({ root, renderer, camera, base, unit, onlyMaterials = null }) {
    const gl = renderer.getContext();
    const state = renderer.state;
    const activate = n => state.activeTexture(gl.TEXTURE0 + n);
    const { entries } = await fetch(base + 'packs.json').then(response => response.json());
    const maxBindings = gl.getParameter(gl.MAX_UNIFORM_BUFFER_BINDINGS);
    const VS_POINT = maxBindings - 10;
    const PS_POINT = maxBindings - 5;
    const objects = new Map();
    root.traverse(object => { if (object.userData?.goId != null) objects.set(object.userData.goId, object); });
    const shaderSources = new Map();
    const textures = new Map();
    const buffers = new Map();
    const swapped = [];
    const sharedGlobals = new Map();
    const fetchText = url => fetch(url).then(response => response.text());
    const fetchBlob = url => fetch(url).then(response => response.arrayBuffer());

    async function shader(tag) {
        if (!shaderSources.has(tag)) {
            shaderSources.set(tag, Promise.all([fetchText(`${base}shaders/${tag}.vert`), fetchText(`${base}shaders/${tag}.frag`)]));
        }
        return shaderSources.get(tag);
    }

    async function texture(file) {
        if (!textures.has(file)) textures.set(file, fetchBlob(base + 'res/' + file).then(data => uploadDDS(gl, parseDDS(data), activate)));
        return textures.get(file);
    }

    async function structured(file, offset) {
        const key = `${file}@${offset}`;
        if (!textures.has(key)) {
            textures.set(key, fetchBlob(base + 'res/' + file).then(data => {
                const words = new Uint32Array(data).subarray((offset || 0) / 4);
                const width = 4096, height = Math.max(1, Math.ceil(words.length / width));
                const padded = new Uint32Array(width * height);
                padded.set(words);
                const tex = gl.createTexture();
                activate(30);
                gl.bindTexture(gl.TEXTURE_2D, tex);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32UI, width, height, 0, gl.RED_INTEGER, gl.UNSIGNED_INT, padded);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
                return { tex, target: gl.TEXTURE_2D };
            }));
        }
        return textures.get(key);
    }

    function sampler(desc) {
        const s = gl.createSampler();
        const [minF, magF, mipF] = desc ? desc.filter : ['FilterMode.Linear', 'FilterMode.Linear', 'FilterMode.Linear'];
        const lin = f => f !== 'FilterMode.Point';
        const mip = mipF === 'FilterMode.None' ? null : lin(mipF);
        gl.samplerParameteri(s, gl.TEXTURE_MIN_FILTER, lin(minF)
            ? (mip === null ? gl.LINEAR : mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR_MIPMAP_NEAREST)
            : (mip === null ? gl.NEAREST : mip ? gl.NEAREST_MIPMAP_LINEAR : gl.NEAREST_MIPMAP_NEAREST));
        gl.samplerParameteri(s, gl.TEXTURE_MAG_FILTER, lin(magF) ? gl.LINEAR : gl.NEAREST);
        if (desc) {
            const [u, v, w] = desc.address.map(a => gl[ADDRESS[a] || 'REPEAT']);
            gl.samplerParameteri(s, gl.TEXTURE_WRAP_S, u);
            gl.samplerParameteri(s, gl.TEXTURE_WRAP_T, v);
            gl.samplerParameteri(s, gl.TEXTURE_WRAP_R, w);
            const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
            if (aniso && desc.aniso > 1) gl.samplerParameterf(s, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(16, desc.aniso));
        }
        return s;
    }

    async function ubo(file, rows) {
        const data = new Uint32Array(rows * 4);
        if (file) data.set(new Uint32Array(await fetchBlob(base + 'res/' + file)).subarray(0, rows * 4));
        const buffer = gl.createBuffer();
        gl.bindBuffer(gl.UNIFORM_BUFFER, buffer);
        gl.bufferData(gl.UNIFORM_BUFFER, data, gl.DYNAMIC_DRAW);
        gl.bindBuffer(gl.UNIFORM_BUFFER, null);
        return { buffer, data, f32: new Float32Array(data.buffer), rows };
    }

    // One global buffer per distinct captured $Globals: rewritten once per frame.
    async function globals(file, rows) {
        const key = `${file}:${rows}`;
        if (!sharedGlobals.has(key)) sharedGlobals.set(key, ubo(file, rows));
        return sharedGlobals.get(key);
    }

    let built = 0;
    const failures = [];
    await Promise.all(entries.map(async entry => {
        if (onlyMaterials && !onlyMaterials.includes(entry.material)) return;
        const holder = objects.get(entry.goId);
        if (!holder) return failures.push(`no object for goId ${entry.goId}`);
        // multi-primitive nodes: GLTFLoader makes a group of primitive meshes; child GameObjects carry their own goId
        const meshes = holder.isMesh ? [holder] : holder.children.filter(child => child.isMesh && child.userData?.goId == null);
        const mesh = meshes[entry.primitive];
        if (!mesh) return failures.push(`${entry.node}: no primitive ${entry.primitive}`);
        try {
            const [vertexShader, fragmentShader] = await shader(entry.shader);
            const original = mesh.material;
            const material = new THREE.RawShaderMaterial({
                vertexShader, fragmentShader, glslVersion: THREE.GLSL3,
                uniforms: { gk_targetHeight: { value: 1 } },
                // RenderDoc names "Cull Off" CullMode.NoCull
                side: { 'CullMode.NoCull': THREE.DoubleSide, 'CullMode.None': THREE.DoubleSide, 'CullMode.Front': THREE.BackSide }[entry.state.cull] || THREE.FrontSide,
                transparent: original.transparent,
                depthTest: entry.state.depth?.test ?? true,
                depthWrite: entry.state.depth?.write ?? !original.transparent,
            });
            material.name = `${entry.material} (captured)`;
            material.userData.capturedShader = entry.shader;
            const blend = entry.state.blend;
            const opaque = !blend?.enabled || (blend.color[0] === 'BlendMultiplier.One' && blend.color[1] === 'BlendMultiplier.Zero');
            if (!opaque) {
                material.blending = THREE.CustomBlending;
                material.blendSrc = BLEND[blend.color[0]] ?? THREE.OneFactor;
                material.blendDst = BLEND[blend.color[1]] ?? THREE.ZeroFactor;
                material.blendEquation = OPERATION[blend.color[2]] ?? THREE.AddEquation;
                // SCSP's colour target has no alpha, but our layers are
                // composited by it: "over" blends add coverage, the rest
                // (additive glows) keep the alpha underneath.
                const over = blend.color[1] === 'BlendMultiplier.InvSrcAlpha';
                material.blendSrcAlpha = over ? THREE.OneFactor : THREE.ZeroFactor;
                material.blendDstAlpha = over ? THREE.OneMinusSrcAlphaFactor : THREE.OneFactor;
                material.blendEquationAlpha = THREE.AddEquation;
            } else {
                // opaque (also "Blend One Zero"): the shader writes coverage alpha 1
                material.blending = THREE.NoBlending;
            }
            if (entry.state.depth?.func === 'CompareFunction.AlwaysTrue') material.depthFunc = THREE.AlwaysDepth;
            // buffers: $Globals shared, the rest per draw
            const blocks = [];
            for (const [key, rows] of Object.entries(entry.vsBlocks)) {
                // translator metadata says CB<n>; the vertex-stage GLSL block is VCB<n>
                const slot = Number(key.replace(/^V?CB/, ''));
                const block = `VCB${slot}`;
                const file = entry.vsCB[slot];
                // no captured data for this block: bind zeros rather than leave it unbound
                blocks.push({ name: block, point: VS_POINT + slot, slot, stage: 'vs', ...(slot === 0 ? { shared: await globals(file || null, rows) } : { own: await ubo(file || null, rows) }) });
            }
            for (const [block, rows] of Object.entries(entry.psBlocks)) {
                const slot = Number(block.replace(/^CB/, ''));
                const file = entry.psCB[slot];
                // no captured data for this block: bind zeros rather than leave it unbound
                blocks.push({ name: block, point: PS_POINT + slot, slot, stage: 'ps', ...(slot === 0 ? { shared: await globals(file || null, rows) } : { own: await ubo(file || null, rows) }) });
            }
            const objectBlock = blocks.find(b => b.stage === 'vs' && b.slot === entry.o2w.slot);
            // textures + samplers
            const units = [];
            for (const s of entry.samplers) {
                if (s.shadow) continue;
                const tex = entry.textures.find(t => t.slot === s.texture && t.file);
                if (!tex) continue;
                const desc = entry.samplerStates.find(x => x.slot === s.sampler);
                units.push({ uniform: s.name, ...(await texture(tex.file)), sampler: sampler(desc) });
            }
            for (const name of Object.keys(entry.structured)) {
                const buf = entry.textures.find(t => t.slot === Number(name.slice(2)) && t.buffer);
                if (buf) units.push({ uniform: name, ...(await structured(buf.buffer, buf.offset)), sampler: null });
            }
            const record = { mesh, original, material, blocks, objectBlock, units, entry, linked: null };
            mesh.onBeforeRender = (renderer_, scene, camera) => bindDraw(record, camera);
            mesh.onAfterRender = () => linkProgram(record);
            mesh.material = material;
            swapped.push(record);
            built += 1;
        } catch (error) {
            failures.push(`${entry.node}: ${error.message || error}`);
        }
    }));

    const globalsList = await Promise.all([...sharedGlobals.values()]);
    const tmp = { o2w: new THREE.Matrix4(), w2o: new THREE.Matrix4(), rootInverse: new THREE.Matrix4() };

    function linkProgram(record) {
        const program = renderer.properties.get(record.material)?.currentProgram?.program;
        // three.js may rebuild the program (material.needsUpdate): link the new one too
        if (!program || record.linked === program) return;
        for (const block of record.blocks) {
            const index = gl.getUniformBlockIndex(program, block.name);
            if (index !== gl.INVALID_INDEX) gl.uniformBlockBinding(program, index, block.point);
        }
        // uniform1i writes to the current program. After renderer.compile()
        // that is not this one, so make it current (through three's state
        // cache, which then rebinds its own program on the next draw).
        state.useProgram(program);
        record.units.forEach((u, i) => {
            const loc = gl.getUniformLocation(program, u.uniform);
            if (loc) gl.uniform1i(loc, UNIT_BASE + i);
        });
        record.linked = program;
    }

    function bindDraw(record, camera) {
        if (record.mesh.material !== record.material) return;
        writeGlobals(camera);
        // this draw's ObjectToWorld / WorldToObject in Unity space
        const objectBlock = record.objectBlock?.own;
        if (objectBlock) {
            tmp.o2w.copy(MIRROR).multiply(tmp.rootInverse).multiply(record.mesh.matrixWorld).multiply(MIRROR);
            writeMatrix(objectBlock.f32, record.entry.o2w.row, tmp.o2w);
            if (record.entry.o2w.w2oRow != null) writeMatrix(objectBlock.f32, record.entry.o2w.w2oRow, tmp.w2o.copy(tmp.o2w).invert());
            const start = record.entry.o2w.row * 16;
            const end = ((record.entry.o2w.w2oRow ?? record.entry.o2w.row) + 4) * 16;
            gl.bindBuffer(gl.UNIFORM_BUFFER, objectBlock.buffer);
            gl.bufferSubData(gl.UNIFORM_BUFFER, start, objectBlock.data, start / 4, (end - start) / 4);
            gl.bindBuffer(gl.UNIFORM_BUFFER, null);
        }
        for (const block of record.blocks) gl.bindBufferBase(gl.UNIFORM_BUFFER, block.point, (block.shared || block.own).buffer);
        record.units.forEach((u, i) => {
            activate(UNIT_BASE + i);
            gl.bindTexture(u.target, u.tex);
            gl.bindSampler(UNIT_BASE + i, u.sampler);
        });
        const target = renderer.getRenderTarget();
        record.material.uniforms.gk_targetHeight.value = target ? target.height : renderer.getContext().drawingBufferHeight;
    }

    const frameMatrices = { vp: new THREE.Matrix4(), view: new THREE.Matrix4(), inverseView: new THREE.Matrix4(), projection: new THREE.Matrix4() };
    const cameraPosition = new THREE.Vector3();

    let clock = 0;
    let globalsKey = '';
    let lighting = null;
    // Live Lighting / Rotation tracks: the stage light colour (stored raw, as
    // the timeline holds it) and the main light direction (-forward).
    function setLighting({ color, intensity = 1, rotation = null } = {}) {
        const rgb = color ? color.slice(0, 3).map(v => v * intensity) : null;
        let direction = null;
        if (rotation) {
            const [x, y, z] = rotation.map(THREE.MathUtils.degToRad);
            // Unity Quaternion.Euler applies Z, X, Y; work in Unity axes.
            const forward = new THREE.Vector3(0, 0, 1).applyEuler(new THREE.Euler(x, y, z, 'YXZ'));
            direction = [-forward.x, -forward.y, -forward.z];
        }
        lighting = { rgb, direction };
        globalsKey = '';
    }
    // Called per frame with the Live clock.
    function update(time) {
        clock = time;
        globalsKey = '';
    }

    // Rewrite the camera/clock rows of every $Globals when the drawing camera
    // changes (TAA jitters the projection at draw time, so this runs from onBeforeRender).
    function writeGlobals(camera) {
        const pm = camera.projectionMatrix.elements, mw = camera.matrixWorld.elements;
        const key = `${camera.uuid}|${pm[8]}|${pm[9]}|${pm[0]}|${pm[5]}|${mw[12]}|${mw[13]}|${mw[14]}|${mw[8]}|${mw[9]}|${renderer.info.render.frame}`;
        if (key === globalsKey) return;
        globalsKey = key;
        const time = clock;
        root.updateWorldMatrix(true, false);
        tmp.rootInverse.copy(root.matrixWorld).invert();
        const scale = root.matrixWorld.getMaxScaleOnAxis();
        // gl_Position comes from the shader's ViewProjection: give it our camera in GL clip space.
        frameMatrices.vp.copy(camera.projectionMatrix).multiply(camera.matrixWorldInverse).multiply(root.matrixWorld).multiply(MIRROR);
        frameMatrices.view.makeScale(1 / scale, 1 / scale, 1 / scale).multiply(camera.matrixWorldInverse).multiply(root.matrixWorld).multiply(MIRROR);
        frameMatrices.inverseView.copy(frameMatrices.view).invert();
        const near = camera.near / scale, far = camera.far / scale, e = camera.projectionMatrix.elements;
        // Unity's D3D projection (reversed Z, flipped Y) for shaders that read it.
        frameMatrices.projection.set(
            e[0], 0, 0, 0,
            0, -e[5], 0, 0,
            0, 0, near / (far - near), far * near / (far - near),
            0, 0, -1, 0);
        cameraPosition.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(tmp.rootInverse).applyMatrix4(MIRROR);
        const size = renderer.getDrawingBufferSize(new THREE.Vector2());
        for (const g of globalsList) {
            const f = g.f32;
            writeMatrix(f, ROW.viewProjection, frameMatrices.vp);
            writeMatrix(f, ROW.projection, frameMatrices.projection);
            writeMatrix(f, ROW.view, frameMatrices.view);
            writeMatrix(f, ROW.inverseView, frameMatrices.inverseView);
            writeRow(f, ROW.cameraPos, [cameraPosition.x, cameraPosition.y, cameraPosition.z]);
            writeRow(f, ROW.screen, [size.x, size.y, 1 + 1 / size.x, 1 + 1 / size.y]);
            writeRow(f, ROW.mipBias, [0]);
            writeRow(f, ROW.time, [time / 20, time, time * 2, time * 3]);
            if (lighting?.rgb) {
                writeRow(f, ROW.lightColor, lighting.rgb);
                writeRow(f, ROW.stageLight, lighting.rgb);
                writeRow(f, ROW.stageLight2, lighting.rgb);
            }
            if (lighting?.direction) writeRow(f, ROW.lightDirection, lighting.direction);
            gl.bindBuffer(gl.UNIFORM_BUFFER, g.buffer);
            gl.bufferSubData(gl.UNIFORM_BUFFER, 0, g.data);
            gl.bindBuffer(gl.UNIFORM_BUFFER, null);
        }
    }

    function setEnabled(enabled) {
        for (const record of swapped) record.mesh.material = enabled ? record.material : record.original;
    }

    // Compile first so uniform-block bindings exist before the first draw.
    // Binding them in onAfterRender alone leaves that first draw undefined.
    if (swapped.length && camera) {
        renderer.compile(root, camera);
        for (const record of swapped) linkProgram(record);
    }

    return { count: built, failures, materials: [...new Set(swapped.map(r => r.entry.material))], update, setEnabled, setLighting, records: swapped };
}

import * as THREE from './vendor/three/build/three.module.js';
import { isShown, LAYER_FRONT, setWorldMatrix } from './live-stage-rig.js?v=20261118-stage-rig-v2';
import { evalCurve } from './live-stage-timeline.js?v=20261118-stage-timeline-v6';

const REFERENCE_ASPECT = 16 / 9;
const FILES = {
    love: 'tx_Lv_189_Deco_Love.png', rainbow: 'tx_Lv_189_Rainbow01.png',
    starA: 'tx_Lv_189_Deco_Parts_Star_A.png', starB: 'tx_Lv_189_Deco_Parts_Star_B.png',
    circle: 'tx_Lv_189_Deco_Parts_Circle_A.png', flower: 'tx_Lv_189_Deco_Parts_Flower_A.png',
    flowerRainbow: 'tx_Lv_141_rainbow01.png',
};

export function effectEnvelope(time, start, duration) {
    const local = time - start;
    if (local < 0 || local >= duration) return 0;
    return Math.min(1, local / 0.12, (duration - local) / 0.16);
}

// Adjacent activation clips represent one continuous emission interval.
export function effectWindows(tracks, target, fallback = []) {
    const clips = tracks.filter(track => !track.muted && (typeof target === 'number' ? track.target === target : track.targetName === target))
        .flatMap(track => track.clips || [])
        .filter(clip => Number.isFinite(clip.start) && clip.duration > 0)
        .map(clip => ({ start: clip.start, end: clip.start + clip.duration }));
    if (!clips.length) clips.push(...fallback.map(([start, duration]) => ({ start, end: start + duration })));
    clips.sort((a, b) => a.start - b.start);
    const merged = [];
    for (const clip of clips) {
        const last = merged[merged.length - 1];
        if (last && clip.start <= last.end + 0.0001) last.end = Math.max(last.end, clip.end);
        else merged.push({ ...clip });
    }
    return merged;
}

// Stable for arbitrary seek order and offline rendering: no mutable RNG or dt.
export function particleAt(time, window, index, rate, lifetime, poolSize) {
    if (!window || time < window.start || time >= window.end) return null;
    const n = Math.floor((time - window.start) * rate);
    const birth = n - ((n - index % poolSize + poolSize) % poolSize);
    const age = time - window.start - birth / rate;
    if (birth < 0 || age < 0 || age >= lifetime) return null;
    return { birth, age, phase: age / lifetime };
}

function randomFraction(seed) {
    const value = Math.imul(seed ^ (seed >>> 16), 0x45d9f3b);
    return ((Math.imul(value ^ (value >>> 16), 0x45d9f3b) >>> 0) / 0x100000000);
}

function compositeMask(mask, rainbow, frame = 0, [columns, rows] = [1, 1]) {
    const canvas = document.createElement('canvas');
    canvas.width = mask.width / columns;
    canvas.height = mask.height / rows;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(rainbow, 0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'destination-in';
    const left = (frame % columns) * canvas.width;
    const top = Math.floor(frame / columns) * canvas.height;
    ctx.drawImage(mask, left, top, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    return texture;
}

async function loadImage(url) {
    const image = new Image();
    image.decoding = 'async';
    await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = () => reject(new Error(`Live 特效贴图加载失败: ${url}`));
        image.src = url;
    });
    return image;
}

async function loadImages(base) {
    const entries = await Promise.all(Object.entries(FILES).map(async ([key, filename]) => [key, await loadImage(base + filename)]));
    return Object.fromEntries(entries);
}

function sprite(texture, tint) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
        map: texture, transparent: true, depthWrite: false, depthTest: false,
        side: THREE.DoubleSide, toneMapped: false, opacity: 0,
    }));
    mesh.renderOrder = 4000;
    mesh.layers.set(LAYER_FRONT);
    mesh.visible = false;
    if (tint) mesh.material.color.setRGB(...tint, THREE.SRGBColorSpace);
    return mesh;
}

function imageTexture(image) {
    const texture = new THREE.Texture(image);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
}

function vector(value, count, label) {
    if (!Array.isArray(value) || value.length !== count || !value.every(Number.isFinite)) {
        throw new Error(`${label} 需要 ${count} 个数值`);
    }
    return value;
}

function vectorKeys(list, count, label, positive = false) {
    if (!Array.isArray(list)) throw new Error(`${label} 需要关键帧数组`);
    let previous = -Infinity;
    for (const [time, value] of list) {
        if (!Number.isFinite(time) || time < 0 || time <= previous) throw new Error(`${label} 的时间必须按升序排列`);
        vector(value, count, label);
        if (positive && value.some(n => n <= 0)) throw new Error(`${label} 的尺寸必须大于零`);
        previous = time;
    }
    return list;
}

function sampleVector(keys, time, base, out) {
    if (!keys.length) return out.fromArray(base);
    if (time <= keys[0][0]) return out.fromArray(keys[0][1]);
    for (let index = 1; index < keys.length; index++) {
        const [end, b] = keys[index];
        if (time <= end) {
            const [start, a] = keys[index - 1];
            const blend = (time - start) / (end - start);
            return out.fromArray(a).lerp({ x: b[0], y: b[1], z: b[2] ?? 0 }, blend);
        }
    }
    return out.fromArray(keys[keys.length - 1][1]);
}

export function compileParticleTracks(profile, timeline) {
    if (profile?.version !== 1 || !Array.isArray(profile.emitters)) throw new Error('粒子配置需要 version: 1 和 emitters 数组');
    return profile.emitters.map((source, index) => {
        const label = `发射器 ${index + 1}`;
        const {
            texture, track, clips, offset = [0, 0, 0], size = [0.1, 0.1],
            spread = [0, 0, 0], velocity = [0, 0, 0], lifetime = 1, rate = 0,
            anchor = { type: 'camera' }, sizeSpace = 'world', atlas = [1, 1],
            offsetKeys = [], sizeKeys = [], seed = index + 1,
        } = source;
        if (typeof texture !== 'string' || !texture.trim() || !Number.isInteger(seed)) throw new Error(`${label} 的贴图或随机种子无效`);
        if (!['screen', 'world'].includes(sizeSpace) || !['camera', 'node', 'actor', 'world'].includes(anchor?.type)) {
            throw new Error(`${label} 的尺寸单位或挂点类型无效`);
        }
        if (anchor.type === 'node' && !timeline.nodeByGo.has(anchor.id)) throw new Error(`${label} 找不到舞台节点 ${anchor.id}`);
        if (anchor.type === 'actor' && (!Number.isInteger(anchor.slot) || anchor.slot < 1 || (anchor.bone != null && typeof anchor.bone !== 'string'))) {
            throw new Error(`${label} 的角色槽位或骨骼无效`);
        }
        vector(size, 2, label);
        vector(offset, 3, label);
        vector(spread, 3, label);
        vector(velocity, 3, label);
        vector(atlas, 2, label);
        if (size.some(n => n <= 0) || spread.some(n => n < 0)
            || atlas.some(n => !Number.isInteger(n) || n < 1) || atlas[0] * atlas[1] > 64) {
            throw new Error(`${label} 的尺寸、散布范围或图集无效`);
        }
        if (!(lifetime > 0 && Number.isFinite(lifetime) && Number.isFinite(rate) && rate >= 0)) {
            throw new Error(`${label} 的寿命或发射频率无效`);
        }
        const bursts = [];
        for (const [time, count] of source.bursts ?? []) {
            if (!(Number.isFinite(time) && time >= 0 && Number.isInteger(count) && count > 0 && bursts.length + count <= 512)) {
                throw new Error(`${label} 的爆发时间或粒子数无效`);
            }
            for (let i = 0; i < count; i++) bursts.push(time);
        }
        const continuousCount = Math.ceil(rate * lifetime);
        const count = continuousCount + bursts.length;
        if (!count || count > 512) throw new Error(`${label} 需要 1 至 512 个粒子槽位`);
        let windows;
        if (track != null) {
            windows = effectWindows(timeline.activation, track);
        } else if (Array.isArray(clips)) {
            const inline = clips.map(([start, duration]) => ({ start, duration }));
            windows = effectWindows([{ target: index, clips: inline }], index);
        } else {
            throw new Error(`${label} 需要 track 或 clips`);
        }
        vectorKeys(offsetKeys, 3, `${label} offsetKeys`);
        vectorKeys(sizeKeys, 2, `${label} sizeKeys`, true);
        return { texture, windows, offset, size, spread, velocity, lifetime, rate, anchor, sizeSpace,
            atlas, offsetKeys, sizeKeys, seed, continuousCount, bursts, count };
    });
}

function atlasFrames(texture, [columns, rows]) {
    if (columns * rows === 1) return [texture];
    return Array.from({ length: columns * rows }, (_, index) => {
        const frame = texture.clone();
        frame.repeat.set(1 / columns, 1 / rows);
        frame.offset.set((index % columns) / columns, 1 - (Math.floor(index / columns) + 1) / rows);
        frame.needsUpdate = true;
        return frame;
    });
}

export class LiveParticleTracks {
    static async load(camera, scene, timeline, url, unit) {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`${url.pathname} (HTTP ${response.status})`);
        const tracks = compileParticleTracks(await response.json(), timeline);
        const textures = new Map();
        for (const { texture } of tracks) {
            if (!textures.has(texture)) {
                const resource = new URL(texture, url);
                const image = loadImage(resource).then(imageTexture);
                textures.set(texture, image);
            }
        }
        const loaded = new Map(await Promise.all([...textures].map(async ([key, pending]) => [key, await pending])));
        return new LiveParticleTracks(camera, scene, timeline, tracks, loaded, unit);
    }

    constructor(camera, scene, timeline, tracks, textures, unit = 1) {
        this.camera = camera;
        this.unit = unit;
        this.timeline = timeline;
        this.emitters = tracks.map(track => {
            const frames = atlasFrames(textures.get(track.texture), track.atlas);
            const sprites = Array.from({ length: track.count }, () => sprite(frames[0]));
            scene.add(...sprites);
            return { ...track, frames, sprites };
        });
        this.anchorPosition = new THREE.Vector3();
        this.anchorRotation = new THREE.Quaternion();
        this.cameraPosition = new THREE.Vector3();
        this.cameraRotation = new THREE.Quaternion();
        this.cameraForward = new THREE.Vector3();
        this.emitOffset = new THREE.Vector3();
        this.emitSize = new THREE.Vector2();
        this.delta = new THREE.Vector3();
        this.visible = false;
    }

    update(time, actors = [], slots = []) {
        this.visible = false;
        this.camera.getWorldPosition(this.cameraPosition);
        this.camera.getWorldQuaternion(this.cameraRotation);
        this.camera.getWorldDirection(this.cameraForward);
        for (const emitter of this.emitters) {
            for (const mesh of emitter.sprites) mesh.visible = false;
            const window = emitter.windows.find(clip => time >= clip.start && time < clip.end);
            if (!window) continue;

            const { anchor } = emitter;
            let target = null;
            if (anchor.type === 'camera') target = this.camera;
            if (anchor.type === 'node') target = this.timeline.nodeByGo.get(anchor.id);
            if (anchor.type === 'actor') {
                const slot = slots[anchor.slot - 1];
                const actor = slots.length ? actors.find(item => item.slot === slot) : actors[anchor.slot - 1];
                const model = actor?.player?.model;
                target = anchor.bone ? model?.getObjectByName(anchor.bone) : model;
            }
            if (anchor.type !== 'world' && (!target || !isShown(target))) continue;
            this.anchorPosition.set(0, 0, 0);
            this.anchorRotation.identity();
            target?.getWorldPosition(this.anchorPosition);
            target?.getWorldQuaternion(this.anchorRotation);

            const localTime = time - window.start;
            sampleVector(emitter.offsetKeys, localTime, emitter.offset, this.emitOffset);
            sampleVector(emitter.sizeKeys, localTime, emitter.size, this.emitSize);
            for (let index = 0; index < emitter.count; index++) {
                const particle = index < emitter.continuousCount
                    ? particleAt(time, window, index, emitter.rate, emitter.lifetime, emitter.continuousCount)
                    : { birth: -(index + 1), age: localTime - emitter.bursts[index - emitter.continuousCount] };
                if (!particle || particle.age < 0 || particle.age >= emitter.lifetime) continue;
                const seed = Math.imul(emitter.seed, 8191) + Math.imul(particle.birth, 13) + Math.round(window.start * 1000);
                const mesh = emitter.sprites[index];
                mesh.position.copy(this.emitOffset);
                for (let axis = 0; axis < 3; axis++) {
                    const jitter = (2 * randomFraction(seed + axis) - 1) * emitter.spread[axis];
                    mesh.position.setComponent(axis, mesh.position.getComponent(axis) + jitter + emitter.velocity[axis] * particle.age);
                }
                mesh.position.multiplyScalar(this.unit).applyQuaternion(this.anchorRotation).add(this.anchorPosition);
                const depth = this.delta.copy(mesh.position).sub(this.cameraPosition).dot(this.cameraForward);
                if (depth <= this.camera.near || depth >= this.camera.far) continue;
                const scale = emitter.sizeSpace === 'screen' ? 2 * depth / this.camera.projectionMatrix.elements[5] : this.unit;
                mesh.scale.set(this.emitSize.x * scale, this.emitSize.y * scale, 1);
                mesh.quaternion.copy(this.cameraRotation);
                const frame = Math.min(emitter.frames.length - 1, Math.floor(particle.age / emitter.lifetime * emitter.frames.length));
                mesh.material.map = emitter.frames[frame];
                mesh.material.opacity = 1;
                mesh.visible = this.visible = true;
            }
        }
    }
}

// Render the particle settings already exported alongside the Live's GLB.
function emitterTexture(path) {
    const name = path.split('/').at(-1);
    if (name === 'PTL_Love') return 'love';
    if (name === 'PTL_Flower_A') return 'flower';
    if (name === 'PTL_Star_A_H') return 'starA';
    if (name === 'PTL_Star_A_BH' || name === 'PTL_Star_A_BH_Burst') return 'starB';
    if (name !== 'PTL_Parts') return null;
    if (path.includes('/Act_Deco_Parts_Circle_A/')) return 'circle';
    if (path.includes('/Act_Deco_Parts_Star_A/')) return 'starA';
    if (path.includes('/Act_Deco_Parts_Star_B/')) return 'starB';
    return null;
}

function intersectWindows(a, b) {
    return a.flatMap(left => b.flatMap(right => {
        const start = Math.max(left.start, right.start);
        const end = Math.min(left.end, right.end);
        return end > start ? [{ start, end }] : [];
    }));
}

export function readStageEmitters(timeline, rows, bindings) {
    const tracked = new Set(timeline.activation.map(track => track.target));
    const positions = new Map(bindings.position.map(binding => [binding.go, binding]));
    const lookAt = new Map(bindings.lookAt.map(binding => [binding.go, binding]));
    return rows.flatMap(row => {
        const kind = emitterTexture(row.path);
        const node = timeline.nodeByGo.get(row.go);
        if (!kind || !node) return [];
        let windows = null;
        let positionBinding = null;
        let lookBinding = null;
        for (let parent = node; parent; parent = parent.parent) {
            const id = parent.userData.goId;
            if (tracked.has(id)) {
                const clips = effectWindows(timeline.activation, id);
                windows = windows ? intersectWindows(windows, clips) : clips;
            }
            positionBinding ??= positions.get(id);
            lookBinding ??= lookAt.get(id);
        }
        if (!windows?.length) return [];

        const { InitialModule: initial, EmissionModule: emission, ShapeModule: shape, UVModule: uv } = row.data;
        const rate = emission.rateOverTime.scalar;
        const life = initial.startLifetime.scalar;
        const limit = initial.maxNumParticles;
        const bursts = emission.m_Bursts.flatMap(burst => Array(burst.countCurve.scalar).fill(burst.time));
        const continuousCount = Math.min(limit, Math.ceil(rate * life));
        const count = Math.min(limit, continuousCount + bursts.length);
        const shapeRadius = shape.radius.value;
        const frameCurve = uv?.frameOverTime?.maxCurve?.m_Curve.map(key => [key.time, key.value, key.inSlope, key.outSlope]) || [];
        return [{
            node, id: row.go, kind, windows, positionBinding, lookBinding, rate, life, continuousCount,
            count, bursts, width: row.renderer.m_MaxParticleSize, turn: initial.startRotation,
            speed: initial.startSpeed, world: !row.data.moveWithTransform,
            shape: {
                box: shape.type === 18,
                scale: new THREE.Vector3(shape.m_Scale.x, shape.m_Scale.y, shape.m_Scale.z),
                radius: shapeRadius, thickness: shape.radiusThickness,
                offset: new THREE.Vector3(-shape.m_Position.x, shape.m_Position.y, shape.m_Position.z),
            },
            tiles: uv?.enabled ? [uv.tilesX, uv.tilesY] : [1, 1],
            cycles: uv?.enabled ? uv.cycles : 1, frameCurve,
        }];
    });
}

function particleAge(time, window, emitter, index) {
    const elapsed = time - window.start;
    if (index >= emitter.continuousCount) return elapsed - emitter.bursts[index - emitter.continuousCount];
    const firstBirth = index / emitter.rate;
    const period = Math.max(emitter.life, emitter.continuousCount / emitter.rate);
    const cycle = Math.floor((elapsed - firstBirth) / period);
    return cycle < 0 ? -1 : elapsed - firstBirth - cycle * period;
}

function authoredValue(curve, random) {
    return curve.minMaxState === 3 ? THREE.MathUtils.lerp(curve.minScalar, curve.scalar, random) : curve.scalar;
}

const LOOK_UP = new THREE.Vector3(0, 1, 0);
const TINTS = {
    circle: [1, 0.64, 0.86],
    starA: [0.50, 1, 1],
    starB: [1, 0.92, 0.72],
};
const CAMERA_TINTS = { starA: [0.70, 0.84, 1], starB: [0.48, 1, 0.62] };

export class LiveStageParticles {
    static async load(camera, scene, timeline, base, sampleCamera, unit) {
        const read = async file => {
            const response = await fetch(base + file);
            if (!response.ok) throw new Error(`${file} (HTTP ${response.status})`);
            return response.json();
        };
        const [images, rows, bindings] = await Promise.all([
            loadImages(base + 'particles/'), read('particle-inspect.json'), read('particle-bindings.json'),
        ]);
        return new LiveStageParticles(camera, scene, timeline, images, rows, bindings, sampleCamera, unit);
    }

    constructor(camera, scene, timeline, images, rows, bindings, sampleCamera, unit) {
        this.camera = camera;
        this.timeline = timeline;
        this.sampleCamera = sampleCamera;
        this.unit = unit;
        scene.add(camera);
        const textures = {
            starA: imageTexture(images.starA), starB: imageTexture(images.starB),
            circle: imageTexture(images.circle), flower: compositeMask(images.flower, images.flowerRainbow),
        };
        this.emitters = readStageEmitters(timeline, rows, bindings).map(emitter => {
            const [columns, tileRows] = emitter.tiles;
            const frames = emitter.kind === 'love'
                ? Array.from({ length: columns * tileRows }, (_, index) => compositeMask(images.love, images.rainbow, index, emitter.tiles))
                : [textures[emitter.kind]];
            const ratio = frames[0].image.height / frames[0].image.width;
            const tint = emitter.positionBinding ? TINTS[emitter.kind] : CAMERA_TINTS[emitter.kind];
            const sprites = Array.from({ length: emitter.count }, () => {
                const mesh = sprite(frames[0], tint);
                if (emitter.kind === 'circle') mesh.renderOrder -= 1;
                camera.add(mesh);
                return mesh;
            });
            return { ...emitter, frames, ratio, sprites };
        });
        if (!this.emitters.length) throw new Error('找不到可绑定到时间线的粒子发射器');
        this.cameraSpace = new THREE.Matrix4();
        this.transform = new THREE.Matrix4();
        this.anchorWorld = new THREE.Matrix4();
        this.offset = new THREE.Vector3();
        this.velocity = new THREE.Vector3();
        this.cameraPosition = new THREE.Vector3();
        this.center = new THREE.Vector3();
        this.targetPosition = new THREE.Vector3();
        this.scale = new THREE.Vector3(1, 1, 1);
        this.inverseRotation = new THREE.Quaternion();
        this.visible = false;
    }

    bindActors(emitter, actors, slots) {
        const { positionBinding, lookBinding } = emitter;
        if (!positionBinding) return true;
        const node = this.timeline.nodeByGo.get(positionBinding.go);
        this.center.set(0, 0, 0);
        let total = 0;
        for (const { go, weight } of positionBinding.targets) {
            const locator = this.timeline.nodeByGo.get(go);
            const match = /^mtp_Char_(\d+)_(Head|Hip)$/.exec(locator?.name || '');
            const index = match ? Number(match[1]) : -1;
            const actor = slots.length ? actors.find(a => a.slot === slots[index]) : actors[index];
            const model = actor?.player?.model;
            const target = match ? model?.getObjectByName(match[2] === 'Hip' ? 'Hips' : 'Head') : locator;
            if (!target || !isShown(target)) continue;
            this.center.addScaledVector(target.getWorldPosition(this.targetPosition), weight);
            total += weight;
        }
        if (!total) return false;
        this.center.divideScalar(total);
        for (const [axis, value] of positionBinding.offset.entries()) {
            this.center.setComponent(axis, this.center.getComponent(axis) + value * this.unit * (axis === 0 ? -1 : 1));
        }
        node.updateWorldMatrix(true, false);
        this.anchorWorld.copy(node.matrixWorld);
        this.targetPosition.setFromMatrixPosition(this.anchorWorld);
        for (let axis = 0; axis < 3; axis++) {
            if (positionBinding.axes[axis]) {
                this.targetPosition.setComponent(axis, THREE.MathUtils.lerp(
                    this.targetPosition.getComponent(axis), this.center.getComponent(axis), positionBinding.weight,
                ));
            }
        }
        setWorldMatrix(node, this.anchorWorld.setPosition(this.targetPosition));
        if (lookBinding) {
            const lookNode = this.timeline.nodeByGo.get(lookBinding.go);
            lookNode.getWorldPosition(this.center);
            const cameraTarget = this.timeline.nodeByGo.get(lookBinding.targets[0].go);
            (cameraTarget ?? this.camera).getWorldPosition(this.cameraPosition);
            this.anchorWorld.lookAt(this.cameraPosition, this.center, LOOK_UP);
            lookNode.getWorldScale(this.scale);
            setWorldMatrix(lookNode, this.anchorWorld.scale(this.scale).setPosition(this.center));
        }
        return true;
    }

    update(time, actors = [], slots = []) {
        this.visible = false;
        let view;
        this.camera.updateMatrixWorld(true);
        for (const emitter of this.emitters) {
            for (const mesh of emitter.sprites) mesh.visible = false;
            const window = emitter.windows.find(clip => time >= clip.start && time < clip.end);
            if (!window || !isShown(emitter.node) || !this.bindActors(emitter, actors, slots)) continue;
            emitter.node.updateWorldMatrix(true, false);
            this.cameraSpace.multiplyMatrices(this.camera.matrixWorldInverse, emitter.node.matrixWorld);
            if (emitter.world && !view) {
                view = this.sampleCamera(time);
                this.inverseRotation.copy(view.quaternion).invert();
            }
            for (let index = 0; index < emitter.sprites.length; index++) {
                const age = particleAge(time, window, emitter, index);
                if (age < 0 || age >= emitter.life) continue;
                const seed = emitter.id * 8191 + index * 13 + Math.round((time - age) * 6000);
                const { shape } = emitter;
                if (shape.box) {
                    this.offset.set(2 * randomFraction(seed) - 1, 2 * randomFraction(seed + 1) - 1, 0).multiplyScalar(0.5);
                } else {
                    const angle = randomFraction(seed) * Math.PI * 2;
                    const inner = 1 - shape.thickness;
                    const radius = shape.radius * Math.sqrt(THREE.MathUtils.lerp(inner * inner, 1, randomFraction(seed + 1)));
                    this.offset.set(Math.cos(angle) * radius, Math.sin(angle) * radius, 0);
                }
                this.offset.multiply(shape.scale).add(shape.offset);
                this.offset.z += authoredValue(emitter.speed, randomFraction(seed + 2)) * age;

                const mesh = emitter.sprites[index];
                mesh.position.copy(this.offset).applyMatrix4(this.cameraSpace);
                if (emitter.world) {
                    const born = this.sampleCamera(time - age);
                    mesh.position.divideScalar(this.unit).applyQuaternion(born.quaternion).add(born.position);
                    mesh.position.sub(view.position).applyQuaternion(this.inverseRotation).multiplyScalar(this.unit);
                }
                const depth = -mesh.position.z;
                if (depth <= this.camera.near || depth >= this.camera.far) continue;
                const width = emitter.width * 2 * depth * REFERENCE_ASPECT / this.camera.projectionMatrix.elements[5];
                mesh.scale.set(width, width * emitter.ratio, 1);
                mesh.rotation.z = -authoredValue(emitter.turn, randomFraction(seed + 3));
                const phase = age / emitter.life;
                const fraction = emitter.frameCurve.length ? evalCurve(emitter.frameCurve, phase) : phase;
                const atlasPhase = (fraction * emitter.cycles) % 1;
                const frame = Math.min(emitter.frames.length - 1, Math.floor(atlasPhase * emitter.frames.length));
                mesh.material.map = emitter.frames[frame];
                mesh.material.opacity = 1;
                mesh.visible = this.visible = true;
            }
        }
    }
}

function curveScalar(curve, fallback) {
    if (!curve) return fallback;
    const scalar = Number(curve.scalar);
    if (Number.isFinite(scalar)) return scalar;
    const minimum = Number(curve.minScalar);
    return Number.isFinite(minimum) ? minimum : fallback;
}

export function particleActivationWindows(timeline, node) {
    let windows = null;
    for (let parent = node; parent; parent = parent.parent) {
        const tracks = timeline.activationTargets.get(parent);
        if (!tracks?.length) continue;
        const clips = effectWindows(tracks, parent.userData?.goId);
        windows = windows ? intersectWindows(windows, clips) : clips;
    }
    return windows?.length ? windows : [{ start: 0, end: Infinity }];
}

function particleBursts(emission, limit) {
    return (emission.m_Bursts || []).flatMap((burst, burstIndex) => {
        const count = Math.max(0, Math.floor(curveScalar(burst.countCurve, 0)));
        return Array.from({ length: Math.min(count, limit) }, (_, index) => ({
            time: Number(burst.time) || 0,
            birth: `${burstIndex}:${index}`,
        }));
    }).slice(0, limit);
}

function particleStateAt(emitter, time, index) {
    const emissionTime = time - emitter.delay;
    for (const window of emitter.windows) {
        if (index < emitter.continuousCount) {
            const particle = particleAt(emissionTime, window, index, emitter.rate, emitter.life, emitter.continuousCount);
            if (particle) return { ...particle, window };
            continue;
        }
        const burst = emitter.bursts[index - emitter.continuousCount];
        if (!burst) continue;
        const age = emissionTime - window.start - burst.time;
        if (age >= 0 && age < emitter.life && emissionTime < window.end) {
            return { age, phase: age / emitter.life, birth: burst.birth, window };
        }
    }
    return null;
}

export function particleSystemActiveAt(row, time, windows) {
    const main = row.data.InitialModule;
    const emission = row.data.EmissionModule;
    const life = Math.max(0, curveScalar(main.startLifetime, 0));
    const delay = Math.max(0, curveScalar(row.data.startDelay, 0));
    const limit = Math.min(128, Math.max(1, Number(main.maxNumParticles) || 1));
    const rate = Math.max(0, curveScalar(emission.rateOverTime, 0));
    const continuousCount = Math.min(limit, Math.ceil(rate * life));
    const bursts = particleBursts(emission, limit);
    const count = Math.min(limit, continuousCount + bursts.length);
    const emitter = { windows, life, delay, rate, continuousCount, bursts };
    for (let index = 0; index < count; index++) {
        if (particleStateAt(emitter, time, index)) return true;
    }
    return false;
}

function particleEmitter(row, node, timeline) {
    const main = row.data.InitialModule;
    const emission = row.data.EmissionModule;
    const limit = Math.min(128, Math.max(1, Number(main.maxNumParticles) || 1));
    const life = Math.max(0.001, curveScalar(main.startLifetime, 1));
    const rate = Math.max(0, curveScalar(emission.rateOverTime, 0));
    const continuousCount = Math.min(limit, Math.ceil(rate * life));
    const bursts = particleBursts(emission, limit);
    return {
        row, node,
        windows: particleActivationWindows(timeline, node),
        life,
        delay: Math.max(0, curveScalar(row.data.startDelay, 0)),
        rate,
        continuousCount,
        bursts,
        count: Math.min(limit, continuousCount + bursts.length),
        size: Math.max(0, curveScalar(main.startSize, 1)),
        shape: row.data.ShapeModule,
        speed: Math.max(0, curveScalar(main.startSpeed, 0)),
        mode: row.renderer.m_RenderMode,
        lastScale: null,
        lastVisible: null,
    };
}

function particleColor(row) {
    const color = row.data.InitialModule.startColor?.minColor || {};
    const component = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;
    return {
        rgb: [component(color.r, 1), component(color.g, 1), component(color.b, 1)],
        alpha: component(color.a, 1),
    };
}

export class LiveSceneParticleSystems {
    static async load(timeline, camera, base, unit) {
        const [response, texture] = await Promise.all([
            fetch(base + 'particle-inspect.json'),
            loadImage(base + 'particles/tx_Lv_173_Solid01.png').catch(() => null),
        ]);
        if (!response.ok) throw new Error(`particle-inspect.json (HTTP ${response.status})`);
        const rows = await response.json();
        return new LiveSceneParticleSystems(timeline, camera, rows, texture, unit);
    }

    constructor(timeline, camera, rows, image, unit) {
        this.timeline = timeline;
        this.camera = camera;
        this.unit = unit;
        this.meshEmitters = [];
        this.spriteEmitters = [];
        this.cameraWorld = new THREE.Quaternion();
        this.parentWorldInverse = new THREE.Quaternion();
        this.billboardWorld = new THREE.Quaternion();
        this.localBillboard = new THREE.Quaternion();
        this.horizontalWorld = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
        this.rotation = new THREE.Quaternion();
        this.offset = new THREE.Vector3();
        this.shapeScale = new THREE.Vector3();
        this.shapePosition = new THREE.Vector3();
        this.stats = { mesh: 0, billboard: 0, missingNodes: 0 };

        const texture = image ? imageTexture(image) : null;
        for (const row of rows) {
            if (!row.renderer || !row.renderer.m_Enabled) continue;
            const node = timeline.nodeByGo.get(row.go);
            if (!node) {
                this.stats.missingNodes += 1;
                continue;
            }
            const emitter = particleEmitter(row, node, timeline);
            if (emitter.mode === 4 && node.userData?.particleSystemRenderer) {
                this.meshEmitters.push(emitter);
                this.stats.mesh += 1;
                continue;
            }
            if (![0, 1].includes(emitter.mode) || !texture || !emitter.count) continue;
            const { rgb, alpha } = particleColor(row);
            emitter.sprites = Array.from({ length: emitter.count }, () => {
                const material = new THREE.MeshBasicMaterial({
                    map: texture,
                    color: new THREE.Color(...rgb),
                    transparent: true,
                    opacity: alpha,
                    depthTest: true,
                    depthWrite: false,
                    side: THREE.DoubleSide,
                    toneMapped: false,
                    blending: THREE.AdditiveBlending,
                });
                const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
                mesh.visible = false;
                mesh.renderOrder = 1200;
                node.add(mesh);
                return mesh;
            });
            this.spriteEmitters.push(emitter);
            this.stats.billboard += 1;
        }
    }

    reset() {
        for (const emitter of this.meshEmitters) {
            if (emitter.lastScale) emitter.node.scale.copy(emitter.lastScale);
            if (emitter.lastVisible !== null) emitter.node.visible = emitter.lastVisible;
            emitter.lastScale = null;
            emitter.lastVisible = null;
        }
    }

    update(time) {
        this.camera.getWorldQuaternion(this.cameraWorld);
        for (const emitter of this.meshEmitters) {
            const { node } = emitter;
            emitter.lastScale = node.scale.clone();
            emitter.lastVisible = node.visible;
            const active = particleSystemActiveAt(emitter.row, time, emitter.windows);
            node.visible = node.visible && active;
            if (active) node.scale.multiplyScalar(emitter.size);
        }

        for (const emitter of this.spriteEmitters) {
            const { node, shape } = emitter;
            node.updateWorldMatrix(true, false);
            node.getWorldQuaternion(this.parentWorldInverse).invert();
            this.billboardWorld.copy(emitter.mode === 1 ? this.horizontalWorld : this.cameraWorld);
            this.localBillboard.multiplyQuaternions(this.parentWorldInverse, this.billboardWorld);
            const scale = shape?.m_Scale || { x: 1, y: 1, z: 1 };
            this.shapeScale.set(Number(scale.x) || 0, Number(scale.y) || 0, Number(scale.z) || 0);
            const pos = shape?.m_Position || { x: 0, y: 0, z: 0 };
            this.shapePosition.set(-Number(pos.x || 0), Number(pos.y || 0), Number(pos.z || 0));
            for (let index = 0; index < emitter.sprites.length; index++) {
                const mesh = emitter.sprites[index];
                const particle = particleStateAt(emitter, time, index);
                mesh.visible = false;
                if (!particle || !isShown(node)) continue;

                const seed = Math.imul(emitter.row.go, 8191) + Math.imul(index, 13) + Math.round(particle.window.start * 6000);
                this.offset.set(
                    (2 * randomFraction(seed) - 1) * this.shapeScale.x,
                    (2 * randomFraction(seed + 1) - 1) * this.shapeScale.y,
                    (2 * randomFraction(seed + 2) - 1) * this.shapeScale.z,
                );
                if (shape?.type !== 5) this.offset.multiplyScalar(0.5);
                this.offset.add(this.shapePosition);
                this.offset.z += emitter.speed * particle.age;
                mesh.position.copy(this.offset);
                mesh.quaternion.copy(this.localBillboard);
                this.rotation.setFromAxisAngle(new THREE.Vector3(0, 0, 1), curveScalar(emitter.row.data.InitialModule.startRotation, 0));
                mesh.quaternion.multiply(this.rotation);
                mesh.scale.setScalar(emitter.size);
                mesh.visible = true;
            }
        }
    }
}

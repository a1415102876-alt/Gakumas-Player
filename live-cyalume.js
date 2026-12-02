// Audience glow sticks for an exported SCSP Live.
//
// The game spawns them at runtime from the audience blocks (quads under
// kyakuseki_*) and their seat grids (export_audience.py): nYokos seats across
// per section with aisles between, nTates rows per section, all facing the
// block's lookAt. Their shader (cyamovebb) is not in the export, so this is an
// approximation: one glowing, camera-facing stick per seat, waved by the
// Live's Cyalume clips (184 BPM, two beats per clip): 3/4 swing left/right,
// 34 pumps on every beat, 22/42/45 roll a wave across the hall, others sway.
import * as THREE from './vendor/three/build/three.module.js';

// Mostly pink and red with white and a little cyan, as the MV's crowd reads.
const PALETTE = ['#ff5c8a', '#ff8fb3', '#ff3d6e', '#ffd0e0', '#ffffff', '#ffffff', '#ffb3c8', '#9fe3ff'];
const HOLD_HEIGHT = 1.15; // metres above the seat plane
const STICK_LENGTH = 0.25;
const STICK_WIDTH = 0.05; // includes the glow around the core

const VERTEX = /* glsl */`
attribute vec3 seat;
attribute vec3 side;
attribute vec2 corner;
attribute vec4 tint;
attribute float phase;
uniform float gkTime;
uniform float gkMode;
uniform float gkClip;
uniform float gkLength;
uniform float gkWidth;
varying vec2 vCorner;
varying vec4 vTint;
const float PI = 3.14159265;
void main() {
    // Stick angle from the clip pattern: positive leans towards +side.
    float swing = 0.0;
    float lean = 0.0;
    if (gkMode < 0.5) {
        swing = 0.25 * sin(gkTime * 1.9 + phase * 6.2831);
    } else if (abs(gkMode - 3.0) < 0.5) {
        swing = mix(-0.6, 0.6, smoothstep(0.0, 1.0, gkClip));
    } else if (abs(gkMode - 4.0) < 0.5) {
        swing = mix(0.6, -0.6, smoothstep(0.0, 1.0, gkClip));
    } else if (abs(gkMode - 34.0) < 0.5) {
        lean = 0.5 * sin(gkClip * PI);
        swing = 0.08 * sin(phase * 6.2831);
    } else if (abs(gkMode - 22.0) < 0.5 || abs(gkMode - 42.0) < 0.5 || abs(gkMode - 45.0) < 0.5) {
        swing = 0.55 * sin(gkTime * 4.8 - seat.x * 0.02 - seat.z * 0.02);
    } else {
        swing = 0.3 * sin(gkTime * 2.4 + phase * 6.2831);
    }
    vec3 up = vec3(0.0, 1.0, 0.0);
    vec3 forward = normalize(cross(side, up));
    vec3 axis = normalize(up * cos(swing) * cos(lean) + side * sin(swing) + forward * sin(lean));
    vec3 base = seat;
    vec3 tip = base + axis * gkLength;
    vec3 point = mix(base, tip, corner.y);
    vec4 world = modelMatrix * vec4(point, 1.0);
    vec3 axisWorld = normalize(mat3(modelMatrix) * axis);
    vec3 toCamera = normalize(cameraPosition - world.xyz);
    vec3 across = normalize(cross(axisWorld, toCamera));
    float scale = length(modelMatrix[0].xyz);
    world.xyz += across * corner.x * gkWidth * 0.5 * scale;
    gl_Position = projectionMatrix * viewMatrix * world;
    vCorner = corner;
    vTint = tint;
}`;

const FRAGMENT = /* glsl */`
uniform float gkBrightness;
varying vec2 vCorner;
varying vec4 vTint;
void main() {
    // Bright core along the stick, soft glow to the sides and the ends.
    float across = abs(vCorner.x);
    float along = abs(vCorner.y * 2.0 - 1.0);
    float core = smoothstep(0.35, 0.0, across) * smoothstep(1.0, 0.75, along);
    float glow = pow(max(1.0 - across, 0.0), 2.0) * smoothstep(1.0, 0.4, along) * 0.45;
    float amount = core + glow;
    if (amount < 0.003) discard;
    vec3 color = vTint.rgb * gkBrightness * amount;
    gl_FragColor = vec4(color, 0.0);
}`;

function seatOffsets(counts, isle) {
    // Seat centres along one axis in [0, 1], aisles of `isle` seats between sections.
    const sections = counts.filter(count => count > 0);
    const units = sections.reduce((sum, count) => sum + count, 0) + Math.max(0, sections.length - 1) * isle;
    if (!(units > 0)) return [];
    const offsets = [];
    let cursor = 0;
    sections.forEach((count, index) => {
        for (let seat = 0; seat < count; seat += 1) offsets.push((cursor + seat + 0.5) / units);
        cursor += count + (index < sections.length - 1 ? isle : 0);
    });
    return offsets;
}

function random(seed) {
    const x = Math.sin(seed * 12.9898) * 43758.5453;
    return x - Math.floor(x);
}

/**
 * Build the glow sticks. `root` is the converted stage (scaled by `unit`
 * world units per metre); `data` is audience.json. Returns the mesh, already
 * attached under the audience root so the timeline's Audience_ON track
 * shows and hides it, plus a per-frame update(time, clip).
 */
export function createCyalume(root, data, { unit = 1 } = {}) {
    const byGo = new Map();
    root.traverse(node => { if (node.userData?.goId != null) byGo.set(node.userData.goId, node); });
    root.updateMatrixWorld(true);
    const rootInverse = root.matrixWorld.clone().invert();
    const seats = [];
    const sides = [];
    const tints = [];
    const phases = [];
    let parent = null;
    const palette = PALETTE.map(hex => new THREE.Color(hex).convertSRGBToLinear());
    for (const block of data?.blocks || []) {
        const node = byGo.get(block.go);
        if (!node) continue;
        const mesh = node.isMesh ? node : node.children.find(child => child.isMesh);
        const position = mesh?.geometry?.attributes?.position;
        if (!position || position.count < 4) continue;
        parent ||= findAudienceRoot(node);
        // Quad corners in stage-root space (metres).
        const corners = [0, 1, 2, 3].map(index => new THREE.Vector3().fromBufferAttribute(position, index).applyMatrix4(mesh.matrixWorld).applyMatrix4(rootInverse));
        const centre = corners.reduce((sum, corner) => sum.add(corner), new THREE.Vector3()).multiplyScalar(0.25);
        const lookNode = byGo.get(block.lookAt);
        const look = lookNode ? lookNode.getWorldPosition(new THREE.Vector3()).applyMatrix4(rootInverse) : new THREE.Vector3();
        const toStage = look.clone().sub(centre).setY(0).normalize();
        // Order the corners as a grid: a = origin, b along one edge, d along the other.
        const [a, b, c, d] = orderQuad(corners);
        const edge1 = b.clone().sub(a);
        const edge2 = d.clone().sub(a);
        // The edge running across the audience is the one most perpendicular to the stage.
        const acrossFirst = Math.abs(edge1.clone().normalize().dot(toStage)) < Math.abs(edge2.clone().normalize().dot(toStage));
        const across = acrossFirst ? edge1 : edge2;
        const rows = acrossFirst ? edge2 : edge1;
        const side = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), toStage).normalize();
        const xs = seatOffsets(block.nYokos, block.isleX);
        const zs = seatOffsets(block.nTates, block.isleZ);
        for (const u of xs) {
            for (const v of zs) {
                const seat = a.clone().addScaledVector(across, u).addScaledVector(rows, v);
                seat.y += HOLD_HEIGHT;
                const seed = seats.length / 3 + block.go * 0.37;
                seats.push(seat.x, seat.y, seat.z);
                sides.push(side.x, side.y, side.z);
                const color = palette[Math.floor(random(seed) * palette.length) % palette.length];
                tints.push(color.r, color.g, color.b, 1);
                phases.push(random(seed + 1.7));
            }
        }
    }
    const count = seats.length / 3;
    if (!count) return null;
    const geometry = new THREE.BufferGeometry();
    const corner = new Float32Array(count * 4 * 2);
    const seat = new Float32Array(count * 4 * 3);
    const sideAttr = new Float32Array(count * 4 * 3);
    const tint = new Float32Array(count * 4 * 4);
    const phase = new Float32Array(count * 4);
    const index = new Uint32Array(count * 6);
    const quad = [[-1, 0], [1, 0], [1, 1], [-1, 1]];
    for (let i = 0; i < count; i += 1) {
        for (let k = 0; k < 4; k += 1) {
            const vertex = i * 4 + k;
            corner.set(quad[k], vertex * 2);
            seat.set(seats.slice(i * 3, i * 3 + 3), vertex * 3);
            sideAttr.set(sides.slice(i * 3, i * 3 + 3), vertex * 3);
            tint.set(tints.slice(i * 4, i * 4 + 4), vertex * 4);
            phase[vertex] = phases[i];
        }
        index.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(seat, 3)); // bounds only
    geometry.setAttribute('seat', new THREE.BufferAttribute(seat, 3));
    geometry.setAttribute('side', new THREE.BufferAttribute(sideAttr, 3));
    geometry.setAttribute('corner', new THREE.BufferAttribute(corner, 2));
    geometry.setAttribute('tint', new THREE.BufferAttribute(tint, 4));
    geometry.setAttribute('phase', new THREE.BufferAttribute(phase, 1));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    geometry.computeBoundingSphere();
    const uniforms = {
        gkTime: { value: 0 },
        gkMode: { value: 0 },
        gkClip: { value: 0 },
        gkLength: { value: STICK_LENGTH },
        gkWidth: { value: STICK_WIDTH },
        gkBrightness: { value: 0.9 },
    };
    const material = new THREE.ShaderMaterial({
        uniforms,
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
        toneMapped: false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'live-cyalume';
    mesh.frustumCulled = false;
    mesh.renderOrder = 3600; // Cyalume materials' render queue
    // Seats are in stage-root space; the root carries the metre scale.
    const holder = parent || root;
    holder.updateMatrixWorld(true);
    const toHolder = holder.matrixWorld.clone().invert().multiply(root.matrixWorld);
    toHolder.decompose(mesh.position, mesh.quaternion, mesh.scale);
    holder.add(mesh);
    return {
        mesh,
        count,
        /** `clip` = { id, local, duration } of the active Cyalume clip, or null. */
        update(time, clip) {
            uniforms.gkTime.value = time;
            uniforms.gkMode.value = clip?.id ?? 0;
            uniforms.gkClip.value = clip && clip.duration > 0 ? Math.min(1, Math.max(0, clip.local / clip.duration)) : 0;
        },
        setBrightness(value) { uniforms.gkBrightness.value = value; },
    };
}

function findAudienceRoot(node) {
    let found = null;
    for (let current = node; current; current = current.parent) if (/^kyakuseki_005/.test(current.name)) found = current;
    return found;
}

/** Corners as a, b, c, d around the quad (a-b and a-d are edges). */
function orderQuad(corners) {
    const [a, ...rest] = corners;
    // The corner farthest from a is opposite it.
    let far = 0;
    rest.forEach((corner, index) => { if (corner.distanceTo(a) > rest[far].distanceTo(a)) far = index; });
    const c = rest[far];
    const others = rest.filter((_, index) => index !== far);
    return [a, others[0], c, others[1]];
}

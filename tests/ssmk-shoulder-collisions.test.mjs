import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { skipsConfiguredHairRootCollider } from '../gakumas-secondary-motion.js';

const variants = ['ssmk-cstm-0000', 'ssmk-schl-0000', 'ssmk-cstm-0009'];

test('Sumika profiles match resource-manifest.json and apply 2026-11-19 hair contact rules', async () => {
    const manifest = JSON.parse(await readFile(new URL('../resource-manifest.json', import.meta.url)));
    for (const variant of variants) {
        const key = `secondary-motion-profiles/${variant}.json`;
        const bytes = await readFile(new URL(`../${key}`, import.meta.url));
        const profile = JSON.parse(bytes);
        const sideHair = profile.springs.filter(spring => /^(Left|Right)SideHair\d+_S(?:_End)?$/.test(spring.bone));
        assert.ok(sideHair.length, `${variant} has side hair`);
        if (variant === 'ssmk-cstm-0000') {
            for (const spring of sideHair) {
                const side = spring.bone.startsWith('Left') ? 'Left' : 'Right';
                assert.equal(skipsConfiguredHairRootCollider(spring.bone, `${side}Shoulder`, profile), true, `${variant}: ${spring.bone} is excluded`);
                assert.equal(skipsConfiguredHairRootCollider(spring.bone, 'Spine2', profile), true, `${variant}: ${spring.bone} keeps its Spine2 exclusion`);
            }
            for (const side of ['Left', 'Right']) {
                assert.equal(skipsConfiguredHairRootCollider(`${side}BackHair1_S`, `${side}Shoulder`, profile), true);
            }
        } else {
            // 2026-11-19: school uniform and Solo1 collide with Spine2 and the
            // shoulders on the particle's previous contact side instead of skipping them.
            for (const bone of ['RightSubHair1_S', 'LeftBackHair1_S', 'RightSideHair1_S', 'RightSideHair4_S', 'LeftSideHair1_S', 'RightSideSubHair4_S_End']) {
                for (const collider of ['Spine2', 'LeftShoulder', 'RightShoulder']) {
                    assert.equal(skipsConfiguredHairRootCollider(bone, collider, profile), false, `${variant}: ${bone} vs ${collider}`);
                }
            }
            for (const collider of ['Spine2', 'LeftShoulder', 'RightShoulder', 'Neck']) {
                assert.ok(profile.hairContactHistoryColliders.includes(collider), `${variant}: ${collider} uses contact history`);
            }
            assert.equal(profile.stableHairContacts, true, `${variant}: stableHairContacts enabled`);
        }
        assert.equal(manifest.assets[key].delivery, 'frontend', `${key} delivered from frontend`);
        assert.equal(manifest.assets[key].size, bytes.length);
        assert.equal(manifest.assets[key].hash, createHash('sha256').update(bytes).digest('hex'));
    }
});

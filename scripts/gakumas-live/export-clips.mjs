// Optional automation. The player itself has no Playwright dependency.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';

const [listPath, output, origin = 'http://127.0.0.1:4173'] = process.argv.slice(2);
if (!listPath || !output || !/^http:\/\/(localhost|127\.0\.0\.1):\d+\/?$/.test(origin)) {
    throw new Error('Usage: node scripts/gakumas-live/export-clips.mjs clips.json output-directory [http://127.0.0.1:4173]');
}
const clips = JSON.parse((await fs.readFile(listPath, 'utf8')).replace(/^\uFEFF/, ''));
if (!Array.isArray(clips) || !clips.length) throw new Error('需要一个非空的片段列表');
const destinations = new Set();
for (const [i, item] of clips.entries()) {
    if (!/^[a-z0-9_-]+$/i.test(item?.id || '') || !/^[a-z0-9_-]+$/i.test(item?.name || '')
        || ![item.start, item.end].every(Number.isFinite) || item.start < 0 || item.end <= item.start) {
        throw new Error('无效片段 #' + (i + 1));
    }
    const key = item.name.toLowerCase();
    if (destinations.has(key)) throw new Error('重名片段 ' + item.name);
    destinations.add(key);
}
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({
    channel: process.env.LIVE_BROWSER || 'chrome', headless: true,
    args: ['--enable-gpu', '--disable-background-timer-throttling', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])],
});
try {
    for (const { id, start, end, name, costume, quality } of clips) {
        const target = path.resolve(output, name + '.mp4');
        const exists = await fs.stat(target).catch(error => { if (error.code !== 'ENOENT') throw error; });
        if (exists) { console.log('保留现有文件', target); continue; }
        const page = await browser.newPage({ viewport: { width: 1280, height: 776 }, acceptDownloads: true });
        try {
            const url = new URL('/gakumas-live-player.html', origin);
            url.searchParams.set('data', './output/gakumas-live/' + id + '/');
            if (costume) url.searchParams.set('costume', costume);
            if (quality === 'high') url.searchParams.set('quality', quality);
            console.log('载入', name, start, end);
            await page.goto(url.href, { waitUntil: 'commit' });
            await page.waitForFunction(() => typeof window.gakumasLive?.exportVideo === 'function', null, { timeout: 180000 });
            const plan = await page.evaluate(range => window.gakumasLive.exportVideo(range), { start, end });
            const [download] = await Promise.all([page.waitForEvent('download'), page.click('#glDownload')]);
            const source = await download.path();
            await fs.copyFile(source, target, fs.constants.COPYFILE_EXCL);
            console.log('完成', name, plan.frameCount, '帧');
        } catch (error) {
            const message = await page.locator('#glStatus').textContent({ timeout: 1000 }).catch(() => '');
            console.error('失败', name, message, error.message);
            process.exitCode = 1;
        } finally {
            await page.close();
        }
    }
} finally {
    await browser.close();
}

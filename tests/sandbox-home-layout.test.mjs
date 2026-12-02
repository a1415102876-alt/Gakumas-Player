import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { installSandboxResponsiveLayout } from '../sandbox/sandbox-layout.js';

function createRoot() {
  const classes = new Set();
  return {
    classList: {
      add(name) { classes.add(name); },
      remove(name) { classes.delete(name); },
      toggle(name, force) {
        if (force) classes.add(name);
        else classes.delete(name);
        return force;
      },
      contains(name) { return classes.has(name); },
    },
  };
}

test('adds desktop class when the root container is wide and landscape', () => {
  const root = createRoot();
  let observerCallback;
  const observer = class {
    constructor(callback) { observerCallback = callback; }
    observe() {}
    disconnect() {}
  };

  const layout = installSandboxResponsiveLayout(root, { ResizeObserver: observer });
  observerCallback([{ contentRect: { width: 1280, height: 720 } }]);

  assert.equal(root.classList.contains('is-desktop-layout'), true);
  layout.disconnect();
});

test('removes desktop class when the root container returns to a phone shape', () => {
  const root = createRoot();
  let observerCallback;
  const observer = class {
    constructor(callback) { observerCallback = callback; }
    observe() {}
    disconnect() {}
  };

  const layout = installSandboxResponsiveLayout(root, { ResizeObserver: observer });
  observerCallback([{ contentRect: { width: 1280, height: 720 } }]);
  observerCallback([{ contentRect: { width: 540, height: 960 } }]);

  assert.equal(root.classList.contains('is-desktop-layout'), false);
  layout.disconnect();
});

test('disconnect prevents later resize callbacks from changing the class', () => {
  const root = createRoot();
  let observerCallback;
  let disconnected = false;
  const observer = class {
    constructor(callback) { observerCallback = callback; }
    observe() {}
    disconnect() { disconnected = true; }
  };

  const layout = installSandboxResponsiveLayout(root, { ResizeObserver: observer });
  layout.disconnect();
  assert.equal(disconnected, true);
  observerCallback([{ contentRect: { width: 1280, height: 720 } }]);

  assert.equal(root.classList.contains('is-desktop-layout'), false);
});

test('defines desktop overlay rules without replacing the phone root sizing', () => {
  const css = fs.readFileSync(new URL('../sandbox-home.css', import.meta.url), 'utf8');

  assert.match(css, /\.sandbox-home-app\.is-desktop-layout\s*\{/);
  assert.match(css, /\.sandbox-home-app\.is-desktop-layout\s+\.sandbox-stage-wrap/);
  assert.match(css, /\.sandbox-home-app\.is-desktop-layout\s+\.sandbox-stage\s*\{[\s\S]*aspect-ratio:\s*auto/);
  assert.match(css, /\.sandbox-home-app\.is-desktop-layout\s*\{[\s\S]*height:\s*100dvh/);
  assert.match(css, /\.sandbox-home-app\.is-desktop-layout\s+\.sandbox-topbar/);
  assert.match(css, /\.sandbox-home-app\.is-desktop-layout\s+\.sandbox-bottom-nav/);
  assert.match(css, /\.sandbox-home-app\.is-desktop-layout\s+\.sandbox-panel/);
  assert.match(css, /\.sandbox-home-app\.is-desktop-layout\s+\.sandbox-map-canvas/);
  assert.match(css, /\.sandbox-home-app\.is-desktop-layout\s+\.sandbox-dialogue-card\s*\{[\s\S]*min-height:\s*168px/);
  assert.match(css, /\.sandbox-home-app\.is-desktop-layout\s+\.sandbox-dialogue-stack\s*\{[\s\S]*bottom:\s*calc\(15%\s*-\s*108px\)/);
  assert.match(css, /\.sandbox-home-app\.is-desktop-layout\s+\.sandbox-dialogue-stack\s*\{[\s\S]*width:\s*78%/);
  assert.match(css, /--sandbox-dialogue-font-size:\s*23px/);
  assert.match(css, /\.sandbox-home-app\.is-desktop-layout\s+\.sandbox-dialogue-card\s+p\s*\{[\s\S]*font-size:\s*var\(--sandbox-dialogue-font-size,\s*23px\)/);
  assert.match(css, /\.sandbox-dialogue-card\s*\{[\s\S]*background:\s*rgba\(255,\s*253,\s*247,\s*\.9\)/);
  assert.match(css, /\.sandbox-dialogue-card\s*\{[\s\S]*backdrop-filter:\s*blur\(12px\)/);
  assert.doesNotMatch(css, /is-weird-script/);
  assert.match(css, /\.sandbox-home-app\.is-desktop-layout\s+\.sandbox-bottom-nav\s*\{[\s\S]*top:\s*50%[\s\S]*flex-direction:\s*column/);
  assert.match(css, /\.sandbox-home-app\.is-desktop-layout\s+\.sandbox-bottom-nav\s+button\s*\{[\s\S]*width:\s*100%/);
  assert.match(css, /width:\s*min\(100vw,\s*calc\(100svh\s*\*\s*9\s*\/\s*16\),\s*540px\)/);
});

test('settings markup exposes a saved horizontal dialogue font-size control', () => {
  const html = fs.readFileSync(new URL('../sandbox-home.html', import.meta.url), 'utf8');
  assert.match(html, /id="sandboxDialogueFontSize"[^>]*type="range"/);
  assert.match(html, /id="sandboxDialogueFontSizeValue"/);
  assert.match(html, /sandbox-home\.js\?v=20261202-profile-bytes/);
});

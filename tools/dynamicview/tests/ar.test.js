import assert from 'node:assert/strict';
import test from 'node:test';
import { sceneViewerFallback, sceneViewerIntent } from '../public/app/ar.js';

const page = 'https://thanhtech.cloud/DynamicView_3DGS/';

test('Scene Viewer receives the exact hosted GLB and returns to the viewer on fallback', () => {
  const intent = sceneViewerIntent({ type: 'glb', name: 'Tượng 3D', url: './asset.glb?v=1&size=3' }, page);
  const [base, action] = intent.split('#Intent;');
  const model = new URL(base);
  assert.equal(model.host, 'arvr.google.com');
  assert.equal(model.searchParams.get('file'), page + 'asset.glb?v=1&size=3');
  assert.equal(model.searchParams.get('title'), 'Tượng 3D');
  assert.equal(model.searchParams.get('mode'), 'ar_only');
  assert.ok(action.includes('package=com.google.ar.core;'));
  assert.ok(action.includes('S.browser_fallback_url=' + encodeURIComponent(page + sceneViewerFallback) + ';'));
});

test('the native Android intent is only for hosted HTTPS GLB', () => {
  for (const [type, url] of [
    ['usdz', './asset.usdz'], ['ply', './asset.ply'],
    ['glb', 'blob:https://thanhtech.cloud/local'], ['glb', 'http://example.com/a.glb'],
    ['glb', 'https://name:password@example.com/a.glb']
  ]) {
    assert.equal(sceneViewerIntent({ type, name: 'Asset', url }, page), null);
  }
});

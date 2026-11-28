export const sceneViewerFallback = '#ar-scene-unavailable';
export const usdzMime = 'model/vnd.usdz+zip';

export function sceneViewerIntent(model, page) {
  if (model?.type !== 'glb') return null;
  const source = new URL(model.url, page);
  // Scene Viewer runs outside the browser and needs a network URL.
  if (source.protocol !== 'https:' || source.username || source.password) return null;
  const fallback = new URL(page);
  fallback.hash = sceneViewerFallback;
  const query = new URLSearchParams({ file: source.href, mode: 'ar_only', title: model.name });
  return 'intent://arvr.google.com/scene-viewer/1.0?' + query
    + '#Intent;scheme=https;package=com.google.ar.core;action=android.intent.action.VIEW;S.browser_fallback_url='
    + encodeURIComponent(fallback.href) + ';end;';
}

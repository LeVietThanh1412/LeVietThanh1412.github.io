import { Stage } from './stage.js';
import { sceneViewerFallback, sceneViewerIntent, usdzMime } from './ar.js';

const byId = (id) => document.getElementById(id);
const standalone = document.documentElement.dataset.runtime === 'static';
const viewport = byId('viewport');
const fileInput = byId('model-file');
const uploadArea = byId('upload');
const follow = byId('follow');
const shareDialog = byId('share-dialog');
const arDialog = byId('ar-dialog');
const arStatus = byId('ar-status');
const quickLook = byId('quick-look');
const arButton = byId('ar');
const nativeAR = byId('ar-native');
const arOptions = byId('ar-options-button');
const sceneViewer = byId('scene-viewer');
const quickLookSupported = quickLook.relList.supports('ar');
const androidSceneViewer = /android/i.test(navigator.userAgent) && /Chrome\//.test(navigator.userAgent)
  && !/;\s*wv\)/.test(navigator.userAgent);
const modelList = byId('model-list');
const stageMessage = byId('stage-message');
const lightingToggle = byId('lighting-toggle');
const lightingPanel = byId('lighting-panel');
const movePad = byId('move-pad');
const movePadToggle = byId('move-pad-toggle');
const touchPrimary = matchMedia('(pointer: coarse)');
const descriptions = { mesh: 'Lưới 3D', splats: 'Gaussian Splatting', points: 'Đám mây điểm' };
const symbols = { glb: '◇', usdz: '▱', ply: '⁙', splat: '⁙', ksplat: '⁙', spz: '⁙' };
let config;
let snapshot;
let stage;
let desiredId;
let controller;
let movePadOpen = false;
let uploadInProgress = false;
let quickPackage;
let webXRSupported = false;
let sceneViewerBlocked = false;
let arLaunching = false;
let noticeTimer;
let socket;
let reconnectDelay = 500;
let lastList = '';

function notice(message) {
  const element = byId('notice');
  element.textContent = message;
  element.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { element.hidden = true; }, 4500);
}

function stageStatus(message = '') {
  stageMessage.hidden = !message;
  stageMessage.textContent = message;
}

function connection(live, peers) {
  const element = byId('connection');
  element.classList.toggle('live', live);
  const label = live ? `${peers} thiết bị online` : 'Đang kết nối lại';
  if (element.lastElementChild.textContent !== label) element.lastElementChild.textContent = label;
}

function renderNavigation() {
  const mode = stage?.mode ?? 'orbit';
  const touch = touchPrimary.matches;
  byId('orbit').setAttribute('aria-pressed', mode === 'orbit');
  arButton.setAttribute('aria-pressed', mode !== 'orbit');
  movePadToggle.hidden = mode !== 'orbit' || !stage?.asset;
  movePad.hidden = movePadToggle.hidden || !movePadOpen;
  movePadToggle.setAttribute('aria-expanded', !movePad.hidden);
  byId('view-label').textContent = mode === 'camera' ? 'CAMERA LIVE' : 'PERSPECTIVE';
  if (touch) {
    byId('view-hint').textContent = movePad.hidden ? 'Kéo để xoay · Hai ngón để dịch hoặc chụm zoom'
      : 'Kéo để xoay · Giữ phím trên màn hình để di chuyển';
  } else {
    byId('view-hint').textContent = mode === 'orbit' ? 'WASD / ↑ ↓ ← → để di chuyển · Kéo để xoay · Cuộn để zoom'
      : 'Kéo để xoay · Cuộn để zoom';
  }
}

function modeChanged(mode) {
  renderNavigation();
  renderAR();
  showLighting(false);
  if (mode === 'xr') controller?.abort();
  if (mode === 'orbit' && snapshot && desiredId !== stage.asset?.id) showModel(desiredId);
}

function formatSize(bytes) {
  const unit = bytes < 1024 * 1024 ? 1024 : 1024 * 1024;
  return `${new Intl.NumberFormat('vi', { maximumFractionDigits: 1 }).format(bytes / unit)} ${unit === 1024 ? 'KiB' : 'MiB'}`;
}

function markSelection() {
  for (const button of modelList.children) {
    button.setAttribute('aria-pressed', button.dataset.id === desiredId);
    const shared = !standalone && button.dataset.id === snapshot?.activeId;
    button.lastElementChild.hidden = !shared;
    button.title = shared ? 'Model máy tính đang chia sẻ' : '';
  }
  byId('shared-indicator').hidden = standalone || !stage?.asset || stage.asset.id !== snapshot?.activeId;
}

function renderLibrary() {
  const { models } = snapshot;
  const list = models.map((model) => model.id).join(',');
  if (list !== lastList) {
    lastList = list;
    byId('library-count').textContent = models.length;
    const items = models.map((model) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'model-button';
      button.dataset.id = model.id;
      const icon = document.createElement('span');
      icon.className = `model-symbol ${model.type}`;
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = symbols[model.type];
      const metadata = document.createElement('span');
      metadata.className = 'model-item';
      const title = document.createElement('strong');
      title.textContent = model.name;
      const description = document.createElement('small');
      description.textContent = `${model.type.toUpperCase()} · ${formatSize(model.size)}`;
      metadata.append(title, description);
      const dot = document.createElement('span');
      dot.className = 'model-dot';
      dot.setAttribute('aria-hidden', 'true');
      button.append(icon, metadata, dot);
      button.addEventListener('click', () => selectModel(model.id));
      return button;
    });
    modelList.replaceChildren(...items);
  }
  markSelection();
}

function update(data) {
  snapshot = data;
  if (!desiredId || config.host || follow.checked) {
    if (desiredId !== data.activeId) showModel(data.activeId);
  }
  renderLibrary();
}

function connect() {
  const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
  socket = new WebSocket(`${scheme}//${location.host}/ws`);
  socket.addEventListener('message', (event) => {
    const data = JSON.parse(event.data);
    reconnectDelay = 500;
    connection(true, data.peers);
    update(data);
  });
  socket.addEventListener('close', () => {
    connection(false);
    setTimeout(connect, reconnectDelay);
    reconnectDelay = Math.min(reconnectDelay * 2, 8000);
  });
}

async function request(url, options) {
  const response = await fetch(url, options);
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || `Máy chủ trả mã ${response.status}.`);
  return body;
}

async function selectModel(id) {
  if (standalone) {
    if (snapshot.activeId === id) showModel(id);
    else update({ ...snapshot, activeId: id });
    return;
  }
  if (!config.host) {
    follow.checked = false;
    showModel(id);
    return;
  }
  if (snapshot.activeId === id) {
    showModel(id);
    return;
  }
  try {
    await request(`/api/active/${id}`, { method: 'PUT' });
    if (socket.readyState !== WebSocket.OPEN) update(await request('/api/library'));
  } catch (error) {
    notice(error.message);
  }
}

function showLighting(open) {
  lightingPanel.hidden = !open;
  lightingToggle.setAttribute('aria-expanded', open);
}

async function showModel(id) {
  desiredId = id;
  markSelection();
  syncQuickLook();
  if (!stage || stage.mode === 'xr') return;
  const model = snapshot.models.find((entry) => entry.id === id);
  if (!model || (controller?.id === id && !controller.signal.aborted)) return;
  controller?.abort();
  controller = null;
  if (stage.asset?.id === id) {
    stageStatus();
    return;
  }
  const current = new AbortController();
  current.id = id;
  controller = current;
  stageStatus(`Đang tải ${model.name}…`);
  try {
    const asset = await stage.show(model, current.signal);
    if (current.signal.aborted) return;
    byId('flip').setAttribute('aria-pressed', 'false');
    lightingToggle.hidden = asset.kind !== 'mesh';
    if (lightingToggle.hidden) showLighting(false);
    renderNavigation();
    byId('kind').textContent = descriptions[asset.kind];
    byId('model-name').textContent = model.name;
    byId('model-name').title = model.name;
    byId('model-info').textContent = `${model.type.toUpperCase()} · ${formatSize(model.size)}`;
    const download = byId('download');
    download.href = model.url;
    download.download = model.sample ? `${model.name}.${model.type}` : model.name;
    download.hidden = false;
    stageStatus();
    markSelection();
    syncQuickLook();
  } catch (error) {
    if (!current.signal.aborted) stageStatus(`Không mở được ${model.name}. ${error.message}`);
  } finally {
    if (controller === current) controller = null;
  }
}

function uploadFile(file) {
  if (!file || uploadInProgress || !config?.host) return;
  const extension = file.name.split('.').pop().toLowerCase();
  if (!Object.hasOwn(symbols, extension)) return notice('Chọn tệp PLY, GLB, USDZ, SPLAT, KSPLAT hoặc SPZ.');
  if (file.size < 4) return notice('Tệp rỗng hoặc không có dữ liệu hợp lệ.');
  if (standalone) {
    const data = extension === 'usdz' ? new Blob([file], { type: usdzMime }) : file;
    const model = {
      id: 'local-' + snapshot.models.length, name: file.name, type: extension, size: file.size,
      url: URL.createObjectURL(data)
    };
    update({ models: [...snapshot.models, model], activeId: model.id });
    fileInput.value = '';
    return;
  }
  if (file.size > config.maxBytes) return notice('Dung lượng tối đa cho mỗi tệp là 1 GiB.');
  const progress = byId('progress');
  const transfer = new XMLHttpRequest();
  uploadInProgress = true;
  fileInput.disabled = true;
  progress.value = 0;
  progress.hidden = false;
  transfer.open('POST', '/api/models');
  transfer.responseType = 'json';
  transfer.setRequestHeader('Content-Type', 'application/octet-stream');
  transfer.setRequestHeader('X-Model-Name', encodeURIComponent(file.name));
  transfer.upload.addEventListener('progress', (event) => {
    if (event.lengthComputable) progress.value = event.loaded / event.total;
  });
  transfer.addEventListener('load', () => {
    if (transfer.status === 201) selectModel(transfer.response.id);
    else notice(transfer.response?.error || 'Không tải lên được tệp.');
  });
  transfer.addEventListener('error', () => notice('Kết nối bị gián đoạn khi tải tệp.'));
  transfer.addEventListener('loadend', () => {
    uploadInProgress = false;
    fileInput.disabled = false;
    progress.hidden = true;
    fileInput.value = '';
  });
  transfer.send(file);
}

function pairingAddresses() {
  const hostname = config.lan.includes(location.hostname) ? location.hostname : config.lan[0] || location.hostname;
  const address = hostname.includes(':') && !hostname.startsWith('[') ? `[${hostname}]` : hostname;
  return {
    http: `http://${address}:${config.port}`,
    https: config.tlsPort ? `https://${address}:${config.tlsPort}` : null
  };
}

async function drawQR(text) {
  const { default: qrcode } = await import('qrcode-generator');
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();
  const canvas = byId('qr');
  const modules = code.getModuleCount();
  const cell = 4;
  canvas.width = canvas.height = (modules + 8) * cell;
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#382a51';
  for (let row = 0; row < modules; row++) {
    for (let col = 0; col < modules; col++) {
      if (code.isDark(row, col)) context.fillRect((col + 4) * cell, (row + 4) * cell, cell, cell);
    }
  }
}

async function openShare() {
  if (!config) return notice('Viewer đang đọc cấu hình mạng.');
  const { http, https } = pairingAddresses();
  const url = https && (!config.localCA || location.protocol === 'https:') ? https : http;
  const pair = byId('pair-url');
  pair.href = url;
  pair.textContent = url;
  const secure = byId('ar-pair-url');
  secure.hidden = !https || url === https;
  if (https) {
    secure.href = https;
    secure.textContent = https;
  }
  byId('pair-note').textContent = !config.lan.length
    ? 'Chưa tìm thấy địa chỉ IPv4 nội bộ của máy tính.'
    : https ? 'Dùng địa chỉ HTTPS để bật chế độ camera.' : 'HTTP dùng được cho 3D. WebXR và camera cần bật HTTPS.';
  const ca = byId('ca-link');
  ca.hidden = !config.localCA;
  byId('ca-note').hidden = !config.localCA;
  byId('copy').textContent = 'Sao chép liên kết';
  await drawQR(url);
  shareDialog.showModal();
}

function arModel() {
  return snapshot?.models.find((model) => model.id === desiredId);
}

function arAsset() {
  const asset = stage?.asset;
  return asset?.id === desiredId ? asset : null;
}

async function makeQuickPackage(original, signal) {
  if (!original) return stage.makeQuickLook(signal);
  const response = await fetch(original.url, { signal });
  if (!response.ok) throw new Error('Không tải được tệp USDZ (' + response.status + ').');
  return new Blob([await response.arrayBuffer()], { type: usdzMime });
}

function syncQuickLook(retry = false) {
  const model = arModel();
  const original = model?.type === 'usdz' ? model : null;
  const asset = arAsset();
  const candidate = quickLookSupported && (original || (asset?.exportable && asset));
  const flipped = !original && !!stage?.flip;
  if (quickPackage && quickPackage.candidate === candidate && quickPackage.flipped === flipped && !retry) {
    renderAR();
    return;
  }
  quickPackage?.controller?.abort();
  if (quickPackage?.ownedUrl) URL.revokeObjectURL(quickPackage.ownedUrl);
  quickPackage = undefined;
  if (candidate) {
    const filename = original ? (original.sample ? 'orbit.usdz' : original.name)
      : candidate.name.replace(/\.[^.]+$/, '') + '.usdz';
    const next = { candidate, flipped, filename };
    quickPackage = next;
    if (original && !original.staticDemo) {
      next.href = new URL(original.url, location.href).href;
    } else {
      next.controller = new AbortController();
      makeQuickPackage(original, next.controller.signal).then((blob) => {
        if (quickPackage !== next) return;
        next.href = next.ownedUrl = URL.createObjectURL(blob);
        renderAR();
      }).catch((error) => {
        if (quickPackage !== next) return;
        next.error = error.message;
        renderAR();
      });
    }
  }
  renderAR();
}

function setARLink(link, href, download) {
  link.hidden = !href;
  if (href) link.href = href;
  else link.removeAttribute('href');
  if (href?.startsWith('blob:') && download) link.download = download;
  else link.removeAttribute('download');
}

function arRoutes() {
  const model = arModel();
  const asset = arAsset();
  const scene = androidSceneViewer && isSecureContext && !sceneViewerBlocked && !config?.localCA
    ? sceneViewerIntent(model, location.href) : null;
  return {
    model,
    webxr: !!asset && webXRSupported,
    camera: !!asset && !!navigator.mediaDevices?.getUserMedia,
    scene,
    quick: quickPackage?.href
  };
}

function renderAR() {
  const { model, webxr, camera, scene, quick } = arRoutes();
  const preview = !stage || stage.mode === 'orbit';
  const native = preview && !arLaunching && !webxr ? (scene || quick) : null;
  const opensQuickLook = !!native && !scene;
  setARLink(nativeAR, native, opensQuickLook ? quickPackage.filename : null);
  if (opensQuickLook) nativeAR.rel = 'ar';
  else nativeAR.removeAttribute('rel');
  nativeAR.setAttribute('aria-label', opensQuickLook ? 'Mở AR Quick Look' : 'Mở AR Scene Viewer');
  arButton.hidden = !!native;
  arButton.disabled = arLaunching;
  arOptions.hidden = !preview || (!webxr && !native);
  setARLink(quickLook, quick, quickPackage?.filename);
  setARLink(sceneViewer, scene);
  byId('webxr').hidden = !webxr;
  byId('webxr').disabled = arLaunching;
  byId('camera').hidden = !camera;
  byId('camera').disabled = arLaunching;
  byId('prepare-usdz').hidden = !quickPackage?.error;

  const https = !standalone && config ? pairingAddresses().https : null;
  setARLink(byId('secure-link'), isSecureContext ? null : https);
  const help = byId('ar-help');
  if (!model) help.textContent = 'Mở một model trước khi bật camera.';
  else if (quickPackage?.error) help.textContent = 'Chưa chuẩn bị được Quick Look. ' + quickPackage.error;
  else if (quickPackage && !quick) help.textContent = 'Đang chuẩn bị tệp USDZ. Nút Quick Look sẽ hiện khi tệp sẵn sàng.';
  else if (webxr) help.textContent = 'Di chuyển điện thoại để tìm mặt bàn hoặc sàn, rồi chạm để đặt model.';
  else if (scene || quick) help.textContent = 'Mở model trong trình xem AR của thiết bị để đặt vào không gian.';
  else if (!isSecureContext) help.textContent = config?.localCA
    ? 'Cài chứng chỉ trong mục Kết nối điện thoại rồi mở trang HTTPS để bật camera.'
    : 'Mở viewer qua HTTPS để bật camera.';
  else if (camera) help.textContent = 'Thiết bị chưa có chế độ đặt model vào không gian. Bạn có thể chồng model lên camera.';
  else help.textContent = 'Hãy mở viewer trên trình duyệt điện thoại có hỗ trợ AR hoặc camera.';
}

function openAROptions(message = '') {
  arStatus.textContent = message;
  renderAR();
  if (!arDialog.open) arDialog.showModal();
}

async function detectWebXR() {
  const xr = navigator.xr;
  webXRSupported = !!(isSecureContext && xr && await xr.isSessionSupported('immersive-ar').catch(() => false));
  renderAR();
}

function handleSceneFallback() {
  if (location.hash !== sceneViewerFallback) return;
  sceneViewerBlocked = true;
  history.replaceState(history.state, '', location.pathname + location.search);
  openAROptions('Không mở được Scene Viewer. Kiểm tra Google Play Services for AR hoặc chọn camera.');
}

async function launchAR(kind) {
  if (arLaunching || !arAsset()) return;
  arLaunching = true;
  renderAR();
  arStatus.textContent = 'Đang mở camera…';
  try {
    await (kind === 'xr' ? stage.startXR() : stage.startCamera());
    if (arDialog.open) arDialog.close();
  } catch (error) {
    openAROptions(error.name === 'NotAllowedError'
      ? 'Quyền AR hoặc camera bị từ chối. Hãy kiểm tra quyền truy cập của trình duyệt.'
      : 'Không mở được chế độ AR. ' + error.message);
  } finally {
    arLaunching = false;
    renderAR();
  }
}

fileInput.addEventListener('change', () => uploadFile(fileInput.files[0]));
uploadArea.addEventListener('dragover', (event) => {
  event.preventDefault();
  uploadArea.classList.add('dragover');
});
uploadArea.addEventListener('dragleave', () => uploadArea.classList.remove('dragover'));
uploadArea.addEventListener('drop', (event) => {
  event.preventDefault();
  uploadArea.classList.remove('dragover');
  uploadFile(event.dataTransfer.files[0]);
});
follow.addEventListener('change', () => {
  if (follow.checked && snapshot) showModel(snapshot.activeId);
});
byId('share').addEventListener('click', openShare);
byId('copy').addEventListener('click', async () => {
  const pair = byId('pair-url');
  try {
    if (navigator.clipboard) await navigator.clipboard.writeText(pair.href);
    else {
      const range = document.createRange();
      range.selectNodeContents(pair);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      if (!document.execCommand('copy')) throw new Error();
      selection.removeAllRanges();
    }
    byId('copy').textContent = 'Đã sao chép';
  } catch {
    byId('pair-note').textContent = 'Nhấn giữ vào liên kết để sao chép.';
  }
});
arButton.addEventListener('click', () => {
  if (!config || !arModel()) return notice('Mở model trước khi bật camera.');
  if (stage?.mode === 'orbit' && arRoutes().webxr) launchAR('xr');
  else openAROptions();
});
arOptions.addEventListener('click', () => openAROptions());
byId('orbit').addEventListener('click', () => stage?.stopCamera());
movePadToggle.addEventListener('click', () => {
  movePadOpen = !movePadOpen;
  if (!movePadOpen) stage.navigation.clearInput();
  renderNavigation();
});
byId('move-slow').addEventListener('click', (event) => {
  stage.navigation.slow = !stage.navigation.slow;
  event.currentTarget.setAttribute('aria-pressed', stage.navigation.slow);
});
touchPrimary.addEventListener('change', renderNavigation);
byId('camera').addEventListener('click', () => {
  if (stage.mode === 'camera') arDialog.close();
  else launchAR('camera');
});
byId('webxr').addEventListener('click', () => launchAR('xr'));
byId('prepare-usdz').addEventListener('click', () => syncQuickLook(true));
byId('reset').addEventListener('click', () => stage?.reset());
byId('flip').addEventListener('click', () => {
  if (!stage?.asset) return;
  stage.rotate();
  syncQuickLook();
  byId('flip').setAttribute('aria-pressed', stage.flip);
});
byId('spin').addEventListener('click', () => {
  if (!stage) return;
  stage.controls.autoRotate = !stage.controls.autoRotate;
  byId('spin').setAttribute('aria-pressed', stage.controls.autoRotate);
});
lightingToggle.addEventListener('click', () => showLighting(lightingPanel.hidden));
lightingPanel.addEventListener('input', () => {
  stage.setStudioLight(byId('light-angle').valueAsNumber, byId('light-level').valueAsNumber, byId('light-shadow').checked);
});
lightingPanel.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  showLighting(false);
  lightingToggle.focus();
});
byId('fullscreen').addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (viewport.requestFullscreen) await viewport.requestFullscreen();
    else viewport.classList.toggle('canvas-full');
  } catch {
    viewport.classList.toggle('canvas-full');
  }
});
byId('smaller').addEventListener('click', () => { if (stage?.anchor.visible) stage.resizeInAR(0.8); });
byId('larger').addEventListener('click', () => { if (stage?.anchor.visible) stage.resizeInAR(1.25); });
byId('exit-ar').addEventListener('click', () => stage?.xrSession?.end());
byId('xr-overlay').addEventListener('beforexrselect', (event) => {
  if (event.target.closest?.('button')) event.preventDefault();
});
window.addEventListener('pagehide', () => stage?.stopCamera());

try {
  stage = new Stage(viewport, byId('video'), byId('xr-overlay'), modeChanged, (hint) => {
    const element = byId('xr-hint');
    if (element.textContent !== hint) element.textContent = hint;
  });
  renderNavigation();
} catch (error) {
  console.error(error);
  byId('model-name').textContent = 'WebGL 2 không khả dụng';
  stageStatus('Hãy mở viewer bằng trình duyệt có hỗ trợ WebGL 2.');
}

detectWebXR();
navigator.xr?.addEventListener?.('devicechange', detectWebXR);

try {
  if (standalone) {
    byId('share').hidden = true;
    byId('connection').lastElementChild.textContent = 'Mở file tại thiết bị';
    document.querySelector('.library-heading p').textContent = 'Tệp mở tại thiết bị';
    const library = await request('./library.json');
    config = { host: true };
    update(library);
  } else {
    config = await request('/api/config');
    byId('follow-wrap').hidden = config.host;
    update(await request('/api/library'));
    connect();
  }
  uploadArea.hidden = fileInput.hidden = !config.host;
} catch (error) {
  notice(`Không mở được thư viện. ${error.message}`);
}

window.addEventListener('hashchange', handleSceneFallback);
handleSceneFallback();

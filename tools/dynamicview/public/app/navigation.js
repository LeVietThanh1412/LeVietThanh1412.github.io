import { Euler, MathUtils, Vector3 } from 'three';

const keyDirections = {
  KeyW: 'forward', ArrowUp: 'forward', KeyS: 'back', ArrowDown: 'back',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  KeyQ: 'down', KeyE: 'up'
};
const speed = 1.35;
const slowScale = 0.16;
const maxPitch = Math.PI / 2 - 0.001;
const editor = 'input:not([type=file]), textarea, select, [contenteditable]:not([contenteditable=false])';

export class ViewportNavigation {
  constructor(camera, target, canvas, viewport, redraw) {
    this.camera = camera;
    this.target = target;
    this.canvas = canvas;
    this.redraw = redraw;
    this.active = false;
    this.travelScale = 1;
    this.slow = false;
    this.keys = new Set();
    this.buttons = new Map();
    this.angles = new Euler(0, 0, 0, 'YXZ');
    this.step = new Vector3();

    canvas.tabIndex = 0;
    canvas.addEventListener('pointerdown', (event) => {
      if (!this.active || event.button !== 0 || !event.altKey || this.look) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      canvas.focus({ preventScroll: true });
      canvas.setPointerCapture(event.pointerId);
      this.angles.setFromQuaternion(camera.quaternion);
      this.angles.z = 0;
      this.look = { id: event.pointerId, x: event.clientX, y: event.clientY };
    }, { capture: true });
    canvas.addEventListener('pointermove', (event) => {
      const look = this.look;
      if (look?.id !== event.pointerId) return;
      this.angles.y -= (event.clientX - look.x) * 0.004;
      this.angles.x = MathUtils.clamp(this.angles.x - (event.clientY - look.y) * 0.004, -maxPitch, maxPitch);
      const distance = camera.position.distanceTo(target);
      camera.quaternion.setFromEuler(this.angles);
      target.set(0, 0, -distance).applyQuaternion(camera.quaternion).add(camera.position);
      look.x = event.clientX;
      look.y = event.clientY;
      this.redraw();
    });
    canvas.addEventListener('lostpointercapture', (event) => {
      if (this.look?.id === event.pointerId) this.look = null;
    });
    window.addEventListener('keydown', (event) => {
      if (!this.active || event.defaultPrevented || event.ctrlKey || event.metaKey || document.querySelector('dialog[open]')) return;
      const element = event.target;
      if (element instanceof HTMLElement && (element.isContentEditable || element.matches(editor))) return;
      const direction = keyDirections[event.code];
      if (event.altKey && !this.look) return;
      if (!direction && event.code !== 'ShiftLeft' && event.code !== 'ShiftRight') return;
      if (direction) event.preventDefault();
      if (this.keys.has(event.code)) return;
      this.keys.add(event.code);
      if (direction) this.update(0.022);
    });
    window.addEventListener('keyup', (event) => this.keys.delete(event.code));
    window.addEventListener('blur', () => this.clearInput());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.clearInput(); });
    for (const button of viewport.querySelectorAll('[data-move]')) {
      const direction = button.dataset.move;
      button.addEventListener('pointerdown', (event) => {
        if (!this.active || event.button !== 0) return;
        button.setPointerCapture(event.pointerId);
        this.buttons.set(event.pointerId, button);
        this.move(new Set([direction]), 0.035);
      });
      button.addEventListener('lostpointercapture', (event) => this.buttons.delete(event.pointerId));
      button.addEventListener('click', (event) => {
        if (this.active && event.detail === 0) this.move(new Set([direction]), 0.035);
      });
    }
  }

  get speedScale() {
    const multiplier = this.slow || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? slowScale : 1;
    return this.travelScale * multiplier;
  }

  setActive(active) {
    this.active = active;
    if (!active) this.clearInput();
  }

  clearInput() {
    this.keys.clear();
    const id = this.look?.id;
    this.look = null;
    if (id !== undefined && this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id);
    for (const [pointerId, button] of this.buttons) {
      if (button.hasPointerCapture(pointerId)) button.releasePointerCapture(pointerId);
    }
    this.buttons.clear();
  }

  update(elapsed) {
    if (!this.active || (!this.keys.size && !this.buttons.size)) return;
    const focused = document.activeElement;
    if (document.querySelector('dialog[open]') || focused?.isContentEditable || focused?.matches(editor)) {
      this.clearInput();
      return;
    }
    const directions = new Set();
    for (const key of this.keys) directions.add(keyDirections[key]);
    for (const button of this.buttons.values()) directions.add(button.dataset.move);
    this.move(directions, elapsed);
  }

  move(directions, elapsed) {
    const across = Number(directions.has('right')) - Number(directions.has('left'));
    const forward = Number(directions.has('forward')) - Number(directions.has('back'));
    const rise = Number(directions.has('up')) - Number(directions.has('down'));
    if (!elapsed || !(across || forward || rise)) return;
    this.step.set(across, 0, -forward).applyQuaternion(this.camera.quaternion);
    this.step.y += rise;
    this.step.clampLength(0, 1).multiplyScalar(speed * this.speedScale * elapsed);
    this.camera.position.add(this.step);
    this.target.add(this.step);
    this.redraw();
  }
}

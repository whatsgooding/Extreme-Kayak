// Keyboard + gamepad input merged into one simple state.
const keys = new Set();
const pressedOnce = new Set();
addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (!keys.has(e.code)) pressedOnce.add(e.code);
  keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

let prevPad = {};
const dead = (v) => (Math.abs(v) < 0.15 ? 0 : v);

export const input = {
  steer: 0, pitch: 0, paddle: false, brake: false,
  transform: false, restart: false, start: false, rollL: false, rollR: false,
  grab: false, pause: false, mute: false,
  usingPad: false,
};

export function pollInput() {
  const k = (...c) => c.some((x) => keys.has(x));
  const once = (...c) => c.some((x) => pressedOnce.has(x));
  let steer = (k('ArrowRight', 'KeyD') ? 1 : 0) - (k('ArrowLeft', 'KeyA') ? 1 : 0);
  // Pitch: up = nose down (dive), down = nose up (climb)
  let pitch = (k('ArrowDown', 'KeyS') ? 1 : 0) - (k('ArrowUp', 'KeyW') ? 1 : 0);
  let paddle = k('ArrowUp', 'KeyW', 'ShiftLeft');
  let brake = k('ArrowDown', 'KeyS');
  let transform = once('Space');
  let restart = once('KeyR');
  let start = once('Space', 'Enter');
  let rollL = once('KeyQ');
  let rollR = once('KeyE');
  let grab = k('KeyQ', 'KeyE');
  let pause = once('KeyP', 'Escape');
  const mute = once('KeyM');

  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const pad = [...pads].find((p) => p && p.connected);
  if (pad) {
    const b = (i) => !!(pad.buttons[i] && pad.buttons[i].pressed);
    const edge = (i) => b(i) && !prevPad[i];
    const sx = dead(pad.axes[0] || 0), sy = dead(pad.axes[1] || 0);
    if (sx || sy || pad.buttons.some((x) => x.pressed)) input.usingPad = true;
    steer += sx + (b(15) ? 1 : 0) - (b(14) ? 1 : 0);
    pitch += -sy; // stick forward = dive
    paddle = paddle || b(7) || sy < -0.5 || b(2);
    brake = brake || b(6) || sy > 0.5;
    transform = transform || edge(0);
    restart = restart || edge(8);
    pause = pause || edge(9);
    start = start || edge(0) || edge(9);
    rollL = rollL || edge(4);
    rollR = rollR || edge(5);
    grab = grab || b(4) || b(5);
    prevPad = {};
    pad.buttons.forEach((_, i) => (prevPad[i] = b(i)));
  }
  if (keys.size) input.usingPad = false;
  Object.assign(input, {
    steer: Math.max(-1, Math.min(1, steer)),
    pitch: Math.max(-1, Math.min(1, pitch)),
    paddle, brake, transform, restart, start, rollL, rollR, grab, pause, mute,
  });
  pressedOnce.clear();
  return input;
}

import { announce, canvas, element, enableAudio } from './hud';
import { clamp } from './map';

const locked = () => document.pointerLockElement === canvas;
const mouse = 'mouse';
const space = 'Space';
const escape = 'Escape';
const gameKeys = new Set([
  'KeyA',
  'KeyS',
  'KeyD',
  'KeyW',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  space,
  'ShiftLeft',
  'ShiftRight',
  escape,
]);
const mouseSensitivity = 0.0025;
const dragSensitivity = { x: 0.006, y: 0.004 };
const dragThreshold = 5;
const stickRadius = 32;
const knobTravel = 24;

type Turn = (angle: number, pitch: number) => void;
type CameraChange = (active: boolean) => void;

function isGameKey(e: KeyboardEvent) {
  if (e.altKey || e.metaKey || e.ctrlKey || e.target instanceof HTMLSelectElement) return false;
  if (
    e.code === space &&
    e.target instanceof HTMLButtonElement &&
    e.target.matches(':focus-visible')
  )
    return false;
  return gameKeys.has(e.code);
}

function cancelMovement(stopWalk: () => void) {
  if (locked()) document.exitPointerLock();
  else stopWalk();
}

function keyboard(stopWalk: () => void, attack: () => void) {
  const keys = new Set<string>();
  function keyDown(e: KeyboardEvent) {
    if (!isGameKey(e)) return;
    e.preventDefault();
    if (e.code === escape) return cancelMovement(stopWalk);
    enableAudio();
    if (e.code === space) {
      if (!e.repeat) attack();
      return;
    }
    stopWalk();
    keys.add(e.code);
  }
  window.addEventListener('keydown', keyDown);
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  return keys;
}

const lockFailed = () =>
  announce('Mouse capture unavailable · Drag to look and press Space to swing');

function requestLock(pointer: number) {
  canvas.releasePointerCapture(pointer);
  try {
    // Older browsers report failure only via pointerlockerror.
    canvas.requestPointerLock()?.catch(lockFailed);
  } catch {
    lockFailed();
  }
}

function mouseLook(
  stopWalk: () => void,
  attack: () => void,
  turn: Turn,
  setFirstPerson: CameraChange,
  keys: Set<string>,
) {
  const cancelDrag = dragLook(turn, attack);
  // Only a confirmed browser lock switches cameras. Escape or a tab switch can revoke it.
  document.addEventListener('pointerlockerror', lockFailed);
  document.addEventListener('pointerlockchange', () => {
    const active = locked();
    cancelDrag();
    if (active) {
      stopWalk();
      canvas.focus({ preventScroll: true });
    } else keys.clear();
    document.body.classList.toggle('fps', active);
    setFirstPerson(active);
  });
  lockedMouse(turn, attack);
}

function tap(e: PointerEvent, attack: () => void) {
  if (e.pointerType !== mouse || !canvas.requestPointerLock) {
    attack();
    return;
  }
  requestLock(e.pointerId);
}

function dragLook(turn: Turn, attack: () => void) {
  let pointer = -1,
    x = 0,
    y = 0,
    drag = 0;
  canvas.onpointerdown = (e) => {
    if (locked() || e.button !== 0) return;
    pointer = e.pointerId;
    canvas.setPointerCapture(pointer);
    x = e.clientX;
    y = e.clientY;
    drag = 0;
    enableAudio();
  };
  canvas.onpointermove = (e) => {
    if (e.pointerId !== pointer) return;
    const dx = e.clientX - x,
      dy = e.clientY - y;
    drag += Math.abs(dx) + Math.abs(dy);
    turn(-dx * dragSensitivity.x, dy * dragSensitivity.y);
    x = e.clientX;
    y = e.clientY;
  };
  canvas.onpointerup = (e) => {
    if (pointer !== e.pointerId || locked()) return;
    if (e.pointerType !== mouse) enableAudio();
    pointer = -1;
    if (drag >= dragThreshold) return;
    tap(e, attack);
  };
  canvas.onlostpointercapture = (e) => {
    if (e.pointerId === pointer) pointer = -1;
  };
  return () => {
    pointer = -1;
  };
}

function lockedMouse(turn: Turn, attack: () => void) {
  document.addEventListener('mousemove', (event) => {
    if (locked()) turn(-event.movementX * mouseSensitivity, event.movementY * mouseSensitivity);
  });
  // Locked browsers always send mouse events, even when they omit pointer events.
  // Capture is requested on release, so the acquiring click never swings.
  canvas.onmousedown = (e) => {
    if (locked() && e.button === 0) {
      enableAudio();
      attack();
    }
  };
}

function joystick(stopWalk: () => void) {
  const direction = { x: 0, z: 0 };
  const stick = element('stick'),
    knob = stick.firstElementChild as HTMLElement;
  function move(e: PointerEvent) {
    const box = stick.getBoundingClientRect();
    direction.x = clamp((e.clientX - box.x - box.width / 2) / stickRadius, -1, 1);
    direction.z = clamp((e.clientY - box.y - box.height / 2) / stickRadius, -1, 1);
    knob.style.transform =
      'translate(' + direction.x * knobTravel + 'px,' + direction.z * knobTravel + 'px)';
  }
  function release() {
    direction.x = direction.z = 0;
    knob.style.transform = '';
  }
  stick.onpointerdown = (e) => {
    stopWalk();
    enableAudio();
    stick.setPointerCapture(e.pointerId);
    move(e);
  };
  stick.onpointermove = (e) => {
    if (stick.hasPointerCapture(e.pointerId)) move(e);
  };
  stick.onpointerup = () => enableAudio();
  stick.onlostpointercapture = release;
  window.addEventListener('blur', release);
  return direction;
}

export function controls(
  stopWalk: () => void,
  attack: () => void,
  turn: Turn,
  setFirstPerson: CameraChange,
) {
  const keys = keyboard(stopWalk, attack);
  const stick = joystick(stopWalk);
  mouseLook(stopWalk, attack, turn, setFirstPerson, keys);
  window.addEventListener('blur', () => {
    keys.clear();
    if (locked()) document.exitPointerLock();
  });
  const held = (code: string) => Number(keys.has(code));
  const swing = element('swing');
  swing.onclick = () => {
    enableAudio();
    attack();
  };
  return () => {
    const { x, z } = stick;
    return {
      x: x + held('KeyD') + held('ArrowRight') - held('KeyA') - held('ArrowLeft'),
      z: z + held('KeyS') + held('ArrowDown') - held('KeyW') - held('ArrowUp'),
      run: keys.has('ShiftLeft') || keys.has('ShiftRight'),
    };
  };
}

import { canvas, element, enableAudio } from './hud';
import { clamp } from './map';

export function controls(
  stopWalk: () => void,
  attack: () => void,
  turn: (angle: number, pitch: number) => void,
) {
  const keys = new Set<string>();
  let jx = 0,
    jz = 0;
  const stick = element('stick'),
    knob = stick.firstElementChild as HTMLElement;
  window.addEventListener('keydown', (e) => {
    if (e.altKey || e.metaKey || e.ctrlKey || e.target instanceof HTMLSelectElement) return;
    if (
      e.code === 'Space' &&
      e.target instanceof HTMLButtonElement &&
      e.target.matches(':focus-visible')
    )
      return;
    if (
      ![
        'KeyA',
        'KeyS',
        'KeyD',
        'KeyW',
        'ArrowUp',
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
        'Space',
        'ShiftLeft',
        'ShiftRight',
        'Escape',
      ].includes(e.code)
    )
      return;
    e.preventDefault();
    if (e.code === 'Escape') {
      stopWalk();
      return;
    }
    enableAudio();
    if (e.code === 'Space') {
      if (!e.repeat) attack();
      return;
    }
    stopWalk();
    keys.add(e.code);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => {
    keys.clear();
    release();
  });
  const held = (code: string) => Number(keys.has(code));
  const swing = element('swing');
  swing.onclick = () => {
    enableAudio();
    attack();
  };
  let pointer = -1,
    x = 0,
    y = 0,
    drag = 0;
  canvas.onpointerdown = (e) => {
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
    turn(-dx * 0.006, dy * 0.004);
    x = e.clientX;
    y = e.clientY;
  };
  canvas.onpointerup = (e) => {
    if (pointer === e.pointerId && drag < 5) attack();
  };
  canvas.onlostpointercapture = () => (pointer = -1);
  function move(e: PointerEvent) {
    const box = stick.getBoundingClientRect();
    jx = clamp((e.clientX - box.x - box.width / 2) / 32, -1, 1);
    jz = clamp((e.clientY - box.y - box.height / 2) / 32, -1, 1);
    knob.style.transform = 'translate(' + jx * 24 + 'px,' + jz * 24 + 'px)';
  }
  function release() {
    jx = jz = 0;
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
  stick.onlostpointercapture = release;
  return () => ({
    x: jx + held('KeyD') + held('ArrowRight') - held('KeyA') - held('ArrowLeft'),
    z: jz + held('KeyS') + held('ArrowDown') - held('KeyW') - held('ArrowUp'),
    run: keys.has('ShiftLeft') || keys.has('ShiftRight'),
  });
}

import { icon } from '../ui/icons';

/**
 * On-screen controls for phones and tablets: a stick on the left flies
 * (forward/back, slide), a stick on the right turns and climbs, and buttons
 * for the winch, brake, camera and pause. Shown on touch screens, or with
 * ?touch=1 in the address.
 */
export class TouchControls {
  readonly enabled: boolean;
  pitch = 0;
  roll = 0;
  yaw = 0;
  lift = 0;
  winch = false;
  brake = false;
  private taps = new Set<string>();
  private releases: (() => void)[] = [];

  constructor() {
    const forced = new URLSearchParams(location.search).get('touch');
    this.enabled = forced === '1' || (forced !== '0' && matchMedia('(pointer: coarse)').matches);
    if (!this.enabled) return;
    document.body.classList.add('touch');
    const root = document.createElement('div');
    root.id = 'touch';
    root.innerHTML = `
      <div class="stick left"><div class="knob"></div><span>Fly</span></div>
      <div class="stick right"><div class="knob"></div><span>Turn / climb</span></div>
      <div class="tbtns">
        <button data-hold="brake">${icon('brake')}Brake</button>
        <button data-hold="winch">${icon('winch')}Winch</button>
      </div>
      <div class="tbtns top">
        <button data-tap="camera" aria-label="Change camera">${icon('camera')}</button>
        <button data-tap="pause" aria-label="Pause">${icon('pause')}</button>
      </div>`;
    document.body.appendChild(root);
    this.stick(root.querySelector('.stick.left')!, (x, y) => {
      this.roll = x;
      this.pitch = -y;
    });
    this.stick(root.querySelector('.stick.right')!, (x, y) => {
      this.yaw = x;
      this.lift = -y;
    });
    for (const b of root.querySelectorAll<HTMLButtonElement>('button[data-hold]')) {
      const key = b.dataset.hold as 'winch' | 'brake';
      const set = (v: boolean) => (e: PointerEvent) => {
        e.preventDefault();
        this[key] = v;
        b.classList.toggle('on', v);
      };
      b.addEventListener('pointerdown', set(true));
      b.addEventListener('pointerup', set(false));
      b.addEventListener('pointercancel', set(false));
      b.addEventListener('pointerleave', set(false));
      this.releases.push(() => {
        this[key] = false;
        b.classList.remove('on');
      });
    }
    for (const b of root.querySelectorAll<HTMLButtonElement>('button[data-tap]')) {
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.taps.add(b.dataset.tap!);
      });
    }
  }

  /**
   * Lets go of every stick and button. Called when a panel covers the
   * controls: a hidden element gets no pointerup, and the stick would
   * otherwise stay pushed when the flight starts again.
   */
  reset(): void {
    for (const r of this.releases) r();
    this.taps.clear();
  }

  /** A finger is on a stick or on a button that is held. */
  get active(): boolean {
    return !!(this.pitch || this.roll || this.yaw || this.lift || this.brake || this.winch);
  }

  /** One-shot buttons pressed since the last call. */
  consumeTaps(): Set<string> {
    const t = this.taps;
    this.taps = new Set();
    return t;
  }

  private stick(el: HTMLElement, out: (x: number, y: number) => void): void {
    const knob = el.querySelector<HTMLElement>('.knob')!;
    let id = -1;
    let cx = 0;
    let cy = 0;
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      const r = el.clientWidth / 2;
      let dx = (e.clientX - cx) / r;
      let dy = (e.clientY - cy) / r;
      const len = Math.hypot(dx, dy);
      if (len > 1) {
        dx /= len;
        dy /= len;
      }
      knob.style.transform = `translate(${dx * r * 0.6}px, ${dy * r * 0.6}px)`;
      const dead = (v: number) => (Math.abs(v) < 0.12 ? 0 : v);
      out(dead(dx), dead(dy));
    };
    const end = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = -1;
      knob.style.transform = '';
      out(0, 0);
    };
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      id = e.pointerId;
      el.setPointerCapture(id);
      const r = el.getBoundingClientRect();
      cx = r.left + r.width / 2;
      cy = r.top + r.height / 2;
      move(e);
    });
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', end);
    this.releases.push(() => {
      id = -1;
      knob.style.transform = '';
      out(0, 0);
    });
  }
}

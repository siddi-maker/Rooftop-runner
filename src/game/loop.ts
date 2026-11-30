import { MAX_FRAME_TIME, SIM_DT } from './constants';

/**
 * Fixed-timestep loop: the simulation always advances in SIM_DT steps, rendering happens
 * once per animation frame with an interpolation alpha.
 */
export class FixedLoop {
  private acc = 0;
  private last = 0;
  private raf = 0;
  private running = false;

  constructor(
    private stepFn: (dt: number) => void,
    private renderFn: (alpha: number, frameDt: number) => void,
  ) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  /** Pure accumulator advance, exposed for tests. Returns the number of steps taken. */
  advance(frameSeconds: number): number {
    this.acc += Math.min(frameSeconds, MAX_FRAME_TIME);
    let steps = 0;
    while (this.acc >= SIM_DT) {
      this.stepFn(SIM_DT);
      this.acc -= SIM_DT;
      steps++;
    }
    return steps;
  }

  get alpha(): number {
    return this.acc / SIM_DT;
  }

  private frame = (now: number): void => {
    if (!this.running) return;
    const dt = (now - this.last) / 1000;
    this.last = now;
    this.advance(dt);
    this.renderFn(this.alpha, Math.min(dt, MAX_FRAME_TIME));
    this.raf = requestAnimationFrame(this.frame);
  };
}

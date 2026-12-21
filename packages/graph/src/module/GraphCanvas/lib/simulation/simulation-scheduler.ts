export class SimulationScheduler {
  maxFps: number = 60;
  private tickTimer: NodeJS.Timeout | undefined;
  private nextTickTime = performance.now();
  private running = false;
  private run: () => void;

  constructor(maxFps: number, run: () => void) {
    this.maxFps = maxFps;
    this.run = run;
  }

  resetTicker = () => {
    this.nextTickTime = performance.now();
  };

  stopTicker = () => {
    this.running = false;
    if (this.tickTimer != undefined) {
      clearTimeout(this.tickTimer);
      this.tickTimer = undefined;
    }
  };

  scheduleTick = () => {
    if (this.tickTimer != undefined || !this.running) {
      return;
    }
    const interval = 1000 / this.maxFps;
    const now = performance.now();
    const wait = Math.max(0, this.nextTickTime - now);
    this.nextTickTime = Math.max(now, this.nextTickTime) + interval;
    this.tickTimer = setTimeout(() => {
      this.tickTimer = undefined;
      this.run();
    }, wait);
  };

  startTicker = () => {
    this.stopTicker();
    this.running = true;
    this.scheduleTick();
  };
}

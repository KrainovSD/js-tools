export class SimulationScheduler {
  maxFps: number = 60;

  private tickTimer: NodeJS.Timeout | undefined;

  private nextTickTime = 0;

  private run: () => void;

  constructor(maxFps: number, run: () => void) {
    this.maxFps = maxFps;
    this.run = run;
  }

  stopTicker = () => {
    if (this.tickTimer != undefined) {
      clearTimeout(this.tickTimer);
      this.tickTimer = undefined;
    }
    this.nextTickTime = 0;
  };

  scheduleTick = () => {
    if (this.tickTimer != undefined) {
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
    this.nextTickTime = performance.now();
    this.scheduleTick();
  };
}

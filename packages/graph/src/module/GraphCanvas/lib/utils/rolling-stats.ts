export class RollingStats {
  private readonly values: Float64Array;

  private readonly times: Float64Array;

  private index = 0;

  private _count = 0;

  private sum = 0;

  constructor(size: number) {
    this.values = new Float64Array(size);
    this.times = new Float64Array(size);
  }

  get size(): number {
    return this.values.length;
  }

  get count(): number {
    return this._count;
  }

  get avg(): number {
    return this._count > 0 ? this.sum / this._count : 0;
  }

  get oldestTime(): number {
    if (this._count === 0) {
      return 0;
    }
    return this.times[(this.index - this._count + this.values.length) % this.values.length];
  }

  get newestTime(): number {
    if (this._count === 0) {
      return 0;
    }
    return this.times[(this.index - 1 + this.values.length) % this.values.length];
  }

  push(value: number, time: number = 0) {
    const size = this.values.length;
    if (this._count === size) {
      this.sum -= this.values[this.index];
    } else {
      this._count += 1;
    }
    this.values[this.index] = value;
    this.times[this.index] = time;
    this.sum += value;
    this.index = (this.index + 1) % size;
  }
}

/**
 * Zero-dependency BreakInfinity-style BigFloat ({ m, e }) for Find It.
 * Represents m * 10^e with normalized 1 <= |m| < 10 and integer exponent e (up to ~1e15).
 * Supports arbitrary-stage idle numbers far beyond JS Number.MAX_VALUE (1.8e308).
 */

const SUFFIXES = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];

export class BigFloat {
  constructor(m = 0, e = 0) {
    if (!Number.isFinite(m) || !Number.isFinite(e) || m === 0) {
      this.m = 0;
      this.e = 0;
      return;
    }
    const sign = m < 0 ? -1 : 1;
    let abs = Math.abs(m);
    let exp = Math.floor(e);
    const frac = e - exp;
    if (frac !== 0) {
      abs *= Math.pow(10, frac);
    }
    if (abs >= 10 || abs < 1) {
      const shift = Math.floor(Math.log10(abs));
      abs /= Math.pow(10, shift);
      exp += shift;
    }
    if (abs >= 10) {
      abs /= 10;
      exp += 1;
    }
    this.m = sign * abs;
    this.e = exp;
  }

  static from(val) {
    if (val instanceof BigFloat) return val;
    if (typeof val === 'number') {
      if (!Number.isFinite(val) || val === 0) return ZERO;
      return new BigFloat(val, 0);
    }
    if (typeof val === 'string') {
      const s = val.trim();
      if (!s) return ZERO;
      const parts = s.toLowerCase().split('e');
      if (parts.length === 2) {
        const m = Number(parts[0]);
        const e = Number(parts[1]);
        if (Number.isFinite(m) && Number.isFinite(e)) return new BigFloat(m, e);
      }
      const n = Number(s);
      return Number.isFinite(n) && n !== 0 ? new BigFloat(n, 0) : ZERO;
    }
    if (val && typeof val === 'object' && typeof val.m === 'number' && typeof val.e === 'number') {
      return new BigFloat(val.m, val.e);
    }
    return ZERO;
  }

  static pow(base, exp) {
    if (exp === 0) return ONE;
    const b = base instanceof BigFloat ? base : BigFloat.from(base);
    if (b.m === 0) return ZERO;
    const log10b = Math.log10(Math.abs(b.m)) + b.e;
    const totalExp = log10b * exp;
    if (!Number.isFinite(totalExp)) return ZERO;
    const intExp = Math.floor(totalExp);
    const mant = Math.pow(10, totalExp - intExp);
    return new BigFloat(mant, intExp);
  }

  isZero() {
    return this.m === 0;
  }

  gtZero() {
    return this.m > 0;
  }

  add(other) {
    const b = other instanceof BigFloat ? other : BigFloat.from(other);
    if (this.m === 0) return b;
    if (b.m === 0) return this;
    const diff = this.e - b.e;
    if (diff > 16) return this;
    if (diff < -16) return b;
    if (diff >= 0) {
      return new BigFloat(this.m + b.m * Math.pow(10, -diff), this.e);
    }
    return new BigFloat(b.m + this.m * Math.pow(10, diff), b.e);
  }

  sub(other) {
    const b = other instanceof BigFloat ? other : BigFloat.from(other);
    if (b.m === 0) return this;
    if (this.m === 0) return new BigFloat(-b.m, b.e);
    const diff = this.e - b.e;
    if (diff > 16) return this;
    if (diff < -16) return new BigFloat(-b.m, b.e);
    if (diff >= 0) {
      const res = this.m - b.m * Math.pow(10, -diff);
      return Math.abs(res) < 1e-14 ? ZERO : new BigFloat(res, this.e);
    }
    const res = this.m * Math.pow(10, diff) - b.m;
    return Math.abs(res) < 1e-14 ? ZERO : new BigFloat(res, b.e);
  }

  subFloorZero(other) {
    const res = this.sub(other);
    return res.m <= 0 ? ZERO : res;
  }

  mul(other) {
    const b = other instanceof BigFloat ? other : BigFloat.from(other);
    if (this.m === 0 || b.m === 0) return ZERO;
    return new BigFloat(this.m * b.m, this.e + b.e);
  }

  div(other) {
    const b = other instanceof BigFloat ? other : BigFloat.from(other);
    if (this.m === 0 || b.m === 0) return ZERO;
    return new BigFloat(this.m / b.m, this.e - b.e);
  }

  floor() {
    if (this.m === 0) return ZERO;
    if (this.e >= 15) return this;
    const n = Math.floor(this.toNumber());
    return n <= 0 ? ZERO : new BigFloat(n, 0);
  }

  cmp(other) {
    const b = other instanceof BigFloat ? other : BigFloat.from(other);
    if (this.m === 0 && b.m === 0) return 0;
    if (this.m === 0) return b.m > 0 ? -1 : 1;
    if (b.m === 0) return this.m > 0 ? 1 : -1;
    if (this.m > 0 !== b.m > 0) return this.m > 0 ? 1 : -1;
    const sign = this.m > 0 ? 1 : -1;
    if (this.e !== b.e) return this.e > b.e ? sign : -sign;
    if (Math.abs(this.m - b.m) < 1e-12) return 0;
    return this.m > b.m ? 1 : -1;
  }

  gte(other) { return this.cmp(other) >= 0; }
  gt(other) { return this.cmp(other) > 0; }
  lte(other) { return this.cmp(other) <= 0; }
  lt(other) { return this.cmp(other) < 0; }

  max(other) {
    const b = other instanceof BigFloat ? other : BigFloat.from(other);
    return this.cmp(b) >= 0 ? this : b;
  }

  toNumber() {
    if (this.m === 0) return 0;
    if (this.e > 307) return this.m > 0 ? 1e307 : -1e307;
    if (this.e < -307) return 0;
    return this.m * Math.pow(10, this.e);
  }

  toJSON() {
    if (this.m === 0) return 0;
    if (this.e >= -6 && this.e <= 14) return this.toNumber();
    return { m: Number(this.m.toPrecision(10)), e: this.e };
  }

  format(decimals = null) {
    if (this.m === 0) return '0';
    if (this.e < 3) {
      const n = this.toNumber();
      if (decimals !== null) return n.toFixed(decimals);
      if (Math.abs(n) < 10 && Math.abs(n - Math.round(n)) > 0.04) {
        return n.toFixed(1).replace(/\.0$/, '');
      }
      return Math.floor(n).toString();
    }
    const tier = Math.floor(this.e / 3);
    if (tier < SUFFIXES.length) {
      const scaled = this.m * Math.pow(10, this.e - tier * 3);
      const dec = scaled < 10 ? 2 : 1;
      return scaled.toFixed(dec).replace(/\.0+$/, '') + SUFFIXES[tier];
    }
    return `${this.m.toFixed(2)}e${this.e}`;
  }
}

export const ZERO = new BigFloat(0, 0);
export const ONE = new BigFloat(1, 0);
export const BF = BigFloat;

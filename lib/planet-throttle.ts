// Train-style notch throttle: P1..P16 power notches, N (coast), B1..B3 brake notches.
export const POWER_NOTCHES = 16;
export const BRAKE_NOTCHES = 3;

export function clampNotch(notch: number) {
  return Math.max(-BRAKE_NOTCHES, Math.min(POWER_NOTCHES, Math.round(notch)));
}

export function notchLabel(notch: number) {
  const n = clampNotch(notch);
  return n > 0 ? `P${n}` : n < 0 ? `B${-n}` : 'N';
}

/** Target speed of a power notch; the curve is finer at the low end. */
export function notchTargetSpeed(notch: number, maxSpeed: number, exponent = 1) {
  const n = clampNotch(notch);
  if (n <= 0) return 0;
  return maxSpeed * Math.pow(n / POWER_NOTCHES, exponent);
}

/** Drive command in [-3, 1]: 0 coasts, power notches chase their target speed, brake notches slow harder. */
export function notchCommand(notch: number, speed: number, maxSpeed: number, exponent = 1) {
  const n = clampNotch(notch);
  if (n < 0) return n;
  if (n === 0) return 0;
  const target = notchTargetSpeed(n, maxSpeed, exponent);
  const band = Math.max(target * 0.04, maxSpeed * 1e-4);
  return Math.max(-1, Math.min(1, (target - speed) / band));
}

/** Edge-triggered stepping with key-repeat while a button is held. */
export function stepNotchInput(
  state: { notch: number; heldFor: number; last: number },
  direction: number,
  dtSeconds: number,
) {
  if (direction === 0) { state.heldFor = 0; state.last = 0; return state.notch; }
  if (direction !== state.last) {
    state.last = direction;
    state.heldFor = 0;
    state.notch = clampNotch(state.notch + direction);
    return state.notch;
  }
  const before = state.heldFor;
  state.heldFor += dtSeconds;
  const stepsAt = (t: number) => (t < 0.45 ? 0 : 1 + Math.floor((t - 0.45) / 0.18));
  const repeats = stepsAt(state.heldFor) - stepsAt(before);
  if (repeats > 0) state.notch = clampNotch(state.notch + direction * repeats);
  return state.notch;
}

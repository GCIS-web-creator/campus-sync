/**
 * Fly-by-wire flight model for the fighters, in game units (km, km/s).
 *
 * The pilot commands a load factor (pull = more g) and a roll rate; the flight computer holds the
 * flight path when the stick is neutral, keeps the angle of attack inside its limit, and lets go of
 * that limit only while the override is held (post-stall nose authority, the "cobra").
 * Gravity is 2.5x real because game speeds are about 2.5x real, so turns take the same time as they would for real.
 */
export const G_GAME = 0.025;
export const FIGHTER_LIMITS = {
  /** Stall speed, clean, in km/s (about 800 km/h). */
  stallSpeed: 0.22,
  gMax: 9,
  gMin: -3,
  aoaLimit: 25 * Math.PI / 180,
  aoaOverride: 62 * Math.PI / 180,
  /** Lowest speed at which the nose wheel leaves the runway. */
  rotateSpeed: 0.28,
  maxRollRate: 3.6,
  /** Landing gear may be down only below this speed. */
  gearSpeed: 0.55,
  /** Steepest flight path the model follows; the limiter eases the nose off past it. */
  gammaLimit: 1.4,
} as const;

export type FighterFlight = {
  /** Bank angle, positive = right wing down. */
  roll: number;
  rollRate: number;
  /** Angle of attack, rad. */
  aoa: number;
  /** Nose held above the angle-of-attack limit by the override. */
  aoaExtra: number;
  /** 0 = up, 1 = down and locked. */
  gear: number;
  /** 0 to 1. */
  flaps: number;
  /** Load factor in g. */
  g: number;
  stalled: boolean;
};

export const FRESH_FIGHTER: FighterFlight = { roll: 0, rollRate: 0, aoa: 0, aoaExtra: 0, gear: 0, flaps: 0, g: 1, stalled: false };

export type FighterControls = {
  /** Stick, -1 (push) to 1 (pull). */
  pitch: number;
  /** Stick, -1 (left) to 1 (right). */
  roll: number;
  /** Rudder, -1 (right) to 1 (left). */
  yaw: number;
  throttle: number;
  afterburner: boolean;
  airbrake: boolean;
  gearDown: boolean;
  flapsTarget: number;
  override: boolean;
};

export type FighterStepResult = FighterFlight & {
  speed: number;
  /** Flight path angle, rad. */
  gamma: number;
  /** Heading change rate, rad/s, positive swinging the nose left. */
  headingRate: number;
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const toward = (value: number, target: number, step: number) => value + clamp(target - value, -step, step);

export const stallSpeedOf = (flaps: number) => FIGHTER_LIMITS.stallSpeed * (1 - 0.2 * clamp(flaps, 0, 1));

export function stepFighter(
  state: FighterFlight & { speed: number; gamma: number },
  controls: FighterControls,
  dt: number,
  speedCeiling: number,
): FighterStepResult {
  const L = FIGHTER_LIMITS;
  let { speed, gamma, roll, rollRate, aoaExtra } = state;
  const gear = toward(state.gear, controls.gearDown ? 1 : 0, 0.4 * dt);
  const flaps = toward(state.flaps, clamp(controls.flapsTarget, 0, 1), 0.5 * dt);
  const vs = stallSpeedOf(flaps);
  const authority = clamp(speed / vs, 0, 1.6);

  // Roll: rate command with attitude hold; near wings-level it settles itself.
  const stickRoll = clamp(controls.roll, -1, 1);
  const rollCommand = stickRoll * L.maxRollRate * clamp(0.5 + authority * 0.5, 0.2, 1);
  const leveling = Math.abs(stickRoll) < 0.05 && Math.abs(roll) < 0.2 ? -roll * 3 : 0;
  rollRate += (rollCommand + leveling - rollRate) * Math.min(1, 9 * dt);
  roll += rollRate * dt;
  if (roll > Math.PI) roll -= 2 * Math.PI;
  if (roll < -Math.PI) roll += 2 * Math.PI;

  // Load factor: neutral stick holds the flight path, the stick adds or removes g on top of that.
  const bankCos = clamp(Math.cos(roll), 0.3, 1);
  const hold = Math.cos(gamma) / bankCos;
  const stick = clamp(controls.pitch, -1, 1);
  const commanded = stick >= 0 ? hold + stick * (L.gMax - hold) : hold + stick * (hold - L.gMin);
  const aero = (speed / vs) ** 2;
  const positiveCap = Math.min(L.gMax, aero * (controls.override ? 1.35 : 1));
  const negativeCap = -Math.min(-L.gMin, aero * 0.5);
  const nz = clamp(commanded, Math.min(negativeCap, 0), Math.max(positiveCap, 0));
  const aoaTarget = clamp(L.aoaLimit * nz / Math.max(aero, 0.02), -12 * Math.PI / 180, L.aoaLimit);
  // Pulling raises the nose quickly; speeding up lowers it only slowly, so more throttle never looks like a dive.
  const aoaRate = Math.abs(aoaTarget) > Math.abs(state.aoa) ? 6 : 0.7;
  const aoa = state.aoa + (aoaTarget - state.aoa) * Math.min(1, aoaRate * dt);
  const stalled = commanded > positiveCap + 0.05 && speed < vs * 1.05;

  // Post-stall nose authority: the nose rides up past the limit while the override is held.
  if (controls.override && stick > 0.2) aoaExtra = Math.min(L.aoaOverride - L.aoaLimit, aoaExtra + 1.6 * dt);
  else aoaExtra = Math.max(0, aoaExtra - 2.2 * dt);

  // Flight path: turns come from tilting the lift, climbs from lift above 1 g.
  const gamma0 = gamma;
  const speedSafe = Math.max(speed, 0.06);
  gamma += ((nz * Math.cos(roll) - Math.cos(gamma0)) * G_GAME / speedSafe) * dt;
  gamma = clamp(gamma, -L.gammaLimit, L.gammaLimit);
  const rudder = clamp(controls.yaw, -1, 1) * 0.12 * Math.min(1, speed / 0.3);
  const headingRate = -(nz * Math.sin(roll) * G_GAME) / (speedSafe * Math.max(Math.cos(gamma0), 0.2)) + rudder;

  // Speed: thrust against drag, gravity along the path, induced drag from g, gear, flaps, brake and the high nose.
  const thrust = Math.max(0, clamp(controls.throttle, -1, 1)) * (0.06 + (controls.afterburner ? 0.13 : 0));
  const drag = 0.045 * speed * speed
    + 0.0011 * (nz - 1) ** 2
    + 0.02 * gear * (speed / 0.4) ** 2
    + 0.012 * flaps * (speed / 0.4) ** 2
    + (controls.airbrake ? 0.04 + 0.1 * speed * speed : 0)
    + 0.25 * Math.sin(aoaExtra) ** 2 * (0.3 + speed);
  speed += (thrust - drag - G_GAME * Math.sin(gamma0)) * dt;
  if (speed > speedCeiling) speed = Math.max(speedCeiling, speed - (speed - speedCeiling) * 1.2 * dt);
  speed = Math.max(0.04, speed);

  return { speed, gamma, roll, rollRate, aoa, aoaExtra, gear, flaps, g: nz, stalled, headingRate };
}

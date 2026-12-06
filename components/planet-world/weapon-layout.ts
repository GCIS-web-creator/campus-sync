/** Where a vessel's guns sit, in ship lengths (nose toward -Z). */
export type BatteryLayout = {
  /** Small barrage ports [x, y, z] and their radius. */
  small: ReadonlyArray<readonly [number, number, number]>;
  smallRadius: number;
  /** Heavier muzzles that join the barrage [x, y, z, radius]. */
  heavy: ReadonlyArray<readonly [number, number, number, number]>;
  /** Medium guns, each fires its own beam after a short charge [x, y, z, radius]. */
  medium: ReadonlyArray<readonly [number, number, number, number]>;
  /** The great cannon's bore and its radius. */
  bore: readonly [number, number, number];
  boreRadius: number;
};

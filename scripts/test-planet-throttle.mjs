import test from 'node:test';
import assert from 'node:assert/strict';
import { clampNotch, notchLabel, notchCommand, notchTargetSpeed, stepNotchInput } from '../lib/planet-throttle.ts';

test('notch labels and clamping', () => {
  assert.equal(notchLabel(0), 'N');
  assert.equal(notchLabel(5), 'P5');
  assert.equal(notchLabel(-2), 'B2');
  assert.equal(clampNotch(99), 16);
  assert.equal(clampNotch(-9), -3);
});
test('power notch chases its target speed', () => {
  assert.equal(notchCommand(8, 0, 10), 1);
  assert.equal(notchCommand(8, 10, 10), -1);
  assert.ok(Math.abs(notchCommand(8, notchTargetSpeed(8, 10), 10)) < 1e-9);
  assert.equal(notchCommand(0, 5, 10), 0);
  assert.equal(notchCommand(-3, 5, 10), -3);
});
test('one tap moves exactly one notch, holding repeats', () => {
  const s = { notch: 0, heldFor: 0, last: 0 };
  stepNotchInput(s, 1, 0.016);
  assert.equal(s.notch, 1);
  stepNotchInput(s, 1, 0.016);
  assert.equal(s.notch, 1);
  stepNotchInput(s, 0, 0.016);
  for (let i = 0; i < 100; i++) stepNotchInput(s, 1, 0.016);
  assert.ok(s.notch > 3);
});

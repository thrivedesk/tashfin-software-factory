import { describe, expect, test } from 'bun:test';
import { freeGb, keepAwakePrefix, parseDf, parseMeminfo, parseSwapusage, swapUsedGb } from '../src/core/host.ts';

describe('host', () => {
  test('df -Pk on macOS and Linux', () => {
    expect(parseDf('Filesystem 1024-blocks Used Available Capacity Mounted on\n/dev/disk3s5   482746452 400986372  23515588    95%    /System/Volumes/Data\n')).toBeCloseTo(22.43, 1);
    expect(parseDf('Filesystem     1024-blocks      Used Available Capacity Mounted on\n/dev/mapper/ubuntu--vg-ubuntu--lv 102626232 52428800 45000000 54% /\n')).toBeCloseTo(42.92, 1);
    expect(freeGb()).toBeGreaterThan(0);
  });
  test('swap in use', () => {
    expect(parseSwapusage('total = 2048.00M  used = 1536.00M  free = 512.00M  (encrypted)')).toBe(1.5);
    expect(parseMeminfo('MemTotal:       16000000 kB\nSwapTotal:       4194304 kB\nSwapFree:        3145728 kB\n')).toBe(1);
    expect(parseMeminfo('MemTotal: 1 kB\n')).toBeUndefined();
    const here = swapUsedGb();
    if (process.platform === 'darwin' || process.platform === 'linux') expect(here).toBeGreaterThanOrEqual(0);
  });
  test('keep awake', () => {
    expect(keepAwakePrefix('darwin')).toBe('caffeinate -i ');
    expect(keepAwakePrefix('linux', () => true)).toStartWith('systemd-inhibit ');
    expect(keepAwakePrefix('linux', () => false)).toBe('');
  });
});

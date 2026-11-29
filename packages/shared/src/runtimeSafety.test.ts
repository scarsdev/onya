import { describe, expect, it } from 'vitest';
import { isDemoAccessAllowed } from './runtimeSafety';

describe('demo access release boundary', () => {
  it('keeps local developer conveniences available unless explicitly disabled', () => {
    expect(isDemoAccessAllowed(true, undefined, undefined)).toBe(true);
    expect(isDemoAccessAllowed(true, 'development', 'true')).toBe(true);
    expect(isDemoAccessAllowed(true, undefined, 'false')).toBe(false);
  });
  it('does not allow an environment flag to enable demo access in a release bundle', () => {
    expect(isDemoAccessAllowed(false, undefined, 'true')).toBe(false);
    expect(isDemoAccessAllowed(false, 'development', 'true')).toBe(false);
  });
  it('disables demos in pilot, production and unknown stages even in a dev client', () => {
    for (const stage of ['pilot', 'production', 'typo']) expect(isDemoAccessAllowed(true, stage, 'true')).toBe(false);
  });
});

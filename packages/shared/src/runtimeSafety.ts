/** Demo helpers must never unlock access in a pilot or release bundle. */
export function isDemoAccessAllowed(isDevelopment: boolean, stage: string | undefined, flag: string | undefined) {
  return isDevelopment && (!stage || stage === 'development') && flag !== 'false';
}

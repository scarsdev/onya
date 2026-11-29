import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { URL, fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import process from 'node:process';
import { Buffer } from 'node:buffer';

const root = fileURLToPath(new URL('../', import.meta.url));

function isPublicHttps(value) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return url.protocol === 'https:' && !url.username && !url.password &&
      host.includes('.') && !host.endsWith('.local') && !host.endsWith('.localhost') &&
      !host.endsWith('.invalid') && !host.endsWith('.example') && host !== 'example.com' &&
      !/^(localhost|0\.|127\.|10\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);
  } catch { return false; }
}

function isPublicSupabaseKey(value) {
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(value ?? '')) return true;
  try { return JSON.parse(Buffer.from(value.split('.')[1], 'base64url').toString()).role === 'anon'; }
  catch { return false; }
}

/** Return names and guidance only. Never include environment values or secrets. */
export function pilotConfigurationIssues(env) {
  const issues = [];
  if (env.EXPO_PUBLIC_APP_STAGE !== 'pilot') issues.push('Set EXPO_PUBLIC_APP_STAGE=pilot.');
  if (env.EXPO_PUBLIC_ENABLE_DEMO_ACCESS !== 'false') issues.push('Set EXPO_PUBLIC_ENABLE_DEMO_ACCESS=false.');
  if (env.EXPO_PUBLIC_AUTO_SIGN_IN_DEMO?.trim()) issues.push('Remove EXPO_PUBLIC_AUTO_SIGN_IN_DEMO.');
  if (!isPublicHttps(env.EXPO_PUBLIC_SUPABASE_URL)) issues.push('EXPO_PUBLIC_SUPABASE_URL must use a reachable, non-local HTTPS backend.');
  if (!isPublicSupabaseKey(env.EXPO_PUBLIC_SUPABASE_ANON_KEY)) issues.push('EXPO_PUBLIC_SUPABASE_ANON_KEY must be a publishable key or an anon-role JWT, never a service-role key.');
  if (env.EXPO_PUBLIC_PUSH_ADAPTER !== 'expo') issues.push('Set EXPO_PUBLIC_PUSH_ADAPTER=expo for native delivery alerts.');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(env.EXPO_PUBLIC_EAS_PROJECT_ID ?? '')) issues.push('Provide EXPO_PUBLIC_EAS_PROJECT_ID from the ONYA Expo project.');
  if (env.EXPO_PUBLIC_PAYMENT_PROVIDER !== 'stripe') issues.push('Set EXPO_PUBLIC_PAYMENT_PROVIDER=stripe; do not give pilot users the simulated development payment adapter.');
  if (env.EXPO_PUBLIC_AUTH_REDIRECT_URL !== 'onya://auth/callback') issues.push('Set EXPO_PUBLIC_AUTH_REDIRECT_URL=onya://auth/callback and allow it in Supabase Auth.');
  for (const [name, value] of Object.entries(env)) {
    if (!name.startsWith('EXPO_PUBLIC_') && !name.startsWith('NEXT_PUBLIC_')) continue;
    let privilegedJwt = false;
    try { privilegedJwt = JSON.parse(Buffer.from(value.split('.')[1], 'base64url').toString()).role === 'service_role'; } catch { /* Not a JWT. */ }
    if (/(SERVICE_ROLE|SECRET|PASSWORD|PRIVATE_KEY)/i.test(name) || /^(sk_|rk_|whsec_|sb_secret_)/.test(value) || privilegedJwt) {
      issues.push(`${name} appears to expose a server credential; remove it from public build variables.`);
    }
  }
  return issues;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 2 || args[0] !== '--env-file')) {
    process.stderr.write('Usage: pnpm check:pilot [--env-file path]\n'); process.exitCode = 1; return;
  }
  const path = args[1] ? resolve(process.cwd(), args[1]) : resolve(root, 'apps/mobile/.env.local');
  let fileEnvironment = {};
  try { fileEnvironment = parseEnv(await readFile(path, 'utf8')); }
  catch (error) {
    if (args[1] || error.code !== 'ENOENT') { process.stderr.write('Pilot environment file could not be read. No values were printed.\n'); process.exitCode = 1; return; }
  }
  const issues = pilotConfigurationIssues({ ...fileEnvironment, ...process.env });
  process.stdout.write(`ONYA native pilot configuration: ${issues.length ? 'NOT READY' : 'CHECKS PASSED'}\n`);
  for (const issue of issues) process.stdout.write(`- ${issue}\n`);
  process.stdout.write('\nConfiguration checks are not launch approval. Stripe remains test-only in this codebase.\nStill verify invitation-only Auth settings, phone sign-in, push delivery, locked-screen GPS, proof uploads, refunds and support ownership on the pilot backend.\n');
  if (issues.length) process.exitCode = 1;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) await main();

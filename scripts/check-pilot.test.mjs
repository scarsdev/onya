import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { pilotConfigurationIssues } from './check-pilot.mjs';

const safe = {
  EXPO_PUBLIC_APP_STAGE: 'pilot', EXPO_PUBLIC_ENABLE_DEMO_ACCESS: 'false',
  EXPO_PUBLIC_SUPABASE_URL: 'https://pilot-project.supabase.co',
  EXPO_PUBLIC_SUPABASE_ANON_KEY: 'sb_publishable_fixture',
  EXPO_PUBLIC_PUSH_ADAPTER: 'expo', EXPO_PUBLIC_EAS_PROJECT_ID: 'f0000000-0000-4000-a000-000000000001',
  EXPO_PUBLIC_PAYMENT_PROVIDER: 'stripe', EXPO_PUBLIC_AUTH_REDIRECT_URL: 'onya://auth/callback',
};
test('accepts explicit native pilot settings without certifying external readiness', () => assert.deepEqual(pilotConfigurationIssues(safe), []));
test('rejects demo login and simulated payment configuration', () => {
  const issues = pilotConfigurationIssues({ ...safe, EXPO_PUBLIC_ENABLE_DEMO_ACCESS: 'true', EXPO_PUBLIC_AUTO_SIGN_IN_DEMO: 'carrier', EXPO_PUBLIC_PAYMENT_PROVIDER: 'development' });
  assert.equal(issues.length, 3);
});
test('rejects missing configuration', () => assert.ok(pilotConfigurationIssues({}).length >= 7));
test('rejects local HTTP and private HTTPS backends', () => {
  for (const url of ['http://project.supabase.co', 'https://localhost', 'https://127.0.0.1', 'https://10.1.2.3', 'https://172.20.1.1', 'https://192.168.1.4', 'https://onya.local']) {
    assert.ok(pilotConfigurationIssues({ ...safe, EXPO_PUBLIC_SUPABASE_URL: url }).some(issue => issue.includes('SUPABASE_URL')));
  }
});
test('finds server keys under public names and never echoes their values', () => {
  const secretFixture = 'sk_test_fixture_not_a_real_key';
  const issues = pilotConfigurationIssues({ ...safe, EXPO_PUBLIC_STRIPE_TOKEN: secretFixture });
  assert.ok(issues.some(issue => issue.includes('EXPO_PUBLIC_STRIPE_TOKEN')));
  assert.ok(issues.every(issue => !issue.includes(secretFixture)));
});
test('accepts legacy anon JWTs but rejects service-role JWTs', () => {
  const jwt = role => `header.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.signature`;
  assert.deepEqual(pilotConfigurationIssues({ ...safe, EXPO_PUBLIC_SUPABASE_ANON_KEY: jwt('anon') }), []);
  const issues = pilotConfigurationIssues({ ...safe, EXPO_PUBLIC_SUPABASE_ANON_KEY: jwt('service_role') });
  assert.ok(issues.some(issue => issue.includes('server credential')));
});

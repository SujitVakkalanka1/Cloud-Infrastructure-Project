import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluatePasswordStrength,
  validateLoadTestConfig,
  validateLoginForm,
  validatePipelineTrigger,
  validateRecordForm,
  validateRegisterForm,
} from './validation';

test('validateLoginForm rejects empty and malformed inputs', () => {
  const empty = validateLoginForm({ email: '', password: '' });
  assert.equal(empty.valid, false);
  assert.ok(empty.errors.email);
  assert.ok(empty.errors.password);

  const badEmail = validateLoginForm({ email: 'not-an-email', password: 'Password1!' });
  assert.equal(badEmail.valid, false);
  assert.ok(badEmail.errors.email);
  assert.equal(badEmail.errors.password, undefined);

  const ok = validateLoginForm({ email: 'ops@deploypulse.io', password: 'Password1!' });
  assert.equal(ok.valid, true);
});

test('validateRegisterForm enforces password complexity and confirmation match', () => {
  const weak = validateRegisterForm({
    fullName: 'A',
    email: 'ops@deploypulse.io',
    password: 'weak',
    confirmPassword: 'other',
  });
  assert.equal(weak.valid, false);
  assert.ok(weak.errors.fullName);
  assert.ok(weak.errors.password);
  assert.ok(weak.errors.confirmPassword);

  const strong = evaluatePasswordStrength('CloudOps#2026');
  assert.equal(strong.label, 'Strong');
  assert.equal(strong.missing.length, 0);

  const valid = validateRegisterForm({
    fullName: 'Aarav Rao',
    email: 'ops@deploypulse.io',
    password: 'CloudOps#2026',
    confirmPassword: 'CloudOps#2026',
  });
  assert.equal(valid.valid, true);
});

test('validateRecordForm enforces semantic version and allowed environments', () => {
  const bad = validateRecordForm({
    title: 'Hi',
    service: 'bad service!',
    environment: 'local',
    status: 'unknown',
    version: '2.14',
    notes: '',
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.title);
  assert.ok(bad.errors.service);
  assert.ok(bad.errors.environment);
  assert.ok(bad.errors.status);
  assert.ok(bad.errors.version);

  const good = validateRecordForm({
    title: 'Multi-AZ schema migration check',
    service: 'checkout-api',
    environment: 'production',
    status: 'verified',
    version: 'v2.14.3',
    notes: 'Confirmed standby failover latency under 18ms.',
  });
  assert.equal(good.valid, true);
});

test('validatePipelineTrigger and validateLoadTestConfig check bounds', () => {
  assert.equal(
    validatePipelineTrigger({ commitMessage: 'fix', versionTag: 'latest', branch: ' ' }).valid,
    false
  );
  assert.equal(
    validatePipelineTrigger({
      commitMessage: 'feat: tune ALB connection draining',
      versionTag: 'v2.15.0',
      branch: 'main',
    }).valid,
    true
  );

  assert.equal(validateLoadTestConfig({ concurrency: 1, requestsCount: 999 }).valid, false);
  assert.equal(validateLoadTestConfig({ concurrency: 16, requestsCount: 120 }).valid, true);
});

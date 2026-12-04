import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAutoScalingDecision,
  computeBudgetStatus,
  evaluateRollbackTrigger,
  selectAlbTarget,
} from './clusterEngine';
import type { Ec2Instance } from '../types/cloud';

const sampleInstances: Ec2Instance[] = [
  {
    id: 'i-0a91f001',
    az: 'ap-south-1a',
    subnet: '10.0.11.24',
    privateIp: '10.0.11.24',
    instanceType: 't3.medium',
    health: 'healthy',
    cpu: 32,
    memory: 48,
    disk: 41,
    version: 'v2.14.3',
    requestsServed: 120,
    launchedAt: '2026-12-03T10:00:00Z',
  },
  {
    id: 'i-0b44e002',
    az: 'ap-south-1b',
    subnet: '10.0.12.31',
    privateIp: '10.0.12.31',
    instanceType: 't3.medium',
    health: 'unhealthy',
    cpu: 10,
    memory: 40,
    disk: 39,
    version: 'v2.14.3',
    requestsServed: 98,
    launchedAt: '2026-12-03T10:00:00Z',
  },
  {
    id: 'i-0c88d003',
    az: 'ap-south-1c',
    subnet: '10.0.13.19',
    privateIp: '10.0.13.19',
    instanceType: 't3.medium',
    health: 'healthy',
    cpu: 28,
    memory: 44,
    disk: 36,
    version: 'v2.14.3',
    requestsServed: 112,
    launchedAt: '2026-12-03T10:00:00Z',
  },
];

test('computeAutoScalingDecision scales out on CPU spike and scales in on cooldown', () => {
  const high = computeAutoScalingDecision({
    avgCpu: 88,
    currentCount: 2,
    minCapacity: 2,
    maxCapacity: 6,
    targetCpuPercent: 65,
  });
  assert.equal(high.action, 'scale-out');
  assert.equal(high.nextDesiredCapacity, 4);

  const cool = computeAutoScalingDecision({
    avgCpu: 22,
    currentCount: 4,
    minCapacity: 2,
    maxCapacity: 6,
    targetCpuPercent: 65,
  });
  assert.equal(cool.action, 'scale-in');
  assert.equal(cool.nextDesiredCapacity, 3);
});

test('selectAlbTarget routes strictly across healthy instances', () => {
  const first = selectAlbTarget(sampleInstances, 0);
  assert.equal(first.target?.id, 'i-0a91f001');
  const second = selectAlbTarget(sampleInstances, first.nextPointer);
  assert.equal(second.target?.id, 'i-0c88d003');
  const third = selectAlbTarget(sampleInstances, second.nextPointer);
  assert.equal(third.target?.id, 'i-0a91f001');
});

test('evaluateRollbackTrigger fires once consecutive /health failures hit threshold', () => {
  const pending = evaluateRollbackTrigger({
    simulateFailure: true,
    consecutiveFailures: 2,
    failureThreshold: 3,
    activeVersion: 'v2.15.0',
    previousStableVersion: 'v2.14.3',
  });
  assert.equal(pending.shouldRollback, false);

  const triggered = evaluateRollbackTrigger({
    simulateFailure: true,
    consecutiveFailures: 3,
    failureThreshold: 3,
    activeVersion: 'v2.15.0',
    previousStableVersion: 'v2.14.3',
  });
  assert.equal(triggered.shouldRollback, true);
  assert.equal(triggered.targetVersion, 'v2.14.3');
});

test('computeBudgetStatus projects monthly burn and flags warnings accurately', () => {
  const nominal = computeBudgetStatus({
    budgetName: 'prod-aws-monthly',
    monthlyLimitUsd: 500,
    currentSpendUsd: 120,
    dayOfMonth: 15,
    daysInMonth: 30,
  });
  assert.equal(nominal.alertLevel, 'nominal');
  assert.equal(nominal.forecastedSpendUsd, 240);

  const warn = computeBudgetStatus({
    budgetName: 'prod-aws-monthly',
    monthlyLimitUsd: 500,
    currentSpendUsd: 230,
    dayOfMonth: 15,
    daysInMonth: 30,
  });
  assert.equal(warn.alertLevel, 'warning');
});

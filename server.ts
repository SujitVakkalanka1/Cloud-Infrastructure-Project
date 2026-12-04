import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import type {
  AuthUser,
  CloudTrailEvent,
  CloudWatchAlarm,
  ControlPlaneState,
  DeploymentRecord,
  Ec2Instance,
  PipelineRun,
} from './src/types/cloud.ts';
import {
  computeAutoScalingDecision,
  computeBudgetStatus,
  evaluateRollbackTrigger,
  selectAlbTarget,
} from './src/utils/clusterEngine.ts';
import {
  validateLoadTestConfig,
  validateLoginForm,
  validatePipelineTrigger,
  validateRecordForm,
  validateRegisterForm,
} from './src/utils/validation.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_FILE = path.resolve(DATA_DIR, 'store.json');

if (!STORE_FILE.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid store file path resolution');
}

interface StoredUser {
  id: string;
  fullName: string;
  email: string;
  role: 'admin' | 'operator';
  salt: string;
  passwordHash: string;
  createdAt: string;
}

interface PersistedStore {
  users: StoredUser[];
  records: DeploymentRecord[];
}

interface SessionEntry {
  token: string;
  user: AuthUser;
  expiresAt: number;
}

const SESSION_TTL_MS = 1000 * 60 * 60 * 8; // 8 hours
const sessions = new Map<string, SessionEntry>();

function hashPassword(password: string, salt?: string): { salt: string; hash: string } {
  const effectiveSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, effectiveSalt, 64).toString('hex');
  return { salt: effectiveSalt, hash: derived };
}

function verifyPassword(password: string, salt: string, storedHash: string): boolean {
  const computed = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(storedHash, 'hex');
  if (computed.length !== expected.length) return false;
  return crypto.timingSafeEqual(computed, expected);
}

function toAuthUser(u: StoredUser): AuthUser {
  return {
    id: u.id,
    fullName: u.fullName,
    email: u.email,
    role: u.role,
    createdAt: u.createdAt,
  };
}

function defaultRecords(): DeploymentRecord[] {
  const now = Date.now();
  return [
    {
      id: 'rec-9041',
      title: 'Zero-downtime ALB connection draining validation',
      service: 'edge-gateway',
      environment: 'production',
      status: 'verified',
      version: 'v2.14.3',
      notes: 'Verified 0 dropped requests across ap-south-1a and ap-south-1b during rolling swap.',
      rdsSubnet: 'private-db-1a (10.0.21.0/24)',
      replicatedToAz: 'ap-south-1b',
      updatedBy: 'release-bot@deploypulse.io',
      updatedAt: new Date(now - 1000 * 60 * 18).toISOString(),
    },
    {
      id: 'rec-9040',
      title: 'Multi-stage ECR slim image cutover',
      service: 'checkout-api',
      environment: 'production',
      status: 'verified',
      version: 'v2.14.3',
      notes: 'Reduced container size from 412 MB to 94 MB; CodeBuild scan passed with 0 critical CVEs.',
      rdsSubnet: 'private-db-1a (10.0.21.0/24)',
      replicatedToAz: 'ap-south-1b',
      updatedBy: 'release-bot@deploypulse.io',
      updatedAt: new Date(now - 1000 * 60 * 75).toISOString(),
    },
    {
      id: 'rec-9039',
      title: 'RDS Multi-AZ synchronous standby failover drill',
      service: 'ledger-worker',
      environment: 'staging',
      status: 'verified',
      version: 'v2.14.2',
      notes: 'Primary-to-standby promotion completed in 28s with automatic connection pool recovery.',
      rdsSubnet: 'private-db-1a (10.0.21.0/24)',
      replicatedToAz: 'ap-south-1b',
      updatedBy: 'sre-audit@deploypulse.io',
      updatedAt: new Date(now - 1000 * 60 * 240).toISOString(),
    },
  ];
}

function loadStore(): PersistedStore {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedStore>;
      return {
        users: Array.isArray(parsed.users) ? parsed.users : [],
        records: Array.isArray(parsed.records) ? parsed.records : defaultRecords(),
      };
    }
  } catch {
    // Fall back to fresh store if corrupted
  }
  const initial: PersistedStore = { users: [], records: defaultRecords() };
  saveStore(initial);
  return initial;
}

function saveStore(store: PersistedStore): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(STORE_FILE, JSON.stringify(store, null, 2), 'utf8');
}

const persisted = loadStore();

// ---------------- Live AWS Control Plane State ----------------
const AZ_POOL: Array<{ az: 'ap-south-1a' | 'ap-south-1b' | 'ap-south-1c'; subnet: string; ipBase: string }> = [
  { az: 'ap-south-1a', subnet: '10.0.11.0/24', ipBase: '10.0.11.' },
  { az: 'ap-south-1b', subnet: '10.0.12.0/24', ipBase: '10.0.12.' },
  { az: 'ap-south-1c', subnet: '10.0.13.0/24', ipBase: '10.0.13.' },
];

let albPointer = 0;
let requestSequence = 4810;
let activeLoadBoost = 0;

function randomHex(len: number): string {
  return crypto.randomBytes(Math.ceil(len / 2)).toString('hex').slice(0, len);
}

function makeInstance(index: number, version: string, health: Ec2Instance['health'] = 'healthy'): Ec2Instance {
  const azCfg = AZ_POOL[index % AZ_POOL.length];
  return {
    id: `i-0${randomHex(8)}${index}`,
    az: azCfg.az,
    subnet: azCfg.subnet,
    privateIp: `${azCfg.ipBase}${20 + index * 7}`,
    instanceType: 't3.medium',
    health,
    cpu: Number((22 + Math.random() * 14).toFixed(1)),
    memory: Number((42 + Math.random() * 11).toFixed(1)),
    disk: Number((34 + Math.random() * 9).toFixed(1)),
    version,
    requestsServed: 140 + Math.floor(Math.random() * 80),
    launchedAt: new Date(Date.now() - (index + 1) * 3600_000).toISOString(),
  };
}

function makeInitialTelemetry(): ControlPlaneState['telemetryHistory'] {
  const now = Date.now();
  const points: ControlPlaneState['telemetryHistory'] = [];
  for (let i = 15; i >= 0; i--) {
    const cpu = Number((26 + Math.sin(i * 0.6) * 5 + Math.random() * 3).toFixed(1));
    points.push({
      ts: new Date(now - i * 4000).toISOString(),
      cpu,
      memory: Number((46 + Math.cos(i * 0.4) * 3).toFixed(1)),
      disk: 38.4,
      rps: Math.round(38 + Math.sin(i * 0.5) * 9),
      activeInstances: 2,
    });
  }
  return points;
}

function makeSeedPipelines(): PipelineRun[] {
  const t1 = Date.now() - 1000 * 60 * 14;
  const t2 = Date.now() - 1000 * 60 * 92;
  return [
    {
      id: 'pipe-7842',
      version: 'v2.14.3',
      commitHash: '8f3c91a',
      commitMessage: 'perf: optimize ALB health probe keepalive & multi-stage Dockerfile',
      branch: 'main',
      ecrTag: '914208112405.dkr.ecr.ap-south-1.amazonaws.com/deploypulse:v2.14.3-8f3c91a',
      triggeredBy: 'github-webhook',
      startedAt: new Date(t1).toISOString(),
      status: 'Succeeded',
      injectedFailure: false,
      stages: [
        {
          key: 'source',
          name: 'Source',
          service: 'GitHub Webhook',
          summary: 'Commit 8f3c91a pulled from origin/main',
          status: 'Succeeded',
          durationSec: 4,
          startedAt: new Date(t1).toISOString(),
          completedAt: new Date(t1 + 4000).toISOString(),
        },
        {
          key: 'build',
          name: 'Build & Test',
          service: 'AWS CodeBuild -> ECR',
          summary: '48 unit tests passed; pushed multi-stage image v2.14.3-8f3c91a',
          status: 'Succeeded',
          durationSec: 42,
          startedAt: new Date(t1 + 4000).toISOString(),
          completedAt: new Date(t1 + 46000).toISOString(),
        },
        {
          key: 'gate',
          name: 'Gate',
          service: 'Smoke & /health Check',
          summary: 'Staging ALB /health returned 200 OK (14ms p95)',
          status: 'Succeeded',
          durationSec: 11,
          startedAt: new Date(t1 + 46000).toISOString(),
          completedAt: new Date(t1 + 57000).toISOString(),
        },
        {
          key: 'deploy',
          name: 'Deploy',
          service: 'AWS CodeDeploy -> EC2 ASG',
          summary: 'Rolling update across ap-south-1a & ap-south-1b (0 dropped requests)',
          status: 'Succeeded',
          durationSec: 29,
          startedAt: new Date(t1 + 57000).toISOString(),
          completedAt: new Date(t1 + 86000).toISOString(),
        },
      ],
      artifacts: [
        {
          name: 'codebuild-output-v2.14.3.zip',
          uri: 's3://deploypulse-artifacts-prod/builds/pipe-7842/codebuild-output-v2.14.3.zip',
          sizeKb: 1842,
          sha256: 'e3b0c44298fc1c149afbf4c8996fb924',
          stage: 'build',
        },
        {
          name: 'junit-smoke-report.xml',
          uri: 's3://deploypulse-artifacts-prod/builds/pipe-7842/junit-smoke-report.xml',
          sizeKb: 48,
          sha256: '7c211433f02071597741e6ff5a8ea347',
          stage: 'gate',
        },
        {
          name: 'codedeploy-appspec-bundle.tar.gz',
          uri: 's3://deploypulse-artifacts-prod/deployments/pipe-7842/appspec-bundle.tar.gz',
          sizeKb: 312,
          sha256: '9f86d081884c7d659a2feaa0c55ad015',
          stage: 'deploy',
        },
      ],
      logs: [
        { ts: new Date(t1 + 1000).toISOString(), stage: 'source', level: 'INFO', message: 'Received push event on refs/heads/main (commit 8f3c91a)' },
        { ts: new Date(t1 + 12000).toISOString(), stage: 'build', level: 'INFO', message: 'CodeBuild: running npm test -- 48/48 tests passed in 3.2s' },
        { ts: new Date(t1 + 36000).toISOString(), stage: 'build', level: 'OK', message: 'Docker multi-stage image pushed to Amazon ECR tag v2.14.3-8f3c91a (94.2 MB)' },
        { ts: new Date(t1 + 52000).toISOString(), stage: 'gate', level: 'OK', message: 'Smoke suite verified GET /health -> 200 OK and RDS Multi-AZ write probe' },
        { ts: new Date(t1 + 84000).toISOString(), stage: 'deploy', level: 'OK', message: 'CodeDeploy OneAtATime rolling replacement finished with 0 dropped ALB requests' },
      ],
    },
    {
      id: 'pipe-7839',
      version: 'v2.14.2',
      commitHash: '4d12b0e',
      commitMessage: 'chore: bump RDS connection pool idle timeout to 45s',
      branch: 'main',
      ecrTag: '914208112405.dkr.ecr.ap-south-1.amazonaws.com/deploypulse:v2.14.2-4d12b0e',
      triggeredBy: 'github-webhook',
      startedAt: new Date(t2).toISOString(),
      status: 'Succeeded',
      injectedFailure: false,
      stages: [
        { key: 'source', name: 'Source', service: 'GitHub Webhook', summary: 'Commit 4d12b0e verified', status: 'Succeeded', durationSec: 3, startedAt: new Date(t2).toISOString(), completedAt: new Date(t2 + 3000).toISOString() },
        { key: 'build', name: 'Build & Test', service: 'AWS CodeBuild -> ECR', summary: '46 tests passed; pushed v2.14.2-4d12b0e', status: 'Succeeded', durationSec: 39, startedAt: new Date(t2 + 3000).toISOString(), completedAt: new Date(t2 + 42000).toISOString() },
        { key: 'gate', name: 'Gate', service: 'Smoke & /health Check', summary: 'Health verification passed', status: 'Succeeded', durationSec: 10, startedAt: new Date(t2 + 42000).toISOString(), completedAt: new Date(t2 + 52000).toISOString() },
        { key: 'deploy', name: 'Deploy', service: 'AWS CodeDeploy -> EC2 ASG', summary: 'Rolling deploy completed across 2 AZs', status: 'Succeeded', durationSec: 27, startedAt: new Date(t2 + 52000).toISOString(), completedAt: new Date(t2 + 79000).toISOString() },
      ],
      artifacts: [
        {
          name: 'codebuild-output-v2.14.2.zip',
          uri: 's3://deploypulse-artifacts-prod/builds/pipe-7839/codebuild-output-v2.14.2.zip',
          sizeKb: 1810,
          sha256: '4b227777d4dd1fc61c6f884f48641d02',
          stage: 'build',
        },
      ],
      logs: [
        { ts: new Date(t2 + 1000).toISOString(), stage: 'source', level: 'INFO', message: 'Pulled commit 4d12b0e from origin/main' },
        { ts: new Date(t2 + 38000).toISOString(), stage: 'build', level: 'OK', message: 'ECR push succeeded: v2.14.2-4d12b0e' },
        { ts: new Date(t2 + 78000).toISOString(), stage: 'deploy', level: 'OK', message: 'All EC2 targets healthy behind ALB' },
      ],
    },
  ];
}

const controlPlane: ControlPlaneState = {
  build: {
    version: 'v2.14.3',
    commitHash: '8f3c91a',
    ecrImageTag: 'v2.14.3-8f3c91a',
    ecrRepository: '914208112405.dkr.ecr.ap-south-1.amazonaws.com/deploypulse',
    deployedAt: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
    branch: 'main',
    commitMessage: 'perf: optimize ALB health probe keepalive & multi-stage Dockerfile',
    previousStableVersion: 'v2.14.2',
    previousStableCommit: '4d12b0e',
    previousStableTag: 'v2.14.2-4d12b0e',
    rollbackCount: 0,
    lastRollbackReason: null,
  },
  healthSimulation: {
    simulateFailure: false,
    consecutiveFailures: 0,
    failureThreshold: 3,
    rollbackInProgress: false,
  },
  asg: {
    name: 'deploypulse-prod-asg',
    minCapacity: 2,
    desiredCapacity: 2,
    maxCapacity: 6,
    targetCpuPercent: 65,
    lastScalingEvent: 'Baseline 2-AZ fleet healthy',
  },
  instances: [makeInstance(0, 'v2.14.3'), makeInstance(1, 'v2.14.3')],
  telemetryHistory: makeInitialTelemetry(),
  rds: {
    identifier: 'deploypulse-prod-rds-maz',
    engine: 'PostgreSQL 16.4 (Multi-AZ)',
    primaryAz: 'ap-south-1a',
    standbyAz: 'ap-south-1b',
    primarySubnet: '10.0.21.0/24',
    standbySubnet: '10.0.22.0/24',
    replicationLagMs: 4.2,
    connections: 18,
    status: 'available',
  },
  alb: {
    dnsName: 'deploypulse-prod-alb-849201.ap-south-1.elb.amazonaws.com',
    vpcCidr: '10.0.0.0/16',
    publicSubnets: ['10.0.1.0/24 (ap-south-1a)', '10.0.2.0/24 (ap-south-1b)'],
    privateAppSubnets: ['10.0.11.0/24 (ap-south-1a)', '10.0.12.0/24 (ap-south-1b)', '10.0.13.0/24 (ap-south-1c)'],
    privateDbSubnets: ['10.0.21.0/24 (ap-south-1a)', '10.0.22.0/24 (ap-south-1b)'],
    totalRequests: 4810,
    droppedRequests: 0,
  },
  pipelines: makeSeedPipelines(),
  alarms: [
    {
      id: 'alm-alb-unhealthy',
      name: 'ALB-UnhealthyHostCount',
      metric: 'UnHealthyHostCount >= 1 for 3 consecutive probes',
      threshold: '>= 1 target',
      state: 'OK',
      severity: 'critical',
      updatedAt: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
      detail: 'All registered targets passing /health with HTTP 200.',
    },
    {
      id: 'alm-asg-cpu',
      name: 'EC2-ASG-HighCPU-TargetTracking',
      metric: 'CPUUtilization >= 65% (2-period avg)',
      threshold: '>= 65% CPU',
      state: 'OK',
      severity: 'warning',
      updatedAt: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
      detail: 'Fleet average CPU within nominal operating band.',
    },
  ],
  cloudTrail: [
    {
      id: 'ct-301',
      timestamp: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
      actor: 'arn:aws:iam::914208112405:role/CodeDeployServiceRole',
      service: 'codedeploy.amazonaws.com',
      action: 'CompleteLifecycleAction',
      resource: 'deployment-group/deploypulse-prod',
      sourceIp: '52.66.114.28',
      outcome: 'Allowed',
    },
    {
      id: 'ct-300',
      timestamp: new Date(Date.now() - 1000 * 60 * 14).toISOString(),
      actor: 'arn:aws:iam::914208112405:role/CodeBuildECRRole',
      service: 'ecr.amazonaws.com',
      action: 'PutImage',
      resource: 'repository/deploypulse:v2.14.3-8f3c91a',
      sourceIp: '13.234.48.91',
      outcome: 'Allowed',
    },
    {
      id: 'ct-299',
      timestamp: new Date(Date.now() - 1000 * 60 * 44).toISOString(),
      actor: 'arn:aws:iam::914208112405:role/AutoScalingServiceRole',
      service: 'ec2.amazonaws.com',
      action: 'DescribeTargetHealth',
      resource: 'targetgroup/deploypulse-tg-80',
      sourceIp: '10.0.1.14',
      outcome: 'Allowed',
    },
  ],
  budget: computeBudgetStatus({
    budgetName: 'deploypulse-prod-monthly',
    monthlyLimitUsd: 350,
    currentSpendUsd: 164.8,
    dayOfMonth: 18,
    daysInMonth: 30,
  }),
  records: persisted.records,
};

function appendCloudTrail(event: Omit<CloudTrailEvent, 'id' | 'timestamp'>): void {
  controlPlane.cloudTrail.unshift({
    ...event,
    id: `ct-${randomHex(6)}`,
    timestamp: new Date().toISOString(),
  });
  if (controlPlane.cloudTrail.length > 18) {
    controlPlane.cloudTrail.length = 18;
  }
}

function updateAlarm(id: string, state: 'ALARM' | 'OK', detail: string): void {
  const alarm = controlPlane.alarms.find((a) => a.id === id);
  if (alarm) {
    alarm.state = state;
    alarm.detail = detail;
    alarm.updatedAt = new Date().toISOString();
  }
}

function executeAutomatedRollback(reason: string): void {
  if (controlPlane.healthSimulation.rollbackInProgress) return;
  controlPlane.healthSimulation.rollbackInProgress = true;

  const targetVersion = controlPlane.build.previousStableVersion;
  const targetCommit = controlPlane.build.previousStableCommit;
  const targetTag = controlPlane.build.previousStableTag;

  appendCloudTrail({
    actor: 'arn:aws:iam::914208112405:role/CodeDeployServiceRole',
    service: 'codedeploy.amazonaws.com',
    action: 'StopDeploymentAndRollback',
    resource: `ecr/deploypulse:${targetTag}`,
    sourceIp: '52.66.114.28',
    outcome: 'Triggered',
  });

  // Mark one target draining while keeping other targets serving traffic (zero dropped requests)
  if (controlPlane.instances[0]) {
    controlPlane.instances[0].health = 'draining';
  }

  setTimeout(() => {
    const prevCurrent = controlPlane.build.version;
    controlPlane.build = {
      ...controlPlane.build,
      version: targetVersion,
      commitHash: targetCommit,
      ecrImageTag: targetTag,
      deployedAt: new Date().toISOString(),
      commitMessage: `Automated CodeDeploy rollback from ${prevCurrent} -> ${targetVersion}`,
      rollbackCount: controlPlane.build.rollbackCount + 1,
      lastRollbackReason: reason,
    };

    controlPlane.instances.forEach((inst) => {
      inst.version = targetVersion;
      inst.health = 'healthy';
    });

    controlPlane.healthSimulation.simulateFailure = false;
    controlPlane.healthSimulation.consecutiveFailures = 0;
    controlPlane.healthSimulation.rollbackInProgress = false;

    updateAlarm(
      'alm-alb-unhealthy',
      'OK',
      `Automated rollback to ${targetVersion} restored 100% healthy ALB targets.`
    );

    appendCloudTrail({
      actor: 'arn:aws:iam::914208112405:role/CodeDeployServiceRole',
      service: 'elasticloadbalancing.amazonaws.com',
      action: 'RegisterTargets',
      resource: `targetgroup/deploypulse-tg-80 (${targetVersion})`,
      sourceIp: '52.66.114.28',
      outcome: 'Allowed',
    });
  }, 2400);
}

// Background telemetry heartbeat (updates CloudWatch CPU/mem/disk + auto-scaling cooldown)
setInterval(() => {
  activeLoadBoost = Math.max(0, activeLoadBoost * 0.82 - 1.5);

  const healthyOrInit = controlPlane.instances;
  let totalCpu = 0;
  let totalMem = 0;
  let totalDisk = 0;

  healthyOrInit.forEach((inst) => {
    if (inst.health === 'initializing') {
      inst.health = 'healthy';
    }
    const baseCpu = 22 + Math.random() * 10;
    const perInstanceBoost = activeLoadBoost / Math.max(1, healthyOrInit.length * 0.55);
    inst.cpu = Number(Math.min(98, Math.max(12, baseCpu + perInstanceBoost)).toFixed(1));
    inst.memory = Number(Math.min(92, Math.max(36, 44 + perInstanceBoost * 0.42 + Math.random() * 4)).toFixed(1));
    inst.disk = Number(Math.min(82, Math.max(32, 36 + Math.random() * 4)).toFixed(1));
    totalCpu += inst.cpu;
    totalMem += inst.memory;
    totalDisk += inst.disk;
  });

  const count = Math.max(1, healthyOrInit.length);
  const avgCpu = Number((totalCpu / count).toFixed(1));
  const avgMem = Number((totalMem / count).toFixed(1));
  const avgDisk = Number((totalDisk / count).toFixed(1));

  // Evaluate target-tracking Auto Scaling Group
  const decision = computeAutoScalingDecision({
    avgCpu,
    currentCount: controlPlane.instances.length,
    minCapacity: controlPlane.asg.minCapacity,
    maxCapacity: controlPlane.asg.maxCapacity,
    targetCpuPercent: controlPlane.asg.targetCpuPercent,
  });

  if (decision.action === 'scale-out' && decision.nextDesiredCapacity > controlPlane.instances.length) {
    const toAdd = decision.nextDesiredCapacity - controlPlane.instances.length;
    for (let i = 0; i < toAdd; i++) {
      const nextIdx = controlPlane.instances.length;
      controlPlane.instances.push(makeInstance(nextIdx, controlPlane.build.version, 'initializing'));
    }
    controlPlane.asg.desiredCapacity = controlPlane.instances.length;
    controlPlane.asg.lastScalingEvent = `Scaled out to ${controlPlane.instances.length} instances (${decision.reason})`;
    updateAlarm('alm-asg-cpu', 'ALARM', `Target tracking triggered scale-out at ${avgCpu}% avg CPU.`);
    appendCloudTrail({
      actor: 'arn:aws:iam::914208112405:role/AutoScalingServiceRole',
      service: 'autoscaling.amazonaws.com',
      action: 'SetDesiredCapacity',
      resource: `${controlPlane.asg.name} -> ${controlPlane.instances.length} EC2 targets`,
      sourceIp: '10.0.1.19',
      outcome: 'Triggered',
    });
  } else if (decision.action === 'scale-in' && activeLoadBoost < 3 && controlPlane.instances.length > controlPlane.asg.minCapacity) {
    controlPlane.instances.pop();
    controlPlane.asg.desiredCapacity = controlPlane.instances.length;
    controlPlane.asg.lastScalingEvent = `Scaled in to ${controlPlane.instances.length} instances after cooldown`;
    updateAlarm('alm-asg-cpu', 'OK', `Fleet cooled to ${avgCpu}% avg CPU; scaled back to ${controlPlane.instances.length} instances.`);
    appendCloudTrail({
      actor: 'arn:aws:iam::914208112405:role/AutoScalingServiceRole',
      service: 'autoscaling.amazonaws.com',
      action: 'TerminateInstanceInAutoScalingGroup',
      resource: `${controlPlane.asg.name} -> ${controlPlane.instances.length} EC2 targets`,
      sourceIp: '10.0.1.19',
      outcome: 'Allowed',
    });
  } else if (avgCpu < controlPlane.asg.targetCpuPercent) {
    updateAlarm('alm-asg-cpu', 'OK', `Fleet average CPU nominal at ${avgCpu}%.`);
  }

  // Update budget burn slightly with instance count
  const incrementalBurn = Number((controlPlane.instances.length * 0.015).toFixed(3));
  controlPlane.budget = computeBudgetStatus({
    budgetName: controlPlane.budget.budgetName,
    monthlyLimitUsd: controlPlane.budget.monthlyLimitUsd,
    currentSpendUsd: Math.min(controlPlane.budget.monthlyLimitUsd * 0.96, controlPlane.budget.currentSpendUsd + incrementalBurn),
    dayOfMonth: controlPlane.budget.dayOfMonth,
    daysInMonth: controlPlane.budget.daysInMonth,
  });

  controlPlane.rds.replicationLagMs = Number((3.4 + Math.random() * 2.1).toFixed(1));
  controlPlane.rds.connections = 14 + controlPlane.instances.length * 4 + Math.round(activeLoadBoost / 12);

  controlPlane.telemetryHistory.push({
    ts: new Date().toISOString(),
    cpu: avgCpu,
    memory: avgMem,
    disk: avgDisk,
    rps: Math.round(35 + activeLoadBoost * 2.4 + Math.random() * 8),
    activeInstances: controlPlane.instances.length,
  });
  if (controlPlane.telemetryHistory.length > 24) {
    controlPlane.telemetryHistory.shift();
  }
}, 2500);

// ---------------- Auth Helpers ----------------
function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const session = sessions.get(token);
  if (!session || session.expiresAt < Date.now()) {
    if (session) sessions.delete(token);
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }
  (req as Request & { authUser?: AuthUser }).authUser = session.user;
  next();
}

function createSession(user: AuthUser): string {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, {
    token,
    user,
    expiresAt: Date.now() + SESSION_TTL_MS,
  });
  return token;
}

function hasEnvAdminConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length >= 8);
}

// ---------------- Express App ----------------
async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Public ALB Health Check endpoint (demonstrates 200 OK vs 503 Unhealthy for CodeDeploy rollback)
  app.get('/health', (_req, res) => {
    if (controlPlane.healthSimulation.simulateFailure) {
      res.status(503).json({
        status: 'unhealthy',
        version: controlPlane.build.version,
        consecutiveFailures: controlPlane.healthSimulation.consecutiveFailures,
        detail: 'Simulated /health check failure active for ALB/CodeDeploy rollback verification',
      });
      return;
    }
    res.status(200).json({
      status: 'healthy',
      version: controlPlane.build.version,
      commit: controlPlane.build.commitHash,
      timestamp: new Date().toISOString(),
    });
  });

  // Auth status (checks whether initial operator account needs setup)
  app.get('/api/auth/status', (_req, res) => {
    res.json({
      needsInitialSetup: persisted.users.length === 0 && !hasEnvAdminConfigured(),
      registeredUsersCount: persisted.users.length,
      envAdminConfigured: hasEnvAdminConfigured(),
      defaultAdminEmail: process.env.ADMIN_EMAIL || 'ops@deploypulse.io',
    });
  });

  // Register / First-run operator setup
  app.post('/api/auth/register', (req, res) => {
    const body = req.body ?? {};
    const validation = validateRegisterForm({
      fullName: String(body.fullName ?? ''),
      email: String(body.email ?? ''),
      password: String(body.password ?? ''),
      confirmPassword: String(body.confirmPassword ?? ''),
    });

    if (!validation.valid) {
      res.status(400).json({ error: 'Please fix the highlighted validation errors.', errors: validation.errors });
      return;
    }

    const emailLower = String(body.email).trim().toLowerCase();
    if (persisted.users.some((u) => u.email.toLowerCase() === emailLower)) {
      res.status(409).json({
        error: 'An operator account with this email already exists.',
        errors: { email: 'An account with this email is already registered.' },
      });
      return;
    }

    const { salt, hash } = hashPassword(String(body.password));
    const newUser: StoredUser = {
      id: `usr-${randomHex(6)}`,
      fullName: String(body.fullName).trim(),
      email: emailLower,
      role: persisted.users.length === 0 ? 'admin' : 'operator',
      salt,
      passwordHash: hash,
      createdAt: new Date().toISOString(),
    };

    persisted.users.push(newUser);
    saveStore(persisted);

    const authUser = toAuthUser(newUser);
    const token = createSession(authUser);

    appendCloudTrail({
      actor: `operator/${authUser.email}`,
      service: 'sts.amazonaws.com',
      action: 'AssumeRoleWithOperatorSetup',
      resource: `role/${authUser.role}`,
      sourceIp: req.ip || '127.0.0.1',
      outcome: 'Allowed',
    });

    res.status(201).json({ token, user: authUser });
  });

  // Login
  app.post('/api/auth/login', (req, res) => {
    const body = req.body ?? {};
    const validation = validateLoginForm({
      email: String(body.email ?? ''),
      password: String(body.password ?? ''),
    });

    if (!validation.valid) {
      res.status(400).json({ error: 'Invalid credentials format.', errors: validation.errors });
      return;
    }

    const emailLower = String(body.email).trim().toLowerCase();
    const password = String(body.password);

    // Check configured env admin override first
    if (hasEnvAdminConfigured()) {
      const configuredEmail = (process.env.ADMIN_EMAIL || 'ops@deploypulse.io').trim().toLowerCase();
      const configuredPass = process.env.ADMIN_PASSCODE || '';
      const a = Buffer.from(password);
      const b = Buffer.from(configuredPass);
      if (emailLower === configuredEmail && a.length === b.length && crypto.timingSafeEqual(a, b)) {
        const envUser: AuthUser = {
          id: 'usr-env-admin',
          fullName: 'Cloud Operations Admin',
          email: configuredEmail,
          role: 'admin',
          createdAt: new Date().toISOString(),
        };
        const token = createSession(envUser);
        res.json({ token, user: envUser });
        return;
      }
    }

    const found = persisted.users.find((u) => u.email.toLowerCase() === emailLower);
    if (!found || !verifyPassword(password, found.salt, found.passwordHash)) {
      appendCloudTrail({
        actor: `anonymous/${emailLower}`,
        service: 'sts.amazonaws.com',
        action: 'OperatorSignIn',
        resource: 'console/deploypulse',
        sourceIp: req.ip || '127.0.0.1',
        outcome: 'Blocked',
      });
      res.status(401).json({
        error: 'Incorrect email or password. Create an operator account if this is your first visit.',
      });
      return;
    }

    const authUser = toAuthUser(found);
    const token = createSession(authUser);

    appendCloudTrail({
      actor: `operator/${authUser.email}`,
      service: 'sts.amazonaws.com',
      action: 'OperatorSignIn',
      resource: 'console/deploypulse',
      sourceIp: req.ip || '127.0.0.1',
      outcome: 'Allowed',
    });

    res.json({ token, user: authUser });
  });

  app.post('/api/auth/logout', requireAuth, (req, res) => {
    const token = extractBearerToken(req);
    if (token) sessions.delete(token);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req, res) => {
    const user = (req as Request & { authUser?: AuthUser }).authUser;
    res.json({ user });
  });

  // Full live control plane state
  app.get('/api/state', requireAuth, (_req, res) => {
    controlPlane.records = persisted.records;
    res.json(controlPlane);
  });

  // Zero-downtime rolling deployment probe
  app.get('/api/ping', requireAuth, (_req, res) => {
    const started = performance.now();
    requestSequence += 1;
    controlPlane.alb.totalRequests += 1;

    // If health failure simulation is active, advance ALB consecutive failure detection
    if (controlPlane.healthSimulation.simulateFailure && !controlPlane.healthSimulation.rollbackInProgress) {
      controlPlane.healthSimulation.consecutiveFailures += 1;
      const evalResult = evaluateRollbackTrigger({
        simulateFailure: controlPlane.healthSimulation.simulateFailure,
        consecutiveFailures: controlPlane.healthSimulation.consecutiveFailures,
        failureThreshold: controlPlane.healthSimulation.failureThreshold,
        activeVersion: controlPlane.build.version,
        previousStableVersion: controlPlane.build.previousStableVersion,
      });

      updateAlarm('alm-alb-unhealthy', 'ALARM', evalResult.summary);

      if (evalResult.shouldRollback) {
        executeAutomatedRollback(evalResult.summary);
      }
    }

    const selection = selectAlbTarget(controlPlane.instances, albPointer);
    albPointer = selection.nextPointer;
    const chosen = selection.target || controlPlane.instances[0];
    if (chosen) {
      chosen.requestsServed += 1;
    }

    const latencyMs = Number((6 + Math.random() * 14 + (performance.now() - started)).toFixed(1));
    res.json({
      ok: true,
      statusCode: 200,
      instanceId: chosen?.id || 'i-0fallback01',
      az: chosen?.az || 'ap-south-1a',
      subnet: chosen?.subnet || '10.0.11.0/24',
      version: chosen?.version || controlPlane.build.version,
      latencyMs,
      timestamp: new Date().toISOString(),
      albHealthState: controlPlane.healthSimulation.rollbackInProgress
        ? 'rolling-back'
        : controlPlane.healthSimulation.simulateFailure
        ? 'degraded'
        : 'healthy',
      requestSeq: requestSequence,
    });
  });

  // Toggle /health failure simulation
  app.post('/api/health/simulate', requireAuth, (req, res) => {
    const user = (req as Request & { authUser?: AuthUser }).authUser;
    const enable = Boolean(req.body?.simulateFailure);

    controlPlane.healthSimulation.simulateFailure = enable;
    controlPlane.healthSimulation.consecutiveFailures = enable ? 1 : 0;

    if (enable) {
      if (controlPlane.instances[0]) {
        controlPlane.instances[0].health = 'unhealthy';
      }
      updateAlarm(
        'alm-alb-unhealthy',
        'ALARM',
        `Target ${controlPlane.instances[0]?.id} returning HTTP 503 on /health (1/3 probes before CodeDeploy rollback).`
      );
      appendCloudTrail({
        actor: `operator/${user?.email || 'unknown'}`,
        service: 'elasticloadbalancing.amazonaws.com',
        action: 'InjectHealthCheckFailure',
        resource: `endpoint/health (${controlPlane.build.version})`,
        sourceIp: req.ip || '127.0.0.1',
        outcome: 'Triggered',
      });
    } else {
      controlPlane.healthSimulation.rollbackInProgress = false;
      controlPlane.instances.forEach((inst) => {
        inst.health = 'healthy';
      });
      updateAlarm('alm-alb-unhealthy', 'OK', 'Health probe manually restored to HTTP 200 OK.');
      appendCloudTrail({
        actor: `operator/${user?.email || 'unknown'}`,
        service: 'elasticloadbalancing.amazonaws.com',
        action: 'RestoreHealthCheck',
        resource: `endpoint/health (${controlPlane.build.version})`,
        sourceIp: req.ip || '127.0.0.1',
        outcome: 'Allowed',
      });
    }

    res.json({ healthSimulation: controlPlane.healthSimulation, alarms: controlPlane.alarms });
  });

  // Trigger a new CI/CD pipeline execution (Source -> Build & Test -> Gate -> Deploy)
  app.post('/api/pipelines/trigger', requireAuth, (req, res) => {
    const user = (req as Request & { authUser?: AuthUser }).authUser;
    const body = req.body ?? {};
    const validation = validatePipelineTrigger({
      commitMessage: String(body.commitMessage ?? ''),
      versionTag: String(body.versionTag ?? ''),
      branch: String(body.branch ?? 'main'),
    });

    if (!validation.valid) {
      res.status(400).json({ error: 'Pipeline trigger validation failed.', errors: validation.errors });
      return;
    }

    const version = String(body.versionTag).trim();
    const commitMessage = String(body.commitMessage).trim();
    const branch = String(body.branch).trim();
    const injectGateFailure = Boolean(body.injectGateFailure);
    const commitHash = randomHex(7);
    const runId = `pipe-${Math.floor(7850 + Math.random() * 1900)}`;
    const ecrTag = `${controlPlane.build.ecrRepository}:${version}-${commitHash}`;
    const nowIso = new Date().toISOString();

    const run: PipelineRun = {
      id: runId,
      version,
      commitHash,
      commitMessage,
      branch,
      ecrTag,
      triggeredBy: user?.email || 'operator',
      startedAt: nowIso,
      status: 'In Progress',
      injectedFailure: injectGateFailure,
      stages: [
        {
          key: 'source',
          name: 'Source',
          service: 'GitHub Webhook',
          summary: `Fetching ${branch}@${commitHash}`,
          status: 'In Progress',
          durationSec: 0,
          startedAt: nowIso,
          completedAt: null,
        },
        {
          key: 'build',
          name: 'Build & Test',
          service: 'AWS CodeBuild -> ECR',
          summary: 'Queued for multi-stage Docker build & unit tests',
          status: 'Pending',
          durationSec: 0,
          startedAt: null,
          completedAt: null,
        },
        {
          key: 'gate',
          name: 'Gate',
          service: 'Smoke & /health Check',
          summary: 'Awaiting ECR digest verification',
          status: 'Pending',
          durationSec: 0,
          startedAt: null,
          completedAt: null,
        },
        {
          key: 'deploy',
          name: 'Deploy',
          service: 'AWS CodeDeploy -> EC2 ASG',
          summary: 'Awaiting smoke gate clearance',
          status: 'Pending',
          durationSec: 0,
          startedAt: null,
          completedAt: null,
        },
      ],
      artifacts: [
        {
          name: `codebuild-output-${version}.zip`,
          uri: `s3://deploypulse-artifacts-prod/builds/${runId}/codebuild-output-${version}.zip`,
          sizeKb: 1864,
          sha256: randomHex(32),
          stage: 'build',
        },
        {
          name: `smoke-report-${version}.xml`,
          uri: `s3://deploypulse-artifacts-prod/builds/${runId}/smoke-report-${version}.xml`,
          sizeKb: 52,
          sha256: randomHex(32),
          stage: 'gate',
        },
        {
          name: `appspec-bundle-${version}.tar.gz`,
          uri: `s3://deploypulse-artifacts-prod/deployments/${runId}/appspec-bundle-${version}.tar.gz`,
          sizeKb: 318,
          sha256: randomHex(32),
          stage: 'deploy',
        },
      ],
      logs: [
        {
          ts: nowIso,
          stage: 'source',
          level: 'INFO',
          message: `GitHub push trigger received for ${branch}@${commitHash}: "${commitMessage}"`,
        },
      ],
    };

    controlPlane.pipelines.unshift(run);
    if (controlPlane.pipelines.length > 8) {
      controlPlane.pipelines.length = 8;
    }

    appendCloudTrail({
      actor: `operator/${user?.email || 'unknown'}`,
      service: 'codepipeline.amazonaws.com',
      action: 'StartPipelineExecution',
      resource: `pipeline/deploypulse-main (${runId})`,
      sourceIp: req.ip || '127.0.0.1',
      outcome: 'Allowed',
    });

    // Advance stages live so presenter can watch Source -> Build -> Gate -> Deploy
    setTimeout(() => {
      run.stages[0].status = 'Succeeded';
      run.stages[0].durationSec = 3;
      run.stages[0].completedAt = new Date().toISOString();
      run.stages[0].summary = `Commit ${commitHash} checked out from ${branch}`;

      run.stages[1].status = 'In Progress';
      run.stages[1].startedAt = new Date().toISOString();
      run.stages[1].summary = 'Running unit test suite & building Docker layers...';
      run.logs.push({
        ts: new Date().toISOString(),
        stage: 'build',
        level: 'INFO',
        message: 'AWS CodeBuild container provisioned; executing unit test suite (52 tests)...',
      });
    }, 900);

    setTimeout(() => {
      run.stages[1].status = 'Succeeded';
      run.stages[1].durationSec = 28;
      run.stages[1].completedAt = new Date().toISOString();
      run.stages[1].summary = `52/52 tests passed; pushed ECR tag ${version}-${commitHash}`;
      run.logs.push({
        ts: new Date().toISOString(),
        stage: 'build',
        level: 'OK',
        message: `Pushed multi-stage image to ${ecrTag} and uploaded build artifact to S3`,
      });

      run.stages[2].status = 'In Progress';
      run.stages[2].startedAt = new Date().toISOString();
      run.stages[2].summary = 'Probing canary /health and RDS Multi-AZ connectivity...';
      run.logs.push({
        ts: new Date().toISOString(),
        stage: 'gate',
        level: 'INFO',
        message: 'Executing smoke checks against canary ALB target group...',
      });
    }, 2400);

    setTimeout(() => {
      if (injectGateFailure) {
        run.stages[2].status = 'Failed';
        run.stages[2].durationSec = 9;
        run.stages[2].completedAt = new Date().toISOString();
        run.stages[2].summary = 'Smoke gate failed: canary /health returned HTTP 503';
        run.stages[3].status = 'Failed';
        run.stages[3].summary = 'Blocked by Gate failure; production untouched';
        run.status = 'Failed';
        run.logs.push({
          ts: new Date().toISOString(),
          stage: 'gate',
          level: 'ERROR',
          message: 'Smoke test failure injected: GET /health returned 503. Aborting CodeDeploy promotion.',
        });
        updateAlarm(
          'alm-alb-unhealthy',
          'ALARM',
          `Pipeline ${runId} blocked at Gate stage; production remains stable on ${controlPlane.build.version}.`
        );
        appendCloudTrail({
          actor: 'arn:aws:iam::914208112405:role/CodePipelineGateRole',
          service: 'codedeploy.amazonaws.com',
          action: 'AbortDeployment',
          resource: `pipeline/${runId} (${version})`,
          sourceIp: '52.66.114.28',
          outcome: 'Blocked',
        });
        return;
      }

      run.stages[2].status = 'Succeeded';
      run.stages[2].durationSec = 8;
      run.stages[2].completedAt = new Date().toISOString();
      run.stages[2].summary = 'Canary /health 200 OK (11ms p95); zero errors';
      run.logs.push({
        ts: new Date().toISOString(),
        stage: 'gate',
        level: 'OK',
        message: 'Smoke and health-check verification succeeded; initiating CodeDeploy rolling update.',
      });

      run.stages[3].status = 'In Progress';
      run.stages[3].startedAt = new Date().toISOString();
      run.stages[3].summary = 'Rolling replacement across EC2 Auto Scaling Group...';
    }, 4000);

    if (!injectGateFailure) {
      setTimeout(() => {
        run.stages[3].status = 'Succeeded';
        run.stages[3].durationSec = 24;
        run.stages[3].completedAt = new Date().toISOString();
        run.stages[3].summary = `All ${controlPlane.instances.length} EC2 targets running ${version} (0 dropped)`;
        run.status = 'Succeeded';
        run.logs.push({
          ts: new Date().toISOString(),
          stage: 'deploy',
          level: 'OK',
          message: `AWS CodeDeploy completed zero-downtime rollout to ${version} across ${controlPlane.instances.length} instances.`,
        });

        controlPlane.build = {
          ...controlPlane.build,
          previousStableVersion: controlPlane.build.version,
          previousStableCommit: controlPlane.build.commitHash,
          previousStableTag: controlPlane.build.ecrImageTag,
          version,
          commitHash,
          ecrImageTag: `${version}-${commitHash}`,
          deployedAt: new Date().toISOString(),
          branch,
          commitMessage,
        };
        controlPlane.instances.forEach((inst) => {
          inst.version = version;
          inst.health = 'healthy';
        });
        updateAlarm('alm-alb-unhealthy', 'OK', `All targets healthy on ${version}.`);
      }, 5600);
    }

    res.status(201).json({ run });
  });

  // Fetch specific pipeline logs & S3 artifacts
  app.get('/api/pipelines/:id/logs', requireAuth, (req, res) => {
    const run = controlPlane.pipelines.find((p) => p.id === req.params.id);
    if (!run) {
      res.status(404).json({ error: 'Pipeline execution not found.' });
      return;
    }
    res.json({
      id: run.id,
      version: run.version,
      ecrTag: run.ecrTag,
      status: run.status,
      artifacts: run.artifacts,
      logs: run.logs,
    });
  });

  // Load Testing / Traffic Generator endpoint (spurs CloudWatch CPU spike & EC2 Auto Scaling)
  app.post('/api/load-test', requireAuth, (req, res) => {
    const user = (req as Request & { authUser?: AuthUser }).authUser;
    const concurrency = Number(req.body?.concurrency ?? 16);
    const requestsCount = Number(req.body?.requestsCount ?? 120);

    const validation = validateLoadTestConfig({ concurrency, requestsCount });
    if (!validation.valid) {
      res.status(400).json({ error: 'Invalid load test configuration.', errors: validation.errors });
      return;
    }

    // Apply real burst load across targets
    const boost = Math.min(95, concurrency * 1.9 + requestsCount * 0.14);
    activeLoadBoost = Math.min(110, activeLoadBoost + boost);
    controlPlane.alb.totalRequests += requestsCount;

    const healthyTargets = controlPlane.instances.filter((i) => i.health === 'healthy');
    const perTarget = Math.max(1, Math.floor(requestsCount / Math.max(1, healthyTargets.length)));
    healthyTargets.forEach((inst) => {
      inst.requestsServed += perTarget;
      inst.cpu = Number(Math.min(96, inst.cpu + boost * 0.72).toFixed(1));
      inst.memory = Number(Math.min(89, inst.memory + boost * 0.25).toFixed(1));
    });

    const avgCpu =
      controlPlane.instances.reduce((sum, i) => sum + i.cpu, 0) /
      Math.max(1, controlPlane.instances.length);

    const scaling = computeAutoScalingDecision({
      avgCpu,
      currentCount: controlPlane.instances.length,
      minCapacity: controlPlane.asg.minCapacity,
      maxCapacity: controlPlane.asg.maxCapacity,
      targetCpuPercent: controlPlane.asg.targetCpuPercent,
    });

    if (scaling.action === 'scale-out' && scaling.nextDesiredCapacity > controlPlane.instances.length) {
      const toAdd = scaling.nextDesiredCapacity - controlPlane.instances.length;
      for (let i = 0; i < toAdd; i++) {
        controlPlane.instances.push(
          makeInstance(controlPlane.instances.length, controlPlane.build.version, 'initializing')
        );
      }
      controlPlane.asg.desiredCapacity = controlPlane.instances.length;
      controlPlane.asg.lastScalingEvent = `Load burst (${requestsCount} reqs @ ${concurrency}x) -> scaled to ${controlPlane.instances.length} instances`;
      updateAlarm(
        'alm-asg-cpu',
        'ALARM',
        `CloudWatch CPU reached ${avgCpu.toFixed(1)}% (>= ${controlPlane.asg.targetCpuPercent}%); ASG spinning up targets.`
      );
    }

    appendCloudTrail({
      actor: `operator/${user?.email || 'unknown'}`,
      service: 'autoscaling.amazonaws.com',
      action: 'ExecuteLoadBurst',
      resource: `${requestsCount} concurrent requests (${concurrency} workers)`,
      sourceIp: req.ip || '127.0.0.1',
      outcome: 'Triggered',
    });

    res.json({
      dispatched: requestsCount,
      concurrency,
      avgCpu: Number(avgCpu.toFixed(1)),
      activeInstances: controlPlane.instances.length,
      scalingDecision: scaling,
    });
  });

  // ---------------- Amazon RDS Multi-AZ CRUD (Deployment Logbook) ----------------
  app.get('/api/records', requireAuth, (_req, res) => {
    res.json({ records: persisted.records, rds: controlPlane.rds });
  });

  app.post('/api/records', requireAuth, (req, res) => {
    const user = (req as Request & { authUser?: AuthUser }).authUser;
    const body = req.body ?? {};
    const validation = validateRecordForm({
      title: String(body.title ?? ''),
      service: String(body.service ?? ''),
      environment: String(body.environment ?? 'production'),
      status: String(body.status ?? 'verified'),
      version: String(body.version ?? controlPlane.build.version),
      notes: String(body.notes ?? ''),
    });

    if (!validation.valid) {
      res.status(400).json({ error: 'Record validation failed.', errors: validation.errors });
      return;
    }

    const created: DeploymentRecord = {
      id: `rec-${Math.floor(9050 + Math.random() * 8900)}`,
      title: String(body.title).trim(),
      service: String(body.service).trim(),
      environment: body.environment,
      status: body.status,
      version: String(body.version).trim(),
      notes: String(body.notes ?? '').trim(),
      rdsSubnet: `private-db-1a (${controlPlane.rds.primarySubnet})`,
      replicatedToAz: controlPlane.rds.standbyAz,
      updatedBy: user?.email || 'operator',
      updatedAt: new Date().toISOString(),
    };

    persisted.records.unshift(created);
    saveStore(persisted);
    controlPlane.records = persisted.records;

    appendCloudTrail({
      actor: `operator/${user?.email || 'unknown'}`,
      service: 'rds.amazonaws.com',
      action: 'InsertDeploymentRecord',
      resource: `${controlPlane.rds.identifier}/${created.id}`,
      sourceIp: req.ip || '127.0.0.1',
      outcome: 'Allowed',
    });

    res.status(201).json({ record: created });
  });

  app.put('/api/records/:id', requireAuth, (req, res) => {
    const user = (req as Request & { authUser?: AuthUser }).authUser;
    const idx = persisted.records.findIndex((r) => r.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Record not found.' });
      return;
    }
    const existing = persisted.records[idx];
    const body = req.body ?? {};
    const nextPayload = {
      title: String(body.title ?? existing.title),
      service: String(body.service ?? existing.service),
      environment: String(body.environment ?? existing.environment),
      status: String(body.status ?? existing.status),
      version: String(body.version ?? existing.version),
      notes: String(body.notes ?? existing.notes),
    };

    const validation = validateRecordForm(nextPayload);
    if (!validation.valid) {
      res.status(400).json({ error: 'Record validation failed.', errors: validation.errors });
      return;
    }

    const updated: DeploymentRecord = {
      ...existing,
      title: nextPayload.title.trim(),
      service: nextPayload.service.trim(),
      environment: nextPayload.environment as DeploymentRecord['environment'],
      status: nextPayload.status as DeploymentRecord['status'],
      version: nextPayload.version.trim(),
      notes: nextPayload.notes.trim(),
      updatedBy: user?.email || existing.updatedBy,
      updatedAt: new Date().toISOString(),
    };

    persisted.records[idx] = updated;
    saveStore(persisted);
    controlPlane.records = persisted.records;

    appendCloudTrail({
      actor: `operator/${user?.email || 'unknown'}`,
      service: 'rds.amazonaws.com',
      action: 'UpdateDeploymentRecord',
      resource: `${controlPlane.rds.identifier}/${updated.id}`,
      sourceIp: req.ip || '127.0.0.1',
      outcome: 'Allowed',
    });

    res.json({ record: updated });
  });

  app.delete('/api/records/:id', requireAuth, (req, res) => {
    const user = (req as Request & { authUser?: AuthUser }).authUser;
    const idx = persisted.records.findIndex((r) => r.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Record not found.' });
      return;
    }
    const [removed] = persisted.records.splice(idx, 1);
    saveStore(persisted);
    controlPlane.records = persisted.records;

    appendCloudTrail({
      actor: `operator/${user?.email || 'unknown'}`,
      service: 'rds.amazonaws.com',
      action: 'DeleteDeploymentRecord',
      resource: `${controlPlane.rds.identifier}/${removed.id}`,
      sourceIp: req.ip || '127.0.0.1',
      outcome: 'Allowed',
    });

    res.json({ ok: true, deletedId: removed.id });
  });

  // Vite middleware in dev; static dist in prod
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DeployPulse server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();

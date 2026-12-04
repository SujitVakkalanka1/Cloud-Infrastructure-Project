export type StageStatus = 'Pending' | 'In Progress' | 'Succeeded' | 'Failed';

export type InstanceHealth = 'healthy' | 'unhealthy' | 'draining' | 'initializing';

export type RecordEnvironment = 'production' | 'staging' | 'canary';

export type RecordStatus = 'verified' | 'pending' | 'rolled-back';

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  role: 'admin' | 'operator';
  createdAt: string;
}

export interface BuildMetadata {
  version: string;
  commitHash: string;
  ecrImageTag: string;
  ecrRepository: string;
  deployedAt: string;
  branch: string;
  commitMessage: string;
  previousStableVersion: string;
  previousStableCommit: string;
  previousStableTag: string;
  rollbackCount: number;
  lastRollbackReason: string | null;
}

export interface Ec2Instance {
  id: string;
  az: 'ap-south-1a' | 'ap-south-1b' | 'ap-south-1c';
  subnet: string;
  privateIp: string;
  instanceType: string;
  health: InstanceHealth;
  cpu: number;
  memory: number;
  disk: number;
  version: string;
  requestsServed: number;
  launchedAt: string;
}

export interface PipelineStage {
  key: 'source' | 'build' | 'gate' | 'deploy';
  name: string;
  service: string;
  summary: string;
  status: StageStatus;
  durationSec: number;
  startedAt: string | null;
  completedAt: string | null;
}

export interface S3Artifact {
  name: string;
  uri: string;
  sizeKb: number;
  sha256: string;
  stage: 'build' | 'gate' | 'deploy';
}

export interface PipelineRun {
  id: string;
  version: string;
  commitHash: string;
  commitMessage: string;
  branch: string;
  ecrTag: string;
  triggeredBy: string;
  startedAt: string;
  status: StageStatus;
  injectedFailure: boolean;
  stages: PipelineStage[];
  artifacts: S3Artifact[];
  logs: Array<{
    ts: string;
    stage: 'source' | 'build' | 'gate' | 'deploy';
    level: 'INFO' | 'WARN' | 'ERROR' | 'OK';
    message: string;
  }>;
}

export interface DeploymentRecord {
  id: string;
  title: string;
  service: string;
  environment: RecordEnvironment;
  status: RecordStatus;
  version: string;
  notes: string;
  rdsSubnet: string;
  replicatedToAz: string;
  updatedBy: string;
  updatedAt: string;
}

export interface CloudWatchAlarm {
  id: string;
  name: string;
  metric: string;
  threshold: string;
  state: 'ALARM' | 'OK';
  severity: 'critical' | 'warning';
  updatedAt: string;
  detail: string;
}

export interface CloudTrailEvent {
  id: string;
  timestamp: string;
  actor: string;
  service: string;
  action: string;
  resource: string;
  sourceIp: string;
  outcome: 'Allowed' | 'Blocked' | 'Triggered';
}

export interface AwsBudgetStatus {
  budgetName: string;
  monthlyLimitUsd: number;
  currentSpendUsd: number;
  forecastedSpendUsd: number;
  percentUsed: number;
  alertLevel: 'nominal' | 'warning' | 'exceeded';
  dayOfMonth: number;
  daysInMonth: number;
}

export interface PingResult {
  ok: boolean;
  statusCode: number;
  instanceId: string;
  az: string;
  subnet: string;
  version: string;
  latencyMs: number;
  timestamp: string;
  albHealthState: 'healthy' | 'rolling-back' | 'degraded';
  requestSeq: number;
}

export interface ControlPlaneState {
  build: BuildMetadata;
  healthSimulation: {
    simulateFailure: boolean;
    consecutiveFailures: number;
    failureThreshold: number;
    rollbackInProgress: boolean;
  };
  asg: {
    name: string;
    minCapacity: number;
    desiredCapacity: number;
    maxCapacity: number;
    targetCpuPercent: number;
    lastScalingEvent: string;
  };
  instances: Ec2Instance[];
  telemetryHistory: Array<{
    ts: string;
    cpu: number;
    memory: number;
    disk: number;
    rps: number;
    activeInstances: number;
  }>;
  rds: {
    identifier: string;
    engine: string;
    primaryAz: string;
    standbyAz: string;
    primarySubnet: string;
    standbySubnet: string;
    replicationLagMs: number;
    connections: number;
    status: 'available';
  };
  alb: {
    dnsName: string;
    vpcCidr: string;
    publicSubnets: string[];
    privateAppSubnets: string[];
    privateDbSubnets: string[];
    totalRequests: number;
    droppedRequests: number;
  };
  pipelines: PipelineRun[];
  alarms: CloudWatchAlarm[];
  cloudTrail: CloudTrailEvent[];
  budget: AwsBudgetStatus;
  records: DeploymentRecord[];
}

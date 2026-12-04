import { useState, type FormEvent } from 'react';
import {
  Activity,
  AlertOctagon,
  Cpu,
  DollarSign,
  HardDrive,
  Network,
  Shield,
  Zap,
} from 'lucide-react';
import type { ControlPlaneState } from '../types/cloud';
import { validateLoadTestConfig } from '../utils/validation';
import { MagneticButton, SplitHeading, SpotlightCard } from './fx/MotionPrimitives';

interface InfrastructureSectionProps {
  state: ControlPlaneState;
  motionEnabled: boolean;
  onRunLoadTest: (payload: {
    concurrency: number;
    requestsCount: number;
  }) => Promise<{ ok: boolean; summary?: string; errors?: Record<string, string>; error?: string }>;
}

function Sparkline({
  values,
  stroke,
  maxVal = 100,
}: {
  values: number[];
  stroke: string;
  maxVal?: number;
}) {
  if (values.length < 2) return null;
  const w = 220;
  const h = 44;
  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = h - (Math.min(maxVal, Math.max(0, v)) / maxVal) * (h - 6) - 3;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="mt-3 h-11 w-full overflow-visible" aria-hidden="true">
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
}

export function InfrastructureSection({
  state,
  motionEnabled,
  onRunLoadTest,
}: InfrastructureSectionProps) {
  const { asg, instances, telemetryHistory, alb, rds, alarms, cloudTrail, budget } = state;

  const [concurrency, setConcurrency] = useState(24);
  const [requestsCount, setRequestsCount] = useState(200);
  const [loadErrors, setLoadErrors] = useState<Record<string, string>>({});
  const [loadStatus, setLoadStatus] = useState<string | null>(null);
  const [runningLoad, setRunningLoad] = useState(false);

  const latest = telemetryHistory[telemetryHistory.length - 1] || {
    cpu: 28,
    memory: 46,
    disk: 38,
    rps: 42,
    activeInstances: instances.length,
  };

  const healthyCount = instances.filter((i) => i.health === 'healthy').length;
  const unhealthyCount = instances.filter((i) => i.health === 'unhealthy').length;
  const initializingCount = instances.filter((i) => i.health === 'initializing').length;

  const handleLoadSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoadStatus(null);
    const check = validateLoadTestConfig({ concurrency, requestsCount });
    if (!check.valid) {
      setLoadErrors(check.errors as Record<string, string>);
      return;
    }
    setLoadErrors({});
    setRunningLoad(true);
    try {
      const res = await onRunLoadTest({ concurrency, requestsCount });
      if (!res.ok) {
        if (res.errors) setLoadErrors(res.errors);
        setLoadStatus(res.error || 'Load test failed.');
      } else if (res.summary) {
        setLoadStatus(res.summary);
      }
    } finally {
      setRunningLoad(false);
    }
  };

  return (
    <section id="infra" className="scroll-mt-20 py-10 pb-28">
      <SplitHeading
        index="04"
        title="infrastructure, scaling & cloudwatch"
        subtitle="ec2 auto scaling · load generator · multi-az vpc · cloudtrail · budgets"
        motionEnabled={motionEnabled}
      />

      {/* CloudWatch Telemetry Gauges + ASG Capacity */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <SpotlightCard motionEnabled={motionEnabled} tilt className="p-5">
          <div className="flex items-center justify-between text-xs text-[#5A5955] dark:text-[#9E9C94]">
            <span>CloudWatch CPU Avg</span>
            <Cpu className="h-4 w-4 text-[#2563EB] dark:text-[#3B82F6]" />
          </div>
          <p className="mt-2 font-display text-3xl font-bold tabular-nums text-[#111111] dark:text-[#F4F3EF]">
            {latest.cpu.toFixed(1)}%
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-[#5A5955] dark:text-[#9E9C94]">
            Target-tracking policy: {asg.targetCpuPercent}%
          </p>
          <Sparkline
            values={telemetryHistory.map((t) => t.cpu)}
            stroke={latest.cpu >= asg.targetCpuPercent ? '#DC2626' : '#2563EB'}
          />
        </SpotlightCard>

        <SpotlightCard motionEnabled={motionEnabled} tilt className="p-5">
          <div className="flex items-center justify-between text-xs text-[#5A5955] dark:text-[#9E9C94]">
            <span>Memory Utilization</span>
            <Activity className="h-4 w-4 text-[#16A34A]" />
          </div>
          <p className="mt-2 font-display text-3xl font-bold tabular-nums text-[#111111] dark:text-[#F4F3EF]">
            {latest.memory.toFixed(1)}%
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-[#5A5955] dark:text-[#9E9C94]">
            t3.medium · 4 GiB RAM per node
          </p>
          <Sparkline values={telemetryHistory.map((t) => t.memory)} stroke="#16A34A" />
        </SpotlightCard>

        <SpotlightCard motionEnabled={motionEnabled} tilt className="p-5">
          <div className="flex items-center justify-between text-xs text-[#5A5955] dark:text-[#9E9C94]">
            <span>EBS Disk Utilization</span>
            <HardDrive className="h-4 w-4 text-[#D97706]" />
          </div>
          <p className="mt-2 font-display text-3xl font-bold tabular-nums text-[#111111] dark:text-[#F4F3EF]">
            {latest.disk.toFixed(1)}%
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-[#5A5955] dark:text-[#9E9C94]">
            gp3 encrypted root volumes
          </p>
          <Sparkline values={telemetryHistory.map((t) => t.disk)} stroke="#D97706" />
        </SpotlightCard>

        <SpotlightCard motionEnabled={motionEnabled} tilt className="p-5">
          <div className="flex items-center justify-between text-xs text-[#5A5955] dark:text-[#9E9C94]">
            <span>Auto Scaling Group</span>
            <Zap className="h-4 w-4 text-[#2563EB] dark:text-[#3B82F6]" />
          </div>
          <p className="mt-2 font-display text-3xl font-bold tabular-nums text-[#111111] dark:text-[#F4F3EF]">
            {instances.length}{' '}
            <span className="font-mono text-sm font-normal text-[#5A5955] dark:text-[#9E9C94]">
              / {asg.maxCapacity} max
            </span>
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-[#5A5955] dark:text-[#9E9C94]">
            Min {asg.minCapacity} · Desired {asg.desiredCapacity} · {latest.rps} req/s
          </p>
          <div className="mt-4 grid grid-cols-6 gap-1.5" aria-label="ASG instance slots">
            {Array.from({ length: asg.maxCapacity }).map((_, idx) => {
              const inst = instances[idx];
              return (
                <div
                  key={idx}
                  className={`h-2.5 rounded-sm transition-colors ${
                    !inst
                      ? 'bg-black/10 dark:bg-white/10'
                      : inst.health === 'healthy'
                      ? 'bg-[#16A34A]'
                      : inst.health === 'initializing'
                      ? 'bg-[#2563EB]'
                      : 'bg-[#DC2626]'
                  }`}
                />
              );
            })}
          </div>
        </SpotlightCard>
      </div>

      {/* Load Testing Tool + ALB Target Health & Multi-AZ VPC Topology */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Load Generator */}
        <SpotlightCard motionEnabled={motionEnabled} className="p-6 lg:col-span-5">
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-[#2563EB] dark:text-[#3B82F6]" />
            <h3 className="font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EF]">
              Load Testing &amp; Auto Scaling Trigger
            </h3>
          </div>
          <p className="mt-1.5 text-xs text-[#5A5955] dark:text-[#9E9C94]">
            Send concurrent HTTP requests to spike EC2 CPU above {asg.targetCpuPercent}% and
            watch target-tracking Auto Scaling spin up new instances live.
          </p>

          <form onSubmit={handleLoadSubmit} noValidate className="mt-4 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="load-concurrency"
                  className="block text-xs font-medium text-[#111111] dark:text-[#F4F3EF]"
                >
                  Concurrent workers (2–64)
                </label>
                <input
                  id="load-concurrency"
                  type="number"
                  min={2}
                  max={64}
                  value={concurrency}
                  onChange={(e) => {
                    setConcurrency(Number(e.target.value));
                    if (loadErrors.concurrency) setLoadErrors((p) => ({ ...p, concurrency: '' }));
                  }}
                  aria-invalid={Boolean(loadErrors.concurrency)}
                  className="mt-1 w-full rounded-xl border border-black/15 bg-white px-3 py-2 font-mono text-xs tabular-nums text-[#111111] focus:border-[#2563EB] focus:outline-none dark:border-white/15 dark:bg-[#0C0C0E] dark:text-[#F4F3EF]"
                />
                {loadErrors.concurrency && (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                    {loadErrors.concurrency}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="load-requests"
                  className="block text-xs font-medium text-[#111111] dark:text-[#F4F3EF]"
                >
                  Total burst (10–500)
                </label>
                <input
                  id="load-requests"
                  type="number"
                  min={10}
                  max={500}
                  value={requestsCount}
                  onChange={(e) => {
                    setRequestsCount(Number(e.target.value));
                    if (loadErrors.requestsCount)
                      setLoadErrors((p) => ({ ...p, requestsCount: '' }));
                  }}
                  aria-invalid={Boolean(loadErrors.requestsCount)}
                  className="mt-1 w-full rounded-xl border border-black/15 bg-white px-3 py-2 font-mono text-xs tabular-nums text-[#111111] focus:border-[#2563EB] focus:outline-none dark:border-white/15 dark:bg-[#0C0C0E] dark:text-[#F4F3EF]"
                />
                {loadErrors.requestsCount && (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                    {loadErrors.requestsCount}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setConcurrency(12);
                  setRequestsCount(90);
                }}
                className="rounded-lg border border-black/12 px-2.5 py-1 font-mono text-[11px] text-[#5A5955] hover:border-[#2563EB] hover:text-[#111111] dark:border-white/12 dark:text-[#9E9C94]"
              >
                Warmup (12x / 90)
              </button>
              <button
                type="button"
                onClick={() => {
                  setConcurrency(36);
                  setRequestsCount(300);
                }}
                className="rounded-lg border border-black/12 px-2.5 py-1 font-mono text-[11px] text-[#5A5955] hover:border-[#2563EB] hover:text-[#111111] dark:border-white/12 dark:text-[#9E9C94]"
              >
                Scale-Out Spike (36x / 300)
              </button>
            </div>

            <MagneticButton
              type="submit"
              disabled={runningLoad}
              motionEnabled={motionEnabled}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#111111] px-4 py-2.5 text-xs font-semibold text-[#F4F3EF] transition-colors hover:bg-[#2563EB] disabled:opacity-50 dark:bg-[#F4F3EF] dark:text-[#111111] dark:hover:bg-[#3B82F6] dark:hover:text-white"
            >
              <Zap className="h-3.5 w-3.5" />
              <span>{runningLoad ? 'Sending Concurrent Burst...' : 'Generate Traffic Burst'}</span>
            </MagneticButton>
          </form>

          {loadStatus && (
            <p
              role="status"
              className="mt-3 rounded-xl bg-[#2563EB]/10 px-3 py-2 text-xs text-[#2563EB] dark:text-[#93C5FD]"
            >
              {loadStatus}
            </p>
          )}

          <p className="mt-4 border-t border-black/10 pt-3 font-mono text-[11px] text-[#5A5955] dark:border-white/10 dark:text-[#9E9C94]">
            Last ASG event: {asg.lastScalingEvent}
          </p>
        </SpotlightCard>

        {/* ALB Target Health & Multi-AZ VPC Network Topology */}
        <SpotlightCard motionEnabled={motionEnabled} className="p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 pb-3 dark:border-white/10">
            <div className="flex items-center gap-2">
              <Network className="h-4 w-4 text-[#2563EB] dark:text-[#3B82F6]" />
              <h3 className="font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EF]">
                ALB Target Health &amp; Multi-AZ VPC Topology
              </h3>
            </div>
            <span className="font-mono text-xs tabular-nums text-[#5A5955] dark:text-[#9E9C94]">
              VPC {alb.vpcCidr} · {healthyCount} healthy · {unhealthyCount} unhealthy
              {initializingCount > 0 ? ` · ${initializingCount} initializing` : ''}
            </span>
          </div>

          {/* 3-Tier VPC Flow: Public Subnets -> Private App Subnets -> Private DB Subnets */}
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="rounded-xl border border-black/10 bg-white/75 p-3.5 dark:border-white/10 dark:bg-[#0C0C0E]/75">
              <p className="font-mono text-[11px] font-semibold text-[#2563EB] dark:text-[#3B82F6]">
                1. Public Subnets (Edge)
              </p>
              <p className="mt-1 text-xs font-medium text-[#111111] dark:text-[#F4F3EF]">
                Internet Gateway -&gt; ALB
              </p>
              <ul className="mt-2 space-y-1 font-mono text-[11px] text-[#5A5955] dark:text-[#9E9C94]">
                {alb.publicSubnets.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-black/10 bg-white/75 p-3.5 dark:border-white/10 dark:bg-[#0C0C0E]/75">
              <p className="font-mono text-[11px] font-semibold text-[#16A34A]">
                2. Private App Subnets (EC2)
              </p>
              <p className="mt-1 text-xs font-medium text-[#111111] dark:text-[#F4F3EF]">
                Auto Scaling Target Group
              </p>
              <ul className="mt-2 space-y-1 font-mono text-[11px] text-[#5A5955] dark:text-[#9E9C94]">
                {alb.privateAppSubnets.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-black/10 bg-white/75 p-3.5 dark:border-white/10 dark:bg-[#0C0C0E]/75">
              <p className="font-mono text-[11px] font-semibold text-[#D97706]">
                3. Private DB Subnets (RDS)
              </p>
              <p className="mt-1 text-xs font-medium text-[#111111] dark:text-[#F4F3EF]">
                Multi-AZ Sync Primary + Standby
              </p>
              <ul className="mt-2 space-y-1 font-mono text-[11px] text-[#5A5955] dark:text-[#9E9C94]">
                <li>Primary: {rds.primarySubnet} ({rds.primaryAz})</li>
                <li>Standby: {rds.standbySubnet} ({rds.standbyAz})</li>
              </ul>
            </div>
          </div>

          {/* Active EC2 Target Table */}
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left font-mono text-xs tabular-nums">
              <thead>
                <tr className="border-b border-black/10 text-[11px] text-[#5A5955] dark:border-white/10 dark:text-[#9E9C94]">
                  <th className="py-2 pr-3 font-medium">Instance ID</th>
                  <th className="py-2 pr-3 font-medium">AZ / IP</th>
                  <th className="py-2 pr-3 font-medium">State</th>
                  <th className="py-2 pr-3 font-medium text-right">CPU</th>
                  <th className="py-2 pr-3 font-medium text-right">Mem</th>
                  <th className="py-2 font-medium text-right">Reqs</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/6 dark:divide-white/6">
                {instances.map((inst) => (
                  <tr key={inst.id}>
                    <td className="py-2 pr-3 font-medium text-[#111111] dark:text-[#F4F3EF]">
                      {inst.id}
                    </td>
                    <td className="py-2 pr-3 text-[#5A5955] dark:text-[#9E9C94]">
                      {inst.az} · {inst.privateIp}
                    </td>
                    <td
                      className={`py-2 pr-3 font-semibold ${
                        inst.health === 'healthy'
                          ? 'text-[#16A34A]'
                          : inst.health === 'unhealthy'
                          ? 'text-[#DC2626]'
                          : 'text-[#D97706]'
                      }`}
                    >
                      {inst.health}
                    </td>
                    <td className="py-2 pr-3 text-right">{inst.cpu.toFixed(1)}%</td>
                    <td className="py-2 pr-3 text-right">{inst.memory.toFixed(1)}%</td>
                    <td className="py-2 text-right">{inst.requestsServed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SpotlightCard>
      </div>

      {/* CloudWatch Alarms, CloudTrail Security Audit Feed & AWS Budgets */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* CloudWatch Alarms + AWS Budgets */}
        <SpotlightCard motionEnabled={motionEnabled} className="p-6 lg:col-span-5">
          <div className="flex items-center gap-2">
            <AlertOctagon className="h-4 w-4 text-[#2563EB] dark:text-[#3B82F6]" />
            <h3 className="font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EF]">
              CloudWatch Alarms &amp; AWS Budgets
            </h3>
          </div>

          <div className="mt-4 divide-y divide-black/10 dark:divide-white/10">
            {alarms.map((alarm) => (
              <div key={alarm.id} className="py-3 first:pt-0">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-mono text-xs font-semibold text-[#111111] dark:text-[#F4F3EF]">
                    {alarm.name}
                  </p>
                  <span
                    className={`font-mono text-xs font-bold ${
                      alarm.state === 'ALARM' ? 'text-[#DC2626]' : 'text-[#16A34A]'
                    }`}
                  >
                    {alarm.state}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#5A5955] dark:text-[#9E9C94]">{alarm.detail}</p>
              </div>
            ))}
          </div>

          {/* AWS Budgets cost-tracking status */}
          <div className="mt-5 border-t border-black/10 pt-5 dark:border-white/10">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <DollarSign className="h-4 w-4 text-[#16A34A]" />
                <span className="font-mono text-xs font-semibold text-[#111111] dark:text-[#F4F3EF]">
                  AWS Budgets · {budget.budgetName}
                </span>
              </div>
              <span
                className={`font-mono text-xs font-semibold capitalize ${
                  budget.alertLevel === 'exceeded'
                    ? 'text-[#DC2626]'
                    : budget.alertLevel === 'warning'
                    ? 'text-[#D97706]'
                    : 'text-[#16A34A]'
                }`}
              >
                {budget.alertLevel}
              </span>
            </div>

            <div className="mt-3 flex items-baseline justify-between font-mono text-xs tabular-nums">
              <span className="text-lg font-bold text-[#111111] dark:text-[#F4F3EF]">
                ${budget.currentSpendUsd.toFixed(2)}{' '}
                <span className="text-xs font-normal text-[#5A5955] dark:text-[#9E9C94]">
                  / ${budget.monthlyLimitUsd.toFixed(0)} limit
                </span>
              </span>
              <span className="text-[#5A5955] dark:text-[#9E9C94]">
                Forecast: ${budget.forecastedSpendUsd.toFixed(2)}
              </span>
            </div>

            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  budget.alertLevel === 'exceeded'
                    ? 'bg-[#DC2626]'
                    : budget.alertLevel === 'warning'
                    ? 'bg-[#D97706]'
                    : 'bg-[#16A34A]'
                }`}
                style={{ width: `${Math.min(100, budget.percentUsed)}%` }}
              />
            </div>

            <p className="mt-2 font-mono text-[11px] tabular-nums text-[#5A5955] dark:text-[#9E9C94]">
              {budget.percentUsed}% of monthly cap used · Day {budget.dayOfMonth} of{' '}
              {budget.daysInMonth}
            </p>
          </div>
        </SpotlightCard>

        {/* Read-only AWS CloudTrail Security Audit Feed */}
        <SpotlightCard motionEnabled={motionEnabled} className="p-6 lg:col-span-7">
          <div className="flex items-center justify-between gap-4 border-b border-black/10 pb-3 dark:border-white/10">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-[#2563EB] dark:text-[#3B82F6]" />
              <h3 className="font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EF]">
                AWS CloudTrail Security Audit Feed
              </h3>
            </div>
            <span className="font-mono text-[11px] text-[#5A5955] dark:text-[#9E9C94]">
              Read-only trail · ap-south-1
            </span>
          </div>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left font-mono text-xs tabular-nums">
              <thead>
                <tr className="border-b border-black/10 text-[11px] text-[#5A5955] dark:border-white/10 dark:text-[#9E9C94]">
                  <th className="py-2 pr-3 font-medium">Time</th>
                  <th className="py-2 pr-3 font-medium">Action</th>
                  <th className="py-2 pr-3 font-medium">Actor / Resource</th>
                  <th className="py-2 font-medium text-right">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/6 dark:divide-white/6">
                {cloudTrail.slice(0, 7).map((ev) => (
                  <tr key={ev.id}>
                    <td className="py-2.5 pr-3 whitespace-nowrap text-[#5A5955] dark:text-[#9E9C94]">
                      {new Date(ev.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="py-2.5 pr-3 font-medium text-[#111111] dark:text-[#F4F3EF]">
                      {ev.action}
                    </td>
                    <td className="max-w-[260px] truncate py-2.5 pr-3 text-[#5A5955] dark:text-[#9E9C94]" title={`${ev.actor} -> ${ev.resource}`}>
                      {ev.resource}
                    </td>
                    <td
                      className={`py-2.5 text-right font-semibold ${
                        ev.outcome === 'Blocked'
                          ? 'text-[#DC2626]'
                          : ev.outcome === 'Triggered'
                          ? 'text-[#D97706]'
                          : 'text-[#16A34A]'
                      }`}
                    >
                      {ev.outcome}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SpotlightCard>
      </div>
    </section>
  );
}

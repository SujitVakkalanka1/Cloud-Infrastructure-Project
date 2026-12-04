import { AlertTriangle, CheckCircle2, RefreshCw, RotateCcw, Server } from 'lucide-react';
import type { ControlPlaneState, PingResult } from '../types/cloud';
import { MagneticButton, SplitHeading, SpotlightCard } from './fx/MotionPrimitives';

interface LiveReleaseSectionProps {
  state: ControlPlaneState;
  pings: PingResult[];
  healthHttpCode: number;
  togglingHealth: boolean;
  motionEnabled: boolean;
  onToggleHealthFailure: (simulateFailure: boolean) => void;
  onManualPing: () => void;
}

export function LiveReleaseSection({
  state,
  pings,
  healthHttpCode,
  togglingHealth,
  motionEnabled,
  onToggleHealthFailure,
  onManualPing,
}: LiveReleaseSectionProps) {
  const { build, healthSimulation, alb } = state;
  const latestPing = pings[0];
  const isFailing = healthSimulation.simulateFailure;
  const isRollingBack = healthSimulation.rollbackInProgress;

  return (
    <section id="deploy" className="scroll-mt-20 py-10">
      <SplitHeading
        index="01"
        title="live release & zero-downtime"
        subtitle="ecr metadata · /health rollback · alb target polling"
        motionEnabled={motionEnabled}
      />

      {/* Build & Version Metadata Banner */}
      <SpotlightCard motionEnabled={motionEnabled} className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-6 border-b border-black/10 pb-5 dark:border-white/10">
          <div>
            <p className="font-mono text-xs text-[#5A5955] dark:text-[#9E9C94]">
              Active Production Release · Branch {build.branch}
            </p>
            <div className="mt-1.5 flex flex-wrap items-baseline gap-3">
              <h3 className="font-display text-3xl font-bold tabular-nums text-[#111111] dark:text-[#F4F3EF]">
                {build.version}
              </h3>
              <span className="font-mono text-xs text-[#2563EB] dark:text-[#3B82F6]">
                commit {build.commitHash}
              </span>
              <span aria-hidden="true" className="text-[#5A5955]">
                ·
              </span>
              <span className="font-mono text-xs tabular-nums text-[#5A5955] dark:text-[#9E9C94]">
                deployed {new Date(build.deployedAt).toLocaleTimeString()}
              </span>
            </div>
            <p className="mt-2 text-sm text-[#5A5955] dark:text-[#9E9C94]">
              {build.commitMessage}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <MagneticButton
              type="button"
              disabled={togglingHealth || isRollingBack}
              motionEnabled={motionEnabled}
              onClick={() => onToggleHealthFailure(!isFailing)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors disabled:opacity-60 ${
                isFailing
                  ? 'bg-[#16A34A] text-white hover:bg-[#15803D]'
                  : 'bg-[#DC2626] text-white hover:bg-[#B91C1C]'
              }`}
            >
              {isFailing ? (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Restore /health (200 OK)</span>
                </>
              ) : (
                <>
                  <AlertTriangle className="h-4 w-4" />
                  <span>Simulate /health Failure (503)</span>
                </>
              )}
            </MagneticButton>
          </div>
        </div>

        {/* Unboxed tabular metadata strip */}
        <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="font-mono text-[11px] text-[#5A5955] dark:text-[#9E9C94]">
              Amazon ECR Image Tag
            </p>
            <p className="mt-1 truncate font-mono text-xs font-medium text-[#111111] dark:text-[#F4F3EF]" title={`${build.ecrRepository}:${build.ecrImageTag}`}>
              {build.ecrImageTag}
            </p>
          </div>
          <div>
            <p className="font-mono text-[11px] text-[#5A5955] dark:text-[#9E9C94]">
              Previous Stable Rollback Target
            </p>
            <p className="mt-1 font-mono text-xs font-medium tabular-nums text-[#111111] dark:text-[#F4F3EF]">
              {build.previousStableVersion} · {build.previousStableCommit}
            </p>
          </div>
          <div>
            <p className="font-mono text-[11px] text-[#5A5955] dark:text-[#9E9C94]">
              Live /health Endpoint Response
            </p>
            <p
              className={`mt-1 font-mono text-xs font-semibold tabular-nums ${
                healthHttpCode === 200
                  ? 'text-[#16A34A]'
                  : 'text-[#DC2626]'
              }`}
            >
              HTTP {healthHttpCode} {healthHttpCode === 200 ? 'Healthy' : 'Service Unavailable'}
              {isFailing
                ? ` (${healthSimulation.consecutiveFailures}/${healthSimulation.failureThreshold} strikes)`
                : ''}
            </p>
          </div>
          <div>
            <p className="font-mono text-[11px] text-[#5A5955] dark:text-[#9E9C94]">
              CodeDeploy Automated Rollbacks
            </p>
            <p className="mt-1 font-mono text-xs font-medium tabular-nums text-[#111111] dark:text-[#F4F3EF]">
              {build.rollbackCount} executed
              {isRollingBack ? ' — rolling back now' : ''}
            </p>
          </div>
        </div>

        {(isFailing || isRollingBack || build.lastRollbackReason) && (
          <div
            role="status"
            className={`mt-5 flex items-start gap-3 rounded-xl border px-4 py-3 text-xs ${
              isRollingBack
                ? 'border-[#D97706]/35 bg-[#D97706]/10 text-[#92400E] dark:text-[#FCD34D]'
                : isFailing
                ? 'border-[#DC2626]/35 bg-[#DC2626]/10 text-[#991B1B] dark:text-[#FCA5A5]'
                : 'border-[#16A34A]/30 bg-[#16A34A]/8 text-[#166534] dark:text-[#86EFAC]'
            }`}
          >
            <RotateCcw className={`mt-0.5 h-4 w-4 shrink-0 ${isRollingBack ? 'animate-spin' : ''}`} />
            <div>
              <p className="font-semibold">
                {isRollingBack
                  ? `AWS CodeDeploy automated rollback in progress -> restoring ${build.previousStableVersion}`
                  : isFailing
                  ? `Simulated /health failure active (${healthSimulation.consecutiveFailures}/${healthSimulation.failureThreshold} ALB probe failures before automatic rollback)`
                  : `Last automated rollback recovered cleanly`}
              </p>
              {build.lastRollbackReason && !isFailing && !isRollingBack && (
                <p className="mt-0.5 opacity-90">{build.lastRollbackReason}</p>
              )}
            </div>
          </div>
        )}
      </SpotlightCard>

      {/* Zero-Downtime Rolling Deployment Indicator */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <SpotlightCard motionEnabled={motionEnabled} tilt className="p-6 lg:col-span-5">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Server className="h-4 w-4 text-[#2563EB] dark:text-[#3B82F6]" />
              <h3 className="font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EF]">
                Zero-Downtime ALB Probe
              </h3>
            </div>
            <button
              type="button"
              onClick={onManualPing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-black/12 px-2.5 py-1.5 font-mono text-[11px] font-medium text-[#111111] whitespace-nowrap shrink-0 transition-colors hover:border-[#2563EB] dark:border-white/15 dark:text-[#F4F3EF]"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Ping Now</span>
            </button>
          </div>

          <p className="mt-2 text-xs text-[#5A5955] dark:text-[#9E9C94]">
            Continuously polling the Application Load Balancer to prove traffic shifts across
            Availability Zones with zero dropped requests during rolling updates and rollbacks.
          </p>

          <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-black/10 pt-4 dark:border-white/10">
            <div>
              <dt className="font-mono text-[11px] text-[#5A5955] dark:text-[#9E9C94]">
                Last Serving EC2 ID
              </dt>
              <dd className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#111111] dark:text-[#F4F3EF]">
                {latestPing?.instanceId || 'Probing...'}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[11px] text-[#5A5955] dark:text-[#9E9C94]">
                Availability Zone
              </dt>
              <dd className="mt-1 font-mono text-sm font-semibold text-[#2563EB] dark:text-[#3B82F6]">
                {latestPing?.az || 'ap-south-1a'}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[11px] text-[#5A5955] dark:text-[#9E9C94]">
                Requests Served / Dropped
              </dt>
              <dd className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#16A34A]">
                {alb.totalRequests.toLocaleString()} / {alb.droppedRequests} dropped
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[11px] text-[#5A5955] dark:text-[#9E9C94]">
                Probe Latency &amp; Version
              </dt>
              <dd className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#111111] dark:text-[#F4F3EF]">
                {latestPing ? `${latestPing.latencyMs}ms · ${latestPing.version}` : '--'}
              </dd>
            </div>
          </dl>
        </SpotlightCard>

        <SpotlightCard motionEnabled={motionEnabled} className="p-6 lg:col-span-7">
          <div className="flex items-center justify-between gap-4">
            <h3 className="font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EF]">
              Live Traffic Shift Stream
            </h3>
            <span className="font-mono text-[11px] text-[#5A5955] dark:text-[#9E9C94]">
              ALB DNS: {alb.dnsName}
            </span>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left font-mono text-xs tabular-nums">
              <thead>
                <tr className="border-b border-black/10 text-[11px] text-[#5A5955] dark:border-white/10 dark:text-[#9E9C94]">
                  <th className="py-2 pr-3 font-medium">Seq</th>
                  <th className="py-2 pr-3 font-medium">EC2 Instance</th>
                  <th className="py-2 pr-3 font-medium">AZ</th>
                  <th className="py-2 pr-3 font-medium">Version</th>
                  <th className="py-2 pr-3 font-medium text-right">Latency</th>
                  <th className="py-2 font-medium text-right">HTTP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/6 dark:divide-white/6">
                {pings.slice(0, 7).map((p) => (
                  <tr key={p.requestSeq} className="transition-colors hover:bg-black/3 dark:hover:bg-white/4">
                    <td className="py-2 pr-3 text-[#5A5955] dark:text-[#9E9C94]">#{p.requestSeq}</td>
                    <td className="py-2 pr-3 font-medium text-[#111111] dark:text-[#F4F3EF]">
                      {p.instanceId}
                    </td>
                    <td className="py-2 pr-3 text-[#2563EB] dark:text-[#3B82F6]">{p.az}</td>
                    <td className="py-2 pr-3 text-[#111111] dark:text-[#F4F3EF]">{p.version}</td>
                    <td className="py-2 pr-3 text-right text-[#5A5955] dark:text-[#9E9C94]">
                      {p.latencyMs}ms
                    </td>
                    <td className="py-2 text-right font-semibold text-[#16A34A]">
                      {p.statusCode} OK
                    </td>
                  </tr>
                ))}
                {pings.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-[#5A5955] dark:text-[#9E9C94]">
                      Polling ALB targets...
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </SpotlightCard>
      </div>
    </section>
  );
}

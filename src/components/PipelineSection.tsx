import { useState, type FormEvent, type MouseEvent } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  FileCode2,
  Loader2,
  Play,
  X,
  XCircle,
} from 'lucide-react';
import type { PipelineRun, StageStatus } from '../types/cloud';
import { validatePipelineTrigger } from '../utils/validation';
import {
  GenerativePreviewCanvas,
  MagneticButton,
  SplitHeading,
  SpotlightCard,
} from './fx/MotionPrimitives';

interface PipelineSectionProps {
  pipelines: PipelineRun[];
  motionEnabled: boolean;
  authToken: string;
  onTriggerPipeline: (payload: {
    commitMessage: string;
    versionTag: string;
    branch: string;
    injectGateFailure: boolean;
  }) => Promise<{ ok: boolean; errors?: Record<string, string>; error?: string }>;
}

interface LogsDrawerData {
  id: string;
  version: string;
  ecrTag: string;
  status: StageStatus;
  artifacts: PipelineRun['artifacts'];
  logs: PipelineRun['logs'];
}

function StageStatusIcon({ status }: { status: StageStatus }) {
  if (status === 'Succeeded') return <CheckCircle2 className="h-4 w-4 text-[#16A34A]" />;
  if (status === 'Failed') return <XCircle className="h-4 w-4 text-[#DC2626]" />;
  if (status === 'In Progress')
    return <Loader2 className="h-4 w-4 animate-spin text-[#2563EB] dark:text-[#3B82F6]" />;
  return <Clock className="h-4 w-4 text-[#5A5955] dark:text-[#9E9C94]" />;
}

export function PipelineSection({
  pipelines,
  motionEnabled,
  authToken,
  onTriggerPipeline,
}: PipelineSectionProps) {
  const latestRun = pipelines[0];
  const [expandedId, setExpandedId] = useState<string | null>(pipelines[0]?.id || null);

  // Trigger form state
  const [commitMessage, setCommitMessage] = useState('feat: stream multi-stage ECR layers with tuned keepalive');
  const [versionTag, setVersionTag] = useState('v2.15.0');
  const [branch, setBranch] = useState('main');
  const [injectGateFailure, setInjectGateFailure] = useState(false);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [triggerError, setTriggerError] = useState<string | null>(null);
  const [triggering, setTriggering] = useState(false);

  // Floating generative hover preview (yoshik.xyz motif)
  const [hoverPreview, setHoverPreview] = useState<{
    seed: number;
    label: string;
    sublabel: string;
    x: number;
    y: number;
  } | null>(null);

  // S3 Build Artifacts & Logs Drawer state
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [drawerData, setDrawerData] = useState<LogsDrawerData | null>(null);
  const [logStageFilter, setLogStageFilter] = useState<'all' | 'source' | 'build' | 'gate' | 'deploy'>('all');
  const [copiedUri, setCopiedUri] = useState<string | null>(null);

  const handleTrigger = async (e: FormEvent) => {
    e.preventDefault();
    setTriggerError(null);
    const check = validatePipelineTrigger({ commitMessage, versionTag, branch });
    if (!check.valid) {
      setFormErrors(check.errors as Record<string, string>);
      return;
    }

    setFormErrors({});
    setTriggering(true);
    try {
      const res = await onTriggerPipeline({
        commitMessage,
        versionTag,
        branch,
        injectGateFailure,
      });
      if (!res.ok) {
        if (res.errors) setFormErrors(res.errors);
        setTriggerError(res.error || 'Unable to start pipeline execution.');
        return;
      }
      // Increment patch suggestion for convenience
      const match = /^v(\d+)\.(\d+)\.(\d+)$/.exec(versionTag.trim());
      if (match) {
        setVersionTag(`v${match[1]}.${match[2]}.${Number(match[3]) + 1}`);
      }
    } finally {
      setTriggering(false);
    }
  };

  const openLogsDrawer = async (runId: string) => {
    setDrawerOpen(true);
    setDrawerLoading(true);
    setLogStageFilter('all');
    try {
      const res = await fetch(`/api/pipelines/${encodeURIComponent(runId)}/logs`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = (await res.json()) as LogsDrawerData;
        setDrawerData(data);
      }
    } finally {
      setDrawerLoading(false);
    }
  };

  const handleRowHover = (e: MouseEvent, run: PipelineRun, idx: number) => {
    if (!motionEnabled || expandedId === run.id) {
      setHoverPreview(null);
      return;
    }
    const x = e.clientX + 24 + 210 > window.innerWidth ? e.clientX - 234 : e.clientX + 24;
    const y = Math.max(16, Math.min(window.innerHeight - 200, e.clientY - 70));
    setHoverPreview({
      seed: idx + run.id.length,
      label: `${run.version} · ${run.status}`,
      sublabel: `${run.branch}@${run.commitHash}`,
      x,
      y,
    });
  };

  const copyArtifactUri = async (uri: string) => {
    try {
      await navigator.clipboard.writeText(uri);
      setCopiedUri(uri);
      setTimeout(() => setCopiedUri(null), 1600);
    } catch {
      // Clipboard blocked in some headless contexts; ignore cleanly
    }
  };

  return (
    <section id="pipeline" className="scroll-mt-20 py-10">
      <SplitHeading
        index="03"
        title="ci/cd pipeline execution"
        subtitle="github -> codebuild/ecr -> smoke gate -> codedeploy"
        motionEnabled={motionEnabled}
      />

      {/* Latest Run 4-Stage Pipeline Visualizer */}
      {latestRun && (
        <SpotlightCard motionEnabled={motionEnabled} className="p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-black/10 pb-4 dark:border-white/10">
            <div>
              <p className="font-mono text-xs text-[#5A5955] dark:text-[#9E9C94]">
                Active Execution · {latestRun.id} · Triggered by {latestRun.triggeredBy}
              </p>
              <div className="mt-1 flex flex-wrap items-baseline gap-3">
                <h3 className="font-display text-2xl font-bold text-[#111111] dark:text-[#F4F3EF]">
                  {latestRun.version}
                </h3>
                <span className="font-mono text-xs text-[#5A5955] dark:text-[#9E9C94]">
                  {latestRun.branch}@{latestRun.commitHash}
                </span>
                <span
                  className={`font-mono text-xs font-semibold ${
                    latestRun.status === 'Succeeded'
                      ? 'text-[#16A34A]'
                      : latestRun.status === 'Failed'
                      ? 'text-[#DC2626]'
                      : 'text-[#2563EB] dark:text-[#3B82F6]'
                  }`}
                >
                  {latestRun.status}
                </span>
              </div>
            </div>

            <MagneticButton
              type="button"
              motionEnabled={motionEnabled}
              onClick={() => openLogsDrawer(latestRun.id)}
              className="inline-flex items-center gap-2 rounded-xl border border-black/15 bg-white px-4 py-2 text-xs font-semibold text-[#111111] whitespace-nowrap shrink-0 transition-colors hover:border-[#2563EB] hover:text-[#2563EB] dark:border-white/15 dark:bg-[#0C0C0E] dark:text-[#F4F3EF]"
            >
              <FileCode2 className="h-4 w-4" />
              <span>View S3 Artifacts &amp; Logs</span>
            </MagneticButton>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            {latestRun.stages.map((stage, idx) => (
              <div
                key={stage.key}
                className="flex flex-col justify-between rounded-xl border border-black/10 bg-white/70 p-4 dark:border-white/10 dark:bg-[#0C0C0E]/70"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-[#5A5955] dark:text-[#9E9C94]">
                      Stage 0{idx + 1}
                    </span>
                    <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold">
                      <StageStatusIcon status={stage.status} />
                      <span
                        className={
                          stage.status === 'Succeeded'
                            ? 'text-[#16A34A]'
                            : stage.status === 'Failed'
                            ? 'text-[#DC2626]'
                            : stage.status === 'In Progress'
                            ? 'text-[#2563EB] dark:text-[#3B82F6]'
                            : 'text-[#5A5955] dark:text-[#9E9C94]'
                        }
                      >
                        {stage.status}
                      </span>
                    </div>
                  </div>
                  <h4 className="mt-2 font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EF]">
                    {stage.name}
                  </h4>
                  <p className="font-mono text-[11px] text-[#2563EB] dark:text-[#3B82F6]">
                    {stage.service}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-[#5A5955] dark:text-[#9E9C94]">
                    {stage.summary}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-black/8 pt-2.5 font-mono text-[11px] tabular-nums text-[#5A5955] dark:border-white/8 dark:text-[#9E9C94]">
                  <span>Duration</span>
                  <span>{stage.durationSec > 0 ? `${stage.durationSec}s` : '--'}</span>
                </div>
              </div>
            ))}
          </div>
        </SpotlightCard>
      )}

      {/* Trigger New Push + Interruptible Accordion Run History */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <SpotlightCard motionEnabled={motionEnabled} className="p-6 lg:col-span-5">
          <h3 className="font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EF]">
            Trigger GitHub Push Pipeline
          </h3>
          <p className="mt-1 text-xs text-[#5A5955] dark:text-[#9E9C94]">
            Simulate a validated GitHub push to watch CodeBuild push a new ECR image, clear the
            smoke gate, and roll across EC2 targets.
          </p>

          <form onSubmit={handleTrigger} noValidate className="mt-4 space-y-3.5">
            <div>
              <label
                htmlFor="pipe-commit"
                className="block text-xs font-medium text-[#111111] dark:text-[#F4F3EF]"
              >
                Commit message
              </label>
              <input
                id="pipe-commit"
                type="text"
                value={commitMessage}
                onChange={(e) => {
                  setCommitMessage(e.target.value);
                  if (formErrors.commitMessage) setFormErrors((p) => ({ ...p, commitMessage: '' }));
                }}
                aria-invalid={Boolean(formErrors.commitMessage)}
                className="mt-1 w-full rounded-xl border border-black/15 bg-white px-3 py-2 text-xs text-[#111111] focus:border-[#2563EB] focus:outline-none dark:border-white/15 dark:bg-[#0C0C0E] dark:text-[#F4F3EF]"
              />
              {formErrors.commitMessage && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  {formErrors.commitMessage}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="pipe-tag"
                  className="block text-xs font-medium text-[#111111] dark:text-[#F4F3EF]"
                >
                  Target ECR version
                </label>
                <input
                  id="pipe-tag"
                  type="text"
                  value={versionTag}
                  onChange={(e) => {
                    setVersionTag(e.target.value);
                    if (formErrors.versionTag) setFormErrors((p) => ({ ...p, versionTag: '' }));
                  }}
                  aria-invalid={Boolean(formErrors.versionTag)}
                  className="mt-1 w-full rounded-xl border border-black/15 bg-white px-3 py-2 font-mono text-xs text-[#111111] focus:border-[#2563EB] focus:outline-none dark:border-white/15 dark:bg-[#0C0C0E] dark:text-[#F4F3EF]"
                />
                {formErrors.versionTag && (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                    {formErrors.versionTag}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="pipe-branch"
                  className="block text-xs font-medium text-[#111111] dark:text-[#F4F3EF]"
                >
                  Git branch
                </label>
                <input
                  id="pipe-branch"
                  type="text"
                  value={branch}
                  onChange={(e) => {
                    setBranch(e.target.value);
                    if (formErrors.branch) setFormErrors((p) => ({ ...p, branch: '' }));
                  }}
                  aria-invalid={Boolean(formErrors.branch)}
                  className="mt-1 w-full rounded-xl border border-black/15 bg-white px-3 py-2 font-mono text-xs text-[#111111] focus:border-[#2563EB] focus:outline-none dark:border-white/15 dark:bg-[#0C0C0E] dark:text-[#F4F3EF]"
                />
                {formErrors.branch && (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">{formErrors.branch}</p>
                )}
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 pt-1 text-xs text-[#5A5955] dark:text-[#9E9C94]">
              <input
                type="checkbox"
                checked={injectGateFailure}
                onChange={(e) => setInjectGateFailure(e.target.checked)}
                className="h-4 w-4 rounded border-black/20 accent-[#2563EB]"
              />
              <span>Inject failing smoke check at Gate stage (blocks prod rollout)</span>
            </label>

            {triggerError && (
              <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                {triggerError}
              </p>
            )}

            <MagneticButton
              type="submit"
              disabled={triggering}
              motionEnabled={motionEnabled}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              <span>{triggering ? 'Dispatching Webhook...' : 'Run CI/CD Pipeline'}</span>
            </MagneticButton>
          </form>
        </SpotlightCard>

        <SpotlightCard motionEnabled={motionEnabled} className="p-6 lg:col-span-7">
          <div className="flex items-center justify-between gap-4 border-b border-black/10 pb-3 dark:border-white/10">
            <h3 className="font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EF]">
              Execution History
            </h3>
            <span className="font-mono text-[11px] text-[#5A5955] dark:text-[#9E9C94]">
              {pipelines.length} recent runs
            </span>
          </div>

          <div className="divide-y divide-black/10 dark:divide-white/10">
            {pipelines.map((run, idx) => {
              const isOpen = expandedId === run.id;
              return (
                <div
                  key={run.id}
                  onMouseMove={(e) => handleRowHover(e, run, idx)}
                  onMouseLeave={() => setHoverPreview(null)}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => {
                      setHoverPreview(null);
                      setExpandedId(isOpen ? null : run.id);
                    }}
                    className="group flex w-full items-center justify-between gap-4 py-4 text-left"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-2.5">
                        <span className="row-title-breathe font-display text-xl font-bold text-[#111111] dark:text-[#F4F3EF]">
                          {run.version}
                        </span>
                        <span className="font-mono text-xs text-[#5A5955] dark:text-[#9E9C94]">
                          {run.id} · {run.commitHash}
                        </span>
                        <span
                          className={`font-mono text-xs font-semibold ${
                            run.status === 'Succeeded'
                              ? 'text-[#16A34A]'
                              : run.status === 'Failed'
                              ? 'text-[#DC2626]'
                              : 'text-[#2563EB] dark:text-[#3B82F6]'
                          }`}
                        >
                          {run.status}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs text-[#5A5955] dark:text-[#9E9C94]">
                        {run.commitMessage}
                      </p>
                    </div>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[#5A5955] transition-transform duration-200 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {isOpen && (
                    <div className="pb-4 pl-1">
                      <p className="font-mono text-[11px] break-all text-[#5A5955] dark:text-[#9E9C94]">
                        ECR Digest: {run.ecrTag}
                      </p>
                      <div className="mt-3 flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => openLogsDrawer(run.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#111111] px-3 py-1.5 text-xs font-medium text-[#F4F3EF] transition-colors hover:bg-[#2563EB] dark:bg-[#F4F3EF] dark:text-[#111111] dark:hover:bg-[#3B82F6] dark:hover:text-white"
                        >
                          <FileCode2 className="h-3.5 w-3.5" />
                          <span>Inspect S3 Artifacts &amp; Build Logs ({run.artifacts.length})</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </SpotlightCard>
      </div>

      {/* Floating Generative Preview Canvas on desktop row hover */}
      <GenerativePreviewCanvas
        seed={hoverPreview?.seed ?? 0}
        label={hoverPreview?.label ?? ''}
        sublabel={hoverPreview?.sublabel ?? ''}
        visible={Boolean(hoverPreview)}
        pos={{ x: hoverPreview?.x ?? 0, y: hoverPreview?.y ?? 0 }}
      />

      {/* S3 Build Artifacts & Logs Viewer Drawer */}
      {drawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Build artifacts and logs viewer"
          className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-xs"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="flex h-full w-full max-w-2xl flex-col border-l border-black/15 bg-[#FAF9F6] shadow-2xl dark:border-white/15 dark:bg-[#141418]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-black/10 px-6 py-4 dark:border-white/10">
              <div>
                <p className="font-mono text-xs text-[#2563EB] dark:text-[#3B82F6]">
                  Amazon S3 Artifacts &amp; CodeBuild Logs
                </p>
                <h3 className="font-display text-xl font-bold text-[#111111] dark:text-[#F4F3EF]">
                  {drawerData ? `${drawerData.version} (${drawerData.id})` : 'Loading run...'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close build logs drawer"
                className="rounded-lg p-2 text-[#5A5955] hover:bg-black/5 dark:text-[#9E9C94] dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5">
              {drawerLoading || !drawerData ? (
                <div className="flex items-center gap-2 py-12 font-mono text-xs text-[#5A5955]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Fetching S3 build manifest and stage logs...</span>
                </div>
              ) : (
                <>
                  {/* S3 Artifact List */}
                  <div>
                    <h4 className="font-mono text-xs font-semibold text-[#111111] dark:text-[#F4F3EF]">
                      Stored Amazon S3 Artifacts
                    </h4>
                    <div className="mt-3 divide-y divide-black/10 rounded-xl border border-black/10 bg-white px-4 dark:divide-white/10 dark:border-white/10 dark:bg-[#0C0C0E]">
                      {drawerData.artifacts.map((art) => (
                        <div
                          key={art.uri}
                          className="flex flex-wrap items-center justify-between gap-3 py-3"
                        >
                          <div className="min-w-0">
                            <p className="font-mono text-xs font-semibold text-[#111111] dark:text-[#F4F3EF]">
                              {art.name}
                            </p>
                            <p className="mt-0.5 truncate font-mono text-[11px] text-[#5A5955] dark:text-[#9E9C94]">
                              {art.uri}
                            </p>
                            <p className="mt-0.5 font-mono text-[10px] tabular-nums text-[#5A5955] dark:text-[#9E9C94]">
                              {art.sizeKb} KB · sha256:{art.sha256.slice(0, 14)}...
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => copyArtifactUri(art.uri)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-black/12 px-2.5 py-1.5 font-mono text-[11px] text-[#111111] transition-colors hover:border-[#2563EB] dark:border-white/15 dark:text-[#F4F3EF]"
                          >
                            <Copy className="h-3 w-3" />
                            <span>{copiedUri === art.uri ? 'Copied URI' : 'Copy S3 URI'}</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Stage Log Filter & Stream */}
                  <div className="mt-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-mono text-xs font-semibold text-[#111111] dark:text-[#F4F3EF]">
                        Execution Logs
                      </h4>
                      <div className="flex items-center gap-1 rounded-lg bg-black/5 p-1 dark:bg-white/8">
                        {(['all', 'source', 'build', 'gate', 'deploy'] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => setLogStageFilter(st)}
                            className={`rounded-md px-2.5 py-1 font-mono text-[11px] capitalize transition-colors ${
                              logStageFilter === st
                                ? 'bg-[#111111] text-[#F4F3EF] dark:bg-[#F4F3EF] dark:text-[#111111]'
                                : 'text-[#5A5955] hover:text-[#111111] dark:text-[#9E9C94]'
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="mt-3 space-y-2 rounded-xl border border-black/10 bg-[#111111] p-4 font-mono text-xs text-[#F4F3EF] dark:border-white/10">
                      {drawerData.logs
                        .filter((l) => logStageFilter === 'all' || l.stage === logStageFilter)
                        .map((entry, idx) => (
                          <div key={`${entry.ts}-${idx}`} className="flex gap-3 leading-relaxed">
                            <span className="shrink-0 tabular-nums text-white/45">
                              {new Date(entry.ts).toLocaleTimeString()}
                            </span>
                            <span
                              className={`shrink-0 font-semibold ${
                                entry.level === 'ERROR'
                                  ? 'text-red-400'
                                  : entry.level === 'OK'
                                  ? 'text-emerald-400'
                                  : entry.level === 'WARN'
                                  ? 'text-amber-400'
                                  : 'text-sky-400'
                              }`}
                            >
                              [{entry.stage.toUpperCase()}]
                            </span>
                            <span className="text-white/90">{entry.message}</span>
                          </div>
                        ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

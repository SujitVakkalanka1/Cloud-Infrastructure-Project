import { useState, type FormEvent } from 'react';
import { Database, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import type {
  ControlPlaneState,
  DeploymentRecord,
  RecordEnvironment,
  RecordStatus,
} from '../types/cloud';
import { validateRecordForm } from '../utils/validation';
import { MagneticButton, SplitHeading, SpotlightCard } from './fx/MotionPrimitives';

interface RdsCrudSectionProps {
  records: DeploymentRecord[];
  rds: ControlPlaneState['rds'];
  activeVersion: string;
  motionEnabled: boolean;
  onCreateRecord: (payload: {
    title: string;
    service: string;
    environment: RecordEnvironment;
    status: RecordStatus;
    version: string;
    notes: string;
  }) => Promise<{ ok: boolean; errors?: Record<string, string>; error?: string }>;
  onUpdateRecord: (
    id: string,
    payload: {
      title: string;
      service: string;
      environment: RecordEnvironment;
      status: RecordStatus;
      version: string;
      notes: string;
    }
  ) => Promise<{ ok: boolean; errors?: Record<string, string>; error?: string }>;
  onDeleteRecord: (id: string) => Promise<void>;
}

export function RdsCrudSection({
  records,
  rds,
  activeVersion,
  motionEnabled,
  onCreateRecord,
  onUpdateRecord,
  onDeleteRecord,
}: RdsCrudSectionProps) {
  const [filterEnv, setFilterEnv] = useState<'all' | RecordEnvironment>('all');
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [service, setService] = useState('edge-gateway');
  const [environment, setEnvironment] = useState<RecordEnvironment>('production');
  const [status, setStatus] = useState<RecordStatus>('verified');
  const [version, setVersion] = useState(activeVersion);
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formFeedback, setFormFeedback] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setService('edge-gateway');
    setEnvironment('production');
    setStatus('verified');
    setVersion(activeVersion);
    setNotes('');
    setErrors({});
  };

  const startEdit = (rec: DeploymentRecord) => {
    setEditingId(rec.id);
    setTitle(rec.title);
    setService(rec.service);
    setEnvironment(rec.environment);
    setStatus(rec.status);
    setVersion(rec.version);
    setNotes(rec.notes);
    setErrors({});
    setFormFeedback(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormFeedback(null);
    const payload = { title, service, environment, status, version, notes };
    const check = validateRecordForm(payload);
    if (!check.valid) {
      setErrors(check.errors as Record<string, string>);
      return;
    }

    setErrors({});
    setSaving(true);
    try {
      const result = editingId
        ? await onUpdateRecord(editingId, payload)
        : await onCreateRecord(payload);
      if (!result.ok) {
        if (result.errors) setErrors(result.errors);
        setFormFeedback(result.error || 'Could not save entry to RDS.');
        return;
      }
      setFormFeedback(
        editingId
          ? `Updated record ${editingId} on RDS primary & replicated to ${rds.standbyAz}.`
          : `Committed new entry to RDS primary (${rds.primaryAz}) & standby (${rds.standbyAz}).`
      );
      resetForm();
    } finally {
      setSaving(false);
    }
  };

  const q = search.trim().toLowerCase();
  const visibleRecords = records.filter((r) => {
    if (filterEnv !== 'all' && r.environment !== filterEnv) return false;
    if (!q) return true;
    return (
      r.title.toLowerCase().includes(q) ||
      r.service.toLowerCase().includes(q) ||
      r.version.toLowerCase().includes(q) ||
      r.notes.toLowerCase().includes(q)
    );
  });

  return (
    <section id="rds" className="scroll-mt-20 py-10">
      <SplitHeading
        index="02"
        title="amazon rds multi-az ledger"
        subtitle={`${rds.identifier} · ${rds.engine}`}
        motionEnabled={motionEnabled}
      />

      {/* RDS Connectivity Summary Strip */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-black/10 pb-4 font-mono text-xs text-[#5A5955] dark:border-white/10 dark:text-[#9E9C94]">
        <div className="flex flex-wrap items-center gap-3">
          <Database className="h-4 w-4 text-[#2563EB] dark:text-[#3B82F6]" />
          <span className="font-medium text-[#111111] dark:text-[#F4F3EF]">
            Primary {rds.primaryAz} ({rds.primarySubnet})
          </span>
          <span aria-hidden="true">-&gt;</span>
          <span>
            Standby {rds.standbyAz} ({rds.standbySubnet})
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-4 tabular-nums">
          <span>Sync lag: {rds.replicationLagMs}ms</span>
          <span aria-hidden="true">·</span>
          <span>Active pool: {rds.connections} conns</span>
          <span aria-hidden="true">·</span>
          <span className="font-semibold text-[#16A34A]">Status: {rds.status}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Validated CRUD Form */}
        <SpotlightCard motionEnabled={motionEnabled} className="p-6 lg:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EF]">
              {editingId ? `Edit Record (${editingId})` : 'Log Deployment Entry'}
            </h3>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                aria-label="Cancel editing record"
                className="inline-flex items-center gap-1 text-xs text-[#5A5955] hover:text-[#111111] dark:text-[#9E9C94] dark:hover:text-[#F4F3EF]"
              >
                <X className="h-3.5 w-3.5" />
                <span>Cancel</span>
              </button>
            )}
          </div>

          <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-3.5">
            <div>
              <label
                htmlFor="rds-title"
                className="block text-xs font-medium text-[#111111] dark:text-[#F4F3EF]"
              >
                Entry title
              </label>
              <input
                id="rds-title"
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (errors.title) setErrors((p) => ({ ...p, title: '' }));
                }}
                placeholder="e.g. Verified private subnet DB write"
                aria-invalid={Boolean(errors.title)}
                className="mt-1 w-full rounded-xl border border-black/15 bg-white px-3 py-2 text-sm text-[#111111] focus:border-[#2563EB] focus:outline-none dark:border-white/15 dark:bg-[#0C0C0E] dark:text-[#F4F3EF]"
              />
              {errors.title && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.title}</p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="rds-service"
                  className="block text-xs font-medium text-[#111111] dark:text-[#F4F3EF]"
                >
                  Service
                </label>
                <input
                  id="rds-service"
                  type="text"
                  value={service}
                  onChange={(e) => {
                    setService(e.target.value);
                    if (errors.service) setErrors((p) => ({ ...p, service: '' }));
                  }}
                  placeholder="checkout-api"
                  aria-invalid={Boolean(errors.service)}
                  className="mt-1 w-full rounded-xl border border-black/15 bg-white px-3 py-2 font-mono text-xs text-[#111111] focus:border-[#2563EB] focus:outline-none dark:border-white/15 dark:bg-[#0C0C0E] dark:text-[#F4F3EF]"
                />
                {errors.service && (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.service}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="rds-version"
                  className="block text-xs font-medium text-[#111111] dark:text-[#F4F3EF]"
                >
                  Version tag
                </label>
                <input
                  id="rds-version"
                  type="text"
                  value={version}
                  onChange={(e) => {
                    setVersion(e.target.value);
                    if (errors.version) setErrors((p) => ({ ...p, version: '' }));
                  }}
                  placeholder="v2.14.3"
                  aria-invalid={Boolean(errors.version)}
                  className="mt-1 w-full rounded-xl border border-black/15 bg-white px-3 py-2 font-mono text-xs text-[#111111] focus:border-[#2563EB] focus:outline-none dark:border-white/15 dark:bg-[#0C0C0E] dark:text-[#F4F3EF]"
                />
                {errors.version && (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.version}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="rds-env"
                  className="block text-xs font-medium text-[#111111] dark:text-[#F4F3EF]"
                >
                  Environment
                </label>
                <select
                  id="rds-env"
                  value={environment}
                  onChange={(e) => setEnvironment(e.target.value as RecordEnvironment)}
                  className="mt-1 w-full rounded-xl border border-black/15 bg-white px-3 py-2 text-xs text-[#111111] focus:border-[#2563EB] focus:outline-none dark:border-white/15 dark:bg-[#0C0C0E] dark:text-[#F4F3EF]"
                >
                  <option value="production">production</option>
                  <option value="staging">staging</option>
                  <option value="canary">canary</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="rds-status"
                  className="block text-xs font-medium text-[#111111] dark:text-[#F4F3EF]"
                >
                  Verification
                </label>
                <select
                  id="rds-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as RecordStatus)}
                  className="mt-1 w-full rounded-xl border border-black/15 bg-white px-3 py-2 text-xs text-[#111111] focus:border-[#2563EB] focus:outline-none dark:border-white/15 dark:bg-[#0C0C0E] dark:text-[#F4F3EF]"
                >
                  <option value="verified">verified</option>
                  <option value="pending">pending</option>
                  <option value="rolled-back">rolled-back</option>
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="rds-notes"
                className="block text-xs font-medium text-[#111111] dark:text-[#F4F3EF]"
              >
                Release notes
              </label>
              <textarea
                id="rds-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional migration or smoke verification details..."
                className="mt-1 w-full rounded-xl border border-black/15 bg-white px-3 py-2 text-xs text-[#111111] focus:border-[#2563EB] focus:outline-none dark:border-white/15 dark:bg-[#0C0C0E] dark:text-[#F4F3EF]"
              />
              {errors.notes && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.notes}</p>
              )}
            </div>

            {formFeedback && (
              <p
                role="status"
                className="rounded-lg bg-[#2563EB]/10 px-3 py-2 text-xs text-[#2563EB] dark:text-[#93C5FD]"
              >
                {formFeedback}
              </p>
            )}

            <MagneticButton
              type="submit"
              disabled={saving}
              motionEnabled={motionEnabled}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#111111] px-4 py-2.5 text-xs font-semibold text-[#F4F3EF] transition-colors hover:bg-[#2563EB] disabled:opacity-50 dark:bg-[#F4F3EF] dark:text-[#111111] dark:hover:bg-[#3B82F6] dark:hover:text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{saving ? 'Writing to RDS...' : editingId ? 'Save Changes' : 'Commit to RDS'}</span>
            </MagneticButton>
          </form>
        </SpotlightCard>

        {/* RDS Records Table */}
        <SpotlightCard motionEnabled={motionEnabled} className="p-6 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/10 pb-4 dark:border-white/10">
            <div className="flex items-center gap-1 rounded-lg bg-black/5 p-1 dark:bg-white/8">
              {(['all', 'production', 'staging', 'canary'] as const).map((env) => (
                <button
                  key={env}
                  type="button"
                  onClick={() => setFilterEnv(env)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize whitespace-nowrap shrink-0 transition-colors ${
                    filterEnv === env
                      ? 'bg-[#111111] text-[#F4F3EF] dark:bg-[#F4F3EF] dark:text-[#111111]'
                      : 'text-[#5A5955] hover:text-[#111111] dark:text-[#9E9C94] dark:hover:text-[#F4F3EF]'
                  }`}
                >
                  {env}
                </button>
              ))}
            </div>

            <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5A5955]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search deployment ledger..."
                aria-label="Search deployment ledger"
                className="w-full rounded-xl border border-black/12 bg-white py-1.5 pl-8 pr-3 text-xs text-[#111111] focus:border-[#2563EB] focus:outline-none dark:border-white/12 dark:bg-[#0C0C0E] dark:text-[#F4F3EF]"
              />
            </div>
          </div>

          <div className="mt-4 divide-y divide-black/8 dark:divide-white/8">
            {visibleRecords.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-sm font-medium text-[#111111] dark:text-[#F4F3EF]">
                  No deployment entries match your filter.
                </p>
                <p className="mt-1 text-xs text-[#5A5955] dark:text-[#9E9C94]">
                  Commit a new release entry using the form to test private-subnet RDS writes.
                </p>
              </div>
            ) : (
              visibleRecords.map((rec) => (
                <article
                  key={rec.id}
                  className="group flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-start"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <h4 className="row-title-breathe font-display text-base font-semibold text-[#111111] dark:text-[#F4F3EF]">
                        {rec.title}
                      </h4>
                      <span className="font-mono text-xs tabular-nums text-[#2563EB] dark:text-[#3B82F6]">
                        {rec.version}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#5A5955] dark:text-[#9E9C94]">
                      <span>{rec.service}</span>
                      <span aria-hidden="true">·</span>
                      <span>{rec.environment}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          rec.status === 'verified'
                            ? 'font-semibold text-[#16A34A]'
                            : rec.status === 'rolled-back'
                            ? 'font-semibold text-[#DC2626]'
                            : 'font-semibold text-[#D97706]'
                        }
                      >
                        {rec.status}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{rec.rdsSubnet}</span>
                    </div>
                    {rec.notes && (
                      <p className="mt-1.5 text-xs text-[#5A5955] dark:text-[#9E9C94]">
                        {rec.notes}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEdit(rec)}
                      aria-label={`Edit '${rec.title}'`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-black/10 text-[#5A5955] transition-colors hover:border-[#2563EB] hover:text-[#2563EB] dark:border-white/12 dark:text-[#9E9C94]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteRecord(rec.id)}
                      aria-label={`Delete '${rec.title}'`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-black/10 text-[#5A5955] transition-colors hover:border-red-500 hover:text-red-600 dark:border-white/12 dark:text-[#9E9C94]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </article>
              ))
            )}
          </div>
        </SpotlightCard>
      </div>
    </section>
  );
}

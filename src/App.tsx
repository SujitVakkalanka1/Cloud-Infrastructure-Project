import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import type {
  AuthUser,
  ControlPlaneState,
  PingResult,
  RecordEnvironment,
  RecordStatus,
} from './types/cloud';
import { AuthScreen } from './components/AuthScreen';
import { LiveReleaseSection } from './components/LiveReleaseSection';
import { RdsCrudSection } from './components/RdsCrudSection';
import { PipelineSection } from './components/PipelineSection';
import { InfrastructureSection } from './components/InfrastructureSection';
import { ParticleWordmark } from './components/fx/ParticleWordmark';
import { KineticCanvasLayer } from './components/fx/KineticCanvasLayer';
import { CurtainTransition } from './components/fx/CurtainTransition';
import { FloatingDock, type DockItem } from './components/fx/FloatingDock';
import { CommandPalette, type PaletteCommand } from './components/fx/CommandPalette';
import { ScrollProgressBar } from './components/fx/MotionPrimitives';

const DOCK_ITEMS: DockItem[] = [
  { id: 'top', label: 'overview', href: '#top' },
  { id: 'deploy', label: 'release', href: '#deploy' },
  { id: 'rds', label: 'rds', href: '#rds' },
  { id: 'pipeline', label: 'pipeline', href: '#pipeline' },
  { id: 'infra', label: 'infra', href: '#infra' },
];

export default function App() {
  // Auth session kept strictly in React memory (never localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);

  // Dual theme & motion preferences
  const [darkMode, setDarkMode] = useState(false);
  const [motionEnabled, setMotionEnabled] = useState(true);
  const [burstTrigger, setBurstTrigger] = useState<{ id: number; x: number; y: number } | null>(null);
  const [curtainActive, setCurtainActive] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [activeDockId, setActiveDockId] = useState('top');

  // Live control plane state
  const [state, setState] = useState<ControlPlaneState | null>(null);
  const [pings, setPings] = useState<PingResult[]>([]);
  const [healthHttpCode, setHealthHttpCode] = useState<number>(200);
  const [togglingHealth, setTogglingHealth] = useState(false);
  const [stateError, setStateError] = useState<string | null>(null);

  const tokenRef = useRef<string | null>(authToken);
  tokenRef.current = authToken;

  // Sync dark class and motion attribute on document root
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    document.documentElement.dataset.motion = motionEnabled ? 'on' : 'off';
  }, [motionEnabled]);

  // Global Cmd/Ctrl+K shortcut for Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && user) {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user]);

  const runCurtainTransition = useCallback(
    (callback: () => void) => {
      if (!motionEnabled) {
        callback();
        return;
      }
      setCurtainActive(true);
      setTimeout(() => {
        callback();
        setTimeout(() => setCurtainActive(false), 260);
      }, 300);
    },
    [motionEnabled]
  );

  const handleToggleTheme = useCallback((origin: { x: number; y: number }) => {
    setDarkMode((prev) => !prev);
    setBurstTrigger({ id: Date.now(), x: origin.x, y: origin.y });
  }, []);

  const authHeaders = useCallback((): HeadersInit => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (tokenRef.current) headers.Authorization = `Bearer ${tokenRef.current}`;
    return headers;
  }, []);

  const fetchState = useCallback(async () => {
    if (!tokenRef.current) return;
    try {
      const [stateRes, healthRes] = await Promise.all([
        fetch('/api/state', { headers: { Authorization: `Bearer ${tokenRef.current}` } }),
        fetch('/health'),
      ]);
      setHealthHttpCode(healthRes.status);
      if (stateRes.status === 401) {
        setAuthToken(null);
        setUser(null);
        return;
      }
      if (!stateRes.ok) {
        setStateError('Unable to refresh AWS telemetry.');
        return;
      }
      const data = (await stateRes.json()) as ControlPlaneState;
      setState(data);
      setStateError(null);
    } catch {
      setStateError('Connection interrupted while polling control plane.');
    }
  }, []);

  const fetchPing = useCallback(async () => {
    if (!tokenRef.current) return;
    try {
      const res = await fetch('/api/ping', {
        headers: { Authorization: `Bearer ${tokenRef.current}` },
      });
      if (!res.ok) return;
      const ping = (await res.json()) as PingResult;
      setPings((prev) => [ping, ...prev].slice(0, 12));
    } catch {
      // Transient polling errors ignored
    }
  }, []);

  // Poll live state & zero-downtime ALB probe when authenticated
  useEffect(() => {
    if (!authToken) return;
    fetchState();
    fetchPing();
    const stateTimer = window.setInterval(fetchState, 2200);
    const pingTimer = window.setInterval(fetchPing, 1700);
    return () => {
      window.clearInterval(stateTimer);
      window.clearInterval(pingTimer);
    };
  }, [authToken, fetchState, fetchPing]);

  // Track active scroll section for floating dock
  useEffect(() => {
    if (!user) return;
    const sectionIds = ['top', 'deploy', 'rds', 'pipeline', 'infra'];
    const onScroll = () => {
      const y = window.scrollY + 260;
      let current = 'top';
      for (const id of sectionIds) {
        const el = document.getElementById(id);
        if (el && el.offsetTop <= y) current = id;
      }
      setActiveDockId(current);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [user]);

  const handleAuthenticated = (token: string, authedUser: AuthUser) => {
    runCurtainTransition(() => {
      setAuthToken(token);
      setUser(authedUser);
      setPings([]);
      window.scrollTo({ top: 0 });
    });
  };

  const handleSignOut = async () => {
    if (authToken) {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => undefined);
    }
    runCurtainTransition(() => {
      setAuthToken(null);
      setUser(null);
      setState(null);
      setPings([]);
      setPaletteOpen(false);
      window.scrollTo({ top: 0 });
    });
  };

  const handleToggleHealthFailure = async (simulateFailure: boolean) => {
    setTogglingHealth(true);
    try {
      await fetch('/api/health/simulate', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ simulateFailure }),
      });
      await fetchState();
    } finally {
      setTogglingHealth(false);
    }
  };

  const handleCreateRecord = async (payload: {
    title: string;
    service: string;
    environment: RecordEnvironment;
    status: RecordStatus;
    version: string;
    notes: string;
  }) => {
    const res = await fetch('/api/records', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, errors: data.errors, error: data.error };
    await fetchState();
    return { ok: true };
  };

  const handleUpdateRecord = async (
    id: string,
    payload: {
      title: string;
      service: string;
      environment: RecordEnvironment;
      status: RecordStatus;
      version: string;
      notes: string;
    }
  ) => {
    const res = await fetch(`/api/records/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, errors: data.errors, error: data.error };
    await fetchState();
    return { ok: true };
  };

  const handleDeleteRecord = async (id: string) => {
    await fetch(`/api/records/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    await fetchState();
  };

  const handleTriggerPipeline = async (payload: {
    commitMessage: string;
    versionTag: string;
    branch: string;
    injectGateFailure: boolean;
  }) => {
    const res = await fetch('/api/pipelines/trigger', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, errors: data.errors, error: data.error };
    await fetchState();
    return { ok: true };
  };

  const handleRunLoadTest = async (payload: { concurrency: number; requestsCount: number }) => {
    const res = await fetch('/api/load-test', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, errors: data.errors, error: data.error };
    await fetchState();
    return {
      ok: true,
      summary: `Dispatched ${data.dispatched} requests (${data.concurrency} workers). Fleet CPU at ${data.avgCpu}%; ${data.activeInstances} EC2 targets active.`,
    };
  };

  const scrollToSection = (id: string, href: string) => {
    setActiveDockId(id);
    const target = document.querySelector(href);
    target?.scrollIntoView({ behavior: motionEnabled ? 'smooth' : 'auto' });
  };

  const commands: PaletteCommand[] = useMemo(
    () => [
      {
        id: 'go-deploy',
        label: 'Go to Live Release & Zero-Downtime Probe',
        group: 'Navigate',
        action: () => scrollToSection('deploy', '#deploy'),
      },
      {
        id: 'go-rds',
        label: 'Go to Amazon RDS Multi-AZ Ledger',
        group: 'Navigate',
        action: () => scrollToSection('rds', '#rds'),
      },
      {
        id: 'go-pipeline',
        label: 'Go to CI/CD Pipeline Execution Tracker',
        group: 'Navigate',
        action: () => scrollToSection('pipeline', '#pipeline'),
      },
      {
        id: 'go-infra',
        label: 'Go to CloudWatch, Auto Scaling & Topology',
        group: 'Navigate',
        action: () => scrollToSection('infra', '#infra'),
      },
      {
        id: 'sim-health',
        label: state?.healthSimulation.simulateFailure
          ? 'Restore /health to HTTP 200 OK'
          : 'Simulate /health Failure (HTTP 503 Rollback)',
        group: 'Operations',
        action: () => handleToggleHealthFailure(!state?.healthSimulation.simulateFailure),
      },
      {
        id: 'load-spike',
        label: 'Run Scale-Out Load Burst (36x / 300 reqs)',
        group: 'Operations',
        action: () => {
          handleRunLoadTest({ concurrency: 36, requestsCount: 300 });
          scrollToSection('infra', '#infra');
        },
      },
      {
        id: 'toggle-theme',
        label: darkMode ? 'Switch to Light Parchment Theme' : 'Switch to Dark Carbon Theme',
        group: 'Preferences',
        action: () => handleToggleTheme({ x: window.innerWidth / 2, y: window.innerHeight / 2 }),
      },
      {
        id: 'toggle-motion',
        label: motionEnabled ? 'Turn Off Kinetic Animations' : 'Turn On Kinetic Animations',
        group: 'Preferences',
        action: () => setMotionEnabled((m) => !m),
      },
      {
        id: 'signout',
        label: 'Sign Out of Control Plane',
        group: 'Account',
        action: handleSignOut,
      },
    ],
    [state, darkMode, motionEnabled]
  );

  const firingAlarms = state?.alarms.filter((a) => a.state === 'ALARM') || [];

  return (
    <div className="relative min-h-screen bg-[#F3F2EE] text-[#111111] transition-colors duration-200 dark:bg-[#0C0C0E] dark:text-[#F4F3EF]">
      {/* Viewfinder corner brackets */}
      <span aria-hidden="true" className="viewfinder-corner left-3 top-3 border-l border-t" />
      <span aria-hidden="true" className="viewfinder-corner right-3 top-3 border-r border-t" />
      <span aria-hidden="true" className="viewfinder-corner bottom-3 left-3 border-b border-l" />
      <span aria-hidden="true" className="viewfinder-corner bottom-3 right-3 border-b border-r" />

      <ScrollProgressBar />
      <KineticCanvasLayer
        darkMode={darkMode}
        motionEnabled={motionEnabled}
        burstTrigger={burstTrigger}
      />
      <CurtainTransition active={curtainActive} motionEnabled={motionEnabled} />

      {!user || !authToken ? (
        <AuthScreen
          darkMode={darkMode}
          motionEnabled={motionEnabled}
          onToggleTheme={handleToggleTheme}
          onToggleMotion={() => setMotionEnabled((m) => !m)}
          onAuthenticated={handleAuthenticated}
        />
      ) : (
        <>
          {/* Clean 3-Zone Top Bar Contract */}
          <header className="relative z-20 mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-5 sm:px-10">
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('top', '#top');
              }}
              className="font-display text-lg font-extrabold tracking-tight text-[#111111] whitespace-nowrap shrink-0 dark:text-[#F4F3EF]"
            >
              deploypulse.
            </a>

            <nav aria-label="Section shortcuts" className="hidden items-center gap-6 text-sm font-medium text-[#5A5955] md:flex dark:text-[#9E9C94]">
              <a
                href="#deploy"
                onClick={(e) => {
                  e.preventDefault();
                  scrollToSection('deploy', '#deploy');
                }}
                className="whitespace-nowrap shrink-0 transition-colors hover:text-[#111111] dark:hover:text-[#F4F3EF]"
              >
                Release
              </a>
              <a
                href="#rds"
                onClick={(e) => {
                  e.preventDefault();
                  scrollToSection('rds', '#rds');
                }}
                className="whitespace-nowrap shrink-0 transition-colors hover:text-[#111111] dark:hover:text-[#F4F3EF]"
              >
                RDS Ledger
              </a>
              <a
                href="#pipeline"
                onClick={(e) => {
                  e.preventDefault();
                  scrollToSection('pipeline', '#pipeline');
                }}
                className="whitespace-nowrap shrink-0 transition-colors hover:text-[#111111] dark:hover:text-[#F4F3EF]"
              >
                Pipeline
              </a>
              <a
                href="#infra"
                onClick={(e) => {
                  e.preventDefault();
                  scrollToSection('infra', '#infra');
                }}
                className="whitespace-nowrap shrink-0 transition-colors hover:text-[#111111] dark:hover:text-[#F4F3EF]"
              >
                CloudWatch
              </a>
            </nav>

            <button
              type="button"
              onClick={handleSignOut}
              className="rounded-xl border border-black/15 px-3.5 py-2 text-xs font-semibold text-[#111111] whitespace-nowrap shrink-0 transition-colors hover:border-[#2563EB] hover:text-[#2563EB] dark:border-white/15 dark:text-[#F4F3EF]"
            >
              Sign Out ({user.fullName.split(' ')[0]})
            </button>
          </header>

          <main id="top" className="relative z-10 mx-auto max-w-6xl px-6 sm:px-10">
            {/* Active CloudWatch Alarm Alert Banner */}
            {firingAlarms.length > 0 && (
              <div
                role="alert"
                className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DC2626]/40 bg-[#DC2626]/10 px-5 py-3.5 text-xs text-[#991B1B] dark:text-[#FCA5A5]"
              >
                <div className="flex items-center gap-2.5">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <div>
                    <span className="font-mono font-bold">
                      CLOUDWATCH ALARM ({firingAlarms.length} ACTIVE):
                    </span>{' '}
                    <span>{firingAlarms.map((a) => `${a.name} — ${a.detail}`).join(' · ')}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => scrollToSection('infra', '#infra')}
                  className="font-mono text-[11px] font-semibold underline underline-offset-2 whitespace-nowrap shrink-0"
                >
                  Inspect Alarms
                </button>
              </div>
            )}

            {stateError && (
              <div
                role="alert"
                className="mb-6 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-300"
              >
                {stateError}
              </div>
            )}

            {/* Hero with signature ParticleWordmark */}
            <section className="pt-2 pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-[#5A5955] dark:text-[#9E9C94]">
                <span>
                  Operator: {user.email} · Role: {user.role}
                </span>
                <span>ap-south-1 · Multi-AZ VPC · Live Telemetry</span>
              </div>

              <div className="mt-3 border-t border-black/10 py-2 dark:border-white/10">
                <ParticleWordmark
                  text="deploypulse"
                  darkMode={darkMode}
                  motionEnabled={motionEnabled}
                  height={210}
                />
              </div>
            </section>

            {!state ? (
              <div className="grid grid-cols-1 gap-6 py-8 md:grid-cols-2">
                <div className="h-44 animate-pulse rounded-2xl bg-black/6 dark:bg-white/6" />
                <div className="h-44 animate-pulse rounded-2xl bg-black/6 dark:bg-white/6" />
              </div>
            ) : (
              <>
                <LiveReleaseSection
                  state={state}
                  pings={pings}
                  healthHttpCode={healthHttpCode}
                  togglingHealth={togglingHealth}
                  motionEnabled={motionEnabled}
                  onToggleHealthFailure={handleToggleHealthFailure}
                  onManualPing={fetchPing}
                />

                <RdsCrudSection
                  records={state.records}
                  rds={state.rds}
                  activeVersion={state.build.version}
                  motionEnabled={motionEnabled}
                  onCreateRecord={handleCreateRecord}
                  onUpdateRecord={handleUpdateRecord}
                  onDeleteRecord={handleDeleteRecord}
                />

                <PipelineSection
                  pipelines={state.pipelines}
                  motionEnabled={motionEnabled}
                  authToken={authToken}
                  onTriggerPipeline={handleTriggerPipeline}
                />

                <InfrastructureSection
                  state={state}
                  motionEnabled={motionEnabled}
                  onRunLoadTest={handleRunLoadTest}
                />
              </>
            )}
          </main>

          <FloatingDock
            items={DOCK_ITEMS}
            activeId={activeDockId}
            darkMode={darkMode}
            motionEnabled={motionEnabled}
            onSelect={scrollToSection}
            onOpenPalette={() => setPaletteOpen(true)}
            onToggleTheme={handleToggleTheme}
            onToggleMotion={() => setMotionEnabled((m) => !m)}
            onSignOut={handleSignOut}
          />

          <CommandPalette
            open={paletteOpen}
            onClose={() => setPaletteOpen(false)}
            commands={commands}
          />
        </>
      )}
    </div>
  );
}

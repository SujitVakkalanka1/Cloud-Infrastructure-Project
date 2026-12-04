import type { AwsBudgetStatus, Ec2Instance } from '../types/cloud';

export interface ScalingDecision {
  action: 'scale-out' | 'scale-in' | 'hold';
  nextDesiredCapacity: number;
  reason: string;
}

export function computeAutoScalingDecision(params: {
  avgCpu: number;
  currentCount: number;
  minCapacity: number;
  maxCapacity: number;
  targetCpuPercent: number;
}): ScalingDecision {
  const { avgCpu, currentCount, minCapacity, maxCapacity, targetCpuPercent } = params;

  if (avgCpu >= targetCpuPercent && currentCount < maxCapacity) {
    const step = avgCpu >= targetCpuPercent + 20 ? 2 : 1;
    const next = Math.min(maxCapacity, currentCount + step);
    return {
      action: 'scale-out',
      nextDesiredCapacity: next,
      reason: `Average CPU ${avgCpu.toFixed(1)}% exceeded ${targetCpuPercent}% target tracking threshold`,
    };
  }

  if (avgCpu <= targetCpuPercent * 0.45 && currentCount > minCapacity) {
    const next = Math.max(minCapacity, currentCount - 1);
    return {
      action: 'scale-in',
      nextDesiredCapacity: next,
      reason: `Average CPU ${avgCpu.toFixed(1)}% cooled below ${(targetCpuPercent * 0.45).toFixed(0)}% scale-in threshold`,
    };
  }

  return {
    action: 'hold',
    nextDesiredCapacity: currentCount,
    reason: `Fleet balanced at ${currentCount} instances (${avgCpu.toFixed(1)}% avg CPU)`,
  };
}

export function selectAlbTarget(
  instances: Ec2Instance[],
  pointer: number
): { target: Ec2Instance | null; nextPointer: number } {
  const healthy = instances.filter((inst) => inst.health === 'healthy');
  if (healthy.length === 0) {
    return { target: null, nextPointer: pointer };
  }
  const index = Math.abs(pointer) % healthy.length;
  return {
    target: healthy[index],
    nextPointer: (index + 1) % healthy.length,
  };
}

export function evaluateRollbackTrigger(params: {
  simulateFailure: boolean;
  consecutiveFailures: number;
  failureThreshold: number;
  activeVersion: string;
  previousStableVersion: string;
}): {
  shouldRollback: boolean;
  targetVersion: string;
  summary: string;
} {
  const {
    simulateFailure,
    consecutiveFailures,
    failureThreshold,
    activeVersion,
    previousStableVersion,
  } = params;

  if (simulateFailure && consecutiveFailures >= failureThreshold) {
    return {
      shouldRollback: true,
      targetVersion: previousStableVersion,
      summary: `ALB detected ${consecutiveFailures}/${failureThreshold} failed /health checks on ${activeVersion}; rolling back to ${previousStableVersion}`,
    };
  }

  return {
    shouldRollback: false,
    targetVersion: activeVersion,
    summary: simulateFailure
      ? `Health probe failing (${consecutiveFailures}/${failureThreshold} before automated CodeDeploy rollback)`
      : `Target group healthy on ${activeVersion}`,
  };
}

export function computeBudgetStatus(params: {
  budgetName: string;
  monthlyLimitUsd: number;
  currentSpendUsd: number;
  dayOfMonth: number;
  daysInMonth: number;
}): AwsBudgetStatus {
  const safeDay = Math.max(1, Math.min(params.dayOfMonth, params.daysInMonth));
  const dailyBurn = params.currentSpendUsd / safeDay;
  const forecastedSpendUsd = Number((dailyBurn * params.daysInMonth).toFixed(2));
  const percentUsed = Number(((params.currentSpendUsd / params.monthlyLimitUsd) * 100).toFixed(1));
  const forecastRatio = forecastedSpendUsd / params.monthlyLimitUsd;

  const alertLevel: AwsBudgetStatus['alertLevel'] =
    percentUsed >= 100 || forecastRatio >= 1.05
      ? 'exceeded'
      : percentUsed >= 80 || forecastRatio >= 0.85
      ? 'warning'
      : 'nominal';

  return {
    budgetName: params.budgetName,
    monthlyLimitUsd: params.monthlyLimitUsd,
    currentSpendUsd: Number(params.currentSpendUsd.toFixed(2)),
    forecastedSpendUsd,
    percentUsed,
    alertLevel,
    dayOfMonth: safeDay,
    daysInMonth: params.daysInMonth,
  };
}

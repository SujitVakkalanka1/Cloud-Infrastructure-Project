import type { RecordEnvironment, RecordStatus } from '../types/cloud';

export interface ValidationResult<T extends string = string> {
  valid: boolean;
  errors: Partial<Record<T, string>>;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SEMVER_TAG_RE = /^v\d+\.\d+\.\d+(-[a-z0-9]+)?$/i;
const BRANCH_RE = /^[a-zA-Z0-9._/-]{2,64}$/;

export function validateLoginForm(input: {
  email: string;
  password: string;
}): ValidationResult<'email' | 'password'> {
  const errors: Partial<Record<'email' | 'password', string>> = {};
  const email = (input.email ?? '').trim();
  const password = input.password ?? '';

  if (!email) {
    errors.email = 'Operator email is required.';
  } else if (!EMAIL_RE.test(email)) {
    errors.email = 'Enter a valid email address (e.g. ops@deploypulse.io).';
  }

  if (!password) {
    errors.password = 'Password is required.';
  } else if (password.length < 8) {
    errors.password = 'Password must be at least 8 characters.';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function evaluatePasswordStrength(password: string): {
  score: number;
  label: 'Weak' | 'Fair' | 'Strong';
  missing: string[];
} {
  const missing: string[] = [];
  if (password.length < 8) missing.push('8+ characters');
  if (!/[A-Z]/.test(password)) missing.push('uppercase letter');
  if (!/[a-z]/.test(password)) missing.push('lowercase letter');
  if (!/\d/.test(password)) missing.push('number');
  if (!/[^A-Za-z0-9]/.test(password)) missing.push('special symbol');

  const score = 5 - missing.length;
  const label = score >= 5 ? 'Strong' : score >= 3 ? 'Fair' : 'Weak';
  return { score, label, missing };
}

export function validateRegisterForm(input: {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
}): ValidationResult<'fullName' | 'email' | 'password' | 'confirmPassword'> {
  const errors: Partial<Record<'fullName' | 'email' | 'password' | 'confirmPassword', string>> = {};
  const fullName = (input.fullName ?? '').trim();
  const email = (input.email ?? '').trim();
  const password = input.password ?? '';
  const confirmPassword = input.confirmPassword ?? '';

  if (!fullName) {
    errors.fullName = 'Full name is required.';
  } else if (fullName.length < 2 || fullName.length > 60) {
    errors.fullName = 'Name must be between 2 and 60 characters.';
  }

  if (!email) {
    errors.email = 'Operator email is required.';
  } else if (!EMAIL_RE.test(email)) {
    errors.email = 'Enter a valid email address.';
  }

  const strength = evaluatePasswordStrength(password);
  if (!password) {
    errors.password = 'Password is required.';
  } else if (strength.missing.length > 0) {
    errors.password = `Password needs: ${strength.missing.join(', ')}.`;
  }

  if (!confirmPassword) {
    errors.confirmPassword = 'Please confirm your password.';
  } else if (confirmPassword !== password) {
    errors.confirmPassword = 'Passwords do not match.';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

const VALID_ENVIRONMENTS: ReadonlySet<string> = new Set<RecordEnvironment>([
  'production',
  'staging',
  'canary',
]);
const VALID_STATUSES: ReadonlySet<string> = new Set<RecordStatus>([
  'verified',
  'pending',
  'rolled-back',
]);

export function validateRecordForm(input: {
  title: string;
  service: string;
  environment: string;
  status: string;
  version: string;
  notes: string;
}): ValidationResult<'title' | 'service' | 'environment' | 'status' | 'version' | 'notes'> {
  const errors: Partial<Record<'title' | 'service' | 'environment' | 'status' | 'version' | 'notes', string>> = {};
  const title = (input.title ?? '').trim();
  const service = (input.service ?? '').trim();
  const version = (input.version ?? '').trim();
  const notes = (input.notes ?? '').trim();

  if (!title) {
    errors.title = 'Entry title is required.';
  } else if (title.length < 3 || title.length > 100) {
    errors.title = 'Title must be 3 to 100 characters.';
  }

  if (!service) {
    errors.service = 'Target service name is required.';
  } else if (!/^[a-z0-9][a-z0-9-_]{1,39}$/i.test(service)) {
    errors.service = 'Use 2-40 letters, digits, hyphens, or underscores.';
  }

  if (!VALID_ENVIRONMENTS.has(input.environment)) {
    errors.environment = 'Choose production, staging, or canary.';
  }

  if (!VALID_STATUSES.has(input.status)) {
    errors.status = 'Choose verified, pending, or rolled-back.';
  }

  if (!version) {
    errors.version = 'Release version is required (e.g. v2.14.3).';
  } else if (!SEMVER_TAG_RE.test(version)) {
    errors.version = 'Use semantic version format like v2.14.3.';
  }

  if (notes.length > 400) {
    errors.notes = 'Release notes must be under 400 characters.';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function validatePipelineTrigger(input: {
  commitMessage: string;
  versionTag: string;
  branch: string;
}): ValidationResult<'commitMessage' | 'versionTag' | 'branch'> {
  const errors: Partial<Record<'commitMessage' | 'versionTag' | 'branch', string>> = {};
  const commitMessage = (input.commitMessage ?? '').trim();
  const versionTag = (input.versionTag ?? '').trim();
  const branch = (input.branch ?? '').trim();

  if (!commitMessage) {
    errors.commitMessage = 'Commit message is required.';
  } else if (commitMessage.length < 6 || commitMessage.length > 120) {
    errors.commitMessage = 'Commit message must be 6 to 120 characters.';
  }

  if (!versionTag) {
    errors.versionTag = 'Target image tag is required (e.g. v2.15.0).';
  } else if (!SEMVER_TAG_RE.test(versionTag)) {
    errors.versionTag = 'Version tag must match vX.Y.Z format.';
  }

  if (!branch) {
    errors.branch = 'Git branch is required.';
  } else if (!BRANCH_RE.test(branch)) {
    errors.branch = 'Enter a valid branch name (e.g. main or release/2.15).';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateLoadTestConfig(input: {
  concurrency: number;
  requestsCount: number;
}): ValidationResult<'concurrency' | 'requestsCount'> {
  const errors: Partial<Record<'concurrency' | 'requestsCount', string>> = {};
  if (!Number.isInteger(input.concurrency) || input.concurrency < 2 || input.concurrency > 64) {
    errors.concurrency = 'Concurrency must be an integer between 2 and 64.';
  }
  if (
    !Number.isInteger(input.requestsCount) ||
    input.requestsCount < 10 ||
    input.requestsCount > 500
  ) {
    errors.requestsCount = 'Request burst must be between 10 and 500.';
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

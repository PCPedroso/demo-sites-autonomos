import React from 'react';
import { Link2, MessageCircle, Search, Share2 } from 'lucide-react';
import type { GithubPrSuggestion } from '../../analytics/githubSyncSuggestion';
import type { ContactStatus } from '../../analytics/metrics';

export type AdminTab =
  | 'overview'
  | 'projects'
  | 'referrals'
  | 'pix'
  | 'messages'
  | 'alerts'
  | 'voice'
  | 'admins'
  | 'github'
  | 'manuals';
export type MessageFilter = 'all' | ContactStatus;

export interface GithubRemoteCommitSummary {
  sha: string;
  shortSha: string;
  message: string;
  authorName: string;
  dateIso: string;
  htmlUrl: string;
}

export interface GithubOpenPrSummary {
  number: number;
  title: string;
  branchName: string;
  htmlUrl: string;
  createdAtIso: string;
  authorLogin: string;
}

export interface GithubLocalVersionAnchor {
  repository: string;
  branch: string;
  commitHash: string;
  shortHash: string;
  commitDateIso: string;
  commitMessage: string;
  syncedAtIso: string;
  syncSource: string;
}

export interface GithubSyncStatusResponse {
  ok: boolean;
  environment: 'development' | 'production';
  availableInThisEnv: boolean;
  repoFullName: string;
  baseBranch: string;
  tokenConfigured: boolean;
  connectionOk: boolean;
  connectionError: string | null;
  baseCommit: GithubRemoteCommitSummary | null;
  localAnchor?: GithubLocalVersionAnchor | null;
  openPullRequests: GithubOpenPrSummary[];
  ignoredRules: string[];
}

export interface GithubDiffFileItem {
  path: string;
  status: 'added' | 'modified' | 'deleted';
  localSize: number;
  remoteSize: number;
  localSha?: string;
  remoteSha?: string;
}

export interface GithubDiffResponse {
  ok: boolean;
  repoFullName: string;
  baseBranch: string;
  baseCommit: GithubRemoteCommitSummary;
  added: GithubDiffFileItem[];
  modified: GithubDiffFileItem[];
  deleted: GithubDiffFileItem[];
  unchangedCount: number;
  skippedOversized: Array<{ path: string; size: number }>;
  ignoredRules: string[];
  openSyncPrs: GithubOpenPrSummary[];
  suggestion?: GithubPrSuggestion;
  error?: string;
}

export interface GithubCreatePrResponse {
  ok: boolean;
  prNumber?: number;
  prUrl?: string;
  branchName?: string;
  commitSha?: string;
  shortCommitSha?: string;
  filesCommitted?: number;
  addedCount?: number;
  modifiedCount?: number;
  deletedCount?: number;
  error?: string;
}

export type AlertChannelKey =
  | 'webhook'
  | 'whatsappCallMeBot'
  | 'whatsappCloud'
  | 'telegram'
  | 'resendEmail';

export interface ChannelDispatchDetail {
  channel: AlertChannelKey;
  label: string;
  ok: boolean;
  httpStatus: number | null;
  detail: string;
}

export interface ChannelDiagnosisItem {
  key: AlertChannelKey;
  label: string;
  state: 'active' | 'disabled' | 'incomplete' | 'invalid_format';
  hint: string;
}

export interface ServerAlertStatus {
  targetMasked: string;
  channels: {
    webhook: boolean;
    whatsappCallMeBot: boolean;
    whatsappCloud: boolean;
    telegram: boolean;
    resendEmail: boolean;
  };
  webhookProvider?: 'Discord' | 'Slack' | 'Webhook' | null;
  diagnostics?: ChannelDiagnosisItem[];
  anyExternalChannel: boolean;
  recentDispatches: Array<{
    protocol: string;
    event: string;
    originLabel?: string;
    atIso: string;
    attempted: string[];
    succeeded: string[];
    details?: ChannelDispatchDetail[];
    mode: 'external' | 'panel_only';
  }>;
}

export function formatDateTime(ms: number): string {
  if (!ms) return '—';
  return new Date(ms).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatIsoTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

export function renderSourceIcon(sourceKey: string): React.ReactNode {
  const key = (sourceKey || '').toLowerCase();
  if (key === 'google') {
    return (
      <Search
        className="w-4 h-4 text-sky-600 dark:text-[#38BDF8] shrink-0"
        aria-hidden="true"
      />
    );
  }
  if (key === 'whatsapp') {
    return (
      <MessageCircle
        className="w-4 h-4 text-emerald-600 dark:text-[#10B981] shrink-0"
        aria-hidden="true"
      />
    );
  }
  if (key === 'instagram') {
    return (
      <Share2
        className="w-4 h-4 text-emerald-600 dark:text-[#10B981] shrink-0"
        aria-hidden="true"
      />
    );
  }
  if (
    key === 'facebook' ||
    key === 'linkedin' ||
    key === 'tiktok' ||
    key === 'youtube'
  ) {
    return (
      <Share2
        className="w-4 h-4 text-sky-600 dark:text-[#38BDF8] shrink-0"
        aria-hidden="true"
      />
    );
  }
  return (
    <Link2
      className="w-4 h-4 text-slate-400 dark:text-slate-400 shrink-0"
      aria-hidden="true"
    />
  );
}

export function playNotificationChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [659.25, 880];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.12);
      gain.gain.setValueAtTime(0.001, now + idx * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.12 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.12 + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.12);
      osc.stop(now + idx * 0.12 + 0.26);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Ignore audio context restrictions
  }
}

export function downloadCsvFile(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

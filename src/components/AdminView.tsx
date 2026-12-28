import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Lock, Shield, ShieldCheck } from 'lucide-react';
import { api, setAuthToken } from '../lib/api';
import type { AdminOverview, AdminReportRow, AdminUserRow, ReportStatus } from '../shared/types';

interface AdminViewProps {
  onAdminAuthenticated: () => void;
  onBack?: () => void;
}

export const AdminView: React.FC<AdminViewProps> = ({ onAdminAuthenticated, onBack }) => {
  const [statusLoading, setStatusLoading] = useState(true);
  const [configuredViaEnv, setConfiguredViaEnv] = useState(false);
  const [claimed, setClaimed] = useState(false);
  const [passwordLocked, setPasswordLocked] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [reports, setReports] = useState<AdminReportRow[]>([]);
  const [activeTab, setActiveTab] = useState<'reports' | 'users'>('reports');
  const [actionMessage, setActionMessage] = useState('');

  const loadDashboard = useCallback(async () => {
    const [ov, us, rp] = await Promise.all([
      api.getAdminOverview(),
      api.getAdminUsers(),
      api.getAdminReports(),
    ]);
    setOverview(ov.overview);
    setUsers(us.users);
    setReports(rp.reports);
  }, []);

  useEffect(() => {
    api
      .getAdminStatus()
      .then(async (res) => {
        setConfiguredViaEnv(res.configuredViaEnv);
        setClaimed(res.claimed);
        setPasswordLocked(res.passwordLocked);
        setIsAdmin(res.isAdminSession);
        if (res.isAdminSession) {
          await loadDashboard();
        }
      })
      .catch(() => {})
      .finally(() => setStatusLoading(false));
  }, [loadDashboard]);

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (passcode.length < 8) {
      setAuthError('Admin password must be at least 8 characters.');
      return;
    }
    if (passcode !== confirmPasscode) {
      setAuthError('Passwords do not match.');
      return;
    }
    setAuthBusy(true);
    try {
      const res = await api.setupAdmin(passcode);
      setAuthToken(res.token);
      setClaimed(true);
      setPasswordLocked(res.passwordLocked);
      setIsAdmin(true);
      onAdminAuthenticated();
      await loadDashboard();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to complete admin setup.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    try {
      const res = await api.loginAdmin(passcode);
      setAuthToken(res.token);
      setIsAdmin(true);
      onAdminAuthenticated();
      await loadDashboard();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Invalid admin passcode.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleToggleUserStatus = async (userRow: AdminUserRow) => {
    const nextStatus = userRow.status === 'active' ? 'suspended' : 'active';
    setActionMessage('');
    await api.updateUserStatus(userRow.id, nextStatus);
    setActionMessage(
      `${userRow.displayName} account is now ${nextStatus === 'suspended' ? 'suspended' : 'active'}.`
    );
    await loadDashboard();
  };

  const handleUpdateReport = async (
    report: AdminReportRow,
    status: ReportStatus,
    suspendUser: boolean = false
  ) => {
    setActionMessage('');
    await api.updateReport(report.id, {
      status,
      adminNotes: suspendUser
        ? 'Account suspended following moderation review.'
        : `Marked ${status} by moderation.`,
      suspendUser,
    });
    setActionMessage(
      suspendUser
        ? `Report #${report.id} resolved and ${report.reportedUserName} suspended.`
        : `Report #${report.id} updated to ${status}.`
    );
    await loadDashboard();
  };

  if (statusLoading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <div className="h-56 rounded-3xl border border-[var(--c-border)] bg-[var(--c-surface)] animate-pulse" />
      </div>
    );
  }

  if (!isAdmin) {
    const needsFirstRunSetup = !configuredViaEnv && !claimed;

    return (
      <div className="min-h-full flex flex-col items-center justify-center px-4 py-10">
        <div className="w-full max-w-sm">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--c-text-muted)] hover:text-[var(--c-text)] transition-colors cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back
            </button>
          )}
          <div className="rounded-[1.75rem] border border-[var(--c-border-strong)] bg-[var(--c-surface)] p-7 shadow-[var(--c-shadow)]">
          <div className="flex items-center gap-2 text-[var(--c-accent-text)]">
            <Lock className="h-4 w-4" aria-hidden="true" />
            <span className="text-xs font-semibold">Moderation</span>
          </div>
          <h1 className="mt-2.5 font-display text-xl font-bold text-[var(--c-text)]">
            {needsFirstRunSetup ? 'Set permanent admin password' : 'Admin sign in'}
          </h1>
          <p className="mt-1 text-xs text-[var(--c-text-muted)]">
            {needsFirstRunSetup
              ? 'Choose an 8+ character password. Once set, it is permanently locked and cannot be changed.'
              : 'Enter the locked admin password. It cannot be changed or reset.'}
          </p>

          <form onSubmit={needsFirstRunSetup ? handleSetup : handleLogin} className="mt-5 space-y-4">
            <div>
              <label htmlFor="admin-passcode" className="block text-xs font-medium text-[var(--c-text-2)]">
                {needsFirstRunSetup ? 'New Admin Password' : 'Passcode'}
              </label>
              <input
                id="admin-passcode"
                type="password"
                required
                minLength={needsFirstRunSetup ? 8 : 1}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Enter passcode"
                className="mt-1.5 w-full rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] px-3.5 py-2.5 text-sm text-[var(--c-text)] focus:border-violet-500 focus:outline-none"
              />
            </div>

            {needsFirstRunSetup && (
              <div>
                <label htmlFor="admin-passcode-confirm" className="block text-xs font-medium text-[var(--c-text-2)]">
                  Confirm Password
                </label>
                <input
                  id="admin-passcode-confirm"
                  type="password"
                  required
                  minLength={8}
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  placeholder="Confirm password"
                  className="mt-1.5 w-full rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] px-3.5 py-2.5 text-sm text-[var(--c-text)] focus:border-violet-500 focus:outline-none"
                />
              </div>
            )}

            {authError && (
              <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-500 dark:text-rose-200">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={authBusy}
              className="w-full rounded-xl bg-gradient-to-r from-violet-600 to-rose-500 py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50 transition-opacity cursor-pointer"
            >
              {authBusy
                ? 'Verifying...'
                : needsFirstRunSetup
                  ? 'Set & Lock Admin Password'
                  : 'Unlock Dashboard'}
            </button>
          </form>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 pb-24 sm:px-6 md:pb-12">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-[var(--c-accent-text)]">
            <Shield className="h-4 w-4" aria-hidden="true" />
            <span className="text-xs font-semibold">Moderation</span>
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[var(--c-text)]">
            Admin Dashboard
          </h1>
          {passwordLocked && (
            <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-[var(--c-text-muted)]">
              <Lock className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
              <span>Admin password is permanently locked and cannot be changed.</span>
            </p>
          )}
        </div>

        <div role="tablist" className="inline-flex rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-surface)] p-1 self-start">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'reports'}
            onClick={() => setActiveTab('reports')}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'reports'
                ? 'bg-gradient-to-r from-violet-600 to-rose-500 text-white'
                : 'text-[var(--c-text-muted)] hover:text-[var(--c-text)]'
            }`}
          >
            Reports ({reports.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'users'}
            onClick={() => setActiveTab('users')}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'users'
                ? 'bg-gradient-to-r from-violet-600 to-rose-500 text-white'
                : 'text-[var(--c-text-muted)] hover:text-[var(--c-text)]'
            }`}
          >
            Users ({users.length})
          </button>
        </div>
      </div>

      {overview && (
        <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-3xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5">
            <p className="text-xs text-[var(--c-text-muted)]">Total Accounts</p>
            <p className="mt-2 font-mono text-2xl font-bold text-[var(--c-text)] tabular-nums">
              {overview.totalUsers}
            </p>
            <p className="mt-1 text-[11px] text-[var(--c-text-muted)]">
              {overview.activeUsers} active · {overview.suspendedUsers} suspended
            </p>
          </div>
          <div className="rounded-3xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5">
            <p className="text-xs text-[var(--c-text-muted)]">Mutual Matches</p>
            <p className="mt-2 font-mono text-2xl font-bold text-[var(--c-text)] tabular-nums">
              {overview.totalConnections}
            </p>
            <p className="mt-1 text-[11px] text-[var(--c-text-muted)]">Accepted pairs</p>
          </div>
          <div className="rounded-3xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5">
            <p className="text-xs text-[var(--c-text-muted)]">Messages</p>
            <p className="mt-2 font-mono text-2xl font-bold text-[var(--c-text)] tabular-nums">
              {overview.totalMessages}
            </p>
            <p className="mt-1 text-[11px] text-[var(--c-text-muted)]">Match-only chat</p>
          </div>
          <div className="rounded-3xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5">
            <p className="text-xs text-[var(--c-text-muted)]">Open Reports</p>
            <p className="mt-2 font-mono text-2xl font-bold text-amber-500 tabular-nums">
              {overview.openReports}
            </p>
            <p className="mt-1 text-[11px] text-[var(--c-text-muted)]">Awaiting review</p>
          </div>
        </div>
      )}

      {actionMessage && (
        <div className="mt-5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-600 dark:text-emerald-200 flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{actionMessage}</span>
        </div>
      )}

      {activeTab === 'reports' ? (
        <div className="mt-6 space-y-4">
          {reports.length === 0 ? (
            <div className="rounded-3xl border border-[var(--c-border)] bg-[var(--c-surface)] p-10 text-center text-sm text-[var(--c-text-2)]">
              No safety reports have been submitted.
            </div>
          ) : (
            reports.map((report) => (
              <div
                key={report.id}
                className="rounded-3xl border border-[var(--c-border)] bg-[var(--c-surface)] p-5 sm:p-6 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2.5 text-xs">
                    <span className="font-mono text-[var(--c-text-muted)] tabular-nums">#{report.id}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-[var(--c-text)]">
                      Reported: {report.reportedUserName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-amber-500">Status: {report.status}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[var(--c-text-muted)]">Account: {report.reportedUserStatus}</span>
                  </div>
                  <p className="font-display text-base font-semibold text-[var(--c-text)]">{report.reason}</p>
                  <p className="text-sm text-[var(--c-text-2)]">
                    {report.details || 'No additional description provided.'}
                  </p>
                  <p className="text-xs text-[var(--c-text-muted)]">
                    Filed by {report.reporterName} · {report.createdAt}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleUpdateReport(report, 'dismissed', false)}
                    className="rounded-xl border border-[var(--c-border-strong)] px-3 py-2 text-xs font-medium text-[var(--c-text-2)] hover:bg-[var(--c-surface-hover)] cursor-pointer"
                  >
                    Dismiss
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUpdateReport(report, 'resolved', false)}
                    className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-600 dark:text-emerald-200 cursor-pointer"
                  >
                    Mark Resolved
                  </button>
                  {report.reportedUserStatus === 'active' && (
                    <button
                      type="button"
                      onClick={() => handleUpdateReport(report, 'resolved', true)}
                      className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-500 cursor-pointer"
                    >
                      Resolve &amp; Suspend
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-3xl border border-[var(--c-border)] bg-[var(--c-surface)]">
          {users.length === 0 ? (
            <div className="p-10 text-center text-sm text-[var(--c-text-2)]">
              No member accounts registered yet.
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--c-border)] bg-[var(--c-surface-2)] text-xs font-medium text-[var(--c-text-muted)]">
                <tr>
                  <th className="px-5 py-3.5">Member</th>
                  <th className="px-5 py-3.5">City</th>
                  <th className="px-5 py-3.5">Age</th>
                  <th className="px-5 py-3.5">Visibility</th>
                  <th className="px-5 py-3.5 text-right">Reports</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--c-border)]">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-[var(--c-surface-hover)]">
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-[var(--c-text)]">{u.displayName}</p>
                      {u.email && (
                        <p className="text-xs text-[var(--c-text-2)]">{u.email}</p>
                      )}
                      <p className="font-mono text-xs text-[var(--c-text-muted)] tabular-nums">{u.mobileNumber}</p>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[var(--c-text-2)]">{u.city}</td>
                    <td className="px-5 py-3.5 font-mono text-xs text-[var(--c-text-2)] tabular-nums">{u.age}</td>
                    <td className="px-5 py-3.5 text-xs text-[var(--c-text-2)]">{u.visibility}</td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs text-[var(--c-text-2)] tabular-nums">
                      {u.reportCount}
                    </td>
                    <td className="px-5 py-3.5 text-xs">
                      <span
                        className={
                          u.status === 'active'
                            ? 'text-emerald-600 dark:text-emerald-300 font-medium'
                            : 'text-rose-600 dark:text-rose-300 font-medium'
                        }
                      >
                        {u.status === 'active' ? 'Active' : 'Suspended'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleToggleUserStatus(u)}
                        className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                          u.status === 'active'
                            ? 'border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-200'
                            : 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-200'
                        }`}
                      >
                        {u.status === 'active' ? 'Suspend' : 'Reactivate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
};

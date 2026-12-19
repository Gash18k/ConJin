import type {
  AccountStatus,
  AdminOverview,
  AdminReportRow,
  AdminUserRow,
  AuthUser,
  BlockedUserItem,
  ConnectionItem,
  ConnectionRequestItem,
  DiscoveryMatch,
  Interest,
  MessageItem,
  NotificationItem,
  PublicProfile,
  ReportStatus,
  VisibilityMode,
} from '../shared/types';

let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'ConJin-Client');
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getInterests: () => request<{ interests: Interest[] }>('/api/interests'),

  getMe: () => request<{ user: AuthUser | null; isAdminSession: boolean; token: string | null }>('/api/auth/me'),

  sendOtp: (mobileNumber: string, purpose: 'register' | 'verify' = 'register') =>
    request<{
      ok: boolean;
      deliveryChannel: 'ntfy' | 'sms' | 'preview';
      maskedNumber: string;
      ntfyTopic?: string;
      ntfyUrl?: string;
      expiresInSeconds: number;
      previewCode?: string;
    }>('/api/auth/otp/send', {
      method: 'POST',
      body: JSON.stringify({ mobileNumber, purpose }),
    }),

  verifyOtp: (mobileNumber: string, code: string) =>
    request<{ ok: boolean; otpVerificationToken: string }>('/api/auth/otp/verify', {
      method: 'POST',
      body: JSON.stringify({ mobileNumber, code }),
    }),

  register: (payload: {
    mobileNumber: string;
    password: string;
    otpVerificationToken: string;
    displayName: string;
    birthDate: string;
    city: string;
    bio: string;
    interestIds: number[];
  }) =>
    request<{ user: AuthUser; token: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { mobileNumber: string; password: string }) =>
    request<{ user: AuthUser; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () =>
    request<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
    }),

  updateProfile: (payload: {
    displayName: string;
    city: string;
    bio: string;
    visibility: VisibilityMode;
    interestIds: number[];
  }) =>
    request<{ user: AuthUser }>('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  updatePreferences: (payload: {
    minAge: number;
    maxAge: number;
    preferredCity: string;
    prioritizeSharedInterests: boolean;
  }) =>
    request<{ user: AuthUser }>('/api/preferences', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  updateAlertSettings: (mobileAlertsEnabled: boolean) =>
    request<{ user: AuthUser }>('/api/profile/alerts', {
      method: 'PUT',
      body: JSON.stringify({ mobileAlertsEnabled }),
    }),

  uploadAvatar: (dataUrl: string) =>
    request<{ avatarUrl: string; user: AuthUser }>('/api/profile/avatar', {
      method: 'POST',
      body: JSON.stringify({ dataUrl }),
    }),

  discover: (params: {
    q?: string;
    interest?: string;
    minAge?: number;
    maxAge?: number;
    cityOnly?: boolean;
  }) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.interest && params.interest !== 'all') qs.set('interest', params.interest);
    if (params.minAge) qs.set('minAge', String(params.minAge));
    if (params.maxAge) qs.set('maxAge', String(params.maxAge));
    if (params.cityOnly) qs.set('cityOnly', 'true');
    const query = qs.toString();
    return request<{ matches: DiscoveryMatch[] }>(`/api/discover${query ? `?${query}` : ''}`);
  },

  getUserProfile: (id: number) => request<{ profile: PublicProfile }>(`/api/users/${id}`),

  getConnections: () =>
    request<{
      incoming: ConnectionRequestItem[];
      sent: ConnectionRequestItem[];
      accepted: ConnectionItem[];
    }>('/api/connections'),

  sendConnectionRequest: (receiverId: number, note: string) =>
    request<{ requestId: number }>('/api/connections/request', {
      method: 'POST',
      body: JSON.stringify({ receiverId, note }),
    }),

  respondConnectionRequest: (requestId: number, action: 'accept' | 'decline' | 'cancel') =>
    request<{ status: string }>(`/api/connections/requests/${requestId}/respond`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    }),

  removeConnection: (userId: number) =>
    request<{ ok: boolean }>(`/api/connections/${userId}`, {
      method: 'DELETE',
    }),

  getMessages: (userId: number) =>
    request<{ connectionId: number; messages: MessageItem[] }>(`/api/messages/${userId}`),

  sendMessage: (userId: number, body: string) =>
    request<{ message: MessageItem }>(`/api/messages/${userId}`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    }),

  getNotifications: () => request<{ notifications: NotificationItem[] }>('/api/notifications'),

  markNotificationsRead: () =>
    request<{ ok: boolean }>('/api/notifications/read', {
      method: 'POST',
    }),

  sendTestNotification: () =>
    request<{ notification: NotificationItem }>('/api/notifications/test', {
      method: 'POST',
    }),

  getBlockedUsers: () => request<{ blockedUsers: BlockedUserItem[] }>('/api/safety/blocks'),

  blockUser: (userId: number) =>
    request<{ ok: boolean }>('/api/safety/block', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    }),

  unblockUser: (userId: number) =>
    request<{ ok: boolean }>(`/api/safety/block/${userId}`, {
      method: 'DELETE',
    }),

  reportUser: (reportedUserId: number, reason: string, details: string) =>
    request<{ reportId: number }>('/api/safety/report', {
      method: 'POST',
      body: JSON.stringify({ reportedUserId, reason, details }),
    }),

  getAdminStatus: () =>
    request<{
      configuredViaEnv: boolean;
      claimed: boolean;
      isAdminSession: boolean;
      passwordLocked: boolean;
      lockSource: 'env' | 'database' | 'unlocked';
    }>('/api/admin/status'),

  setupAdmin: (password: string) =>
    request<{ isAdminSession: boolean; token: string; passwordLocked: boolean }>('/api/admin/setup', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),

  loginAdmin: (passcode: string) =>
    request<{ isAdminSession: boolean; token: string }>('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),

  getAdminOverview: () => request<{ overview: AdminOverview }>('/api/admin/overview'),

  getAdminUsers: () => request<{ users: AdminUserRow[] }>('/api/admin/users'),

  updateUserStatus: (userId: number, status: AccountStatus) =>
    request<{ ok: boolean; status: AccountStatus }>(`/api/admin/users/${userId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  getAdminReports: () => request<{ reports: AdminReportRow[] }>('/api/admin/reports'),

  updateReport: (
    reportId: number,
    payload: { status: ReportStatus; adminNotes: string; suspendUser?: boolean }
  ) =>
    request<{ ok: boolean }>(`/api/admin/reports/${reportId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
};

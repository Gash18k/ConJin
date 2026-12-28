export type UserRole = 'user' | 'admin';
export type AccountStatus = 'active' | 'suspended';
export type VisibilityMode = 'private' | 'members' | 'public';
export type ConnectionRequestStatus = 'pending' | 'accepted' | 'declined' | 'cancelled';
export type ReportStatus = 'open' | 'reviewed' | 'resolved' | 'dismissed';

export interface Interest {
  id: number;
  name: string;
  category: string;
}

export interface DiscoveryPreferences {
  minAge: number;
  maxAge: number;
  preferredCity: string;
  prioritizeSharedInterests: boolean;
}

export interface AuthUser {
  id: string;
  email: string;
  mobileNumber: string;
  mobileAlertsEnabled: boolean;
  role: UserRole;
  status: AccountStatus;
  displayName: string;
  avatarUrl: string | null;
  age: number;
  city: string;
  bio: string;
  visibility: VisibilityMode;
  interests: Interest[];
  preferences: DiscoveryPreferences;
  createdAt: string;
}

export interface PublicProfile {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  age: number;
  city: string;
  bio: string;
  visibility: VisibilityMode;
  interests: Interest[];
  preferences: DiscoveryPreferences;
}

export interface DiscoveryMatch {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  age: number;
  city: string;
  bio: string;
  visibility: VisibilityMode;
  interests: Interest[];
  sharedInterests: Interest[];
  compatibilityScore: number;
  reasonSummary: string;
  connectionState: 'none' | 'pending_sent' | 'pending_received' | 'connected';
  requestId?: string;
}

export interface ConnectionRequestItem {
  id: string;
  senderId: string;
  receiverId: string;
  status: ConnectionRequestStatus;
  note: string;
  createdAt: string;
  otherUser: {
    id: string;
    displayName: string;
    avatarUrl: string | null;
    age: number;
    city: string;
    interests: Interest[];
    compatibilityScore: number;
  };
}

export interface ConnectionItem {
  connectionId: string;
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  age: number;
  city: string;
  bio: string;
  interests: Interest[];
  connectedAt: string;
  lastMessage?: {
    body: string;
    createdAt: string;
    senderId: string;
  } | null;
  unreadCount: number;
}

export interface MessageItem {
  id: string;
  connectionId: string;
  senderId: string;
  receiverId: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  type: 'connection_request' | 'connection_accepted' | 'message' | 'moderation' | 'welcome' | 'test';
  title: string;
  body: string;
  targetMobile: string;
  channel: 'sms' | 'mobile_push';
  deliveryStatus: 'sent' | 'delivered';
  isRead: boolean;
  createdAt: string;
}

export interface BlockedUserItem {
  userId: string;
  displayName: string;
  city: string;
  createdAt: string;
}

export interface AdminUserRow {
  id: number;
  email: string | null;
  mobileNumber: string;
  role: UserRole;
  status: AccountStatus;
  displayName: string;
  city: string;
  age: number;
  visibility: VisibilityMode;
  createdAt: string;
  reportCount: number;
}

export interface AdminReportRow {
  id: number;
  reporterId: number;
  reporterName: string;
  reportedUserId: number;
  reportedUserName: string;
  reportedUserStatus: AccountStatus;
  reason: string;
  details: string;
  status: ReportStatus;
  adminNotes: string;
  createdAt: string;
}

export interface AdminOverview {
  totalUsers: number;
  activeUsers: number;
  suspendedUsers: number;
  totalConnections: number;
  totalMessages: number;
  openReports: number;
}

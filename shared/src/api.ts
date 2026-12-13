import type { Difficulty, UserRole, WorldMemberRole, WorldMode, WorldStatus, WorldVisibility } from './constants.js';
import type { WorldClockState } from './gameTime.js';

export interface ApiError {
  error: { code: string; message: string; details?: unknown };
}

export interface HealthResponse {
  status: 'ok' | 'degraded';
  name: string;
  version: string;
  protocolVersion: number;
  database: 'ok' | 'error';
  uptimeSeconds: number;
  serverTime: string;
  worldsRunning: number;
}

export interface UserDto {
  id: string;
  email: string;
  username: string;
  displayName: string;
  role: UserRole;
  status: 'ACTIVE' | 'BANNED';
  createdAt: string;
  lastLoginAt: string | null;
}

export interface AuthResponse {
  user: UserDto;
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresIn: number;
}

export interface WorldSummaryDto {
  id: string;
  name: string;
  slug: string;
  description: string;
  visibility: WorldVisibility;
  mode: WorldMode;
  difficulty: Difficulty;
  status: WorldStatus;
  maxPlayers: number;
  memberCount: number;
  owner: { id: string; username: string; displayName: string };
  myRole: WorldMemberRole | null;
  /** Zeitraffer bremst bei wichtigen Ereignissen automatisch */
  autoSlowdown: boolean;
  clock: WorldClockState;
  createdAt: string;
}

export interface WorldMemberDto {
  userId: string;
  username: string;
  displayName: string;
  role: WorldMemberRole;
  joinedAt: string;
  online: boolean;
}

export interface WorldDetailDto extends WorldSummaryDto {
  members: WorldMemberDto[];
  events: WorldEventDto[];
}

export interface WorldEventDto {
  id: string;
  gameDay: number;
  type: string;
  message: string;
  createdAt: string;
}

export interface WorldInviteDto {
  id: string;
  code: string;
  maxUses: number;
  uses: number;
  expiresAt: string;
  createdAt: string;
}

export interface IndustryDto {
  id: string;
  name: string;
  category: string;
  description: string;
}

/** Socket.IO Ereignisse Server → Client */
export interface ServerToClientEvents {
  'world:clock': (payload: { worldId: string; clock: WorldClockState }) => void;
  'world:event': (payload: { worldId: string; event: WorldEventDto }) => void;
  'world:presence': (payload: { worldId: string; onlineUserIds: string[] }) => void;
  'world:updated': (payload: { worldId: string }) => void;
  'system:notice': (payload: { level: 'info' | 'warning' | 'error'; message: string }) => void;
}

/** Socket.IO Ereignisse Client → Server */
export interface ClientToServerEvents {
  'world:subscribe': (worldId: string, ack: (res: { ok: boolean; error?: string; clock?: WorldClockState }) => void) => void;
  'world:unsubscribe': (worldId: string) => void;
}

export const GAME_NAME = 'STARTUP SIMULATOR';
export const GAME_SLOGAN = 'Your idea. Your company. Your economy. Your future.';
/** Wird bei jedem Release angehoben. Muss zu package.json passen. */
export const GAME_VERSION = '0.1.0';
/**
 * Protokollversion zwischen Client und Server. Ein Client mit anderer
 * Protokollversion wird vom Server abgelehnt (Versionsprüfung im Desktop-Client).
 */
export const PROTOCOL_VERSION = 1;
export const CURRENCY = 'EUR';
export const LOCALE = 'de-DE';

export const USER_ROLES = ['PLAYER', 'MODERATOR', 'ADMIN'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const WORLD_VISIBILITIES = ['PUBLIC', 'PRIVATE'] as const;
export type WorldVisibility = (typeof WORLD_VISIBILITIES)[number];

export const WORLD_MODES = ['CAREER', 'SANDBOX'] as const;
export type WorldMode = (typeof WORLD_MODES)[number];

export const DIFFICULTIES = ['EASY', 'NORMAL', 'HARD', 'REALISTIC'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const WORLD_STATUSES = ['ACTIVE', 'PAUSED', 'ARCHIVED'] as const;
export type WorldStatus = (typeof WORLD_STATUSES)[number];

export const WORLD_MEMBER_ROLES = ['OWNER', 'ADMIN', 'PLAYER'] as const;
export type WorldMemberRole = (typeof WORLD_MEMBER_ROLES)[number];

export const FOUNDING_PATHS = ['FAMILY', 'BOOTSTRAP', 'INVESTOR'] as const;
export type FoundingPath = (typeof FOUNDING_PATHS)[number];

export const LEGAL_FORMS = [
  { id: 'EINZELUNTERNEHMEN', name: 'Einzelunternehmen', minShareCapitalCents: 0, limitedLiability: false },
  { id: 'GBR', name: 'GbR', minShareCapitalCents: 0, limitedLiability: false },
  { id: 'UG', name: 'UG (haftungsbeschränkt)', minShareCapitalCents: 100, limitedLiability: true },
  { id: 'GMBH', name: 'GmbH', minShareCapitalCents: 2_500_000, limitedLiability: true },
  { id: 'AG', name: 'AG', minShareCapitalCents: 5_000_000, limitedLiability: true },
] as const;
export type LegalFormId = (typeof LEGAL_FORMS)[number]['id'];

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  EASY: 'Leicht',
  NORMAL: 'Normal',
  HARD: 'Schwer',
  REALISTIC: 'Realistisch',
};

export const WORLD_MODE_LABELS: Record<WorldMode, string> = {
  CAREER: 'Karriere',
  SANDBOX: 'Sandbox',
};

export const VISIBILITY_LABELS: Record<WorldVisibility, string> = {
  PUBLIC: 'Öffentlich',
  PRIVATE: 'Privat',
};

export const WORLD_STATUS_LABELS: Record<WorldStatus, string> = {
  ACTIVE: 'Aktiv',
  PAUSED: 'Pausiert',
  ARCHIVED: 'Archiviert',
};

/** Spielgeschwindigkeiten: echte Millisekunden pro Spieltag. */
export const GAME_SPEEDS = [
  { id: 'SLOW', label: 'Langsam (1 Tag = 30 Min.)', msPerGameDay: 30 * 60_000 },
  { id: 'NORMAL', label: 'Normal (1 Tag = 10 Min.)', msPerGameDay: 10 * 60_000 },
  { id: 'FAST', label: 'Schnell (1 Tag = 2 Min.)', msPerGameDay: 2 * 60_000 },
  { id: 'VERY_FAST', label: 'Sehr schnell (1 Tag = 20 Sek.)', msPerGameDay: 20_000 },
] as const;
export type GameSpeedId = (typeof GAME_SPEEDS)[number]['id'];

/** Zeitraffer während des Spielens: Vielfaches der Grundgeschwindigkeit der Welt. */
export const TIME_SCALES = [1, 50, 100, 360] as const;
export type TimeScale = (typeof TIME_SCALES)[number];

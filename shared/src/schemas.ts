import { z } from 'zod';
import { DIFFICULTIES, WORLD_MODES, WORLD_VISIBILITIES, GAME_SPEEDS, TIME_SCALES } from './constants.js';

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email('Bitte eine gültige E-Mail-Adresse angeben.').max(190),
  username: z
    .string()
    .trim()
    .min(3, 'Der Benutzername muss mindestens 3 Zeichen lang sein.')
    .max(32, 'Der Benutzername darf höchstens 32 Zeichen lang sein.')
    .regex(/^[a-zA-Z0-9_.-]+$/, 'Erlaubt sind Buchstaben, Ziffern, Punkt, Unterstrich und Bindestrich.'),
  password: z
    .string()
    .min(10, 'Das Passwort muss mindestens 10 Zeichen lang sein.')
    .max(200)
    .regex(/[A-Za-z]/, 'Das Passwort muss mindestens einen Buchstaben enthalten.')
    .regex(/[0-9]/, 'Das Passwort muss mindestens eine Ziffer enthalten.'),
  displayName: z.string().trim().min(2).max(60).optional(),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  login: z.string().trim().min(3).max(190),
  password: z.string().min(1).max(200),
  clientType: z.enum(['WEB', 'DESKTOP']).default('WEB'),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const refreshSchema = z.object({ refreshToken: z.string().min(20).max(300) });

export const createWorldSchema = z.object({
  name: z.string().trim().min(3, 'Der Weltname muss mindestens 3 Zeichen lang sein.').max(60),
  description: z.string().trim().max(500).optional().default(''),
  visibility: z.enum(WORLD_VISIBILITIES),
  mode: z.enum(WORLD_MODES),
  difficulty: z.enum(DIFFICULTIES),
  maxPlayers: z.number().int().min(1).max(500),
  speed: z.enum(GAME_SPEEDS.map((s) => s.id) as [string, ...string[]]),
  gameStartDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});
export type CreateWorldInput = z.infer<typeof createWorldSchema>;

export const joinWorldSchema = z.object({
  inviteCode: z.string().trim().max(40).optional(),
});

export const createInviteSchema = z.object({
  maxUses: z.number().int().min(1).max(1000).default(10),
  expiresInHours: z.number().int().min(1).max(24 * 90).default(24 * 7),
});

export const updateWorldStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'PAUSED', 'ARCHIVED']),
});

export const updateWorldTimeScaleSchema = z.object({
  timeScale: z
    .number()
    .int()
    .refine((v) => (TIME_SCALES as readonly number[]).includes(v), 'Unbekannter Zeitraffer.'),
});

export const adminUpdateUserSchema = z.object({
  role: z.enum(['PLAYER', 'MODERATOR', 'ADMIN']).optional(),
  status: z.enum(['ACTIVE', 'BANNED']).optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: registerSchema.shape.password,
});

// ---------------------------------------------------------------- Wirtschaft
const centsField = (max: number) => z.number().int().min(0).max(max);

export const foundCompanySchema = z.object({
  name: z.string().trim().min(3, 'Der Firmenname muss mindestens 3 Zeichen haben.').max(50).regex(/^[\p{L}\p{N} &.,'+-]+$/u, 'Der Firmenname enthält unzulässige Zeichen.'),
  legalForm: z.enum(['EINZELUNTERNEHMEN', 'UG', 'GMBH']),
  industryId: z.string().min(1).max(40),
  cityId: z.string().min(1).max(40),
  capitalCents: centsField(100_000_000).default(0),
  kleinunternehmer: z.boolean().default(false),
});
export type FoundCompanyInput = z.infer<typeof foundCompanySchema>;

export const updateCompanySchema = z.object({
  priceCents: centsField(1_000_000_000).optional(),
  marketingMonthlyCents: centsField(100_000_000).optional(),
  autoDebit: z.boolean().optional(),
});

export const transferSchema = z.object({
  direction: z.enum(['EINLAGE', 'ENTNAHME']),
  amountCents: z.number().int().min(100).max(1_000_000_000),
});

export const caseSubmitSchema = z.object({
  expectedRevenueCents: centsField(10_000_000_000).optional(),
  expectedProfitCents: z.number().int().min(-1_000_000_000).max(10_000_000_000).optional(),
  kleinunternehmer: z.boolean().optional(),
});

// ---------------- Kundenaufträge ----------------
export const dealOfferSchema = z.object({
  unitPriceCents: z.number().int().min(1).max(100_000_000_00),
  paymentDays: z.number().int().refine((v) => [0, 14, 30, 45, 60, 90].includes(v), 'Ungültiges Zahlungsziel.'),
  deliveryDays: z.number().int().min(1).max(365),
});
export const dealAcceptSchema = z.object({ deliveryDays: z.number().int().min(1).max(365).optional() });

// ---------------- TV-Pitch ----------------
export const pitchPrepareSchema = z.object({
  askCents: z.number().int().min(1_000_000, 'Mindestens 10.000 €.').max(200_000_000, 'Höchstens 2.000.000 €.'),
  askStakeBp: z.number().int().min(250, 'Mindestens 2,5 %.').max(5000, 'Höchstens 50 %.'),
});
export const pitchAnswerSchema = z.object({ questionId: z.string().min(1).max(40), optionId: z.string().min(1).max(10) });
export const pitchCounterSchema = z.object({
  investorKey: z.string().min(1).max(40),
  askCents: z.number().int().min(1_000_000).max(200_000_000),
  askStakeBp: z.number().int().min(250).max(5000),
});
export const pitchInvestorSchema = z.object({ investorKey: z.string().min(1).max(40) });

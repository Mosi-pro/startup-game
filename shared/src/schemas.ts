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

// ---------------- Personal ----------------
const roleEnum = z.enum(['FACHKRAFT', 'VERTRIEB', 'MARKETING', 'ENTWICKLUNG', 'SERVICE', 'VERWALTUNG']);
const contractEnum = z.enum(['VOLLZEIT', 'TEILZEIT', 'MINIJOB']);
export const jobPostingSchema = z.object({
  role: roleEnum,
  contract: contractEnum,
  channel: z.enum(['ARBEITSAGENTUR', 'JOBPORTAL', 'HEADHUNTER']),
  salaryCents: z.number().int().min(100_000, 'Mindestens 1.000 € (Vollzeit).').max(5_000_000),
  title: z.string().trim().min(3).max(120),
});
export const interviewSchema = z.object({ questions: z.array(z.enum(['FACH', 'MOTIVATION', 'GEHALT', 'TEAM'])).min(1).max(3) });
export const jobOfferSchema = z.object({
  salaryCents: z.number().int().min(100_000).max(5_000_000),
  contract: contractEnum,
});
export const raiseSchema = z.object({ salaryCents: z.number().int().min(10_000).max(5_000_000) });

// ---------------- Website ----------------
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Farbe im Format #RRGGBB.');
const text = (max: number) => z.string().max(max);
export const websiteConfigSchema = z.object({
  template: z.enum(['KLAR', 'ATELIER', 'MARKT', 'TECHNIK', 'MANUFAKTUR', 'PRAXIS']),
  primaryColor: hex,
  backgroundColor: hex,
  textColor: hex,
  font: z.enum(['SANS', 'SERIF', 'ROUNDED', 'MONO']),
  logoText: text(40),
  slogan: text(90),
  heroTitle: text(90),
  heroText: text(400),
  ctaLabel: text(30),
  heroImage: z.enum(['BUERO', 'WERKSTATT', 'LADEN', 'NATUR', 'STADT', 'PRODUKT', 'TEAM', 'ABSTRAKT']),
  aboutText: text(1200),
  sections: z.object({ about: z.boolean(), products: z.boolean(), testimonials: z.boolean(), team: z.boolean(), contact: z.boolean(), faq: z.boolean(), blog: z.boolean() }),
  contact: z.object({ phone: text(40), email: text(80), address: text(120) }),
  legal: z.object({ impressum: z.boolean(), datenschutz: z.boolean(), cookieBanner: z.boolean(), agb: z.boolean(), widerruf: z.boolean() }),
  seo: z.object({ title: text(90), description: text(220), keywords: text(200) }),
  shop: z.object({
    enabled: z.boolean(),
    payments: z.array(z.enum(['PAYPAL', 'KREDITKARTE', 'RECHNUNG', 'KLARNA', 'APPLEPAY', 'VORKASSE'])).max(6),
    shippingCents: z.number().int().min(0).max(5_000),
    freeShippingFromCents: z.number().int().min(0).max(100_000),
    deliveryDays: z.number().int().min(1).max(14),
    products: z.array(z.object({ name: text(60), text: text(200) })).max(6),
  }),
});
export const websiteSaveSchema = z.object({ config: websiteConfigSchema, hosting: z.enum(['START', 'BUSINESS', 'PREMIUM']) });
export const domainSchema = z.object({ label: z.string().trim().min(3).max(50) });

// ---------------- Standort & Bau ----------------
export const rentPremisesSchema = z.object({ listingId: z.string().min(1).max(20) });
export const projectCreateSchema = z.object({
  type: z.enum(['RENOVIERUNG', 'UMBAU', 'ERWEITERUNG', 'AUSSTATTUNG']),
  size: z.number().int().min(1).max(5000),
  standard: z.union([z.literal(0), z.literal(1), z.literal(2)]),
  contractors: z.number().int().min(1).max(5),
});
export const discountSchema = z.object({ bp: z.number().int().min(100).max(2000) });

// ---------------- Einkauf & Lager ----------------
export const purchaseOrderSchema = z.object({ supplierKey: z.string().min(1).max(8), units: z.number().int().min(1).max(1_000_000) });
export const inventorySettingsSchema = z.object({
  autoReorder: z.boolean(),
  reorderPoint: z.number().int().min(0).max(1_000_000),
  reorderQty: z.number().int().min(0).max(1_000_000),
  supplierKey: z.string().min(1).max(8),
});
export const autoSlowdownSchema = z.object({ autoSlowdown: z.boolean() });

// ---------------- Finanzierung ----------------
export const loanApplySchema = z.object({
  kind: z.enum(['BANK', 'KFW', 'BUERGSCHAFT']),
  purpose: z.enum(['INVESTITION', 'BETRIEBSMITTEL', 'WARENLAGER', 'UMSCHULDUNG']),
  amountCents: z.number().int().min(100_000).max(100_000_000),
  termMonths: z.number().int().min(6).max(120),
  planProfitCents: z.number().int().min(-10_000_000).max(100_000_000),
  collateralCents: z.number().int().min(0).max(100_000_000),
  personalGuarantee: z.boolean(),
});
export const loanInterviewSchema = z.object({ answers: z.record(z.string().max(20), z.string().max(20)) });
export const amountSchema = z.object({ amountCents: z.number().int().min(100).max(100_000_000) });
export const grantApplySchema = z.object({
  program: z.enum(['GRUENDUNGSZUSCHUSS', 'DIGITALBONUS', 'BERATUNG']),
  measure: z.string().max(20).optional(),
  plannedCents: z.number().int().min(0).max(10_000_000).optional(),
  planProfitCents: z.number().int().min(-10_000_000).max(100_000_000).optional(),
});
export const insolvencyPlanSchema = z.object({ contributionCents: z.number().int().min(0).max(100_000_000) });

// ---------------- Risiken ----------------
export const eventDecisionSchema = z.object({ option: z.string().min(1).max(12) });
export const insuranceSchema = z.object({
  kind: z.enum(['HAFTPFLICHT', 'INHALT', 'CYBER', 'RECHTSSCHUTZ']),
  deductibleCents: z.union([z.literal(0), z.literal(25_000), z.literal(100_000)]),
  sumInsuredCents: z.number().int().min(0).max(1_000_000_000).optional(),
});
export const advisorSchema = z.object({ advisorKey: z.enum(['K1', 'K2', 'K3']), package: z.enum(['LAUFEND', 'KOMPLETT']) });

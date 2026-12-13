/** Datentransferobjekte der Wirtschaft (Beträge in Cent als number). */
export type LegalFormChoice = 'EINZELUNTERNEHMEN' | 'UG' | 'GMBH';
export type VatPeriodDto = 'NONE' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY';

export interface CompanyDto {
  id: string;
  name: string;
  legalForm: string;
  status: 'PLANNING' | 'FOUNDED' | 'ACTIVE' | 'INSOLVENT' | 'DISSOLVED';
  industryId: string;
  industryName: string;
  cityId: string;
  cityName: string;
  foundedGameDay: number | null;
  operatingSinceDay: number | null;
  bankBalanceCents: number;
  shareCapitalCents: number;
  priceCents: number;
  marketingMonthlyCents: number;
  reputation: number;
  kleinunternehmer: boolean;
  vatPeriod: VatPeriodDto;
  taxNumber: string | null;
  registerNumber: string | null;
  autoDebit: boolean;
  prepayIncomeQuarterCents: number;
  prepayTradeQuarterCents: number;
  lossCarryForwardCents: number;
  /** Marktparameter – damit die App Prognosen lokal berechnen kann */
  /** Heutiger Nachfragefaktor aus TV-Effekt und Investoren (1 = normal) */
  demandBoostFactor: number;
  /** Letzter Tag des TV-Effekts (falls aktiv) */
  demandBoostUntilDay: number | null;
  /** Standort */
  premises: { kind: string; label: string; name: string | null; sqm: number; rentCents: number; withVat: boolean; workplaces: number; locationBp: number; depositCents: number };
  capacityBonusBp: number;
  employerNumber: string | null;
  bgRegistered: boolean;
  /** Aktive Mitarbeiter (ohne Gründer) */
  staffCount: number;
  market: {
    grossMarginBp: number;
    regulation: number;
    cityPopulation: number;
    purchasingPower: number;
    demandIndex: number;
    competitors: number;
    tradeTaxRate: number;
  };
}

export interface GameStateDto {
  gameDay: number;
  gameStartDate: string;
  memberId: string;
  privateBalanceCents: number;
  monthlyLivingCostCents: number;
  healthInsuranceBaseCents: number;
  company: CompanyDto | null;
  unreadLetters: number;
  openTasks: number;
  /** Offene Behördenvorgänge, die auf den Spieler warten. */
  openCases: number;
  /** Abzugebende Steuererklärungen. */
  openFilings: number;
  openLiabilitiesCents: number;
  overdueLiabilities: number;
  /** Offene Kundenanfragen (Verhandlung möglich) */
  openDealRequests: number;
  /** Laufende Aufträge in Lieferung */
  activeOrders: number;
  /** TV-Show: Es gibt etwas zu tun (Drehtag erreicht oder Show läuft) */
  pitchAction: boolean;
  /** Neue, noch nicht gesichtete Bewerbungen */
  newApplicants: number;
  /** Bauprojekte, bei denen eine Entscheidung ansteht (Angebote da, Abnahme) */
  projectActions: number;
  websitePublished: boolean;
  /** Branche mit Warenlager */
  stocked: boolean;
  stockAlert: 'EMPTY' | 'LOW' | null;
  overdueSupplierInvoices: number;
  /** Finanzierung: offene Kreditangebote/Gespräche, Zahlungsunfähigkeit, laufendes Insolvenzverfahren */
  financeAlerts: number;
  illiquid: boolean;
  insolvencyStatus: string | null;
  /** offene Entscheidungen zu Betriebsereignissen */
  openEvents: number;
}

export interface BankTxDto {
  id: string;
  gameDay: number;
  amountCents: number;
  balanceAfterCents: number;
  counterparty: string;
  purpose: string;
  category: string;
}

export interface LetterDto {
  id: string;
  sender: string;
  authority: string | null;
  kind: 'INFO' | 'BESCHEID' | 'AUFFORDERUNG' | 'MAHNUNG' | 'WARNUNG' | 'RECHNUNG';
  subject: string;
  body: string;
  gameDay: number;
  read: boolean;
}

export interface CaseDto {
  id: string;
  authority: string;
  kind: string;
  title: string;
  status: 'WAITING_PLAYER' | 'PROCESSING' | 'DONE' | 'OVERDUE' | 'CANCELLED';
  createdGameDay: number;
  dueGameDay: number | null;
  resolveGameDay: number | null;
  completedGameDay: number | null;
}

export interface FilingDto {
  id: string;
  taxType: 'UST_VA' | 'UST_JAHR' | 'EST' | 'KST' | 'GEWST' | 'LOHNSTEUER';
  year: number;
  period: number;
  label: string;
  dueGameDay: number;
  filedGameDay: number | null;
  assessGameDay: number | null;
  status: 'OPEN' | 'FILED' | 'ASSESSED' | 'ESTIMATED';
  taxCents: number;
  figures: Record<string, number> | null;
}

export interface LiabilityDto {
  id: string;
  label: string;
  kind: 'TAX' | 'PREPAYMENT' | 'SURCHARGE' | 'LATE_FEE' | 'PENALTY' | 'FEE';
  authority: string;
  payer: 'COMPANY' | 'PRIVATE';
  amountCents: number;
  paidCents: number;
  dueGameDay: number;
  status: 'OPEN' | 'PAID' | 'CANCELLED';
  dunningLevel: number;
  paidGameDay: number | null;
}

export interface MonthStatDto {
  year: number;
  month: number;
  revenueNetCents: number;
  vatOutCents: number;
  cogsNetCents: number;
  vatInCents: number;
  opexNetCents: number;
  nonDeductibleCents: number;
  units: number;
  demandUnits: number;
  lostUnits: number;
  endBalanceCents: number;
  reputation: number;
}

export interface CatalogDto {
  industries: { id: string; name: string; category: string; description: string; grossMarginBp: number; regulation: number }[];
  cities: { id: string; name: string; region: string; population: number; purchasingPower: number; tradeTaxRate: number; tradeRegFeeCents: number }[];
  legalForms: Record<LegalFormChoice, { notaryCents: number; registerCents: number; minCapitalCents: number }>;
}

// ---------------- Kundenaufträge ----------------
export type DealLogEntry = {
  by: 'KUNDE' | 'DU' | 'SYSTEM';
  gameDay: number;
  text: string;
  unitCents?: number;
  paymentDays?: number;
  deliveryDays?: number;
};

export type DealStatusDto = 'OPEN' | 'DECLINED' | 'LOST' | 'EXPIRED' | 'ACTIVE' | 'INVOICED' | 'PAID' | 'DEFAULTED';

export interface CustomerDealDto {
  id: string;
  status: DealStatusDto;
  customerKind: string;
  customerKindLabel: string;
  customerName: string;
  contactName: string;
  description: string;
  units: number;
  unitLabel: string;
  listPriceCents: number;
  unitCostCents: number;
  customerOfferUnitCents: number;
  wantedPaymentDays: number;
  maxDeliveryDays: number;
  minDeliveryDays: number;
  patience: number;
  mood: number;
  moodLabel: string;
  rating: 'A' | 'B' | 'C' | 'D' | null;
  ratingLabel: string | null;
  defaultRiskBp: number | null;
  creditChecked: boolean;
  expiresGameDay: number;
  daysLeft: number;
  agreedUnitCents: number | null;
  agreedPaymentDays: number | null;
  agreedDeliveryDays: number | null;
  deliveredUnits: number;
  deliveryDueGameDay: number | null;
  paymentDueGameDay: number | null;
  invoiceGrossCents: number | null;
  penaltyCents: number;
  createdGameDay: number;
  log: DealLogEntry[];
}

// ---------------- TV-Pitch ----------------
export type TvPitchStatusDto = 'APPLIED' | 'REJECTED' | 'INVITED' | 'IN_SHOW' | 'NO_DEAL' | 'DUE_DILIGENCE' | 'DEAL_CLOSED' | 'DEAL_FAILED' | 'MISSED';

export interface TvPitchDto {
  showName: string;
  channel: string;
  investors: { key: string; name: string; title: string; bio: string; focus: string[]; perkText: string; maxTicketCents: number }[];
  canApply: boolean;
  applyBlockedReason: string | null;
  category: string;
  founderStakeBp: number;
  metrics: { revenue3mCents: number; profit3mCents: number; growth: number; reputation: number; monthsActive: number } | null;
  pitch: {
    id: string;
    status: TvPitchStatusDto;
    appliedGameDay: number;
    decisionGameDay: number;
    recordingGameDay: number | null;
    broadcastGameDay: number | null;
    broadcastDone: boolean;
    ddEndGameDay: number | null;
    askCents: number | null;
    askStakeBp: number | null;
    questions: { id: string; investorKey: string; text: string; answerId: string | null; options: { id: string; text: string }[] }[];
    offers: { investorKey: string; status: 'OFFER' | 'OUT' | 'COUNTERED' | 'ACCEPTED' | 'DECLINED'; amountCents: number; stakeBp: number; message: string; countered: boolean; caughtLie: boolean }[];
    dealInvestorKey: string | null;
    dealAmountCents: number | null;
    dealStakeBp: number | null;
    canStart: boolean;
  } | null;
}

// ---------------------------------------------------------------------------
// Personal
// ---------------------------------------------------------------------------

export interface EmployeeDto {
  id: string;
  name: string;
  age: number;
  role: string;
  roleLabel: string;
  contract: string;
  contractLabel: string;
  /** Leistung, wie das Team sie erlebt (gerundet auf 5) */
  skillShown: number;
  morale: number;
  moraleLabel: string;
  salaryCents: number;
  totalCostCents: number;
  netCents: number;
  status: 'UPCOMING' | 'ACTIVE' | 'NOTICE' | 'LEFT';
  startGameDay: number;
  probationEndGameDay: number;
  endGameDay: number | null;
  leaveReason: string | null;
  sick: boolean;
  traitText: string;
  marketSalaryCents: number;
}

export interface JobPostingDto {
  id: string;
  role: string;
  roleLabel: string;
  contract: string;
  title: string;
  channel: string;
  channelLabel: string;
  salaryCents: number;
  status: 'OPEN' | 'CLOSED';
  createdGameDay: number;
  closesGameDay: number;
  applicantsCount: number;
}

export interface ApplicantDto {
  id: string;
  postingId: string;
  role: string;
  roleLabel: string;
  name: string;
  age: number;
  degree: string;
  experienceYears: number;
  estLow: number;
  estHigh: number;
  interviewed: boolean;
  salaryWishCents: number | null;
  noticeDays: number;
  notes: string[];
  status: 'NEW' | 'INTERVIEWED' | 'OFFERED' | 'HIRED' | 'REJECTED' | 'WITHDRAWN';
  appliedGameDay: number;
  expiresGameDay: number;
  offerSalaryCents: number | null;
  offerContract: string | null;
  counterCents: number | null;
  log: { by: 'PLAYER' | 'APPLICANT' | 'SYSTEM'; gameDay: number; text: string }[];
}

export interface TeamDto {
  employees: EmployeeDto[];
  postings: JobPostingDto[];
  applicants: ApplicantDto[];
  workplaces: number;
  workplacesUsed: number;
  monthlyCostCents: number;
  effects: { capacityFactor: number; productivity: number; requestFactor: number; marketingEquivalentCents: number; serviceRepPerDay: number; webQuality: number };
  marketSalaries: Record<string, number>;
  employerNumber: string | null;
  employerNumberPending: boolean;
  bgRegistered: boolean;
}

// ---------------------------------------------------------------------------
// Website
// ---------------------------------------------------------------------------

export interface WebsiteDto {
  config: import('./web.js').WebsiteConfig;
  hosting: import('./web.js').HostingPlan;
  domain: string | null;
  published: boolean;
  publishedGameDay: number | null;
  score: number;
  quality: import('./web.js').QualityItem[];
  legalGaps: string[];
  onlineFit: number;
  monthlyCostCents: number;
  stats: { visitsMonth: number; ordersMonth: number; returnsMonth: number; revenueMonthCents: number; abmahnungen: number };
  expectedOrdersPerDay: number;
  takenDomains: string[];
  /** Bonus durch Web-Entwickler im Team (fließt in die Qualität ein) */
  devBonus: number;
}

// ---------------------------------------------------------------------------
// Standort & Bau
// ---------------------------------------------------------------------------

export interface QuoteDto {
  id: string;
  contractorName: string;
  stars: number;
  reviews: number;
  status: string;
  arrivesGameDay: number;
  priceNetCents: number;
  durationDays: number;
  validUntilGameDay: number;
  plan: [number, number, number];
  warrantyYears: number;
  notes: string;
  declined: boolean;
  declineReason: string | null;
  discountAsked: boolean;
  discountBp: number;
}

export interface ProjectDto {
  id: string;
  type: string;
  typeLabel: string;
  title: string;
  size: number;
  standard: number;
  status: 'QUOTING' | 'PERMIT' | 'BUILDING' | 'ACCEPTANCE' | 'DEFECTS' | 'DONE' | 'CANCELLED';
  referenceCostCents: number;
  contractNetCents: number;
  paidNetCents: number;
  contractorName: string | null;
  createdGameDay: number;
  startGameDay: number | null;
  plannedEndGameDay: number | null;
  finishedGameDay: number | null;
  acceptanceDueGameDay: number | null;
  progressPct: number;
  defects: string[];
  quotes: QuoteDto[];
  log: { gameDay: number; text: string }[];
  effectText: string;
}

export interface BuildDto {
  premises: CompanyDto['premises'];
  fitting: string;
  fittingLabel: string;
  listings: import('./build.js').PremisesListing[];
  projects: ProjectDto[];
  capacityBonusBp: number;
  workplacesBonus: number;
}

// ---------------------------------------------------------------------------
// Einkauf & Lager
// ---------------------------------------------------------------------------
export interface PurchaseOrderDto {
  id: string;
  supplierName: string;
  units: number;
  deliveredUnits: number;
  unitCostCents: number;
  netCents: number;
  grossCents: number;
  status: 'ORDERED' | 'DELIVERED' | 'PAID' | 'CANCELLED';
  auto: boolean;
  prepaid: boolean;
  orderedGameDay: number;
  expectedGameDay: number;
  deliveredGameDay: number | null;
  dueGameDay: number | null;
  dunningLevel: number;
}

export interface InventoryDto {
  stocked: boolean;
  unitLabel: string;
  stockUnits: number;
  stockValueCents: number;
  quality: number;
  /** Verkäufe je Tag bei voller Kapazität */
  perDay: number;
  coverageDays: number;
  baseUnitCostCents: number;
  autoReorder: boolean;
  reorderPoint: number;
  reorderQty: number;
  supplierKey: string;
  stockoutUnitsMonth: number;
  suppliers: import('./inventory.js').Supplier[];
  /** Lieferanten mit Lieferstopp wegen überfälliger Rechnungen */
  blocked: string[];
  orders: PurchaseOrderDto[];
  spoilagePerDay: number;
  openPayablesCents: number;
}

// ---------------- Finanzierung ----------------
export interface LoanDto {
  id: string;
  kind: 'BANK' | 'KFW' | 'BUERGSCHAFT';
  purpose: string;
  lenderName: string;
  status: 'REQUESTED' | 'INTERVIEW' | 'OFFERED' | 'ACTIVE' | 'REPAID' | 'DEFAULTED' | 'REJECTED' | 'DECLINED' | 'TERMINATED';
  requestedCents: number;
  principalCents: number;
  outstandingCents: number;
  interestRateBp: number;
  termMonths: number;
  graceMonths: number;
  monthlyPaymentCents: number;
  collateralCents: number;
  personalGuarantee: boolean;
  requestedGameDay: number;
  interviewGameDay: number | null;
  decisionGameDay: number | null;
  offerValidUntil: number | null;
  startGameDay: number | null;
  paidMonths: number;
  arrearsCents: number;
  missedPayments: number;
  terminatedGameDay: number | null;
  score: number | null;
  rating: string | null;
  reasons: { text: string; points: number }[];
  answers: Record<string, string> | null;
  rejectReason: string | null;
}

export interface GrantDto {
  id: string;
  program: 'GRUENDUNGSZUSCHUSS' | 'DIGITALBONUS' | 'BERATUNG';
  status: 'APPLIED' | 'APPROVED' | 'REJECTED' | 'IMPLEMENTED' | 'PROOF_SUBMITTED' | 'PAID' | 'RUNNING' | 'COMPLETED' | 'REVOKED';
  measure: string | null;
  plannedCents: number;
  spentCents: number;
  grantCents: number;
  paidCents: number;
  reclaimedCents: number;
  appliedGameDay: number;
  decisionGameDay: number | null;
  deadlineGameDay: number | null;
  implementedGameDay: number | null;
  note: string | null;
}

export interface InsolvencyDto {
  id: string;
  status: 'PRELIMINARY' | 'OPENED' | 'PLAN_VOTE' | 'CLOSED_PLAN' | 'LIQUIDATED' | 'REJECTED_MASSE';
  filedBy: 'PLAYER' | 'CREDITOR';
  filedGameDay: number;
  administrator: string;
  reportGameDay: number;
  openedGameDay: number | null;
  planDeadlineGameDay: number | null;
  voteGameDay: number | null;
  closedGameDay: number | null;
  debtsCents: number;
  massCents: number;
  costsCents: number;
  quotaBp: number;
  planContributionCents: number;
  planQuotaBp: number;
  delayedDays: number;
  note: string | null;
}

export interface FinanceDto {
  legalForm: string;
  monthsOperating: number;
  avgRevenueCents: number;
  avgProfitCents: number;
  businessBalanceCents: number;
  privateBalanceCents: number;
  shareCapitalCents: number;
  overdueCount: number;
  schufaNegative: boolean;
  loans: LoanDto[];
  otherLoanPaymentCents: number;
  grants: GrantDto[];
  gzEligibleUntil: number | null;
  liquidity: { liquidCents: number; dueCents: number; gapCents: number; gapShareBp: number; illiquid: boolean };
  illiquidSinceDay: number | null;
  filingDeadlineDay: number | null;
  obligedToFile: boolean;
  debts: { label: string; cents: number; overdue: boolean }[];
  insolvency: InsolvencyDto | null;
}

// ---------------- Risiken, Versicherungen, Steuerberater ----------------
export interface InsuranceDto {
  id: string;
  kind: 'HAFTPFLICHT' | 'INHALT' | 'CYBER' | 'RECHTSSCHUTZ';
  status: 'ACTIVE' | 'CANCELLED';
  deductibleCents: number;
  sumInsuredCents: number;
  premiumCents: number;
  claims: number;
  startedGameDay: number;
  endGameDay: number | null;
}

export interface BusinessEventDto {
  id: string;
  kind: 'WASSERSCHADEN' | 'BETRIEBSPRUEFUNG' | 'HACKERANGRIFF' | 'KUNDE_INSOLVENT' | 'LIEFERANT_INSOLVENT' | 'GESUNDHEITSAMT' | 'HAFTPFLICHTFALL' | 'PRESSE';
  status: 'OPEN' | 'DECIDED' | 'DONE';
  createdGameDay: number;
  deadlineGameDay: number;
  choice: string | null;
  damageCents: number;
  costCents: number;
  followUpGameDay: number | null;
  claimKind: string | null;
  claimPayoutCents: number;
  text: string;
  /** Optionen, die in diesem Fall möglich sind */
  options: string[];
  outcome: string | null;
}

export interface RiskDto {
  profile: { industryId: string; regulation: number; revenueYearCents: number; premisesSqm: number; stockValueCents: number; employees: number };
  contentsValueCents: number;
  insurances: InsuranceDto[];
  events: BusinessEventDto[];
  disruptionBp: number;
  disruptionUntilDay: number | null;
  advisor: { key: string; package: 'LAUFEND' | 'KOMPLETT'; sinceDay: number; endDay: number | null; feeCents: number } | null;
  avgMonthlyRevenueCents: number;
}

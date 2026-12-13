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
  taxType: 'UST_VA' | 'UST_JAHR' | 'EST' | 'KST' | 'GEWST';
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

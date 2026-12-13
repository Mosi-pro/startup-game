import { Router } from 'express';
import {
  caseSubmitSchema,
  discountSchema,
  inventorySettingsSchema,
  loanApplySchema,
  eventDecisionSchema,
  insuranceSchema,
  advisorSchema,
  loanInterviewSchema,
  amountSchema,
  grantApplySchema,
  insolvencyPlanSchema,
  purchaseOrderSchema,
  domainSchema,
  interviewSchema,
  jobOfferSchema,
  jobPostingSchema,
  projectCreateSchema,
  raiseSchema,
  rentPremisesSchema,
  websiteSaveSchema,
  dealAcceptSchema,
  dealOfferSchema,
  foundCompanySchema,
  pitchAnswerSchema,
  pitchCounterSchema,
  pitchInvestorSchema,
  pitchPrepareSchema,
  transferSchema,
  updateCompanySchema,
} from '@startup-sim/shared';
import { parseBody } from '../../http/errors.js';
import { requireAuth } from '../auth/middleware.js';
import { audit } from '../../audit.js';
import * as svc from './game.service.js';

/** Spielaktionen eines Spielers innerhalb einer Welt: /api/worlds/:id/game/... */
export const gameRouter = Router({ mergeParams: true });
gameRouter.use(requireAuth);

type P = { id: string };
const uid = (req: { auth?: { userId: string } }) => req.auth!.userId;

gameRouter.get('/catalog', async (_req, res) => {
  res.set('Cache-Control', 'private, max-age=3600').json(await svc.getCatalog());
});
gameRouter.get<P>('/state', async (req, res) => {
  res.json(await svc.getState(req.params.id, uid(req)));
});
gameRouter.post<P>('/company', async (req, res) => {
  const input = parseBody(foundCompanySchema, req.body);
  const company = await svc.found(req.params.id, uid(req), input);
  await audit('company.found', { userId: uid(req), worldId: req.params.id, ip: req.ip, details: { companyId: company.id, name: company.name, legalForm: company.legalForm } });
  res.status(201).json({ company });
});
gameRouter.patch<P>('/company', async (req, res) => {
  res.json({ company: await svc.updateCompany(req.params.id, uid(req), parseBody(updateCompanySchema, req.body)) });
});
gameRouter.get<P>('/bank', async (req, res) => {
  res.json({ transactions: await svc.bank(req.params.id, uid(req), req.query.account === 'PRIVATE' ? 'PRIVATE' : 'BUSINESS') });
});
gameRouter.post<P>('/bank/transfer', async (req, res) => {
  const { direction, amountCents } = parseBody(transferSchema, req.body);
  res.json({ message: await svc.transfer(req.params.id, uid(req), direction, amountCents) });
});
gameRouter.get<P>('/letters', async (req, res) => {
  res.json({ letters: await svc.letters(req.params.id, uid(req)) });
});
gameRouter.post<P & { lid: string }>('/letters/:lid/read', async (req, res) => {
  await svc.markRead(req.params.id, uid(req), req.params.lid);
  res.json({ ok: true });
});
gameRouter.post<P>('/letters/read-all', async (req, res) => {
  await svc.markRead(req.params.id, uid(req));
  res.json({ ok: true });
});
gameRouter.get<P>('/cases', async (req, res) => {
  res.json({ cases: await svc.listCases(req.params.id, uid(req)) });
});
gameRouter.post<P & { cid: string }>('/cases/:cid/submit', async (req, res) => {
  res.json({ message: await svc.submitCaseFor(req.params.id, uid(req), req.params.cid, parseBody(caseSubmitSchema, req.body)) });
});
gameRouter.get<P>('/tax', async (req, res) => {
  res.json(await svc.taxOverview(req.params.id, uid(req)));
});
gameRouter.get<P & { fid: string }>('/tax/filings/:fid/preview', async (req, res) => {
  res.json(await svc.previewFiling(req.params.id, uid(req), req.params.fid));
});
gameRouter.post<P & { fid: string }>('/tax/filings/:fid/submit', async (req, res) => {
  res.json(await svc.submitFilingFor(req.params.id, uid(req), req.params.fid));
});
gameRouter.post<P & { lid: string }>('/tax/liabilities/:lid/pay', async (req, res) => {
  res.json({ message: await svc.payLiabilityFor(req.params.id, uid(req), req.params.lid) });
});
gameRouter.get<P>('/stats', async (req, res) => {
  res.json({ months: await svc.monthStats(req.params.id, uid(req)) });
});

// ---------------- Kundenaufträge ----------------
type D = P & { did: string };
gameRouter.get<P>('/deals', async (req, res) => {
  res.json({ deals: await svc.listDeals(req.params.id, uid(req)) });
});
gameRouter.post<D>('/deals/:did/offer', async (req, res) => {
  res.json(await svc.dealOffer(req.params.id, uid(req), req.params.did, parseBody(dealOfferSchema, req.body)));
});
gameRouter.post<D>('/deals/:did/accept', async (req, res) => {
  const { deliveryDays } = parseBody(dealAcceptSchema, req.body ?? {});
  res.json({ message: await svc.dealAccept(req.params.id, uid(req), req.params.did, deliveryDays) });
});
gameRouter.post<D>('/deals/:did/decline', async (req, res) => {
  res.json({ message: await svc.dealDecline(req.params.id, uid(req), req.params.did) });
});
gameRouter.post<D>('/deals/:did/credit-check', async (req, res) => {
  res.json({ message: await svc.dealCreditCheck(req.params.id, uid(req), req.params.did) });
});

// ---------------- TV-Pitch ----------------
gameRouter.get<P>('/pitch', async (req, res) => {
  res.json(await svc.getPitch(req.params.id, uid(req)));
});
gameRouter.post<P>('/pitch/apply', async (req, res) => {
  res.json({ message: await svc.pitchAction(req.params.id, uid(req), { type: 'apply' }) });
});
gameRouter.post<P>('/pitch/prepare', async (req, res) => {
  res.json({ message: await svc.pitchAction(req.params.id, uid(req), { type: 'prepare', ...parseBody(pitchPrepareSchema, req.body) }) });
});
gameRouter.post<P>('/pitch/start', async (req, res) => {
  await svc.pitchAction(req.params.id, uid(req), { type: 'start' });
  res.json({ ok: true });
});
gameRouter.post<P>('/pitch/answer', async (req, res) => {
  await svc.pitchAction(req.params.id, uid(req), { type: 'answer', ...parseBody(pitchAnswerSchema, req.body) });
  res.json({ ok: true });
});
gameRouter.post<P>('/pitch/counter', async (req, res) => {
  res.json({ message: await svc.pitchAction(req.params.id, uid(req), { type: 'counter', ...parseBody(pitchCounterSchema, req.body) }) });
});
gameRouter.post<P>('/pitch/accept', async (req, res) => {
  const { investorKey } = parseBody(pitchInvestorSchema, req.body);
  await svc.pitchAction(req.params.id, uid(req), { type: 'accept', investorKey });
  await audit('pitch.deal', { userId: uid(req), worldId: req.params.id, ip: req.ip, details: { investorKey } });
  res.json({ ok: true });
});
gameRouter.post<P>('/pitch/leave', async (req, res) => {
  await svc.pitchAction(req.params.id, uid(req), { type: 'leave' });
  res.json({ ok: true });
});

// ---------------- Personal ----------------
type I = P & { iid: string };
gameRouter.get<P>('/team', async (req, res) => {
  res.json(await svc.getTeam(req.params.id, uid(req)));
});
gameRouter.post<P>('/team/postings', async (req, res) => {
  res.json({ message: await svc.teamAction(req.params.id, uid(req), { type: 'post', ...parseBody(jobPostingSchema, req.body) }) });
});
gameRouter.post<I>('/team/postings/:iid/close', async (req, res) => {
  res.json({ message: await svc.teamAction(req.params.id, uid(req), { type: 'closePosting', id: req.params.iid }) });
});
gameRouter.post<I>('/team/applicants/:iid/interview', async (req, res) => {
  res.json({ message: await svc.teamAction(req.params.id, uid(req), { type: 'interview', id: req.params.iid, ...parseBody(interviewSchema, req.body) }) });
});
gameRouter.post<I>('/team/applicants/:iid/offer', async (req, res) => {
  res.json({ message: await svc.teamAction(req.params.id, uid(req), { type: 'offer', id: req.params.iid, ...parseBody(jobOfferSchema, req.body) }) });
});
gameRouter.post<I>('/team/applicants/:iid/accept-counter', async (req, res) => {
  res.json({ message: await svc.teamAction(req.params.id, uid(req), { type: 'acceptCounter', id: req.params.iid }) });
});
gameRouter.post<I>('/team/applicants/:iid/reject', async (req, res) => {
  res.json({ message: await svc.teamAction(req.params.id, uid(req), { type: 'reject', id: req.params.iid }) });
});
gameRouter.post<I>('/team/employees/:iid/terminate', async (req, res) => {
  res.json({ message: await svc.teamAction(req.params.id, uid(req), { type: 'terminate', id: req.params.iid }) });
});
gameRouter.post<I>('/team/employees/:iid/raise', async (req, res) => {
  res.json({ message: await svc.teamAction(req.params.id, uid(req), { type: 'raise', id: req.params.iid, ...parseBody(raiseSchema, req.body) }) });
});

// ---------------- Website ----------------
gameRouter.get<P>('/website', async (req, res) => {
  res.json(await svc.getWebsite(req.params.id, uid(req)));
});
gameRouter.post<P>('/website/save', async (req, res) => {
  res.json({ message: await svc.websiteAction(req.params.id, uid(req), { type: 'save', ...parseBody(websiteSaveSchema, req.body) }) });
});
gameRouter.post<P>('/website/domain', async (req, res) => {
  res.json({ message: await svc.websiteAction(req.params.id, uid(req), { type: 'domain', ...parseBody(domainSchema, req.body) }) });
});
gameRouter.post<P>('/website/publish', async (req, res) => {
  res.json({ message: await svc.websiteAction(req.params.id, uid(req), { type: 'publish' }) });
});
gameRouter.post<P>('/website/unpublish', async (req, res) => {
  res.json({ message: await svc.websiteAction(req.params.id, uid(req), { type: 'unpublish' }) });
});

// ---------------- Standort & Bau ----------------
gameRouter.get<P>('/build', async (req, res) => {
  res.json(await svc.getBuild(req.params.id, uid(req)));
});
gameRouter.post<P>('/build/rent', async (req, res) => {
  res.json({ message: await svc.buildAction(req.params.id, uid(req), { type: 'rent', ...parseBody(rentPremisesSchema, req.body) }) });
});
gameRouter.post<P>('/build/leave', async (req, res) => {
  res.json({ message: await svc.buildAction(req.params.id, uid(req), { type: 'leave' }) });
});
gameRouter.post<P>('/build/projects', async (req, res) => {
  const b = parseBody(projectCreateSchema, req.body);
  res.json({ message: await svc.buildAction(req.params.id, uid(req), { type: 'create', projectType: b.type, size: b.size, standard: b.standard, contractors: b.contractors }) });
});
gameRouter.post<I>('/build/quotes/:iid/discount', async (req, res) => {
  res.json({ message: await svc.buildAction(req.params.id, uid(req), { type: 'discount', quoteId: req.params.iid, ...parseBody(discountSchema, req.body) }) });
});
gameRouter.post<I>('/build/quotes/:iid/award', async (req, res) => {
  const message = await svc.buildAction(req.params.id, uid(req), { type: 'award', quoteId: req.params.iid });
  await audit('build.award', { userId: uid(req), worldId: req.params.id, ip: req.ip, details: { quoteId: req.params.iid } });
  res.json({ message });
});
for (const action of ['cancel', 'accept', 'minderung', 'fix'] as const) {
  gameRouter.post<I>(`/build/projects/:iid/${action}`, async (req, res) => {
    res.json({ message: await svc.buildAction(req.params.id, uid(req), { type: action, projectId: req.params.iid }) });
  });
}

// ---------------- Einkauf & Lager ----------------
gameRouter.get<P>('/inventory', async (req, res) => {
  res.json(await svc.getInventory(req.params.id, uid(req)));
});
gameRouter.post<P>('/inventory/orders', async (req, res) => {
  res.json({ message: await svc.inventoryAction(req.params.id, uid(req), { type: 'order', ...parseBody(purchaseOrderSchema, req.body) }) });
});
gameRouter.post<I>('/inventory/orders/:iid/cancel', async (req, res) => {
  res.json({ message: await svc.inventoryAction(req.params.id, uid(req), { type: 'cancel', id: req.params.iid }) });
});
gameRouter.post<I>('/inventory/orders/:iid/pay', async (req, res) => {
  res.json({ message: await svc.inventoryAction(req.params.id, uid(req), { type: 'pay', id: req.params.iid }) });
});
gameRouter.post<P>('/inventory/settings', async (req, res) => {
  res.json({ message: await svc.inventoryAction(req.params.id, uid(req), { type: 'settings', ...parseBody(inventorySettingsSchema, req.body) }) });
});

// ---------------- Finanzierung: Kredit, Fördermittel, Insolvenz ----------------
gameRouter.get<P>('/finance', async (req, res) => {
  res.json(await svc.getFinance(req.params.id, uid(req)));
});
gameRouter.post<P>('/finance/loans', async (req, res) => {
  res.json({ message: await svc.financeAction(req.params.id, uid(req), { type: 'loanApply', ...parseBody(loanApplySchema, req.body) }) });
});
gameRouter.post<I>('/finance/loans/:iid/interview', async (req, res) => {
  res.json({ message: await svc.financeAction(req.params.id, uid(req), { type: 'loanInterview', id: req.params.iid, ...parseBody(loanInterviewSchema, req.body) }) });
});
gameRouter.post<I>('/finance/loans/:iid/accept', async (req, res) => {
  res.json({ message: await svc.financeAction(req.params.id, uid(req), { type: 'loanAccept', id: req.params.iid }) });
});
gameRouter.post<I>('/finance/loans/:iid/withdraw', async (req, res) => {
  res.json({ message: await svc.financeAction(req.params.id, uid(req), { type: 'loanWithdraw', id: req.params.iid }) });
});
gameRouter.post<I>('/finance/loans/:iid/pay', async (req, res) => {
  res.json({ message: await svc.financeAction(req.params.id, uid(req), { type: 'loanPay', id: req.params.iid, ...parseBody(amountSchema, req.body) }) });
});
gameRouter.post<P>('/finance/grants', async (req, res) => {
  res.json({ message: await svc.financeAction(req.params.id, uid(req), { type: 'grantApply', ...parseBody(grantApplySchema, req.body) }) });
});
gameRouter.post<I>('/finance/grants/:iid/implement', async (req, res) => {
  res.json({ message: await svc.financeAction(req.params.id, uid(req), { type: 'grantImplement', id: req.params.iid }) });
});
gameRouter.post<I>('/finance/grants/:iid/proof', async (req, res) => {
  res.json({ message: await svc.financeAction(req.params.id, uid(req), { type: 'grantProof', id: req.params.iid }) });
});
gameRouter.post<P>('/finance/insolvency', async (req, res) => {
  res.json({ message: await svc.financeAction(req.params.id, uid(req), { type: 'insolvencyFile' }) });
});
gameRouter.post<P>('/finance/insolvency/plan', async (req, res) => {
  res.json({ message: await svc.financeAction(req.params.id, uid(req), { type: 'insolvencyPlan', ...parseBody(insolvencyPlanSchema, req.body) }) });
});
gameRouter.post<P>('/finance/insolvency/liquidate', async (req, res) => {
  res.json({ message: await svc.financeAction(req.params.id, uid(req), { type: 'insolvencyLiquidate' }) });
});

// Risiken, Versicherungen, Steuerberater
gameRouter.get<P>('/risk', async (req, res) => {
  res.json(await svc.getRisk(req.params.id, uid(req)));
});
gameRouter.post<I>('/risk/events/:iid/decide', async (req, res) => {
  res.json({ message: await svc.riskAction(req.params.id, uid(req), { type: 'decide', id: req.params.iid, ...parseBody(eventDecisionSchema, req.body) }) });
});
gameRouter.post<P>('/risk/insurances', async (req, res) => {
  res.json({ message: await svc.riskAction(req.params.id, uid(req), { type: 'insure', ...parseBody(insuranceSchema, req.body) }) });
});
gameRouter.post<I>('/risk/insurances/:iid/cancel', async (req, res) => {
  res.json({ message: await svc.riskAction(req.params.id, uid(req), { type: 'cancelInsurance', id: req.params.iid }) });
});
gameRouter.post<P>('/risk/advisor', async (req, res) => {
  res.json({ message: await svc.riskAction(req.params.id, uid(req), { type: 'hireAdvisor', ...parseBody(advisorSchema, req.body) }) });
});
gameRouter.post<P>('/risk/advisor/end', async (req, res) => {
  res.json({ message: await svc.riskAction(req.params.id, uid(req), { type: 'endAdvisor' }) });
});

/**
 * Laufende Insolvenzverfahren abfragen (Vollstreckungsverbot, kein Mahnwesen).
 * Eigenes Modul ohne Abhängigkeiten zu den Wirtschaftsmodulen, damit keine Import-Zyklen entstehen
 * (im gebündelten Offline-Server würden Zyklen mit Top-Level-Await den Start blockieren).
 */
import type { Tx } from '../../db.js';

export const ACTIVE_INSOLVENCY = ['PRELIMINARY', 'OPENED', 'PLAN_VOTE'];

export async function activeInsolvency(tx: Tx, companyId: string) {
  return tx.insolvencyCase.findFirst({ where: { companyId, status: { in: ACTIVE_INSOLVENCY } } });
}

export async function companiesInInsolvency(tx: Tx, worldId: string): Promise<Set<string>> {
  const rows = await tx.insolvencyCase.findMany({ where: { worldId, status: { in: ACTIVE_INSOLVENCY } }, select: { companyId: true } });
  return new Set(rows.map((r) => r.companyId));
}

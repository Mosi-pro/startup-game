import { Link } from 'react-router-dom';
import { MONTH_NAMES, gameDayToDate, type CaseDto, type FilingDto, type LetterDto, type LiabilityDto, type MonthStatDto } from '@startup-sim/shared';
import { api } from '../../api/client';
import { useAsync } from '../../state/useAsync';
import { useGame } from '../GameContext';
import { BarChart, Kpi, Money, PageHeader, StatusPill, euro } from '../widgets';
import { Card } from '../../components/ui';

interface Task {
  key: string;
  title: string;
  detail: string;
  due: number | null;
  to: string;
  tone: 'danger' | 'warn' | 'info';
}

export function Cockpit() {
  const g = useGame();
  const base = `/welten/${g.worldId}`;
  const c = g.state.company;
  const data = useAsync(async () => {
    const [cases, tax, letters, stats] = await Promise.all([
      api<{ cases: CaseDto[] }>('GET', `/worlds/${g.worldId}/game/cases`),
      api<{ filings: FilingDto[]; liabilities: LiabilityDto[] }>('GET', `/worlds/${g.worldId}/game/tax`),
      api<{ letters: LetterDto[] }>('GET', `/worlds/${g.worldId}/game/letters`),
      api<{ months: MonthStatDto[] }>('GET', `/worlds/${g.worldId}/game/stats`),
    ]);
    return { cases: cases.cases, ...tax, letters: letters.letters, months: stats.months };
  }, [g.worldId, g.dayTick, g.state.unreadLetters]);

  const today = g.state.gameDay;
  const now = gameDayToDate(g.state.gameStartDate, today);
  const cur = data.data?.months.find((m) => m.year === now.getUTCFullYear() && m.month === now.getUTCMonth() + 1);

  const tasks: Task[] = [];
  if (data.data) {
    for (const k of data.data.cases.filter((x) => x.status === 'WAITING_PLAYER' || x.status === 'OVERDUE'))
      tasks.push({ key: k.id, title: k.title, detail: k.status === 'OVERDUE' ? 'Frist versäumt' : 'Eingabe erforderlich', due: k.dueGameDay, to: `${base}/behoerden`, tone: k.status === 'OVERDUE' ? 'danger' : 'warn' });
    for (const f of data.data.filings.filter((x) => x.status === 'OPEN' && today > 0))
      tasks.push({ key: f.id, title: f.label, detail: f.dueGameDay < today ? 'Überfällig' : 'Abgabe beim Finanzamt', due: f.dueGameDay, to: `${base}/finanzamt`, tone: f.dueGameDay < today ? 'danger' : f.dueGameDay - today <= 7 ? 'warn' : 'info' });
    for (const l of data.data.liabilities.filter((x) => x.status === 'OPEN'))
      tasks.push({ key: l.id, title: l.label, detail: `${euro(l.amountCents - l.paidCents)} ${l.dueGameDay < today ? 'überfällig' : 'fällig'}`, due: l.dueGameDay, to: `${base}/finanzamt`, tone: l.dueGameDay < today ? 'danger' : 'info' });
  }
  if (g.state.pitchAction) tasks.push({ key: 'pitch', title: 'Drehtag „Kapitalrunde“', detail: 'Die Investoren warten im Studio', due: today, to: `${base}/tv-pitch`, tone: 'warn' });
  if (g.state.openDealRequests > 0)
    tasks.push({ key: 'deals', title: `${g.state.openDealRequests} Kundenanfrage${g.state.openDealRequests > 1 ? 'n' : ''}`, detail: 'Verhandeln, annehmen oder absagen', due: null, to: `${base}/auftraege`, tone: 'info' });
  if (g.state.stockAlert)
    tasks.push({ key: 'stock', title: g.state.stockAlert === 'EMPTY' ? 'Lager leer' : 'Bestand knapp', detail: g.state.stockAlert === 'EMPTY' ? 'Ohne Ware keine Verkäufe – jetzt nachbestellen' : 'Meldebestand erreicht, Nachschub prüfen', due: null, to: `${base}/lager`, tone: g.state.stockAlert === 'EMPTY' ? 'danger' : 'warn' });
  if (g.state.insolvencyStatus)
    tasks.push({ key: 'insolvency', title: 'Insolvenzverfahren läuft', detail: g.state.insolvencyStatus === 'OPENED' ? 'Insolvenzplan vorlegen oder Abwicklung zustimmen' : 'Vorläufige Verwaltung / Gläubigerabstimmung', due: null, to: `${base}/finanzierung?tab=insolvenz`, tone: 'danger' });
  else if (g.state.illiquid)
    tasks.push({ key: 'illiquid', title: 'Zahlungsunfähig', detail: 'Lücke schließen (Einlage, Kredit) oder Insolvenzantrag prüfen', due: null, to: `${base}/finanzierung?tab=insolvenz`, tone: 'danger' });
  if (g.state.financeAlerts > (g.state.illiquid || g.state.insolvencyStatus ? 1 : 0))
    tasks.push({ key: 'finance', title: 'Finanzierung: Handlung nötig', detail: 'Kreditgespräch, Kreditangebot oder Förderantrag wartet', due: null, to: `${base}/finanzierung`, tone: 'warn' });
  if (g.state.openEvents > 0)
    tasks.push({ key: 'events', title: `${g.state.openEvents} Ereignis${g.state.openEvents > 1 ? 'se' : ''}: Entscheidung nötig`, detail: 'Sonst gilt nach Fristablauf die Standardreaktion', due: null, to: `${base}/risiken`, tone: 'warn' });
  if (g.state.overdueSupplierInvoices > 0)
    tasks.push({ key: 'supinv', title: `${g.state.overdueSupplierInvoices} überfällige Lieferantenrechnung(en)`, detail: 'Sonst droht ein Lieferstopp', due: null, to: `${base}/lager`, tone: 'danger' });
  if (g.state.newApplicants > 0)
    tasks.push({ key: 'applicants', title: `${g.state.newApplicants} neue Bewerbung${g.state.newApplicants > 1 ? 'en' : ''}`, detail: 'Gute Leute warten nicht lange', due: null, to: `${base}/team`, tone: 'info' });
  if (g.state.projectActions > 0)
    tasks.push({ key: 'build', title: 'Bauprojekt braucht dich', detail: 'Angebote vergleichen oder Abnahme durchführen', due: null, to: `${base}/standort`, tone: 'warn' });
  if (g.state.company && !g.state.websitePublished && g.state.company.status === 'ACTIVE')
    tasks.push({ key: 'web', title: 'Noch keine Website', detail: 'Ohne Webauftritt finden dich weniger Kunden', due: null, to: `${base}/website`, tone: 'info' });
  tasks.sort((a, b) => (a.due ?? 1e9) - (b.due ?? 1e9));

  const chart = (data.data?.months ?? []).slice(-12).map((m) => ({ label: MONTH_NAMES[m.month - 1].slice(0, 3), value: m.revenueNetCents, value2: m.revenueNetCents - m.cogsNetCents - m.opexNetCents }));

  return (
    <div className="gpage">
      <PageHeader title="Cockpit" subtitle={c ? `${c.name} · ${c.industryName}` : 'Du bist noch Privatperson. Gründe dein erstes Unternehmen.'} />

      {!c && (
        <div className="hero-card">
          <div>
            <h2>Bereit für die Gründung?</h2>
            <p className="text-2">
              Wähle Rechtsform, Branche und Standort. Danach führt dich der Behördenweg über Gewerbeamt, ggf. Notar und Handelsregister bis zum Finanzamt. Dein Startkapital: <strong>{euro(g.state.privateBalanceCents)}</strong>.
            </p>
          </div>
          <Link to={`${base}/gruendung`} className="btn btn--primary">
            Unternehmen gründen
          </Link>
        </div>
      )}

      <div className="kpis">
        {c && <Kpi label="Geschäftskonto" value={<Money cents={c.bankBalanceCents} />} tone={c.bankBalanceCents < 0 ? 'danger' : undefined} sub={c.bankBalanceCents < 0 ? 'Überziehung 13 % p. a.' : 'verfügbar'} />}
        <Kpi label="Privatkonto" value={<Money cents={g.state.privateBalanceCents} />} tone={g.state.privateBalanceCents < 0 ? 'danger' : undefined} sub={`Lebenshaltung ${euro(g.state.monthlyLivingCostCents)}/Monat`} />
        {c && <Kpi label={`Umsatz ${MONTH_NAMES[now.getUTCMonth()]}`} value={<Money cents={cur?.revenueNetCents ?? 0} />} sub={`${cur?.units ?? 0} Verkäufe, ${cur?.lostUnits ?? 0} Anfragen abgelehnt`} />}
        {c && <Kpi label="Ruf" value={`${Math.round(c.reputation / 10)} / 100`} sub={c.status === 'ACTIVE' ? 'Kundenzufriedenheit' : 'Betrieb noch nicht aufgenommen'} />}
        <Kpi label="Offene Forderungen" value={<Money cents={g.state.openLiabilitiesCents} />} tone={g.state.overdueLiabilities ? 'danger' : undefined} sub={g.state.overdueLiabilities ? `${g.state.overdueLiabilities} überfällig` : 'Finanzamt & Behörden'} />
      </div>

      <div className="grid-main">
        <Card title="Aufgaben & Fristen" actions={<span className="muted small">{tasks.length} offen</span>}>
          {tasks.length === 0 ? (
            <p className="muted">Keine offenen Aufgaben. Alles erledigt.</p>
          ) : (
            <ul className="tasks">
              {tasks.slice(0, 10).map((t) => (
                <li key={t.key}>
                  <StatusPill tone={t.tone}>{t.tone === 'danger' ? 'Dringend' : t.tone === 'warn' ? 'Bald fällig' : 'Offen'}</StatusPill>
                  <div className="grow">
                    <Link to={t.to} className="tasks__title">
                      {t.title}
                    </Link>
                    <div className="muted small">{t.detail}</div>
                  </div>
                  <div className="tasks__due num">{t.due != null ? g.dayLabel(t.due) : ''}</div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Neue Post" actions={<Link to={`${base}/post`} className="small">Posteingang öffnen</Link>}>
          {(data.data?.letters ?? []).slice(0, 6).length === 0 ? (
            <p className="muted">Keine Briefe.</p>
          ) : (
            <ul className="mini-mail">
              {(data.data?.letters ?? []).slice(0, 6).map((l) => (
                <li key={l.id} className={l.read ? '' : 'unread'}>
                  <div className="mini-mail__from">{l.sender}</div>
                  <Link to={`${base}/post?brief=${l.id}`} className="mini-mail__subject">
                    {l.subject}
                  </Link>
                  <div className="muted small">{g.dayLabel(l.gameDay)}</div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {c && (
        <Card title="Umsatz und Ergebnis (netto) der letzten Monate" actions={<span className="legend"><i className="lg1" /> Umsatz <i className="lg2" /> Ergebnis vor Steuern</span>}>
          <BarChart data={chart} />
        </Card>
      )}
    </div>
  );
}

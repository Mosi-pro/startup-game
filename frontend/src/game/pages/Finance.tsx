import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CONSULTING,
  DIGITAL_MEASURES,
  DIGITAL_MAX_GRANT_CENTS,
  DIGITAL_RATE_BP,
  GRANT_PROGRAMS,
  GRUENDUNGSZUSCHUSS,
  LOAN_INTERVIEW,
  LOAN_KINDS,
  LOAN_PURPOSES,
  assessCredit,
  insolvencyCosts,
  loanSchedule,
  GUARANTEE_ANNUAL_BP,
  type FinanceDto,
  type GrantDto,
  type GrantProgram,
  type LoanDto,
  type LoanKind,
  type LoanPurpose,
} from '@startup-sim/shared';
import { api } from '../../api/client';
import { useAsync } from '../../state/useAsync';
import { useGame } from '../GameContext';
import { EuroInput, Kpi, Money, PageHeader, StatusPill, euro } from '../widgets';
import { Alert, Card, Field, Spinner } from '../../components/ui';

type Tone = 'ok' | 'warn' | 'danger' | 'info' | 'off';
const L_STATUS: Record<LoanDto['status'], { label: string; tone: Tone }> = {
  REQUESTED: { label: 'In Prüfung', tone: 'info' },
  INTERVIEW: { label: 'Kreditgespräch', tone: 'warn' },
  OFFERED: { label: 'Angebot liegt vor', tone: 'warn' },
  ACTIVE: { label: 'Läuft', tone: 'ok' },
  REPAID: { label: 'Erledigt', tone: 'off' },
  DEFAULTED: { label: 'Ausgefallen', tone: 'danger' },
  REJECTED: { label: 'Abgelehnt', tone: 'danger' },
  DECLINED: { label: 'Zurückgezogen', tone: 'off' },
  TERMINATED: { label: 'Gekündigt', tone: 'danger' },
};
const G_STATUS: Record<GrantDto['status'], { label: string; tone: Tone }> = {
  APPLIED: { label: 'Beantragt', tone: 'info' },
  APPROVED: { label: 'Bewilligt – umsetzen', tone: 'warn' },
  REJECTED: { label: 'Abgelehnt', tone: 'danger' },
  IMPLEMENTED: { label: 'Nachweis fehlt', tone: 'warn' },
  PROOF_SUBMITTED: { label: 'Nachweis in Prüfung', tone: 'info' },
  PAID: { label: 'Ausgezahlt', tone: 'ok' },
  RUNNING: { label: 'Wird gezahlt', tone: 'ok' },
  COMPLETED: { label: 'Abgeschlossen', tone: 'off' },
  REVOKED: { label: 'Widerrufen', tone: 'danger' },
};
const pct = (bp: number) => `${(bp / 100).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 2 })} %`;

export function Finance() {
  const g = useGame();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'kredit';
  const data = useAsync(() => api<FinanceDto>('GET', `/worlds/${g.worldId}/game/finance`), [g.worldId, g.dayTick]);
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const f = data.data;

  const run = async (path: string, body?: unknown, confirm?: string) => {
    if (confirm && !window.confirm(confirm)) return false;
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ message: string }>('POST', `/worlds/${g.worldId}/game/finance${path}`, body);
      setMsg({ kind: 'success', text: r.message });
      await Promise.all([data.reload(), g.reload()]);
      return true;
    } catch (e) {
      setMsg({ kind: 'error', text: (e as Error).message });
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (!f) return <div className="gpage">{data.error ? <Alert>{data.error}</Alert> : <Spinner />}</div>;
  const ins = f.insolvency && ['PRELIMINARY', 'OPENED', 'PLAN_VOTE'].includes(f.insolvency.status) ? f.insolvency : null;
  return (
    <div className="gpage">
      <PageHeader title="Finanzierung" subtitle="Kredite bei der Hausbank, Fördermittel von Arbeitsagentur, Land und BAFA – und was passiert, wenn das Geld nicht mehr reicht." />
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      {ins && <Alert>Insolvenzverfahren läuft ({ins.status === 'PRELIMINARY' ? 'vorläufige Verwaltung' : ins.status === 'OPENED' ? 'eröffnet' : 'Abstimmung über den Insolvenzplan'}). Details unter „Liquidität & Insolvenz“.</Alert>}
      {!ins && f.illiquidSinceDay != null && (
        <Alert>
          Zahlungsunfähig seit {g.dayLabel(f.illiquidSinceDay)}.{' '}
          {f.obligedToFile && f.filingDeadlineDay != null && `Antragspflicht: spätestens ${g.dayLabel(f.filingDeadlineDay)} (§ 15a InsO).`}
        </Alert>
      )}
      <div className="kpis">
        <Kpi label="Geschäftskonto" value={<Money cents={f.businessBalanceCents} />} tone={f.businessBalanceCents < 0 ? 'danger' : undefined} sub={`Privat: ${euro(f.privateBalanceCents)}`} />
        <Kpi label="Ø Umsatz / Monat" value={<Money cents={f.avgRevenueCents} />} sub={`${f.monthsOperating} Monate am Markt`} />
        <Kpi label="Ø Ergebnis / Monat" value={<Money cents={f.avgProfitCents} />} tone={f.avgProfitCents < 0 ? 'warn' : undefined} sub="vor Steuern, letzte 3 Monate" />
        <Kpi label="Kreditraten / Monat" value={<Money cents={f.otherLoanPaymentCents} />} sub={f.schufaNegative ? 'SCHUFA: Negativeintrag' : 'SCHUFA: ohne Negativmerkmale'} tone={f.schufaNegative ? 'danger' : undefined} />
      </div>
      <div className="tabs">
        {[
          ['kredit', 'Kredit'],
          ['foerderung', 'Fördermittel'],
          ['insolvenz', 'Liquidität & Insolvenz'],
        ].map(([k, label]) => (
          <button key={k} className={`tab ${tab === k ? 'tab--active' : ''}`} onClick={() => setParams({ tab: k })}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'kredit' && <LoansTab f={f} busy={busy} run={run} />}
      {tab === 'foerderung' && <GrantsTab f={f} busy={busy} run={run} />}
      {tab === 'insolvenz' && <InsolvencyTab f={f} busy={busy} run={run} />}
    </div>
  );
}

type TabProps = { f: FinanceDto; busy: boolean; run: (path: string, body?: unknown, confirm?: string) => Promise<boolean> };

// ---------------------------------------------------------------- Kredit
function LoansTab({ f, busy, run }: TabProps) {
  const g = useGame();
  const [kind, setKind] = useState<LoanKind>('BANK');
  const [purpose, setPurpose] = useState<LoanPurpose>('INVESTITION');
  const [amount, setAmount] = useState(2_500_000);
  const [term, setTerm] = useState(60);
  const [plan, setPlan] = useState(Math.max(200_000, f.avgProfitCents));
  const [collateral, setCollateral] = useState(0);
  const [guarantee, setGuarantee] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const k = LOAN_KINDS[kind];
  const corp = f.legalForm === 'UG' || f.legalForm === 'GMBH';
  const open = f.loans.filter((l) => ['REQUESTED', 'INTERVIEW', 'OFFERED'].includes(l.status));
  const running = f.loans.filter((l) => ['ACTIVE', 'TERMINATED', 'DEFAULTED'].includes(l.status));
  const past = f.loans.filter((l) => ['REPAID', 'REJECTED', 'DECLINED'].includes(l.status));

  // Vorab-Einschätzung auf dem PC (ohne Gespräch)
  const preview = useMemo(
    () =>
      assessCredit({
        kind,
        purpose,
        amountCents: amount,
        termMonths: term,
        legalForm: f.legalForm,
        monthsOperating: f.monthsOperating,
        avgRevenueCents: f.avgRevenueCents,
        avgProfitCents: f.avgProfitCents,
        planProfitCents: plan,
        businessBalanceCents: f.businessBalanceCents,
        shareCapitalCents: f.shareCapitalCents,
        privateBalanceCents: f.privateBalanceCents,
        overdueCount: f.overdueCount,
        otherLoanPaymentCents: f.otherLoanPaymentCents,
        schufaNegative: f.schufaNegative,
        collateralCents: collateral,
        personalGuarantee: guarantee,
        answers: null,
      }),
    [kind, purpose, amount, term, plan, collateral, guarantee, f],
  );
  const sched = loanSchedule(amount, preview.rateBp, term, k.graceMonths, kind === 'BUERGSCHAFT' ? GUARANTEE_ANNUAL_BP : 0);
  const totalCost = sched.reduce((s, r) => s + r.interestCents + r.feeCents, 0);

  return (
    <>
      {open.map((l) => (
        <Card key={l.id} title={`${LOAN_KINDS[l.kind].label} über ${euro(l.requestedCents)}`} actions={<StatusPill tone={L_STATUS[l.status].tone}>{L_STATUS[l.status].label}</StatusPill>}>
          {l.status === 'REQUESTED' && <p>Die Bank prüft Ihre Unterlagen. Kreditgespräch am {g.dayLabel(l.interviewGameDay ?? l.requestedGameDay)}.</p>}
          {l.status === 'INTERVIEW' && l.answers && <p>Gespräch geführt. Entscheidung bis {g.dayLabel(l.decisionGameDay ?? g.state.gameDay)}.</p>}
          {l.status === 'INTERVIEW' && !l.answers && (
            <>
              <p>Ihre Firmenkundenberaterin hat Ihre BWA und Kontoauszüge vor sich. Antworten Sie ehrlich – Widersprüche fallen auf.</p>
              {LOAN_INTERVIEW.map((q) => (
                <div key={q.key} className="block">
                  <h4>{q.question}</h4>
                  <div className="opt-list">
                    {q.options.map((o) => (
                      <label key={o.key} className={`opt ${answers[q.key] === o.key ? 'is-active' : ''}`}>
                        <input type="radio" name={`q-${q.key}`} checked={answers[q.key] === o.key} onChange={() => setAnswers({ ...answers, [q.key]: o.key })} />
                        <div>{o.text}</div>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
              <div className="row">
                <button className="btn btn--primary" disabled={busy || LOAN_INTERVIEW.some((q) => !answers[q.key])} onClick={() => void run(`/loans/${l.id}/interview`, { answers })}>
                  Gespräch abschließen
                </button>
                <button className="btn btn--ghost" disabled={busy} onClick={() => void run(`/loans/${l.id}/withdraw`, undefined, 'Kreditantrag zurückziehen?')}>
                  Antrag zurückziehen
                </button>
              </div>
            </>
          )}
          {l.status === 'OFFERED' && (
            <>
              <dl className="kv">
                <dt>Darlehen</dt>
                <dd>
                  <strong>{euro(l.principalCents)}</strong> {l.principalCents < l.requestedCents && <span className="neg">(beantragt {euro(l.requestedCents)})</span>}
                </dd>
                <dt>Sollzins</dt>
                <dd>{pct(l.interestRateBp)} p. a. fest · Rating {l.rating}</dd>
                <dt>Laufzeit</dt>
                <dd>
                  {l.termMonths} Monate{l.graceMonths ? `, davon ${l.graceMonths} tilgungsfrei` : ''}
                </dd>
                <dt>Monatsrate</dt>
                <dd>{euro(l.monthlyPaymentCents)}</dd>
                {l.collateralCents > 0 && (
                  <>
                    <dt>Sicherheit</dt>
                    <dd>Verpfändung Festgeld {euro(l.collateralCents)} (wird vom Privatkonto gebucht)</dd>
                  </>
                )}
                <dt>Gültig bis</dt>
                <dd>{g.dayLabel(l.offerValidUntil ?? g.state.gameDay)}</dd>
              </dl>
              <Reasons reasons={l.reasons} />
              <div className="row">
                <button className="btn btn--primary" disabled={busy} onClick={() => void run(`/loans/${l.id}/accept`, undefined, `Darlehensvertrag über ${euro(l.principalCents)} unterschreiben?`)}>
                  Vertrag unterschreiben
                </button>
                <button className="btn btn--ghost" disabled={busy} onClick={() => void run(`/loans/${l.id}/withdraw`, undefined, 'Angebot ablehnen?')}>
                  Ablehnen
                </button>
              </div>
            </>
          )}
        </Card>
      ))}

      {running.length > 0 && (
        <Card title="Laufende Darlehen">
          {running.map((l) => (
            <LoanRow key={l.id} l={l} busy={busy} run={run} />
          ))}
        </Card>
      )}

      {open.length === 0 && (
        <Card title="Kredit beantragen">
          <div className="opt-list">
            {(Object.keys(LOAN_KINDS) as LoanKind[]).map((key) => (
              <label key={key} className={`opt ${kind === key ? 'is-active' : ''}`}>
                <input type="radio" checked={kind === key} onChange={() => setKind(key)} />
                <div>
                  <strong>{LOAN_KINDS[key].label}</strong>
                  <div className="small text-2">
                    {LOAN_KINDS[key].note} · {euro(LOAN_KINDS[key].minCents)}–{euro(LOAN_KINDS[key].maxCents)}, {LOAN_KINDS[key].minMonths}–{LOAN_KINDS[key].maxMonths} Monate
                  </div>
                </div>
              </label>
            ))}
          </div>
          <div className="grid2 block">
            <Field label="Verwendungszweck">
              <select value={purpose} onChange={(e) => setPurpose(e.target.value as LoanPurpose)}>
                {(Object.keys(LOAN_PURPOSES) as LoanPurpose[]).map((p) => (
                  <option key={p} value={p}>
                    {LOAN_PURPOSES[p]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Kreditbetrag">
              <EuroInput cents={amount} onChange={setAmount} step={1000} />
            </Field>
            <Field label="Laufzeit (Monate)">
              <input type="number" min={k.minMonths} max={k.maxMonths} value={term} onChange={(e) => setTerm(Number(e.target.value || 0))} />
            </Field>
            <Field label="Businessplan: erwarteter Monatsgewinn" hint="Die Bank rechnet bei jungen Unternehmen mit 50 % Sicherheitsabschlag.">
              <EuroInput cents={plan} onChange={setPlan} step={100} min={-100000} />
            </Field>
            <Field label="Sicherheit: Festgeld verpfänden" hint={`Vom Privatkonto (verfügbar ${euro(Math.max(0, f.privateBalanceCents))}), Rückgabe nach Tilgung.`}>
              <EuroInput cents={collateral} onChange={setCollateral} step={1000} />
            </Field>
            {corp && (
              <label className="check">
                <input type="checkbox" checked={guarantee} onChange={(e) => setGuarantee(e.target.checked)} /> Persönliche Bürgschaft als Gesellschafter übernehmen (Sie haften bei Ausfall privat)
              </label>
            )}
          </div>
          <div className="offer-box block">
            <h4>Vorab-Einschätzung (vor dem Kreditgespräch)</h4>
            <p>
              Rating <strong>{preview.rating}</strong> · voraussichtlicher Zins <strong>{pct(preview.rateBp)}</strong> · Rate ca. <strong>{euro(preview.monthlyPaymentCents)}</strong> · Zinsen gesamt ca. {euro(totalCost)}
              <br />
              {preview.decision === 'APPROVE' ? <span className="pos">Gute Chancen auf Zusage.</span> : preview.decision === 'REDUCE' ? <span className="neg">Eher nur ein reduzierter Betrag.</span> : <span className="neg">Ablehnung wahrscheinlich.</span>}
            </p>
            <Reasons reasons={preview.reasons} />
          </div>
          <button
            className="btn btn--primary"
            disabled={busy}
            onClick={() => void run('/loans', { kind, purpose, amountCents: amount, termMonths: term, planProfitCents: plan, collateralCents: collateral, personalGuarantee: guarantee })}
          >
            Kreditantrag stellen
          </button>
        </Card>
      )}

      {past.length > 0 && (
        <Card title="Frühere Anträge und Darlehen">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Antrag</th>
                  <th>Art</th>
                  <th className="right">Betrag</th>
                  <th>Status</th>
                  <th>Begründung</th>
                </tr>
              </thead>
              <tbody>
                {past.map((l) => (
                  <tr key={l.id}>
                    <td>{g.dayLabel(l.requestedGameDay)}</td>
                    <td>{LOAN_KINDS[l.kind].label}</td>
                    <td className="right">{euro(l.principalCents || l.requestedCents)}</td>
                    <td>
                      <StatusPill tone={L_STATUS[l.status].tone}>{L_STATUS[l.status].label}</StatusPill>
                    </td>
                    <td className="small">{l.rejectReason ?? (l.rating ? `Rating ${l.rating}` : '')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}

function Reasons({ reasons }: { reasons: { text: string; points: number }[] }) {
  if (!reasons.length) return null;
  return (
    <ul className="small plain">
      {reasons.map((r, i) => (
        <li key={i} className={r.points > 0 ? 'pos' : r.points < 0 ? 'neg' : 'text-2'}>
          {r.points > 0 ? '+' : r.points < 0 ? '−' : '·'} {r.text}
        </li>
      ))}
    </ul>
  );
}

function LoanRow({ l, busy, run }: { l: LoanDto; busy: boolean; run: TabProps['run'] }) {
  const [amount, setAmount] = useState(l.arrearsCents || Math.min(l.outstandingCents, 100_000));
  const due = l.arrearsCents + (l.status === 'ACTIVE' ? 0 : l.outstandingCents);
  return (
    <div className="project block">
      <div className="row">
        <strong className="grow">
          {LOAN_KINDS[l.kind].label} · {euro(l.principalCents)} zu {pct(l.interestRateBp)}
        </strong>
        <StatusPill tone={L_STATUS[l.status].tone}>{L_STATUS[l.status].label}</StatusPill>
      </div>
      <div className="small text-2">
        Restschuld {euro(l.outstandingCents)} · Rate {euro(l.monthlyPaymentCents)} · {l.paidMonths}/{l.termMonths} Monate{l.graceMonths && l.paidMonths < l.graceMonths ? ` (tilgungsfrei bis Monat ${l.graceMonths})` : ''}
        {l.collateralCents > 0 && ` · Sicherheit ${euro(l.collateralCents)}`}
      </div>
      {l.arrearsCents > 0 && <p className="neg">Rückstand: {euro(l.arrearsCents)} – bei zwei offenen Raten kündigt die Bank.</p>}
      {l.status === 'TERMINATED' && <p className="neg">Gekündigt: Der gesamte Betrag von {euro(due)} ist sofort fällig. Ohne Zahlung werden Sicherheiten verwertet.</p>}
      {l.status === 'DEFAULTED' && <p className="neg">Notleidend: Restforderung {euro(due)}.</p>}
      <div className="inline-field">
        <EuroInput cents={amount} onChange={setAmount} step={100} />
        <button className="btn btn--sm" disabled={busy || amount <= 0} onClick={() => void run(`/loans/${l.id}/pay`, { amountCents: amount }, l.status === 'ACTIVE' && amount > l.arrearsCents ? 'Sondertilgung kostet 1 % Vorfälligkeitsentschädigung auf den Tilgungsbetrag. Fortfahren?' : undefined)}>
          {l.arrearsCents > 0 || l.status !== 'ACTIVE' ? 'Zahlen' : 'Sondertilgung'}
        </button>
        {due > 0 && (
          <button className="btn btn--sm btn--ghost" disabled={busy} onClick={() => setAmount(due)}>
            Alles Fällige ({euro(due)})
          </button>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Fördermittel
function GrantsTab({ f, busy, run }: TabProps) {
  const g = useGame();
  const [measure, setMeasure] = useState('WAWI');
  const [planned, setPlanned] = useState(DIGITAL_MEASURES.WAWI.minCents * 2);
  const [gzPlan, setGzPlan] = useState(Math.max(g.state.monthlyLivingCostCents, f.avgProfitCents));
  const openOf = (p: GrantProgram) => f.grants.find((x) => x.program === p && !['REJECTED', 'PAID', 'COMPLETED', 'REVOKED'].includes(x.status));
  const gzUsed = f.grants.some((x) => x.program === 'GRUENDUNGSZUSCHUSS' && x.status !== 'REJECTED');
  const gzOpen = f.gzEligibleUntil != null && g.state.gameDay <= f.gzEligibleUntil && !gzUsed;
  const m = DIGITAL_MEASURES[measure];

  return (
    <>
      {f.grants.filter((x) => ['APPROVED', 'IMPLEMENTED', 'APPLIED', 'PROOF_SUBMITTED', 'RUNNING'].includes(x.status)).map((x) => (
        <Card key={x.id} title={`${GRANT_PROGRAMS[x.program].label}${x.measure && x.measure !== 'BERATUNG' ? ` – ${DIGITAL_MEASURES[x.measure]?.label}` : ''}`} actions={<StatusPill tone={G_STATUS[x.status].tone}>{G_STATUS[x.status].label}</StatusPill>}>
          <p className="small text-2">
            Beantragt {g.dayLabel(x.appliedGameDay)} · Zuschuss {euro(x.grantCents)}
            {x.status === 'RUNNING' && ` · ausgezahlt ${euro(x.paidCents)}`}
          </p>
          {x.status === 'APPLIED' && x.program !== 'GRUENDUNGSZUSCHUSS' && (
            <>
              <p>Entscheidung bis {g.dayLabel(x.decisionGameDay ?? g.state.gameDay)}. Bis dahin dürfen Sie mit der Maßnahme nicht beginnen.</p>
              <button className="btn btn--ghost btn--sm" disabled={busy} onClick={() => void run(`/grants/${x.id}/implement`, undefined, 'Achtung: Die Maßnahme ist noch nicht bewilligt. Ein vorzeitiger Beginn schließt die Förderung aus – Sie zahlen dann alles selbst. Trotzdem beginnen?')}>
                Trotzdem jetzt beginnen
              </button>
            </>
          )}
          {x.status === 'APPLIED' && x.program === 'GRUENDUNGSZUSCHUSS' && <p>IHK-Stellungnahme angefordert, Entscheidung bis {g.dayLabel(x.decisionGameDay ?? g.state.gameDay)}.</p>}
          {x.status === 'APPROVED' && (
            <>
              <p>
                Bewilligt. Umsetzen bis {g.dayLabel(x.deadlineGameDay ?? g.state.gameDay)}: Rechnung {euro(x.plannedCents)} netto + USt. Danach Verwendungsnachweis einreichen.
              </p>
              <button className="btn btn--primary" disabled={busy} onClick={() => void run(`/grants/${x.id}/implement`, undefined, `${x.program === 'BERATUNG' ? 'Berater' : 'IT-Dienstleister'} beauftragen und ${euro(Math.round(x.plannedCents * 1.19))} brutto zahlen?`)}>
                {x.program === 'BERATUNG' ? 'Berater beauftragen' : 'Maßnahme umsetzen'}
              </button>
            </>
          )}
          {x.status === 'IMPLEMENTED' && (
            <>
              <p>Umgesetzt am {g.dayLabel(x.implementedGameDay ?? g.state.gameDay)}. Verwendungsnachweis bis {g.dayLabel(x.deadlineGameDay ?? g.state.gameDay)} einreichen – sonst verfällt der Zuschuss.</p>
              <button className="btn btn--primary" disabled={busy} onClick={() => void run(`/grants/${x.id}/proof`)}>
                Verwendungsnachweis einreichen
              </button>
            </>
          )}
          {x.status === 'PROOF_SUBMITTED' && <p>Nachweis wird geprüft, Auszahlung bis {g.dayLabel(x.decisionGameDay ?? g.state.gameDay)}.</p>}
        </Card>
      ))}

      <div className="grid3">
        <Card title={GRANT_PROGRAMS.GRUENDUNGSZUSCHUSS.label}>
          <p className="small text-2">{GRANT_PROGRAMS.GRUENDUNGSZUSCHUSS.giver}</p>
          <p>{GRANT_PROGRAMS.GRUENDUNGSZUSCHUSS.summary}</p>
          <ul className="small">{GRANT_PROGRAMS.GRUENDUNGSZUSCHUSS.rules.map((r) => <li key={r}>{r}</li>)}</ul>
          {gzOpen && !openOf('GRUENDUNGSZUSCHUSS') ? (
            <>
              <Field label="Businessplan: Monatsgewinn ab Monat 6" hint={`Muss Ihren Lebensunterhalt (${euro(g.state.monthlyLivingCostCents)}) decken.`}>
                <EuroInput cents={gzPlan} onChange={setGzPlan} step={100} min={-100000} />
              </Field>
              <button className="btn btn--primary" disabled={busy} onClick={() => void run('/grants', { program: 'GRUENDUNGSZUSCHUSS', planProfitCents: gzPlan })}>
                Beantragen ({euro(GRUENDUNGSZUSCHUSS.months * (GRUENDUNGSZUSCHUSS.monthlyCents + GRUENDUNGSZUSCHUSS.socialCents))})
              </button>
            </>
          ) : (
            <p className="small text-2">{gzUsed ? 'Bereits beantragt.' : f.gzEligibleUntil == null ? 'Erst nach Aufnahme der Geschäftstätigkeit.' : `Antragsfrist ${g.state.gameDay > f.gzEligibleUntil ? 'abgelaufen' : `bis ${g.dayLabel(f.gzEligibleUntil)}`}.`}</p>
          )}
        </Card>
        <Card title={GRANT_PROGRAMS.DIGITALBONUS.label}>
          <p className="small text-2">{GRANT_PROGRAMS.DIGITALBONUS.giver}</p>
          <p>{GRANT_PROGRAMS.DIGITALBONUS.summary}</p>
          <ul className="small">{GRANT_PROGRAMS.DIGITALBONUS.rules.map((r) => <li key={r}>{r}</li>)}</ul>
          {!openOf('DIGITALBONUS') && (
            <>
              <Field label="Maßnahme" hint={m.effect}>
                <select
                  value={measure}
                  onChange={(e) => {
                    setMeasure(e.target.value);
                    setPlanned(DIGITAL_MEASURES[e.target.value].minCents * 2);
                  }}
                >
                  {Object.entries(DIGITAL_MEASURES).map(([key, v]) => (
                    <option key={key} value={key}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Kosten laut Angebot (netto)" hint={`${euro(m.minCents)}–${euro(m.maxCents)} · Zuschuss ${euro(Math.min(DIGITAL_MAX_GRANT_CENTS, Math.round((planned * DIGITAL_RATE_BP) / 10000)))}`}>
                <EuroInput cents={planned} onChange={setPlanned} step={100} />
              </Field>
              <button className="btn btn--primary" disabled={busy} onClick={() => void run('/grants', { program: 'DIGITALBONUS', measure, plannedCents: planned })}>
                Beantragen
              </button>
            </>
          )}
        </Card>
        <Card title={GRANT_PROGRAMS.BERATUNG.label}>
          <p className="small text-2">{GRANT_PROGRAMS.BERATUNG.giver}</p>
          <p>{GRANT_PROGRAMS.BERATUNG.summary}</p>
          <ul className="small">{GRANT_PROGRAMS.BERATUNG.rules.map((r) => <li key={r}>{r}</li>)}</ul>
          <p className="small">
            Beraterhonorar {euro(CONSULTING.netCents)} netto, Zuschuss {euro(Math.round((Math.min(CONSULTING.netCents, CONSULTING.maxEligibleCents) * CONSULTING.rateBp) / 10000))}.
          </p>
          {!openOf('BERATUNG') && (
            <button className="btn btn--primary" disabled={busy} onClick={() => void run('/grants', { program: 'BERATUNG' })}>
              Beantragen
            </button>
          )}
        </Card>
      </div>

      {f.grants.some((x) => ['REJECTED', 'PAID', 'COMPLETED', 'REVOKED'].includes(x.status)) && (
        <Card title="Abgeschlossene Förderungen">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Antrag</th>
                  <th>Programm</th>
                  <th className="right">Zuschuss</th>
                  <th className="right">Ausgezahlt</th>
                  <th>Status</th>
                  <th>Hinweis</th>
                </tr>
              </thead>
              <tbody>
                {f.grants
                  .filter((x) => ['REJECTED', 'PAID', 'COMPLETED', 'REVOKED'].includes(x.status))
                  .map((x) => (
                    <tr key={x.id}>
                      <td>{g.dayLabel(x.appliedGameDay)}</td>
                      <td>{GRANT_PROGRAMS[x.program].label}</td>
                      <td className="right">{euro(x.grantCents)}</td>
                      <td className="right">
                        {euro(x.paidCents)}
                        {x.reclaimedCents > 0 && <div className="neg small">zurückgefordert {euro(x.reclaimedCents)}</div>}
                      </td>
                      <td>
                        <StatusPill tone={G_STATUS[x.status].tone}>{G_STATUS[x.status].label}</StatusPill>
                      </td>
                      <td className="small">{x.note}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}

// ---------------------------------------------------------------- Insolvenz
function InsolvencyTab({ f, busy, run }: TabProps) {
  const g = useGame();
  const [contribution, setContribution] = useState(0);
  const ins = f.insolvency;
  const active = ins && ['PRELIMINARY', 'OPENED', 'PLAN_VOTE'].includes(ins.status) ? ins : null;
  const corp = f.legalForm === 'UG' || f.legalForm === 'GMBH';
  const totalDebts = f.debts.reduce((s, d) => s + d.cents, 0);
  const planQuota = active && active.debtsCents > 0 ? Math.max(0, Math.min(1, (Math.max(0, f.businessBalanceCents) + contribution - active.costsCents) / active.debtsCents)) : 0;

  return (
    <>
      <Card title="Liquiditätsstatus">
        <div className="kpis">
          <Kpi label="Verfügbare Mittel" value={<Money cents={f.liquidity.liquidCents} />} />
          <Kpi label="Fällige Verbindlichkeiten" value={<Money cents={f.liquidity.dueCents} />} tone={f.liquidity.dueCents > f.liquidity.liquidCents ? 'warn' : undefined} sub="überfällig + Überziehung über 5.000 €" />
          <Kpi label="Deckungslücke" value={pct(f.liquidity.gapShareBp)} tone={f.liquidity.illiquid ? 'danger' : f.liquidity.gapShareBp > 0 ? 'warn' : 'ok'} sub={f.liquidity.illiquid ? 'zahlungsunfähig (ab 10 %)' : 'zahlungsfähig'} />
          <Kpi label="Verbindlichkeiten gesamt" value={<Money cents={totalDebts} />} />
        </div>
        <p className="small text-2">
          Zahlungsunfähig ist, wer mindestens 10 % seiner fälligen Verbindlichkeiten nicht innerhalb von drei Wochen begleichen kann (§ 17 InsO).{' '}
          {corp ? 'Für UG und GmbH gilt dann eine Antragspflicht binnen drei Wochen (§ 15a InsO) – sonst haften Sie persönlich und machen sich strafbar.' : 'Als Einzelkaufmann haften Sie mit Ihrem Privatvermögen; Gläubiger können Insolvenzantrag stellen.'}
        </p>
        {f.debts.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Verbindlichkeit</th>
                  <th className="right">Betrag</th>
                  <th>Fällig</th>
                </tr>
              </thead>
              <tbody>
                {f.debts.map((d, i) => (
                  <tr key={i}>
                    <td>{d.label}</td>
                    <td className="right">{euro(d.cents)}</td>
                    <td>{d.overdue ? <StatusPill tone="danger">überfällig</StatusPill> : <StatusPill tone="off">noch nicht</StatusPill>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {active && (
        <Card title={`Insolvenzverfahren – ${active.administrator}`}>
          <dl className="kv">
            <dt>Antrag</dt>
            <dd>
              {g.dayLabel(active.filedGameDay)} ({active.filedBy === 'PLAYER' ? 'Eigenantrag' : 'Gläubigerantrag'})
              {active.delayedDays > 0 && <span className="neg"> · {active.delayedDays} Tage nach Fristablauf (Insolvenzverschleppung)</span>}
            </dd>
            {active.status === 'PRELIMINARY' && (
              <>
                <dt>Gutachten</dt>
                <dd>bis {g.dayLabel(active.reportGameDay)} – der Betrieb läuft unter Aufsicht weiter, Vollstreckungen sind gestoppt.</dd>
              </>
            )}
            {active.status !== 'PRELIMINARY' && (
              <>
                <dt>Forderungen</dt>
                <dd>{euro(active.debtsCents)}</dd>
                <dt>Masse</dt>
                <dd>{euro(active.massCents)}</dd>
                <dt>Verfahrenskosten</dt>
                <dd>{euro(active.costsCents)}</dd>
                <dt>Quote bei Zerschlagung</dt>
                <dd>{pct(active.quotaBp)}</dd>
              </>
            )}
          </dl>
          {active.status === 'OPENED' && (
            <>
              <h4>Insolvenzplan vorlegen (Sanierung)</h4>
              <p className="small">
                Mit einem Beitrag aus Ihrem Privatvermögen erhalten die Gläubiger mehr als bei der Zerschlagung. Stimmen sie zu, werden die übrigen Schulden erlassen und {g.state.company?.name} arbeitet weiter. Frist: {g.dayLabel(active.planDeadlineGameDay ?? g.state.gameDay)}.
              </p>
              <div className="inline-field">
                <EuroInput cents={contribution} onChange={setContribution} step={1000} />
                <span className="small">
                  Planquote ca. <strong>{(planQuota * 100).toLocaleString('de-DE', { maximumFractionDigits: 1 })} %</strong> (Zerschlagung {pct(active.quotaBp)})
                </span>
              </div>
              <div className="row block">
                <button className="btn btn--primary" disabled={busy || contribution > f.privateBalanceCents} onClick={() => void run('/insolvency/plan', { contributionCents: contribution }, `Insolvenzplan mit ${euro(contribution)} Eigenbeitrag vorlegen?`)}>
                  Plan vorlegen
                </button>
                <button className="btn btn--danger" disabled={busy} onClick={() => void run('/insolvency/liquidate', undefined, 'Der Abwicklung zustimmen? Das Unternehmen wird aufgelöst.')}>
                  Abwicklung zustimmen
                </button>
              </div>
            </>
          )}
          {active.status === 'PLAN_VOTE' && (
            <p>
              Planquote {pct(active.planQuotaBp)} mit {euro(active.planContributionCents)} Eigenbeitrag. Die Gläubigerversammlung stimmt am {g.dayLabel(active.voteGameDay ?? g.state.gameDay)} ab.
            </p>
          )}
        </Card>
      )}

      {!active && ins && (
        <Alert kind="info">
          Letztes Insolvenzverfahren: {ins.status === 'CLOSED_PLAN' ? 'durch Insolvenzplan beendet' : ins.status === 'LIQUIDATED' ? 'Abwicklung' : 'mangels Masse abgewiesen'} am {g.dayLabel(ins.closedGameDay ?? ins.filedGameDay)}.
        </Alert>
      )}

      {!active && (
        <Card title="Insolvenzantrag stellen">
          <p>
            Beim Insolvenzgericht beantragen Sie die Eröffnung des Verfahrens. Eine vorläufige Insolvenzverwaltung sichert das Vermögen, Vollstreckungen werden gestoppt, Löhne zahlt bis zu drei Monate die Agentur für Arbeit (Insolvenzgeld). Nach dem Gutachten entscheidet das Gericht: Abweisung mangels Masse (Kosten ca.{' '}
            {euro(insolvencyCosts(f.liquidity.liquidCents))}) oder Eröffnung – mit Sanierung per Insolvenzplan oder Abwicklung.
          </p>
          <button className="btn btn--danger" disabled={busy || (!f.liquidity.illiquid && totalDebts <= Math.max(0, f.businessBalanceCents))} onClick={() => void run('/insolvency', undefined, 'Insolvenzantrag beim Amtsgericht stellen? Banken kündigen sofort alle Kredite.')}>
            Insolvenzantrag stellen
          </button>
          {!f.liquidity.illiquid && totalDebts <= Math.max(0, f.businessBalanceCents) && <p className="small text-2">Ihr Unternehmen ist zahlungsfähig – ein Antrag wäre unzulässig.</p>}
        </Card>
      )}
    </>
  );
}

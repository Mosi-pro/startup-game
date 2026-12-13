import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ADVISORS,
  ADVISOR_PACKAGES,
  CYCLE_LABEL,
  DEDUCTIBLES,
  EVENT_DEFS,
  INSURANCES,
  advisorFeeCents,
  cycleFactor,
  cyclePhase,
  gameDayToDate,
  insurancePremiumCents,
  seasonFactor,
  type AdvisorPackage,
  type BusinessEventDto,
  type InsuranceKind,
  type RiskDto,
} from '@startup-sim/shared';
import { api } from '../../api/client';
import { useAsync } from '../../state/useAsync';
import { useGame } from '../GameContext';
import { EuroInput, Kpi, Money, PageHeader, StatusPill, euro } from '../widgets';
import { Alert, Card, Field, Spinner } from '../../components/ui';

const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const pctDiff = (f: number) => `${f >= 1 ? '+' : '−'}${Math.abs(Math.round((f - 1) * 100))} %`;

type Run = (path: string, body?: unknown, confirm?: string) => Promise<boolean>;

export function Risks() {
  const g = useGame();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'ereignisse';
  const data = useAsync(() => api<RiskDto>('GET', `/worlds/${g.worldId}/game/risk`), [g.worldId, g.dayTick]);
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const r = data.data;

  const run: Run = async (path, body, confirm) => {
    if (confirm && !window.confirm(confirm)) return false;
    setBusy(true);
    setMsg(null);
    try {
      const res = await api<{ message: string }>('POST', `/worlds/${g.worldId}/game/risk${path}`, body);
      setMsg({ kind: 'success', text: res.message });
      await Promise.all([data.reload(), g.reload()]);
      return true;
    } catch (e) {
      setMsg({ kind: 'error', text: (e as Error).message });
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (!r) return <div className="gpage">{data.error ? <Alert>{data.error}</Alert> : <Spinner />}</div>;
  const open = r.events.filter((e) => e.status === 'OPEN');
  const month = gameDayToDate(g.state.gameStartDate, g.state.gameDay).getUTCMonth() + 1;
  const industry = r.profile.industryId;
  const season = seasonFactor(industry, month);
  const cycle = cycleFactor(g.worldId, industry, g.state.gameDay);
  const monthly = r.insurances.filter((i) => i.status === 'ACTIVE').reduce((s, i) => s + i.premiumCents, 0);
  return (
    <div className="gpage">
      <PageHeader title="Risiken & Versicherungen" subtitle="Unvorhergesehenes passiert: Wasserschäden, Hackerangriffe, Prüfungen, Pleiten von Kunden und Lieferanten. Entscheiden Sie – und sichern Sie sich ab." />
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      {open.length > 0 && <Alert>{open.length === 1 ? 'Ein Ereignis wartet' : `${open.length} Ereignisse warten`} auf Ihre Entscheidung. Ohne Entscheidung bis zur Frist gilt die Standardreaktion.</Alert>}
      {r.disruptionUntilDay != null && <Alert kind="info">Betrieb eingeschränkt: {Math.round(r.disruptionBp / 100)} % weniger Kapazität bis {g.dayLabel(r.disruptionUntilDay)}.</Alert>}
      <div className="kpis">
        <Kpi label="Konjunktur" value={CYCLE_LABEL[cyclePhase(g.worldId, g.state.gameDay)]} sub={`Wirkung auf Ihre Branche: ${pctDiff(cycle)}`} tone={cycle < 0.97 ? 'warn' : cycle > 1.03 ? 'ok' : undefined} />
        <Kpi label={`Saison (${MONTHS[month - 1]})`} value={pctDiff(season)} sub="Nachfrage ggü. Jahresdurchschnitt" tone={season < 0.9 ? 'warn' : season > 1.1 ? 'ok' : undefined} />
        <Kpi label="Versicherungen / Monat" value={<Money cents={monthly} />} sub={`${r.insurances.filter((i) => i.status === 'ACTIVE').length} aktive Verträge`} />
        <Kpi label="Steuerberater" value={r.advisor ? ADVISORS.find((a) => a.key === r.advisor!.key)?.name.split(' ')[0] ?? '–' : 'keiner'} sub={r.advisor ? `${ADVISOR_PACKAGES[r.advisor.package].label}, ${euro(r.advisor.feeCents)} netto/Monat` : 'Sie machen alles selbst'} />
      </div>
      <SeasonStrip industry={industry} month={month} />
      <div className="tabs">
        {[
          ['ereignisse', `Ereignisse${open.length ? ` (${open.length})` : ''}`],
          ['versicherungen', 'Versicherungen'],
          ['steuerberater', 'Steuerberater'],
        ].map(([k, label]) => (
          <button key={k} className={`tab ${tab === k ? 'tab--active' : ''}`} onClick={() => setParams({ tab: k })}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'ereignisse' && <EventsTab r={r} busy={busy} run={run} />}
      {tab === 'versicherungen' && <InsuranceTab r={r} busy={busy} run={run} />}
      {tab === 'steuerberater' && <AdvisorTab r={r} busy={busy} run={run} />}
    </div>
  );
}

function SeasonStrip({ industry, month }: { industry: string; month: number }) {
  const vals = MONTHS.map((_, i) => seasonFactor(industry, i + 1));
  const max = Math.max(...vals);
  return (
    <Card title="Saisonverlauf Ihrer Branche">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12, 1fr)', gap: 6, alignItems: 'end', height: 90 }}>
        {vals.map((v, i) => (
          <div key={i} title={`${MONTHS[i]}: ${pctDiff(v)}`} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, height: '100%', justifyContent: 'flex-end' }}>
            <div style={{ width: '100%', height: `${Math.max(8, (v / max) * 100)}%`, borderRadius: 4, background: i + 1 === month ? 'var(--accent, #2f6fed)' : 'var(--line, #cfd6e4)' }} />
            <small className={i + 1 === month ? 'strong' : 'muted'}>{MONTHS[i]}</small>
          </div>
        ))}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- Ereignisse
function EventsTab({ r, busy, run }: { r: RiskDto; busy: boolean; run: Run }) {
  const g = useGame();
  const open = r.events.filter((e) => e.status === 'OPEN');
  const past = r.events.filter((e) => e.status !== 'OPEN');
  return (
    <>
      {open.length === 0 && <Card title="Keine offenen Ereignisse"><p className="muted">Zurzeit ist nichts zu entscheiden. Ereignisse kommen per Brief und erscheinen hier.</p></Card>}
      {open.map((e) => (
        <OpenEvent key={e.id} e={e} busy={busy} run={run} />
      ))}
      {past.length > 0 && (
        <Card title="Verlauf">
          <table className="table">
            <thead>
              <tr>
                <th>Datum</th>
                <th>Ereignis</th>
                <th>Entscheidung</th>
                <th className="num">Kosten</th>
                <th className="num">Erstattung</th>
                <th>Ergebnis</th>
              </tr>
            </thead>
            <tbody>
              {past.map((e) => {
                const def = EVENT_DEFS[e.kind];
                return (
                  <tr key={e.id}>
                    <td>{g.dayLabel(e.createdGameDay)}</td>
                    <td>{def.title}</td>
                    <td>{def.options.find((o) => o.key === e.choice)?.label ?? '–'}</td>
                    <td className="num">{e.costCents ? euro(e.costCents) : '–'}</td>
                    <td className="num">{e.claimPayoutCents ? euro(e.claimPayoutCents) : '–'}</td>
                    <td style={{ maxWidth: 420 }}>
                      {e.status === 'DECIDED' && <StatusPill tone="info">läuft bis {g.dayLabel(e.followUpGameDay)}</StatusPill>} <small>{e.outcome}</small>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}

function OpenEvent({ e, busy, run }: { e: BusinessEventDto; busy: boolean; run: Run }) {
  const g = useGame();
  const def = EVENT_DEFS[e.kind];
  const [choice, setChoice] = useState<string>('');
  const days = e.deadlineGameDay - g.state.gameDay;
  return (
    <Card title={def.title} actions={<StatusPill tone={days <= 1 ? 'danger' : 'warn'}>Frist: {g.dayLabel(e.deadlineGameDay)}</StatusPill>}>
      <p>{e.text}</p>
      <p className="muted">
        Absender: {def.sender}
        {def.insurance && ` · zuständige Versicherung: ${INSURANCES[def.insurance].label}`} · ohne Entscheidung: „{def.options.find((o) => o.key === def.defaultOption)?.label}“
      </p>
      <div className="opt-list">
        {def.options
          .filter((o) => e.options.includes(o.key))
          .map((o) => (
            <label key={o.key} className={`opt ${choice === o.key ? 'is-active' : ''}`}>
              <input type="radio" name={`ev-${e.id}`} checked={choice === o.key} onChange={() => setChoice(o.key)} />
              <div>
                <strong>{o.label}</strong>
                <div className="muted">{o.hint}</div>
              </div>
            </label>
          ))}
      </div>
      <div className="row">
        <button className="btn btn--primary" disabled={busy || !choice} onClick={() => void run(`/events/${e.id}/decide`, { option: choice })}>
          Entscheiden
        </button>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- Versicherungen
function InsuranceTab({ r, busy, run }: { r: RiskDto; busy: boolean; run: Run }) {
  const g = useGame();
  return (
    <>
      <Card title="Ihre Verträge">
        {r.insurances.length === 0 ? (
          <p className="muted">Noch keine Verträge. Die Betriebshaftpflicht wird mit dem ersten Geschäftsmonat automatisch abgeschlossen.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Versicherung</th>
                <th>Status</th>
                <th className="num">Selbstbehalt</th>
                <th className="num">Summe</th>
                <th className="num">Beitrag / Monat</th>
                <th className="num">Schäden</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {r.insurances.map((i) => (
                <tr key={i.id}>
                  <td>{INSURANCES[i.kind].label}</td>
                  <td>{i.status === 'ACTIVE' ? <StatusPill tone="ok">aktiv seit {g.dayLabel(i.startedGameDay)}</StatusPill> : <StatusPill tone="off">gekündigt{i.endGameDay != null ? `, Schutz bis ${g.dayLabel(i.endGameDay - 1)}` : ''}</StatusPill>}</td>
                  <td className="num">{euro(i.deductibleCents)}</td>
                  <td className="num">{i.sumInsuredCents ? euro(i.sumInsuredCents) : '–'}</td>
                  <td className="num">{euro(i.premiumCents)}</td>
                  <td className="num">{i.claims}</td>
                  <td>
                    {i.status === 'ACTIVE' && (
                      <button className="btn btn--ghost btn--sm" disabled={busy} onClick={() => void run(`/insurances/${i.id}/cancel`, undefined, `${INSURANCES[i.kind].label} zum Monatsende kündigen?`)}>
                        Kündigen
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="muted">Beiträge inkl. 19 % Versicherungsteuer (keine Vorsteuer). Jeder regulierte Schaden verteuert den Vertrag um 15 %. Zwei nicht gezahlte Beiträge führen zur Kündigung durch den Versicherer.</p>
      </Card>
      <div className="grid2">
        {(Object.keys(INSURANCES) as InsuranceKind[]).map((k) => (
          <InsuranceOffer key={`${k}-${r.insurances.find((i) => i.kind === k && i.status === 'ACTIVE')?.id ?? 'neu'}`} kind={k} r={r} busy={busy} run={run} />
        ))}
      </div>
    </>
  );
}

function InsuranceOffer({ kind, r, busy, run }: { kind: InsuranceKind; r: RiskDto; busy: boolean; run: Run }) {
  const info = INSURANCES[kind];
  const current = r.insurances.find((i) => i.kind === kind && i.status === 'ACTIVE');
  const [ded, setDed] = useState<number>(current?.deductibleCents ?? 25_000);
  const [sum, setSum] = useState<number>(current?.sumInsuredCents || r.contentsValueCents);
  const effSum = kind === 'INHALT' ? Math.max(500_000, sum) : 0;
  const premium = insurancePremiumCents(kind, r.profile, ded, effSum, current?.claims ?? 0);
  const under = kind === 'INHALT' && effSum < r.contentsValueCents;
  return (
    <Card title={info.label} actions={current ? <StatusPill tone="ok">abgeschlossen</StatusPill> : undefined}>
      <p>{info.covers}</p>
      <p className="muted">Nicht versichert: {info.excludes}</p>
      <Field label="Selbstbehalt je Schaden">
        <select value={ded} onChange={(e) => setDed(Number(e.target.value))}>
          {DEDUCTIBLES.map((d) => (
            <option key={d} value={d}>
              {d === 0 ? 'ohne' : euro(d)}
            </option>
          ))}
        </select>
      </Field>
      {kind === 'INHALT' && (
        <>
          <Field label={`Versicherungssumme (Wert Einrichtung & Waren ca. ${euro(r.contentsValueCents)})`}>
            <EuroInput cents={sum} onChange={setSum} min={500_000} step={100_000} />
          </Field>
          {under && <Alert>Unterversicherung: Im Schadenfall wird nur {Math.round((effSum / r.contentsValueCents) * 100)} % des Schadens erstattet.</Alert>}
        </>
      )}
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span>
          Beitrag: <strong>{euro(premium)}</strong> / Monat
          {kind === 'RECHTSSCHUTZ' && !current && <small className="muted"> · 3 Monate Wartezeit</small>}
        </span>
        <button className="btn btn--primary" disabled={busy || (!!current && current.deductibleCents === ded && (kind !== 'INHALT' || current.sumInsuredCents === effSum))} onClick={() => void run('/insurances', { kind, deductibleCents: ded, ...(kind === 'INHALT' ? { sumInsuredCents: effSum } : {}) })}>
          {current ? 'Vertrag anpassen' : 'Abschließen'}
        </button>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- Steuerberater
function AdvisorTab({ r, busy, run }: { r: RiskDto; busy: boolean; run: Run }) {
  const g = useGame();
  const [pkg, setPkg] = useState<AdvisorPackage>(r.advisor?.package ?? 'LAUFEND');
  const current = r.advisor;
  return (
    <>
      {current && (
        <Card title={`Ihr Mandat: ${ADVISORS.find((a) => a.key === current.key)?.name}`} actions={current.endDay != null ? <StatusPill tone="off">endet {g.dayLabel(current.endDay - 1)}</StatusPill> : <StatusPill tone="ok">aktiv</StatusPill>}>
          <dl className="kv">
            <dt>Umfang</dt>
            <dd>{ADVISOR_PACKAGES[current.package].label}</dd>
            <dt>Seit</dt>
            <dd>{g.dayLabel(current.sinceDay)}</dd>
            <dt>Honorar</dt>
            <dd>{euro(current.feeCents)} netto / Monat (zzgl. USt)</dd>
          </dl>
          {current.endDay == null && (
            <button className="btn btn--ghost" disabled={busy} onClick={() => void run('/advisor/end', undefined, 'Mandat zum Quartalsende kündigen?')}>
              Zum Quartalsende kündigen
            </button>
          )}
        </Card>
      )}
      <Card title="Leistungsumfang">
        <div className="opt-list">
          {(Object.keys(ADVISOR_PACKAGES) as AdvisorPackage[]).map((k) => (
            <label key={k} className={`opt ${pkg === k ? 'is-active' : ''}`}>
              <input type="radio" name="pkg" checked={pkg === k} onChange={() => setPkg(k)} />
              <div>
                <strong>{ADVISOR_PACKAGES[k].label}</strong>
                <div className="muted">{ADVISOR_PACKAGES[k].includes.join(' · ')}</div>
              </div>
            </label>
          ))}
        </div>
        <p className="muted">Der Steuerberater übermittelt fällige Erklärungen automatisch. Eine gründlichere Kanzlei findet bei Betriebsprüfungen weniger Angriffsfläche.</p>
      </Card>
      <div className="grid2">
        {ADVISORS.map((a) => {
          const fee = advisorFeeCents(pkg, a.key, r.avgMonthlyRevenueCents, r.profile.employees);
          const active = current?.key === a.key && current.package === pkg && current.endDay == null;
          return (
            <Card key={a.key} title={a.name} actions={active ? <StatusPill tone="ok">beauftragt</StatusPill> : undefined}>
              <p>{a.note}</p>
              <p className="muted">Gründlichkeit: {'★'.repeat(Math.round(a.quality * 5))}{'☆'.repeat(5 - Math.round(a.quality * 5))}</p>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span>
                  ca. <strong>{euro(fee)}</strong> netto / Monat
                </span>
                <button className="btn btn--primary" disabled={busy || active} onClick={() => void run('/advisor', { advisorKey: a.key, package: pkg })}>
                  {current && current.key !== a.key ? 'Wechseln' : current ? 'Umfang ändern' : 'Beauftragen'}
                </button>
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}

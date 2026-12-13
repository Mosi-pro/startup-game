import { useState } from 'react';
import { PROJECT_TYPES, referenceCostCents, scopeUnitLabel, type BuildDto, type ProjectDto, type ProjectType, type QuoteDto } from '@startup-sim/shared';
import { api } from '../../api/client';
import { useAsync } from '../../state/useAsync';
import { useGame } from '../GameContext';
import { Kpi, Modal, Money, PageHeader, StatusPill, euro } from '../widgets';
import { Alert, Card, Field, Spinner } from '../../components/ui';

const P_STATUS: Record<ProjectDto['status'], { label: string; tone: 'ok' | 'warn' | 'danger' | 'info' | 'off' }> = {
  QUOTING: { label: 'Angebote einholen', tone: 'warn' },
  PERMIT: { label: 'Baugenehmigung', tone: 'info' },
  BUILDING: { label: 'Im Bau', tone: 'info' },
  ACCEPTANCE: { label: 'Abnahme fällig', tone: 'warn' },
  DEFECTS: { label: 'Mängelbeseitigung', tone: 'warn' },
  DONE: { label: 'Fertig', tone: 'ok' },
  CANCELLED: { label: 'Abgebrochen', tone: 'off' },
};
const CONDITION: Record<string, string> = { RENOVIERUNGSBEDUERFTIG: 'renovierungsbedürftig', GEPFLEGT: 'gepflegt', NEUWERTIG: 'neuwertig' };
const STANDARD = ['einfach', 'Standard', 'hochwertig'];
const bp = (v: number) => `${v >= 0 ? '+' : ''}${(v / 100).toLocaleString('de-DE', { maximumFractionDigits: 1 })} %`;

export function Build() {
  const g = useGame();
  const c = g.state.company!;
  const data = useAsync(() => api<BuildDto>('GET', `/worlds/${g.worldId}/game/build`), [g.worldId, g.dayTick]);
  const [msg, setMsg] = useState<{ kind: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const b = data.data;

  const run = async (path: string, body?: unknown, confirm?: string) => {
    if (confirm && !window.confirm(confirm)) return false;
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ message: string }>('POST', `/worlds/${g.worldId}/game/build${path}`, body);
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

  if (!b) return <div className="gpage">{data.error ? <Alert>{data.error}</Alert> : <Spinner />}</div>;
  const active = b.projects.filter((p) => !['DONE', 'CANCELLED'].includes(p.status));
  const past = b.projects.filter((p) => ['DONE', 'CANCELLED'].includes(p.status));
  const home = b.premises.kind === 'HOMEOFFICE';

  return (
    <div className="gpage">
      <PageHeader
        title="Standort & Bau"
        subtitle="Miete passende Räume, hole Angebote von Handwerksbetrieben ein und vergib Renovierung, Umbau, Erweiterungsbau oder neue Ausstattung. Vergleiche Preis, Bewertungen und Bedingungen – der billigste ist nicht immer der beste."
        actions={
          <button className="btn btn--primary" disabled={busy} onClick={() => setCreating(true)}>
            Angebote einholen
          </button>
        }
      />
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      <div className="kpis">
        <Kpi label="Standort" value={b.premises.label} sub={home ? 'kostenlos, aber begrenzt' : `${b.premises.name ?? ''} · ${b.premises.sqm} m²`} />
        <Kpi label="Miete / Monat" value={<Money cents={b.premises.rentCents} />} sub={home ? '–' : b.premises.withVat ? 'zzgl. 19 % USt (Vorsteuer abziehbar)' : 'umsatzsteuerfrei'} />
        <Kpi label="Arbeitsplätze" value={b.premises.workplaces} sub={b.workplacesBonus ? `davon ${b.workplacesBonus} durch Umbau` : 'Gründer zählt mit'} />
        <Kpi label="Lage & Ausbau" value={bp(b.premises.locationBp)} sub={`Kapazität ${bp(b.capacityBonusBp)} durch Bau/Ausstattung`} />
      </div>
      {home && <Alert kind="info">Du arbeitest noch von zu Hause. Für deine Branche passt eine {b.fittingLabel}. Mit eigenen Räumen kommen mehr Kunden, und du hast Platz für ein Team.</Alert>}

      {active.length > 0 && (
        <Card title="Laufende Projekte">
          {active.map((p) => (
            <ProjectCard key={p.id} p={p} busy={busy} run={run} />
          ))}
        </Card>
      )}

      <Card title={`Gewerbeflächen in ${c.cityName}`} actions={<span className="small text-2">Angebote wechseln monatlich</span>}>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Objekt</th>
                <th className="num">Fläche</th>
                <th className="num">Kaltmiete</th>
                <th className="num">Nebenkosten</th>
                <th className="num">Kaution</th>
                <th className="num">Makler</th>
                <th>Zustand</th>
                <th className="num">Lage</th>
                <th className="num">Plätze</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {b.listings.map((l) => (
                <tr key={l.id}>
                  <td>
                    <strong>{l.title}</strong>
                    <div className="small text-2">
                      {l.district}
                      {l.withVat && ' · zzgl. USt'}
                    </div>
                  </td>
                  <td className="num">{l.sqm} m²</td>
                  <td className="num">
                    <Money cents={l.coldRentCents} />
                  </td>
                  <td className="num">
                    <Money cents={l.serviceChargeCents} />
                  </td>
                  <td className="num">
                    <Money cents={l.depositCents} />
                  </td>
                  <td className="num">{l.brokerNetCents ? <Money cents={l.brokerNetCents} /> : <span className="text-2">frei</span>}</td>
                  <td>{CONDITION[l.condition]}</td>
                  <td className={`num ${l.locationBp >= 0 ? 'pos' : 'neg'}`}>{bp(l.locationBp)}</td>
                  <td className="num">{l.workplaces}</td>
                  <td>
                    <button
                      className="btn btn--sm"
                      disabled={busy || b.premises.name === l.title}
                      onClick={() =>
                        void run(
                          '/rent',
                          { listingId: l.id },
                          `„${l.title}“ mieten?\n\nSofort fällig: Kaution ${euro(l.depositCents)}${l.brokerNetCents ? `, Makler ${euro(l.brokerNetCents)} netto` : ''}, erste Monatsmiete und Umzug.${home ? '' : '\nDer bisherige Mietvertrag wird gekündigt (zwei Monatsmieten Ablöse, Kaution kommt zurück).'}`,
                        )
                      }
                    >
                      Mieten
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!home && (
          <div className="row end">
            <button className="btn btn--ghost btn--sm" disabled={busy} onClick={() => void run('/leave', undefined, 'Mietvertrag kündigen und zurück ins Homeoffice? Es fallen zwei Monatsmieten Ablöse an; die Kaution wird erstattet. Mitarbeiter ohne Arbeitsplatz arbeiten deutlich langsamer.')}>
              Mietvertrag kündigen
            </button>
          </div>
        )}
      </Card>

      {past.length > 0 && (
        <Card title="Abgeschlossene Projekte">
          <ul className="plain">
            {past.map((p) => (
              <li key={p.id} className="row between">
                <span>
                  {p.title} <StatusPill tone={P_STATUS[p.status].tone}>{P_STATUS[p.status].label}</StatusPill>
                </span>
                <span className="small text-2">
                  {p.status === 'DONE' ? `${euro(p.contractNetCents)} netto · ${p.effectText}` : p.log[p.log.length - 1]?.text}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {creating && (
        <CreateModal
          b={b}
          industryId={c.industryId}
          busy={busy}
          onClose={() => setCreating(false)}
          onSubmit={async (body) => {
            if (await run('/projects', body)) setCreating(false);
          }}
        />
      )}
    </div>
  );
}

function ProjectCard({ p, busy, run }: { p: ProjectDto; busy: boolean; run: (path: string, body?: unknown, confirm?: string) => Promise<boolean> }) {
  const g = useGame();
  const received = p.quotes.filter((q) => q.status === 'RECEIVED' || q.status === 'ACCEPTED');
  const pending = p.quotes.filter((q) => q.status === 'PENDING');
  const declined = p.quotes.filter((q) => q.declined);
  return (
    <div className="project">
      <div className="row between">
        <div>
          <h4>{p.title}</h4>
          <div className="small text-2">
            {p.typeLabel} · {p.size} {scopeUnitLabel(p.type as ProjectType)} · Ausführung {STANDARD[p.standard]} · Richtwert {euro(p.referenceCostCents)} netto
          </div>
          <div className="small">{p.effectText}</div>
        </div>
        <StatusPill tone={P_STATUS[p.status].tone}>{P_STATUS[p.status].label}</StatusPill>
      </div>

      {p.status === 'QUOTING' && (
        <>
          {received.length === 0 && <p className="small text-2">Warte auf Angebote … {pending.length} Betrieb(e) kalkulieren noch.</p>}
          {received.length > 0 && (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Betrieb</th>
                    <th className="num">Preis netto</th>
                    <th className="num">Bauzeit</th>
                    <th>Zahlungsplan</th>
                    <th>Gewährl.</th>
                    <th>Gültig bis</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {received.map((q) => (
                    <QuoteRow key={q.id} q={q} p={p} busy={busy} run={run} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {pending.length > 0 && received.length > 0 && <p className="small text-2">{pending.length} weitere(s) Angebot(e) unterwegs.</p>}
          {declined.length > 0 && (
            <p className="small text-2">
              Abgesagt: {declined.map((q) => `${q.contractorName} (${q.declineReason ?? 'keine Kapazität'})`).join(', ')}
            </p>
          )}
          <button className="btn btn--ghost btn--sm" disabled={busy} onClick={() => void run(`/projects/${p.id}/cancel`)}>
            Ausschreibung zurückziehen
          </button>
        </>
      )}

      {p.status === 'PERMIT' && <p className="small">Der Bauantrag liegt beim Bauamt. Sieh unter „Behörden“ nach, ob Unterlagen nachgereicht werden müssen.</p>}

      {(p.status === 'BUILDING' || p.status === 'DEFECTS') && (
        <>
          <div className="meter meter--big">
            <span style={{ width: `${p.progressPct}%` }} />
          </div>
          <div className="small text-2">
            {p.contractorName} · Beginn {g.dayLabel(p.startGameDay)} · Fertigstellung geplant {g.dayLabel(p.plannedEndGameDay)} · bezahlt {euro(p.paidNetCents)} von {euro(p.contractNetCents)} netto
          </div>
        </>
      )}

      {p.status === 'ACCEPTANCE' && (
        <div className="subcard">
          <h4>Bauabnahme bis {g.dayLabel(p.acceptanceDueGameDay)}</h4>
          {p.defects.length > 0 ? (
            <>
              <p>Bei der Begehung sind dir Mängel aufgefallen:</p>
              <ul>
                {p.defects.map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>
            </>
          ) : (
            <p>Keine Mängel festgestellt.</p>
          )}
          <p className="small text-2">Mit der Abnahme wird die Schlussrechnung fällig und die Gewährleistung beginnt. Reagierst du nicht, gilt die Leistung nach Fristablauf als abgenommen.</p>
          <div className="row gap wrap">
            <button className="btn btn--primary" disabled={busy} onClick={() => void run(`/projects/${p.id}/accept`)}>
              Abnehmen
            </button>
            {p.defects.length > 0 && (
              <>
                <button className="btn" disabled={busy} onClick={() => void run(`/projects/${p.id}/fix`)}>
                  Nachbesserung verlangen
                </button>
                <button className="btn" disabled={busy} onClick={() => void run(`/projects/${p.id}/minderung`, undefined, 'Abnehmen mit Minderung? Du zahlst 8 % weniger, die Mängel bleiben aber und die Wirkung fällt schwächer aus.')}>
                  Abnehmen mit Minderung (−8 %)
                </button>
              </>
            )}
          </div>
        </div>
      )}

      <details className="project__log">
        <summary>Verlauf ({p.log.length})</summary>
        <ul>
          {p.log.map((l, i) => (
            <li key={i}>
              <span className="text-2">{g.dayLabel(l.gameDay)}:</span> {l.text}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

function QuoteRow({ q, p, busy, run }: { q: QuoteDto; p: ProjectDto; busy: boolean; run: (path: string, body?: unknown, confirm?: string) => Promise<boolean> }) {
  const g = useGame();
  const [ask, setAsk] = useState(500);
  const vsRef = q.priceNetCents / Math.max(1, p.referenceCostCents) - 1;
  return (
    <tr>
      <td>
        <strong>{q.contractorName}</strong>
        <div className="small">
          {'★'.repeat(Math.round(q.stars))}
          {'☆'.repeat(5 - Math.round(q.stars))} {q.stars.toLocaleString('de-DE', { maximumFractionDigits: 1 })} ({q.reviews} Bewertungen)
        </div>
        {q.notes && <div className="small text-2">{q.notes}</div>}
      </td>
      <td className="num">
        <Money cents={q.priceNetCents} strong />
        <div className={`small ${vsRef > 0.1 ? 'neg' : vsRef < -0.1 ? 'warn-text' : 'text-2'}`}>{`${vsRef >= 0 ? '+' : ''}${Math.round(vsRef * 100)} % ggü. Richtwert`}</div>
        {q.discountBp > 0 && <div className="small pos">inkl. {(q.discountBp / 100).toLocaleString('de-DE')} % Nachlass</div>}
      </td>
      <td className="num">{q.durationDays} Tage</td>
      <td className="small">
        {q.plan[0]} % Anzahlung / {q.plan[1]} % Abschlag / {q.plan[2]} % Schluss
      </td>
      <td>{q.warrantyYears} J.</td>
      <td>{g.dayLabel(q.validUntilGameDay)}</td>
      <td>
        <div className="col gap-sm">
          <button
            className="btn btn--sm btn--primary"
            disabled={busy}
            onClick={() =>
              void run(
                `/quotes/${q.id}/award`,
                undefined,
                `Auftrag an ${q.contractorName} für ${euro(q.priceNetCents)} netto vergeben?\nAnzahlung jetzt: ${euro(Math.round((q.priceNetCents * q.plan[0]) / 100))} netto zzgl. USt.${PROJECT_TYPES[p.type as ProjectType].permit ? '\nFür den Erweiterungsbau wird zuerst die Baugenehmigung beantragt.' : ''}`,
              )
            }
          >
            Beauftragen
          </button>
          {!q.discountAsked && (
            <div className="row gap-sm">
              <select value={ask} onChange={(e) => setAsk(Number(e.target.value))} aria-label="Nachlass">
                {[300, 500, 800, 1200, 1500].map((v) => (
                  <option key={v} value={v}>
                    {v / 100} %
                  </option>
                ))}
              </select>
              <button className="btn btn--sm" disabled={busy} onClick={() => void run(`/quotes/${q.id}/discount`, { bp: ask })}>
                Nachlass erfragen
              </button>
            </div>
          )}
        </div>
      </td>
    </tr>
  );
}

function CreateModal({ b, industryId, busy, onClose, onSubmit }: { b: BuildDto; industryId: string; busy: boolean; onClose: () => void; onSubmit: (body: unknown) => void }) {
  const home = b.premises.kind === 'HOMEOFFICE';
  const types = (Object.keys(PROJECT_TYPES) as ProjectType[]).filter((t) => !home || !PROJECT_TYPES[t].needsPremises);
  const [type, setType] = useState<ProjectType>(types[0] ?? 'AUSSTATTUNG');
  const [size, setSize] = useState(type === 'AUSSTATTUNG' ? Math.max(1, b.premises.workplaces) : Math.max(10, b.premises.sqm));
  const [standard, setStandard] = useState<0 | 1 | 2>(1);
  const [contractors, setContractors] = useState(3);
  const def = PROJECT_TYPES[type];
  const ref = referenceCostCents(industryId, { type, size, standard });
  const pick = (t: ProjectType) => {
    setType(t);
    setSize(t === 'AUSSTATTUNG' ? Math.max(1, b.premises.workplaces) : t === 'ERWEITERUNG' ? Math.max(20, Math.round(b.premises.sqm * 0.4)) : Math.max(10, b.premises.sqm));
  };
  return (
    <Modal
      title="Angebote einholen"
      wide
      onClose={onClose}
      footer={
        <>
          <button className="btn btn--ghost" onClick={onClose}>
            Abbrechen
          </button>
          <button className="btn btn--primary" disabled={busy || size < 1} onClick={() => onSubmit({ type, size, standard, contractors })}>
            {contractors} Betriebe anfragen
          </button>
        </>
      }
    >
      {home && <Alert kind="info">Im Homeoffice ist nur neue Ausstattung möglich. Für Renovierung, Umbau oder Erweiterung brauchst du eigene Gewerberäume.</Alert>}
      <div className="opt-list">
        {types.map((t) => (
          <label key={t} className={`opt ${type === t ? "is-active" : ""}`}>
            <input type="radio" checked={type === t} onChange={() => pick(t)} />
            <div>
              <strong>{PROJECT_TYPES[t].label}</strong> <span className="small text-2">· {PROJECT_TYPES[t].trade}</span>
              <div className="small text-2">{PROJECT_TYPES[t].description}</div>
            </div>
          </label>
        ))}
      </div>
      <div className="grid3">
        <Field label={type === 'AUSSTATTUNG' ? 'Arbeitsplätze' : type === 'ERWEITERUNG' ? 'Neue Fläche (m²)' : 'Fläche (m²)'}>
          <input type="number" min={1} max={5000} value={size} onChange={(e) => setSize(Math.max(1, Math.min(5000, Math.round(Number(e.target.value) || 1))))} />
        </Field>
        <Field label="Ausführung">
          <select value={standard} onChange={(e) => setStandard(Number(e.target.value) as 0 | 1 | 2)}>
            {STANDARD.map((s, i) => (
              <option key={i} value={i}>
                {s}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Wie viele Betriebe anfragen?" hint="Mehr Angebote = besserer Vergleich, dauert aber nicht länger.">
          <input type="number" min={1} max={5} value={contractors} onChange={(e) => setContractors(Math.max(1, Math.min(5, Number(e.target.value) || 1)))} />
        </Field>
      </div>
      <div className="facts-inline">
        <div>
          Richtwert: <strong>{euro(ref)}</strong> netto
        </div>
        <div>
          Bauzeit: {def.durationDays[0]}–{def.durationDays[1]} Tage, Kapazität währenddessen {Math.round(def.capacityDuring * 100)} %
        </div>
        <div>{def.afaMonths ? `Abschreibung über ${Math.round(def.afaMonths / 12)} Jahre` : 'Sofort als Betriebsausgabe absetzbar'}</div>
        {def.permit && <div>Baugenehmigung nötig: Gebühr ca. {euro(Math.max(25_000, Math.round(ref * 0.005)))}, Bearbeitung 3–6 Wochen</div>}
      </div>
    </Modal>
  );
}

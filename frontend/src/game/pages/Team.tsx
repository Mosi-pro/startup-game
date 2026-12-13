import { useEffect, useState } from 'react';
import {
  CHANNELS,
  CONTRACTS,
  INTERVIEW_QUESTIONS,
  MINIJOB_LIMIT_CENTS,
  ROLES,
  contractSalaryCents,
  payslip,
  type ApplicantDto,
  type ContractType,
  type EmployeeDto,
  type EmployeeRole,
  type HiringChannel,
  type InterviewQuestion,
  type TeamDto,
} from '@startup-sim/shared';
import { api } from '../../api/client';
import { useAsync } from '../../state/useAsync';
import { useGame } from '../GameContext';
import { EuroInput, Kpi, Modal, Money, PageHeader, StatusPill, euro } from '../widgets';
import { Alert, Card, Field, Spinner } from '../../components/ui';

type Msg = { kind: 'success' | 'error' | 'info'; text: string } | null;

const APPLICANT_STATUS: Record<ApplicantDto['status'], { label: string; tone: 'ok' | 'warn' | 'danger' | 'info' | 'off' }> = {
  NEW: { label: 'Neu', tone: 'warn' },
  INTERVIEWED: { label: 'Gespräch geführt', tone: 'info' },
  OFFERED: { label: 'Angebot raus', tone: 'info' },
  HIRED: { label: 'Eingestellt', tone: 'ok' },
  REJECTED: { label: 'Abgesagt', tone: 'off' },
  WITHDRAWN: { label: 'Zurückgezogen', tone: 'off' },
};
const EMP_STATUS: Record<EmployeeDto['status'], { label: string; tone: 'ok' | 'warn' | 'danger' | 'info' | 'off' }> = {
  UPCOMING: { label: 'Startet bald', tone: 'info' },
  ACTIVE: { label: 'Aktiv', tone: 'ok' },
  NOTICE: { label: 'Gekündigt', tone: 'warn' },
  LEFT: { label: 'Ausgeschieden', tone: 'off' },
};

export function Team() {
  const g = useGame();
  const data = useAsync(() => api<TeamDto>('GET', `/worlds/${g.worldId}/game/team`), [g.worldId, g.dayTick]);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const [posting, setPosting] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const t = data.data;

  const run = async (fn: () => Promise<{ message: string }>) => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fn();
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
  const post = (path: string, body?: unknown) => run(() => api<{ message: string }>('POST', `/worlds/${g.worldId}/game/team${path}`, body));

  if (!t) return <div className="gpage">{data.error ? <Alert>{data.error}</Alert> : <Spinner />}</div>;
  const active = t.employees.filter((e) => e.status !== 'LEFT');
  const former = t.employees.filter((e) => e.status === 'LEFT');
  const openApplicants = t.applicants.filter((a) => ['NEW', 'INTERVIEWED', 'OFFERED'].includes(a.status));
  const current = t.applicants.find((a) => a.id === selected) ?? openApplicants[0] ?? null;

  return (
    <div className="gpage">
      <PageHeader
        title="Team & Personal"
        subtitle="Schreibe Stellen aus, führe Gespräche, verhandle Gehälter und stelle ein. Lohn, Sozialabgaben und Lohnsteuer laufen jeden Monat über die Lohnabrechnung."
        actions={
          <button className="btn btn--primary" onClick={() => setPosting(true)} disabled={busy}>
            Stelle ausschreiben
          </button>
        }
      />
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      {(!t.employerNumber || !t.bgRegistered) && (
        <Alert kind="info">
          {t.employerNumber ? `Betriebsnummer ${t.employerNumber} liegt vor.` : t.employerNumberPending ? 'Die Betriebsnummer ist bei der Arbeitsagentur beantragt – ohne sie kann niemand anfangen.' : 'Für Mitarbeiter brauchst du eine Betriebsnummer der Arbeitsagentur. Sie wird mit der ersten Stellenanzeige automatisch beantragt.'}{' '}
          {!t.bgRegistered && 'Nach der ersten Einstellung musst du dich außerdem bei der Berufsgenossenschaft anmelden (Behörden).'}
        </Alert>
      )}
      <div className="kpis">
        <Kpi label="Mitarbeiter" value={active.length} sub={`${t.workplacesUsed} von ${t.workplaces} Arbeitsplätzen belegt`} tone={t.workplacesUsed > t.workplaces ? 'danger' : undefined} />
        <Kpi label="Personalkosten / Monat" value={<Money cents={t.monthlyCostCents} />} sub="Brutto + Arbeitgeberanteile" />
        <Kpi label="Kapazität" value={`×${t.effects.capacityFactor.toLocaleString('de-DE', { maximumFractionDigits: 2 })}`} sub={`Produktivität ${Math.round(t.effects.productivity * 100)} %`} tone={t.effects.productivity < 0.95 ? 'warn' : undefined} />
        <Kpi label="Vertrieb / Marketing" value={`×${t.effects.requestFactor.toLocaleString('de-DE', { maximumFractionDigits: 2 })}`} sub={`wirkt wie ${euro(t.effects.marketingEquivalentCents)} Werbung`} />
      </div>

      <Card title="Mitarbeiter">
        {active.length === 0 ? (
          <p className="text-2">Noch niemand angestellt. Du arbeitest allein – deine Kapazität ist begrenzt. Mit Fachkräften schaffst du mehr, Vertrieb bringt Anfragen, Marketing Bekanntheit, Entwicklung eine bessere Website.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Rolle</th>
                  <th>Vertrag</th>
                  <th className="num">Brutto</th>
                  <th className="num">Kosten AG</th>
                  <th>Leistung</th>
                  <th>Stimmung</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {active.map((e) => (
                  <EmployeeRow key={e.id} e={e} busy={busy} onTerminate={() => post(`/employees/${e.id}/terminate`)} onRaise={(c) => post(`/employees/${e.id}/raise`, { salaryCents: c })} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="grid2">
        <Card title={`Bewerbungen (${openApplicants.length})`}>
          {openApplicants.length === 0 && <p className="text-2 small">Keine offenen Bewerbungen. Bewerbungen kommen nur auf offene Stellenanzeigen – je besser Gehalt und Ruf, desto mehr.</p>}
          <div className="applist">
            {openApplicants.map((a) => (
              <button key={a.id} type="button" className={`deal-item ${current?.id === a.id ? 'is-active' : ''}`} onClick={() => setSelected(a.id)}>
                <div className="deal-item__top">
                  <span className="deal-item__name">{a.name}</span>
                  <StatusPill tone={APPLICANT_STATUS[a.status].tone}>{APPLICANT_STATUS[a.status].label}</StatusPill>
                </div>
                <div className="deal-item__meta">
                  {a.roleLabel} · {a.age} J. · {a.experienceYears} J. Erfahrung · antwortet bis {g.dayLabel(a.expiresGameDay)}
                </div>
              </button>
            ))}
          </div>
        </Card>
        <Card title="Stellenanzeigen">
          {t.postings.filter((p) => p.status === 'OPEN').length === 0 && <p className="text-2 small">Keine offene Anzeige.</p>}
          {t.postings
            .filter((p) => p.status === 'OPEN')
            .map((p) => (
              <div key={p.id} className="row between posting">
                <div>
                  <strong>{p.title}</strong>
                  <div className="small text-2">
                    {p.channelLabel} · {euro(p.salaryCents)} brutto · {p.applicantsCount} Bewerbung(en) · läuft bis {g.dayLabel(p.closesGameDay)}
                  </div>
                </div>
                <button className="btn btn--sm" disabled={busy} onClick={() => void post(`/postings/${p.id}/close`)}>
                  Schließen
                </button>
              </div>
            ))}
        </Card>
      </div>

      {current && <ApplicantDetail key={current.id} a={current} t={t} busy={busy} post={post} />}

      {former.length > 0 && (
        <Card title="Ehemalige">
          <ul className="plain small text-2">
            {former.map((e) => (
              <li key={e.id}>
                {e.name} ({e.roleLabel}) – {e.leaveReason ?? 'ausgeschieden'} {e.endGameDay != null && `am ${g.dayLabel(e.endGameDay)}`}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {posting && (
        <PostingModal
          t={t}
          busy={busy}
          onClose={() => setPosting(false)}
          onSubmit={async (body) => {
            if (await post('/postings', body)) setPosting(false);
          }}
        />
      )}
    </div>
  );
}

function EmployeeRow({ e, busy, onTerminate, onRaise }: { e: EmployeeDto; busy: boolean; onTerminate: () => void; onRaise: (c: number) => void }) {
  const g = useGame();
  const [raise, setRaise] = useState<number | null>(null);
  return (
    <>
      <tr>
        <td>
          <strong>{e.name}</strong>
          <div className="small text-2">{e.traitText}</div>
        </td>
        <td>{e.roleLabel}</td>
        <td>{e.contractLabel}</td>
        <td className="num">
          <Money cents={e.salaryCents} />
          {e.salaryCents < e.marketSalaryCents * (e.contract === 'VOLLZEIT' ? 0.92 : 0) && <div className="small warn-text">unter Markt</div>}
        </td>
        <td className="num">
          <Money cents={e.totalCostCents} />
        </td>
        <td>
          <div className="meter" title={`${e.skillShown} / 100`}>
            <span style={{ width: `${e.skillShown}%` }} />
          </div>
        </td>
        <td>{e.moraleLabel}</td>
        <td>
          <StatusPill tone={e.sick ? 'warn' : EMP_STATUS[e.status].tone}>{e.sick ? 'Krank' : EMP_STATUS[e.status].label}</StatusPill>
          <div className="small text-2">
            {e.status === 'UPCOMING' && `ab ${g.dayLabel(e.startGameDay)}`}
            {e.status === 'NOTICE' && e.endGameDay != null && `bis ${g.dayLabel(e.endGameDay)}`}
            {e.status === 'ACTIVE' && e.probationEndGameDay > g.state.gameDay && `Probezeit bis ${g.dayLabel(e.probationEndGameDay)}`}
          </div>
        </td>
        <td className="row gap-sm">
          {e.status === 'ACTIVE' && (
            <button className="btn btn--sm" disabled={busy} onClick={() => setRaise(Math.round(e.salaryCents * 1.05))}>
              Gehalt
            </button>
          )}
          {(e.status === 'ACTIVE' || e.status === 'UPCOMING') && (
            <button
              className="btn btn--sm btn--danger"
              disabled={busy}
              onClick={() => {
                if (window.confirm(`${e.name} wirklich kündigen? Es gilt die gesetzliche Kündigungsfrist.`)) onTerminate();
              }}
            >
              Kündigen
            </button>
          )}
        </td>
      </tr>
      {raise != null && (
        <tr>
          <td colSpan={9}>
            <div className="row gap wrap">
              <span>Neues Bruttogehalt:</span>
              <EuroInput cents={raise} onChange={setRaise} step={50} />
              <span className="small text-2">Marktgehalt Vollzeit: {euro(e.marketSalaryCents)}. Eine Erhöhung hebt die Stimmung.</span>
              <button className="btn btn--sm btn--primary" disabled={busy || raise <= e.salaryCents} onClick={() => { onRaise(raise); setRaise(null); }}>
                Erhöhen
              </button>
              <button className="btn btn--sm btn--ghost" onClick={() => setRaise(null)}>
                Abbrechen
              </button>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function ApplicantDetail({ a, t, busy, post }: { a: ApplicantDto; t: TeamDto; busy: boolean; post: (p: string, b?: unknown) => Promise<boolean> }) {
  const g = useGame();
  const market = t.marketSalaries[a.role] ?? 300_000;
  const [questions, setQuestions] = useState<InterviewQuestion[]>(['FACH', 'GEHALT']);
  const [contract, setContract] = useState<ContractType>((a.offerContract as ContractType) ?? 'VOLLZEIT');
  const [salary, setSalary] = useState(a.counterCents ?? a.salaryWishCents ?? contractSalaryCents(market, 'VOLLZEIT'));
  useEffect(() => setSalary((s) => (contract === 'MINIJOB' ? Math.min(s, MINIJOB_LIMIT_CENTS) : s)), [contract]);
  const slip = payslip(salary, contract);
  const toggle = (q: InterviewQuestion) => setQuestions((qs) => (qs.includes(q) ? qs.filter((x) => x !== q) : qs.length >= 3 ? qs : [...qs, q]));
  const fullTimeEq = Math.round(salary / CONTRACTS[contract].fte);

  return (
    <Card title={`Bewerbung: ${a.name}`}>
      <div className="grid2">
        <div>
          <dl className="dl-facts">
            <dt>Stelle</dt>
            <dd>{a.roleLabel}</dd>
            <dt>Abschluss</dt>
            <dd>{a.degree}</dd>
            <dt>Berufserfahrung</dt>
            <dd>{a.experienceYears} Jahre</dd>
            <dt>Eingeschätzte Leistung</dt>
            <dd>
              {a.estLow}–{a.estHigh} von 100 {!a.interviewed && <span className="small text-2">(nur Lebenslauf – ein Gespräch macht es genauer)</span>}
            </dd>
            <dt>Gehaltswunsch</dt>
            <dd>{a.salaryWishCents != null ? euro(a.salaryWishCents) : <span className="text-2">unbekannt – im Gespräch fragen</span>}</dd>
            <dt>Kündigungsfrist</dt>
            <dd>{a.noticeDays > 0 ? `${a.noticeDays} Tage` : 'sofort verfügbar'}</dd>
            <dt>Marktgehalt Vollzeit</dt>
            <dd>{euro(market)}</dd>
          </dl>
          {a.notes.length > 0 && (
            <ul className="notes">
              {a.notes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <div className="chat chat--short">
            {a.log.map((l, i) => (
              <div key={i} className={`chat__msg chat__msg--${l.by === 'PLAYER' ? 'du' : l.by === 'APPLICANT' ? 'kunde' : 'system'}`}>
                <div className="chat__who">
                  {l.by === 'PLAYER' ? 'Du' : l.by === 'APPLICANT' ? a.name : 'Hinweis'} · {g.dayLabel(l.gameDay)}
                </div>
                {l.text}
              </div>
            ))}
          </div>
        </div>
      </div>

      {a.status === 'NEW' && (
        <div className="subcard">
          <h4>Vorstellungsgespräch führen</h4>
          <p className="small text-2">Wähle bis zu drei Themen. Jedes Gespräch kostet dich einen halben Arbeitstag – und verrät mehr über Leistung, Gehaltswunsch und Teamfit.</p>
          <div className="checks">
            {(Object.keys(INTERVIEW_QUESTIONS) as InterviewQuestion[]).map((q) => (
              <label key={q} className="check">
                <input type="checkbox" checked={questions.includes(q)} onChange={() => toggle(q)} /> {INTERVIEW_QUESTIONS[q]}
              </label>
            ))}
          </div>
          <div className="row gap">
            <button className="btn btn--primary" disabled={busy || questions.length === 0} onClick={() => void post(`/applicants/${a.id}/interview`, { questions })}>
              Gespräch führen
            </button>
            <button className="btn btn--ghost" disabled={busy} onClick={() => void post(`/applicants/${a.id}/reject`)}>
              Absagen
            </button>
          </div>
        </div>
      )}

      {(a.status === 'NEW' || a.status === 'INTERVIEWED' || (a.status === 'OFFERED' && a.counterCents == null)) && (
        <div className="subcard">
          <h4>{a.status === 'OFFERED' ? 'Angebot nachbessern' : 'Vertragsangebot machen'}</h4>
          <div className="grid3">
            <Field label="Vertrag">
              <select value={contract} onChange={(e) => setContract(e.target.value as ContractType)}>
                {(Object.keys(CONTRACTS) as ContractType[]).map((k) => (
                  <option key={k} value={k}>
                    {CONTRACTS[k].label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Bruttogehalt / Monat" hint={contract !== 'VOLLZEIT' ? `entspricht ${euro(fullTimeEq)} in Vollzeit` : undefined}>
              <EuroInput cents={salary} onChange={setSalary} step={50} />
            </Field>
            <div className="small">
              <div className="row between">
                <span>Netto für {a.name.split(' ')[0]}</span>
                <Money cents={slip.netCents} />
              </div>
              <div className="row between">
                <span>Arbeitgeberanteile</span>
                <Money cents={slip.totalCostCents - salary} />
              </div>
              <div className="row between">
                <strong>Deine Kosten / Monat</strong>
                <Money cents={slip.totalCostCents} strong />
              </div>
            </div>
          </div>
          <div className="row gap">
            <button className="btn btn--primary" disabled={busy} onClick={() => void post(`/applicants/${a.id}/offer`, { salaryCents: salary, contract })}>
              Angebot senden
            </button>
            {a.status !== 'NEW' && (
              <button className="btn btn--ghost" disabled={busy} onClick={() => void post(`/applicants/${a.id}/reject`)}>
                Absagen
              </button>
            )}
          </div>
        </div>
      )}

      {a.status === 'OFFERED' && a.counterCents != null && (
        <div className="subcard">
          <h4>Gegenangebot: {euro(a.counterCents)} brutto</h4>
          <div className="row gap">
            <button className="btn btn--primary" disabled={busy} onClick={() => void post(`/applicants/${a.id}/accept-counter`)}>
              Annehmen und einstellen
            </button>
            <button className="btn btn--ghost" disabled={busy} onClick={() => void post(`/applicants/${a.id}/reject`)}>
              Ablehnen
            </button>
          </div>
        </div>
      )}
    </Card>
  );
}

function PostingModal({ t, busy, onClose, onSubmit }: { t: TeamDto; busy: boolean; onClose: () => void; onSubmit: (b: unknown) => void }) {
  const [role, setRole] = useState<EmployeeRole>('FACHKRAFT');
  const [contract, setContract] = useState<ContractType>('VOLLZEIT');
  const [channel, setChannel] = useState<HiringChannel>('ARBEITSAGENTUR');
  const market = t.marketSalaries[role] ?? 300_000;
  const [salary, setSalary] = useState(market);
  const [title, setTitle] = useState(ROLES.FACHKRAFT.label + ' (m/w/d)');
  useEffect(() => {
    setSalary(t.marketSalaries[role] ?? 300_000);
    setTitle(`${ROLES[role].label} (m/w/d)`);
  }, [role, t.marketSalaries]);
  const pctOfMarket = Math.round((salary / market) * 100);
  const offered = contractSalaryCents(salary, contract);
  return (
    <Modal
      title="Stelle ausschreiben"
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn btn--ghost" onClick={onClose}>
            Abbrechen
          </button>
          <button className="btn btn--primary" disabled={busy || title.trim().length < 3} onClick={() => onSubmit({ role, contract, channel, salaryCents: salary, title })}>
            Anzeige schalten {CHANNELS[channel].costNetCents > 0 && `(${euro(CHANNELS[channel].costNetCents)} netto)`}
          </button>
        </>
      }
    >
      <div className="grid2">
        <Field label="Rolle">
          <select value={role} onChange={(e) => setRole(e.target.value as EmployeeRole)}>
            {(Object.keys(ROLES) as EmployeeRole[]).map((r) => (
              <option key={r} value={r}>
                {ROLES[r].label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Titel der Anzeige">
          <input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
        </Field>
      </div>
      <p className="small text-2">{ROLES[role].effect}</p>
      <div className="grid2">
        <Field label="Vertragsart">
          <select value={contract} onChange={(e) => setContract(e.target.value as ContractType)}>
            {(Object.keys(CONTRACTS) as ContractType[]).map((k) => (
              <option key={k} value={k}>
                {CONTRACTS[k].label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Gehalt Vollzeit (brutto/Monat)" hint={`Markt: ${euro(market)} · du bietest ${pctOfMarket} %${contract !== 'VOLLZEIT' ? ` · im Vertrag ${euro(offered)}` : ''}`}>
          <EuroInput cents={salary} onChange={setSalary} step={50} />
        </Field>
      </div>
      <Field label="Wo ausschreiben?">
        <div className="opt-list">
          {(Object.keys(CHANNELS) as HiringChannel[]).map((c) => (
            <label key={c} className={`opt ${channel === c ? "is-active" : ""}`}>
              <input type="radio" checked={channel === c} onChange={() => setChannel(c)} />
              <div>
                <strong>{CHANNELS[c].label}</strong>
                <div className="small text-2">{CHANNELS[c].text}</div>
              </div>
            </label>
          ))}
        </div>
      </Field>
      {pctOfMarket < 90 && <Alert kind="warning">Unter Marktniveau kommen deutlich weniger und schwächere Bewerbungen.</Alert>}
    </Modal>
  );
}

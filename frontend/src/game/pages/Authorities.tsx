import { useState } from 'react';
import { INDUSTRY_ECONOMICS, type CaseDto } from '@startup-sim/shared';
import { api } from '../../api/client';
import { useAsync } from '../../state/useAsync';
import { useGame } from '../GameContext';
import { EuroInput, Modal, PageHeader, StatusPill } from '../widgets';
import { Alert, Card, Field, Spinner } from '../../components/ui';

const AUTH_NAME: Record<string, string> = {
  GEWERBEAMT: 'Gewerbeamt',
  FINANZAMT: 'Finanzamt',
  NOTAR: 'Notariat',
  HANDELSREGISTER: 'Registergericht',
  TRANSPARENZREGISTER: 'Transparenzregister',
  IHK: 'IHK',
  BANK: 'Bank',
  KRANKENKASSE: 'Krankenkasse',
  ARBEITSAGENTUR: 'Arbeitsagentur',
  BERUFSGENOSSENSCHAFT: 'Berufsgenossenschaft',
  BAUAMT: 'Bauamt',
};
const STATUS: Record<CaseDto['status'], [string, 'ok' | 'warn' | 'danger' | 'info' | 'off']> = {
  WAITING_PLAYER: ['Deine Eingabe nötig', 'warn'],
  PROCESSING: ['In Bearbeitung', 'info'],
  DONE: ['Erledigt', 'ok'],
  OVERDUE: ['Frist versäumt', 'danger'],
  CANCELLED: ['Eingestellt', 'off'],
};

function Fragebogen({ kase, onDone }: { kase: CaseDto; onDone: () => void }) {
  const g = useGame();
  const c = g.state.company!;
  const eco = INDUSTRY_ECONOMICS[c.industryId];
  const [revenue, setRevenue] = useState(6_000_000);
  const [profit, setProfit] = useState(3_000_000);
  const [ku, setKu] = useState(c.kleinunternehmer);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api('POST', `/worlds/${g.worldId}/game/cases/${kase.id}/submit`, { expectedRevenueCents: revenue, expectedProfitCents: profit, kleinunternehmer: ku });
      onDone();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title="Fragebogen zur steuerlichen Erfassung"
      onClose={onDone}
      wide
      footer={
        <>
          <button className="btn" onClick={onDone}>Abbrechen</button>
          <button className="btn btn--primary" onClick={() => void submit()} disabled={busy}>
            {busy ? 'Übermittle …' : 'An das Finanzamt übermitteln'}
          </button>
        </>
      }
    >
      <div className="form">
        <p className="text-2">Das Finanzamt setzt anhand deiner Schätzung Voranmeldungszeitraum und Vorauszahlungen fest. Zu niedrige Angaben führen später zu hohen Nachzahlungen, zu hohe binden Liquidität.</p>
        <div className="grid2">
          <Field label="Voraussichtlicher Umsatz im Gründungsjahr (netto)">
            <EuroInput cents={revenue} onChange={setRevenue} step={1000} />
          </Field>
          <Field label="Voraussichtlicher Gewinn im Gründungsjahr">
            <EuroInput cents={profit} onChange={setProfit} step={1000} min={-1_000_000} />
          </Field>
        </div>
        <label className="check">
          <input type="checkbox" checked={ku} onChange={(e) => setKu(e.target.checked)} disabled={eco?.vatExempt} />
          <span>
            Kleinunternehmerregelung (§ 19 UStG)
            <span className="muted small block">Nur zulässig, wenn der Umsatz im Gründungsjahr voraussichtlich 25.000 € nicht übersteigt.</span>
          </span>
        </label>
        <Alert>{err}</Alert>
      </div>
    </Modal>
  );
}

const QUICK: Record<string, string> = {
  TRANSPARENZREGISTER: 'Meldung abgeben',
  BG_ANMELDUNG: 'Unternehmen anmelden',
  BAUANTRAG_NACHREICHUNG: 'Unterlagen nachreichen',
};

export function Authorities() {
  const g = useGame();
  const cases = useAsync(() => api<{ cases: CaseDto[] }>('GET', `/worlds/${g.worldId}/game/cases`).then((r) => r.cases), [g.worldId, g.dayTick]);
  const [form, setForm] = useState<CaseDto | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const today = g.state.gameDay;

  const quickSubmit = async (k: CaseDto) => {
    let r: { message: string };
    try {
      r = await api<{ message: string }>('POST', `/worlds/${g.worldId}/game/cases/${k.id}/submit`, {});
    } catch (e) {
      setMsg((e as Error).message);
      return;
    }
    setMsg(r.message);
    await cases.reload();
    await g.reload();
  };

  if (!cases.data) return <div className="gpage"><Spinner /></div>;
  const active = cases.data.filter((k) => k.status !== 'DONE' && k.status !== 'CANCELLED');
  const done = cases.data.filter((k) => k.status === 'DONE' || k.status === 'CANCELLED');

  return (
    <div className="gpage">
      <PageHeader title="Behörden" subtitle="Gewerbeamt, Notar, Registergericht, Finanzamt, IHK, Arbeitsagentur, Berufsgenossenschaft, Bauamt und Transparenzregister" />
      {msg && <Alert kind="success">{msg}</Alert>}
      {!g.state.company && <Alert kind="info">Noch keine Vorgänge. Sie entstehen mit der Gründung deines Unternehmens.</Alert>}

      {active.length > 0 && (
        <Card title="Laufende Vorgänge">
          <ul className="cases">
            {active.map((k) => (
              <li key={k.id} className={`case case--${k.status.toLowerCase()}`}>
                <div className="case__auth">{AUTH_NAME[k.authority] ?? k.authority}</div>
                <div className="grow">
                  <div className="case__title">{k.title}</div>
                  <div className="muted small">
                    Eröffnet {g.dayLabel(k.createdGameDay)}
                    {k.status === 'PROCESSING' && k.resolveGameDay != null && <> · voraussichtlich erledigt in {Math.max(1, k.resolveGameDay - today)} Tagen</>}
                    {k.dueGameDay != null && k.status !== 'PROCESSING' && <> · Frist {g.dayLabel(k.dueGameDay)}</>}
                  </div>
                </div>
                <StatusPill tone={STATUS[k.status][1]}>{STATUS[k.status][0]}</StatusPill>
                {(k.status === 'WAITING_PLAYER' || k.status === 'OVERDUE') && k.kind === 'FRAGEBOGEN' && (
                  <button className="btn btn--primary btn--sm" onClick={() => setForm(k)}>
                    Ausfüllen
                  </button>
                )}
                {(k.status === 'WAITING_PLAYER' || k.status === 'OVERDUE') && QUICK[k.kind] && (
                  <button className="btn btn--primary btn--sm" onClick={() => void quickSubmit(k)}>
                    {QUICK[k.kind]}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title="Erledigte Vorgänge">
        {done.length === 0 ? (
          <p className="muted">Noch keine.</p>
        ) : (
          <table className="table table--dense">
            <thead>
              <tr>
                <th>Behörde</th>
                <th>Vorgang</th>
                <th>Eröffnet</th>
                <th>Erledigt</th>
              </tr>
            </thead>
            <tbody>
              {done.map((k) => (
                <tr key={k.id}>
                  <td className="muted">{AUTH_NAME[k.authority] ?? k.authority}</td>
                  <td>{k.title}</td>
                  <td className="num">{g.dayLabel(k.createdGameDay)}</td>
                  <td className="num">{g.dayLabel(k.completedGameDay)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      {form && (
        <Fragebogen
          kase={form}
          onDone={() => {
            setForm(null);
            void cases.reload();
            void g.reload();
          }}
        />
      )}
    </div>
  );
}

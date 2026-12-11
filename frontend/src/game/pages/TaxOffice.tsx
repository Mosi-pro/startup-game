import { useState } from 'react';
import type { FilingDto, LiabilityDto } from '@startup-sim/shared';
import { api } from '../../api/client';
import { useAsync } from '../../state/useAsync';
import { useGame } from '../GameContext';
import { Kpi, Modal, Money, PageHeader, StatusPill, euro } from '../widgets';
import { Alert, Card, Spinner } from '../../components/ui';

const VAT_PERIOD = { NONE: 'keine Voranmeldungen', MONTHLY: 'monatlich', QUARTERLY: 'vierteljährlich', YEARLY: 'jährlich' } as const;
const KIND = { TAX: 'Steuer', PREPAYMENT: 'Vorauszahlung', SURCHARGE: 'Säumniszuschlag', LATE_FEE: 'Verspätungszuschlag', PENALTY: 'Zwangsgeld/Bußgeld', FEE: 'Gebühr' } as const;
const FILING_STATUS: Record<FilingDto['status'], [string, 'ok' | 'warn' | 'danger' | 'info' | 'off']> = {
  OPEN: ['offen', 'warn'],
  FILED: ['übermittelt – in Bearbeitung', 'info'],
  ASSESSED: ['beschieden', 'ok'],
  ESTIMATED: ['geschätzt', 'danger'],
};

export function TaxOffice() {
  const g = useGame();
  const c = g.state.company;
  const today = g.state.gameDay;
  const data = useAsync(() => api<{ filings: FilingDto[]; liabilities: LiabilityDto[] }>('GET', `/worlds/${g.worldId}/game/tax`), [g.worldId, g.dayTick]);
  const [preview, setPreview] = useState<{ filing: FilingDto; taxCents: number; figures: Record<string, number> } | null>(null);
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<'konto' | 'erklaerungen'>('konto');

  const open = async (f: FilingDto) => {
    setMsg(null);
    try {
      const r = await api<{ taxCents: number; figures: Record<string, number> }>('GET', `/worlds/${g.worldId}/game/tax/filings/${f.id}/preview`);
      setPreview({ filing: f, ...r });
    } catch (e) {
      setMsg({ kind: 'error', text: (e as Error).message });
    }
  };
  const submit = async () => {
    if (!preview) return;
    setBusy(true);
    try {
      const r = await api<{ assessInDays?: number }>('POST', `/worlds/${g.worldId}/game/tax/filings/${preview.filing.id}/submit`);
      setMsg({ kind: 'success', text: r.assessInDays ? `Übermittelt. Der Bescheid kommt in etwa ${r.assessInDays} Tagen.` : 'Voranmeldung übermittelt.' });
      setPreview(null);
      await data.reload();
      await g.reload();
    } catch (e) {
      setMsg({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const pay = async (l: LiabilityDto) => {
    setMsg(null);
    try {
      const r = await api<{ message: string }>('POST', `/worlds/${g.worldId}/game/tax/liabilities/${l.id}/pay`);
      setMsg({ kind: 'success', text: r.message });
      await data.reload();
      await g.reload();
    } catch (e) {
      setMsg({ kind: 'error', text: (e as Error).message });
    }
  };

  if (!c) return (
    <div className="gpage">
      <PageHeader title="Finanzamt" />
      <Alert kind="info">Ohne Unternehmen hast du noch keine steuerlichen Pflichten als Unternehmer.</Alert>
    </div>
  );
  if (!data.data) return <div className="gpage"><Spinner /></div>;
  const openL = data.data.liabilities.filter((l) => l.status === 'OPEN');
  const openF = data.data.filings.filter((f) => f.status === 'OPEN' || f.status === 'ESTIMATED');
  const doneF = data.data.filings.filter((f) => f.status !== 'OPEN');

  return (
    <div className="gpage">
      <PageHeader title="Finanzamt" subtitle="Elektronische Steuererklärung und Steuerkonto" />
      <div className="kpis">
        <Kpi label="Steuernummer" value={c.taxNumber ?? '—'} sub={c.taxNumber ? 'erteilt' : 'Fragebogen zur steuerlichen Erfassung nötig'} />
        <Kpi label="Umsatzsteuer" value={c.kleinunternehmer ? 'Kleinunternehmer' : 'Regelbesteuerung'} sub={`Voranmeldung: ${VAT_PERIOD[c.vatPeriod]}`} />
        <Kpi label="Vorauszahlungen je Quartal" value={<Money cents={c.prepayIncomeQuarterCents + c.prepayTradeQuarterCents} />} sub={`${c.legalForm === 'EINZELUNTERNEHMEN' ? 'ESt (privat)' : 'KSt'} ${euro(c.prepayIncomeQuarterCents)} · GewSt ${euro(c.prepayTradeQuarterCents)}`} />
        <Kpi label="Offen auf dem Steuerkonto" value={<Money cents={openL.reduce((a, l) => a + l.amountCents - l.paidCents, 0)} />} tone={openL.some((l) => l.dueGameDay < today) ? 'danger' : undefined} sub={c.autoDebit ? 'SEPA-Lastschrift aktiv' : 'Überweisung erforderlich'} />
      </div>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}

      {openF.length > 0 && (
        <Card title="Abzugeben">
          <table className="table">
            <thead>
              <tr>
                <th>Erklärung</th>
                <th>Frist</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {openF.map((f) => {
                const notYet = today <= 0;
                return (
                  <tr key={f.id}>
                    <td>{f.label}</td>
                    <td className={`num ${f.dueGameDay < today ? 'neg' : ''}`}>{g.dayLabel(f.dueGameDay)}</td>
                    <td>
                      <StatusPill tone={f.status === 'ESTIMATED' ? 'danger' : f.dueGameDay < today ? 'danger' : f.dueGameDay - today <= 7 ? 'warn' : 'info'}>
                        {f.status === 'ESTIMATED' ? 'geschätzt – Einspruch möglich' : f.dueGameDay < today ? 'überfällig' : 'offen'}
                      </StatusPill>
                    </td>
                    <td className="right">
                      <button className="btn btn--primary btn--sm" onClick={() => void open(f)} disabled={notYet}>
                        {f.status === 'ESTIMATED' ? 'Erklärung nachreichen' : 'Prüfen & übermitteln'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      <div className="tabs">
        <button className={`tab ${tab === 'konto' ? 'tab--active' : ''}`} onClick={() => setTab('konto')}>
          Steuerkonto
        </button>
        <button className={`tab ${tab === 'erklaerungen' ? 'tab--active' : ''}`} onClick={() => setTab('erklaerungen')}>
          Erklärungen & Bescheide
        </button>
      </div>

      {tab === 'konto' ? (
        <Card>
          {data.data.liabilities.length === 0 ? (
            <p className="muted">Keine Buchungen auf dem Steuerkonto.</p>
          ) : (
            <table className="table table--dense">
              <thead>
                <tr>
                  <th>Fällig</th>
                  <th>Bezeichnung</th>
                  <th>Art</th>
                  <th>Zahler</th>
                  <th className="right">Betrag</th>
                  <th className="right">Offen</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.data.liabilities.map((l) => {
                  const openAmt = l.amountCents - l.paidCents;
                  const overdue = l.status === 'OPEN' && l.dueGameDay < today;
                  return (
                    <tr key={l.id} className={l.status !== 'OPEN' ? 'dim' : ''}>
                      <td className={`num nowrap ${overdue ? 'neg' : ''}`}>{g.dayLabel(l.dueGameDay)}</td>
                      <td>
                        {l.label}
                        {l.dunningLevel > 0 && l.status === 'OPEN' && <StatusPill tone="danger">{['', 'gemahnt', 'Vollstreckung angekündigt', 'Pfändung'][l.dunningLevel]}</StatusPill>}
                      </td>
                      <td className="muted small">{KIND[l.kind]}</td>
                      <td className="muted small">{l.payer === 'PRIVATE' ? 'privat' : 'Unternehmen'}</td>
                      <td className="right"><Money cents={l.amountCents} /></td>
                      <td className="right">{l.status === 'OPEN' ? <Money cents={openAmt} strong /> : <span className="muted small">{l.status === 'PAID' ? `bezahlt ${g.dayLabel(l.paidGameDay)}` : 'erledigt'}</span>}</td>
                      <td className="right">
                        {l.status === 'OPEN' && (
                          <button className="btn btn--sm" onClick={() => void pay(l)}>
                            Bezahlen
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>
      ) : (
        <Card>
          {doneF.length === 0 ? (
            <p className="muted">Noch keine Erklärungen übermittelt.</p>
          ) : (
            <table className="table table--dense">
              <thead>
                <tr>
                  <th>Erklärung</th>
                  <th>Übermittelt</th>
                  <th>Status</th>
                  <th className="right">Festgesetzt</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {doneF.map((f) => (
                  <tr key={f.id}>
                    <td>{f.label}</td>
                    <td className="num">{f.filedGameDay != null ? g.dayLabel(f.filedGameDay) : '—'}</td>
                    <td>
                      <StatusPill tone={FILING_STATUS[f.status][1]}>{FILING_STATUS[f.status][0]}</StatusPill>
                    </td>
                    <td className="right">{f.status === 'FILED' && f.taxType !== 'UST_VA' ? <span className="muted small">Bescheid ca. {g.dayLabel(f.assessGameDay)}</span> : <Money cents={f.taxCents} />}</td>
                    <td className="right">
                      {f.figures && (
                        <button className="btn btn--ghost btn--sm" onClick={() => setPreview({ filing: f, taxCents: f.taxCents, figures: f.figures! })}>
                          Details
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}

      {preview && (
        <Modal
          title={preview.filing.label}
          onClose={() => setPreview(null)}
          footer={
            preview.filing.status === 'OPEN' || preview.filing.status === 'ESTIMATED' ? (
              <>
                <span className="muted small grow">Mit dem Absenden versicherst du, dass die Angaben vollständig sind.</span>
                <button className="btn" onClick={() => setPreview(null)}>
                  Abbrechen
                </button>
                <button className="btn btn--primary" onClick={() => void submit()} disabled={busy}>
                  {busy ? 'Übermittle …' : 'Authentifiziert übermitteln'}
                </button>
              </>
            ) : undefined
          }
        >
          <div className="elster">
            <div className="elster__head">
              <div>Steuernummer {c.taxNumber ?? '—'}</div>
              <div>{c.name}</div>
            </div>
            <table className="table table--dense">
              <tbody>
                {Object.entries(preview.figures).map(([k, v]) => (
                  <tr key={k} className={/Festzusetzen|Kz\. 83|Abschluss|Gewerbesteuer$/.test(k) ? 'total' : ''}>
                    <td>{k}</td>
                    <td className="right">{k.startsWith('Hebesatz') ? `${v} %` : <Money cents={v} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {preview.filing.status !== 'FILED' && preview.filing.status !== 'ASSESSED' && (
              <p className="muted small">
                {preview.taxCents >= 0 ? `Voraussichtliche Zahlung: ${euro(preview.taxCents)}` : `Voraussichtliche Erstattung: ${euro(-preview.taxCents)}`}
              </p>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}

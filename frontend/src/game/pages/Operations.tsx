import { useEffect, useMemo, useState } from 'react';
import { INDUSTRY_ECONOMICS, capacityPerDay, expectedDemand, monthlyFixedCosts, referencePriceCents, unitCostCents, type CompanyDto } from '@startup-sim/shared';
import { api } from '../../api/client';
import { useGame } from '../GameContext';
import { EuroInput, Kpi, Money, PageHeader, euro } from '../widgets';
import { Alert, Card, Field } from '../../components/ui';

/** Monatsprognose für gegebene Einstellungen – vollständig lokal berechnet. */
function forecast(c: CompanyDto, priceCents: number, marketingCents: number) {
  const eco = INDUSTRY_ECONOMICS[c.industryId];
  let demand = 0;
  for (let wd = 0; wd < 7; wd++) {
    demand += expectedDemand({
      industryId: c.industryId,
      grossMarginBp: c.market.grossMarginBp,
      priceCents,
      marketingMonthlyCents: marketingCents,
      reputation: c.reputation,
      cityPopulation: c.market.cityPopulation,
      purchasingPower: c.market.purchasingPower,
      demandIndex: c.market.demandIndex,
      competitors: c.market.competitors,
      weekday: wd,
    });
  }
  const demandMonth = (demand / 7) * 30.4;
  const capMonth = capacityPerDay(c.industryId) * (eco.weekend === 'closed' ? 21.7 : 30.4);
  const units = Math.min(demandMonth, capMonth);
  const revenue = units * priceCents;
  const material = units * unitCostCents(c.industryId, c.market.grossMarginBp);
  const fixed = monthlyFixedCosts(c.market.regulation);
  const fixedSum = fixed.bankFeeCents + fixed.insuranceCents + fixed.softwareNetCents + marketingCents;
  return { demandMonth, capMonth, units, revenue, material, fixedSum, result: revenue - material - fixedSum, utilization: capMonth ? units / capMonth : 0 };
}

export function Operations() {
  const g = useGame();
  const c = g.state.company!;
  const eco = INDUSTRY_ECONOMICS[c.industryId];
  const [price, setPrice] = useState(c.priceCents);
  const [mkt, setMkt] = useState(c.marketingMonthlyCents);
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setPrice(c.priceCents);
    setMkt(c.marketingMonthlyCents);
  }, [c.priceCents, c.marketingMonthlyCents]);

  const ref = referencePriceCents(c.industryId, c.market.purchasingPower);
  const fc = useMemo(() => forecast(c, price, mkt), [c, price, mkt]);
  const scenarios = useMemo(() => [0.7, 0.85, 1, 1.15, 1.3, 1.5].map((f) => ({ f, price: Math.round((ref * f) / 100) * 100, ...forecast(c, Math.round((ref * f) / 100) * 100, mkt) })), [c, ref, mkt]);
  const best = scenarios.reduce((a, b) => (b.result > a.result ? b : a));
  const fixed = monthlyFixedCosts(c.market.regulation);
  const dirty = price !== c.priceCents || mkt !== c.marketingMonthlyCents;

  const save = async (body: object) => {
    setBusy(true);
    setMsg(null);
    try {
      await api('PATCH', `/worlds/${g.worldId}/game/company`, body);
      await g.reload();
      setMsg({ kind: 'success', text: 'Gespeichert. Die Änderung wirkt ab dem nächsten Spieltag.' });
    } catch (e) {
      setMsg({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="gpage">
      <PageHeader title="Betrieb & Preise" subtitle={`${c.industryName} in ${c.cityName} · ${eco.unitLabel} als Verkaufseinheit`} />
      {c.status !== 'ACTIVE' && <Alert kind="info">Der Geschäftsbetrieb startet, sobald die Gründung abgeschlossen ist (siehe Behörden). Preise und Budget kannst du schon jetzt festlegen.</Alert>}

      <div className="kpis">
        <Kpi label="Prognose Verkäufe/Monat" value={fc.units.toLocaleString('de-DE', { maximumFractionDigits: 1 })} sub={`Nachfrage ${fc.demandMonth.toLocaleString('de-DE', { maximumFractionDigits: 1 })} · Kapazität ${fc.capMonth.toLocaleString('de-DE', { maximumFractionDigits: 1 })}`} />
        <Kpi label="Auslastung" value={`${Math.round(fc.utilization * 100)} %`} tone={fc.utilization > 0.98 ? 'warn' : undefined} sub={fc.utilization > 0.98 ? 'Kunden werden abgewiesen – Ruf sinkt' : 'freie Kapazität'} />
        <Kpi label="Prognose Ergebnis/Monat" value={<Money cents={Math.round(fc.result)} />} tone={fc.result < 0 ? 'danger' : 'ok'} sub="vor Steuern, ohne Lebenshaltung" />
        <Kpi label="Ruf" value={`${Math.round(c.reputation / 10)} / 100`} sub="steigt mit fairen Preisen und Lieferfähigkeit" />
      </div>

      <div className="grid-main">
        <Card title="Einstellungen">
          <div className="form">
            <Field label={`Verkaufspreis netto je ${eco.unitLabel}`} hint={`Marktüblich in ${c.cityName}: ${euro(ref)}. Höhere Preise senken die Nachfrage deutlich.`}>
              <EuroInput cents={price} onChange={setPrice} min={1} />
              <input type="range" min={Math.round(ref * 0.5)} max={Math.round(ref * 2)} step={Math.max(1, Math.round(ref / 200))} value={price} onChange={(e) => setPrice(Number(e.target.value))} />
            </Field>
            <Field label="Marketingbudget pro Monat (netto)" hint="Wird am Monatsersten abgebucht (+19 % USt). Ist das Konto nicht gedeckt, werden Kampagnen pausiert.">
              <EuroInput cents={mkt} onChange={setMkt} step={50} />
            </Field>
            <div className="row gap">
              <button className="btn btn--primary" disabled={!dirty || busy} onClick={() => void save({ priceCents: price, marketingMonthlyCents: mkt })}>
                Übernehmen
              </button>
              {dirty && (
                <button className="btn btn--ghost" onClick={() => { setPrice(c.priceCents); setMkt(c.marketingMonthlyCents); }}>
                  Verwerfen
                </button>
              )}
            </div>
            {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
          </div>
        </Card>
        <Card title="Monatliche Fixkosten">
          <table className="table">
            <tbody>
              <tr><td>Kontoführung Geschäftskonto</td><td className="right"><Money cents={fixed.bankFeeCents} /></td></tr>
              <tr><td>Betriebshaftpflicht</td><td className="right"><Money cents={fixed.insuranceCents} /></td></tr>
              <tr><td>Telefon, Internet, Software (netto)</td><td className="right"><Money cents={fixed.softwareNetCents} /></td></tr>
              <tr><td>Marketing (netto)</td><td className="right"><Money cents={mkt} /></td></tr>
              <tr className="total"><td>Summe</td><td className="right"><Money cents={fixed.bankFeeCents + fixed.insuranceCents + fixed.softwareNetCents + mkt} strong /></td></tr>
            </tbody>
          </table>
          <label className="check top-gap">
            <input type="checkbox" checked={c.autoDebit} onChange={(e) => void save({ autoDebit: e.target.checked })} />
            <span>
              SEPA-Lastschriftmandat für das Finanzamt
              <span className="muted small block">Steuern werden am Fälligkeitstag automatisch abgebucht, wenn das Konto gedeckt ist.</span>
            </span>
          </label>
        </Card>
      </div>

      <Card title="Preis-Szenarien (Prognose auf deinem PC)" actions={<span className="muted small">bei aktuellem Marketing und Ruf</span>}>
        <table className="table table--hover">
          <thead>
            <tr>
              <th>Preis</th>
              <th className="right">Nachfrage/Monat</th>
              <th className="right">Verkäufe</th>
              <th className="right">Umsatz</th>
              <th className="right">Wareneinsatz</th>
              <th className="right">Ergebnis</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {scenarios.map((s) => (
              <tr key={s.f} className={s === best ? 'selected' : ''}>
                <td>
                  {euro(s.price)} <span className="muted small">({Math.round(s.f * 100)} %)</span>
                </td>
                <td className="right num">{s.demandMonth.toLocaleString('de-DE', { maximumFractionDigits: 1 })}</td>
                <td className="right num">{s.units.toLocaleString('de-DE', { maximumFractionDigits: 1 })}</td>
                <td className="right"><Money cents={Math.round(s.revenue)} /></td>
                <td className="right"><Money cents={-Math.round(s.material)} /></td>
                <td className="right"><Money cents={Math.round(s.result)} strong /></td>
                <td className="right">
                  <button className="btn btn--ghost btn--sm" onClick={() => setPrice(s.price)}>
                    Übernehmen
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted small top-gap">Die Prognose nutzt dieselben Formeln wie der Spielserver, aber ohne Tagesschwankungen. Konkurrenz in {c.cityName}: {c.market.competitors} Unternehmen derselben Branche.</p>
      </Card>
    </div>
  );
}

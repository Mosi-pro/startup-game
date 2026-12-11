import { useMemo, useState } from 'react';
import { MONTH_NAMES, corporateTax, gameDayToDate, soleProprietorIncomeTax, tradeTax, type MonthStatDto } from '@startup-sim/shared';
import { api } from '../../api/client';
import { useAsync } from '../../state/useAsync';
import { useGame } from '../GameContext';
import { BarChart, Kpi, Money, PageHeader } from '../widgets';
import { Alert, Card, Spinner } from '../../components/ui';

/**
 * Betriebswirtschaftliche Auswertung (BWA) und Steuervorschau.
 * Sämtliche Auswertungen werden auf dem PC des Spielers aus den Monatswerten berechnet.
 */
export function Reports() {
  const g = useGame();
  const c = g.state.company;
  const stats = useAsync(() => api<{ months: MonthStatDto[] }>('GET', `/worlds/${g.worldId}/game/stats`).then((r) => r.months), [g.worldId, g.dayTick]);
  const years = useMemo(() => [...new Set((stats.data ?? []).map((m) => m.year))].sort(), [stats.data]);
  const currentYear = gameDayToDate(g.state.gameStartDate, g.state.gameDay).getUTCFullYear();
  const [year, setYear] = useState<number | null>(null);
  const y = year ?? (years.includes(currentYear) ? currentYear : years[years.length - 1]);

  const bwa = useMemo(() => {
    const months = (stats.data ?? []).filter((m) => m.year === y);
    const rows = months.map((m) => {
      const gross = m.revenueNetCents - m.cogsNetCents;
      const result = gross - m.opexNetCents;
      return { ...m, gross, result };
    });
    const sum = rows.reduce(
      (a, r) => ({ revenue: a.revenue + r.revenueNetCents, cogs: a.cogs + r.cogsNetCents, gross: a.gross + r.gross, opex: a.opex + r.opexNetCents, result: a.result + r.result, nd: a.nd + r.nonDeductibleCents, units: a.units + r.units, lost: a.lost + r.lostUnits, vat: a.vat + r.vatOutCents - r.vatInCents }),
      { revenue: 0, cogs: 0, gross: 0, opex: 0, result: 0, nd: 0, units: 0, lost: 0, vat: 0 },
    );
    return { rows, sum };
  }, [stats.data, y]);

  // Steuervorschau auf Basis des bisherigen Jahres, hochgerechnet auf 12 Monate
  const preview = useMemo(() => {
    if (!c) return null;
    const n = bwa.rows.length || 1;
    const projected = y === currentYear ? Math.round((bwa.sum.result / n) * 12) : bwa.sum.result;
    const corp = c.legalForm === 'UG' || c.legalForm === 'GMBH';
    const gew = tradeTax(projected, c.market.tradeTaxRate, !corp).gewst;
    const income = corp ? corporateTax(projected).total : soleProprietorIncomeTax(projected, c.market.tradeTaxRate).total;
    const prepaid = (c.prepayIncomeQuarterCents + c.prepayTradeQuarterCents) * 4;
    return { projected, gew, income, total: gew + income, prepaid, corp };
  }, [bwa, c, y, currentYear]);

  if (!c) return <div className="gpage"><PageHeader title="Auswertungen" /><Alert kind="info">Auswertungen stehen nach der Gründung zur Verfügung.</Alert></div>;
  if (!stats.data) return <div className="gpage"><Spinner /></div>;
  const margin = bwa.sum.revenue ? Math.round((bwa.sum.gross / bwa.sum.revenue) * 1000) / 10 : 0;

  return (
    <div className="gpage">
      <PageHeader
        title="Auswertungen"
        subtitle="BWA, Ergebnisentwicklung und Steuervorschau – berechnet auf deinem PC"
        actions={
          years.length > 1 && (
            <select value={y} onChange={(e) => setYear(Number(e.target.value))} style={{ width: 120 }}>
              {years.map((yy) => (
                <option key={yy} value={yy}>
                  {yy}
                </option>
              ))}
            </select>
          )
        }
      />
      <div className="kpis">
        <Kpi label={`Umsatz ${y}`} value={<Money cents={bwa.sum.revenue} />} sub={`${bwa.sum.units} Verkäufe · ${bwa.sum.lost} abgelehnt`} />
        <Kpi label="Rohertragsmarge" value={`${margin.toLocaleString('de-DE')} %`} />
        <Kpi label="Ergebnis vor Steuern" value={<Money cents={bwa.sum.result} />} tone={bwa.sum.result < 0 ? 'danger' : 'ok'} />
        <Kpi label="USt-Zahllast" value={<Money cents={bwa.sum.vat} />} sub="durchlaufender Posten" />
      </div>

      <Card title="Umsatz und Ergebnis je Monat" actions={<span className="legend"><i className="lg1" /> Umsatz <i className="lg2" /> Ergebnis</span>}>
        <BarChart data={bwa.rows.map((r) => ({ label: MONTH_NAMES[r.month - 1].slice(0, 3), value: r.revenueNetCents, value2: r.result }))} />
      </Card>

      <Card title={`Betriebswirtschaftliche Auswertung ${y}`}>
        <div className="table-scroll">
          <table className="table table--dense bwa">
            <thead>
              <tr>
                <th>Position</th>
                {bwa.rows.map((r) => (
                  <th key={r.month} className="right">
                    {MONTH_NAMES[r.month - 1].slice(0, 3)}
                  </th>
                ))}
                <th className="right">Summe</th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ['Umsatzerlöse', (r: (typeof bwa.rows)[number]) => r.revenueNetCents, bwa.sum.revenue, ''],
                  ['– Wareneinsatz/Fremdleistungen', (r: (typeof bwa.rows)[number]) => -r.cogsNetCents, -bwa.sum.cogs, ''],
                  ['= Rohertrag', (r: (typeof bwa.rows)[number]) => r.gross, bwa.sum.gross, 'sub'],
                  ['– Betriebskosten', (r: (typeof bwa.rows)[number]) => -r.opexNetCents, -bwa.sum.opex, ''],
                  ['= Ergebnis vor Steuern', (r: (typeof bwa.rows)[number]) => r.result, bwa.sum.result, 'total'],
                  ['Nicht abzugsfähig (Steuern, Zuschläge)', (r: (typeof bwa.rows)[number]) => -r.nonDeductibleCents, -bwa.sum.nd, 'muted'],
                  ['Kontostand Monatsende', (r: (typeof bwa.rows)[number]) => r.endBalanceCents, null, 'muted'],
                ] as const
              ).map(([label, fn, total, cls]) => (
                <tr key={label} className={cls}>
                  <td className="nowrap">{label}</td>
                  {bwa.rows.map((r) => (
                    <td key={r.month} className="right nowrap">
                      <Money cents={fn(r)} />
                    </td>
                  ))}
                  <td className="right nowrap">{total != null ? <Money cents={total} strong /> : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {preview && (
        <Card title={`Steuervorschau ${y}${y === currentYear ? ' (hochgerechnet)' : ''}`}>
          <div className="grid2">
            <dl className="kv">
              <dt>Gewinn (Jahr)</dt>
              <dd><Money cents={preview.projected} strong /></dd>
              <dt>Gewerbesteuer</dt>
              <dd><Money cents={preview.gew} /> <span className="muted small">(Hebesatz {c.market.tradeTaxRate} %)</span></dd>
              <dt>{preview.corp ? 'Körperschaftsteuer + Soli' : 'Einkommensteuer + Soli'}</dt>
              <dd><Money cents={preview.income} /> {!preview.corp && <span className="muted small">(nach § 35 EStG)</span>}</dd>
              <dt>Steuerlast gesamt</dt>
              <dd><Money cents={preview.total} strong /></dd>
              <dt>Festgesetzte Vorauszahlungen</dt>
              <dd><Money cents={preview.prepaid} /></dd>
            </dl>
            <div>
              {preview.total - preview.prepaid > 0 ? (
                <Alert kind="warning">Voraussichtliche Nachzahlung: <strong>{new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format((preview.total - preview.prepaid) / 100)}</strong>. Bilde rechtzeitig Rücklagen.</Alert>
              ) : (
                <Alert kind="success">Die Vorauszahlungen decken die voraussichtliche Steuer.</Alert>
              )}
              <p className="muted small top-gap">Vereinfachte Berechnung nach Tarif 2025 ohne Sonderausgaben, Freibeträge für Kinder oder andere Einkünfte.</p>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

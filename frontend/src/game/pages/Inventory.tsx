import { useEffect, useState } from 'react';
import { discountBpFor, purchaseUnitCents, type InventoryDto, type PurchaseOrderDto, type Supplier } from '@startup-sim/shared';
import { api } from '../../api/client';
import { useAsync } from '../../state/useAsync';
import { useGame } from '../GameContext';
import { Kpi, Money, PageHeader, StatusPill, euro } from '../widgets';
import { Alert, Card, Field, Spinner } from '../../components/ui';

const O_STATUS: Record<PurchaseOrderDto['status'], { label: string; tone: 'ok' | 'warn' | 'danger' | 'info' | 'off' }> = {
  ORDERED: { label: 'Unterwegs', tone: 'info' },
  DELIVERED: { label: 'Rechnung offen', tone: 'warn' },
  PAID: { label: 'Bezahlt', tone: 'ok' },
  CANCELLED: { label: 'Storniert', tone: 'off' },
};
const terms = (s: Supplier) => (s.paymentDays === 0 ? 'Vorkasse' : `${s.paymentDays} Tage Ziel`);

export function Inventory() {
  const g = useGame();
  const data = useAsync(() => api<InventoryDto>('GET', `/worlds/${g.worldId}/game/inventory`), [g.worldId, g.dayTick]);
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState<string>('S1');
  const [qty, setQty] = useState(0);
  const inv = data.data;

  const run = async (path: string, body?: unknown, confirm?: string) => {
    if (confirm && !window.confirm(confirm)) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ message: string }>('POST', `/worlds/${g.worldId}/game/inventory${path}`, body);
      setMsg({ kind: 'success', text: r.message });
      await Promise.all([data.reload(), g.reload()]);
    } catch (e) {
      setMsg({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const supplier = inv?.suppliers.find((s) => s.key === sel) ?? inv?.suppliers[0];
  useEffect(() => {
    if (supplier && inv) setQty(Math.max(supplier.minOrderUnits, Math.ceil(inv.perDay * 14)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supplier?.key, inv?.perDay]);

  if (!inv) return <div className="gpage">{data.error ? <Alert>{data.error}</Alert> : <Spinner />}</div>;
  if (!inv.stocked) return <div className="gpage"><Alert kind="info">Deine Branche verkauft Dienstleistungen und braucht kein Warenlager.</Alert></div>;
  const unit = supplier ? purchaseUnitCents(inv.baseUnitCostCents, supplier, qty) : 0;
  const open = inv.orders.filter((o) => o.status === 'ORDERED' || o.status === 'DELIVERED');
  const done = inv.orders.filter((o) => o.status === 'PAID' || o.status === 'CANCELLED');

  return (
    <div className="gpage">
      <PageHeader
        title="Einkauf & Lager"
        subtitle="Ohne Ware kein Verkauf: Kaufe bei Lieferanten ein, vergleiche Preis, Mindestmenge, Lieferzeit und Zahlungsziel. Zu wenig Bestand kostet Kunden und Ruf, zu viel bindet Geld."
      />
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      {inv.stockUnits === 0 && <Alert>Das Lager ist leer – im Moment kannst du nichts verkaufen.</Alert>}
      <div className="kpis">
        <Kpi label="Bestand" value={inv.stockUnits.toLocaleString('de-DE')} sub={inv.unitLabel} tone={inv.stockUnits === 0 ? 'danger' : inv.stockUnits <= inv.reorderPoint ? 'warn' : undefined} />
        <Kpi label="Reichweite" value={`${inv.coverageDays.toLocaleString('de-DE')} Tage`} sub={`bei bis zu ${inv.perDay.toLocaleString('de-DE')} Verkäufen am Tag`} tone={inv.coverageDays < 3 ? 'warn' : undefined} />
        <Kpi label="Lagerwert" value={<Money cents={inv.stockValueCents} />} sub={`Warenqualität ${inv.quality}/100`} />
        <Kpi label="Offene Lieferantenrechnungen" value={<Money cents={inv.openPayablesCents} />} sub={inv.stockoutUnitsMonth ? `${inv.stockoutUnitsMonth} Kunden ohne Ware diesen Monat` : 'keine Fehlmengen diesen Monat'} tone={inv.stockoutUnitsMonth ? 'warn' : undefined} />
      </div>
      {inv.spoilagePerDay > 0 && <Alert kind="info">Verderbliche Ware: Täglich verderben etwa {(inv.spoilagePerDay * 100).toLocaleString('de-DE')} % des Bestands. Lieber öfter kleine Mengen kaufen.</Alert>}

      <Card title="Lieferanten vergleichen">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th />
                <th>Lieferant</th>
                <th className="num">Preis je Einheit</th>
                <th className="num">Mindestmenge</th>
                <th>Lieferzeit</th>
                <th>Zahlung</th>
                <th>Zuverlässigkeit</th>
                <th>Qualität</th>
                <th>Mengenrabatt</th>
              </tr>
            </thead>
            <tbody>
              {inv.suppliers.map((s) => (
                <tr key={s.key} className={sel === s.key ? 'is-selected' : ''} onClick={() => setSel(s.key)} style={{ cursor: 'pointer' }}>
                  <td>
                    <input type="radio" checked={sel === s.key} onChange={() => setSel(s.key)} aria-label={s.name} />
                  </td>
                  <td>
                    <strong>{s.name}</strong> {inv.blocked.includes(s.key) && <StatusPill tone="danger">Lieferstopp</StatusPill>}
                    <div className="small text-2">
                      {s.kindLabel} · {s.note}
                    </div>
                  </td>
                  <td className="num">
                    <Money cents={purchaseUnitCents(inv.baseUnitCostCents, s, s.minOrderUnits)} />
                  </td>
                  <td className="num">{s.minOrderUnits.toLocaleString('de-DE')}</td>
                  <td>
                    {s.leadDays[0]}–{s.leadDays[1]} Tage
                  </td>
                  <td>{terms(s)}</td>
                  <td>{Math.round(s.reliability * 100)} %</td>
                  <td>{s.quality}/100</td>
                  <td className="small">{s.tiers.length ? s.tiers.map((t) => `ab ${t.fromUnits.toLocaleString('de-DE')}: −${t.bp / 100} %`).join(', ') : 'keiner'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {supplier && (
          <div className="subcard">
            <h4>Bestellen bei {supplier.name}</h4>
            <div className="row gap wrap">
              <Field label="Menge">
                <input type="number" min={supplier.minOrderUnits} value={qty} onChange={(e) => setQty(Math.max(0, Math.round(Number(e.target.value) || 0)))} />
              </Field>
              <div className="small">
                <div>
                  {qty.toLocaleString('de-DE')} × {euro(unit)} = <strong>{euro(unit * qty)}</strong> netto
                  {discountBpFor(supplier, qty) > 0 && <span className="pos"> (−{discountBpFor(supplier, qty) / 100} % Mengenrabatt)</span>}
                </div>
                <div className="text-2">
                  reicht für ca. {inv.perDay > 0 ? Math.round(qty / inv.perDay) : '–'} Verkaufstage · {terms(supplier)}
                </div>
              </div>
              <button
                className="btn btn--primary"
                disabled={busy || qty < supplier.minOrderUnits || inv.blocked.includes(supplier.key)}
                onClick={() => void run('/orders', { supplierKey: supplier.key, units: qty }, supplier.paymentDays === 0 ? `Vorkasse: ${euro(Math.round(unit * qty * 1.19))} brutto werden sofort abgebucht. Bestellen?` : undefined)}
              >
                Bestellen
              </button>
            </div>
            {qty > 0 && qty < supplier.minOrderUnits && <p className="small neg">Mindestmenge: {supplier.minOrderUnits.toLocaleString('de-DE')}</p>}
          </div>
        )}
      </Card>

      <AutoReorder inv={inv} busy={busy} onSave={(b) => void run('/settings', b)} />

      <Card title={`Offene Bestellungen & Rechnungen (${open.length})`}>
        {open.length === 0 ? <p className="text-2 small">Nichts offen.</p> : <OrderTable orders={open} busy={busy} run={run} />}
      </Card>
      {done.length > 0 && (
        <Card title="Letzte 90 Tage">
          <OrderTable orders={done} busy={busy} run={run} />
        </Card>
      )}
    </div>
  );
}

function AutoReorder({ inv, busy, onSave }: { inv: InventoryDto; busy: boolean; onSave: (b: { autoReorder: boolean; reorderPoint: number; reorderQty: number; supplierKey: string }) => void }) {
  const [auto, setAuto] = useState(inv.autoReorder);
  const [point, setPoint] = useState(inv.reorderPoint);
  const [qty, setQty] = useState(inv.reorderQty);
  const [key, setKey] = useState(inv.supplierKey);
  const s = inv.suppliers.find((x) => x.key === key);
  return (
    <Card title="Automatische Nachbestellung">
      <p className="small text-2">Fällt der Bestand (inkl. bestellter Ware) unter den Meldebestand, wird automatisch nachbestellt. Plane den Meldebestand so, dass er die Lieferzeit überbrückt.</p>
      <div className="grid3">
        <Field label="Lieferant">
          <select value={key} onChange={(e) => setKey(e.target.value)}>
            {inv.suppliers.map((x) => (
              <option key={x.key} value={x.key}>
                {x.name} ({x.leadDays[1]} Tage, {terms(x)})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Meldebestand" hint={s ? `Empfehlung: ${Math.ceil(inv.perDay * (s.leadDays[1] + 3))}` : undefined}>
          <input type="number" min={0} value={point} onChange={(e) => setPoint(Math.max(0, Math.round(Number(e.target.value) || 0)))} />
        </Field>
        <Field label="Bestellmenge" hint={s ? `mind. ${s.minOrderUnits}` : undefined}>
          <input type="number" min={0} value={qty} onChange={(e) => setQty(Math.max(0, Math.round(Number(e.target.value) || 0)))} />
        </Field>
      </div>
      <div className="row gap">
        <label className="check">
          <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Automatisch nachbestellen
        </label>
        <button className="btn" disabled={busy} onClick={() => onSave({ autoReorder: auto, reorderPoint: point, reorderQty: qty, supplierKey: key })}>
          Speichern
        </button>
      </div>
    </Card>
  );
}

function OrderTable({ orders, busy, run }: { orders: PurchaseOrderDto[]; busy: boolean; run: (p: string, b?: unknown, c?: string) => Promise<void> }) {
  const g = useGame();
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Bestellt</th>
            <th>Lieferant</th>
            <th className="num">Menge</th>
            <th className="num">Brutto</th>
            <th>Lieferung</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {orders.map((o) => (
            <tr key={o.id}>
              <td>
                {g.dayLabel(o.orderedGameDay)}
                {o.auto && <div className="small text-2">automatisch</div>}
              </td>
              <td>{o.supplierName}</td>
              <td className="num">
                {o.deliveredUnits < o.units && o.deliveredUnits > 0 ? `${o.deliveredUnits.toLocaleString('de-DE')} / ` : ''}
                {o.units.toLocaleString('de-DE')}
              </td>
              <td className="num">
                <Money cents={o.grossCents} />
              </td>
              <td>{o.deliveredGameDay != null ? `geliefert ${g.dayLabel(o.deliveredGameDay)}` : `erwartet ${g.dayLabel(o.expectedGameDay)}`}</td>
              <td>
                <StatusPill tone={o.dunningLevel ? 'danger' : O_STATUS[o.status].tone}>{o.dunningLevel ? `${o.dunningLevel}. Mahnung` : O_STATUS[o.status].label}</StatusPill>
                {o.status === 'DELIVERED' && o.dueGameDay != null && <div className="small text-2">fällig {g.dayLabel(o.dueGameDay)}</div>}
                {o.prepaid && <div className="small text-2">Vorkasse</div>}
              </td>
              <td>
                {o.status === 'DELIVERED' && (
                  <button className="btn btn--sm" disabled={busy} onClick={() => void run(`/orders/${o.id}/pay`)}>
                    Jetzt zahlen
                  </button>
                )}
                {o.status === 'ORDERED' && g.state.gameDay - o.orderedGameDay <= 2 && (
                  <button className="btn btn--sm btn--ghost" disabled={busy} onClick={() => void run(`/orders/${o.id}/cancel`, undefined, o.prepaid ? 'Stornieren? Bei Vorkasse behält der Lieferant 10 % Stornogebühr.' : 'Bestellung stornieren?')}>
                    Stornieren
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

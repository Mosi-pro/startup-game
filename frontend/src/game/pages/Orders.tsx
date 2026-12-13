import { useEffect, useMemo, useRef, useState } from 'react';
import { CREDIT_CHECK_NET_CENTS, PAYMENT_TERMS, type CustomerDealDto } from '@startup-sim/shared';
import { api } from '../../api/client';
import { useAsync } from '../../state/useAsync';
import { useGame } from '../GameContext';
import { EuroInput, Kpi, Money, PageHeader, StatusPill, euro } from '../widgets';
import { Alert, Card, Field, Spinner } from '../../components/ui';

const STATUS: Record<CustomerDealDto['status'], { label: string; tone: 'ok' | 'warn' | 'danger' | 'info' | 'off' }> = {
  OPEN: { label: 'Verhandlung', tone: 'warn' },
  ACTIVE: { label: 'In Lieferung', tone: 'info' },
  INVOICED: { label: 'Rechnung offen', tone: 'info' },
  PAID: { label: 'Bezahlt', tone: 'ok' },
  DECLINED: { label: 'Abgelehnt', tone: 'off' },
  LOST: { label: 'Verloren', tone: 'off' },
  EXPIRED: { label: 'Verfallen', tone: 'off' },
  DEFAULTED: { label: 'Ausgefallen', tone: 'danger' },
};

const pct = (v: number) => `${v.toLocaleString('de-DE', { maximumFractionDigits: 1 })} %`;

export function Orders() {
  const g = useGame();
  const [selected, setSelected] = useState<string | null>(null);
  const data = useAsync(() => api<{ deals: CustomerDealDto[] }>('GET', `/worlds/${g.worldId}/game/deals`).then((r) => r.deals), [g.worldId, g.dayTick]);
  const deals = data.data ?? [];
  const open = deals.filter((d) => d.status === 'OPEN' && d.daysLeft >= 0);
  const active = deals.filter((d) => d.status === 'ACTIVE');
  const invoiced = deals.filter((d) => d.status === 'INVOICED');
  const closed = deals.filter((d) => !['OPEN', 'ACTIVE', 'INVOICED'].includes(d.status) || (d.status === 'OPEN' && d.daysLeft < 0));
  const current = deals.find((d) => d.id === selected) ?? open[0] ?? active[0] ?? invoiced[0] ?? null;

  const receivables = invoiced.reduce((a, d) => a + (d.invoiceGrossCents ?? 0), 0);
  const won = deals.filter((d) => ['ACTIVE', 'INVOICED', 'PAID'].includes(d.status));
  const volume = won.reduce((a, d) => a + (d.agreedUnitCents ?? 0) * d.units, 0);

  return (
    <div className="gpage">
      <PageHeader
        title="Kunden & Aufträge"
        subtitle="Geschäftskunden fragen größere Mengen an. Verhandle Preis, Zahlungsziel und Lieferzeit – aber prüfe, ob deine Kapazität reicht und ob der Kunde zahlen kann."
      />
      <div className="kpis">
        <Kpi label="Neue Anfragen" value={open.length} tone={open.length ? 'warn' : undefined} sub={open.length ? 'warten auf deine Antwort' : 'neue kommen mit gutem Ruf und Marketing'} />
        <Kpi label="In Lieferung" value={active.length} sub={active.length ? 'belegen deine Kapazität vorrangig' : 'keine laufenden Aufträge'} />
        <Kpi label="Offene Forderungen" value={<Money cents={receivables} />} sub={`${invoiced.length} Rechnung(en) unterwegs`} />
        <Kpi label="Gewonnenes Auftragsvolumen" value={<Money cents={volume} />} sub={`${won.length} Auftrag/Aufträge netto`} />
      </div>

      {data.loading && !data.data && <Spinner />}
      {data.error && <Alert>{data.error}</Alert>}

      {data.data && deals.length === 0 && (
        <Card>
          <p className="text-2">
            Noch keine Anfragen. Geschäftskunden melden sich, sobald dein Betrieb läuft – je besser dein Ruf und je höher dein Marketingbudget, desto häufiger. Im Schnitt kommt etwa eine Anfrage pro Woche.
          </p>
        </Card>
      )}

      {deals.length > 0 && (
        <div className="deals">
          <div className="deals__list">
            <DealGroup title="Neue Anfragen" items={open} current={current} onSelect={setSelected} />
            <DealGroup title="In Lieferung" items={active} current={current} onSelect={setSelected} />
            <DealGroup title="Rechnung offen" items={invoiced} current={current} onSelect={setSelected} />
            <DealGroup title="Abgeschlossen" items={closed} current={current} onSelect={setSelected} />
          </div>
          <div className="deals__detail">{current && <DealDetail
                key={current.id}
                d={current}
                onChanged={() => {
                  // Bearbeiteten Vorgang ausgewählt lassen, auch wenn er die Gruppe wechselt
                  setSelected(current.id);
                  void Promise.all([data.reload(), g.reload()]);
                }}
              />}</div>
        </div>
      )}
    </div>
  );
}

function DealGroup({ title, items, current, onSelect }: { title: string; items: CustomerDealDto[]; current: CustomerDealDto | null; onSelect: (id: string) => void }) {
  if (items.length === 0) return null;
  return (
    <div className="deals__group">
      <div className="deals__group-title">
        {title} <span className="muted">({items.length})</span>
      </div>
      {items.map((d) => (
        <button key={d.id} type="button" className={`deal-item ${current?.id === d.id ? 'is-active' : ''}`} onClick={() => onSelect(d.id)}>
          <div className="deal-item__top">
            <span className="deal-item__name">{d.customerName}</span>
            <StatusPill tone={STATUS[d.status].tone}>{STATUS[d.status].label}</StatusPill>
          </div>
          <div className="deal-item__meta">
            {d.units.toLocaleString('de-DE')} × {d.unitLabel} · {d.customerKindLabel}
            {d.status === 'OPEN' && <span className={d.daysLeft <= 1 ? 'neg' : ''}> · noch {Math.max(0, d.daysLeft)} Tag(e)</span>}
          </div>
          <div className="deal-item__value">
            <Money cents={(d.agreedUnitCents ?? d.customerOfferUnitCents) * d.units} />
          </div>
        </button>
      ))}
    </div>
  );
}

function DealDetail({ d, onChanged }: { d: CustomerDealDto; onChanged: () => void }) {
  const g = useGame();
  const [price, setPrice] = useState(Math.max(d.customerOfferUnitCents, d.listPriceCents));
  const [payment, setPayment] = useState<number>(d.wantedPaymentDays);
  const [delivery, setDelivery] = useState<number>(d.maxDeliveryDays);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'success' | 'error' | 'info'; text: string } | null>(null);
  useEffect(() => setMsg(null), [d.id]);
  const chatRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (chatRef.current) chatRef.current.scrollTop = chatRef.current.scrollHeight;
  }, [d.log.length]);

  const calc = useMemo(() => {
    const revenue = price * d.units;
    const material = d.unitCostCents * d.units;
    const contribution = revenue - material;
    return { revenue, material, contribution, margin: revenue > 0 ? (contribution / revenue) * 100 : 0, vsList: d.listPriceCents > 0 ? (price / d.listPriceCents - 1) * 100 : 0 };
  }, [price, d.units, d.unitCostCents, d.listPriceCents]);

  const call = async (path: string, body: object = {}) => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ result?: string; message?: string }>('POST', `/worlds/${g.worldId}/game/deals/${d.id}/${path}`, body);
      const kind = r.result === 'WALKAWAY' ? 'error' : r.result === 'COUNTER' ? 'info' : 'success';
      if (r.message) setMsg({ kind, text: r.message });
      onChanged();
    } catch (e) {
      setMsg({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const isOpen = d.status === 'OPEN' && d.daysLeft >= 0;
  const tooFast = delivery < d.minDeliveryDays;

  return (
    <Card
      title={
        <span>
          {d.customerName} <span className="muted small">· {d.customerKindLabel}</span>
        </span>
      }
      actions={<StatusPill tone={STATUS[d.status].tone}>{STATUS[d.status].label}</StatusPill>}
    >
      <p className="text-2 small">Ansprechpartner: {d.contactName}</p>
      <div className="deal-facts">
        <div>
          <span>Menge</span>
          <strong>
            {d.units.toLocaleString('de-DE')} × {d.unitLabel}
          </strong>
        </div>
        <div>
          <span>{d.agreedUnitCents != null ? 'Vereinbarter Preis' : 'Angebot des Kunden'}</span>
          <strong>
            {euro(d.agreedUnitCents ?? d.customerOfferUnitCents)} <span className="muted small">je Einheit</span>
          </strong>
        </div>
        <div>
          <span>Auftragswert netto</span>
          <strong>
            <Money cents={(d.agreedUnitCents ?? d.customerOfferUnitCents) * d.units} />
          </strong>
        </div>
        <div>
          <span>Zahlungsziel</span>
          <strong>{d.agreedPaymentDays ?? d.wantedPaymentDays} Tage</strong>
        </div>
        <div>
          <span>{d.agreedDeliveryDays != null ? 'Liefertermin' : 'Lieferung spätestens'}</span>
          <strong>{d.deliveryDueGameDay != null ? g.dayLabel(d.deliveryDueGameDay) : `in ${d.maxDeliveryDays} Tagen`}</strong>
        </div>
        <div>
          <span>Bonität</span>
          <strong>
            {d.rating ? (
              <span className={d.rating === 'D' ? 'neg' : d.rating === 'C' ? 'warn-text' : ''}>
                {d.rating} · {d.ratingLabel} ({pct((d.defaultRiskBp ?? 0) / 100)} Ausfall)
              </span>
            ) : (
              <span className="muted">unbekannt</span>
            )}
          </strong>
        </div>
      </div>

      {isOpen && (
        <div className="mood">
          <div className="mood__row">
            <span>Stimmung: {d.moodLabel}</span>
            <span className="muted small">
              noch {d.patience} Verhandlungsrunde(n) · Anfrage verfällt {d.daysLeft === 0 ? 'heute' : `in ${d.daysLeft} Tag(en)`}
            </span>
          </div>
          <div className="meter">
            <div className={`meter__bar ${d.mood < 30 ? 'is-danger' : d.mood < 55 ? 'is-warn' : ''}`} style={{ width: `${Math.max(3, d.mood)}%` }} />
          </div>
        </div>
      )}

      {d.status === 'ACTIVE' && (
        <div className="mood">
          <div className="mood__row">
            <span>
              Geliefert: {d.deliveredUnits.toLocaleString('de-DE')} von {d.units.toLocaleString('de-DE')}
            </span>
            <span className={`small ${d.deliveryDueGameDay != null && d.deliveryDueGameDay < g.state.gameDay ? 'neg' : 'muted'}`}>
              {d.deliveryDueGameDay != null && d.deliveryDueGameDay < g.state.gameDay ? 'Lieferverzug – Vertragsstrafe 0,5 % je Tag (max. 5 %)' : `Termin ${g.dayLabel(d.deliveryDueGameDay)}`}
            </span>
          </div>
          <div className="meter">
            <div className="meter__bar" style={{ width: `${(d.deliveredUnits / d.units) * 100}%` }} />
          </div>
          <p className="muted small top-gap-sm">Aufträge haben Vorrang: Solange geliefert wird, bleibt weniger Kapazität für Laufkundschaft.</p>
        </div>
      )}

      {d.status === 'INVOICED' && (
        <Alert kind="info">
          Rechnung über <strong>{euro(d.invoiceGrossCents ?? 0)}</strong> brutto gestellt{d.penaltyCents > 0 ? ` (abzüglich Vertragsstrafe ${euro(d.penaltyCents)})` : ''}. Fällig am {g.dayLabel(d.paymentDueGameDay)}. Die Umsatzsteuer schuldest du bereits jetzt.
        </Alert>
      )}

      <div className="chat" ref={chatRef}>
        {d.log.map((e, i) => (
          <div key={i} className={`chat__msg chat__msg--${e.by.toLowerCase()}`}>
            <div className="chat__who">
              {e.by === 'KUNDE' ? d.contactName : e.by === 'DU' ? 'Du' : 'Vorgang'} · {g.dayLabel(e.gameDay)}
            </div>
            <div className="chat__text">{e.text}</div>
          </div>
        ))}
      </div>

      {isOpen && (
        <div className="offer-box">
          <div className="offer-box__grid">
            <Field label="Dein Preis je Einheit (netto)" hint={`Dein Listenpreis: ${euro(d.listPriceCents)} · Materialkosten: ${euro(d.unitCostCents)}`}>
              <EuroInput cents={price} onChange={setPrice} min={1} />
              <div className="row gap-sm top-gap-sm">
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setPrice(d.customerOfferUnitCents)}>
                  Kundenangebot
                </button>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setPrice(Math.round((d.customerOfferUnitCents * 1.08) / 100) * 100)}>
                  +8 %
                </button>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setPrice(d.listPriceCents)}>
                  Listenpreis
                </button>
              </div>
            </Field>
            <Field label="Zahlungsziel" hint={`Der Kunde wünscht ${d.wantedPaymentDays} Tage. Längeres Ziel = mehr Spielraum beim Preis, aber später Geld.`}>
              <select value={payment} onChange={(e) => setPayment(Number(e.target.value))}>
                {PAYMENT_TERMS.map((t) => (
                  <option key={t} value={t}>
                    {t === 0 ? 'Sofort (Vorkasse)' : `${t} Tage`}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Lieferzeit (Tage)" hint={`Bei voller Kapazität brauchst du mind. ${d.minDeliveryDays} Tage. Kunde: höchstens ${d.maxDeliveryDays} Tage.`}>
              <input type="number" min={1} max={365} value={delivery} onChange={(e) => setDelivery(Math.max(1, Number(e.target.value) || 1))} />
            </Field>
          </div>
          <div className="offer-calc">
            <div>
              <span>Auftragswert</span>
              <Money cents={calc.revenue} strong />
            </div>
            <div>
              <span>Material</span>
              <Money cents={-calc.material} />
            </div>
            <div>
              <span>Deckungsbeitrag</span>
              <Money cents={calc.contribution} strong />
            </div>
            <div>
              <span>Marge</span>
              <strong className={calc.margin < 0 ? 'neg' : ''}>{pct(calc.margin)}</strong>
            </div>
            <div>
              <span>ggü. Listenpreis</span>
              <strong>{calc.vsList >= 0 ? '+' : ''}{pct(calc.vsList)}</strong>
            </div>
          </div>
          {price < d.unitCostCents && <Alert kind="warning">Zu diesem Preis verlierst du an jeder Einheit Geld.</Alert>}
          {tooFast && <Alert kind="warning">Diese Lieferzeit schaffst du selbst bei voller Auslastung nicht – es droht eine Vertragsstrafe und der Ruf leidet.</Alert>}
          {delivery > d.maxDeliveryDays && <Alert kind="warning">Der Kunde braucht die Lieferung spätestens in {d.maxDeliveryDays} Tagen.</Alert>}
          <div className="row gap wrap top-gap">
            <button className="btn btn--primary" disabled={busy} onClick={() => void call('offer', { unitPriceCents: price, paymentDays: payment, deliveryDays: delivery })}>
              Angebot senden
            </button>
            <button className="btn btn--secondary" disabled={busy} onClick={() => void call('accept', { deliveryDays: Math.min(d.maxDeliveryDays, Math.max(delivery, 1)) })}>
              Kundenangebot annehmen ({euro(d.customerOfferUnitCents)})
            </button>
            {!d.creditChecked && (
              <button className="btn btn--ghost" disabled={busy} onClick={() => void call('credit-check')} title="Auskunft der Creditum Auskunftei">
                Bonität prüfen ({euro(Math.round(CREDIT_CHECK_NET_CENTS * 1.19))})
              </button>
            )}
            <div className="grow" />
            <button className="btn btn--ghost" disabled={busy} onClick={() => void call('decline')}>
              Absagen
            </button>
          </div>
        </div>
      )}
      {!isOpen && (d.status === 'ACTIVE' || d.status === 'INVOICED') && !d.creditChecked && (
        <div className="top-gap">
          <button className="btn btn--ghost btn--sm" disabled={busy} onClick={() => void call('credit-check')}>
            Bonität prüfen ({euro(Math.round(CREDIT_CHECK_NET_CENTS * 1.19))})
          </button>
        </div>
      )}
      {msg && (
        <div className="top-gap">
          <Alert kind={msg.kind}>{msg.text}</Alert>
        </div>
      )}
    </Card>
  );
}

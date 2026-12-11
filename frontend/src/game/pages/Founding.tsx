import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { INDUSTRY_ECONOMICS, capacityPerDay, expectedDemand, referencePriceCents, unitCostCents, type LegalFormChoice } from '@startup-sim/shared';
import { api } from '../../api/client';
import { useGame } from '../GameContext';
import { EuroInput, Money, PageHeader, euro } from '../widgets';
import { Alert, Card, Field, Spinner } from '../../components/ui';

const FORMS: { id: LegalFormChoice; title: string; liability: string; text: string; pros: string[]; cons: string[] }[] = [
  {
    id: 'EINZELUNTERNEHMEN',
    title: 'Einzelunternehmen',
    liability: 'Unbeschränkte persönliche Haftung',
    text: 'Schnellster und günstigster Start: nur Gewerbeanmeldung. Gewinne unterliegen deiner Einkommensteuer.',
    pros: ['Gewerbeanmeldung genügt', 'Gewerbesteuer-Freibetrag 24.500 €', 'Kleinunternehmerregelung möglich', 'Privatentnahmen jederzeit'],
    cons: ['Haftung mit dem Privatvermögen', 'Einkommensteuer bis 45 %', 'Krankenversicherung selbst zahlen'],
  },
  {
    id: 'UG',
    title: 'UG (haftungsbeschränkt)',
    liability: 'Haftung beschränkt auf das Gesellschaftsvermögen',
    text: 'Kapitalgesellschaft ab 1 € Stammkapital. Notar (Musterprotokoll) und Handelsregister nötig.',
    pros: ['Haftungsbeschränkung', 'Körperschaftsteuer nur 15 %', 'Seriöser Auftritt'],
    cons: ['Notar- und Registerkosten', 'Kein Gewerbesteuer-Freibetrag', 'Geld nur über Gehalt/Ausschüttung', 'Transparenzregister, IHK-Beitrag'],
  },
  {
    id: 'GMBH',
    title: 'GmbH',
    liability: 'Haftung beschränkt auf das Gesellschaftsvermögen',
    text: 'Klassische Kapitalgesellschaft mit 25.000 € Stammkapital (mind. 12.500 € einzuzahlen).',
    pros: ['Höchste Bonität bei Banken und Kunden', 'Körperschaftsteuer nur 15 %', 'Haftungsbeschränkung'],
    cons: ['Hoher Kapitalbedarf', 'Notar mit individueller Satzung', 'Kein Gewerbesteuer-Freibetrag'],
  },
];

export function Founding() {
  const g = useGame();
  const nav = useNavigate();
  const cat = g.catalog;
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<LegalFormChoice>('EINZELUNTERNEHMEN');
  const [industryId, setIndustryId] = useState('beratung');
  const [cityId, setCityId] = useState('berlin');
  const [name, setName] = useState('');
  const [capital, setCapital] = useState(500_000);
  const [ku, setKu] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const industry = cat?.industries.find((i) => i.id === industryId);
  const city = cat?.cities.find((c) => c.id === cityId);
  const eco = INDUSTRY_ECONOMICS[industryId];

  // Marktpotenzial – wird komplett auf diesem PC berechnet
  const potential = useMemo(() => {
    if (!industry || !city || !eco) return null;
    const price = referencePriceCents(industryId, city.purchasingPower);
    let units = 0;
    for (let wd = 0; wd < 7; wd++) {
      units += expectedDemand({ industryId, grossMarginBp: industry.grossMarginBp, priceCents: price, marketingMonthlyCents: 30_000, reputation: 250, cityPopulation: city.population, purchasingPower: city.purchasingPower, demandIndex: 100, competitors: 0, weekday: wd });
    }
    const monthUnits = Math.min((units / 7) * 30.4, capacityPerDay(industryId) * 30.4);
    const revenue = monthUnits * price;
    const cost = monthUnits * unitCostCents(industryId, industry.grossMarginBp);
    return { price, monthUnits, revenue, gross: revenue - cost, capacity: capacityPerDay(industryId) };
  }, [industry, city, eco, industryId]);

  if (!cat) return <Spinner />;
  const costs = cat.legalForms[form];
  const effCapital = form === 'EINZELUNTERNEHMEN' ? 0 : capital;
  const fees = costs.notaryCents + (form === 'EINZELUNTERNEHMEN' ? city?.tradeRegFeeCents ?? 0 : 0);
  const needed = fees + effCapital;
  const enough = g.state.privateBalanceCents >= needed;
  const suffix = form === 'EINZELUNTERNEHMEN' ? 'e. K.' : form === 'UG' ? 'UG (haftungsbeschränkt)' : 'GmbH';

  const submit = async () => {
    setErr(null);
    setBusy(true);
    try {
      await api('POST', `/worlds/${g.worldId}/game/company`, { name, legalForm: form, industryId, cityId, capitalCents: effCapital, kleinunternehmer: ku });
      await g.reload();
      nav(`/welten/${g.worldId}/behoerden`);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const STEPS = ['Rechtsform', 'Branche', 'Standort', 'Firma & Kapital', 'Prüfen & gründen'];

  return (
    <div className="gpage">
      <PageHeader title="Unternehmen gründen" subtitle="Alle Kosten werden real von deinem Privatkonto abgebucht. Behörden brauchen Bearbeitungszeit." />
      <ol className="stepper">
        {STEPS.map((s, i) => (
          <li key={s} className={i === step ? 'active' : i < step ? 'done' : ''}>
            <button className="linklike" onClick={() => i < step && setStep(i)} disabled={i > step}>
              <span className="stepper__n">{i + 1}</span> {s}
            </button>
          </li>
        ))}
      </ol>

      {step === 0 && (
        <div className="choice-grid">
          {FORMS.map((f) => {
            const fc = cat.legalForms[f.id];
            return (
              <button key={f.id} className={`choice ${form === f.id ? 'choice--active' : ''}`} onClick={() => setForm(f.id)}>
                <div className="choice__title">{f.title}</div>
                <div className="choice__meta">{f.liability}</div>
                <p className="text-2 small">{f.text}</p>
                <ul className="proscons">
                  {f.pros.map((p) => (
                    <li key={p} className="pro">{p}</li>
                  ))}
                  {f.cons.map((p) => (
                    <li key={p} className="con">{p}</li>
                  ))}
                </ul>
                <div className="choice__foot">
                  Gründungskosten: {f.id === 'EINZELUNTERNEHMEN' ? 'Gewerbeanmeldung 20–45 €' : `Notar ${euro(fc.notaryCents)} + Register ${euro(fc.registerCents)}`}
                  {fc.minCapitalCents > 1000 && <> · Kapital ab {euro(fc.minCapitalCents)}</>}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {step === 1 && (
        <Card title="Branche wählen">
          <div className="industry-layout">
            <div className="industry-list">
              {cat.industries.map((i) => (
                <button key={i.id} className={`industry-item ${i.id === industryId ? 'active' : ''}`} onClick={() => setIndustryId(i.id)}>
                  <span>{i.name}</span>
                  <span className="muted small">{i.category}</span>
                </button>
              ))}
            </div>
            {industry && eco && (
              <div className="industry-detail">
                <h3>{industry.name}</h3>
                <p className="text-2">{industry.description}</p>
                <dl className="kv">
                  <dt>Typischer Preis</dt>
                  <dd>
                    {euro(eco.ticketCents)} netto je {eco.unitLabel}
                  </dd>
                  <dt>Kapazität allein</dt>
                  <dd>{capacityPerDay(industryId) >= 1 ? `${capacityPerDay(industryId).toLocaleString('de-DE')} ${eco.unitLabel} pro Tag` : `ca. 1 ${eco.unitLabel} alle ${Math.round(1 / capacityPerDay(industryId))} Tage`}</dd>
                  <dt>Wareneinsatz</dt>
                  <dd>{euro(unitCostCents(industryId, industry.grossMarginBp))} je Einheit</dd>
                  <dt>Umsatzsteuer</dt>
                  <dd>{eco.vatExempt ? 'steuerfrei (§ 4 UStG), kein Vorsteuerabzug' : eco.vatRateBp === 0 ? '0 % (Vorsteuerabzug möglich)' : `${eco.vatRateBp / 100} %`}</dd>
                  <dt>Regulierung</dt>
                  <dd>{'●'.repeat(industry.regulation)}{'○'.repeat(5 - industry.regulation)} (Versicherung {euro(1500 * industry.regulation)}/Monat)</dd>
                  <dt>Wochenende</dt>
                  <dd>{eco.weekend === 'closed' ? 'kein Geschäft (B2B)' : eco.weekend === 'peak' ? 'Hauptgeschäft' : 'normales Geschäft'}</dd>
                </dl>
              </div>
            )}
          </div>
        </Card>
      )}

      {step === 2 && (
        <Card title="Standort wählen">
          <table className="table table--hover">
            <thead>
              <tr>
                <th>Stadt</th>
                <th>Bundesland</th>
                <th className="right">Einwohner</th>
                <th className="right">Kaufkraft</th>
                <th className="right">Gewerbesteuer-Hebesatz</th>
                <th className="right">Gewerbeanmeldung</th>
              </tr>
            </thead>
            <tbody>
              {cat.cities.map((c) => (
                <tr key={c.id} className={c.id === cityId ? 'selected' : ''} onClick={() => setCityId(c.id)}>
                  <td>
                    <input type="radio" checked={c.id === cityId} onChange={() => setCityId(c.id)} className="radio" /> {c.name}
                  </td>
                  <td className="muted">{c.region}</td>
                  <td className="right num">{c.population.toLocaleString('de-DE')}</td>
                  <td className="right num">{c.purchasingPower}</td>
                  <td className="right num">{c.tradeTaxRate} %</td>
                  <td className="right num">{euro(c.tradeRegFeeCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small top-gap">Größere Städte bieten mehr Kunden, höhere Kaufkraft erlaubt höhere Preise. Der Hebesatz bestimmt die Gewerbesteuer.</p>
        </Card>
      )}

      {step === 3 && (
        <Card title="Firma und Kapital">
          <div className="form" style={{ maxWidth: 560 }}>
            <Field label="Firmenname" hint={name ? `Eintragung als „${name.trim()} ${suffix}“` : 'z. B. Nordlicht Consulting'}>
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={50} autoFocus />
            </Field>
            {form !== 'EINZELUNTERNEHMEN' && (
              <Field label={form === 'GMBH' ? 'Einzuzahlendes Stammkapital (mind. 12.500 € von 25.000 €)' : 'Stammkapital (empfohlen: mind. 1.000 €)'} hint="Wird nach der Beurkundung von deinem Privatkonto auf das Geschäftskonto eingezahlt.">
                <EuroInput cents={capital} onChange={setCapital} min={form === 'GMBH' ? 12500 : 1} />
              </Field>
            )}
            <label className="check">
              <input type="checkbox" checked={ku} onChange={(e) => setKu(e.target.checked)} disabled={eco?.vatExempt} />
              <span>
                Kleinunternehmerregelung (§ 19 UStG) beantragen
                <span className="muted small block">Keine Umsatzsteuer auf Rechnungen, kein Vorsteuerabzug, keine Voranmeldungen. Nur bis 25.000 € Vorjahres- und 100.000 € laufendem Umsatz.</span>
              </span>
            </label>
          </div>
        </Card>
      )}

      {step === 4 && (
        <div className="grid-main">
          <Card title="Zusammenfassung">
            <dl className="kv">
              <dt>Firma</dt>
              <dd>
                <strong>
                  {name.trim()} {suffix}
                </strong>
              </dd>
              <dt>Branche</dt>
              <dd>{industry?.name}</dd>
              <dt>Sitz</dt>
              <dd>
                {city?.name} (Hebesatz {city?.tradeTaxRate} %)
              </dd>
              <dt>Umsatzsteuer</dt>
              <dd>{ku ? 'Kleinunternehmer' : 'Regelbesteuerung'}</dd>
            </dl>
            <table className="table">
              <tbody>
                {form === 'EINZELUNTERNEHMEN' ? (
                  <tr>
                    <td>Gebühr Gewerbeanmeldung</td>
                    <td className="right">
                      <Money cents={city?.tradeRegFeeCents ?? 0} />
                    </td>
                  </tr>
                ) : (
                  <>
                    <tr>
                      <td>Notarkosten inkl. USt</td>
                      <td className="right">
                        <Money cents={costs.notaryCents} />
                      </td>
                    </tr>
                    <tr>
                      <td>Stammkapital (geht auf das Geschäftskonto)</td>
                      <td className="right">
                        <Money cents={effCapital} />
                      </td>
                    </tr>
                    <tr>
                      <td className="muted">später: Handelsregister, Gewerbeanmeldung (vom Geschäftskonto)</td>
                      <td className="right muted">
                        <Money cents={costs.registerCents + (city?.tradeRegFeeCents ?? 0)} />
                      </td>
                    </tr>
                  </>
                )}
                <tr className="total">
                  <td>Benötigt vom Privatkonto</td>
                  <td className="right">
                    <Money cents={needed} strong />
                  </td>
                </tr>
                <tr>
                  <td className="muted">Dein Privatkonto</td>
                  <td className="right">
                    <Money cents={g.state.privateBalanceCents} />
                  </td>
                </tr>
              </tbody>
            </table>
            {!enough && <Alert>Dein Privatkonto reicht für diese Gründung nicht aus.</Alert>}
            <Alert>{err}</Alert>
          </Card>
          <Card title="Erste Einschätzung (auf deinem PC berechnet)">
            {potential && (
              <>
                <dl className="kv">
                  <dt>Marktpreis</dt>
                  <dd>
                    {euro(potential.price)} je {eco?.unitLabel}
                  </dd>
                  <dt>Erwartete Verkäufe</dt>
                  <dd>ca. {potential.monthUnits.toLocaleString('de-DE', { maximumFractionDigits: 1 })} pro Monat</dd>
                  <dt>Umsatz netto</dt>
                  <dd>ca. {euro(Math.round(potential.revenue))} / Monat</dd>
                  <dt>Rohertrag</dt>
                  <dd>ca. {euro(Math.round(potential.gross))} / Monat</dd>
                </dl>
                <p className="muted small">Annahmen: Startruf, 300 € Marketing im Monat, keine Konkurrenz in der Stadt. Fixkosten, Steuern und Lebenshaltung kommen hinzu.</p>
              </>
            )}
          </Card>
        </div>
      )}

      <div className="wizard-foot">
        <button className="btn" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
          Zurück
        </button>
        {step < 4 ? (
          <button className="btn btn--primary" onClick={() => setStep((s) => s + 1)} disabled={step === 3 && name.trim().length < 3}>
            Weiter
          </button>
        ) : (
          <button className="btn btn--primary" onClick={() => void submit()} disabled={busy || !enough || name.trim().length < 3}>
            {busy ? 'Wird gegründet …' : 'Verbindlich gründen'}
          </button>
        )}
      </div>
    </div>
  );
}

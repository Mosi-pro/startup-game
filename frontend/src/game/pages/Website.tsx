import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import {
  DOMAIN_MONTHLY_NET_CENTS,
  FONTS,
  HERO_IMAGES,
  HOSTING,
  PAYMENTS,
  TEMPLATES,
  sanitizeDomain,
  websiteQuality,
  type FontId,
  type HeroImage,
  type HostingPlan,
  type PaymentMethod,
  type TemplateId,
  type WebsiteConfig,
  type WebsiteDto,
} from '@startup-sim/shared';
import { api } from '../../api/client';
import { useAsync } from '../../state/useAsync';
import { useGame } from '../GameContext';
import { EuroInput, Kpi, Money, PageHeader, StatusPill, euro } from '../widgets';
import { Alert, Card, Field, Spinner } from '../../components/ui';

type Tab = 'design' | 'inhalt' | 'shop' | 'recht' | 'seo';
const TABS: { id: Tab; label: string }[] = [
  { id: 'design', label: 'Design' },
  { id: 'inhalt', label: 'Inhalte' },
  { id: 'shop', label: 'Onlineshop' },
  { id: 'recht', label: 'Rechtliches' },
  { id: 'seo', label: 'Google & SEO' },
];
const SECTION_LABEL: Record<keyof WebsiteConfig['sections'], string> = {
  about: 'Über uns',
  products: 'Angebot / Produkte',
  testimonials: 'Kundenstimmen',
  team: 'Team',
  contact: 'Kontakt',
  faq: 'Häufige Fragen',
  blog: 'Blog / Neuigkeiten',
};
const LEGAL_LABEL: Record<keyof WebsiteConfig['legal'], string> = {
  impressum: 'Impressum (§ 5 DDG)',
  datenschutz: 'Datenschutzerklärung (DSGVO)',
  cookieBanner: 'Cookie-Einwilligung',
  agb: 'AGB',
  widerruf: 'Widerrufsbelehrung',
};

export function Website() {
  const g = useGame();
  const c = g.state.company!;
  const data = useAsync(() => api<WebsiteDto>('GET', `/worlds/${g.worldId}/game/website`), [g.worldId, g.dayTick]);
  const [cfg, setCfg] = useState<WebsiteConfig | null>(null);
  const [hosting, setHosting] = useState<HostingPlan>('START');
  const [tab, setTab] = useState<Tab>('design');
  const [domain, setDomain] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'success' | 'error' | 'info'; text: string } | null>(null);
  const w = data.data;

  // Serverstand übernehmen, solange der Spieler nichts verändert hat
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (w && (!cfg || !dirty)) {
      setCfg(w.config);
      setHosting(w.hosting);
      if (!domain) setDomain(w.domain?.replace(/\.de$/, '') ?? sanitizeDomain(c.name));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w]);

  const devBonus = w?.devBonus ?? 0;
  const live = useMemo(() => (cfg ? websiteQuality(cfg, c.industryId, hosting, devBonus) : null), [cfg, hosting, c.industryId, devBonus]);

  if (!w || !cfg || !live) return <div className="gpage">{data.error ? <Alert>{data.error}</Alert> : <Spinner />}</div>;

  const set = (patch: Partial<WebsiteConfig>) => {
    setDirty(true);
    setCfg({ ...cfg, ...patch });
  };
  const run = async (fn: () => Promise<{ message: string }>) => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fn();
      setMsg({ kind: 'success', text: r.message });
      setDirty(false);
      await Promise.all([data.reload(), g.reload()]);
    } catch (e) {
      setMsg({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const base = `/worlds/${g.worldId}/game/website`;
  const save = () => run(() => api('POST', `${base}/save`, { config: cfg, hosting }));
  const monthly = HOSTING[hosting].monthlyNetCents + (w.domain ? DOMAIN_MONTHLY_NET_CENTS : 0);
  const byArea = live.items.reduce<Record<string, { p: number; m: number }>>((a, i) => {
    a[i.area] = { p: (a[i.area]?.p ?? 0) + i.points, m: (a[i.area]?.m ?? 0) + i.max };
    return a;
  }, {});

  return (
    <div className="gpage">
      <PageHeader
        title="Website & Onlineshop"
        subtitle="Gestalte deinen Auftritt im Baukasten, sichere dir eine Domain und gehe online. Eine gute Website steigert Bekanntheit und Anfragen – ein Shop bringt zusätzliche Onlinebestellungen."
        actions={
          <>
            <button className="btn" disabled={busy || !dirty} onClick={() => void save()}>
              {dirty ? 'Entwurf speichern' : 'Gespeichert'}
            </button>
            {w.published ? (
              <button className="btn btn--danger" disabled={busy} onClick={() => void run(() => api('POST', `${base}/unpublish`))}>
                Offline nehmen
              </button>
            ) : (
              <button
                className="btn btn--primary"
                disabled={busy || dirty || !w.domain}
                title={!w.domain ? 'Zuerst eine Domain registrieren' : dirty ? 'Zuerst speichern' : undefined}
                onClick={() => void run(() => api('POST', `${base}/publish`))}
              >
                Veröffentlichen
              </button>
            )}
          </>
        }
      />
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      <div className="kpis">
        <Kpi label="Status" value={w.published ? <StatusPill tone="ok">Online</StatusPill> : <StatusPill tone="off">Entwurf</StatusPill>} sub={w.published ? `${w.domain} seit ${g.dayLabel(w.publishedGameDay)}` : 'noch nicht sichtbar'} />
        <Kpi label="Qualität" value={`${live.score} / 100`} tone={live.score >= 70 ? 'ok' : live.score >= 45 ? 'warn' : 'danger'} sub={dirty ? 'Vorschau deiner Änderungen' : 'gespeicherter Stand'} />
        <Kpi label="Kosten / Monat" value={<Money cents={monthly} />} sub={`Hosting ${HOSTING[hosting].label}${w.domain ? ' + Domain' : ''}, netto`} />
        <Kpi label="Shop diesen Monat" value={`${w.stats.ordersMonth} Bestellungen`} sub={`${euro(w.stats.revenueMonthCents)} netto · ${w.stats.returnsMonth} Retouren`} />
      </div>
      {w.legalGaps.length > 0 && w.published && <Alert kind="warning">Abmahnrisiko: {w.legalGaps.join(', ')}. Abmahnkanzleien suchen gezielt nach solchen Lücken.</Alert>}

      <div className="webbuilder">
        <div className="webbuilder__panel">
          <div className="tabs">
            {TABS.map((x) => (
              <button key={x.id} type="button" className={`tabs__tab ${tab === x.id ? 'is-active' : ''}`} onClick={() => setTab(x.id)}>
                {x.label}
              </button>
            ))}
          </div>

          {tab === 'design' && (
            <>
              <Field label="Vorlage">
                <div className="tpl-grid">
                  {(Object.keys(TEMPLATES) as TemplateId[]).map((id) => (
                    <button key={id} type="button" className={`tpl ${cfg.template === id ? 'is-active' : ''}`} onClick={() => set({ template: id })}>
                      <span className={`tpl__thumb tpl__thumb--${TEMPLATES[id].layout}`} />
                      <strong>{TEMPLATES[id].label}</strong>
                      <span className="small text-2">{TEMPLATES[id].text}</span>
                    </button>
                  ))}
                </div>
              </Field>
              <div className="grid3">
                <Field label="Markenfarbe">
                  <input type="color" value={cfg.primaryColor} onChange={(e) => set({ primaryColor: e.target.value })} />
                </Field>
                <Field label="Hintergrund">
                  <input type="color" value={cfg.backgroundColor} onChange={(e) => set({ backgroundColor: e.target.value })} />
                </Field>
                <Field label="Textfarbe">
                  <input type="color" value={cfg.textColor} onChange={(e) => set({ textColor: e.target.value })} />
                </Field>
              </div>
              <div className="grid2">
                <Field label="Schrift">
                  <select value={cfg.font} onChange={(e) => set({ font: e.target.value as FontId })}>
                    {(Object.keys(FONTS) as FontId[]).map((f) => (
                      <option key={f} value={f}>
                        {FONTS[f].label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Titelbild">
                  <select value={cfg.heroImage} onChange={(e) => set({ heroImage: e.target.value as HeroImage })}>
                    {(Object.keys(HERO_IMAGES) as HeroImage[]).map((h) => (
                      <option key={h} value={h}>
                        {HERO_IMAGES[h]}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="grid2">
                <Field label="Logo-Schriftzug">
                  <input value={cfg.logoText} maxLength={40} onChange={(e) => set({ logoText: e.target.value })} />
                </Field>
                <Field label="Slogan">
                  <input value={cfg.slogan} maxLength={90} onChange={(e) => set({ slogan: e.target.value })} />
                </Field>
              </div>
              <Field label="Hosting-Paket">
                <div className="opt-list">
                  {(Object.keys(HOSTING) as HostingPlan[]).map((h) => (
                    <label key={h} className={`opt ${hosting === h ? "is-active" : ""}`}>
                      <input
                        type="radio"
                        checked={hosting === h}
                        onChange={() => {
                          setDirty(true);
                          setHosting(h);
                        }}
                      />
                      <div>
                        <strong>
                          {HOSTING[h].label} · {euro(HOSTING[h].monthlyNetCents)} netto/Monat
                        </strong>
                        <div className="small text-2">{HOSTING[h].text}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </Field>
            </>
          )}

          {tab === 'inhalt' && (
            <>
              <Field label="Überschrift" hint={`${cfg.heroTitle.length}/70 Zeichen – sag in einem Satz, was du anbietest.`}>
                <input value={cfg.heroTitle} maxLength={90} onChange={(e) => set({ heroTitle: e.target.value })} />
              </Field>
              <Field label="Einleitung" hint={`${cfg.heroText.length} Zeichen (ideal 60–320)`}>
                <textarea rows={3} value={cfg.heroText} maxLength={400} onChange={(e) => set({ heroText: e.target.value })} />
              </Field>
              <Field label="Knopf-Beschriftung">
                <input value={cfg.ctaLabel} maxLength={30} onChange={(e) => set({ ctaLabel: e.target.value })} />
              </Field>
              <Field label="Bereiche der Seite">
                <div className="checks">
                  {(Object.keys(SECTION_LABEL) as (keyof WebsiteConfig['sections'])[]).map((k) => (
                    <label key={k} className="check">
                      <input type="checkbox" checked={cfg.sections[k]} onChange={(e) => set({ sections: { ...cfg.sections, [k]: e.target.checked } })} /> {SECTION_LABEL[k]}
                    </label>
                  ))}
                </div>
              </Field>
              {cfg.sections.about && (
                <Field label="Über uns" hint={`${cfg.aboutText.length} Zeichen (mind. 120)`}>
                  <textarea rows={4} value={cfg.aboutText} maxLength={1200} onChange={(e) => set({ aboutText: e.target.value })} />
                </Field>
              )}
              {cfg.sections.contact && (
                <div className="grid3">
                  <Field label="Telefon">
                    <input value={cfg.contact.phone} maxLength={40} onChange={(e) => set({ contact: { ...cfg.contact, phone: e.target.value } })} />
                  </Field>
                  <Field label="E-Mail">
                    <input value={cfg.contact.email} maxLength={80} onChange={(e) => set({ contact: { ...cfg.contact, email: e.target.value } })} />
                  </Field>
                  <Field label="Adresse">
                    <input value={cfg.contact.address} maxLength={120} onChange={(e) => set({ contact: { ...cfg.contact, address: e.target.value } })} />
                  </Field>
                </div>
              )}
            </>
          )}

          {tab === 'shop' && (
            <>
              {w.onlineFit <= 0 ? (
                <Alert kind="info">Deine Branche verkauft nicht online – die Website wirkt als Visitenkarte (Bekanntheit und Anfragen), ein Shop ist nicht möglich.</Alert>
              ) : (
                <>
                  <label className="check">
                    <input type="checkbox" checked={cfg.shop.enabled} onChange={(e) => set({ shop: { ...cfg.shop, enabled: e.target.checked } })} /> Onlineshop aktivieren
                  </label>
                  <p className="small text-2">Eignung deiner Branche für den Onlinehandel: {Math.round(w.onlineFit * 100)} %. Ein Shop braucht mindestens das Business-Hosting, AGB und eine Widerrufsbelehrung.</p>
                  {cfg.shop.enabled && (
                    <>
                      <Field label="Zahlungsarten" hint="Mehr Zahlungsarten = weniger Kaufabbrüche, aber jede kostet Gebühren.">
                        <div className="checks">
                          {(Object.keys(PAYMENTS) as PaymentMethod[]).map((p) => (
                            <label key={p} className="check">
                              <input
                                type="checkbox"
                                checked={cfg.shop.payments.includes(p)}
                                onChange={(e) => set({ shop: { ...cfg.shop, payments: e.target.checked ? [...cfg.shop.payments, p] : cfg.shop.payments.filter((x) => x !== p) } })}
                              />{' '}
                              {PAYMENTS[p].label} <span className="small text-2">({(PAYMENTS[p].feeBp / 100).toLocaleString('de-DE')} %{PAYMENTS[p].fixCents ? ` + ${euro(PAYMENTS[p].fixCents)}` : ''})</span>
                            </label>
                          ))}
                        </div>
                      </Field>
                      <div className="grid3">
                        <Field label="Versandkosten für Kunden">
                          <EuroInput cents={cfg.shop.shippingCents} onChange={(v) => set({ shop: { ...cfg.shop, shippingCents: Math.min(5000, v) } })} step={0.1} />
                        </Field>
                        <Field label="Versandkostenfrei ab" hint="0 = nie">
                          <EuroInput cents={cfg.shop.freeShippingFromCents} onChange={(v) => set({ shop: { ...cfg.shop, freeShippingFromCents: Math.min(100_000, v) } })} />
                        </Field>
                        <Field label="Lieferzeit (Tage)">
                          <input type="number" min={1} max={14} value={cfg.shop.deliveryDays} onChange={(e) => set({ shop: { ...cfg.shop, deliveryDays: Math.max(1, Math.min(14, Number(e.target.value) || 1)) } })} />
                        </Field>
                      </div>
                      <Field label="Produkte im Schaufenster" hint="Bis zu 6 Produkte, die im Shop hervorgehoben werden.">
                        {cfg.shop.products.map((p, i) => (
                          <div key={i} className="row gap product-row">
                            <input placeholder="Name" value={p.name} maxLength={60} onChange={(e) => set({ shop: { ...cfg.shop, products: cfg.shop.products.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) } })} />
                            <input placeholder="Kurzbeschreibung" value={p.text} maxLength={200} onChange={(e) => set({ shop: { ...cfg.shop, products: cfg.shop.products.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) } })} />
                            <button type="button" className="btn btn--sm btn--ghost" onClick={() => set({ shop: { ...cfg.shop, products: cfg.shop.products.filter((_, j) => j !== i) } })}>
                              Entfernen
                            </button>
                          </div>
                        ))}
                        {cfg.shop.products.length < 6 && (
                          <button type="button" className="btn btn--sm" onClick={() => set({ shop: { ...cfg.shop, products: [...cfg.shop.products, { name: '', text: '' }] } })}>
                            Produkt hinzufügen
                          </button>
                        )}
                      </Field>
                      {w.published && <p className="small">Erwartet: etwa {w.expectedOrdersPerDay.toLocaleString('de-DE', { maximumFractionDigits: 1 })} Bestellungen pro Tag (gespeicherter Stand, schwankt).</p>}
                    </>
                  )}
                </>
              )}
            </>
          )}

          {tab === 'recht' && (
            <>
              <p className="small text-2">Fehlende Pflichtangaben sind in Deutschland ein beliebter Abmahngrund. Eine Abmahnung kostet schnell über {euro(105_434)} – im Wiederholungsfall wird zusätzlich eine Vertragsstrafe fällig.</p>
              <div className="checks">
                {(Object.keys(LEGAL_LABEL) as (keyof WebsiteConfig['legal'])[]).map((k) => (
                  <label key={k} className="check">
                    <input type="checkbox" checked={cfg.legal[k]} onChange={(e) => set({ legal: { ...cfg.legal, [k]: e.target.checked } })} /> {LEGAL_LABEL[k]} erstellt und verlinkt
                  </label>
                ))}
              </div>
            </>
          )}

          {tab === 'seo' && (
            <>
              <Field label="Seitentitel (Google)" hint={`${cfg.seo.title.length}/60 Zeichen`}>
                <input value={cfg.seo.title} maxLength={90} onChange={(e) => set({ seo: { ...cfg.seo, title: e.target.value } })} />
              </Field>
              <Field label="Meta-Beschreibung" hint={`${cfg.seo.description.length} Zeichen (ideal 70–160)`}>
                <textarea rows={2} value={cfg.seo.description} maxLength={220} onChange={(e) => set({ seo: { ...cfg.seo, description: e.target.value } })} />
              </Field>
              <Field label="Suchbegriffe (durch Komma getrennt)">
                <input value={cfg.seo.keywords} maxLength={200} onChange={(e) => set({ seo: { ...cfg.seo, keywords: e.target.value } })} />
              </Field>
              <div className="serp">
                <div className="serp__url">https://www.{w.domain ?? `${sanitizeDomain(domain || c.name)}.de`}</div>
                <div className="serp__title">{cfg.seo.title || cfg.logoText}</div>
                <div className="serp__desc">{cfg.seo.description || 'Keine Beschreibung – Google wählt irgendeinen Text von der Seite.'}</div>
              </div>
            </>
          )}

          <div className="subcard">
            <h4>Domain</h4>
            {w.domain ? (
              <p>
                <strong>{w.domain}</strong> gehört dir ({euro(DOMAIN_MONTHLY_NET_CENTS)} netto/Monat).
              </p>
            ) : (
              <>
                <div className="row gap">
                  <span>www.</span>
                  <input value={domain} maxLength={50} onChange={(e) => setDomain(sanitizeDomain(e.target.value))} />
                  <span>.de</span>
                  <button className="btn" disabled={busy || domain.length < 3} onClick={() => void run(() => api('POST', `${base}/domain`, { label: domain }))}>
                    Registrieren
                  </button>
                </div>
                {w.takenDomains.includes(`${domain}.de`) && <p className="small neg">Diese Domain ist in dieser Welt schon vergeben.</p>}
              </>
            )}
          </div>

          <div className="subcard">
            <h4>Qualitätscheck</h4>
            <div className="quality-areas">
              {Object.entries(byArea).map(([a, v]) => (
                <div key={a} className="quality-area">
                  <span>{a}</span>
                  <div className="meter">
                    <span style={{ width: `${(v.p / v.m) * 100}%` }} />
                  </div>
                  <span className="num small">
                    {v.p}/{v.m}
                  </span>
                </div>
              ))}
            </div>
            <ul className="tips">
              {live.items
                .filter((i) => i.tip)
                .slice(0, 6)
                .map((i, k) => (
                  <li key={k}>{i.tip}</li>
                ))}
            </ul>
          </div>
        </div>

        <div className="webbuilder__preview">
          <div className="browser">
            <div className="browser__bar">
              <span className="browser__dots" />
              <span className="browser__url">{w.domain ? `https://www.${w.domain}` : 'Vorschau – noch keine Domain'}</span>
            </div>
            <SitePreview cfg={cfg} />
          </div>
        </div>
      </div>
    </div>
  );
}

const HERO_GRADIENTS: Record<HeroImage, string> = {
  BUERO: 'linear-gradient(135deg,#dfe7f2,#b7c6dc)',
  WERKSTATT: 'linear-gradient(135deg,#8a6d55,#3e3128)',
  LADEN: 'linear-gradient(135deg,#f3d9c4,#c79b7c)',
  NATUR: 'linear-gradient(135deg,#9fc29a,#4b7a52)',
  STADT: 'linear-gradient(135deg,#9aa6b8,#3a4458)',
  PRODUKT: 'linear-gradient(135deg,#f5f5f5,#d8d8d8)',
  TEAM: 'linear-gradient(135deg,#f0c987,#c98b4a)',
  ABSTRAKT: 'linear-gradient(135deg,#6a5acd,#20b2aa)',
};

/** Live-Vorschau der Website aus der Konfiguration. */
function SitePreview({ cfg }: { cfg: WebsiteConfig }) {
  const layout = TEMPLATES[cfg.template].layout;
  const style = { '--site-primary': cfg.primaryColor, '--site-bg': cfg.backgroundColor, '--site-text': cfg.textColor, fontFamily: FONTS[cfg.font].css } as CSSProperties;
  const products = cfg.shop.products.filter((p) => p.name.trim());
  return (
    <div className={`site site--${layout}`} style={style}>
      <header className="site__nav">
        <strong className="site__logo">{cfg.logoText || 'Dein Logo'}</strong>
        <nav>
          {cfg.sections.about && <span>Über uns</span>}
          {cfg.sections.products && <span>{cfg.shop.enabled ? 'Shop' : 'Angebot'}</span>}
          {cfg.sections.contact && <span>Kontakt</span>}
          {cfg.shop.enabled && <span className="site__cart">Warenkorb</span>}
        </nav>
      </header>
      <section className="site__hero">
        <div className="site__hero-text">
          {cfg.slogan && <div className="site__slogan">{cfg.slogan}</div>}
          <h2>{cfg.heroTitle || 'Deine Überschrift'}</h2>
          <p>{cfg.heroText || 'Hier steht, was du anbietest und warum Kunden dir vertrauen sollten.'}</p>
          <span className="site__cta">{cfg.ctaLabel || 'Los geht’s'}</span>
        </div>
        <div className="site__hero-img" style={{ background: HERO_GRADIENTS[cfg.heroImage] }}>
          <span>{HERO_IMAGES[cfg.heroImage]}</span>
        </div>
      </section>
      {cfg.sections.products && (
        <section className="site__sec">
          <h3>{cfg.shop.enabled ? 'Beliebte Produkte' : 'Unser Angebot'}</h3>
          <div className="site__cards">
            {(products.length ? products : [{ name: 'Produkt', text: 'Beschreibung' }, { name: 'Leistung', text: 'Beschreibung' }, { name: 'Service', text: 'Beschreibung' }]).map((p, i) => (
              <div key={i} className="site__card">
                <div className="site__card-img" />
                <strong>{p.name}</strong>
                <span>{p.text}</span>
                {cfg.shop.enabled && <span className="site__buy">In den Warenkorb</span>}
              </div>
            ))}
          </div>
        </section>
      )}
      {cfg.sections.about && (
        <section className="site__sec">
          <h3>Über uns</h3>
          <p>{cfg.aboutText || 'Erzähle hier, wer ihr seid.'}</p>
        </section>
      )}
      {cfg.sections.testimonials && (
        <section className="site__sec site__quote">„Schnell, freundlich und zuverlässig – sehr empfehlenswert!“ <span>– Kundin aus der Region</span></section>
      )}
      {cfg.sections.team && (
        <section className="site__sec">
          <h3>Unser Team</h3>
          <div className="site__team">
            <span />
            <span />
            <span />
          </div>
        </section>
      )}
      {cfg.sections.faq && (
        <section className="site__sec">
          <h3>Häufige Fragen</h3>
          <p>Wie schnell liefert ihr? · Wie kann ich bezahlen? · Gibt es eine Garantie?</p>
        </section>
      )}
      {cfg.sections.blog && (
        <section className="site__sec">
          <h3>Neuigkeiten</h3>
          <p>Neuer Standort, neue Produkte, neue Gesichter.</p>
        </section>
      )}
      {cfg.sections.contact && (
        <section className="site__sec">
          <h3>Kontakt</h3>
          <p>{[cfg.contact.phone, cfg.contact.email, cfg.contact.address].filter(Boolean).join(' · ') || 'Noch keine Kontaktdaten.'}</p>
        </section>
      )}
      {cfg.shop.enabled && cfg.shop.payments.length > 0 && (
        <div className="site__pay">
          {cfg.shop.payments.map((p) => (
            <span key={p}>{PAYMENTS[p].label}</span>
          ))}
        </div>
      )}
      <footer className="site__foot">
        {cfg.legal.impressum ? <span>Impressum</span> : <span className="site__missing">Impressum fehlt</span>}
        {cfg.legal.datenschutz ? <span>Datenschutz</span> : <span className="site__missing">Datenschutz fehlt</span>}
        {cfg.shop.enabled && (cfg.legal.agb ? <span>AGB</span> : <span className="site__missing">AGB fehlen</span>)}
        {cfg.shop.enabled && (cfg.legal.widerruf ? <span>Widerruf</span> : <span className="site__missing">Widerruf fehlt</span>)}
      </footer>
      {cfg.legal.cookieBanner && <div className="site__cookie">Wir verwenden Cookies. <b>Akzeptieren</b> <b>Ablehnen</b></div>}
    </div>
  );
}

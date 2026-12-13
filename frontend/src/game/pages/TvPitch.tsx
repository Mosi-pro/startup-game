import { useEffect, useState, type ReactNode } from 'react';
import { askValuationCents, type TvPitchDto } from '@startup-sim/shared';
import { api } from '../../api/client';
import { useAsync } from '../../state/useAsync';
import { useGame } from '../GameContext';
import { EuroInput, Kpi, Money, PageHeader, StatusPill, euro } from '../widgets';
import { Alert, Card, Field, Spinner } from '../../components/ui';

type Pitch = NonNullable<TvPitchDto['pitch']>;
type Investor = TvPitchDto['investors'][number];

const val = (cents: number) => euro(Math.round(cents / 100) * 100);
const pct = (bp: number) => `${(bp / 100).toLocaleString('de-DE', { maximumFractionDigits: 1 })} %`;
const CATEGORY_MULTIPLE: Record<string, string> = { TECH: '3', GESUNDHEIT: '1,6', ENERGIE: '1,5', KREATIV: '1,5', LEBENSMITTEL: '1,2', PRODUKTION: '1,2', MOBILITAET: '1,2', DIENSTLEISTUNG: '1', HANDEL: '0,8' };
const CATEGORY_LABEL: Record<string, string> = { TECH: 'Technologie', PRODUKTION: 'Produktion', HANDEL: 'Handel', DIENSTLEISTUNG: 'Dienstleistung', MOBILITAET: 'Mobilität', GESUNDHEIT: 'Gesundheit', ENERGIE: 'Energie', LEBENSMITTEL: 'Lebensmittel', KREATIV: 'Kreativwirtschaft' };
const initials = (name: string) =>
  name
    .replace('Dr. ', '')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2);

export function TvPitch() {
  const g = useGame();
  const c = g.state.company;
  const data = useAsync(() => api<TvPitchDto>('GET', `/worlds/${g.worldId}/game/pitch`), [g.worldId, g.dayTick]);
  const [msg, setMsg] = useState<{ kind: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const call = async (path: string, body: object = {}, keepMsg = false) => {
    setBusy(true);
    if (!keepMsg) setMsg(null);
    try {
      const r = await api<{ message?: string }>('POST', `/worlds/${g.worldId}/game/pitch/${path}`, body);
      if (r.message) setMsg({ kind: 'success', text: r.message });
      await Promise.all([data.reload(), g.reload()]);
    } catch (e) {
      setMsg({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  if (!c) return null;
  const d = data.data;
  const p = d?.pitch ?? null;

  return (
    <div className="gpage">
      <PageHeader title={`TV-Pitch: ${d?.showName ?? 'Kapitalrunde'}`} subtitle={`Die Gründer-Show auf ${d?.channel ?? 'Kanal 8'}: Fünf Investoren, ein paar Minuten Zeit – und ganz Deutschland schaut zu. (Fiktives Format, alle Personen frei erfunden.)`} />
      {data.loading && !d && <Spinner />}
      {data.error && <Alert>{data.error}</Alert>}
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      {d && (
        <>
          {p?.status === 'IN_SHOW' ? (
            <Studio d={d} p={p} busy={busy} call={call} />
          ) : (
            <>
              <div className="kpis">
                <Kpi label="Umsatz letzte 3 Monate" value={<Money cents={d.metrics?.revenue3mCents ?? 0} />} sub="netto, inkl. laufendem Monat" />
                <Kpi label="Ergebnis letzte 3 Monate" value={<Money cents={d.metrics?.profit3mCents ?? 0} />} tone={(d.metrics?.profit3mCents ?? 0) < 0 ? 'danger' : 'ok'} sub="vor Steuern" />
                <Kpi label="Ruf" value={`${Math.round((d.metrics?.reputation ?? c.reputation) / 10)} / 100`} sub={`${d.metrics?.monthsActive ?? 0} Monat(e) am Markt`} />
                <Kpi label="Dein Anteil" value={pct(d.founderStakeBp)} sub={d.founderStakeBp < 10000 ? 'Rest gehört Investoren' : 'Du hältst alle Anteile'} />
              </div>
              <StageCard d={d} p={p} busy={busy} call={call} />
            </>
          )}
          <Card title="Die Investoren">
            <div className="investors">
              {d.investors.map((i) => (
                <InvestorCard key={i.key} i={i} />
              ))}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

function InvestorCard({ i, children, state }: { i: Investor; children?: ReactNode; state?: string }) {
  return (
    <div className={`investor ${state ? `investor--${state}` : ''}`}>
      <div className="investor__head">
        <div className={`investor__avatar investor__avatar--${i.key}`}>{initials(i.name)}</div>
        <div>
          <div className="investor__name">{i.name}</div>
          <div className="investor__title">{i.title}</div>
        </div>
      </div>
      {children ?? (
        <>
          <p className="investor__bio">{i.bio}</p>
          <div className="investor__tags">
            {i.focus.map((f) => (
              <span key={f} className="tag">
                {CATEGORY_LABEL[f] ?? f}
              </span>
            ))}
          </div>
          <p className="muted small">
            Bis {euro(i.maxTicketCents)} · {i.perkText}
          </p>
        </>
      )}
    </div>
  );
}

type CallFn = (path: string, body?: object, keepMsg?: boolean) => Promise<void>;

function StageCard({ d, p, busy, call }: { d: TvPitchDto; p: Pitch | null; busy: boolean; call: CallFn }) {
  const g = useGame();
  const inv = (key: string | null) => d.investors.find((i) => i.key === key);

  if (p?.status === 'APPLIED')
    return (
      <Card title="Bewerbung läuft">
        <p className="text-2">Das Casting-Team sichtet deine Unterlagen. Die Entscheidung kommt spätestens am {g.dayLabel(p.decisionGameDay)} per Post.</p>
      </Card>
    );

  if (p?.status === 'INVITED') return <Preparation d={d} p={p} busy={busy} call={call} />;

  if (p?.status === 'DUE_DILIGENCE')
    return (
      <Card title="Deal per Handschlag – jetzt wird geprüft" actions={<StatusPill tone="info">Due Diligence</StatusPill>}>
        <p className="text-2">
          <strong>{inv(p.dealInvestorKey)?.name}</strong> steigt mit <strong>{euro(p.dealAmountCents ?? 0)}</strong> für <strong>{pct(p.dealStakeBp ?? 0)}</strong> ein – vorbehaltlich der Prüfung. Das Team des Investors prüft deine Zahlen bis {g.dayLabel(p.ddEndGameDay)}. Wer vor der Kamera übertrieben hat, fliegt jetzt auf. Auch ein Umsatzeinbruch kann den Deal noch kippen.
        </p>
        <p className="muted small">Ausstrahlung auf {d.channel}: {g.dayLabel(p.broadcastGameDay)}</p>
      </Card>
    );

  const last =
    p && ['REJECTED', 'NO_DEAL', 'DEAL_CLOSED', 'DEAL_FAILED', 'MISSED'].includes(p.status) ? (
      <Alert kind={p.status === 'DEAL_CLOSED' ? 'success' : p.status === 'NO_DEAL' ? 'info' : 'warning'}>
        {p.status === 'DEAL_CLOSED' && `Deal abgeschlossen: ${inv(p.dealInvestorKey)?.name} ist mit ${euro(p.dealAmountCents ?? 0)} für ${pct(p.dealStakeBp ?? 0)} eingestiegen.`}
        {p.status === 'DEAL_FAILED' && `Der Deal mit ${inv(p.dealInvestorKey)?.name} ist nach der Due Diligence geplatzt.`}
        {p.status === 'NO_DEAL' && 'Letzter Auftritt: ohne Deal. Die Reichweite der Sendung bekommst du trotzdem.'}
        {p.status === 'REJECTED' && 'Letzte Bewerbung: im Casting abgelehnt.'}
        {p.status === 'MISSED' && 'Du bist nicht zum Drehtag erschienen.'}
        {!p.broadcastDone && p.broadcastGameDay != null && ` Ausstrahlung: ${g.dayLabel(p.broadcastGameDay)}.`}
      </Alert>
    ) : null;

  return (
    <Card title="Bewerbung">
      {last}
      <ol className="steps">
        <li>
          <strong>Bewerben</strong> – das Casting entscheidet nach Umsatz, Ruf und Markterfahrung.
        </li>
        <li>
          <strong>Vorbereiten</strong> – lege fest, wie viel Kapital du für welchen Anteil willst.
        </li>
        <li>
          <strong>Drehtag</strong> – beantworte die Fragen der Investoren, verhandle, schlag ein (oder nicht).
        </li>
        <li>
          <strong>Due Diligence</strong> – nach dem Handschlag werden deine Angaben geprüft.
        </li>
        <li>
          <strong>Ausstrahlung</strong> – wochenlang deutlich mehr Nachfrage. Sorge für genug Kapazität.
        </li>
      </ol>
      {d.applyBlockedReason && <Alert kind="info">{d.applyBlockedReason}</Alert>}
      <button className="btn btn--primary top-gap" disabled={busy || !d.canApply} onClick={() => void call('apply')}>
        Jetzt bewerben
      </button>
    </Card>
  );
}

function Preparation({ d, p, busy, call }: { d: TvPitchDto; p: Pitch; busy: boolean; call: CallFn }) {
  const g = useGame();
  const [ask, setAsk] = useState(p.askCents ?? 5_000_000);
  const [stake, setStake] = useState((p.askStakeBp ?? 1000) / 100);
  const stakeBp = Math.round(stake * 100);
  const valuation = askValuationCents({ askCents: ask, askStakeBp: Math.max(1, stakeBp) });
  const annual = (d.metrics?.revenue3mCents ?? 0) * 4;
  const dirty = ask !== p.askCents || stakeBp !== p.askStakeBp;
  const recordingToday = p.recordingGameDay != null && g.state.gameDay >= p.recordingGameDay;

  return (
    <Card title="Einladung zum Drehtag" actions={<StatusPill tone={recordingToday ? 'warn' : 'info'}>{recordingToday ? 'Heute ist Drehtag' : `Drehtag ${g.dayLabel(p.recordingGameDay)}`}</StatusPill>}>
      <div className="grid2">
        <div className="form">
          <Field label="Geforderte Investition" hint="Zwischen 10.000 € und 2.000.000 €">
            <EuroInput cents={ask} onChange={setAsk} step={1000} />
          </Field>
          <Field label="Angebotener Anteil (%)" hint="Zwischen 2,5 % und 50 %">
            <input type="number" min={2.5} max={50} step={0.5} value={stake} onChange={(e) => setStake(Number(e.target.value))} />
          </Field>
          <div className="row gap">
            <button className="btn btn--secondary" disabled={busy || !dirty} onClick={() => void call('prepare', { askCents: ask, askStakeBp: stakeBp })}>
              Forderung speichern
            </button>
            <button className="btn btn--primary" disabled={busy || !p.canStart || dirty} onClick={() => void call('start')} title={!recordingToday ? 'Erst am Drehtag möglich' : undefined}>
              Ins Studio – Pitch starten
            </button>
          </div>
          {!recordingToday && <p className="muted small">Der Pitch ist ab dem Drehtag möglich ({g.dayLabel(p.recordingGameDay)}) – bis zu drei Tage danach.</p>}
        </div>
        <div className="valuation">
          <div className="valuation__big">
            <span>Daraus folgende Bewertung (vor Investition)</span>
            <strong>{val(valuation)}</strong>
          </div>
          <table className="table table--dense">
            <tbody>
              <tr>
                <td>Jahresumsatz (hochgerechnet)</td>
                <td className="right">
                  <Money cents={annual} />
                </td>
              </tr>
              <tr>
                <td>Bewertung / Jahresumsatz</td>
                <td className="right">{annual > 0 ? `${(valuation / annual).toLocaleString('de-DE', { maximumFractionDigits: 1 })}×` : '–'}</td>
              </tr>
              <tr>
                <td>Übliches Multiple ({CATEGORY_LABEL[d.category] ?? d.category})</td>
                <td className="right">ca. {CATEGORY_MULTIPLE[d.category] ?? '1'}× Umsatz</td>
              </tr>
            </tbody>
          </table>
          <p className="muted small">Faustregel: Gewinn, Wachstum und ein guter Ruf rechtfertigen mehr. Wer deutlich darüber liegt, muss die Investoren überzeugen – oder bekommt eine Abfuhr.</p>
        </div>
      </div>
    </Card>
  );
}

function Studio({ d, p, busy, call }: { d: TvPitchDto; p: Pitch; busy: boolean; call: CallFn }) {
  const next = p.questions.find((q) => !q.answerId);
  const inv = (key: string) => d.investors.find((i) => i.key === key)!;
  const [counterFor, setCounterFor] = useState<string | null>(null);
  const [cAsk, setCAsk] = useState(p.askCents ?? 0);
  const [cStake, setCStake] = useState((p.askStakeBp ?? 1000) / 100);
  useEffect(() => {
    const o = p.offers.find((x) => x.investorKey === counterFor);
    if (o) {
      setCAsk(o.amountCents);
      setCStake(Math.max(2.5, o.stakeBp / 100 - 5));
    }
  }, [counterFor, p.offers]);
  const offersOpen = p.offers.filter((o) => o.status === 'OFFER');

  return (
    <div className="studio">
      <div className="studio__bar">
        <span className="studio__live">Drehtag</span>
        <span>
          Deine Forderung: <strong>{euro(p.askCents ?? 0)}</strong> für <strong>{pct(p.askStakeBp ?? 0)}</strong> · Bewertung {val(askValuationCents({ askCents: p.askCents ?? 0, askStakeBp: p.askStakeBp ?? 1 }))}
        </span>
      </div>

      <div className="studio__seats">
        {d.investors.map((i) => {
          const o = p.offers.find((x) => x.investorKey === i.key);
          const asking = next?.investorKey === i.key;
          const state = asking ? 'asking' : o?.status === 'OUT' ? 'out' : o?.status === 'OFFER' ? 'offer' : o?.status === 'ACCEPTED' ? 'offer' : undefined;
          return (
            <InvestorCard key={i.key} i={i} state={state}>
              {o ? (
                <div className="seat">
                  <p className="seat__quote">„{o.message}“</p>
                  {o.status === 'OFFER' && (
                    <>
                      <div className="seat__offer">
                        {euro(o.amountCents)} für {pct(o.stakeBp)}
                        <span className="muted small"> · Bewertung {val(askValuationCents({ askCents: o.amountCents, askStakeBp: o.stakeBp }))}</span>
                      </div>
                      <div className="row gap-sm wrap">
                        <button className="btn btn--primary btn--sm" disabled={busy} onClick={() => void call('accept', { investorKey: i.key })}>
                          Einschlagen
                        </button>
                        {!o.countered && (
                          <button className="btn btn--secondary btn--sm" disabled={busy} onClick={() => setCounterFor(counterFor === i.key ? null : i.key)}>
                            Gegenangebot
                          </button>
                        )}
                      </div>
                    </>
                  )}
                  {o.status === 'OUT' && <div className="seat__out">{o.caughtLie ? 'Raus – Übertreibung durchschaut' : 'Raus'}</div>}
                </div>
              ) : (
                <p className="seat__quote muted">{asking ? 'stellt eine Frage …' : 'hört zu'}</p>
              )}
            </InvestorCard>
          );
        })}
      </div>

      {next && (
        <Card title={`${inv(next.investorKey).name} fragt:`}>
          <p className="studio__question">„{next.text}“</p>
          <div className="answers">
            {next.options.map((o) => (
              <button key={o.id} type="button" className="answer" disabled={busy} onClick={() => void call('answer', { questionId: next.id, optionId: o.id })}>
                {o.text}
              </button>
            ))}
          </div>
          <p className="muted small top-gap-sm">
            Frage {p.questions.filter((q) => q.answerId).length + 1} von {p.questions.length}. Ehrlichkeit zahlt sich aus – Übertreibungen können sofort auffallen oder später in der Due Diligence.
          </p>
        </Card>
      )}

      {!next && counterFor && (
        <Card title={`Gegenangebot an ${inv(counterFor).name}`}>
          <p className="text-2 small">Du hast pro Investor genau einen Versuch. Verlangst du zu viel, steigt er aus.</p>
          <div className="row gap wrap">
            <Field label="Betrag">
              <EuroInput cents={cAsk} onChange={setCAsk} step={1000} />
            </Field>
            <Field label="Anteil (%)">
              <input type="number" min={2.5} max={50} step={0.5} value={cStake} onChange={(e) => setCStake(Number(e.target.value))} />
            </Field>
            <div className="muted small">Bewertung: {val(askValuationCents({ askCents: cAsk, askStakeBp: Math.max(1, Math.round(cStake * 100)) }))}</div>
          </div>
          <div className="row gap top-gap">
            <button
              className="btn btn--primary"
              disabled={busy}
              onClick={() =>
                void call('counter', { investorKey: counterFor, askCents: cAsk, askStakeBp: Math.round(cStake * 100) }).then(() => setCounterFor(null))
              }
            >
              Gegenangebot machen
            </button>
            <button className="btn btn--ghost" onClick={() => setCounterFor(null)}>
              Abbrechen
            </button>
          </div>
        </Card>
      )}

      {!next && (
        <div className="row gap">
          {offersOpen.length === 0 && <Alert kind="info">Alle Investoren sind raus. Bedanke dich und verlasse das Studio – die Ausstrahlung bringt dir trotzdem Reichweite.</Alert>}
          <div className="grow" />
          <button className="btn btn--ghost" disabled={busy} onClick={() => void call('leave')}>
            {offersOpen.length ? 'Ohne Deal gehen' : 'Studio verlassen'}
          </button>
        </div>
      )}
    </div>
  );
}

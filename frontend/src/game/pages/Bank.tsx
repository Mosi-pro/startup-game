import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { BankTxDto } from '@startup-sim/shared';
import { api } from '../../api/client';
import { useAsync } from '../../state/useAsync';
import { useGame } from '../GameContext';
import { EuroInput, Kpi, Money, PageHeader } from '../widgets';
import { Alert, Card, Spinner } from '../../components/ui';

const CATEGORY: Record<string, string> = {
  ERLOESE: 'Erlöse',
  WARENEINSATZ: 'Wareneinsatz',
  BANKGEBUEHREN: 'Bankgebühren',
  VERSICHERUNG: 'Versicherung',
  BUEROKOSTEN: 'Bürokosten',
  MARKETING: 'Marketing',
  STEUERN_ABGABEN: 'Steuern & Abgaben',
  STEUERERSTATTUNG: 'Steuererstattung',
  GEBUEHREN: 'Gebühren',
  KAPITAL: 'Kapital',
  EINLAGE: 'Einlage',
  ENTNAHME: 'Entnahme',
  ZINSEN: 'Zinsen',
  STARTKAPITAL: 'Startguthaben',
  LEBENSHALTUNG: 'Lebenshaltung',
  KRANKENVERSICHERUNG: 'Krankenversicherung',
  KREDIT: 'Kredit',
  TILGUNG: 'Zins & Tilgung',
  FOERDERUNG: 'Fördermittel',
  WARENEINKAUF: 'Wareneinkauf',
  SONSTIGES: 'Sonstiges',
};

export function BankPage() {
  const g = useGame();
  const [params, setParams] = useSearchParams();
  const account = params.get('konto') === 'privat' || !g.state.company ? 'PRIVATE' : 'BUSINESS';
  const [filter, setFilter] = useState('');
  const [amount, setAmount] = useState(100_000);
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const tx = useAsync(() => api<{ transactions: BankTxDto[] }>('GET', `/worlds/${g.worldId}/game/bank?account=${account}`).then((r) => r.transactions), [g.worldId, account, g.dayTick, g.state.privateBalanceCents, g.state.company?.bankBalanceCents]);
  const c = g.state.company;
  const corp = c && (c.legalForm === 'UG' || c.legalForm === 'GMBH');

  const rows = useMemo(() => (tx.data ?? []).filter((t) => !filter || t.category === filter), [tx.data, filter]);
  const sums = useMemo(() => {
    let inn = 0;
    let out = 0;
    for (const t of tx.data ?? []) (t.amountCents > 0 ? (inn += t.amountCents) : (out += t.amountCents));
    return { inn, out };
  }, [tx.data]);
  const categories = useMemo(() => [...new Set((tx.data ?? []).map((t) => t.category))], [tx.data]);

  const transfer = async (direction: 'EINLAGE' | 'ENTNAHME') => {
    setMsg(null);
    try {
      const r = await api<{ message: string }>('POST', `/worlds/${g.worldId}/game/bank/transfer`, { direction, amountCents: amount });
      setMsg({ kind: 'success', text: r.message });
      await g.reload();
      await tx.reload();
    } catch (e) {
      setMsg({ kind: 'error', text: (e as Error).message });
    }
  };

  const balance = account === 'BUSINESS' ? c?.bankBalanceCents ?? 0 : g.state.privateBalanceCents;
  return (
    <div className="gpage">
      <PageHeader title="Bank" subtitle="Hausbank · Online-Banking" />
      <div className="tabs">
        {c && (
          <button className={`tab ${account === 'BUSINESS' ? 'tab--active' : ''}`} onClick={() => setParams({})}>
            Geschäftskonto
          </button>
        )}
        <button className={`tab ${account === 'PRIVATE' ? 'tab--active' : ''}`} onClick={() => setParams({ konto: 'privat' })}>
          Privatkonto
        </button>
      </div>

      <div className="kpis">
        <Kpi label="Kontostand" value={<Money cents={balance} />} tone={balance < 0 ? 'danger' : undefined} sub={balance < 0 ? (account === 'BUSINESS' ? 'geduldete Überziehung 13 % p. a.' : 'Dispo 12 % p. a.') : account === 'BUSINESS' ? c?.name : 'Girokonto'} />
        <Kpi label="Eingänge (angezeigt)" value={<Money cents={sums.inn} />} />
        <Kpi label="Ausgänge (angezeigt)" value={<Money cents={sums.out} />} />
      </div>

      {c && (
        <Card title="Umbuchung zwischen Privat und Unternehmen">
          <div className="row gap wrap">
            <EuroInput cents={amount} onChange={setAmount} min={1} />
            <button className="btn" onClick={() => void transfer('EINLAGE')}>
              Privat → Unternehmen ({corp ? 'Kapitalrücklage' : 'Einlage'})
            </button>
            <button className="btn" onClick={() => void transfer('ENTNAHME')} disabled={!!corp} title={corp ? 'Bei Kapitalgesellschaften nicht möglich' : ''}>
              Unternehmen → Privat (Entnahme)
            </button>
          </div>
          <p className="muted small top-gap">
            {corp
              ? 'Bei UG/GmbH gehört das Geld der Gesellschaft. Entnahmen sind nur als Gehalt oder Gewinnausschüttung zulässig.'
              : 'Als Einzelunternehmer bezahlst du Einkommensteuer, Krankenversicherung und Lebenshaltung privat – plane regelmäßige Entnahmen ein.'}
          </p>
          {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
        </Card>
      )}

      <Card
        title="Kontoauszug"
        actions={
          <select value={filter} onChange={(e) => setFilter(e.target.value)} style={{ width: 200 }}>
            <option value="">Alle Kategorien</option>
            {categories.map((k) => (
              <option key={k} value={k}>
                {CATEGORY[k] ?? k}
              </option>
            ))}
          </select>
        }
      >
        {tx.loading && !tx.data ? (
          <Spinner />
        ) : rows.length === 0 ? (
          <p className="muted">Keine Umsätze.</p>
        ) : (
          <div className="table-scroll">
            <table className="table table--dense">
              <thead>
                <tr>
                  <th>Datum</th>
                  <th>Empfänger/Auftraggeber</th>
                  <th>Verwendungszweck</th>
                  <th>Kategorie</th>
                  <th className="right">Betrag</th>
                  <th className="right">Saldo</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => (
                  <tr key={t.id}>
                    <td className="num nowrap">{g.dayLabel(t.gameDay)}</td>
                    <td>{t.counterparty}</td>
                    <td className="text-2">{t.purpose}</td>
                    <td className="muted small nowrap">{CATEGORY[t.category] ?? t.category}</td>
                    <td className="right nowrap"><Money cents={t.amountCents} signed /></td>
                    <td className="right nowrap"><Money cents={t.balanceAfterCents} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted small top-gap">Es werden die letzten 300 Umsätze angezeigt. Umsätze älter als ca. 13 Spielmonate werden archiviert.</p>
      </Card>
    </div>
  );
}

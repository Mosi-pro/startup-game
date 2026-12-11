import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { LetterDto } from '@startup-sim/shared';
import { api } from '../../api/client';
import { useAsync } from '../../state/useAsync';
import { useGame } from '../GameContext';
import { PageHeader, StatusPill } from '../widgets';
import { Spinner } from '../../components/ui';

const KIND: Record<LetterDto['kind'], [string, 'ok' | 'warn' | 'danger' | 'info' | 'off']> = {
  INFO: ['Information', 'off'],
  BESCHEID: ['Bescheid', 'info'],
  AUFFORDERUNG: ['Aufforderung', 'warn'],
  MAHNUNG: ['Mahnung', 'danger'],
  WARNUNG: ['Wichtig', 'danger'],
  RECHNUNG: ['Rechnung', 'warn'],
};

export function Mail() {
  const g = useGame();
  const [params, setParams] = useSearchParams();
  const letters = useAsync(() => api<{ letters: LetterDto[] }>('GET', `/worlds/${g.worldId}/game/letters`).then((r) => r.letters), [g.worldId, g.dayTick]);
  const [q, setQ] = useState('');
  const selectedId = params.get('brief') ?? letters.data?.[0]?.id ?? null;
  const selected = letters.data?.find((l) => l.id === selectedId) ?? null;
  const list = useMemo(() => (letters.data ?? []).filter((l) => !q || `${l.subject} ${l.sender}`.toLowerCase().includes(q.toLowerCase())), [letters.data, q]);

  useEffect(() => {
    if (selected && !selected.read) {
      void api('POST', `/worlds/${g.worldId}/game/letters/${selected.id}/read`).then(() => {
        letters.setData((ls) => ls?.map((l) => (l.id === selected.id ? { ...l, read: true } : l)) ?? null);
        void g.reload();
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id]);

  const readAll = async () => {
    await api('POST', `/worlds/${g.worldId}/game/letters/read-all`);
    await letters.reload();
    await g.reload();
  };

  if (!letters.data) return <div className="gpage"><Spinner /></div>;
  return (
    <div className="gpage gpage--full">
      <PageHeader
        title="Posteingang"
        subtitle={`${letters.data.length} Briefe · ${letters.data.filter((l) => !l.read).length} ungelesen`}
        actions={
          <button className="btn btn--sm" onClick={() => void readAll()}>
            Alle als gelesen markieren
          </button>
        }
      />
      <div className="mail">
        <div className="mail__list">
          <input placeholder="Suchen …" value={q} onChange={(e) => setQ(e.target.value)} className="mail__search" />
          {list.length === 0 && <p className="muted small" style={{ padding: 12 }}>Keine Briefe.</p>}
          {list.map((l) => (
            <button key={l.id} className={`mail__item ${l.id === selectedId ? 'active' : ''} ${l.read ? '' : 'unread'}`} onClick={() => setParams({ brief: l.id })}>
              <div className="row gap-sm">
                <span className="mail__from grow">{l.sender}</span>
                <span className="muted small num">{g.dayLabel(l.gameDay)}</span>
              </div>
              <div className="mail__subject">{l.subject}</div>
            </button>
          ))}
        </div>
        <div className="mail__view">
          {selected ? (
            <article className="letter">
              <header className="letter__head">
                <div>
                  <div className="letter__sender">{selected.sender}</div>
                  <div className="muted small">an: {g.state.company?.name ?? 'dich'}</div>
                </div>
                <div className="right">
                  <StatusPill tone={KIND[selected.kind][1]}>{KIND[selected.kind][0]}</StatusPill>
                  <div className="muted small num top-gap-sm">{g.dayLabel(selected.gameDay)}</div>
                </div>
              </header>
              <h2 className="letter__subject">{selected.subject}</h2>
              <div className="letter__body">{selected.body}</div>
            </article>
          ) : (
            <p className="muted">Kein Brief ausgewählt.</p>
          )}
        </div>
      </div>
    </div>
  );
}

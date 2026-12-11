import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  DIFFICULTIES,
  DIFFICULTY_LABELS,
  GAME_SPEEDS,
  WORLD_MODE_LABELS,
  WORLD_MODES,
  type CreateWorldInput,
  type WorldSummaryDto,
} from '@startup-sim/shared';
import { api } from '../api/client';
import { Alert, Card, Field } from '../components/ui';

const difficultyInfo: Record<string, string> = {
  EASY: 'Großzügige Familienbudgets, nachsichtige Investoren, stabile Konjunktur.',
  NORMAL: 'Ausgewogene Bedingungen für die meisten Spieler.',
  HARD: 'Knappe Budgets, kritische Investoren, stärkere Konkurrenz.',
  REALISTIC: 'Reale Marktbedingungen – Fehler werden teuer, Insolvenzen sind wahrscheinlich.',
};

export function CreateWorldPage() {
  const nav = useNavigate();
  const nextYear = new Date().getFullYear() + 1;
  const [f, setF] = useState<CreateWorldInput>({
    name: '',
    description: '',
    visibility: 'PRIVATE',
    mode: 'CAREER',
    difficulty: 'NORMAL',
    maxPlayers: 20,
    speed: 'NORMAL',
    gameStartDate: `${nextYear}-01-01`,
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ world: WorldSummaryDto }>('POST', '/worlds', f);
      nav(`/welten/${r.world.id}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="page narrow">
      <header className="page__head">
        <div>
          <h1>Neue Spielwelt</h1>
          <p className="muted">Jede Welt besitzt eine eigene, isolierte Wirtschaft mit eigener Spielzeit.</p>
        </div>
      </header>
      <form onSubmit={submit}>
        <Card title="Grunddaten">
          <div className="form">
            <Field label="Name der Welt">
              <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required minLength={3} maxLength={60} placeholder="z. B. Rhein-Main Gründerszene" />
            </Field>
            <Field label="Beschreibung (optional)">
              <textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={500} rows={3} />
            </Field>
            <div className="grid2">
              <Field label="Sichtbarkeit" hint={f.visibility === 'PRIVATE' ? 'Nur mit Einladungscode betretbar.' : 'Für alle Spieler sichtbar und offen.'}>
                <select value={f.visibility} onChange={(e) => setF({ ...f, visibility: e.target.value as CreateWorldInput['visibility'] })}>
                  <option value="PRIVATE">Privat</option>
                  <option value="PUBLIC">Öffentlich</option>
                </select>
              </Field>
              <Field label="Maximale Spielerzahl">
                <input type="number" min={1} max={500} value={f.maxPlayers} onChange={(e) => setF({ ...f, maxPlayers: Number(e.target.value) })} />
              </Field>
            </div>
          </div>
        </Card>
        <Card title="Spielregeln">
          <div className="form">
            <div className="grid2">
              <Field label="Spielmodus" hint={f.mode === 'CAREER' ? 'Feste Regeln, Ranglisten, echte Konsequenzen.' : 'Freies Experimentieren ohne Karrierewertung.'}>
                <select value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value as CreateWorldInput['mode'] })}>
                  {WORLD_MODES.map((m) => (
                    <option key={m} value={m}>
                      {WORLD_MODE_LABELS[m]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Schwierigkeitsgrad" hint={difficultyInfo[f.difficulty]}>
                <select value={f.difficulty} onChange={(e) => setF({ ...f, difficulty: e.target.value as CreateWorldInput['difficulty'] })}>
                  {DIFFICULTIES.map((d) => (
                    <option key={d} value={d}>
                      {DIFFICULTY_LABELS[d]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Spielgeschwindigkeit">
                <select value={f.speed} onChange={(e) => setF({ ...f, speed: e.target.value })}>
                  {GAME_SPEEDS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Startdatum der Spielwelt">
                <input type="date" value={f.gameStartDate} onChange={(e) => setF({ ...f, gameStartDate: e.target.value })} required />
              </Field>
            </div>
          </div>
        </Card>
        <Alert>{error}</Alert>
        <div className="row end">
          <button className="btn btn--primary" disabled={busy}>
            {busy ? 'Welt wird erstellt …' : 'Welt erstellen'}
          </button>
        </div>
      </form>
    </div>
  );
}

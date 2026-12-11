import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { WorldSummaryDto } from "@startup-sim/shared";
import { api } from "../api/client";
import { useAsync } from "../state/useAsync";
import { Alert, Card, Spinner, WorldBadges } from "../components/ui";
import { GameClock } from "../components/GameClock";
import { useConnection } from "../state/connection";

function WorldRow({
  w,
  onJoin,
}: {
  w: WorldSummaryDto;
  onJoin?: (w: WorldSummaryDto) => void;
}) {
  const full = w.memberCount >= w.maxPlayers;
  return (
    <div className="world-row">
      <div className="world-row__main">
        <div className="world-row__title">
          {w.myRole ? <Link to={`/welten/${w.id}`}>{w.name}</Link> : w.name}
          {w.myRole === "OWNER" && (
            <span className="badge badge--accent">Besitzer</span>
          )}
        </div>
        {w.description && <div className="muted small">{w.description}</div>}
        <WorldBadges
          visibility={w.visibility}
          mode={w.mode}
          difficulty={w.difficulty}
          status={w.status}
        />
      </div>
      <div className="world-row__meta">
        <GameClock clock={w.clock} compact />
        <div className="muted small">
          {w.memberCount}/{w.maxPlayers} Spieler · von {w.owner.displayName}
        </div>
      </div>
      <div className="world-row__actions">
        {w.myRole ? (
          <Link className="btn btn--primary btn--sm" to={`/welten/${w.id}`}>
            Betreten
          </Link>
        ) : (
          <button
            className="btn btn--sm"
            disabled={full || w.status === "ARCHIVED"}
            onClick={() => onJoin?.(w)}
          >
            {full ? "Voll" : "Beitreten"}
          </button>
        )}
      </div>
    </div>
  );
}

export function LobbyPage() {
  const nav = useNavigate();
  const offline = useConnection().mode === "local";
  const mine = useAsync(
    () => api<{ worlds: WorldSummaryDto[] }>("GET", "/worlds?scope=mine"),
    [],
  );
  const pub = useAsync(
    () => api<{ worlds: WorldSummaryDto[] }>("GET", "/worlds?scope=public"),
    [],
  );
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<{
    kind: "error" | "success";
    text: string;
  } | null>(null);

  const join = async (w: WorldSummaryDto) => {
    setMsg(null);
    try {
      await api("POST", `/worlds/${w.id}/join`, {});
      nav(`/welten/${w.id}`);
    } catch (e) {
      setMsg({ kind: "error", text: (e as Error).message });
    }
  };

  const joinCode = async (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      const r = await api<{ worldId: string }>("POST", "/worlds/join-by-code", {
        inviteCode: code,
      });
      nav(`/welten/${r.worldId}`);
    } catch (err) {
      setMsg({ kind: "error", text: (err as Error).message });
    }
  };

  const publicOthers = pub.data?.worlds.filter((w) => !w.myRole) ?? [];

  return (
    <div className="page">
      <header className="page__head">
        <div>
          <h1>Spielwelten</h1>
          <p className="muted">
            Jede Welt ist eine eigene Wirtschaft mit eigener Spielzeit. Tritt
            einer bestehenden Welt bei oder eröffne eine neue.
          </p>
        </div>
        <Link to="/welten/neu" className="btn btn--primary">
          Neue Welt erstellen
        </Link>
      </header>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}

      <Card title="Meine Welten">
        {mine.loading && !mine.data ? (
          <Spinner />
        ) : mine.error ? (
          <Alert>{mine.error}</Alert>
        ) : mine.data!.worlds.length === 0 ? (
          <p className="muted">
            Du bist noch in keiner Welt. Erstelle eine eigene oder tritt einer
            öffentlichen Welt bei.
          </p>
        ) : (
          <div className="list">
            {mine.data!.worlds.map((w) => (
              <WorldRow key={w.id} w={w} />
            ))}
          </div>
        )}
      </Card>

      {offline ? (
        <p className="muted small">
          Offline-Modus: Deine Welten und Spielstände liegen auf diesem PC. Für
          gemeinsame Welten mit anderen Spielern unten links unter „Modus“ zu
          Online wechseln.
        </p>
      ) : (
        <div className="grid-main">
          <Card
            title="Öffentliche Welten"
            actions={
              <button
                className="btn btn--ghost btn--sm"
                onClick={() => void pub.reload()}
              >
                Aktualisieren
              </button>
            }
          >
            {pub.loading && !pub.data ? (
              <Spinner />
            ) : pub.error ? (
              <Alert>{pub.error}</Alert>
            ) : publicOthers.length === 0 ? (
              <p className="muted">
                Aktuell gibt es keine weiteren öffentlichen Welten.
              </p>
            ) : (
              <div className="list">
                {publicOthers.map((w) => (
                  <WorldRow key={w.id} w={w} onJoin={join} />
                ))}
              </div>
            )}
          </Card>
          <Card title="Private Welt beitreten">
            <form onSubmit={joinCode} className="form">
              <p className="muted small">
                Du hast einen Einladungscode erhalten? Gib ihn hier ein.
              </p>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="XXXX-XXXX"
                className="mono"
                required
                minLength={4}
              />
              <button className="btn btn--primary">Mit Code beitreten</button>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}

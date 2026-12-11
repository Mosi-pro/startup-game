# Teststrategie

| Ebene | Ort | Inhalt |
|---|---|---|
| Unit | `backend/tests/gameTime.test.ts` | Spielzeit-Arithmetik, Kalender, Branchen-Stammdaten |
| Integration (API + MySQL) | `backend/tests/api.test.ts` | Accounts, Sitzungsrotation, Weltzugriff, Einladungscodes, Spielerlimit, Pause, Nachholen verpasster Spieltage ohne Doppelverarbeitung, Admin-Schutz, Sperren |
| Migrationen | CI (`prisma migrate deploy` + `migrate diff --exit-code`) | Migrationen laufen auf frischer MySQL 8.4 und entsprechen exakt dem Schema |
| Skripte | CI (`shellcheck`) | `install.sh`, `update.sh` |
| Desktop | CI (Windows-Build) | Setup- und Portable-EXE werden bei jedem Push gebaut |

Ausführen: `DATABASE_URL=mysql://… npm test` (die Tests legen eigene, zufällig benannte Benutzer und Welten an).

Geplant ab Phase 3: Buchhaltungs-Invarianten (Soll = Haben, Idempotenz), Property-Tests der Wirtschaft, Playwright-End-to-End-Tests für Web und Electron.

# Sztanga

Dziennik treningowy. Start: `docker compose up -d --build`, potem http://localhost:8090

- Dane i zdjęcia leżą w `./data`. Kopia zapasowa to kopia tego katalogu.
- Pierwsze założone konto jest właścicielem i przejmuje dane z wersji bez kont. Kolejne osoby
  zakładają konta z jednorazowego linku (Ustawienia, „Zaproś innych”). Zanim powstanie pierwsze konto,
  nie wystawiaj aplikacji publicznie.
- Każde konto ma osobną bazę i zdjęcia w `data/users/<id>/`, a loginy są w `data/accounts.db`.
- Znajomi po obustronnej zgodzie widzą poziom, podsumowanie i rekordy. Pojedynczych treningów, zdjęć, wagi i notatek serwer im nie wysyła.
- XP liczy się z zapisanych treningów (`src/lib/xp.ts`), nie ma osobnego licznika w bazie.
- Zapomniane hasło właściciela: `docker exec sztanga node --disable-warning=ExperimentalWarning server/reset.ts LOGIN`
- Port zmienia `PORT` w `.env`.
- Testy: `npm test` (Node 24). To samo, razem z budową obrazu, robi GitHub Actions przy każdym pushu i pull requeście.

Rysunek ciała: [react-native-body-highlighter](https://github.com/HichamELBSI/react-native-body-highlighter) (MIT).
Krój: Sofia Sans (OFL).

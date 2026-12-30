# Klavier-Recorder

Nimmt dein E-Piano über MIDI auf, auf Wunsch mit dem Originalton, und zeigt das Stück als fallende Noten.

**[Neueste Version für Windows herunterladen](https://github.com/BelPrime/klavier-recorder/releases/latest/download/Klavier-Recorder-Setup.exe)**

- Klang: Originalton, Konzertflügel, Trompete, Orgel, Geige, Harfe oder das E-Piano selbst
- Aussehen: Vorlagen, Notenform, Farben, Effekte beim Anschlag, eigener Hintergrund
- Import: MIDI (`.mid`), MusicXML (`.musicxml`, `.mxl`), PDF und Fotos (Erkennung durch das mitgelieferte [Audiveris](https://github.com/Audiveris/audiveris))
- Notenblatt: läuft oben mit, auch für eigene Aufnahmen und MIDI
- Export: Video (`.mp4`), Noten (`.pdf`) und MIDI

## Entwickeln

    npm install
    npm start          # Programm starten
    npm test           # schnelle Tests
    npm run build && npm run test:app   # Test im echten Programm
    npm run dist       # Installationsdatei unter Windows bauen

Neue Version veröffentlichen: `version` in `package.json` erhöhen und auf `main` pushen. GitHub Actions baut, testet und veröffentlicht sie. Der Update-Knopf im Programm findet sie danach.

Herkunft der Klänge: [LIZENZEN.md](LIZENZEN.md)

## Hände und Fingersatz

„Hände“ zeigt virtuelle Hände auf der Klaviatur, „Finger 1–5“ den vorgeschlagenen Fingersatz auf Balken, Händen, Notenblatt und PDF. Der Vorschlag ist berechnet (`app/js/fingering.js`, Spannweiten nach Parncutt u. a. 1997).

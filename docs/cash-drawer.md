# Kassenschublade am SUNMI D3 Mini

1. Schließe eine kompatible Kassenschublade am RJ12-Kassenanschluss an. Stelle das Schloss auf elektrisches Öffnen und schließe die Schublade.
2. Öffne in der Administration **Betrieb → Terminals**. Wähle das Terminal und dann **Bearbeiten → Kassenschublade → Aktiviert**. Speichere mit **Aktualisieren**. Die Auswahl ist für Terminals im Kassenmodus verfügbar.
3. Rufe bei bestehender Verbindung das Hauptmenü der Kassen-App auf und ziehe die Ansicht von oben nach unten, um die Konfiguration neu zu laden. Die Vorgabe gilt ab dem nächsten erfolgreichen Abruf. Ältere App-Versionen ohne diese Funktion verwenden weiterhin die lokale Einstellung.
4. Für Barverkäufe müssen Barzahlung und die Zuordnung einer Barkasse wie bisher eingerichtet sein. Die Einstellung ändert keine Berechtigungen.

**Aktiviert** und **Deaktiviert** haben Vorrang vor der lokalen Auswahl. Der Schalter in der App ist dann gesperrt. Mit **Geräteeinstellung verwenden** gilt wieder der unter **Einstellungen → Kassenschublade** gespeicherte Wert. Das ist die Voreinstellung für neue und bestehende Terminals. Der lokale Schalter ist anfangs aus und bleibt bei einer Neuzuordnung auf dem Gerät gespeichert.

Die zentrale Einstellung löst selbst keinen Öffnungsimpuls aus. Die App steuert die Schublade nur auf dem SUNMI D3 Mini an. Auf dem SUNMI L3 bleibt die Einstellung ohne Wirkung.

Die App sendet den Öffnungsimpuls nach einer bestätigten Barbuchung bei Verkauf, Ticketverkauf, Aufladung und Nachzahlung. Das gilt auch für eine negative Barsumme im Verkauf, etwa bei einer Pfandrückgabe. Buchungen mit einer Summe von 0,00 €, Karten- und Bändchenzahlungen, abgelehnte Buchungen und der automatische Hintergrundabgleich lösen keinen Impuls aus.

**Bleibt die Schublade zu, prüfe zuerst den Buchungsstatus.** Eine bestätigte Zahlung bleibt gebucht. Wiederhole die Buchung nicht zum Öffnen der Schublade. Prüfe Schalter, Kabel und Schloss. Der Druckdienst kann einen Impuls bestätigen, auch wenn die Schublade mechanisch blockiert ist.

## Gerätetest für die Entwicklung

Der Test verwendet eine lokale Testdatenbank und eine simulierte Serverantwort. Er löst bei eingeschaltetem Testparameter einen echten Impuls aus. Führe ihn auf einem Testgerät mit geschlossener, entriegelter Schublade aus. Prüfe die mechanische Öffnung zusätzlich zum Zähler des SUNMI-Dienstes.

```sh
cd app
./gradlew :app:connectedStandardDebugAndroidTest \
  -Pandroid.testInstrumentationRunnerArguments.class=de.stustapay.stustapay.offline.AutonomousSalesRepositoryTest#sunmiCashDrawerOpensOnceForConfirmedSale \
  -Pandroid.testInstrumentationRunnerArguments.openCashDrawer=true
```

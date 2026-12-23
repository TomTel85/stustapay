# Kassenschublade am SUNMI D3 Mini

1. Schließe eine kompatible Kassenschublade am RJ12-Kassenanschluss an. Stelle das Schloss auf elektrisches Öffnen und schließe die Schublade.
2. Aktiviere in der Android-Kassen-App unter **Einstellungen → Kassenschublade** die automatische Öffnung. Der Schalter ist auf jedem Gerät zunächst aus. Die Auswahl bleibt auf dem Gerät gespeichert, auch wenn du die Kasse neu zuordnest.
3. Für Barverkäufe müssen Barzahlung und die Zuordnung einer Barkasse wie bisher eingerichtet sein. Der Schalter ändert keine Berechtigungen.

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

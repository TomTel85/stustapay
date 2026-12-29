# Online-Status der Terminals

Öffne im Admin-Portal die **Übersicht** eines Arbeitsbereichs und wähle unter
**Betriebsstatus** den Eintrag **Terminals online**. Die Liste zeigt zuerst
ausgefallene Geräte, dann Geräte mit unbekanntem Status und zuletzt die
erreichbaren Geräte. Ein Klick auf ein Gerät öffnet seine Details.

Unter **Betrieb → Terminals** steht der **Online-Status** direkt neben dem Gerätenamen.
Über den Spaltenkopf kannst du nach Status sortieren. Zeige mit der Maus auf den Status
oder halte ihn auf dem Touchscreen gedrückt, um die letzte Meldung zu sehen.

| Anzeige | Bedeutung |
| --- | --- |
| Online | Der Terminalserver hat in den letzten 90 Sekunden eine Meldung dieser Registrierung erhalten. |
| Offline | Seit der letzten Meldung sind mindestens 90 Sekunden vergangen. |
| Noch keine Meldung | Für diese Registrierung ist noch keine Meldung eingegangen. Das gilt auch für ältere App-Versionen ohne diese Funktion. |
| Nicht registriert | Das Gerät hat keine aktive Registrierung. |

Die letzten beiden Fälle zählen als **unbekannt**. Bei einer erneuten Registrierung beginnt
die Messung von vorn. Die Uhrzeit in der Liste gibt den Empfang der letzten Meldung
in der Zeitzone des Browsers an.

Die laufende Kassen-App meldet sich etwa alle 30 Sekunden, auch ohne angemeldete
Kassenkraft. Das aktive Dashboard fragt den Status alle 30 Sekunden ab. Ein Ausfall
ist daher üblicherweise 90 bis 120 Sekunden nach dem letzten Kontakt sichtbar.
Bei einem Fehler beim Abruf erscheint ein Hinweis mit der Möglichkeit, es erneut zu versuchen.

Der Status belegt den Kontakt zwischen App und Terminalserver. Er gibt keine Auskunft
über die Zahlungsbereitschaft, den Kartendienst oder den Drucker. Auch eine beendete
oder von Android pausierte App kann als offline erscheinen.

## Inbetriebnahme

1. Datenbank auf Revision `0000087` migrieren und Terminalserver sowie Admin-API aktualisieren.
2. Admin-Portal und die passende Android-App ausrollen. Der Terminalserver muss
   authentifizierte Anfragen an `POST /heartbeat` über den üblichen API-Pfad annehmen.
3. Ein registriertes Testgerät mit laufender App beobachten. Die letzte Meldung sollte
   sich regelmäßig aktualisieren. An einem ungenutzten Testgerät die Netzwerkverbindung
   trennen, den Wechsel auf **Offline** abwarten und nach der Wiederverbindung prüfen,
   dass das Gerät wieder **Online** erscheint.

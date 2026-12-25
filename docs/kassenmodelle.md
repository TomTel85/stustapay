# Kassenmodelle für Hofladen, Markt und gelegentlichen Verkauf

**Anforderungsentwurf.** Für Modul 2 bleibt die Erfassung des Bargelds offen. Für Modul 3 steht die Auswahl der unbaren Zahlungsarten noch aus. Die Bezeichnung „offene Ladenkasse“ stammt aus der Notiz. Die steuerliche Einordnung des gewählten Ablaufs ist gesondert zu klären.

| Modul | Einsatz | Vorgesehener Ablauf |
| --- | --- | --- |
| 1 · Registrierkasse | Hofladen oder Markt, saisonal, täglich oder wöchentlich geöffnet | Mehrere Produkte in einem Einkauf erfassen, Kartenzahlung anbieten. Als Arbeitsannahme werden auch Barverkäufe einzeln gebucht. |
| 2 · Offene Ladenkasse mit Kartenzahlung | Mehrere Produkte, täglich oder wöchentlich geöffnet | Kartenzahlungen in der App erfassen. Für Bargeld stehen die beiden Abläufe unten zur Wahl. |
| 3 · Bargeldloser Verkauf | Gelegentlich geöffnet, genauer Turnus offen | Keine Barzahlung. Karte, Überweisung oder beide Zahlungsarten stehen zur Wahl. |

Die Öffnungshäufigkeit beschreibt den Einsatz. Die durchgestrichene Grenze von drei Produkten wird nicht übernommen.

## Modul 2 – Was passiert bei einem Barverkauf?

| Schritt | A · Bargeld separat führen | B · Jeden Verkauf in der App buchen |
| --- | --- | --- |
| Öffnen | Wechselgeld separat zählen und festhalten. | Anfangsbestand der zugeordneten Barkasse erfassen. |
| Kunde zahlt bar | Geld in die Barkasse legen und den Vorgang außerhalb der App dokumentieren. | Produkte auswählen, „Bar“ wählen und den Verkauf bestätigen. |
| Kunde zahlt mit Karte | Produkte auswählen und die Kartenzahlung in der App abschließen. | Gleicher Ablauf wie bei A. Der Bargeldbestand bleibt unverändert. |
| Zwischendurch zählen | Den gezählten Betrag mit den separat geführten Aufzeichnungen vergleichen, soweit diese einen Sollbestand liefern. | Den gezählten Betrag mit dem aus den gebuchten Bargeldbewegungen ermittelten Sollbestand vergleichen. |
| Abschließen | Kartenumsatz aus der App und separat ermittelte Bareinnahmen zusammenführen. Der App-Bericht allein zeigt nur den Kartenanteil. | Bar- und Kartenumsätze getrennt ausweisen. Bargeld zählen und die Differenz zum Soll festhalten. |
| Auswertung | Die App kennt bei Barverkäufen weder Artikel noch Stückzahlen. | Die App kann Artikel und Stückzahlen über beide Zahlungsarten auswerten. |

**Entscheidungshilfe.** Wenn die App jederzeit den Bargeld-Sollbestand liefern soll, passt B. Damit wäre der Verkaufsablauf weitgehend identisch mit Modul 1. Wenn Bargeld vollständig außerhalb der App geführt werden soll, passt A. Ein nachträglich eingetragener Tagesbetrag könnte den Tagesbericht ergänzen, liefert aber keinen laufenden Sollbestand.

## Kassensturz im laufenden Betrieb

**Vorgeschlagenes Abnahmekriterium für elektronisch geführte Barkassen.** Eine berechtigte Person kann während der Schicht für eine bestimmte Barkasse den Sollbestand zum Zählzeitpunkt einsehen, den Istbestand erfassen und die Differenz prüfen. Die Zählung beendet die Schicht nicht und löst keine Umbuchung aus. Nachfolgende Verkäufe verändern das Ergebnis der früheren Zählung nicht.

### Beispiel für eine Zwischenzählung

| Vorgang | Bargeld-Soll danach |
| --- | ---: |
| 100 € Wechselgeld zu Beginn | 100 € |
| 30 € Barverkauf | 130 € |
| 50 € Kartenverkauf | 130 € |
| 10 € Bareinlage | 140 € |
| 20 € Barentnahme | 120 € |
| 5 € Rückzahlung in bar | 115 € |

Bei gezählten 113 € zeigt die App **−2 € Differenz** an. Ein anschließender Barverkauf über 4 € erhöht das Soll auf 119 €. Die erste Zählung zeigt weiterhin 115 € Soll und 113 € Ist. Bei Modul 2A fehlen der App die Bargeldbewegungen für diese Rechnung.

## Modul 3 – Wie wird eine Zahlung bestätigt?

| Variante | Ablauf und Abnahmekriterium |
| --- | --- |
| Nur Karte | Die Kasse bietet ausschließlich Kartenzahlung an. Eine abgebrochene Zahlung erzeugt keinen bezahlten Verkauf. |
| Nur Überweisung | Der Kunde erhält Betrag, Bankverbindung und eine eindeutige Referenz. Der Vorgang bleibt bis zur Bestätigung des Zahlungseingangs offen. |
| Karte und Überweisung | Beide Abläufe stehen zur Auswahl. Die Auswertung trennt bestätigte Zahlungen nach Zahlungsart und weist offene Beträge separat aus. |

Für alle Varianten gilt als Vorschlag, dass die App keine Barzahlung anbietet und der Server Barverkäufe auch bei veralteter Gerätekonfiguration ablehnt. Ein Bargeldabschluss entfällt. Bei Überweisung ist zu entscheiden, wer den Eingang prüft und ob die Ware vorher herausgegeben werden darf.

## Abgleich mit StuStaPay

| Bereich | Bereits im Code vorhanden | Zu prüfen oder zu ergänzen |
| --- | --- | --- |
| Sortiment und Bedienung | [Kassenlayouts und Profile](../stustapay/core/schema/till.py) und [Verkäufe mit mehreren Positionen](../stustapay/core/schema/order.py) | Gemeinsame Profile als Vorlagen für die drei Einsatzfälle nutzen. |
| Zahlungsarten | [Administration](../web/apps/administration/src/app/routes/tills/profiles/TillProfileForm.tsx) und [Android-Verkauf](../app/app/src/main/java/de/stustapay/stustapay/ui/sale/SaleSelection.kt) unterstützen getrennte Schalter für Bar-, Karten- und Bändchenzahlung. | Die Durchsetzung im [Verkaufsdienst](../stustapay/core/service/order/order.py) für gesperrte Zahlungsarten mit Tests absichern. Eine direkte Überweisung fehlt als [Zahlungsart im Verkauf](../stustapay/core/schema/order.py). |
| Bargeld | Die [Kassendetails](../web/apps/administration/src/app/routes/tills/tills/TillDetail.tsx) zeigen den Bestand. Die [Abrechnung](../web/apps/administration/src/app/routes/cashiers/CashierCloseOut.tsx) vergleicht Soll und Ist. Der [Abschluss](../stustapay/core/service/cashier.py) beendet die Schicht und bucht Geld um. | Für eine protokollierte Zwischenzählung einen eigenen Ablauf vorsehen. |

**Vorschlag für die Umsetzung.** Mit den vorhandenen Kassenprofilen einen Bar- und Kartenverkauf sowie einen reinen Kartenverkauf erproben. Dabei die Zwischenzählung separat testen. Überweisungen erst einplanen, wenn der Ablauf für den Zahlungseingang feststeht.

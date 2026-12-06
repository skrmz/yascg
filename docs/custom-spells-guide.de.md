# Leitfaden für eigene Zauber

Die mitgelieferte Zauberbibliothek enthält alle 339 Zauber aus dem [SRD 5.2.1](https://www.dndbeyond.com/srd). Die übrigen 52 Zauber aus dem Spielerhandbuch von 2024 sind nicht enthalten, da sie nicht von der Creative-Commons-Lizenz des SRD abgedeckt sind. Du kannst sie manuell als eigene Zauber hinzufügen.

[Liste der nicht im SRD enthaltenen Zauber herunterladen](missing-spells-from-phb.de.md "download").

Mit eigenen Zaubern kannst du die mitgelieferte Zauberbibliothek in Yet Another Spell Card Generator erweitern. Sie werden lokal in deinem Browser gespeichert, erscheinen standardmäßig mit dem Badge **Eigen** und lassen sich wie mitgelieferte Zauber zu Decks hinzufügen und drucken.

Eigene Zauber sind sprachunabhängige Datensätze: Die App übersetzt sie nicht und verknüpft Sprachvarianten nicht automatisch. Es gibt keine Konten oder Cloud-Synchronisierung. Exportiere deine eigenen Zauber regelmäßig, damit du sie wiederherstellen oder in einen anderen Browser übertragen kannst.

## Einen eigenen Zauber in der App erstellen

1. Öffne die **Bibliothek** und wähle **Eigenen Zauber erstellen**.
2. Fülle Name, Grad, Schule, Zeitaufwand, Reichweite, Wirkungsdauer, Konzentration, Ritual, Komponenten, Klassen, Beschreibung und höhere Grade aus. In den Feldern für Beschreibung und höhere Grade wird Markdown unterstützt.
3. Wähle **Zauber speichern**. Der Zauber erscheint in der Zauberbibliothek und kann im Detailbereich bearbeitet werden.

Das Formular bietet keine Felder für `subclasses`, `savingThrow`, `damageTypes` oder `sourceLabel`. Verwende für diese Felder den JSON-Import.

### Zaubertext abkürzen

Der Editor für eigene Zauber bietet **Abkürzen** und **Abkürzung rückgängig machen** für neue Zauber, normale Bearbeitungen eigener Zauber und bearbeitbare Kopien. Beim Bearbeiten der verbalen oder somatischen Komponentenbeschreibungen mitgelieferter SRD-Zauber im eingeschränkten SRD-Override-Editor ist diese Aktion nicht verfügbar.

- Abgekürzt werden nur deine Zauberdaten: Beschreibung, höhere Grade, Zeitaufwand, Reichweite, Wirkungsdauer sowie Komponentenbeschreibungen und Materialkosten. Oberflächenbeschriftungen wie **Zeitaufwand**, **Reichweite** und **Wirkungsdauer** werden nie abgekürzt.
- Die Zuordnung verwendet die Sprache, die beim Öffnen des Editors erfasst wurde. Es gibt nur englische und deutsche Textkataloge; andere Sprachen zeigen einen erklärenden Status, statt auf Englisch auszuweichen.
- Zahlenangaben nach `bis zu`/`up to` werden zu `≤`, wobei Zeiteinheiten kompakt erscheinen, etwa `≤ 1h`, `≤ 10min` und `≤ 3d`. Andere Einheiten behalten ihre normalen Abstände (`≤ 30 ft`); Wendungen ohne Zahl bleiben unverändert.
- In Markdown-Texten wird gewöhnlicher Fließtext abgekürzt; Code, HTML-Attribute, URLs, Linkziele, Linktitel, Linkreferenzkennungen, Bilder, Escapes und Struktursyntax bleiben erhalten.
- **Abkürzung rückgängig machen** und **Kurzbeschreibung rückgängig machen** nutzen einen gemeinsamen Rückgängig-Verlauf, solange der Editor geöffnet ist: Aktionen werden in umgekehrter Reihenfolge rückgängig gemacht. Dabei werden die von der jeweiligen Aktion geänderten Felder wiederhergestellt und spätere manuelle Änderungen an diesen Feldern überschrieben; andere Felder bleiben unberührt.
- Beim Speichern wird der abgekürzte Text gespeichert. Es gibt keine gespeicherte Sicherung und keine automatische Rückabkürzung; bewahre den ursprünglichen Wortlaut bei Bedarf separat auf.

### Eine vorbereitete Kurzbeschreibung anwenden

Wenn du aus einem mitgelieferten SRD-Zauber eine bearbeitbare Kopie erstellst, bietet der Editor **Kurzbeschreibung anwenden** mit dem geprüften Kurztext für die Sprache an, in der der Editor geöffnet wurde. Die Kurzbeschreibungen sind in der App enthalten; im Browser wird nichts erzeugt, und es verlassen keine Daten den Browser.

1. Füge den SRD-Zauber zum aktiven Deck hinzu und wähle **Bearbeitbare Kopie erstellen**.
2. Wähle **Kurzbeschreibung anwenden**. Beschreibung und, sofern vorhanden, höhere Grade werden durch den kürzeren geprüften Text ersetzt.
3. Wähle **Kurzbeschreibung rückgängig machen**, um den vorherigen Text über den oben beschriebenen gemeinsamen Rückgängig-Verlauf wiederherzustellen.
4. Wähle **Zauber speichern** und entscheide, ob der Eintrag im aktiven Deck ersetzt wird. Vorschau und gedruckte Karte verwenden den gekürzten Text.

Diese Aktion ist nur während der ersten Bearbeitungssitzung einer bearbeitbaren Kopie verfügbar. Eine gespeicherte eigene Kopie enthält keinen Verweis auf ihren SRD-Ursprung; beim erneuten Öffnen über **Bearbeiten** wird **Kurzbeschreibung anwenden** daher nicht angeboten. Erstelle stattdessen eine neue bearbeitbare Kopie aus dem SRD-Zauber.

## Eigene Zauber importieren und exportieren

**Import:**

1. Öffne die **Bibliothek** und wähle **Eigene Zauber importieren/exportieren**, dann **Eigene Zauber importieren…**.
2. Wähle eine `.json`-Datei mit höchstens 5 MiB.
3. Warte, bis die Zauberbibliothek und die SRD-Validierungsdaten fertig geladen sind.
4. Prüfe die Validierungszusammenfassung. Wenn eine importierte `id` bereits existiert, wähle **Überspringen**, **Beide behalten** oder **Vorhandenes überschreiben**.
5. Wähle **Import übernehmen**.

Der Import ist atomar: Ein ungültiger Datensatz verwirft die gesamte Datei, sodass nichts geschrieben wird. Ein Import fügt Zauber zur Bibliothek hinzu und verändert niemals das aktive Deck.

**Export:** Öffne die **Bibliothek** und wähle **Eigene Zauber importieren/exportieren**, dann **Eigene Zauber exportieren**. Der Export enthält Definitionen eigener Zauber und alle SRD-Überschreibungen für Komponententexte. Er ist keine Deck-Sicherung; der Deck-Export ist eine separate Aktion mit einer anderen Datei.

## JSON-Format

Die Datei ist ein JSON-Objekt mit dem erforderlichen `type` `"custom-spells"`, einem erforderlichen `spells`-Array und einem optionalen `srdSpellOverrides`-Array. Normale Exporte enthalten `srdSpellOverrides`, gegebenenfalls als `[]`. Jede Zauber-`id` muss innerhalb der Datei eindeutig sein. Das optionale Feld `srdSpellOverrides` speichert sprachspezifische Überschreibungen der verbalen und somatischen Komponententexte mitgelieferter SRD-Zauber. Wird es weggelassen, bleiben bestehende Überschreibungen unverändert.

> **Achtung:** Unbekannte Schlüssel auf oberster Ebene werden abgelehnt. Unbekannte Schlüssel innerhalb eines Zauberdatensatzes werden stillschweigend verworfen, sodass ein Tippfehler ohne Fehler verschwinden kann. Datensätze eigener Zauber haben kein Feld `locale` oder `language`; Sprachvarianten benötigen unterschiedliche IDs.

### Erforderliche Zauberfelder

| Feld            | Typ / Einschränkung                                         | Hinweise                                                                                                                         |
| --------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `id`            | nicht leerer String, maximal 120 Zeichen                    | Eindeutig in der Datei; eine UUID wird empfohlen. Eine ID mit `srd-`-Präfix wird durch eine neue ID ersetzt; dies wird gemeldet. |
| `name`          | nicht leerer String, maximal 120 Zeichen                    | Angezeigter Zaubername.                                                                                                          |
| `level`         | Ganzzahl `0`–`9`                                            | `0` bedeutet Zaubertrick.                                                                                                        |
| `school`        | einer der 8 exakten englischen Schulnamen                   | Groß- und Kleinschreibung beachten.                                                                                              |
| `castingTime`   | nicht leerer String, maximal 500 Zeichen                    | Freitext, etwa `"1 Action"` oder `"1 Aktion"`.                                                                                   |
| `range`         | nicht leerer String, maximal 500 Zeichen                    | Freitext, etwa `"60 feet"` oder `"18 Meter"`.                                                                                    |
| `components`    | Objekt mit drei erforderlichen Booleans                     | `verbal`, `somatic` und `material`.                                                                                              |
| `duration`      | nicht leerer String, maximal 500 Zeichen                    | Freitext, etwa `"Bis zu 1 Minute"`.                                                                                              |
| `concentration` | Boolean                                                     | Auch bei `false` erforderlich.                                                                                                   |
| `ritual`        | Boolean                                                     | Auch bei `false` erforderlich.                                                                                                   |
| `classes`       | Array eindeutiger, exakter englischer Kernklassennamen      | Darf leer sein.                                                                                                                  |
| `description`   | Array aus Strings mit mindestens einem nicht leeren Eintrag | Jeder Eintrag maximal 20.000 Zeichen.                                                                                            |
| `source`        | `"Custom"`                                                  | SRD-Datensätze werden abgelehnt.                                                                                                 |

### Optionale Zauberfelder

| Feld           | Typ / Einschränkung                                      | Hinweise                                                                                      |
| -------------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `subclasses`   | Array eindeutiger Strings, jeweils maximal 500 Zeichen   | Kanonische Werte im Format `"<Class>: <Subclass>"` verwenden, etwa `"Bard: College of Lore"`. |
| `savingThrow`  | `"STR"`, `"DEX"`, `"CON"`, `"INT"`, `"WIS"` oder `"CHA"` | Wird als Metadatum gespeichert; nicht auf der Karte angezeigt.                                |
| `damageTypes`  | Array aus Strings, jeweils maximal 500 Zeichen           | Für lokalisierte Badges die untenstehenden kleingeschriebenen Schadens-Slugs verwenden.       |
| `higherLevels` | Array aus Strings, jeweils maximal 20.000 Zeichen        | Wird unter der lokalisierten Überschrift für höhere Grade angezeigt.                          |
| `sourceLabel`  | String, maximal 500 Zeichen                              | Ersetzt den Standardtext des Badges **Eigen**.                                                |
| `updatedAt`    | nicht negative Ganzzahl                                  | Optionaler Zeitstempel in Millisekunden.                                                      |

Die kombinierte Länge von `description` und `higherLevels` darf 50.000 Zeichen nicht überschreiten.

### Erlaubte Werte

**Schulen:** `Abjuration`, `Conjuration`, `Divination`, `Enchantment`, `Evocation`, `Illusion`, `Necromancy`, `Transmutation`

**Kernklassen:** `Barbarian`, `Bard`, `Cleric`, `Druid`, `Fighter`, `Monk`, `Paladin`, `Ranger`, `Rogue`, `Sorcerer`, `Warlock`, `Wizard`

**Attributswerte:** `STR`, `DEX`, `CON`, `INT`, `WIS`, `CHA`

**Schadensarten:** `acid`, `bludgeoning`, `cold`, `fire`, `force`, `lightning`, `necrotic`, `piercing`, `poison`, `psychic`, `radiant`, `slashing`, `thunder`

Maschinenlesbare Werte bleiben auf Englisch, auch wenn der Zaubertext deutsch oder in einer anderen Sprache ist.

### Komponenten

Die drei Boolean-Flags sind erforderlich. Optionale Textfelder sind `verbalDescription`, `somaticDescription`, `materialDescription` und `materialCost` (jeweils maximal 500 Zeichen). Das optionale Feld `materialConsumed` ist ein Boolean.

### Beschreibung und Markdown

Jeder Eintrag in `description` und `higherLevels` wird zu einem Markdown-Absatz. Rohes HTML wird verworfen, und Links in Zaubertexten werden als reiner Text angezeigt. Eine Markdown-Tabelle, die zu groß für eine Karte ist, blockiert das Drucken dieses Zaubers.

### Vollständiges Beispiel

Dieses Beispiel ist ein eigener Zauber zur Veranschaulichung, inspiriert von [Der tödlichste Witz der Welt](https://de.wikipedia.org/wiki/Der_t%C3%B6dlichste_Witz_der_Welt). Es zeigt alle unterstützten Felder eigener Zauber, einschließlich der optionalen Felder und Komponentendetails.

```json
{
  "type": "custom-spells",
  "spells": [
    {
      "id": "funniest-joke-of-the-world-de",
      "name": "Der tödlichste Witz der Welt",
      "level": 6,
      "school": "Enchantment",
      "castingTime": "1 Aktion",
      "range": "18 Meter",
      "components": {
        "verbal": true,
        "verbalDescription": "Wenn ist das Nunstück git und Slotermeyer? Ja! Beiherhund das Oder die Flipperwaldt gersput!",
        "somatic": true,
        "somaticDescription": "ROFL (vor Lachen auf dem Boden rollen)",
        "material": true,
        "materialDescription": "ein Fetzen Pergament mit der Pointe",
        "materialCost": "5 GM",
        "materialConsumed": true
      },
      "duration": "bis zu 1 Minute",
      "concentration": true,
      "ritual": true,
      "classes": [
        "Bard",
        "Sorcerer",
        "Warlock"
      ],
      "subclasses": [
        "Bard: College of Lore"
      ],
      "savingThrow": "WIS",
      "damageTypes": [
        "psychic"
      ],
      "description": [
        "Du erzählst einen so unfassbar absurden Witz, dass alle, die ihn hören, in unkontrollierbares, immer heftiger werdendes Gelächter ausbrechen. Jede Kreatur innerhalb der Reichweite, die dich hören und verstehen kann, muss einen WEI-RW ablegen.",
        "**Anfänglicher RW.** Bei einem misslungenen RW erleidet die Kreatur **4W8 psychischen Schaden** und erhält für die Wirkungsdauer den Zustand **Handlungsunfähig**, während sie in unkontrollierbares Gelächter ausbricht. Misslingt der RW um 5 oder mehr, erhält sie zusätzlich den Zustand **Betäubt** für die Wirkungsdauer. Bei einem gelungenen RW bleibt die Kreatur unbeeinflusst.",
        "**Eskalierendes Gelächter.** Ab der zweiten Runde muss jede betroffene Kreatur zu Beginn jedes ihrer Züge erneut einen RW ablegen. Das Gelächter wird mit jeder Runde heftiger. Die Kreatur ringt nach Luft, während ihr Körper von unkontrollierbaren Lachkrämpfen geschüttelt wird.",
        "**Tod durch Lachen.** Misslingt einer betroffenen Kreatur einer dieser nachfolgenden RW, stirbt sie augenblicklich vor Lachen. Dieser Tod kann weder durch Resistenz noch durch Immunität gegen psychischen Schaden verhindert werden.",
        "**Den Witz überwinden.** Bei einem gelungenen nachfolgenden RW gewinnt die Kreatur die Kontrolle über sich zurück und der Zauber endet für sie. Alle durch diesen Zauber verursachten Zustände enden sofort.",
        "**Wirkungsdauer und Immunität.** Der Zauber endet, sobald deine Konzentration endet oder 1 Minute vergangen sind, je nachdem, was zuerst eintritt. Alle durch diesen Zauber verursachten Zustände enden mit dem Zauber. Konstrukte und Kreaturen, die die Sprache des Witzes nicht verstehen können, bleiben unbeeinflusst."
      ],
      "higherLevels": [
        "Wenn du diesen Zauber mit einem Zauberplatz des 7. Grades oder höher wirkst, erhöht sich der anfängliche psychische Schaden um 1W8 für jeden Zauberplatzgrad über dem 6. Der tödliche Effekt bleibt unverändert."
      ],
      "source": "Custom",
      "sourceLabel": "Eigen",
      "updatedAt": 1767225600000
    }
  ],
  "srdSpellOverrides": []
}
```

### Fehlerbehebung

| Symptom                                                                | Ursache und Lösung                                                                            |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `Die Nutzdaten müssen ein JSON-Objekt sein.`                           | Die Datei ist ein bloßes Array. Packe die Zauberdatensätze in das Umschlagobjekt.             |
| `Es wurden "custom-spells"-Nutzdaten erwartet…`                        | `type` fehlt oder ist nicht `"custom-spells"`.                                                |
| `Ungültige Nutzdaten bei "spells.0.…"`                                 | Ein Pflichtfeld fehlt, hat den falschen Typ oder verwendet einen nicht kanonischen Enum-Wert. |
| `Doppelte Zauber-ID "…" innerhalb der Importdatei.`                    | Gib jedem Datensatz, auch jeder Sprachvariante, eine eindeutige `id`.                         |
| `… SRD-Datensätze können nicht als eigene Zauber importiert werden.`   | Setze `"source": "Custom"`.                                                                   |
| `Die Datei überschreitet das Importlimit von 5 MiB für eigene Zauber.` | Teile die Datei in kleinere Importe auf.                                                      |
| Die Beschreibung fehlt oder ist leer                                   | Gib mindestens einen nicht leeren `description`-Eintrag an.                                   |

## Mit einem KI-Assistenten generieren

Lade das [JSON-Schema](/custom-spell-card-json-schema.json "download") herunter und übergib es zusammen mit dem obigen JSON-Beispiel und dem folgenden Prompt an deinen KI-Assistenten. Falls unterstützt, konfiguriere das Schema für **Structured Outputs**. Gib am Ende des Prompts die Sprache und das Konzept deines Zaubers an.

```text
Erstelle einen eigenen Zauber nach den Regeln von D&D 5.5e 2024.

Halte dich an das bereitgestellte JSON-Schema und verwende das JSON-Beispiel als strukturelle Referenz. Gib eine vollständige, direkt importierbare custom-spells-JSON-Datei zurück, nicht nur ein einzelnes Zauberobjekt, im obersten Format {"type":"custom-spells","spells":[...],"srdSpellOverrides":[]}.

Anforderungen:
- Halte dich an die Struktur, Datentypen und erlaubten Werte des Schemas.
- Behalte alle Pflichtfelder bei; verwende optionale Felder nur, wenn sie sinnvoll sind.
- Setze source auf "Custom" und erstelle eine eindeutige id, die nicht mit "srd-" beginnt.
- Belasse JSON-Schlüssel und maschinenlesbare Werte auf Englisch. Schreibe alle menschenlesbaren Zaubertexte in der gewünschten Sprache.
- Orientiere dich an den Konventionen für Zauber in D&D 2024 und achte auf eine angemessene Spielbalance.
- Prüfe vor der Ausgabe die JSON-Syntax, die Schemakonformität und die Zaubermechanik.

Gib ausschließlich gültiges JSON zurück, ohne Markdown-Codeblöcke, Erklärungen, Kommentare oder nachgestellte Kommas.

Zaubersprache: <gewünschte Sprache>
Zauberkonzept: <beschreibe hier deinen Zauber>
```

Speichere das generierte JSON als `.json`-Datei und folge der [obigen Importanleitung](#eigene-zauber-importieren-und-exportieren). Die App validiert die Struktur, nicht die Spielbalance oder Regelkorrektheit. Prüfe den Zauber, bevor du ihn am Spieltisch verwendest.

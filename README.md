# ioBroker Data-Mapping Adapter

![Admin table example](docs/images/admin-table-example.svg)

## English Documentation

### What the adapter does

Data-Mapping copies value changes from one ioBroker state to one or more target states.

Typical use cases:

- Mirror one adapter value into an alias state.
- Copy one sensor value into several user-defined states.
- Keep two states synchronized in both directions.
- Forward values without creating JavaScript scripts for every mapping.

### Main Features

- Mapping rows in the ioBroker admin UI.
- Source state with object picker.
- Target state 1 to target state 5 with object picker.
- Per-row `Active` checkbox.
- Per-row `Reverse` checkbox for bidirectional mappings.
- Loop protection for bidirectional mappings.
- Optional initial sync on adapter start.

### 1:1 Mapping

![One to one mapping](docs/images/one-to-one.svg)

Use this when one source state should update exactly one target state.

Example:

| Field | Value |
| --- | --- |
| Active | enabled |
| Reverse | optional |
| Source state | `0_userdata.0.wall_switch` |
| Target state 1 | `alias.0.living_room.light` |

If `Reverse` is enabled, changes from `alias.0.living_room.light` are written back to `0_userdata.0.wall_switch`.

### 1:n Mapping

![One to many mapping](docs/images/one-to-many.svg)

Use this when one source state should update several target states.

Example:

| Field | Value |
| --- | --- |
| Active | enabled |
| Reverse | disabled automatically |
| Source state | `modbus.0.temperature` |
| Target state 1 | `0_userdata.0.temp_display` |
| Target state 2 | `alias.0.heating.temperature` |
| Target state 3 | `mqtt.0.home.temp` |

Reverse mapping is only allowed when exactly one target is configured. If more than one target is set, the reverse checkbox is disabled in the UI and ignored by the adapter logic. This avoids ambiguous writes back to the source.

### Adapter Options

| Option | Description |
| --- | --- |
| Enable mappings | Enables or disables the adapter logic. |
| Write target states with ack=true | Writes mirrored target values as acknowledged values. |
| Sync all active mappings once on adapter start | Reads every source state once and writes it to the configured targets. |
| Loop guard time in ms | Time window used to suppress self-created echo events. |

### ack=true or ack=false

By default the adapter writes target states with `ack=true`. This is recommended for value mirroring because the target receives a confirmed value.

Disable this option if the target state is a writable command state and the receiving adapter must treat the write as a command.

### Loop Protection

When the adapter writes a target state, ioBroker can emit another state change event. Data-Mapping remembers its own writes for a short time and ignores the matching echo. This prevents endless loops for bidirectional mappings.

## Deutsche Dokumentation

### Was macht der Adapter?

Data-Mapping kopiert Wertänderungen von einem ioBroker-Datenpunkt auf einen oder mehrere Ziel-Datenpunkte.

Typische Anwendungsfälle:

- Einen Adapterwert in einen Alias-Datenpunkt spiegeln.
- Einen Sensorwert in mehrere eigene Datenpunkte schreiben.
- Zwei Datenpunkte in beide Richtungen synchron halten.
- Werte weiterreichen, ohne für jedes Mapping ein JavaScript zu schreiben.

### Hauptfunktionen

- Mapping-Zeilen in der ioBroker-Admin-Oberfläche.
- Quell-Datenpunkt mit Objekt-Auswahl.
- Ziel-Datenpunkt 1 bis Ziel-Datenpunkt 5 mit Objekt-Auswahl.
- Checkbox `Aktiv` pro Zeile.
- Checkbox `Rückrichtung` pro Zeile für bidirektionale Mappings.
- Loop-Schutz für bidirektionale Mappings.
- Optionaler Startabgleich beim Adapterstart.

### 1:1 Mapping

![1 zu 1 Mapping](docs/images/one-to-one.svg)

Verwende dies, wenn ein Quell-Datenpunkt genau einen Ziel-Datenpunkt aktualisieren soll.

Beispiel:

| Feld | Wert |
| --- | --- |
| Aktiv | aktiviert |
| Rückrichtung | optional |
| Quell-Datenpunkt | `0_userdata.0.wall_switch` |
| Ziel-Datenpunkt 1 | `alias.0.living_room.light` |

Wenn `Rückrichtung` aktiviert ist, werden Änderungen von `alias.0.living_room.light` zurück auf `0_userdata.0.wall_switch` geschrieben.

### 1:n Mapping

![1 zu n Mapping](docs/images/one-to-many.svg)

Verwende dies, wenn ein Quell-Datenpunkt mehrere Ziel-Datenpunkte aktualisieren soll.

Beispiel:

| Feld | Wert |
| --- | --- |
| Aktiv | aktiviert |
| Rückrichtung | automatisch deaktiviert |
| Quell-Datenpunkt | `modbus.0.temperature` |
| Ziel-Datenpunkt 1 | `0_userdata.0.temp_display` |
| Ziel-Datenpunkt 2 | `alias.0.heating.temperature` |
| Ziel-Datenpunkt 3 | `mqtt.0.home.temp` |

Die Rückrichtung ist nur erlaubt, wenn genau ein Ziel-Datenpunkt konfiguriert ist. Sobald mehr als ein Ziel gesetzt ist, wird die Checkbox in der Oberfläche deaktiviert und von der Adapterlogik ignoriert. Dadurch wird verhindert, dass mehrere Ziele unklar auf eine Quelle zurückschreiben.

### Adapter-Optionen

| Option | Beschreibung |
| --- | --- |
| Mappings aktivieren | Aktiviert oder deaktiviert die Adapterlogik. |
| Ziel-Datenpunkte mit ack=true schreiben | Schreibt gespiegelte Zielwerte als bestätigte Werte. |
| Alle aktiven Mappings beim Adapterstart einmal synchronisieren | Liest alle Quell-Datenpunkte einmal und schreibt sie auf die konfigurierten Ziele. |
| Loop-Schutz-Zeit in ms | Zeitfenster, in dem selbst erzeugte Echo-Events unterdrückt werden. |

### ack=true oder ack=false

Standardmäßig schreibt der Adapter Ziel-Datenpunkte mit `ack=true`. Das ist für reine Wertspiegelung sinnvoll, weil der Ziel-Datenpunkt einen bestätigten Wert erhält.

Deaktiviere diese Option, wenn der Ziel-Datenpunkt ein beschreibbarer Befehls-Datenpunkt ist und der empfangende Adapter den Schreibvorgang als Befehl behandeln soll.

### Loop-Schutz

Wenn der Adapter einen Ziel-Datenpunkt schreibt, kann ioBroker erneut ein State-Change-Event auslösen. Data-Mapping merkt sich eigene Schreibvorgänge kurzzeitig und ignoriert das passende Echo. Dadurch entstehen bei bidirektionalen Mappings keine Endlosschleifen.

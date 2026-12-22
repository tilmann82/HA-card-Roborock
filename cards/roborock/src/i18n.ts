const TEXTS = {
  en: {
    battery: "Battery",
    progress: "Progress",
    unavailable: "Not available",
    unavailable_hint: "The vacuum is not responding.",
    unavailable_stale_hint: "The vacuum is not responding. Showing the last known values.",
    loading: "Loading",
    config_error_title: "Entity not found",
    config_error_hint: "Check the entity in the card editor.",
    controls: "Controls",
    action_start: "Start",
    action_resume: "Resume",
    action_pause: "Pause",
    action_stop: "Stop",
    action_return_home: "Return to dock",
    sending: "Sending command …",
    action_failed: "“{action}” failed. Check the connection and try again.",
    action_no_response:
      "No response from the device. Check that the vacuum is online and try again.",
    no_features: "Controls unavailable: the vacuum reports no supported features.",
    map_alt: "Map of {device}",
    map_empty_title: "No map available",
    map_empty_hint: "No map entity was found for this vacuum.",
    map_unavailable_title: "Map unavailable",
    map_unavailable_hint: "The map is not responding.",
    map_error_title: "Couldn't load the map",
    map_error_hint: "It will be retried on the next update.",
    map_select_label: "Map",
    current_room: "Current room",
    map_select_locked: "Changing the map is locked while cleaning.",
    map_select_unavailable: "Map selection unavailable",
    map_select_failed: "Map change failed. Please try again.",
    map_select_no_response: "No response from the device. Check its status.",
    map_ambiguous: "Image is ambiguous: showing the first map image.",
    rooms_title: "Rooms",
    rooms_empty_title: "No rooms found",
    rooms_empty_hint: "Name your rooms in the Roborock app, then reload.",
    rooms_error_title: "Rooms could not be loaded",
    rooms_error_hint:
      "Check the connection. Rooms without a name in the Roborock app do not appear here.",
    rooms_reload: "Reload",
    rooms_reloading: "Loading …",
  },
  de: {
    battery: "Akku",
    progress: "Fortschritt",
    unavailable: "Nicht verfügbar",
    unavailable_hint: "Der Roboter antwortet nicht.",
    unavailable_stale_hint:
      "Der Roboter antwortet nicht. Angezeigt werden die zuletzt bekannten Werte.",
    loading: "Lädt",
    config_error_title: "Entität nicht gefunden",
    config_error_hint: "Im Karteneditor prüfen.",
    controls: "Steuerung",
    action_start: "Start",
    action_resume: "Fortsetzen",
    action_pause: "Pause",
    action_stop: "Stop",
    action_return_home: "Zum Dock",
    sending: "Befehl wird gesendet …",
    action_failed: "„{action}“ ist fehlgeschlagen. Prüfe die Verbindung und versuche es erneut.",
    action_no_response:
      "Keine Rückmeldung vom Gerät. Prüfe, ob der Roboter online ist, und versuche es erneut.",
    no_features: "Steuerung nicht verfügbar: Der Roboter meldet keine unterstützten Funktionen.",
    map_alt: "Karte von {device}",
    map_empty_title: "Keine Karte verfügbar",
    map_empty_hint: "Für diesen Roboter wurde keine Kartenentität gefunden.",
    map_unavailable_title: "Karte nicht verfügbar",
    map_unavailable_hint: "Die Karte antwortet nicht.",
    map_error_title: "Karte konnte nicht geladen werden",
    map_error_hint: "Beim nächsten Update wird es erneut versucht.",
    map_select_label: "Karte",
    current_room: "Aktueller Raum",
    map_select_locked: "Kartenwechsel ist während der Reinigung gesperrt.",
    map_select_unavailable: "Kartenauswahl nicht verfügbar",
    map_select_failed: "Kartenwechsel fehlgeschlagen. Bitte erneut versuchen.",
    map_select_no_response: "Keine Rückmeldung vom Gerät. Bitte Status prüfen.",
    map_ambiguous: "Bild nicht eindeutig: Es wird das erste Kartenbild gezeigt.",
    rooms_title: "Räume",
    rooms_empty_title: "Keine Räume gefunden",
    rooms_empty_hint: "Benenne deine Räume in der Roborock-App und lade dann neu.",
    rooms_error_title: "Räume konnten nicht geladen werden",
    rooms_error_hint:
      "Prüfe die Verbindung. Räume ohne Namen in der Roborock-App erscheinen hier nicht.",
    rooms_reload: "Neu laden",
    rooms_reloading: "Lädt …",
  },
} as const;

export type TextKey = keyof (typeof TEXTS)["en"];
export type Translate = (key: TextKey) => string;

/** Texts for `hass.language` ("de", "de-AT" …); German while the language is not known yet, English for other languages. */
export function translator(language: string | undefined): Translate {
  const isGerman = language === undefined || language.toLowerCase().startsWith("de");
  const texts = isGerman ? TEXTS.de : TEXTS.en;
  return (key) => texts[key];
}

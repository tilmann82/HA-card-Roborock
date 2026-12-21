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

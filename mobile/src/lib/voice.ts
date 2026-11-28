/**
 * Lecture à voix haute des écrans (bouton haut-parleur).
 *
 * « Fournisseur vocal » interchangeable : aujourd'hui la synthèse vocale du téléphone
 * (français). Le wolof n'est pas proposé par les synthèses vocales : quand les
 * enregistrements audio en wolof existeront, un AudioClipProvider les jouera à la place.
 */
import * as Speech from "expo-speech";

export interface VoiceProvider {
  speak(text: string, onDone?: () => void): void;
  stop(): void;
}

export const deviceSpeech: VoiceProvider = {
  speak(text, onDone) {
    void Speech.stop();
    Speech.speak(text, { language: "fr-FR", rate: 0.95, onDone, onStopped: onDone, onError: onDone });
  },
  stop() {
    void Speech.stop();
  },
};

let current: VoiceProvider = deviceSpeech;
export const voice = {
  speak: (text: string, onDone?: () => void) => current.speak(text, onDone),
  stop: () => current.stop(),
  use: (provider: VoiceProvider) => {
    current = provider;
  },
};

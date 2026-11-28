/** Formations audio : contenu, reprise et lecteur paragraphe par paragraphe. */
import { completedCount, createLessonPlayer, LESSONS, lessonRatio, resumeAt } from "@/domain/trainings";

function fakeSpeaker() {
  const calls: { text: string; done?: () => void }[] = [];
  return {
    calls,
    stops: 0,
    speak(text: string, done?: () => void) {
      calls.push({ text, done });
    },
    stop() {
      this.stops += 1;
    },
    finishLast() {
      calls.at(-1)!.done?.();
    },
  };
}

it("5 leçons complètes, avec un identifiant unique", () => {
  expect(LESSONS).toHaveLength(5);
  expect(new Set(LESSONS.map((l) => l.id)).size).toBe(5);
  for (const l of LESSONS) {
    expect(l.paragraphs.length).toBeGreaterThanOrEqual(4);
    expect(l.takeaway.length).toBeGreaterThan(10);
  }
});

it("reprend là où on s'était arrêté, et au début si la leçon est finie", () => {
  const l = LESSONS[0]!;
  expect(resumeAt(l, undefined)).toBe(0);
  expect(resumeAt(l, { position: 3, done: false })).toBe(3);
  expect(resumeAt(l, { position: 99, done: false })).toBe(l.paragraphs.length - 1);
  expect(resumeAt(l, { position: 3, done: true })).toBe(0);
  expect(lessonRatio(l, { position: 2, done: false })).toBeCloseTo(2 / l.paragraphs.length);
  expect(lessonRatio(l, { position: 0, done: true })).toBe(1);
  expect(completedCount({ [l.id]: { position: 0, done: true }, other: { position: 0, done: true } })).toBe(1);
});

it("lit les paragraphes à la suite, puis annonce la fin", () => {
  const speaker = fakeSpeaker();
  const states: { index: number; playing: boolean }[] = [];
  const onFinish = jest.fn();
  const player = createLessonPlayer({ speaker, paragraphs: ["a", "b", "c"], start: 1, onChange: (s) => states.push(s), onFinish });
  player.play();
  expect(speaker.calls.map((c) => c.text)).toEqual(["b"]);
  speaker.finishLast();
  expect(speaker.calls.map((c) => c.text)).toEqual(["b", "c"]);
  speaker.finishLast();
  expect(onFinish).toHaveBeenCalledTimes(1);
  expect(player.state).toEqual({ index: 2, playing: false });
});

it("une fin de lecture arrivée après la pause n'avance pas", () => {
  const speaker = fakeSpeaker();
  const player = createLessonPlayer({ speaker, paragraphs: ["a", "b", "c"], start: 0, onChange: () => undefined, onFinish: jest.fn() });
  player.play();
  player.pause();
  speaker.finishLast(); // « onStopped » de la synthèse vocale
  expect(player.state).toEqual({ index: 0, playing: false });
  expect(speaker.calls).toHaveLength(1);
  player.play();
  expect(speaker.calls.map((c) => c.text)).toEqual(["a", "a"]);
});

it("sauter à une partie pendant la lecture lit cette partie, l'ancienne fin est ignorée", () => {
  const speaker = fakeSpeaker();
  const player = createLessonPlayer({ speaker, paragraphs: ["a", "b", "c"], start: 0, onChange: () => undefined, onFinish: jest.fn() });
  player.play();
  const stale = speaker.calls[0]!.done!;
  player.goTo(2);
  stale();
  expect(player.state.index).toBe(2);
  expect(speaker.calls.map((c) => c.text)).toEqual(["a", "c"]);
  player.goTo(-5);
  expect(player.state.index).toBe(0);
});

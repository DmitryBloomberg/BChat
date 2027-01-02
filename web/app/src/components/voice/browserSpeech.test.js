import { speakInBrowser } from "./browserSpeech";

beforeEach(() => {
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  window.speechSynthesis = {
    getVoices: () => [{ name: "Pavel", lang: "ru-RU", localService: true }],
    speak: jest.fn(),
    cancel: jest.fn(),
  };
});

test("speaks long text in chunks and selects a Russian voice", async () => {
  const pending = speakInBrowser("Привет. ".repeat(60), new AbortController().signal);
  const synth = window.speechSynthesis;
  expect(synth.speak.mock.calls[0][0].voice.lang).toBe("ru-RU");
  let i = 0;
  while (i < synth.speak.mock.calls.length) synth.speak.mock.calls[i++][0].onend();
  await pending;
  expect(i).toBeGreaterThan(1);
});

test("cancels playback on abort", async () => {
  const controller = new AbortController();
  const pending = speakInBrowser("Привет", controller.signal);
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  expect(window.speechSynthesis.cancel).toHaveBeenCalled();
});

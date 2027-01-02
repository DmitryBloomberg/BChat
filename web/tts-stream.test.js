const test = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const { EventEmitter } = require('node:events');
const { createSpeechStreamer } = require('./tts-stream');

class Response extends EventEmitter {
  constructor() {
    super();
    this.headersSent = false;
    this.writableEnded = false;
    this.chunks = [];
  }
  writeHead(status, headers) { this.status = status; this.headers = headers; this.headersSent = true; }
  write(chunk) { this.chunks.push(chunk); return true; }
  end(chunk) { if (chunk) this.chunks.push(chunk); this.writableEnded = true; }
  destroy() { this.emit('close'); }
}

test('streams before synthesis finishes and caches completed audio', async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  let calls = 0;
  const stream = createSpeechStreamer({ createTts: () => ({
    async setMetadata() {},
    toStream() {
      calls++;
      return { audioStream: Readable.from((async function* () {
        yield Buffer.from('first');
        await gate;
        yield Buffer.from('second');
      })()) };
    },
    close() {},
  }) });
  const response = new Response();
  const pending = stream(response, 'hello', 'voice');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(Buffer.concat(response.chunks).toString(), 'first');
  assert.equal(response.writableEnded, false);
  release();
  await pending;
  const cached = new Response();
  await stream(cached, 'hello', 'voice');
  assert.equal(calls, 1);
  assert.equal(Buffer.concat(cached.chunks).toString(), 'firstsecond');
  assert.equal(cached.headers['Content-Length'], 11);
});

test('retries before sending audio and reports failure after four attempts', async () => {
  let attempts = 0;
  const stream = createSpeechStreamer({ createTts: () => ({
    async setMetadata() { attempts++; throw new Error('offline'); },
    close() {},
  }) });
  await assert.rejects(stream(new Response(), 'hello', 'voice'), { code: 502 });
  assert.equal(attempts, 4);
});

test('does not retry or cache a partially delivered response', async () => {
  let calls = 0;
  const stream = createSpeechStreamer({ createTts: () => ({
    async setMetadata() {},
    toStream() {
      calls++;
      return { audioStream: Readable.from((async function* () {
        yield Buffer.from('partial');
        throw new Error('interrupted');
      })()) };
    },
    close() {},
  }) });
  const response = new Response();
  await stream(response, 'hello', 'voice');
  assert.equal(calls, 1);
  await stream(new Response(), 'hello', 'voice');
  assert.equal(calls, 2);
});

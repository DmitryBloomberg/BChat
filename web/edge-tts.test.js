const test = require('node:test');
const assert = require('node:assert/strict');
const { EdgeTTS, withTimestamp } = require('./edge-tts');
const { MsEdgeTTS } = require('msedge-tts');

test('adds an ISO timestamp to speech headers once', () => {
  const date = new Date('2027-01-02T10:00:00Z');
  for (const path of ['speech.config', 'ssml']) {
    const message = `Content-Type:application/xml\r\nPath:${path}\r\n\r\nbody`;
    const result = withTimestamp(message, date);
    assert.ok(result.includes('\r\nX-Timestamp:2027-01-02T10:00:00.000Z\r\n'));
    assert.equal(withTimestamp(result, date), result);
  }
  assert.equal(withTimestamp('body', date), 'body');
});

test('escapes plain text before it is inserted into SSML', () => {
  const original = MsEdgeTTS.prototype.toStream;
  try {
    MsEdgeTTS.prototype.toStream = (text, options) => ({ text, options });
    const result = Object.create(EdgeTTS.prototype).toStream('A & B < C > D');
    assert.equal(result.text, 'A &amp; B &lt; C &gt; D');
    assert.equal(result.options.rate, '+0%');
  } finally {
    MsEdgeTTS.prototype.toStream = original;
  }
});

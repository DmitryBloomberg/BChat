const { MsEdgeTTS } = require('msedge-tts');

// Edge's read-aloud service expects a timestamp in both message headers.
// msedge-tts 2.1.1 omits it. Keep this workaround local to our client.
function withTimestamp(message, now = new Date()) {
  if (!message.includes('\r\nPath:') || message.includes('\r\nX-Timestamp:')) return message;
  return message.replace('\r\nPath:', `\r\nX-Timestamp:${now.toISOString()}\r\nPath:`);
}

class EdgeTTS extends MsEdgeTTS {
  _send(message, ...args) {
    return super._send(withTimestamp(message), ...args);
  }

  toStream(text) {
    // msedge-tts interpolates text directly into SSML.
    const escaped = String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return super.toStream(escaped, { rate: '+0%', volume: '+0%', pitch: '+0Hz' });
  }
}

module.exports = { EdgeTTS, withTimestamp };

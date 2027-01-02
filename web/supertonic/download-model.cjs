const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const revision = 'aafc6e32416a594460b32413efc49d7fe4ce6d46';
const base = 'https://huggingface.co/supertone-oss-archive/supertonic-3/resolve/' + revision;
const files = [
  'LICENSE',
  ...['duration_predictor.onnx', 'text_encoder.onnx', 'vector_estimator.onnx',
    'vocoder.onnx', 'tts.json', 'unicode_indexer.json'].map(f => 'onnx/' + f),
  ...['M1', 'M2', 'M3', 'M4', 'M5'].map(v => 'voice_styles/' + v + '.json'),
];
for (const file of files) {
  const target = path.join(__dirname, 'assets', file);
  if (fs.existsSync(target) && fs.statSync(target).size > 0) continue;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const result = spawnSync(process.platform === 'win32' ? 'curl.exe' : 'curl', [
    '--fail', '--location', '--retry', '3', '--output', target + '.part', base + '/' + file
  ], { stdio: 'inherit' });
  if (result.error || result.status !== 0) throw new Error('Не удалось скачать ' + file);
  fs.renameSync(target + '.part', target);
}
console.log('Supertonic 3 готов к запуску.');

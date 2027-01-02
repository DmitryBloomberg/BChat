# Supertonic 3

BChat synthesizes Russian speech locally on the server using ONNX Runtime. The
voice selector offers the five male presets M1–M5, with M1 as the default.
No API key is required. The model is loaded on the first request and kept in a
worker thread. Requests are serialized and completed WAV responses are cached
in memory within a 32 MiB limit.

The Linux installer downloads the model automatically. For a manual installation,
run `npm ci` in `web`, then `node supertonic/download-model.cjs` there.
The downloader requires curl and retrieves the pinned Supertonic 3 snapshot.
Expect approximately 400 MB of model files. The first synthesis takes longer
while the ONNX sessions initialize.

The helper is from https://github.com/supertone-oss-archive/supertonic
at commit 1e9799e964ea4c0dad7cde993b65c3c813a7b373, under the MIT license
included in LICENSE. Model weights use the Open RAIL-M license, downloaded to
`assets/LICENSE` with the model. Review its use restrictions before deployment.
Model snapshot: https://huggingface.co/supertone-oss-archive/supertonic-3/tree/aafc6e32416a594460b32413efc49d7fe4ce6d46

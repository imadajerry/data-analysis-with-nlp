// Person detector running fully in the browser (TensorFlow.js + COCO-SSD).
// Loaded lazily so the ~MBs of ML code only download when the monitor is used.
// Only "person" boxes are kept. Nothing is identified, stored or uploaded.
let modelPromise

export function loadDetector() {
  modelPromise ??= (async () => {
    const [tf, cocoSsd] = await Promise.all([
      import('@tensorflow/tfjs'),
      import('@tensorflow-models/coco-ssd'),
    ])
    try { await tf.setBackend('webgl') } catch { await tf.setBackend('cpu') }
    await tf.ready()
    return cocoSsd.load({ base: 'lite_mobilenet_v2' })
  })()
  return modelPromise
}

/** Returns person boxes as normalised [x, y, w, h] plus confidence. */
export async function detectPeople(model, video, minScore = 0.5) {
  const preds = await model.detect(video, 20, minScore)
  const W = video.videoWidth || video.naturalWidth, H = video.videoHeight || video.naturalHeight
  return preds
    .filter((p) => p.class === 'person')
    .map((p) => ({ box: [p.bbox[0] / W, p.bbox[1] / H, p.bbox[2] / W, p.bbox[3] / H], score: p.score }))
}

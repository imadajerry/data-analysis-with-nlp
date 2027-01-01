// Person detector for the service (TensorFlow.js on Node, COCO-SSD files from public/models).
// Only person boxes leave this module. Frames are turned into a tensor, used once and freed.
import { fileURLToPath, pathToFileURL } from 'node:url'
import { demoPeople } from '../src/vision/demo.js'

const MODEL = fileURLToPath(new URL('../public/models/coco-ssd/model.json', import.meta.url))

export async function createDetector({ kind = process.env.DETECTOR ?? 'coco', width, height }) {
  if (kind === 'demo') {
    // Scripted people for trying the service without a camera or model (see src/vision/demo.js).
    const speed = Number(process.env.DEMO_SPEED ?? 1)
    const start = Date.now()
    return { name: 'demo', detect: async () => demoPeople(((Date.now() - start) / 1000) * speed) }
  }
  const tf = await import('@tensorflow/tfjs-node')
  const coco = await import('@tensorflow-models/coco-ssd')
  const model = await coco.load({ base: 'lite_mobilenet_v2', modelUrl: pathToFileURL(MODEL).href })
  return {
    name: 'coco-ssd',
    async detect(rgb) {
      const pixels = new Uint8Array(rgb.buffer, rgb.byteOffset, rgb.length)
      const t = tf.tensor3d(pixels, [height, width, 3], 'int32')
      try {
        const preds = await model.detect(t, 20, 0.5)
        return preds.filter((p) => p.class === 'person').map((p) => ({
          box: [p.bbox[0] / width, p.bbox[1] / height, p.bbox[2] / width, p.bbox[3] / height],
          score: p.score,
        }))
      } finally { t.dispose() }
    },
    memory: () => tf.memory().numTensors,
  }
}

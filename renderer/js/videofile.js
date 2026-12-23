// MediaRecorder writes fragmented MP4 (or WebM) without an overall duration, which
// Windows and many apps (WhatsApp, Instagram uploads) cannot read. Rewrite the
// recording as a standard MP4 with the index at the front, without re-encoding.
import { Input, Output, Conversion, BlobSource, BufferTarget, Mp4OutputFormat, ALL_FORMATS } from '../vendor/mediabunny.min.mjs';

/** @returns {Promise<{ bytes: ArrayBuffer, ext: string }>} */
export async function finishVideo(chunks, mime) {
  const recorded = new Blob(chunks, { type: mime });
  try {
    const input = new Input({ source: new BlobSource(recorded), formats: ALL_FORMATS });
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
    const conversion = await Conversion.init({ input, output });
    if (!conversion.isValid) throw new Error('cannot convert recording');
    await conversion.execute();
    return { bytes: output.target.buffer, ext: 'mp4' };
  } catch (e) {
    console.warn('video rewrite failed, saving the recording as is', e);
    return { bytes: await recorded.arrayBuffer(), ext: mime.startsWith('video/mp4') ? 'mp4' : 'webm' };
  }
}

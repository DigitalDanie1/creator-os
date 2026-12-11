import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const {
    text = '',
    voice = 'ko-KR-InJoonNeural',
    rate = '+0%',
    pitch = '+0Hz',
  } = req.body || {};

  const cleanText = String(text || '').trim();
  if (!cleanText) {
    return res.status(400).json({ ok: false, error: '합성할 텍스트를 입력하세요.' });
  }

  const tts = new MsEdgeTTS();
  try {
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(cleanText, { rate, pitch });
    const chunks = [];
    for await (const chunk of audioStream) {
      chunks.push(chunk);
    }
    const buf = Buffer.concat(chunks);
    const audioDataUrl = `data:audio/mpeg;base64,${buf.toString('base64')}`;
    return res.status(200).json({
      ok: true,
      audioDataUrl,
      bytes: buf.length,
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || 'TTS 합성 오류' });
  } finally {
    try {
      tts.close();
    } catch {
      // ignore
    }
  }
}

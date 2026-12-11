import { analyzeKoreanScript, quickHumanizeKorean, buildScriptPrompt } from '../server/humanizer.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { action = 'analyze', text = '', topic = '', researchItems = [], strictResearchOnly = true, cavemanMode = false, mode = 'draft' } = req.body || {};

  if (action === 'humanize') {
    const humanized = quickHumanizeKorean(text);
    return res.status(200).json({
      humanized,
      before: analyzeKoreanScript(text),
      after: analyzeKoreanScript(humanized),
    });
  }

  if (action === 'prompt') {
    const prompt = buildScriptPrompt({
      topic,
      researchItems,
      strictResearchOnly,
      cavemanMode,
      mode,
      currentScript: text,
    });
    return res.status(200).json({ prompt });
  }

  return res.status(200).json(analyzeKoreanScript(text));
}

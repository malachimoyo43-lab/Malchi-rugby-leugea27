import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build'
      }
    }
  });
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '1mb' }));

  app.post('/api/commentary', async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured in Settings > Secrets for live AI voice commentary.'
      });
      return;
    }

    try {
      const {
        event = 'OPEN_PLAY',
        homeTeam = 'Zimbabwe',
        awayTeam = 'South Africa',
        homeScore = 0,
        awayScore = 0,
        sponsor = 'Malachi Foundation',
        detail = ''
      } = req.body || {};

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Write ONE punchy 14-word max Malachi Rugby League broadcast commentary line for event "${event}" in ${homeTeam} (${homeScore}) vs ${awayTeam} (${awayScore}). Mention Malachi Rugby League or sponsor ${sponsor}. Context: ${detail}.`,
        config: {
          systemInstruction:
            'You are the lead rugby commentator for the Malachi Rugby League broadcast. Keep lines energetic, crisp, and under 16 words.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }
        }
      });

      const line = (response.text ?? '').trim();
      if (!line) {
        res.status(502).json({ error: 'No commentary returned by Gemini.' });
        return;
      }
      res.json({ line });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Commentary generation failed';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/commentary-voice', async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured in Settings > Secrets for AI speech synthesis.'
      });
      return;
    }

    try {
      const text = String(req.body?.text || '').trim().slice(0, 220);
      if (!text) {
        res.status(400).json({ error: 'Missing commentary text.' });
        return;
      }

      const response = await ai.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text,
                speechMetadata: {
                  style: 'Energetic, authoritative sports television rugby commentator'
                }
              }
            ]
          }
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Fenrir' }
            }
          }
        }
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ error: 'No audio returned by Gemini TTS.' });
        return;
      }
      res.json({ audioUrl: `data:audio/wav;base64,${base64Audio}` });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Speech synthesis failed';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/anthem-chant', async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured in Settings > Secrets for AI anthem lyrics.'
      });
      return;
    }

    try {
      const { nation = 'Zimbabwe', sponsor = 'Malachi Foundation' } = req.body || {};
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Write a short 2-line stadium anthem chant (under 24 words total) for the Malachi Rugby League home screen featuring ${nation} and official partner ${sponsor}.`,
        config: {
          systemInstruction:
            'You write uplifting African stadium rugby anthems for the Malachi Rugby League. Keep it rhythmic and concise.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }
        }
      });
      const chant = (response.text ?? '').trim();
      res.json({ chant });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Anthem chant generation failed';
      res.status(500).json({ error: msg });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    process.env.DISABLE_HMR = 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: {
          server: httpServer,
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Malachi League Rugby server listening on port ${PORT}`);
  });
}

startServer().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

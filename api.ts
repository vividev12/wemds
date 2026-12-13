import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import { gerarImagem, TIPOS } from './lib/gerar.ts';

const SENHA = encodeURIComponent(process.env.SITE_PASSWORD || '');
const LIMITE_DIARIO = Number(process.env.LIMITE_DIARIO) || 100;

export const app = express();
const upload = multer({ limits: { files: 4, fileSize: 10 * 1024 * 1024, fieldSize: 200 * 1024 } });

// Contadores em memória: zeram quando o servidor reinicia.
// O teto de verdade é o limite de gastos configurado na conta da OpenAI.
let dia = '';
let geradasHoje = 0;
let errosSenha = 0;
let bloqueadoAte = 0;

const hash = (s: string) => crypto.createHash('sha256').update(s).digest();

// A senha é conferida antes de receber os arquivos.
const protegido: express.RequestHandler = (req, res, next) => {
  if (!SENHA || !process.env.OPENAI_API_KEY) {
    res.status(503).json({ erro: 'Configure OPENAI_API_KEY e SITE_PASSWORD nos Secrets.' });
  } else if (Date.now() < bloqueadoAte) {
    res.status(429).json({ erro: 'Muitas tentativas. Aguarde alguns minutos.' });
  } else if (!crypto.timingSafeEqual(hash(req.get('x-senha') || ''), hash(SENHA))) {
    if (++errosSenha >= 10) {
      errosSenha = 0;
      bloqueadoAte = Date.now() + 5 * 60_000;
    }
    res.status(401).json({ erro: 'Senha incorreta.' });
  } else {
    errosSenha = 0;
    next();
  }
};

app.post('/api/gerar', protegido, upload.array('fotos', 4), async (req, res) => {
  const fotos = (req.files as Express.Multer.File[] | undefined) ?? [];
  const prompt = String(req.body?.prompt || '').trim();

  if (!prompt) return void res.status(400).json({ erro: 'Escreva o prompt.' });
  if (!fotos.length) return void res.status(400).json({ erro: 'Anexe ao menos uma foto.' });
  if (fotos.some((f) => !TIPOS.includes(f.mimetype))) {
    return void res.status(400).json({ erro: 'Use fotos JPG, PNG ou WEBP.' });
  }

  const hoje = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  if (hoje !== dia) {
    dia = hoje;
    geradasHoje = 0;
  }
  if (geradasHoje >= LIMITE_DIARIO) {
    return void res.status(429).json({ erro: `Limite diário de ${LIMITE_DIARIO} imagens atingido.` });
  }
  geradasHoje++;

  try {
    const resultado = await gerarImagem({
      prompt,
      tamanho: req.body?.tamanho,
      qualidade: req.body?.qualidade,
      fotos: fotos.map((f) => ({ dados: f.buffer, nome: f.originalname, tipo: f.mimetype })),
    });
    res.json({ ...resultado, restantes: LIMITE_DIARIO - geradasHoje });
  } catch (e) {
    geradasHoje--;
    console.error(e);
    const msg = e instanceof Error ? e.message : 'Erro desconhecido';
    res.status(502).json({ erro: `Não foi possível gerar: ${msg}` });
  }
});

app.use('/api', (err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  res.status(400).json({ erro: `Arquivo recusado (máx. 4 fotos de 10 MB). ${err.message}` });
});

import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import OpenAI, { toFile } from 'openai';
import sharp from 'sharp';

const PORT = Number(process.env.PORT) || 3000;
const SENHA = encodeURIComponent(process.env.SITE_PASSWORD || '');
const MODELO = process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2.6-flare';
const LIMITE_DIARIO = Number(process.env.LIMITE_DIARIO) || 100;
const TIPOS = ['image/jpeg', 'image/png', 'image/webp'];
const TAMANHOS = ['1024x1536', '1024x1024', '1536x1024'] as const;
const QUALIDADES = ['medium', 'high'] as const;

const MARCA = path.resolve('assets/marca-dagua.png');

// Aplicada no servidor: a prévia sem marca nunca chega ao navegador.
async function comMarcaDagua(imagem: Buffer, size: string) {
  const [largura, altura] = size.split('x').map(Number);
  const marca = await sharp(MARCA).resize(largura, altura, { fit: 'cover' }).toBuffer();
  return sharp(imagem)
    .resize(largura, altura, { fit: 'cover' })
    .composite([{ input: marca }])
    .png()
    .toBuffer();
}

const app = express();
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
  const prompt = String(req.body.prompt || '').trim();
  const size = TAMANHOS.find((t) => t === req.body.tamanho) ?? '1024x1536';
  const quality = QUALIDADES.find((q) => q === req.body.qualidade) ?? 'medium';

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
    const openai = new OpenAI({ maxRetries: 0, timeout: 280_000 });
    const image = await Promise.all(
      fotos.map((f) => toFile(f.buffer, f.originalname, { type: f.mimetype })),
    );
    const r = await openai.images.edit({ model: MODELO, image, prompt, size, quality });
    const b64 = r.data?.[0]?.b64_json;
    if (!b64) throw new Error('A OpenAI não devolveu imagem.');

    const final =
      quality === 'medium'
        ? (await comMarcaDagua(Buffer.from(b64, 'base64'), size)).toString('base64')
        : b64;

    // Preços em US$ por milhão de tokens (dez/2026).
    const u = r.usage;
    const custoUsd = u
      ? (u.input_tokens_details.text_tokens * 5 +
          u.input_tokens_details.image_tokens * 8 +
          u.output_tokens * 30) / 1_000_000
      : null;

    res.json({ imagem: `data:image/png;base64,${final}`, custoUsd, restantes: LIMITE_DIARIO - geradasHoje });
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

if (process.env.NODE_ENV === 'production') {
  const dist = path.resolve('dist');
  app.use(express.static(dist));
  app.use((_req, res) => res.sendFile(path.join(dist, 'index.html')));
} else {
  const { createServer } = await import('vite');
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' });
  app.use(vite.middlewares);
}

app.listen(PORT, '0.0.0.0', () => console.log(`Servidor em http://localhost:${PORT}`));

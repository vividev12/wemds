import crypto from 'node:crypto';
import { getStore } from '@netlify/blobs';
import type { Config } from '@netlify/functions';
import { TIPOS } from '../../lib/gerar';

const json = (dados: unknown, status = 200) => Response.json(dados, { status });
const hash = (s: string) => crypto.createHash('sha256').update(s).digest();

export default async (req: Request) => {
  const senha = encodeURIComponent(process.env.SITE_PASSWORD || '');
  if (!senha || !process.env.OPENAI_API_KEY) {
    return json({ erro: 'Configure OPENAI_API_KEY e SITE_PASSWORD na Netlify.' }, 503);
  }
  if (!crypto.timingSafeEqual(hash(req.headers.get('x-senha') || ''), hash(senha))) {
    await new Promise((ok) => setTimeout(ok, 1500)); // freia tentativa e erro
    return json({ erro: 'Senha incorreta.' }, 401);
  }

  const store = getStore({ name: 'geracoes', consistency: 'strong' });

  // Consulta do andamento
  if (req.method === 'GET') {
    const id = new URL(req.url).searchParams.get('id') || '';
    const resultado = await store.get(`resultado/${id}`, { type: 'json' });
    if (!resultado) return json({ pendente: true }, 202);
    return json(resultado, resultado.erro ? 502 : 200);
  }

  const form = await req.formData().catch(() => null);
  const prompt = String(form?.get('prompt') || '').trim();
  const fotos = (form?.getAll('fotos') ?? []).filter((f): f is File => typeof f !== 'string');
  if (!prompt) return json({ erro: 'Escreva o prompt.' }, 400);
  if (!fotos.length || fotos.length > 4) return json({ erro: 'Anexe de 1 a 4 fotos.' }, 400);
  if (fotos.some((f) => !TIPOS.includes(f.type))) return json({ erro: 'Use fotos JPG, PNG ou WEBP.' }, 400);

  // Limite diário (aproximado). O teto real é o limite de gastos na OpenAI.
  const limite = Number(process.env.LIMITE_DIARIO) || 100;
  const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const usadas = Number(await store.get(`contador/${hoje}`)) || 0;
  if (usadas >= limite) return json({ erro: `Limite diário de ${limite} imagens atingido.` }, 429);
  await store.set(`contador/${hoje}`, String(usadas + 1));

  // Apaga pedidos e resultados de dias anteriores.
  const { blobs } = await store.list();
  await Promise.all(
    blobs
      .filter((b) => /^(pedido|resultado)\//.test(b.key))
      .filter((b) => Date.now() - Number(b.key.split('/')[1].split('-')[0]) > 86_400_000)
      .map((b) => store.delete(b.key)),
  );

  const id = `${Date.now()}-${crypto.randomUUID()}`;
  await store.setJSON(`pedido/${id}`, {
    prompt,
    tamanho: form!.get('tamanho'),
    qualidade: form!.get('qualidade'),
    restantes: limite - usadas - 1,
    fotos: await Promise.all(
      fotos.map(async (f) => ({
        nome: f.name,
        tipo: f.type,
        base64: Buffer.from(await f.arrayBuffer()).toString('base64'),
      })),
    ),
  });

  const r = await fetch(new URL('/.netlify/functions/gerar-background', req.url), {
    method: 'POST',
    body: JSON.stringify({ id }),
  });
  if (r.status !== 202) {
    return json({ erro: `A função em segundo plano não iniciou (código ${r.status}).` }, 502);
  }
  return json({ id }, 202);
};

export const config: Config = { path: '/api/gerar' };

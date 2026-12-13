import path from 'node:path';
import OpenAI, { toFile } from 'openai';
import sharp from 'sharp';

export const TIPOS = ['image/jpeg', 'image/png', 'image/webp'];
const TAMANHOS = ['1024x1536', '1024x1024', '1536x1024'] as const;
const QUALIDADES = ['medium', 'high'] as const;

// 1 = marca original; quanto menor, mais transparente.
const OPACIDADE_MARCA = 0.3;

export interface Pedido {
  prompt: string;
  tamanho: unknown;
  qualidade: unknown;
  fotos: { dados: Buffer; nome: string; tipo: string }[];
}

// A prévia volta com a marca e também limpa, para a equipe baixar após o pagamento.
export async function gerarImagem(pedido: Pedido, timeout = 280_000) {
  const size = TAMANHOS.find((t) => t === pedido.tamanho) ?? '1024x1536';
  const quality = QUALIDADES.find((q) => q === pedido.qualidade) ?? 'medium';

  const openai = new OpenAI({ maxRetries: 0, timeout });
  const image = await Promise.all(
    pedido.fotos.map((f) => toFile(f.dados, f.nome, { type: f.tipo })),
  );
  const r = await openai.images.edit({
    model: process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2.6-flare',
    image,
    prompt: pedido.prompt,
    size,
    quality,
  });
  const b64 = r.data?.[0]?.b64_json;
  if (!b64) throw new Error('A OpenAI não devolveu imagem.');

  const [largura, altura] = size.split('x').map(Number);
  let final = sharp(Buffer.from(b64, 'base64')).resize(largura, altura, { fit: 'cover' });
  let limpa: string | undefined;
  if (quality === 'medium') {
    const semMarca = await final.clone().jpeg({ quality: 93 }).toBuffer();
    limpa = `data:image/jpeg;base64,${semMarca.toString('base64')}`;
    const marca = await sharp(path.resolve('assets/marca-dagua.png'))
      .resize(largura, altura, { fit: 'cover' })
      .ensureAlpha()
      .linear([1, 1, 1, OPACIDADE_MARCA], [0, 0, 0, 0])
      .png()
      .toBuffer();
    final = final.composite([{ input: marca }]);
  }
  // JPEG mantém a resposta abaixo do limite de tamanho da hospedagem.
  const jpeg = await final.jpeg({ quality: 93 }).toBuffer();

  // Preços em US$ por milhão de tokens (dez/2026).
  const u = r.usage;
  const custoUsd = u
    ? (u.input_tokens_details.text_tokens * 5 +
        u.input_tokens_details.image_tokens * 8 +
        u.output_tokens * 30) / 1_000_000
    : null;

  return { imagem: `data:image/jpeg;base64,${jpeg.toString('base64')}`, limpa, custoUsd };
}

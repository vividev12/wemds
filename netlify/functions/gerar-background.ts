import { getStore } from '@netlify/blobs';
import { gerarImagem } from '../../lib/gerar';

// O nome terminado em "-background" permite rodar por até 15 minutos.
// Só processa pedidos já gravados (e autorizados) pela função gerar.
export default async (req: Request) => {
  const { id } = await req.json();
  const store = getStore({ name: 'geracoes', consistency: 'strong' });
  const pedido = await store.get(`pedido/${id}`, { type: 'json' });
  if (!pedido) return;
  await store.delete(`pedido/${id}`); // evita cobrar duas vezes

  try {
    const fotos = pedido.fotos.map((f: { base64: string; nome: string; tipo: string }) => ({
      ...f,
      dados: Buffer.from(f.base64, 'base64'),
    }));
    const resultado = await gerarImagem({ ...pedido, fotos }, 600_000);
    await store.setJSON(`resultado/${id}`, { ...resultado, restantes: pedido.restantes });
  } catch (e) {
    console.error(e);
    const msg = e instanceof Error ? e.message : 'Erro desconhecido';
    await store.setJSON(`resultado/${id}`, { erro: `Não foi possível gerar: ${msg}` });
  }
};

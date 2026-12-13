import React, { useEffect, useState } from 'react';
import { Paperclip, Send, Download, Copy, Check } from 'lucide-react';

interface Resultado {
  imagem: string;
  limpa?: string; // versão sem marca das prévias
  custoUsd: number | null;
  restantes: number;
}

// Reduz a foto no navegador: envio mais rápido e dentro do limite da hospedagem.
async function reduzir(foto: File): Promise<File> {
  const img = await createImageBitmap(foto);
  const escala = Math.min(1, 1536 / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * escala);
  canvas.height = Math.round(img.height * escala);
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob>((ok, falha) =>
    canvas.toBlob((b) => (b ? ok(b) : falha(new Error('Não foi possível ler a foto.'))), 'image/jpeg', 0.9),
  );
  return new File([blob], foto.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' });
}

// A área de transferência só aceita imagem em PNG.
async function paraPng(src: string): Promise<Blob> {
  const img = await createImageBitmap(await (await fetch(src)).blob());
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  canvas.getContext('2d')!.drawImage(img, 0, 0);
  return new Promise((ok, falha) =>
    canvas.toBlob((b) => (b ? ok(b) : falha(new Error('falha'))), 'image/png'),
  );
}

const campo = 'rounded-lg bg-[#0B0B0B] border border-[#343434] px-2.5 py-2 text-sm text-white focus:border-[#FFD400] outline-none';

interface PainelProps {
  numero: number;
  prompt: string;
  onPromptChange: (v: string) => void;
  senha: string;
  onSenhaAceita: () => void;
  onSenhaRecusada: () => void;
  onAmpliar: (imagem: string) => void;
  className?: string;
  ativo: boolean; // recebe o Ctrl+V
  onAtivar: () => void;
}

// Um gerador independente: fotos, prompt e resultados próprios.
export const GeradorPainel: React.FC<PainelProps> = ({
  numero, prompt, onPromptChange, senha, onSenhaAceita, onSenhaRecusada, onAmpliar, className = '', ativo, onAtivar,
}) => {
  const [fotos, setFotos] = useState<File[]>([]);
  const [miniaturas, setMiniaturas] = useState<string[]>([]);
  const [tamanho, setTamanho] = useState('1024x1536');
  const [qualidade, setQualidade] = useState('medium');
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState('');
  const [resultados, setResultados] = useState<Resultado[]>([]);

  useEffect(() => {
    const urls = fotos.map((f) => URL.createObjectURL(f));
    setMiniaturas(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [fotos]);

  const [copiada, setCopiada] = useState('');

  // Usado por colar, arrastar e selecionar.
  const adicionar = (arquivos: Iterable<File>) => {
    const novas = Array.from(arquivos).filter((f) => ['image/jpeg', 'image/png', 'image/webp'].includes(f.type));
    if (novas.length) setFotos((atual) => [...atual, ...novas].slice(0, 4));
    return novas.length;
  };

  useEffect(() => {
    if (!ativo) return;
    const colar = (e: ClipboardEvent) => {
      // Texto colado no prompt continua normal; só imagens são capturadas.
      if (adicionar(e.clipboardData?.files ?? [])) e.preventDefault();
    };
    window.addEventListener('paste', colar);
    return () => window.removeEventListener('paste', colar);
  }, [ativo]);

  const copiar = async (imagem: string) => {
    setErro('');
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': paraPng(imagem) })]);
      setCopiada(imagem);
      setTimeout(() => setCopiada(''), 2000);
    } catch {
      setErro('O navegador não deixou copiar. Use Baixar.');
    }
  };

  const gerar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');
    setGerando(true);
    try {
      const form = new FormData();
      (await Promise.all(fotos.map(reduzir))).forEach((f) => form.append('fotos', f));
      form.append('prompt', prompt);
      form.append('tamanho', tamanho);
      form.append('qualidade', qualidade);
      const headers = { 'x-senha': encodeURIComponent(senha) };
      let r = await fetch('/api/gerar', { method: 'POST', headers, body: form });
      let dados = await r.json().catch(() => null);

      // Na Netlify a geração roda em segundo plano: consulta até ficar pronta.
      const id = r.status === 202 ? dados?.id : null;
      for (let i = 0; id && r.status === 202 && i < 200; i++) {
        await new Promise((ok) => setTimeout(ok, 4000));
        r = await fetch(`/api/gerar?id=${id}`, { headers });
        dados = await r.json().catch(() => null);
      }
      if (r.status === 401) onSenhaRecusada();
      if (!r.ok || !dados?.imagem) throw new Error(dados?.erro || `Servidor indisponível (código ${r.status}).`);
      setResultados((atual) => [dados, ...atual]);
      onSenhaAceita();
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Falha ao gerar.');
    } finally {
      setGerando(false);
    }
  };

  return (
    <section
      aria-label={`Gerador ${numero}`}
      onMouseEnter={onAtivar}
      onFocus={onAtivar}
      onDragOver={(e) => { e.preventDefault(); onAtivar(); }}
      onDrop={(e) => { e.preventDefault(); adicionar(e.dataTransfer.files); }}
      className={`${ativo ? 'lg:!border-[#FFD400]' : ''} flex-col min-h-0 min-w-0 rounded-2xl border-2 border-[#2E2E2E] bg-[#151515] ${className}`}
    >
      <div className="flex items-center justify-between px-3 py-2 border-b border-[#282828]">
        <h3 className="font-display font-extrabold text-[#FFD400] text-xs uppercase tracking-wider">Chat {numero}</h3>
        {gerando && <span className="text-xs text-[#FFD400] animate-pulse">gerando…</span>}
        {!gerando && resultados.length > 0 && <span className="text-xs text-[#B5B5B5]">{resultados.length} pronta(s)</span>}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
        {gerando && <p className="text-sm text-[#FFD400] animate-pulse">Gerando… pode levar até alguns minutos.</p>}
        {erro && <p role="alert" className="text-sm text-red-400">{erro}</p>}
        {!gerando && !erro && resultados.length === 0 && (
          <p className="text-sm text-[#B5B5B5]">Anexe as fotos de referência, cole o prompt e envie.</p>
        )}
        {resultados.map((r, i) => (
          <div key={resultados.length - i} className="space-y-1.5">
            <button type="button" title="Ampliar" onClick={() => onAmpliar(r.imagem)} className="block w-full cursor-zoom-in">
              <img src={r.imagem} alt="Foto gerada" className="w-full rounded-xl" />
            </button>
            <div className="flex items-center justify-between text-xs text-[#B5B5B5]">
              <span>
                {r.custoUsd != null && `Custo: US$ ${r.custoUsd.toFixed(3)} · `}
                restam {r.restantes} hoje
              </span>
              <a href={r.imagem} download={`chat${numero}-foto-${resultados.length - i}.jpg`} className="flex items-center gap-1 text-[#FFD400] font-bold">
                <Download className="w-3.5 h-3.5" /> Baixar
              </a>
            </div>
            <button type="button" onClick={() => copiar(r.imagem)} className="w-full flex items-center justify-center gap-1.5 rounded-lg border-2 border-[#FFD400] py-2 text-xs font-extrabold uppercase text-[#FFD400] hover:bg-[#FFD400]/10 cursor-pointer">
              {copiada === r.imagem ? <><Check className="w-4 h-4" /> Copiada!</> : <><Copy className="w-4 h-4" /> Copiar imagem</>}
            </button>
            {r.limpa && (
              <a href={r.limpa} download={`chat${numero}-foto-${resultados.length - i}-sem-marca.jpg`} className="w-full flex items-center justify-center gap-1.5 rounded-lg bg-[#202020] border border-[#343434] hover:border-[#FFD400] py-2 text-xs font-extrabold uppercase text-white">
                <Download className="w-4 h-4" /> Baixar sem marca
              </a>
            )}
          </div>
        ))}
      </div>

      <form onSubmit={gerar} className="p-3 border-t border-[#282828] space-y-2">
        <div className="flex items-center gap-2 overflow-x-auto">
          <label className="shrink-0 flex items-center gap-1.5 cursor-pointer text-sm font-bold text-[#FFD400] border border-dashed border-[#444] rounded-lg px-3 py-2">
            <Paperclip className="w-4 h-4" /> Fotos (até 4)
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(e) => {
                adicionar(e.target.files ?? []);
                e.target.value = '';
              }}
            />
          </label>
          {miniaturas.map((url, i) => (
            <button key={url} type="button" title="Remover foto" onClick={() => setFotos((a) => a.filter((_, j) => j !== i))} className="shrink-0 cursor-pointer">
              <img src={url} alt={`Referência ${i + 1}`} className="w-10 h-10 object-cover rounded-lg" />
            </button>
          ))}
        </div>

        <p className="hidden lg:block text-[11px] text-[#8A8A8A]">Arraste as fotos aqui ou cole com Ctrl+V</p>

        <textarea required rows={5} placeholder="Prompt" value={prompt} onChange={(e) => onPromptChange(e.target.value)} className={`${campo} w-full resize-y`} />

        <div className="grid grid-cols-2 gap-2">
          <select aria-label="Formato" value={tamanho} onChange={(e) => setTamanho(e.target.value)} className={`${campo} min-w-0`}>
            <option value="1024x1536">Vertical</option>
            <option value="1024x1024">Quadrada</option>
            <option value="1536x1024">Horizontal</option>
          </select>
          <select aria-label="Qualidade" value={qualidade} onChange={(e) => setQualidade(e.target.value)} className={`${campo} min-w-0`}>
            <option value="medium">Com marca</option>
            <option value="high">Sem marca</option>
          </select>
          <button type="submit" disabled={gerando || fotos.length === 0} className="col-span-2 py-2.5 flex items-center justify-center gap-1.5 rounded-lg bg-[#FFD400] text-[#080808] font-extrabold text-sm cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
            <Send className="w-4 h-4" /> Gerar
          </button>
        </div>
      </form>
    </section>
  );
};

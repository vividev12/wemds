import React, { useEffect, useState } from 'react';
import { X, Paperclip, Send, Download } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  prompt: string;
  onPromptChange: (v: string) => void;
}

interface Resultado {
  imagem: string;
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

const campo = 'rounded-lg bg-[#0B0B0B] border border-[#343434] px-3 py-2 text-sm text-white focus:border-[#FFD400] outline-none';

export const ChatGerador: React.FC<Props> = ({ isOpen, onClose, prompt, onPromptChange }) => {
  const [senha, setSenha] = useState(() => {
    try { return localStorage.getItem('senha-gerador') || ''; } catch { return ''; }
  });
  // Só esconde o campo depois que o servidor aceitou a senha neste navegador.
  const [senhaSalva, setSenhaSalva] = useState(() => senha !== '');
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
      if (r.status === 401) {
        try { localStorage.removeItem('senha-gerador'); } catch { /* sem armazenamento */ }
        setSenha('');
        setSenhaSalva(false);
      }
      if (!r.ok || !dados?.imagem) throw new Error(dados?.erro || `Servidor indisponível (código ${r.status}).`);
      setResultados((atual) => [dados, ...atual]);
      try { localStorage.setItem('senha-gerador', senha); } catch { /* sem armazenamento */ }
      setSenhaSalva(true);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Falha ao gerar.');
    } finally {
      setGerando(false);
    }
  };

  // Continua montado quando oculto, para não perder fotos e resultados.
  return (
    <section
      id="gerar-fotos"
      hidden={!isOpen}
      className="scroll-mt-4 w-full max-w-2xl mx-auto px-4 pt-7 sm:pt-10"
    >
      <div className="rounded-2xl border-2 border-[#2E2E2E] bg-[#151515]">
      <div className="flex items-center justify-between px-4 py-3 border-b border-[#282828]">
        <h2 className="font-display font-extrabold text-[#FFD400] text-base uppercase tracking-wider">Gerar minhas fotos</h2>
        <button type="button" onClick={onClose} aria-label="Fechar" className="text-white cursor-pointer">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-3">
        {gerando && <p className="text-sm text-[#FFD400] animate-pulse">Gerando… pode levar até alguns minutos.</p>}
        {erro && <p role="alert" className="text-sm text-red-400">{erro}</p>}
        {!gerando && !erro && resultados.length === 0 && (
          <p className="text-sm text-[#B5B5B5]">Anexe as fotos de referência, cole o prompt e envie.</p>
        )}
        {resultados.map((r, i) => (
          <div key={resultados.length - i} className="space-y-1.5">
            <img src={r.imagem} alt="Foto gerada" className="w-full rounded-xl" />
            <div className="flex items-center justify-between text-xs text-[#B5B5B5]">
              <span>
                {r.custoUsd != null && `Custo: US$ ${r.custoUsd.toFixed(3)} · `}
                restam {r.restantes} hoje
              </span>
              <a href={r.imagem} download={`foto-${resultados.length - i}.jpg`} className="flex items-center gap-1 text-[#FFD400] font-bold">
                <Download className="w-3.5 h-3.5" /> Baixar
              </a>
            </div>
          </div>
        ))}
      </div>

      <form onSubmit={gerar} className="p-3 border-t border-[#282828] space-y-2">
        {!senhaSalva && (
          <input type="password" required placeholder="Senha de acesso" value={senha} onChange={(e) => setSenha(e.target.value)} className={`${campo} w-full`} />
        )}

        <div className="flex items-center gap-2 overflow-x-auto">
          <label className="shrink-0 flex items-center gap-1.5 cursor-pointer text-sm font-bold text-[#FFD400] border border-dashed border-[#444] rounded-lg px-3 py-2">
            <Paperclip className="w-4 h-4" /> Fotos (até 4)
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(e) => {
                const novas = Array.from(e.target.files ?? []);
                setFotos((atual) => [...atual, ...novas].slice(0, 4));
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

        <textarea required rows={3} placeholder="Prompt" value={prompt} onChange={(e) => onPromptChange(e.target.value)} className={`${campo} w-full resize-y`} />

        <div className="flex gap-2">
          <select aria-label="Formato" value={tamanho} onChange={(e) => setTamanho(e.target.value)} className={campo}>
            <option value="1024x1536">Vertical</option>
            <option value="1024x1024">Quadrada</option>
            <option value="1536x1024">Horizontal</option>
          </select>
          <select aria-label="Qualidade" value={qualidade} onChange={(e) => setQualidade(e.target.value)} className={campo}>
            <option value="medium">Prévia (com marca)</option>
            <option value="high">Entrega (sem marca)</option>
          </select>
          <button type="submit" disabled={gerando || fotos.length === 0} className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-[#FFD400] text-[#080808] font-extrabold text-sm cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
            <Send className="w-4 h-4" /> Gerar
          </button>
        </div>
      </form>
      </div>
    </section>
  );
};

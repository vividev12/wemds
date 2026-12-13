import React, { useEffect, useState } from 'react';
import { MessageCircle, X, Paperclip, Send, Download } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  prompt: string;
  onPromptChange: (v: string) => void;
}

interface Resultado {
  imagem: string;
  custoUsd: number | null;
  restantes: number;
}

const campo = 'rounded-lg bg-[#0B0B0B] border border-[#343434] px-3 py-2 text-sm text-white focus:border-[#FFD400] outline-none';

export const ChatGerador: React.FC<Props> = ({ isOpen, onOpen, onClose, prompt, onPromptChange }) => {
  const [senha, setSenha] = useState('');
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
      fotos.forEach((f) => form.append('fotos', f));
      form.append('prompt', prompt);
      form.append('tamanho', tamanho);
      form.append('qualidade', qualidade);
      const r = await fetch('/api/gerar', { method: 'POST', headers: { 'x-senha': encodeURIComponent(senha) }, body: form });
      const dados = await r.json().catch(() => null);
      if (!r.ok || !dados?.imagem) throw new Error(dados?.erro || 'Servidor indisponível.');
      setResultados((atual) => [dados, ...atual]);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Falha ao gerar.');
    } finally {
      setGerando(false);
    }
  };

  // O componente continua montado ao fechar, para não perder fotos e resultados.
  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={onOpen}
        aria-label="Abrir gerador de fotos"
        className="fixed bottom-5 right-5 z-40 w-14 h-14 rounded-full bg-[#FFD400] hover:bg-[#FFCC00] text-[#080808] flex items-center justify-center shadow-2xl cursor-pointer"
      >
        <MessageCircle className="w-6 h-6" />
      </button>
    );
  }

  return (
    <div className="fixed z-50 inset-x-2 bottom-2 sm:inset-x-auto sm:right-5 sm:bottom-5 sm:w-[400px] max-h-[88vh] flex flex-col rounded-2xl border-2 border-[#2E2E2E] bg-[#151515] shadow-2xl">
      <div className="flex items-center justify-between px-4 py-3 border-b border-[#282828]">
        <span className="font-display font-extrabold text-[#FFD400] text-sm uppercase tracking-wider">Gerar fotos</span>
        <button type="button" onClick={onClose} aria-label="Fechar" className="text-white cursor-pointer">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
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
              <a href={r.imagem} download={`foto-${resultados.length - i}.png`} className="flex items-center gap-1 text-[#FFD400] font-bold">
                <Download className="w-3.5 h-3.5" /> Baixar
              </a>
            </div>
          </div>
        ))}
      </div>

      <form onSubmit={gerar} className="p-3 border-t border-[#282828] space-y-2">
        <input type="password" required placeholder="Senha de geração" value={senha} onChange={(e) => setSenha(e.target.value)} className={`${campo} w-full`} />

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
            <option value="medium">Prévia</option>
            <option value="high">Entrega</option>
          </select>
          <button type="submit" disabled={gerando || fotos.length === 0} className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-[#FFD400] text-[#080808] font-extrabold text-sm cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
            <Send className="w-4 h-4" /> Gerar
          </button>
        </div>
      </form>
    </div>
  );
};

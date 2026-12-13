import React, { useEffect, useState } from 'react';
import { ArrowLeft, X } from 'lucide-react';
import { GeradorPainel } from './GeradorPainel';

const TOTAL = 5;

export interface PedidoPrompt {
  texto: string;
  vez: number;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  pedido: PedidoPrompt | null;
}

const lerSenha = () => {
  try { return localStorage.getItem('senha-gerador') || ''; } catch { return ''; }
};

// Tela própria de geração: 5 chats no computador, 1 no celular.
export const Estudio: React.FC<Props> = ({ isOpen, onClose, pedido }) => {
  const [prompts, setPrompts] = useState<string[]>(() => Array(TOTAL).fill(''));
  const [senha, setSenha] = useState(lerSenha);
  const [senhaSalva, setSenhaSalva] = useState(() => lerSenha() !== '');
  const [ampliada, setAmpliada] = useState('');
  const [ativo, setAtivo] = useState(0);

  const mudarPrompt = (i: number, v: string) => setPrompts((a) => a.map((p, j) => (j === i ? v : p)));

  // Prompt vindo do catálogo vai para o primeiro chat vazio.
  useEffect(() => {
    if (!pedido) return;
    setPrompts((atual) => {
      const celular = !window.matchMedia('(min-width: 1024px)').matches;
      const livre = celular ? 0 : Math.max(0, atual.findIndex((p) => !p.trim()));
      return atual.map((p, i) => (i === livre ? pedido.texto : p));
    });
  }, [pedido]);

  useEffect(() => {
    if (!isOpen) return;
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = antes; };
  }, [isOpen]);

  const aceitar = () => {
    try { localStorage.setItem('senha-gerador', senha); } catch { /* sem armazenamento */ }
    setSenhaSalva(true);
  };
  const recusar = () => {
    try { localStorage.removeItem('senha-gerador'); } catch { /* sem armazenamento */ }
    setSenha('');
    setSenhaSalva(false);
  };

  // Continua montado quando oculto, para não perder fotos e resultados.
  return (
    <div
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => e.preventDefault() /* não deixa o navegador abrir o arquivo */}
      className={`fixed inset-0 z-50 flex-col bg-[#080808] ${isOpen ? 'flex' : 'hidden'}`}
    >
      <header className="flex flex-wrap items-center gap-3 px-3 py-2.5 border-b border-[#242424]">
        <button type="button" onClick={onClose} className="flex items-center gap-1.5 text-sm font-bold text-white hover:text-[#FFD400] cursor-pointer">
          <ArrowLeft className="w-4 h-4" /> Catálogo
        </button>
        <h2 className="font-display font-extrabold text-[#FFD400] text-base uppercase tracking-wider">Gerar minhas fotos</h2>
        {!senhaSalva && (
          <input
            type="password"
            placeholder="Senha de acesso"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            className="ml-auto rounded-lg bg-[#0B0B0B] border border-[#FFD400] px-3 py-1.5 text-sm text-white outline-none"
          />
        )}
      </header>

      <div className="flex-1 min-h-0 flex gap-3 p-3 overflow-x-auto">
        {prompts.map((prompt, i) => (
          <GeradorPainel
            key={i}
            numero={i + 1}
            prompt={prompt}
            onPromptChange={(v) => mudarPrompt(i, v)}
            senha={senha}
            onSenhaAceita={aceitar}
            onSenhaRecusada={recusar}
            onAmpliar={setAmpliada}
            ativo={isOpen && ativo === i}
            onAtivar={() => setAtivo(i)}
            className={i === 0 ? 'flex flex-1 lg:min-w-[260px]' : 'hidden lg:flex flex-1 lg:min-w-[260px]'}
          />
        ))}
      </div>

      {ampliada && (
        <div className="fixed inset-0 z-10 flex items-center justify-center bg-black/95 p-4" onClick={() => setAmpliada('')}>
          <img src={ampliada} alt="Foto ampliada" className="max-w-full max-h-full object-contain" />
          <button type="button" aria-label="Fechar" className="absolute top-4 right-4 text-white cursor-pointer">
            <X className="w-6 h-6" />
          </button>
        </div>
      )}
    </div>
  );
};

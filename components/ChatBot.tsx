
import React, { useState, useRef, useEffect } from 'react';
import { MessageCircle, X, Send, Bot, Sparkles, ChevronDown } from 'lucide-react';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}


const ChatBot: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    {
      id: '1',
      role: 'assistant',
      content: 'Olá! Sou o Pizza Bot do Kantinho Delícia 🍕 Posso ajudar com o nosso cardápio, preços, zonas de entrega ou qualquer dúvida! Como posso ajudar?'
    }
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [hasUnread, setHasUnread] = useState(true);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    if (isOpen) {
      setHasUnread(false);
      setTimeout(() => inputRef.current?.focus(), 300);
    }
  }, [isOpen]);

  const sendMessage = async () => {
    if (!input.trim() || isLoading) return;

    const userMsg: Message = { id: Date.now().toString(), role: 'user', content: input };
    const currentInput = input;
    setInput('');
    setMessages(prev => [...prev, userMsg]);
    setIsLoading(true);

    try {
      // A chave e o system prompt ficam no servidor (api/openrouter.js).
      const response = await fetch('/api/openrouter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [
            ...messages.map(m => ({ role: m.role, content: m.content })),
            { role: 'user', content: currentInput }
          ]
        })
      });

      const data = await response.json();

      if (!response.ok || data.error) {
        console.error("Chat API Error:", data.error);
        throw new Error(data.error || 'Erro na API');
      }

      const assistantText = data.content || 'Desculpa, não entendi. 🍕';
      
      setMessages(prev => [...prev, {
        id: Date.now().toString(),
        role: 'assistant',
        content: assistantText
      }]);
    } catch (err: any) {
      console.error(err);
      setMessages(prev => [...prev, {
        id: Date.now().toString(),
        role: 'assistant',
        content: `Ops! Problema de conexão: ${err.message || 'Tente novamente em instantes'}. 🍕`
      }]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  return (
    <>
      {/* Chat Window */}
      {isOpen && (
        <div className="fixed bottom-[110px] right-4 md:right-6 w-[calc(100vw-2rem)] max-w-sm z-[400] flex flex-col h-[480px] bg-slate-950 border border-slate-800 rounded-[32px] overflow-hidden shadow-[0_0_60px_rgba(0,0,0,0.7)] animate-in slide-in-from-bottom-8 fade-in duration-300">
          {/* Header */}
          <div className="flex items-center gap-3 p-5 bg-slate-900 border-b border-slate-800 flex-shrink-0">
            <div className="relative">
              <div className="w-10 h-10 bg-red-600 rounded-2xl flex items-center justify-center shadow-lg shadow-red-900/50">
                <span className="text-xl">🍕</span>
              </div>
              <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-emerald-500 rounded-full border-2 border-slate-900"></div>
            </div>
            <div className="flex-1">
              <p className="text-sm font-black text-white">Pizza Bot</p>
              <p className="text-[10px] font-bold text-emerald-500">Online • Kantinho Delícia</p>
            </div>
            <button 
              onClick={() => setIsOpen(false)}
              className="p-2 rounded-xl hover:bg-slate-800 text-slate-500 hover:text-white transition-all"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 scrollbar-hide">
            {messages.map(msg => (
              <div key={msg.id} className={`flex gap-2.5 ${msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}>
                {msg.role === 'assistant' && (
                  <div className="w-7 h-7 bg-red-600/20 rounded-xl flex items-center justify-center flex-shrink-0 mt-1 border border-red-500/20">
                    <span className="text-sm">🍕</span>
                  </div>
                )}
                <div className={`max-w-[80%] px-4 py-3 rounded-[20px] text-sm font-medium leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-red-600 text-white rounded-tr-sm'
                    : 'bg-slate-900 text-slate-200 border border-slate-800 rounded-tl-sm'
                }`}>
                  {msg.content}
                </div>
              </div>
            ))}

            {isLoading && (
              <div className="flex gap-2.5">
                <div className="w-7 h-7 bg-red-600/20 rounded-xl flex items-center justify-center border border-red-500/20">
                  <span className="text-sm">🍕</span>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded-[20px] rounded-tl-sm px-5 py-4 flex items-center gap-1.5">
                  <div className="w-1.5 h-1.5 bg-red-500 rounded-full animate-bounce [animation-delay:0s]"></div>
                  <div className="w-1.5 h-1.5 bg-red-500 rounded-full animate-bounce [animation-delay:0.15s]"></div>
                  <div className="w-1.5 h-1.5 bg-red-500 rounded-full animate-bounce [animation-delay:0.3s]"></div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input */}
          <div className="p-4 border-t border-slate-800 bg-slate-900/50 flex-shrink-0">
            <div className="flex items-center gap-3 bg-slate-950 border border-slate-800 rounded-2xl px-4 py-3 focus-within:border-red-600 transition-colors">
              <input
                ref={inputRef}
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Qual é a vossa pizza mais…"
                className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-600 outline-none font-medium"
              />
              <button
                onClick={sendMessage}
                disabled={!input.trim() || isLoading}
                className="w-8 h-8 bg-red-600 hover:bg-red-500 disabled:opacity-30 rounded-xl flex items-center justify-center transition-all active:scale-95 flex-shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-[9px] text-slate-600 text-center mt-2 font-bold uppercase tracking-widest">Powered by OpenRouter AI</p>
          </div>
        </div>
      )}

      {/* Bubble Button */}
      <button
        onClick={() => setIsOpen(prev => !prev)}
        className="fixed bottom-[110px] right-4 md:right-6 z-[390] w-14 h-14 bg-red-600 hover:bg-red-500 rounded-[20px] flex items-center justify-center shadow-2xl shadow-red-900/60 transition-all hover:scale-110 active:scale-95"
        style={{ bottom: isOpen ? undefined : '110px' }}
      >
        {isOpen ? (
          <ChevronDown className="w-6 h-6 text-white" />
        ) : (
          <>
            <MessageCircle className="w-6 h-6 text-white" />
            {hasUnread && (
              <span className="absolute -top-1 -right-1 w-4 h-4 bg-yellow-500 rounded-full border-2 border-slate-950 flex items-center justify-center">
                <span className="text-[8px] font-black text-black">1</span>
              </span>
            )}
          </>
        )}
      </button>
    </>
  );
};

export default ChatBot;

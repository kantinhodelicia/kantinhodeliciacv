import React, { useState } from 'react';
import { X, Mail, ArrowRight, AlertCircle, KeyRound } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface Props {
  onClose: () => void;
  onSuccess: () => void;
}

const AdminLogin: React.FC<Props> = ({ onClose, onSuccess }) => {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const sendCode = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError('');
    setLoading(true);
    localStorage.setItem('kd_admin_pending', '1');
    const { error: otpError } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: true, emailRedirectTo: window.location.origin },
    });
    setLoading(false);
    if (otpError) {
      localStorage.removeItem('kd_admin_pending');
      setError(otpError.message || 'Não foi possível enviar o código. Tente novamente.');
      return;
    }
    setCode('');
    setStep('code');
  };

  const verifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    const { error: verifyError } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token: code.trim(),
      type: 'email',
    });
    setLoading(false);
    if (verifyError) {
      setError('Código inválido ou expirado. Confira o código ou peça um novo.');
      return;
    }
    onSuccess();
  };

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center p-6 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-md glass rounded-[40px] p-8 border border-white/10 relative">
        <button onClick={onClose} className="absolute top-5 right-5 p-2 text-slate-500 hover:text-white transition-colors">
          <X className="w-5 h-5" />
        </button>
        <h2 className="text-xl font-black text-white uppercase tracking-tight mb-2">Acesso Administrador</h2>
        <p className="text-slate-400 text-sm mb-6">
          {step === 'email'
            ? 'Enviamos um código para o email da conta de administrador.'
            : <>Código enviado para <strong className="text-white">{email}</strong>. Cole o código do email abaixo. Se o email trouxer só um link, clique nele para entrar.</>}
        </p>

        {error && (
          <div className="mb-4 p-4 bg-red-500/10 border border-red-500/30 rounded-2xl flex items-center gap-3">
            <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0" />
            <p className="text-red-400 text-sm">{error}</p>
          </div>
        )}

        {step === 'email' ? (
          <form onSubmit={sendCode}>
            <div className="relative mb-5">
              <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-2xl pl-12 pr-4 py-4 text-white outline-none focus:border-red-600 transition-colors"
                placeholder="admin@exemplo.com"
                required
                autoComplete="email"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-red-600 hover:bg-red-500 text-white font-black py-4 rounded-2xl transition-all active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-3 uppercase tracking-widest text-sm"
            >
              {loading ? 'A enviar...' : 'Enviar código'}
              {!loading && <ArrowRight className="w-5 h-5" />}
            </button>
          </form>
        ) : (
          <form onSubmit={verifyCode}>
            <div className="relative mb-5">
              <KeyRound className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
              <input
                type="text"
                inputMode="numeric"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 10))}
                className="w-full bg-slate-950 border border-slate-800 rounded-2xl pl-12 pr-4 py-4 text-white text-xl tracking-[0.4em] font-black outline-none focus:border-red-600 transition-colors"
                placeholder="000000"
                required
                autoFocus
                autoComplete="one-time-code"
              />
            </div>
            <button
              type="submit"
              disabled={loading || code.length < 6}
              className="w-full bg-red-600 hover:bg-red-500 text-white font-black py-4 rounded-2xl transition-all active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-3 uppercase tracking-widest text-sm"
            >
              {loading ? 'A verificar...' : 'Entrar'}
              {!loading && <ArrowRight className="w-5 h-5" />}
            </button>
            <div className="flex justify-between mt-4 text-xs">
              <button type="button" onClick={() => { setStep('email'); setError(''); }} className="text-slate-500 hover:text-white transition-colors">
                Mudar email
              </button>
              <button type="button" onClick={() => sendCode()} disabled={loading} className="text-slate-500 hover:text-white transition-colors disabled:opacity-50">
                Reenviar código
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

export default AdminLogin;

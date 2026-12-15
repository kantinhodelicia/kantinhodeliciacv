import React, { useState } from 'react';
import { X, Mail, ArrowRight, AlertCircle, CheckCircle2 } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface Props {
  onClose: () => void;
}

const AdminLogin: React.FC<Props> = ({ onClose }) => {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    localStorage.setItem('kd_admin_pending', '1');
    const { error: otpError } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: window.location.origin, shouldCreateUser: true },
    });
    setLoading(false);
    if (otpError) {
      localStorage.removeItem('kd_admin_pending');
      setError(otpError.message || 'Não foi possível enviar o link. Tente novamente.');
      return;
    }
    setSent(true);
  };

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center p-6 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-md glass rounded-[40px] p-8 border border-white/10 relative">
        <button onClick={onClose} className="absolute top-5 right-5 p-2 text-slate-500 hover:text-white transition-colors">
          <X className="w-5 h-5" />
        </button>
        <h2 className="text-xl font-black text-white uppercase tracking-tight mb-2">Acesso Administrador</h2>
        <p className="text-slate-400 text-sm mb-6">
          Enviamos um link de acesso para o email da conta de administrador.
        </p>

        {sent ? (
          <div className="p-4 bg-green-500/10 border border-green-500/30 rounded-2xl flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-green-500 flex-shrink-0 mt-0.5" />
            <p className="text-green-400 text-sm">
              Link enviado para <strong>{email}</strong>. Abra o email neste dispositivo e clique no link para entrar.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            {error && (
              <div className="mb-4 p-4 bg-red-500/10 border border-red-500/30 rounded-2xl flex items-center gap-3">
                <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0" />
                <p className="text-red-400 text-sm">{error}</p>
              </div>
            )}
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
              {loading ? 'A enviar...' : 'Enviar link'}
              {!loading && <ArrowRight className="w-5 h-5" />}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

export default AdminLogin;

import React, { useState } from 'react';
import { X, Mail, ArrowRight, AlertCircle, KeyRound, Lock, Eye, EyeOff } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface Props {
  onClose: () => void;
  onSuccess: () => void;
}

const ADMIN_EMAIL = 'kantinhodelicia@gmail.com';
const MIN_PASSWORD = 6;
const MIN_CODE = 6;

type AuthErr = { message?: string; status?: number; code?: string } | null | undefined;

// Traduz erros do Supabase Auth para português.
const mapAuthError = (err: AuthErr, context: 'password' | 'otp' | 'verify'): string => {
  const msg = (err?.message || '').toLowerCase();
  const code = (err?.code || '').toLowerCase();

  if (
    err?.status === 429 ||
    code.includes('rate_limit') ||
    msg.includes('rate limit') ||
    msg.includes('too many') ||
    msg.includes('security purposes')
  ) {
    return context === 'password'
      ? 'Demasiadas tentativas. Aguarde alguns minutos e tente novamente.'
      : 'Muitos pedidos de código. Aguarde alguns minutos ou use o código de acesso.';
  }
  if (msg.includes('failed to fetch') || msg.includes('network') || msg.includes('fetch') || err?.status === 0) {
    return 'Sem ligação à internet ou servidor indisponível. Verifique a rede e tente novamente.';
  }
  if (msg.includes('invalid login credentials') || code === 'invalid_credentials') {
    return 'Código de acesso incorreto, ou ainda não foi definido.';
  }
  if (msg.includes('expired') || msg.includes('invalid') || code === 'otp_expired') {
    return context === 'verify'
      ? 'Código inválido ou expirado. Confira o código ou peça um novo.'
      : 'Dados inválidos. Tente novamente.';
  }
  if (msg.includes('signups not allowed') || msg.includes('user not found')) {
    return 'Esta conta não tem acesso de administrador.';
  }
  if (err?.status && err.status >= 500) {
    return 'Servidor temporariamente indisponível. Tente novamente em instantes.';
  }
  return context === 'password'
    ? 'Não foi possível entrar. Tente novamente.'
    : context === 'otp'
    ? 'Não foi possível enviar o código. Tente novamente.'
    : 'Não foi possível verificar o código. Tente novamente.';
};

const AdminLogin: React.FC<Props> = ({ onClose, onSuccess }) => {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'pass' | 'email' | 'code'>('pass');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loginWithPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { error: pwError } = await supabase.auth.signInWithPassword({ email: ADMIN_EMAIL, password });
      if (pwError) {
        setError(mapAuthError(pwError, 'password'));
        return;
      }
      setPassword('');
      onSuccess();
    } catch (err) {
      setError(mapAuthError(err as AuthErr, 'password'));
    } finally {
      setLoading(false);
    }
  };

  const sendCode = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError('');
    setLoading(true);
    localStorage.setItem('kd_admin_pending', '1');
    try {
      const { error: otpError } = await supabase.auth.signInWithOtp({
        email: ADMIN_EMAIL,
        options: { shouldCreateUser: false, emailRedirectTo: window.location.origin },
      });
      if (otpError) {
        localStorage.removeItem('kd_admin_pending');
        setError(mapAuthError(otpError, 'otp'));
        return;
      }
      setCode('');
      setStep('code');
    } catch (err) {
      localStorage.removeItem('kd_admin_pending');
      setError(mapAuthError(err as AuthErr, 'otp'));
    } finally {
      setLoading(false);
    }
  };

  const verifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { error: verifyError } = await supabase.auth.verifyOtp({
        email: ADMIN_EMAIL,
        token: code.trim(),
        type: 'email',
      });
      if (verifyError) {
        setError(mapAuthError(verifyError, 'verify'));
        return;
      }
      onSuccess();
    } catch (err) {
      setError(mapAuthError(err as AuthErr, 'verify'));
    } finally {
      setLoading(false);
    }
  };

  const linkBtn =
    'min-h-[44px] px-3 -mx-3 text-sm text-slate-400 hover:text-white transition-colors disabled:opacity-50';

  return (
    <div className="fixed inset-0 z-[300] overflow-y-auto bg-black/80 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Acesso Administrador">
      <div className="flex min-h-full items-start sm:items-center justify-center p-4 sm:p-6 pb-safe">
        <div className="w-full max-w-md glass rounded-[32px] sm:rounded-[40px] p-6 sm:p-8 border border-white/10 relative my-auto">
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="absolute top-3 right-3 sm:top-5 sm:right-5 min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-400 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
          <h2 className="text-xl font-black text-white uppercase tracking-tight mb-2 pr-10">Acesso Administrador</h2>
          <p className="text-slate-400 text-sm mb-6">
            {step === 'pass'
              ? 'Digite o código de acesso do administrador.'
              : step === 'email'
              ? 'Enviaremos um código para o email da conta de administrador.'
              : <>Código enviado para <strong className="text-white">{ADMIN_EMAIL}</strong>. Cole o código do email abaixo. Se o email trouxer só um link, clique nele para entrar.</>}
          </p>

          {error && (
            <div role="alert" className="mb-4 p-4 bg-red-500/10 border border-red-500/30 rounded-2xl flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
              <p className="text-red-400 text-sm">{error}</p>
            </div>
          )}

          {step === 'pass' ? (
            <form onSubmit={loginWithPassword}>
              <div className="relative mb-2">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500 pointer-events-none" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full min-h-[52px] bg-slate-950 border border-slate-800 rounded-2xl pl-12 pr-14 py-4 text-white text-base outline-none focus:border-red-600 transition-colors"
                  placeholder="Código de acesso"
                  required
                  autoFocus
                  autoComplete="current-password"
                  enterKeyHint="go"
                  aria-describedby="admin-pass-hint"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Ocultar código' : 'Mostrar código'}
                  aria-pressed={showPassword}
                  className="absolute right-0 top-1/2 -translate-y-1/2 min-w-[48px] min-h-[48px] flex items-center justify-center text-slate-400 hover:text-white transition-colors"
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
              <p id="admin-pass-hint" className="text-xs text-slate-400 mb-5 min-h-[1rem]">
                {password.length < MIN_PASSWORD
                  ? `O botão Entrar ativa-se com pelo menos ${MIN_PASSWORD} caracteres (faltam ${MIN_PASSWORD - password.length}).`
                  : ''}
              </p>
              <button
                type="submit"
                disabled={loading || password.length < MIN_PASSWORD}
                className="w-full min-h-[52px] bg-red-600 hover:bg-red-500 text-white font-black py-4 rounded-2xl transition-all active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-3 uppercase tracking-widest text-sm"
              >
                {loading ? 'A entrar...' : 'Entrar'}
                {!loading && <ArrowRight className="w-5 h-5" />}
              </button>
              <div className="mt-2 text-center">
                <button type="button" onClick={() => { setStep('email'); setError(''); }} className={linkBtn}>
                  Esqueci o código — receber link por email
                </button>
              </div>
            </form>
          ) : step === 'email' ? (
            <form onSubmit={sendCode}>
              <div className="relative mb-5">
                <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500 pointer-events-none" />
                <input
                  type="email"
                  value={ADMIN_EMAIL}
                  readOnly
                  aria-label="Email do administrador"
                  className="w-full min-h-[52px] bg-slate-950/60 border border-slate-800 rounded-2xl pl-12 pr-4 py-4 text-slate-300 text-base outline-none cursor-default"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[52px] bg-red-600 hover:bg-red-500 text-white font-black py-4 rounded-2xl transition-all active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-3 uppercase tracking-widest text-sm"
              >
                {loading ? 'A enviar...' : 'Enviar código'}
                {!loading && <ArrowRight className="w-5 h-5" />}
              </button>
              <div className="mt-2">
                <button type="button" onClick={() => { setStep('pass'); setError(''); }} className={linkBtn}>
                  Voltar ao código de acesso
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={verifyCode}>
              <div className="relative mb-2">
                <KeyRound className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500 pointer-events-none" />
                <input
                  type="text"
                  inputMode="numeric"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  className="w-full min-h-[52px] bg-slate-950 border border-slate-800 rounded-2xl pl-12 pr-4 py-4 text-white text-xl tracking-[0.4em] font-black outline-none focus:border-red-600 transition-colors"
                  placeholder="000000"
                  required
                  autoFocus
                  autoComplete="one-time-code"
                  enterKeyHint="go"
                  aria-describedby="admin-code-hint"
                />
              </div>
              <p id="admin-code-hint" className="text-xs text-slate-400 mb-5 min-h-[1rem]">
                {code.length < MIN_CODE
                  ? `O botão Entrar ativa-se com pelo menos ${MIN_CODE} dígitos (faltam ${MIN_CODE - code.length}).`
                  : ''}
              </p>
              <button
                type="submit"
                disabled={loading || code.length < MIN_CODE}
                className="w-full min-h-[52px] bg-red-600 hover:bg-red-500 text-white font-black py-4 rounded-2xl transition-all active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-3 uppercase tracking-widest text-sm"
              >
                {loading ? 'A verificar...' : 'Entrar'}
                {!loading && <ArrowRight className="w-5 h-5" />}
              </button>
              <div className="flex justify-between mt-2">
                <button type="button" onClick={() => { setStep('pass'); setError(''); }} className={linkBtn}>
                  Voltar ao código
                </button>
                <button type="button" onClick={() => sendCode()} disabled={loading} className={linkBtn}>
                  Reenviar código
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

export default AdminLogin;

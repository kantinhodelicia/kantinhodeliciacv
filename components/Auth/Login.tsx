import React, { useState } from 'react';
import { AlertCircle, Zap, Gift, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';

// Logótipo da marca (pizza estilizada com gradiente) — reutilizável.
const BrandLogo: React.FC<{ className?: string }> = ({ className }) => (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
        <defs>
            <linearGradient id="kd-bg" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#f59e0b" />
                <stop offset="0.55" stopColor="#f97316" />
                <stop offset="1" stopColor="#dc2626" />
            </linearGradient>
            <linearGradient id="kd-cheese" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#fff7d6" />
                <stop offset="1" stopColor="#ffd23f" />
            </linearGradient>
        </defs>
        <rect x="2" y="2" width="60" height="60" rx="18" fill="url(#kd-bg)" />
        <rect x="2" y="2" width="60" height="60" rx="18" fill="#000" opacity="0.06" />
        {/* crosta */}
        <path d="M14 22 Q32 12 50 22 L46.5 25.5 Q32 17 17.5 25.5 Z" fill="#b45309" />
        {/* fatia (queijo) */}
        <path d="M17 25 Q32 18 47 25 L32 52 Z" fill="url(#kd-cheese)" />
        {/* pepperoni */}
        <circle cx="28" cy="30" r="3.1" fill="#e11d48" />
        <circle cx="37" cy="33" r="2.4" fill="#e11d48" />
        <circle cx="31.5" cy="40" r="2.7" fill="#e11d48" />
        <circle cx="32" cy="29.5" r="1.2" fill="#fca5a5" opacity="0.8" />
    </svg>
);

const Login: React.FC = () => {
    const { signInWithGoogle } = useAuth();
    const [error, setError] = useState('');
    const [googleLoading, setGoogleLoading] = useState(false);

    const handleGoogle = async () => {
        setError('');
        setGoogleLoading(true);
        try {
            const { error: googleError } = await signInWithGoogle();
            if (googleError) {
                setError(googleError.message || 'Erro ao entrar com Google. Tente novamente.');
            }
        } finally {
            setGoogleLoading(false);
        }
    };

    return (
        <div className="w-full">
            {/* Cartão */}
            <div className="relative overflow-hidden glass rounded-[40px] border border-white/10 shadow-3xl">
                {/* brilho de fundo */}
                <div className="pointer-events-none absolute -top-24 -right-16 w-64 h-64 rounded-full bg-red-600/25 blur-3xl" />
                <div className="pointer-events-none absolute -bottom-24 -left-16 w-64 h-64 rounded-full bg-orange-500/20 blur-3xl" />

                <div className="relative p-8 sm:p-10">
                    {/* Logótipo + nome */}
                    <div className="text-center mb-8">
                        <div className="relative inline-grid place-items-center mb-5">
                            <div className="absolute inset-0 -m-3 rounded-[32px] bg-gradient-to-br from-amber-500/40 to-red-600/40 blur-xl animate-pulse" />
                            <BrandLogo className="relative w-24 h-24 drop-shadow-2xl" />
                        </div>
                        <h1 className="text-3xl sm:text-4xl font-black uppercase tracking-tighter italic leading-none">
                            <span className="text-white">Kantinho</span>{' '}
                            <span className="bg-gradient-to-r from-amber-400 via-orange-500 to-red-600 bg-clip-text text-transparent">Delícia</span>
                        </h1>
                        <p className="mt-2 text-[11px] font-black uppercase tracking-[0.3em] text-slate-500">
                            Premium Experience
                        </p>
                        <p className="mt-4 text-slate-300 text-sm leading-relaxed">
                            A tua pizza artesanal, quentinha e à porta de casa. 🔥
                        </p>
                    </div>

                    {/* Vantagens */}
                    <div className="grid grid-cols-3 gap-2 mb-8">
                        {[
                            { icon: Zap, label: 'Entrega rápida' },
                            { icon: Gift, label: 'Pontos & prémios' },
                            { icon: ShieldCheck, label: 'Pagamento fácil' },
                        ].map(({ icon: Icon, label }) => (
                            <div key={label} className="flex flex-col items-center gap-1.5 rounded-2xl bg-white/5 border border-white/10 px-2 py-3 text-center">
                                <Icon className="w-5 h-5 text-orange-400" />
                                <span className="text-[10px] font-bold uppercase tracking-wide text-slate-300 leading-tight">{label}</span>
                            </div>
                        ))}
                    </div>

                    {error && (
                        <div role="alert" className="mb-5 p-4 bg-red-500/10 border border-red-500/30 rounded-2xl flex items-center gap-3">
                            <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0" />
                            <p className="text-red-400 text-sm font-medium">{error}</p>
                        </div>
                    )}

                    <button
                        type="button"
                        onClick={handleGoogle}
                        disabled={googleLoading}
                        className="group w-full flex items-center justify-center gap-3 bg-white hover:bg-white text-slate-900 font-black py-4 rounded-2xl transition-all active:scale-[0.98] disabled:opacity-60 shadow-lg shadow-black/30 hover:shadow-xl hover:-translate-y-0.5"
                    >
                        {googleLoading ? (
                            <>
                                <div className="w-5 h-5 border-2 border-slate-400 border-t-transparent rounded-full animate-spin" />
                                A entrar...
                            </>
                        ) : (
                            <>
                                <svg className="w-5 h-5" viewBox="0 0 24 24">
                                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                                </svg>
                                Entrar com Google
                            </>
                        )}
                    </button>

                    <p className="mt-4 text-center text-[11px] text-slate-500 leading-relaxed">
                        Entras em segundos, sem compromisso. Ao entrar aceitas os termos do serviço.
                    </p>
                </div>
            </div>
        </div>
    );
};

export { BrandLogo };
export default React.memo(Login);

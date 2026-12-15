import React, { useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';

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
        <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6">
            <div className="w-full max-w-md">
                <div className="text-center mb-10">
                    <div className="inline-block bg-gradient-to-br from-red-600 to-orange-600 p-6 rounded-[32px] mb-6 shadow-2xl shadow-red-900/40">
                        <div className="text-5xl font-black text-white">🍕</div>
                    </div>
                    <h1 className="text-4xl font-black text-white uppercase tracking-tighter italic mb-2">
                        Kantinho <span className="text-red-600">Delícia</span>
                    </h1>
                    <p className="text-slate-500 text-sm font-black uppercase tracking-widest">
                        Premium Experience
                    </p>
                </div>

                <div className="glass rounded-[48px] p-10 shadow-3xl border border-white/10">
                    <h2 className="text-2xl font-black text-white uppercase tracking-tight text-center mb-8">
                        Entrar na Loja
                    </h2>

                    {error && (
                        <div className="mb-6 p-4 bg-red-500/10 border border-red-500/30 rounded-2xl flex items-center gap-3">
                            <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0" />
                            <p className="text-red-400 text-sm font-medium">{error}</p>
                        </div>
                    )}

                    <button
                        type="button"
                        onClick={handleGoogle}
                        disabled={googleLoading}
                        className="w-full flex items-center justify-center gap-3 bg-white hover:bg-slate-100 text-slate-900 font-black py-4 rounded-2xl transition-all active:scale-[0.98] disabled:opacity-50 shadow-lg"
                    >
                        {googleLoading ? (
                            <div className="w-5 h-5 border-2 border-slate-400 border-t-transparent rounded-full animate-spin" />
                        ) : (
                            <svg className="w-5 h-5" viewBox="0 0 24 24">
                                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                            </svg>
                        )}
                        {googleLoading ? 'A entrar com Google...' : 'Entrar com Google'}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default React.memo(Login);

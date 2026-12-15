import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { User } from '../types';
import { supabase } from '../lib/supabase';
import {
    FirebaseUser,
    loginWithGoogle,
    logoutFromFirebase,
    subscribeToFirebaseAuth,
} from '../lib/firebase';

interface AuthContextType {
    user: User | null;
    firebaseUser: FirebaseUser | null;
    loading: boolean;
    signIn: (email: string) => Promise<{ error: any }>;
    verifyOtp: (email: string, token: string, name?: string) => Promise<{ error: any }>;
    signInWithGoogle: () => Promise<{ error: any }>;
    signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (!context) throw new Error('useAuth must be used within an AuthProvider');
    return context;
};

function mapFirebaseAuthError(error: any): string {
    const code = error?.code || '';
    switch (code) {
        case 'auth/popup-closed-by-user':
            return 'Login cancelado. A janela do Google foi fechada antes de concluir.';
        case 'auth/popup-blocked':
            return 'O popup foi bloqueado pelo navegador. Permita popups para este site e tente novamente.';
        case 'auth/cancelled-popup-request':
            return 'Pedido de login cancelado por uma nova tentativa.';
        case 'auth/unauthorized-domain':
            return 'Domínio não autorizado no Firebase. Adicione este domínio em Authentication > Settings > Authorized domains.';
        case 'auth/network-request-failed':
            return 'Erro de rede ao contactar o Google. Verifique a sua ligação e tente novamente.';
        case 'auth/account-exists-with-different-credential':
            return 'Já existe uma conta com este email usando outro método de autenticação.';
        default:
            return error?.message || 'Erro ao autenticar com Google. Tente novamente.';
    }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [user, setUser] = useState<User | null>(null);
    const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
    const [loading, setLoading] = useState(true);

    const supabaseUserRef = useRef<any>(null);
    const firebaseUserRef = useRef<FirebaseUser | null>(null);
    const supabaseReadyRef = useRef(false);
    const firebaseReadyRef = useRef(false);

    const resolveInitialLoading = () => {
        if (supabaseReadyRef.current && firebaseReadyRef.current) {
            setLoading(false);
        }
    };

    const syncProfile = async (userId: string, email?: string, name?: string) => {
        try {
            // 1. Tentar carregar perfil existente (id = auth.users.id no Supabase)
            let { data: profile, error: fetchError } = await supabase
                .from('profiles')
                .select('*')
                .eq('id', userId)
                .single();

            // 2. Se não existir, criar (Garante que novos utilizadores Email/OTP funcionem)
            if (!profile || fetchError) {
                const pendingName = localStorage.getItem('kd_pending_name');
                const finalName = name || pendingName || email?.split('@')[0] || 'Cliente';
                localStorage.removeItem('kd_pending_name');

                const { data: newProfile, error: insertError } = await supabase
                    .from('profiles')
                    .insert([{
                        id: userId,
                        name: finalName,
                        full_name: finalName,
                        email: email,
                        level: 'BRONZE'
                    }])
                    .select()
                    .single();

                if (insertError) {
                    console.error('Erro ao criar perfil no sync:', insertError);
                    setUser({
                        name: finalName,
                        phone: '',
                        level: 'BRONZE',
                        points: 0,
                        ordersCount: 0,
                        isAdmin: false
                    });
                    return;
                }
                profile = newProfile;
            }

            if (profile) {
                setUser({
                    name: profile.name,
                    phone: profile.phone || '',
                    level: profile.level as any,
                    points: profile.points || 0,
                    ordersCount: profile.orders_count || 0,
                    isAdmin: profile.is_admin || false
                });
            }
        } catch (e) {
            console.error('Critical Profile Sync Error:', e);
        } finally {
            setLoading(false);
        }
    };

    const syncFirebaseProfile = async (fbUser: FirebaseUser) => {
        const email = fbUser.email || undefined;
        const finalName = fbUser.displayName || email?.split('@')[0] || 'Cliente';

        try {
            if (email) {
                const { data: existingProfile, error: fetchError } = await supabase
                    .from('profiles')
                    .select('*')
                    .eq('email', email)
                    .maybeSingle();

                if (!fetchError && existingProfile) {
                    setUser({
                        name: existingProfile.name || finalName,
                        phone: existingProfile.phone || '',
                        level: (existingProfile.level as any) || 'BRONZE',
                        points: existingProfile.points || 0,
                        ordersCount: existingProfile.orders_count || 0,
                        isAdmin: existingProfile.is_admin || false
                    });
                    return;
                }
            }

            // Fallback imediato para garantir login mesmo que o RLS/FK do Supabase exija auth.users
            setUser({
                name: finalName,
                phone: '',
                level: 'BRONZE',
                points: 0,
                ordersCount: 0,
                isAdmin: false
            });
        } catch (e) {
            console.error('Erro ao sincronizar perfil Google com Supabase:', e);
            setUser({
                name: finalName,
                phone: '',
                level: 'BRONZE',
                points: 0,
                ordersCount: 0,
                isAdmin: false
            });
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        // Timeout de segurança: se Supabase ou Firebase não responderem em 5 seg, destrancamos a UI
        const safetyTimeout = setTimeout(() => {
            console.warn('Auth sync timeout reached. Unlocking UI.');
            setLoading(false);
        }, 5000);

        // 1. Estado inicial Supabase (Email / OTP)
        supabase.auth.getSession().then(({ data: { session } }) => {
            supabaseUserRef.current = session?.user ?? null;
            supabaseReadyRef.current = true;

            if (session?.user) {
                syncProfile(session.user.id, session.user.email, session.user.user_metadata?.full_name);
            } else {
                resolveInitialLoading();
            }
        }).catch(() => {
            supabaseReadyRef.current = true;
            resolveInitialLoading();
        });

        // 2. Listener Supabase Auth (Email / OTP)
        const { data: { subscription } } = supabase.auth.onAuthStateChange(async (_event, session) => {
            supabaseUserRef.current = session?.user ?? null;
            supabaseReadyRef.current = true;

            if (session?.user) {
                await syncProfile(session.user.id, session.user.email, session.user.user_metadata?.full_name);
            } else if (!firebaseUserRef.current) {
                setUser(null);
                resolveInitialLoading();
            } else {
                resolveInitialLoading();
            }
        });

        // 3. Listener Firebase Auth (Google Sign-In)
        const unsubscribeFirebase = subscribeToFirebaseAuth(async (fbUser) => {
            firebaseUserRef.current = fbUser;
            setFirebaseUser(fbUser);
            firebaseReadyRef.current = true;

            if (fbUser) {
                await syncFirebaseProfile(fbUser);
            } else if (!supabaseUserRef.current) {
                setUser(null);
                resolveInitialLoading();
            } else {
                resolveInitialLoading();
            }
        });

        return () => {
            subscription.unsubscribe();
            unsubscribeFirebase();
            clearTimeout(safetyTimeout);
        };
    }, []);

    // Login por Email/OTP via Supabase (mantido)
    const signIn = async (email: string) => {
        try {
            if (!email) throw new Error('Email obrigatório');
            setLoading(true);

            const { error } = await supabase.auth.signInWithOtp({
                email,
                options: {
                    emailRedirectTo: window.location.origin,
                }
            });

            if (error) throw error;
            return { error: null };
        } catch (error) {
            console.error('Erro no signIn OTP:', error);
            return { error };
        } finally {
            setLoading(false);
        }
    };

    // Verificação OTP via Supabase (mantido)
    const verifyOtp = async (email: string, token: string, name?: string) => {
        try {
            setLoading(true);
            const { error } = await supabase.auth.verifyOtp({
                email,
                token,
                type: 'signup',
            });

            let finalError = error;
            if (error && error.message.includes('Token has expired or is invalid')) {
                const { error: loginError } = await supabase.auth.verifyOtp({
                    email,
                    token,
                    type: 'magiclink',
                });
                finalError = loginError;
            }

            if (finalError) throw finalError;

            if (name) {
                localStorage.setItem('kd_pending_name', name);
            }

            return { error: null };
        } catch (error) {
            console.error('Erro no verifyOtp:', error);
            return { error };
        } finally {
            setLoading(false);
        }
    };

    // Login com Google via Firebase Authentication (Popup)
    const signInWithGoogle = async () => {
        try {
            const credential = await loginWithGoogle();
            if (credential.user) {
                await syncFirebaseProfile(credential.user);
            }
            return { error: null };
        } catch (error: any) {
            console.error('Erro no signInWithGoogle (Firebase):', error);
            return {
                error: {
                    code: error?.code,
                    message: mapFirebaseAuthError(error),
                }
            };
        }
    };

    // Logout completo (Firebase + Supabase)
    const signOut = async () => {
        await Promise.allSettled([
            logoutFromFirebase(),
            supabase.auth.signOut(),
        ]);
        firebaseUserRef.current = null;
        supabaseUserRef.current = null;
        setFirebaseUser(null);
        localStorage.removeItem('kd_user');
        setUser(null);
    };

    const value = React.useMemo(() => ({
        user,
        firebaseUser,
        loading,
        signIn,
        verifyOtp,
        signInWithGoogle,
        signOut
    }), [user, firebaseUser, loading]);

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

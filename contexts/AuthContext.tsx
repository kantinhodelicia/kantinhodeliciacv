import React, { createContext, useContext, useEffect, useState } from 'react';
import { User } from '../types';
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
    switch (error?.code || '') {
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
        default:
            return error?.message || 'Erro ao autenticar com Google. Tente novamente.';
    }
}

// Só mostra o botão de administrador para esta conta Google. A proteção real dos dados
// está no servidor (papel staff/superadmin no Supabase), este e-mail só controla a interface.
const ADMIN_EMAIL = 'kantinhodelicia@gmail.com';

function toAppUser(fbUser: FirebaseUser): User {
    return {
        name: fbUser.displayName || fbUser.email?.split('@')[0] || 'Cliente',
        phone: fbUser.phoneNumber || '',
        email: fbUser.email || '',
        photoURL: fbUser.photoURL || '',
        memberSince: fbUser.metadata?.creationTime || '',
        level: 'BRONZE',
        points: 0,
        ordersCount: 0,
        isAdmin: fbUser.emailVerified && fbUser.email?.toLowerCase() === ADMIN_EMAIL,
    };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [user, setUser] = useState<User | null>(null);
    const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const safetyTimeout = setTimeout(() => setLoading(false), 5000);
        const unsubscribe = subscribeToFirebaseAuth((fbUser) => {
            setFirebaseUser(fbUser);
            setUser(fbUser ? toAppUser(fbUser) : null);
            setLoading(false);
        });
        return () => {
            unsubscribe();
            clearTimeout(safetyTimeout);
        };
    }, []);

    const signInWithGoogle = async () => {
        try {
            await loginWithGoogle();
            return { error: null };
        } catch (error: any) {
            console.error('Erro no signInWithGoogle (Firebase):', error);
            return { error: { code: error?.code, message: mapFirebaseAuthError(error) } };
        }
    };

    const signOut = async () => {
        await logoutFromFirebase();
        setFirebaseUser(null);
        localStorage.removeItem('kd_user');
        setUser(null);
    };

    const value = React.useMemo(
        () => ({ user, firebaseUser, loading, signInWithGoogle, signOut }),
        [user, firebaseUser, loading]
    );

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

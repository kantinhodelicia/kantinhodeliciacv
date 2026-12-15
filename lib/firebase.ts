import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import {
    getAuth,
    GoogleAuthProvider,
    signInWithPopup,
    signOut,
    onAuthStateChanged,
    Auth,
    User as FirebaseUser,
    UserCredential,
} from 'firebase/auth';

const firebaseConfig = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
    appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
};

export const isFirebaseConfigured = Boolean(
    firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId
);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;

if (isFirebaseConfigured) {
    app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
    auth = getAuth(app);
} else {
    console.warn(
        'Credenciais do Firebase não encontradas. O login com Google ficará desativado até configurar as variáveis VITE_FIREBASE_*.'
    );
}

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
    prompt: 'select_account',
});

/**
 * Inicia sessão com Google usando Firebase Authentication (Popup).
 */
export async function loginWithGoogle(): Promise<UserCredential> {
    if (!auth) {
        throw new Error(
            'Firebase não configurado. Verifique as variáveis de ambiente VITE_FIREBASE_*.'
        );
    }
    return signInWithPopup(auth, googleProvider);
}

/**
 * Termina a sessão do utilizador no Firebase Authentication.
 */
export async function logoutFromFirebase(): Promise<void> {
    if (!auth) return;
    await signOut(auth);
}

/**
 * Subscreve alterações do estado de autenticação do Firebase.
 */
export function subscribeToFirebaseAuth(
    callback: (user: FirebaseUser | null) => void
): () => void {
    if (!auth) {
        callback(null);
        return () => {};
    }
    return onAuthStateChanged(auth, callback);
}

export { app, auth, googleProvider };
export type { FirebaseUser };

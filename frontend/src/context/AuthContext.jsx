import { createContext, useContext, useState, useEffect } from 'react';
import {
    onAuthStateChanged,
    signInWithPopup,
    signOut,
} from 'firebase/auth';
import { auth, googleProvider } from '../config/firebase';
import api from '../api/axios';

const AuthContext = createContext(null);

export const useAuth = () => {
    const ctx = useContext(AuthContext);
    if (!ctx) throw new Error('useAuth must be used within AuthProvider');
    return ctx;
};

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    const [dbUser, setDbUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const [token, setToken] = useState(null);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
            if (firebaseUser) {
                setUser(firebaseUser);
                const idToken = await firebaseUser.getIdToken();
                setToken(idToken);

                // Fetch DB user profile
                try {
                    const res = await api.get('/auth/me', {
                        headers: { Authorization: `Bearer ${idToken}` },
                    });
                    setDbUser(res.data.user);
                } catch (err) {
                    // User might not be registered yet
                    setDbUser(null);
                }
            } else {
                setUser(null);
                setDbUser(null);
                setToken(null);
            }
            setLoading(false);
        });

        return () => unsubscribe();
    }, []);

    const loginWithGoogle = async () => {
        try {
            const result = await signInWithPopup(auth, googleProvider);
            return result.user;
        } catch (error) {
            console.error('Google login error:', error);
            throw error;
        }
    };

    const logout = async () => {
        await signOut(auth);
        setUser(null);
        setDbUser(null);
        setToken(null);
    };

    const register = async (profileData) => {
        if (!token) throw new Error('Not authenticated');
        const res = await api.post('/auth/register', profileData, {
            headers: { Authorization: `Bearer ${token}` },
        });
        setDbUser(res.data.user);
        return res.data.user;
    };

    const updateProfile = async (profileData) => {
        if (!token) throw new Error('Not authenticated');
        const res = await api.put('/auth/profile', profileData, {
            headers: { Authorization: `Bearer ${token}` },
        });
        setDbUser(res.data.user);
        return res.data.user;
    };

    const refreshToken = async () => {
        if (user) {
            const newToken = await user.getIdToken(true);
            setToken(newToken);
            return newToken;
        }
        return null;
    };

    const value = {
        user,
        dbUser,
        token,
        loading,
        loginWithGoogle,
        logout,
        register,
        updateProfile,
        refreshToken,
        isAuthenticated: !!user,
        isRegistered: !!dbUser && !!dbUser.section,
        isVerified: dbUser?.status === 'verified',
        isAdmin: dbUser?.role === 'admin',
    };

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export default AuthContext;

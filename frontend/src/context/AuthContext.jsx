import { createContext, useContext, useState, useEffect } from 'react';
import {
    onIdTokenChanged,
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
    const [accountError, setAccountError] = useState('');

    useEffect(() => {
        let request = 0;
        const unsubscribe = onIdTokenChanged(auth, async (firebaseUser) => {
            const currentRequest = ++request;
            if (!firebaseUser) {
                setAccountError('');
                setUser(null);
                setDbUser(null);
                setToken(null);
                setLoading(false);
                return;
            }

            try {
                const idToken = await firebaseUser.getIdToken();
                const res = await api.get('/auth/me', {
                    headers: { Authorization: `Bearer ${idToken}` },
                });
                if (currentRequest !== request) return;
                setAccountError('');
                setToken(idToken);
                setDbUser(res.data.user);
                setUser(firebaseUser);
            } catch (error) {
                if (currentRequest !== request) return;
                if (error.data?.code === 'ACCOUNT_REMOVED') {
                    setAccountError('This StudyBuddy account was removed.');
                }
                setUser(null);
                setDbUser(null);
                setToken(null);
                console.error('Could not load your profile:', error.message);
            } finally {
                if (currentRequest === request) setLoading(false);
            }
        });

        return () => {
            request++;
            unsubscribe();
        };
    }, []);

    useEffect(() => {
        const interceptor = api.interceptors.response.use(response => response, error => {
            if (error.data?.code === 'ACCOUNT_SUSPENDED') {
                setDbUser(previous => previous ? { ...previous, status: 'banned' } : previous);
            } else if (error.data?.code === 'ACCOUNT_REMOVED') {
                setAccountError('This StudyBuddy account was removed.');
            }
            return Promise.reject(error);
        });
        return () => api.interceptors.response.eject(interceptor);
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
        setAccountError('');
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

    const updateBookmark = async (postId, saved) => {
        const headers = { Authorization: `Bearer ${token}` };
        const response = saved
            ? await api.put(`/posts/${postId}/bookmark`, {}, { headers })
            : await api.delete(`/posts/${postId}/bookmark`, { headers });
        setDbUser((previous) => {
            if (!previous) return previous;
            const bookmarks = new Set(previous.bookmarks || []);
            if (response.data.bookmarked) bookmarks.add(postId);
            else bookmarks.delete(postId);
            return { ...previous, bookmarks: [...bookmarks] };
        });
        return response.data.bookmarked;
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
        accountError,
        loginWithGoogle,
        logout,
        register,
        updateProfile,
        refreshToken,
        updateBookmark,
        isAuthenticated: !!user,
        isRegistered: Boolean(dbUser?.name && dbUser?.course && dbUser?.semester),
        isVerified: dbUser?.status === 'verified',
        isAdmin: dbUser?.role === 'admin' && dbUser?.status !== 'banned',
    };

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export default AuthContext;

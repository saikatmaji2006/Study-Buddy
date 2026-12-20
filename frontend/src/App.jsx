import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import AppLayout from './components/layout/AppLayout';
import LoginPage from './pages/LoginPage';
import FeedPage from './pages/FeedPage';
const UploadPage = lazy(() => import('./pages/UploadPage'));
const ExplorePage = lazy(() => import('./pages/ExplorePage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const LeaderboardPage = lazy(() => import('./pages/LeaderboardPage'));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));
const MyNotesPage = lazy(() => import('./pages/MyNotesPage'));
const BookmarksPage = lazy(() => import('./pages/BookmarksPage'));
const PostPage = lazy(() => import('./pages/PostPage'));

const ProtectedRoute = ({ children }) => {
    const { isAuthenticated, isRegistered, loading } = useAuth();
    const location = useLocation();

    if (loading) {
        return (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh' }}>
                <div className="spinner spinner-lg" />
            </div>
        );
    }

    if (!isAuthenticated || !isRegistered) {
        return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
    }

    return children;
};

const AppRoutes = () => {
    const { isAuthenticated, isRegistered, loading, dbUser, accountError, logout } = useAuth();
    const location = useLocation();

    if (loading) {
        return (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', background: 'var(--bg-primary)' }}>
                <div className="spinner spinner-lg" />
            </div>
        );
    }

    if (accountError || dbUser?.status === 'banned') {
        return (
            <div className="login-page">
                <div className="login-container">
                    <h1 style={{ marginBottom: 12 }}>{accountError ? 'Account removed' : 'Account suspended'}</h1>
                    <p style={{ color: 'var(--text-secondary)', marginBottom: 20 }}>
                        {accountError || 'Your StudyBuddy access is suspended. Contact an administrator to restore your account.'}
                    </p>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        {!accountError && <button className="btn btn-accent" onClick={() => window.location.reload()}>Check access</button>}
                        <button className="btn btn-outline" onClick={logout}>Sign out</button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <Routes>
            <Route path="/login" element={isAuthenticated && isRegistered ? <Navigate to={location.state?.from || "/"} replace /> : <LoginPage />} />

            <Route
                element={
                    <ProtectedRoute>
                        <AppLayout />
                    </ProtectedRoute>
                }
            >
                <Route path="/" element={<FeedPage />} />
                <Route path="/upload" element={<UploadPage />} />
                <Route path="/explore" element={<ExplorePage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/profile/:id" element={<ProfilePage />} />
                <Route path="/leaderboard" element={<LeaderboardPage />} />
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route path="/my-notes" element={<MyNotesPage />} />
                <Route path="/bookmarks" element={<BookmarksPage />} />
                <Route path="/posts/:id" element={<PostPage />} />
                <Route path="/admin" element={<AdminPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
    );
};

const App = () => {
    return (
        <BrowserRouter>
            <ThemeProvider>
                <AuthProvider>
                    <Suspense fallback={<div className="loading-container"><div className="spinner spinner-lg" /></div>}>
                        <AppRoutes />
                    </Suspense>
                    <Toaster
                        position="bottom-center"
                        toastOptions={{
                            duration: 3000,
                            style: {
                                background: 'var(--card-bg)',
                                color: 'var(--text-primary)',
                                border: '1px solid var(--border-primary)',
                                borderRadius: '12px',
                                fontSize: '0.9rem',
                            },
                        }}
                    />
                </AuthProvider>
            </ThemeProvider>
        </BrowserRouter>
    );
};

export default App;

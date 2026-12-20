import { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { IoLogoGoogle, IoSunnyOutline, IoMoonOutline } from 'react-icons/io5';
import toast from 'react-hot-toast';
import AcademicFields from '../components/forms/AcademicFields';

const LoginPage = () => {
    const { loginWithGoogle, register, isAuthenticated, isRegistered, dbUser } = useAuth();
    const { theme, toggleTheme } = useTheme();
    const navigate = useNavigate();
    const location = useLocation();

    const [formData, setFormData] = useState({
        name: dbUser?.name || '', course: dbUser?.course || '', semester: dbUser?.semester || '',
    });
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!dbUser) return;
        setFormData(previous => ({
            name: previous.name || dbUser.name || '',
            course: previous.course || dbUser.course || '',
            semester: previous.semester || dbUser.semester || '',
        }));
    }, [dbUser]);


    const handleGoogleLogin = async () => {
        setLoading(true);
        try {
            await loginWithGoogle();
        } catch (err) {
            toast.error('Login failed. Please try again.');
        }
        setLoading(false);
    };

    const handleRegister = async (e) => {
        e.preventDefault();
        if (!formData.name || !formData.course || !formData.semester) {
            toast.error('Name, course and semester are required');
            return;
        }
        setLoading(true);
        try {
            await register(formData);
            toast.success('Registration successful! Awaiting verification.');
            navigate(location.state?.from || '/', { replace: true });
        } catch (err) {
            toast.error(err.message || 'Registration failed');
        }
        setLoading(false);
    };

    const handleChange = (e) => {
        setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    };

    return (
        <div className="login-page">
            <div className="login-container">
                <div style={{ position: 'absolute', top: 20, right: 20 }}>
                    <button className="theme-toggle" onClick={toggleTheme}>
                        {theme === 'dark' ? <IoSunnyOutline /> : <IoMoonOutline />}
                    </button>
                </div>

                <div className="login-logo">
                    <h1>Study Buddy</h1>
                    <p>Share academic notes with your classmates</p>
                </div>

                {!isAuthenticated && (
                    <>
                        <h2 style={{ fontSize: '1.8rem', fontWeight: 800, marginBottom: 24 }}>
                            Join today.
                        </h2>

                        <button
                            className="login-btn login-btn-google"
                            onClick={handleGoogleLogin}
                            disabled={loading}
                            id="google-login-btn"
                        >
                            <IoLogoGoogle size={20} />
                            {loading ? 'Signing in...' : 'Sign in with Google'}
                        </button>

                        <p style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)', marginTop: 16, textAlign: 'center' }}>
                            By signing up, you agree to the Terms of Service and Privacy Policy.
                        </p>
                    </>
                )}

                {isAuthenticated && !isRegistered && (
                    <>
                        <h2 style={{ fontSize: '1.5rem', fontWeight: 800, marginBottom: 24 }}>
                            Complete your profile
                        </h2>

                        <form onSubmit={handleRegister}>
                            <div className="form-group">
                                <label className="form-label" htmlFor="reg-name">Full Name *</label>
                                <input
                                    type="text" id="reg-name" name="name" className="form-input"
                                    value={formData.name} onChange={handleChange} placeholder="Your full name"
                                    required maxLength={100}
                                />
                            </div>

                            <AcademicFields prefix="reg" course={formData.course} semester={formData.semester} onChange={handleChange} />

                            <button
                                type="submit" className="btn btn-accent btn-full btn-lg"
                                disabled={loading} style={{ marginTop: 8 }}
                            >
                                {loading ? 'Creating account...' : 'Complete Registration'}
                            </button>
                        </form>
                    </>
                )}
            </div>
        </div>
    );
};

export default LoginPage;

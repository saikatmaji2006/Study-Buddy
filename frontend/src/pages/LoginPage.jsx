import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { IoLogoGoogle, IoSunnyOutline, IoMoonOutline } from 'react-icons/io5';
import toast from 'react-hot-toast';

const LoginPage = () => {
    const { loginWithGoogle, register, isAuthenticated, isRegistered } = useAuth();
    const { theme, toggleTheme } = useTheme();
    const navigate = useNavigate();

    const [step, setStep] = useState('login'); // 'login' | 'register'
    const [formData, setFormData] = useState({
        name: '', section: '', course: '', semester: '', year: '', session: '',
    });
    const [loading, setLoading] = useState(false);

    const handleGoogleLogin = async () => {
        setLoading(true);
        try {
            await loginWithGoogle();
            setStep('register');
        } catch (err) {
            toast.error('Login failed. Please try again.');
        }
        setLoading(false);
    };

    const handleRegister = async (e) => {
        e.preventDefault();
        if (!formData.name || !formData.section || !formData.course) {
            toast.error('Name, section and course are required');
            return;
        }
        setLoading(true);
        try {
            await register({
                ...formData,
                section: formData.section.toUpperCase(),
            });
            toast.success('Registration successful! Awaiting verification.');
            navigate('/');
        } catch (err) {
            toast.error(err.message || 'Registration failed');
        }
        setLoading(false);
    };

    const handleChange = (e) => {
        setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    };

    if (isAuthenticated && isRegistered) {
        navigate('/');
        return null;
    }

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

                {step === 'login' && (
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

                {(step === 'register' || (isAuthenticated && !isRegistered)) && (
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

                            <div className="form-group">
                                <label className="form-label" htmlFor="reg-course">Course *</label>
                                <input
                                    type="text" id="reg-course" name="course" className="form-input"
                                    value={formData.course} onChange={handleChange} placeholder="e.g. B.Tech CSE"
                                    required
                                />
                            </div>

                            <div className="form-group">
                                <label className="form-label" htmlFor="reg-section">Section *</label>
                                <input
                                    type="text" id="reg-section" name="section" className="form-input"
                                    value={formData.section} onChange={handleChange} placeholder="e.g. CSE-A"
                                    required
                                />
                            </div>

                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                                <div className="form-group">
                                    <label className="form-label" htmlFor="reg-semester">Semester</label>
                                    <input
                                        type="text" id="reg-semester" name="semester" className="form-input"
                                        value={formData.semester} onChange={handleChange} placeholder="e.g. 4"
                                    />
                                </div>

                                <div className="form-group">
                                    <label className="form-label" htmlFor="reg-year">Year</label>
                                    <input
                                        type="text" id="reg-year" name="year" className="form-input"
                                        value={formData.year} onChange={handleChange} placeholder="e.g. 2nd"
                                    />
                                </div>
                            </div>

                            <div className="form-group">
                                <label className="form-label" htmlFor="reg-session">Session</label>
                                <input
                                    type="text" id="reg-session" name="session" className="form-input"
                                    value={formData.session} onChange={handleChange} placeholder="e.g. 2024-2028"
                                />
                            </div>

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

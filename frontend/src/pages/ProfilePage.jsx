import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../api/axios';
import PostCard from '../components/feed/PostCard';
import { IoSettingsOutline, IoLogOutOutline, IoDocumentTextOutline } from 'react-icons/io5';
import toast from 'react-hot-toast';

const ProfilePage = () => {
    const { dbUser, token, logout, updateProfile } = useAuth();
    const [posts, setPosts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [editing, setEditing] = useState(false);
    const [editData, setEditData] = useState({});

    useEffect(() => {
        const fetchMyPosts = async () => {
            if (!token) return;
            try {
                const res = await api.get('/posts/my', {
                    headers: { Authorization: `Bearer ${token}` },
                    params: { limit: 50 },
                });
                setPosts(res.data.posts || []);
            } catch (err) {
                console.error('Fetch posts error:', err);
            }
            setLoading(false);
        };
        fetchMyPosts();
    }, [token]);

    const handleSave = async () => {
        try {
            await updateProfile(editData);
            toast.success('Profile updated');
            setEditing(false);
        } catch (err) {
            toast.error('Update failed');
        }
    };

    const handleLogout = async () => {
        await logout();
        window.location.href = '/login';
    };

    const getInitial = (name) => (name ? name.charAt(0).toUpperCase() : '?');

    if (!dbUser) {
        return (
            <div className="loading-container">
                <div className="spinner spinner-lg" />
            </div>
        );
    }

    return (
        <>
            {/* Profile Banner */}
            <div style={{
                height: 150,
                background: 'linear-gradient(135deg, #1d9bf0 0%, #7856ff 100%)',
                position: 'relative',
            }} />

            {/* Profile Info */}
            <div style={{ padding: '0 16px', position: 'relative' }}>
                <div style={{
                    width: 80, height: 80, borderRadius: '50%', border: '4px solid var(--bg-primary)',
                    position: 'absolute', top: -40,
                    background: 'var(--bg-tertiary)', display: 'flex', alignItems: 'center',
                    justifyContent: 'center', fontSize: '2rem', fontWeight: 700,
                    color: 'var(--text-secondary)', overflow: 'hidden',
                }}>
                    {dbUser.avatar ? (
                        <img src={dbUser.avatar} alt={dbUser.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} referrerPolicy="no-referrer" />
                    ) : (
                        getInitial(dbUser.name)
                    )}
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '12px 0', gap: 8 }}>
                    {editing ? (
                        <>
                            <button className="btn btn-outline btn-sm" onClick={() => setEditing(false)}>Cancel</button>
                            <button className="btn btn-primary btn-sm" onClick={handleSave}>Save</button>
                        </>
                    ) : (
                        <>
                            <button className="btn btn-outline btn-sm" onClick={() => { setEditing(true); setEditData({ name: dbUser.name, section: dbUser.section, course: dbUser.course, semester: dbUser.semester }); }}>
                                <IoSettingsOutline /> Edit profile
                            </button>
                            <button className="btn btn-outline btn-sm" onClick={handleLogout} style={{ color: 'var(--accent-danger)' }}>
                                <IoLogOutOutline />
                            </button>
                        </>
                    )}
                </div>

                {editing ? (
                    <div style={{ marginBottom: 16 }}>
                        <input type="text" className="form-input" placeholder="Name" value={editData.name || ''} onChange={(e) => setEditData((p) => ({ ...p, name: e.target.value }))} style={{ marginBottom: 8 }} />
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                            <input type="text" className="form-input" placeholder="Section" value={editData.section || ''} onChange={(e) => setEditData((p) => ({ ...p, section: e.target.value }))} />
                            <input type="text" className="form-input" placeholder="Course" value={editData.course || ''} onChange={(e) => setEditData((p) => ({ ...p, course: e.target.value }))} />
                        </div>
                    </div>
                ) : (
                    <div style={{ marginTop: 8 }}>
                        <div style={{ fontSize: '1.25rem', fontWeight: 800 }}>{dbUser.name}</div>
                        <div style={{ color: 'var(--text-secondary)', fontSize: '0.93rem' }}>@{dbUser.section}</div>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                            {dbUser.course && <span className="badge badge-accent">{dbUser.course}</span>}
                            {dbUser.semester && <span className="badge">Sem {dbUser.semester}</span>}
                            {dbUser.year && <span className="badge">Year {dbUser.year}</span>}
                            <span className="badge">
                                <span className={`status-dot ${dbUser.status}`} />
                                {dbUser.status}
                            </span>
                        </div>
                        <div style={{ display: 'flex', gap: 20, marginTop: 12, fontSize: '0.93rem' }}>
                            <span><strong>{posts.length}</strong> <span style={{ color: 'var(--text-secondary)' }}>notes</span></span>
                            <span><strong>{dbUser.thanksCount || 0}</strong> <span style={{ color: 'var(--text-secondary)' }}>thanks received</span></span>
                        </div>
                    </div>
                )}
            </div>

            {/* Posts */}
            <div style={{ borderTop: '1px solid var(--border-primary)', marginTop: 16 }}>
                <div className="feed-tabs">
                    <button className="feed-tab active">Notes</button>
                    <button className="feed-tab">Thanks</button>
                </div>

                {loading ? (
                    <div className="loading-container"><div className="spinner" /></div>
                ) : posts.length === 0 ? (
                    <div className="empty-state">
                        <div className="empty-state-icon"><IoDocumentTextOutline /></div>
                        <div className="empty-state-text">No notes uploaded yet</div>
                        <a href="/upload" className="btn btn-accent">Upload your first note</a>
                    </div>
                ) : (
                    posts.map((post) => <PostCard key={post._id} post={post} />)
                )}
            </div>
        </>
    );
};

export default ProfilePage;

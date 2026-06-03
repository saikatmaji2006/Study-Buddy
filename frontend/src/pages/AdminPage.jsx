import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../api/axios';
import toast from 'react-hot-toast';
import { IoCheckmarkOutline, IoCloseOutline, IoTrashOutline, IoBanOutline, IoPersonOutline, IoDocumentTextOutline, IoFolderOutline } from 'react-icons/io5';

const AdminPage = () => {
    const { token, isAdmin } = useAuth();
    const [activeTab, setActiveTab] = useState('users');
    const [data, setData] = useState({ users: [], posts: [], sections: [], stats: {} });
    const [loading, setLoading] = useState(true);
    const [filter, setFilter] = useState({ userStatus: '', postVisible: '' });

    // New section form
    const [newSection, setNewSection] = useState({ name: '', course: '', semester: '', year: '', session: '' });

    useEffect(() => {
        fetchData();
    }, [token]);

    const fetchData = async () => {
        if (!token) return;
        setLoading(true);
        try {
            const headers = { Authorization: `Bearer ${token}` };
            const [usersRes, postsRes, sectionsRes, statsRes] = await Promise.all([
                api.get('/admin/users', { headers, params: { limit: 100 } }),
                api.get('/admin/posts', { headers, params: { limit: 100 } }),
                api.get('/admin/sections', { headers }),
                api.get('/admin/stats', { headers }),
            ]);
            setData({
                users: usersRes.data.users || [],
                posts: postsRes.data.posts || [],
                sections: sectionsRes.data.sections || [],
                stats: statsRes.data || {},
            });
        } catch (err) {
            toast.error('Failed to load admin data');
        }
        setLoading(false);
    };

    const headers = { Authorization: `Bearer ${token}` };

    const verifyUser = async (id) => { try { await api.put(`/admin/users/${id}/verify`, {}, { headers }); toast.success('User verified'); fetchData(); } catch { toast.error('Failed'); } };
    const banUser = async (id) => { try { await api.put(`/admin/users/${id}/ban`, {}, { headers }); toast.success('User banned'); fetchData(); } catch { toast.error('Failed'); } };
    const approvePost = async (id) => { try { await api.put(`/admin/posts/${id}/approve`, {}, { headers }); toast.success('Post approved'); fetchData(); } catch { toast.error('Failed'); } };
    const deletePost = async (id) => { try { await api.delete(`/admin/posts/${id}`, { headers }); toast.success('Post deleted'); fetchData(); } catch { toast.error('Failed'); } };

    const createSection = async (e) => {
        e.preventDefault();
        try {
            await api.post('/admin/sections', newSection, { headers });
            toast.success('Section created');
            setNewSection({ name: '', course: '', semester: '', year: '', session: '' });
            fetchData();
        } catch (err) {
            toast.error(err.data?.error || 'Failed');
        }
    };

    if (!isAdmin) {
        return (
            <div className="empty-state">
                <div className="empty-state-text">Admin access required</div>
            </div>
        );
    }

    const tabs = [
        { key: 'users', label: 'Users', icon: <IoPersonOutline /> },
        { key: 'posts', label: 'Posts', icon: <IoDocumentTextOutline /> },
        { key: 'sections', label: 'Sections', icon: <IoFolderOutline /> },
    ];

    return (
        <>
            <div className="page-header">
                <div>Admin Dashboard</div>
            </div>

            {/* Stats */}
            <div className="stat-cards">
                <div className="stat-card">
                    <div className="stat-card-value">{data.stats.totalUsers || 0}</div>
                    <div className="stat-card-label">Total Users</div>
                </div>
                <div className="stat-card">
                    <div className="stat-card-value" style={{ color: 'var(--accent-warning)' }}>{data.stats.pendingUsers || 0}</div>
                    <div className="stat-card-label">Pending Users</div>
                </div>
                <div className="stat-card">
                    <div className="stat-card-value">{data.stats.totalPosts || 0}</div>
                    <div className="stat-card-label">Total Posts</div>
                </div>
                <div className="stat-card">
                    <div className="stat-card-value" style={{ color: 'var(--accent-danger)' }}>{data.stats.flaggedPosts || 0}</div>
                    <div className="stat-card-label">Flagged Posts</div>
                </div>
            </div>

            {/* Tabs */}
            <div className="admin-tabs">
                {tabs.map((t) => (
                    <button key={t.key} className={`admin-tab ${activeTab === t.key ? 'active' : ''}`} onClick={() => setActiveTab(t.key)}>
                        {t.icon} <span style={{ marginLeft: 6 }}>{t.label}</span>
                    </button>
                ))}
            </div>

            {loading ? (
                <div className="loading-container"><div className="spinner spinner-lg" /></div>
            ) : (
                <div style={{ padding: 16 }}>
                    {/* Users Tab */}
                    {activeTab === 'users' && (
                        <div style={{ overflowX: 'auto' }}>
                            <table className="admin-table">
                                <thead>
                                    <tr>
                                        <th>Name</th>
                                        <th>Email</th>
                                        <th>Section</th>
                                        <th>Status</th>
                                        <th>Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {data.users.map((u) => (
                                        <tr key={u._id}>
                                            <td><strong>{u.name}</strong></td>
                                            <td style={{ color: 'var(--text-secondary)' }}>{u.email}</td>
                                            <td><span className="badge">{u.section || '—'}</span></td>
                                            <td>
                                                <span className="badge" style={{
                                                    background: u.status === 'verified' ? 'rgba(0,186,124,0.1)' : u.status === 'banned' ? 'rgba(244,33,46,0.1)' : 'rgba(255,173,31,0.1)',
                                                    color: u.status === 'verified' ? 'var(--accent-success)' : u.status === 'banned' ? 'var(--accent-danger)' : 'var(--accent-warning)',
                                                    borderColor: 'transparent',
                                                }}>
                                                    {u.status}
                                                </span>
                                            </td>
                                            <td>
                                                <div style={{ display: 'flex', gap: 4 }}>
                                                    {u.status === 'pending' && (
                                                        <button className="btn btn-success btn-sm" onClick={() => verifyUser(u._id)}>
                                                            <IoCheckmarkOutline /> Verify
                                                        </button>
                                                    )}
                                                    {u.status !== 'banned' && (
                                                        <button className="btn btn-danger btn-sm" onClick={() => banUser(u._id)}>
                                                            <IoBanOutline /> Ban
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {/* Posts Tab */}
                    {activeTab === 'posts' && (
                        <div style={{ overflowX: 'auto' }}>
                            <table className="admin-table">
                                <thead>
                                    <tr>
                                        <th>Subject</th>
                                        <th>Author</th>
                                        <th>Section</th>
                                        <th>Status</th>
                                        <th>Visible</th>
                                        <th>Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {data.posts.map((p) => (
                                        <tr key={p._id}>
                                            <td><strong>{p.subject}</strong></td>
                                            <td>{p.author?.name || '—'}</td>
                                            <td><span className="badge">{p.section}</span></td>
                                            <td>
                                                <span className={`status-dot ${p.status}`} />
                                                {p.status}
                                            </td>
                                            <td>{p.visible ? '✅' : '❌'}{p.flagged ? ' 🚩' : ''}</td>
                                            <td>
                                                <div style={{ display: 'flex', gap: 4 }}>
                                                    {!p.visible && (
                                                        <button className="btn btn-success btn-sm" onClick={() => approvePost(p._id)}>
                                                            <IoCheckmarkOutline /> Approve
                                                        </button>
                                                    )}
                                                    <button className="btn btn-danger btn-sm" onClick={() => deletePost(p._id)}>
                                                        <IoTrashOutline /> Delete
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {/* Sections Tab */}
                    {activeTab === 'sections' && (
                        <>
                            <form onSubmit={createSection} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
                                <input type="text" className="form-input" placeholder="Name (e.g. CSE-A)" value={newSection.name} onChange={(e) => setNewSection((p) => ({ ...p, name: e.target.value }))} style={{ flex: '1 1 120px' }} required />
                                <input type="text" className="form-input" placeholder="Course" value={newSection.course} onChange={(e) => setNewSection((p) => ({ ...p, course: e.target.value }))} style={{ flex: '1 1 120px' }} required />
                                <input type="text" className="form-input" placeholder="Semester" value={newSection.semester} onChange={(e) => setNewSection((p) => ({ ...p, semester: e.target.value }))} style={{ flex: '1 1 80px' }} required />
                                <input type="text" className="form-input" placeholder="Year" value={newSection.year} onChange={(e) => setNewSection((p) => ({ ...p, year: e.target.value }))} style={{ flex: '1 1 80px' }} required />
                                <input type="text" className="form-input" placeholder="Session" value={newSection.session} onChange={(e) => setNewSection((p) => ({ ...p, session: e.target.value }))} style={{ flex: '1 1 100px' }} required />
                                <button type="submit" className="btn btn-accent btn-sm">Add Section</button>
                            </form>
                            <table className="admin-table">
                                <thead><tr><th>Name</th><th>Course</th><th>Semester</th><th>Year</th></tr></thead>
                                <tbody>
                                    {data.sections.map((s) => (
                                        <tr key={s._id}>
                                            <td><strong>{s.name}</strong></td>
                                            <td>{s.course}</td>
                                            <td>{s.semester}</td>
                                            <td>{s.year}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </>
                    )}
                </div>
            )}
        </>
    );
};

export default AdminPage;

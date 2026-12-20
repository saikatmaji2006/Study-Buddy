import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../api/axios';
import toast from 'react-hot-toast';
import { IoCheckmarkOutline, IoTrashOutline, IoPersonOutline, IoDocumentTextOutline, IoFolderOutline } from 'react-icons/io5';
import AdminUsersPanel from './AdminUsersPanel';

const AdminPage = () => {
    const { token, isAdmin } = useAuth();
    const [activeTab, setActiveTab] = useState('users');
    const [data, setData] = useState({ posts: [], semesters: [], stats: {} });
    const [loading, setLoading] = useState(true);
    const [postPage, setPostPage] = useState(1);
    const [reviewOnly, setReviewOnly] = useState(false);

    useEffect(() => {
        fetchData();
    }, [token, isAdmin, postPage, reviewOnly]);

    const fetchData = async () => {
        if (!token || !isAdmin) return;
        setLoading(true);
        try {
            const headers = { Authorization: `Bearer ${token}` };
            const [postsRes, semestersRes, statsRes] = await Promise.all([
                api.get('/admin/posts', { headers, params: { limit: 50, page: postPage, ...(reviewOnly ? { visible: false, status: 'ready' } : {}) } }),
                api.get('/admin/semesters', { headers }),
                api.get('/admin/stats', { headers }),
            ]);
            setData({
                posts: postsRes.data.posts || [],
                postPagination: postsRes.data.pagination,
                semesters: semestersRes.data.semesters || [],
                stats: statsRes.data || {},
            });
        } catch (err) {
            toast.error('Failed to load admin data');
        }
        setLoading(false);
    };

    const headers = { Authorization: `Bearer ${token}` };

    const refreshStats = async () => {
        try {
            const { data: stats } = await api.get('/admin/stats', { headers });
            setData(previous => ({ ...previous, stats }));
        } catch (error) {
            toast.error(error.message || 'Could not refresh dashboard totals');
        }
    };
    const approvePost = async (id) => { try { await api.put(`/admin/posts/${id}/approve`, {}, { headers }); toast.success('Post approved'); fetchData(); } catch { toast.error('Failed'); } };
    const deletePost = async (id) => { try { await api.delete(`/admin/posts/${id}`, { headers }); toast.success('Post deleted'); fetchData(); } catch { toast.error('Failed'); } };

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
        { key: 'semesters', label: 'Semesters', icon: <IoFolderOutline /> },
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
                    {activeTab === 'users' && <AdminUsersPanel onChanged={refreshStats} />}

                    {/* Posts Tab */}
                    {activeTab === 'posts' && (
                        <div style={{ overflowX: 'auto' }}>
                            <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                                <input type="checkbox" checked={reviewOnly} onChange={e => { setReviewOnly(e.target.checked); setPostPage(1); }} />
                                Awaiting review
                            </label>
                            <table className="admin-table">
                                <thead>
                                    <tr>
                                        <th>Subject</th>
                                        <th>Author</th>
                                        <th>Course / Semester</th>
                                        <th>Status</th>
                                        <th>Visible</th>
                                        <th>Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {data.posts.map((p) => (
                                        <tr key={p._id}>
                                            <td><Link to={`/posts/${p._id}`}><strong>{p.subject}</strong></Link></td>
                                            <td>{p.author?.name || '—'}</td>
                                            <td><span className="badge">{p.course} / Sem {p.semester}</span></td>
                                            <td>
                                                <span className={`status-dot ${p.status}`} />
                                                {p.status}
                                            </td>
                                            <td>{p.visible ? '✅' : '❌'}{p.flagged ? ' 🚩' : ''}</td>
                                            <td>
                                                <div style={{ display: 'flex', gap: 4 }}>
                                                    {!p.visible && p.status === 'ready' && (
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
                            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 12 }}>
                                <button className="btn btn-sm" disabled={postPage <= 1} onClick={() => setPostPage(page => page - 1)}>Previous</button>
                                <span>Page {postPage} of {Math.max(data.postPagination?.pages || 1, 1)}</span>
                                <button className="btn btn-sm" disabled={postPage >= (data.postPagination?.pages || 1)} onClick={() => setPostPage(page => page + 1)}>Next</button>
                            </div>
                        </div>
                    )}

                    {activeTab === 'semesters' && (
                        <table className="admin-table">
                            <thead><tr><th>Course</th><th>Semester</th></tr></thead>
                            <tbody>{data.semesters.map(item => (
                                <tr key={item.course + item.semester}><td>{item.course}</td><td>{item.semester}</td></tr>
                            ))}</tbody>
                        </table>
                    )}

                </div>
            )}
        </>
    );
};

export default AdminPage;

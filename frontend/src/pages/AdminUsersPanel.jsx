import { useEffect, useRef, useState } from 'react';
import { IoBanOutline, IoCheckmarkOutline, IoCloseOutline, IoKeyOutline, IoRefreshOutline, IoSearchOutline, IoTrashOutline } from 'react-icons/io5';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import api from '../api/axios';

const statusLabels = { pending: 'Pending', verified: 'Verified', banned: 'Suspended' };

const UserBadges = ({ user }) => (
    <div className="admin-user-badges">
        <span className={`admin-user-status ${user.status}`}>{statusLabels[user.status] || user.status}</span>
        <span className={`admin-user-role ${user.role}`}>{user.role === 'admin' ? 'Admin' : 'Student'}</span>
    </div>
);

const UserIdentity = ({ user, currentUserId }) => (
    <div className="admin-user-identity">
        <div className="admin-user-avatar">
            {user.avatar ? <img src={user.avatar} alt="" referrerPolicy="no-referrer" />
                : (user.name || '?').charAt(0).toUpperCase()}
        </div>
        <div className="admin-user-identity-text">
            <strong>{user.name}{user._id === currentUserId && <small className="admin-you">You</small>}</strong>
            <span>{user.email}</span>
            {(user.course || user.semester) && <span>{[user.course, user.semester && 'Semester ' + user.semester].filter(Boolean).join(' / ')}</span>}
        </div>
    </div>
);

const ManageUserDialog = ({ user, currentUserId, busy, onClose, onAction }) => {
    const dialogRef = useRef(null);
    const [confirmation, setConfirmation] = useState(null);
    const self = user._id === currentUserId;

    useEffect(() => {
        const dialog = dialogRef.current;
        dialog.showModal();
        return () => dialog.close();
    }, []);

    const actions = [
        ...(user.status === 'pending' ? [{
            key: 'verify', label: 'Verify user', desc: 'Approve the account and allow uploads.',
            icon: IoCheckmarkOutline, style: 'success',
        }] : user.status === 'verified' && user.role === 'student' ? [{
            key: 'unverify', label: 'Revoke verification', desc: 'Return the account to pending approval and disable uploads.',
            icon: IoCloseOutline, confirm: true,
        }] : []),
        ...(user.status === 'banned' ? [{
            key: 'restore', label: 'Restore access', desc: 'Return the account to its previous verification status.',
            icon: IoRefreshOutline, style: 'success',
        }] : [{
            key: 'ban', label: 'Suspend account', desc: 'Block access until an administrator restores it.',
            icon: IoBanOutline, style: 'danger', confirm: true,
        }]),
        {
            key: user.role === 'admin' ? 'demote' : 'promote',
            label: user.role === 'admin' ? 'Remove admin access' : 'Grant admin access',
            desc: user.role === 'admin' ? 'Return this user to the student role.'
                : user.status === 'verified' ? 'Allow this user to manage accounts and posts.' : 'Verify and restore the account first.',
            icon: IoKeyOutline, confirm: true,
            disabled: user.role !== 'admin' && user.status !== 'verified',
        },
        {
            key: 'delete', label: 'Delete account',
            desc: 'Permanently remove access and anonymize the profile. Shared notes remain available.',
            icon: IoTrashOutline, style: 'danger', confirm: true,
        },
    ].map(action => ({ ...action, disabled: action.disabled || (self && ['ban', 'promote', 'demote', 'delete'].includes(action.key)) }));

    const run = async action => {
        if (action.confirm) {
            setConfirmation(action);
            return;
        }
        await onAction(user, action.key);
    };

    return (
        <dialog ref={dialogRef} className="admin-user-dialog" aria-labelledby="manage-user-title"
            onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
            <div className="admin-dialog-header">
                <h2 id="manage-user-title">{confirmation ? confirmation.label : 'Manage account'}</h2>
                <button className="modal-close" aria-label="Close" onClick={onClose} disabled={busy}><IoCloseOutline /></button>
            </div>
            <div className="admin-dialog-body">
                <UserIdentity user={user} currentUserId={currentUserId} />
                <UserBadges user={user} />
                {self && <p className="admin-user-note">Your admin role and access are protected while you manage other accounts.</p>}
                {confirmation ? (
                    <div className="admin-confirmation">
                        <p>{confirmation.desc}</p>
                        <p>Apply this action to <strong>{user.name}</strong>?</p>
                        <div className="admin-confirm-actions">
                            <button className="btn btn-outline" disabled={busy} onClick={() => setConfirmation(null)}>Cancel</button>
                            <button className={`btn ${confirmation.style === 'danger' ? 'btn-danger' : 'btn-accent'}`}
                                disabled={busy} onClick={() => onAction(user, confirmation.key)}>
                                {busy ? 'Saving...' : confirmation.label}
                            </button>
                        </div>
                    </div>
                ) : (
                    <div className="admin-user-actions">
                        {actions.map(action => (
                            <button key={action.key} className={`admin-user-action ${action.style || ''}`}
                                disabled={busy || action.disabled} onClick={() => run(action)}>
                                <span className="admin-action-icon"><action.icon /></span>
                                <span><strong>{action.label}</strong><small>{action.desc}</small></span>
                            </button>
                        ))}
                    </div>
                )}
            </div>
        </dialog>
    );
};

const AdminUsersPanel = ({ onChanged }) => {
    const { token, dbUser } = useAuth();
    const [search, setSearch] = useState('');
    const [query, setQuery] = useState('');
    const [status, setStatus] = useState('');
    const [role, setRole] = useState('');
    const [page, setPage] = useState(1);
    const [revision, setRevision] = useState(0);
    const [data, setData] = useState({ users: [], pagination: { total: 0, pages: 0 } });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [selected, setSelected] = useState(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (!token) return;
        const controller = new AbortController();
        setLoading(true);
        setError('');
        api.get('/admin/users', {
            params: { page, limit: 20, ...(query ? { q: query } : {}), ...(status ? { status } : {}), ...(role ? { role } : {}) },
            headers: { Authorization: `Bearer ${token}` },
            signal: controller.signal,
        }).then(({ data: result }) => {
            if (controller.signal.aborted) return;
            if (page > 1 && page > Math.max(1, result.pagination.pages)) setPage(Math.max(1, result.pagination.pages));
            else setData(result);
        }).catch(err => {
            if (!controller.signal.aborted) setError(err.message || 'Could not load users');
        }).finally(() => {
            if (!controller.signal.aborted) setLoading(false);
        });
        return () => controller.abort();
    }, [token, page, query, status, role, revision]);

    const applyAction = async (user, action) => {
        if (busy) return;
        setBusy(true);
        const url = `/admin/users/${user._id}`;
        const headers = { Authorization: `Bearer ${token}` };
        try {
            if (action === 'delete') {
                await api.delete(url, { headers });
            } else if (action === 'promote' || action === 'demote') {
                await api.put(`${url}/role`, { role: action === 'promote' ? 'admin' : 'student' }, { headers });
            } else {
                await api.put(`${url}/${action}`, {}, { headers });
            }
            const messages = {
                verify: 'User verified', unverify: 'Verification revoked', restore: 'Access restored', ban: 'Account suspended',
                promote: 'Admin access granted', demote: 'Admin access removed', delete: 'Account deleted',
            };
            toast.success(messages[action]);
            setSelected(null);
            setRevision(value => value + 1);
            onChanged?.();
        } catch (err) {
            toast.error(err.message || 'Account action failed');
        } finally {
            setBusy(false);
        }
    };

    return (
        <section className="admin-users-panel" aria-label="User management">
            <div className="admin-users-heading">
                <h2>Manage users</h2>
                <button className="btn btn-outline btn-sm" onClick={() => setRevision(value => value + 1)} disabled={loading}>
                    <IoRefreshOutline /> Refresh
                </button>
            </div>
            <form className="admin-user-search" onSubmit={event => { event.preventDefault(); setPage(1); setQuery(search.trim()); }}>
                <div className="search-box">
                    <IoSearchOutline className="search-icon" aria-hidden="true" />
                    <input className="search-input" type="search" aria-label="Search users"
                        placeholder="Search name, email, or course" maxLength={100} value={search}
                        onChange={event => { setSearch(event.target.value); if (!event.target.value) { setQuery(''); setPage(1); } }} />
                </div>
                <button className="btn btn-accent btn-sm" type="submit">Search</button>
            </form>
            <div className="admin-user-filters">
                <label>Status
                    <select className="form-input" aria-label="Status" value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}>
                        <option value="">All statuses</option>
                        <option value="pending">Pending</option>
                        <option value="verified">Verified</option>
                        <option value="banned">Suspended</option>
                    </select>
                </label>
                <label>Role
                    <select className="form-input" aria-label="Role" value={role} onChange={event => { setRole(event.target.value); setPage(1); }}>
                        <option value="">All roles</option>
                        <option value="student">Student</option>
                        <option value="admin">Admin</option>
                    </select>
                </label>
            </div>
            {loading ? <div className="loading-container"><div className="spinner" /></div>
                : error ? <div className="empty-state" role="alert">{error}</div>
                : <>
                    <div className="admin-user-count" aria-live="polite">{data.pagination.total} {data.pagination.total === 1 ? 'user' : 'users'}</div>
                    {!data.users.length ? <div className="empty-state">No matching users.</div>
                        : <ul className="admin-user-list">
                            {data.users.map(user => (
                                <li key={user._id} className="admin-user-row">
                                    <UserIdentity user={user} currentUserId={dbUser?._id} />
                                    <div className="admin-user-row-controls">
                                        <UserBadges user={user} />
                                        <div className="admin-row-buttons">
                                            {user.status === 'pending' && (
                                                <button className="btn btn-success btn-sm" disabled={busy} onClick={() => applyAction(user, 'verify')}>
                                                    Verify
                                                </button>
                                            )}
                                            <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => setSelected(user)}>Manage</button>
                                        </div>
                                    </div>
                                </li>
                            ))}
                        </ul>}
                    <div className="admin-user-pagination">
                        <button className="btn btn-outline btn-sm" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
                        <span>Page {page} of {Math.max(1, data.pagination.pages)}</span>
                        <button className="btn btn-outline btn-sm" disabled={page >= data.pagination.pages} onClick={() => setPage(page + 1)}>Next</button>
                    </div>
                </>}
            {selected && <ManageUserDialog key={selected._id} user={selected} currentUserId={dbUser?._id}
                busy={busy} onClose={() => { if (!busy) setSelected(null); }} onAction={applyAction} />}
        </section>
    );
};

export default AdminUsersPanel;

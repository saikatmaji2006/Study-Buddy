import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../api/axios';
import { IoNotificationsOutline, IoHeartOutline, IoCheckmarkCircleOutline, IoAlertCircleOutline } from 'react-icons/io5';

const NotificationsPage = () => {
    const { token } = useAuth();
    const [notifications, setNotifications] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const fetchNotifications = async () => {
            if (!token) return;
            try {
                const res = await api.get('/notifications', {
                    headers: { Authorization: `Bearer ${token}` },
                });
                setNotifications(res.data.notifications || []);
            } catch (err) {
                console.error('Notifications error:', err);
            }
            setLoading(false);
        };
        fetchNotifications();
    }, [token]);

    const markRead = async (id) => {
        try {
            await api.put(`/notifications/${id}/read`, {}, {
                headers: { Authorization: `Bearer ${token}` },
            });
            setNotifications((prev) =>
                prev.map((n) => (n._id === id ? { ...n, read: true } : n))
            );
        } catch (err) {
            console.error('Mark read error:', err);
        }
    };

    const markAllRead = async () => {
        try {
            await api.put('/notifications/read-all', {}, {
                headers: { Authorization: `Bearer ${token}` },
            });
            setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
        } catch (err) {
            console.error('Mark all read error:', err);
        }
    };

    const getIcon = (type) => {
        switch (type) {
            case 'thanks': return <IoHeartOutline style={{ color: 'var(--accent-danger)', fontSize: '1.5rem' }} />;
            case 'post_approved': return <IoCheckmarkCircleOutline style={{ color: 'var(--accent-success)', fontSize: '1.5rem' }} />;
            case 'post_flagged': return <IoAlertCircleOutline style={{ color: 'var(--accent-warning)', fontSize: '1.5rem' }} />;
            case 'user_verified': return <IoCheckmarkCircleOutline style={{ color: 'var(--accent-success)', fontSize: '1.5rem' }} />;
            default: return <IoNotificationsOutline style={{ fontSize: '1.5rem' }} />;
        }
    };

    const timeAgo = (date) => {
        const diff = Date.now() - new Date(date).getTime();
        const mins = Math.floor(diff / 60000);
        if (mins < 60) return `${mins}m ago`;
        const hours = Math.floor(mins / 60);
        if (hours < 24) return `${hours}h ago`;
        const days = Math.floor(hours / 24);
        return `${days}d ago`;
    };

    return (
        <>
            <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>Notifications</div>
                {notifications.some((n) => !n.read) && (
                    <button className="btn btn-sm btn-outline" onClick={markAllRead}>Mark all read</button>
                )}
            </div>

            {loading ? (
                <div className="loading-container"><div className="spinner spinner-lg" /></div>
            ) : notifications.length === 0 ? (
                <div className="empty-state">
                    <div className="empty-state-icon"><IoNotificationsOutline /></div>
                    <div className="empty-state-text">No notifications yet</div>
                </div>
            ) : (
                notifications.map((notif) => (
                    <div
                        key={notif._id}
                        className={`notification-item ${!notif.read ? 'unread' : ''}`}
                        onClick={() => !notif.read && markRead(notif._id)}
                    >
                        <div>{getIcon(notif.type)}</div>
                        <div className="notification-text">
                            {notif.sender && <strong>{notif.sender.name} </strong>}
                            {notif.message}
                        </div>
                        <div className="notification-time">{timeAgo(notif.createdAt)}</div>
                    </div>
                ))
            )}
        </>
    );
};

export default NotificationsPage;

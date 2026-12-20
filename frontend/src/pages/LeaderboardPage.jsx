import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../api/axios';
import { IoTrophyOutline } from 'react-icons/io5';

const LeaderboardPage = () => {
    const { token } = useAuth();
    const [entries, setEntries] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const fetchLeaderboard = async () => {
            if (!token) return;
            try {
                const res = await api.get('/leaderboard', {
                    headers: { Authorization: `Bearer ${token}` },
                });
                setEntries(res.data.leaderboard || []);
            } catch (err) {
                console.error('Leaderboard error:', err);
            }
            setLoading(false);
        };
        fetchLeaderboard();
        const timer = setInterval(fetchLeaderboard, 15000);
        window.addEventListener('focus', fetchLeaderboard);
        return () => { clearInterval(timer); window.removeEventListener('focus', fetchLeaderboard); };
    }, [token]);

    const getInitial = (name) => (name ? name.charAt(0).toUpperCase() : '?');

    const getRankClass = (rank) => {
        if (rank === 1) return 'top-1';
        if (rank === 2) return 'top-2';
        if (rank === 3) return 'top-3';
        return '';
    };

    return (
        <>
            <div className="page-header">
                <div>Leaderboard</div>
                <div className="page-header-subtitle">Top contributors</div>
            </div>

            {loading ? (
                <div className="loading-container"><div className="spinner spinner-lg" /></div>
            ) : entries.length === 0 ? (
                <div className="empty-state">
                    <div className="empty-state-icon"><IoTrophyOutline /></div>
                    <div className="empty-state-text">No leaderboard data yet. Start sharing notes to climb the ranks!</div>
                </div>
            ) : (
                entries.map((entry) => {
                    const user = entry.user || {};
                    return (
                        <div key={entry._id} className="leaderboard-item">
                            <div className={`leaderboard-rank ${getRankClass(entry.rank)}`}>
                                {entry.rank}
                            </div>

                            <div className="user-avatar" style={{ width: 44, height: 44 }}>
                                {user.avatar ? (
                                    <img src={user.avatar} alt={user.name} referrerPolicy="no-referrer" />
                                ) : (
                                    getInitial(user.name)
                                )}
                            </div>

                            <div style={{ flex: 1, minWidth: 0 }}>
                                <div className="user-name">{user.name || 'User'}</div>
                                <div className="user-handle" style={{ fontSize: '0.8rem' }}>
                                    {user.course} / Semester {user.semester}
                                </div>
                            </div>

                            <div className="leaderboard-stats">
                                <div className="leaderboard-thanks">{entry.thanksCount} thanks</div>
                                <div className="leaderboard-posts">{entry.postsCount} notes</div>
                            </div>
                        </div>
                    );
                })
            )}
        </>
    );
};

export default LeaderboardPage;

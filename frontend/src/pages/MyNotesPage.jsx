import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../api/axios';
import PostCard from '../components/feed/PostCard';
import { IoDocumentTextOutline } from 'react-icons/io5';

const MyNotesPage = () => {
    const { token } = useAuth();
    const [posts, setPosts] = useState([]);
    const [loading, setLoading] = useState(true);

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
                console.error('Fetch my posts error:', err);
            }
            setLoading(false);
        };
        fetchMyPosts();
    }, [token]);

    return (
        <>
            <div className="page-header">My Notes</div>

            {loading ? (
                <div className="loading-container"><div className="spinner spinner-lg" /></div>
            ) : posts.length === 0 ? (
                <div className="empty-state">
                    <div className="empty-state-icon"><IoDocumentTextOutline /></div>
                    <div className="empty-state-text">You haven't uploaded any notes yet</div>
                    <a href="/upload" className="btn btn-accent">Upload your first note</a>
                </div>
            ) : (
                posts.map((post) => (
                    <PostCard key={post._id} post={post} />
                ))
            )}
        </>
    );
};

export default MyNotesPage;

import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../api/axios';
import PostCard from '../components/feed/PostCard';

const PostPage = () => {
    const { id } = useParams();
    const { token } = useAuth();
    const [post, setPost] = useState(null);
    const [error, setError] = useState('');

    useEffect(() => {
        if (!token) return;
        const controller = new AbortController();
        setPost(null);
        setError('');
        api.get(`/posts/${id}`, {
            headers: { Authorization: `Bearer ${token}` },
            signal: controller.signal,
        }).then(({ data }) => {
            if (!controller.signal.aborted) setPost(data.post);
        }).catch(err => {
            if (!controller.signal.aborted) setError(err.message || 'Note unavailable');
        });
        return () => controller.abort();
    }, [id, token]);

    return <>
        <div className="page-header">Note</div>
        {error ? <div className="empty-state" role="alert">{error}</div>
            : post ? <PostCard key={post._id} post={post} />
            : <div className="loading-container"><div className="spinner" /></div>}
    </>;
};

export default PostPage;

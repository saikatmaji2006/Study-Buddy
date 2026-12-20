import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import PostCard from '../components/feed/PostCard';
import api from '../api/axios';

const BookmarksPage = () => {
    const { token, dbUser } = useAuth();
    const bookmarks = dbUser?.bookmarks;
    const [posts, setPosts] = useState([]);
    const [page, setPage] = useState(1);
    const [hasMore, setHasMore] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        if (!token) return;
        const controller = new AbortController();
        setLoading(true);
        setError('');
        api.get('/posts/bookmarks', {
            headers: { Authorization: `Bearer ${token}` },
            params: { page, limit: 20 },
            signal: controller.signal,
        }).then(({ data }) => {
            if (controller.signal.aborted) return;
            if (!data.posts.length && page > 1) setPage(page - 1);
            setPosts(data.posts);
            setHasMore(data.pagination.hasMore);
        }).catch(err => {
            if (!controller.signal.aborted) setError(err.message || 'Could not load bookmarks');
        }).finally(() => {
            if (!controller.signal.aborted) setLoading(false);
        });
        return () => controller.abort();
    }, [token, bookmarks, page]);

    return <>
        <div className="page-header">Bookmarks</div>
        {loading ? <div className="loading-container"><div className="spinner" /></div>
            : error ? <div className="empty-state" role="alert">{error}</div>
            : !posts.length ? <div className="empty-state">No saved notes yet.</div>
            : <>
                {posts.map(post => <PostCard key={post._id} post={post} />)}
                <div style={{display: 'flex', justifyContent: 'center', gap: 8, padding: 16}}>
                    <button className="btn btn-outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
                    <button className="btn btn-outline" disabled={!hasMore} onClick={() => setPage(page + 1)}>Next</button>
                </div>
            </>}
    </>;
};

export default BookmarksPage;

import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { IoSearchOutline } from 'react-icons/io5';
import { useAuth } from '../context/AuthContext';
import api from '../api/axios';
import PostCard from '../components/feed/PostCard';

const ExplorePage = () => {
    const { token } = useAuth();
    const [params, setParams] = useSearchParams();
    const query = params.get('q') || '';
    const [input, setInput] = useState(query);
    const [posts, setPosts] = useState([]);
    const [page, setPage] = useState(1);
    const [hasMore, setHasMore] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        setInput(query);
        setPage(1);
    }, [query]);

    useEffect(() => {
        if (!token) return;
        const controller = new AbortController();
        setLoading(true);
        setError('');
        api.get('/posts/search', {
            params: { q: query, page, limit: 20 },
            headers: { Authorization: `Bearer ${token}` },
            signal: controller.signal,
        }).then(({ data }) => {
            if (controller.signal.aborted) return;
            setPosts(data.posts);
            setHasMore(data.pagination.hasMore);
        }).catch((err) => {
            if (!controller.signal.aborted) setError(err.message || 'Search failed');
        }).finally(() => {
            if (!controller.signal.aborted) setLoading(false);
        });
        return () => controller.abort();
    }, [query, page, token]);

    const submit = (event) => {
        event.preventDefault();
        setPage(1);
        setParams(input.trim() ? { q: input.trim() } : {});
    };

    return (
        <>
            <div className="page-header">
                <div>Explore</div>
                <div className="page-header-subtitle">Discover notes across all courses and semesters</div>
            </div>
            <form onSubmit={submit} style={{ padding: 16, display: 'flex', gap: 8 }}>
                <div className="search-box" style={{ flex: 1 }}>
                    <IoSearchOutline className="search-icon" aria-hidden="true" />
                    <input id="explore-search" className="search-input" type="search"
                        aria-label="Search notes" placeholder="Search by subject, teacher, or tags"
                        maxLength={100} value={input} onChange={(event) => setInput(event.target.value)} />
                </div>
                <button className="btn btn-accent" type="submit">Search</button>
            </form>
            {loading ? <div className="loading-container"><div className="spinner" /></div>
                : error ? <div className="empty-state" role="alert">{error}</div>
                : posts.length === 0 ? <div className="empty-state">No matching notes found.</div>
                : <>
                    {posts.map(post => <PostCard key={post._id} post={post} />)}
                    <div style={{ display: 'flex', justifyContent: 'center', gap: 8, padding: 16 }}>
                        <button className="btn btn-outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
                        <button className="btn btn-outline" disabled={!hasMore} onClick={() => setPage(page + 1)}>Next</button>
                    </div>
                </>}
        </>
    );
};

export default ExplorePage;

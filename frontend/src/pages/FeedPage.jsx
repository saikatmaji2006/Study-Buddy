import { useState, useEffect, useCallback, useRef } from 'react';
import InfiniteScroll from 'react-infinite-scroll-component';
import FeedTabs from '../components/feed/FeedTabs';
import PostCard from '../components/feed/PostCard';
import { useAuth } from '../context/AuthContext';
import api from '../api/axios';
import { IoDocumentTextOutline } from 'react-icons/io5';

const FeedPage = () => {
    const { token, dbUser } = useAuth();
    const [activeTab, setActiveTab] = useState('foryou');
    const [posts, setPosts] = useState([]);
    const [page, setPage] = useState(1);
    const [hasMore, setHasMore] = useState(true);
    const [loading, setLoading] = useState(false);
    const [initialLoad, setInitialLoad] = useState(true);
    const requestId = useRef(0);

    const fetchPosts = useCallback(async (pageNum = 1, reset = false) => {
        if (!token) return;
        const current = ++requestId.current;
        setLoading(true);

        try {
            const endpoint = activeTab === 'foryou'
                ? '/posts/for-you'
                : '/posts/global';

            const res = await api.get(endpoint, {
                params: { page: pageNum, limit: 20 },
                headers: { Authorization: `Bearer ${token}` },
            });

            if (current !== requestId.current) return;
            const newPosts = res.data.posts || [];
            setPosts((prev) => reset ? newPosts : [...prev, ...newPosts]);
            setHasMore(res.data.pagination?.hasMore || false);
            setPage(pageNum);
        } catch (err) {
            if (current === requestId.current) console.error('Feed fetch error:', err);
        }

        if (current === requestId.current) {
            setLoading(false);
            setInitialLoad(false);
        }
    }, [activeTab, token, dbUser?.course, dbUser?.semester]);

    useEffect(() => {
        setPosts([]);
        setPage(1);
        setHasMore(true);
        setInitialLoad(true);
        fetchPosts(1, true);
        return () => { requestId.current++; };
    }, [activeTab, fetchPosts]);

    const loadMore = () => {
        if (!loading && hasMore) {
            fetchPosts(page + 1);
        }
    };

    const handleThanksUpdate = (postId, data) => {
        setPosts((prev) =>
            prev.map((p) =>
                p._id === postId
                    ? { ...p, thanksCount: data.thanksCount, thanked: data.thanked }
                    : p
            )
        );
    };

    const renderSkeleton = () => (
        <div style={{ padding: 16 }}>
            {[1, 2, 3].map((i) => (
                <div key={i} style={{ display: 'flex', gap: 12, marginBottom: 24 }}>
                    <div className="skeleton" style={{ width: 40, height: 40, borderRadius: '50%', flexShrink: 0 }} />
                    <div style={{ flex: 1 }}>
                        <div className="skeleton" style={{ width: '60%', height: 14, marginBottom: 8 }} />
                        <div className="skeleton" style={{ width: '40%', height: 12, marginBottom: 12 }} />
                        <div className="skeleton" style={{ width: '100%', height: 10, marginBottom: 6 }} />
                        <div className="skeleton" style={{ width: '80%', height: 10, marginBottom: 12 }} />
                        <div className="skeleton" style={{ width: '100%', height: 200, borderRadius: 16 }} />
                    </div>
                </div>
            ))}
        </div>
    );

    return (
        <>
            <div className="page-header">
                <div>Home</div>
            </div>

            <FeedTabs activeTab={activeTab} onTabChange={setActiveTab} />

            {initialLoad ? (
                renderSkeleton()
            ) : posts.length === 0 ? (
                <div className="empty-state">
                    <div className="empty-state-icon"><IoDocumentTextOutline /></div>
                    <div className="empty-state-text">
                        {activeTab === 'foryou'
                            ? 'No notes from your course and semester yet. Be the first to share!'
                            : 'No notes shared yet. Start uploading!'}
                    </div>
                    <a href="/upload" className="btn btn-accent">Upload Notes</a>
                </div>
            ) : (
                <InfiniteScroll
                    dataLength={posts.length}
                    next={loadMore}
                    hasMore={hasMore}
                    loader={<div className="loading-container"><div className="spinner" /></div>}
                    endMessage={
                        <p style={{ textAlign: 'center', padding: 20, color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                            You've reached the end ✨
                        </p>
                    }
                >
                    {posts.map((post) => (
                        <PostCard key={post._id} post={post} onThanksUpdate={handleThanksUpdate} />
                    ))}
                </InfiniteScroll>
            )}
        </>
    );
};

export default FeedPage;

import { useState } from 'react';
import { IoHeartOutline, IoHeart, IoDownloadOutline, IoBookmarkOutline, IoShareSocialOutline } from 'react-icons/io5';
import { useAuth } from '../../context/AuthContext';
import api from '../../api/axios';
import toast from 'react-hot-toast';

const PostCard = ({ post, onThanksUpdate }) => {
    const { token, dbUser } = useAuth();
    const [thanked, setThanked] = useState(post.thanks?.includes(dbUser?._id) || false);
    const [thanksCount, setThanksCount] = useState(post.thanksCount || 0);
    const [loading, setLoading] = useState(false);

    const author = post.author || {};
    const firstFile = post.files?.[0];
    const previewUrl = firstFile?.previewUrl;
    const downloadUrl = firstFile?.downloadUrl;

    const getInitial = (name) => (name ? name.charAt(0).toUpperCase() : '?');

    const timeAgo = (date) => {
        const now = new Date();
        const diff = now - new Date(date);
        const mins = Math.floor(diff / 60000);
        if (mins < 1) return 'now';
        if (mins < 60) return `${mins}m`;
        const hours = Math.floor(mins / 60);
        if (hours < 24) return `${hours}h`;
        const days = Math.floor(hours / 24);
        if (days < 7) return `${days}d`;
        return new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    };

    const handleThanks = async () => {
        if (loading || !token) return;
        setLoading(true);
        try {
            const res = await api.post(`/posts/${post._id}/thanks`, {}, {
                headers: { Authorization: `Bearer ${token}` },
            });
            setThanked(res.data.thanked);
            setThanksCount(res.data.thanksCount);
            if (onThanksUpdate) onThanksUpdate(post._id, res.data);
        } catch (err) {
            toast.error(err.message || 'Failed to process thanks');
        }
        setLoading(false);
    };

    const openFile = (file) => {
        if (!file.downloadUrl) {
            toast.error('File link not available');
            return;
        }
        window.open(file.downloadUrl, '_blank');
    };

    const handleDownload = (e) => {
        e.stopPropagation();
        if (post.files?.length > 0) {
            post.files.forEach(file => openFile(file));
        } else {
            toast.error('Download links not available');
        }
    };

    return (
        <article className="post-card" id={`post-${post._id}`}>
            <div className="post-avatar">
                <div className="user-avatar">
                    {author.avatar ? (
                        <img src={author.avatar} alt={author.name} referrerPolicy="no-referrer" />
                    ) : (
                        getInitial(author.name)
                    )}
                </div>
            </div>

            <div className="post-body">
                <div className="post-header">
                    <span className="post-author-name">{author.name || 'Anonymous'}</span>
                    <span className="post-meta">
                        <span className="post-meta-dot">·</span>
                        {author.section && <span>@{author.section}</span>}
                        <span className="post-meta-dot">·</span>
                        <span>{timeAgo(post.createdAt)}</span>
                    </span>
                </div>

                <div className="post-badges">
                    {post.course && <span className="badge badge-accent">{post.course}</span>}
                    {post.semester && <span className="badge">Sem {post.semester}</span>}
                    {post.subject && <span className="badge">{post.subject}</span>}
                    {post.teacher && <span className="badge">📚 {post.teacher}</span>}
                </div>

                {post.description && (
                    <p className="post-description">{post.description}</p>
                )}

                {previewUrl && (
                    <div className="post-preview">
                        <img
                            src={previewUrl}
                            alt={`Preview of ${post.subject}`}
                            loading="lazy"
                            onError={(e) => {
                                e.target.style.display = 'none';
                            }}
                        />
                    </div>
                )}

                {post.files?.length > 0 && (
                    <div className="post-files-list" style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '12px' }}>
                        {post.files.map((file, idx) => (
                            <div key={idx} className="post-file-info" style={{ marginTop: 0 }} onClick={(e) => {
                                e.stopPropagation();
                                openFile(file);
                            }}>
                                <span className="file-icon">{file.mimetype === 'application/pdf' ? '📄' : '🖼️'}</span>
                                <span className="file-name" title={file.filename}>{file.filename}</span>
                                {file.size > 0 && (
                                    <span className="file-size">
                                        {file.size < 1024 * 1024
                                            ? `${(file.size / 1024).toFixed(0)} KB`
                                            : `${(file.size / (1024 * 1024)).toFixed(1)} MB`}
                                    </span>
                                )}
                                <button
                                    className="action-btn download"
                                    style={{ marginLeft: 'auto', padding: '4px' }}
                                    title="Download"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        openFile(file);
                                    }}
                                >
                                    <span className="action-icon"><IoDownloadOutline /></span>
                                </button>
                            </div>
                        ))}
                    </div>
                )}

                {post.tags?.length > 0 && (
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 8 }}>
                        {post.tags.map((tag, i) => (
                            <span key={i} className="tag">#{tag}</span>
                        ))}
                    </div>
                )}

                <div className="post-actions">
                    <button
                        className={`action-btn ${thanked ? 'thanked' : ''}`}
                        onClick={handleThanks}
                        disabled={loading}
                        title="Thanks"
                    >
                        <span className="action-icon">{thanked ? <IoHeart /> : <IoHeartOutline />}</span>
                        {thanksCount > 0 && <span>{thanksCount}</span>}
                    </button>

                    <button className="action-btn download" onClick={handleDownload} title="Download">
                        <span className="action-icon"><IoDownloadOutline /></span>
                        {post.files?.length > 1 && <span>{post.files.length} files</span>}
                    </button>

                    <button className="action-btn" title="Bookmark">
                        <span className="action-icon"><IoBookmarkOutline /></span>
                    </button>

                    <button className="action-btn" title="Share">
                        <span className="action-icon"><IoShareSocialOutline /></span>
                    </button>
                </div>

                {post.status === 'processing' && (
                    <div className="upload-progress" style={{ marginTop: 8 }}>
                        <div className="upload-progress-bar" style={{ width: '60%' }} />
                    </div>
                )}
            </div>
        </article>
    );
};

export default PostCard;

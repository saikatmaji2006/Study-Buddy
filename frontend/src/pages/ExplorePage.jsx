import { IoSearchOutline, IoDocumentTextOutline } from 'react-icons/io5';

const ExplorePage = () => {
    const categories = [
        { name: 'Computer Science', count: 124, color: '#1d9bf0' },
        { name: 'Mathematics', count: 86, color: '#00ba7c' },
        { name: 'Electronics', count: 52, color: '#f4212e' },
        { name: 'Physics', count: 41, color: '#ffad1f' },
        { name: 'Chemistry', count: 33, color: '#7856ff' },
        { name: 'Mechanical', count: 28, color: '#f91880' },
    ];

    return (
        <>
            <div className="page-header">
                <div>Explore</div>
                <div className="page-header-subtitle">Discover notes across all sections</div>
            </div>

            <div style={{ padding: 16 }}>
                <div className="search-box" style={{ marginBottom: 24 }}>
                    <IoSearchOutline className="search-icon" />
                    <input
                        type="text" className="search-input"
                        placeholder="Search by subject, teacher, or tags"
                        id="explore-search"
                    />
                </div>

                <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: 16 }}>Browse by Department</h3>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 12 }}>
                    {categories.map((cat) => (
                        <div
                            key={cat.name}
                            style={{
                                padding: 20,
                                borderRadius: 'var(--radius-lg)',
                                border: '1px solid var(--border-primary)',
                                cursor: 'pointer',
                                transition: 'all 0.2s ease',
                                background: 'var(--bg-secondary)',
                            }}
                            onMouseEnter={(e) => e.currentTarget.style.borderColor = cat.color}
                            onMouseLeave={(e) => e.currentTarget.style.borderColor = 'var(--border-primary)'}
                        >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                                <IoDocumentTextOutline style={{ color: cat.color, fontSize: '1.3rem' }} />
                            </div>
                            <div style={{ fontWeight: 700, fontSize: '0.93rem' }}>{cat.name}</div>
                            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                                {cat.count} notes
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </>
    );
};

export default ExplorePage;

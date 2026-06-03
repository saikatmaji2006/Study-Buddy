import { IoSearchOutline } from 'react-icons/io5';

const RightSidebar = () => {
    return (
        <aside className="sidebar-right">
            <div className="search-box">
                <IoSearchOutline className="search-icon" />
                <input
                    type="text"
                    className="search-input"
                    placeholder="Search notes"
                    id="search-notes"
                />
            </div>

            <div className="info-panel">
                <div className="info-panel-header">Trending Subjects</div>
                <div className="info-panel-item">
                    <div className="info-panel-item-meta">Computer Science · Trending</div>
                    <div className="info-panel-item-title">Data Structures & Algorithms</div>
                    <div className="info-panel-item-meta">42 notes shared</div>
                </div>
                <div className="info-panel-item">
                    <div className="info-panel-item-meta">Mathematics · Trending</div>
                    <div className="info-panel-item-title">Linear Algebra</div>
                    <div className="info-panel-item-meta">28 notes shared</div>
                </div>
                <div className="info-panel-item">
                    <div className="info-panel-item-meta">Electronics · Trending</div>
                    <div className="info-panel-item-title">Digital Signal Processing</div>
                    <div className="info-panel-item-meta">19 notes shared</div>
                </div>
                <div className="info-panel-footer">
                    <a href="/explore" className="info-panel-link">Show more</a>
                </div>
            </div>

            <div className="info-panel">
                <div className="info-panel-header">About Study Buddy</div>
                <div className="info-panel-item">
                    <div className="info-panel-item-meta" style={{ lineHeight: 1.5 }}>
                        Share and discover academic notes with your classmates.
                        Upload PDFs and images, get previews, and help others learn.
                    </div>
                </div>
            </div>
        </aside>
    );
};

export default RightSidebar;

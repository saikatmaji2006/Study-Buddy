import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { IoSearchOutline } from 'react-icons/io5';

const RightSidebar = () => {
    const [search, setSearch] = useState('');
    const navigate = useNavigate();

    const submit = (event) => {
        event.preventDefault();
        navigate(search.trim() ? `/explore?q=${encodeURIComponent(search.trim())}` : '/explore');
    };

    return (
        <aside className="sidebar-right">
            <form className="search-box" onSubmit={submit}>
                <IoSearchOutline className="search-icon" aria-hidden="true" />
                <input type="search" className="search-input" placeholder="Search notes"
                    aria-label="Search notes" id="search-notes" maxLength={100}
                    value={search} onChange={event => setSearch(event.target.value)} />
            </form>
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

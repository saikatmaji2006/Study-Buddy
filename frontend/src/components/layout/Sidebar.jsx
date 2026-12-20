import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import {
    IoHomeOutline, IoHome,
    IoSearchOutline, IoSearch,
    IoNotificationsOutline, IoNotifications,
    IoCloudUploadOutline, IoCloudUpload,
    IoDocumentTextOutline, IoDocumentText, IoBookmarkOutline, IoBookmark,
    IoTrophyOutline, IoTrophy,
    IoPersonOutline, IoPerson,
    IoSettingsOutline,
    IoSunnyOutline, IoMoonOutline,
    IoEllipsisHorizontal,
} from 'react-icons/io5';
import { RiAdminLine } from 'react-icons/ri';

const navItems = [
    { path: '/', label: 'Home', icon: IoHomeOutline, activeIcon: IoHome },
    { path: '/explore', label: 'Explore', icon: IoSearchOutline, activeIcon: IoSearch },
    { path: '/notifications', label: 'Notifications', icon: IoNotificationsOutline, activeIcon: IoNotifications },
    { path: '/upload', label: 'Upload Notes', icon: IoCloudUploadOutline, activeIcon: IoCloudUpload },
    { path: '/my-notes', label: 'My Notes', icon: IoDocumentTextOutline, activeIcon: IoDocumentText },
    { path: '/bookmarks', label: 'Bookmarks', icon: IoBookmarkOutline, activeIcon: IoBookmark },
    { path: '/leaderboard', label: 'Leaderboard', icon: IoTrophyOutline, activeIcon: IoTrophy },
    { path: '/profile', label: 'Profile', icon: IoPersonOutline, activeIcon: IoPerson },
];

const Sidebar = () => {
    const { dbUser, isAdmin, logout } = useAuth();
    const { theme, toggleTheme } = useTheme();
    const navigate = useNavigate();

    const getInitial = (name) => (name ? name.charAt(0).toUpperCase() : '?');

    return (
        <nav className="sidebar-left">
            <div className="sidebar-logo">
                <img
                    src="/studybuddy-logo.png"
                    alt="Study Buddy Logo"
                    className="h-10 w-auto"
                />
            </div>

            <ul className="nav-list">
                {navItems.map((item) => (
                    <li key={item.path}>
                        <NavLink
                            to={item.path}
                            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                        >
                            {({ isActive }) => (
                                <>
                                    <span className="nav-icon">
                                        {isActive ? <item.activeIcon /> : <item.icon />}
                                    </span>
                                    <span className="nav-label">{item.label}</span>
                                </>
                            )}
                        </NavLink>
                    </li>
                ))}

                {isAdmin && (
                    <li>
                        <NavLink
                            to="/admin"
                            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                        >
                            <span className="nav-icon"><RiAdminLine /></span>
                            <span className="nav-label">Admin</span>
                        </NavLink>
                    </li>
                )}
            </ul>

            <button className="upload-btn" onClick={() => navigate('/upload')}>
                <span className="nav-label upload-btn-text">Upload Notes</span>
                <span style={{ display: 'none' }} className="upload-btn-icon">+</span>
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 0' }}>
                <button className="theme-toggle" onClick={toggleTheme} title="Toggle theme">
                    {theme === 'dark' ? <IoSunnyOutline /> : <IoMoonOutline />}
                </button>
            </div>

            {dbUser && (
                <div className="user-menu" onClick={() => navigate('/profile')}>
                    <div className="user-avatar">
                        {dbUser.avatar ? (
                            <img src={dbUser.avatar} alt={dbUser.name} referrerPolicy="no-referrer" />
                        ) : (
                            getInitial(dbUser.name)
                        )}
                    </div>
                    <div className="user-info">
                        <div className="user-name">{dbUser.name}</div>
                        <div className="user-handle">{dbUser.course || 'Student'} / Sem {dbUser.semester || '-'}</div>
                    </div>
                    <IoEllipsisHorizontal style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
                </div>
            )}
        </nav>
    );
};

export default Sidebar;

import { NavLink } from 'react-router-dom';
import { IoHomeOutline, IoSearchOutline, IoNotificationsOutline, IoPersonOutline, IoAddOutline, IoBookmarkOutline } from 'react-icons/io5';

const MobileNav = () => {
    return (
        <nav className="mobile-nav">
            <NavLink to="/" className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}>
                <IoHomeOutline />
            </NavLink>
            <NavLink to="/explore" className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}>
                <IoSearchOutline />
            </NavLink>
            <NavLink to="/upload" className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}>
                <IoAddOutline />
            </NavLink>
            <NavLink to="/notifications" className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}>
                <IoNotificationsOutline />
            </NavLink>
            <NavLink to="/bookmarks" aria-label="Bookmarks" className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}>
                <IoBookmarkOutline />
            </NavLink>
            <NavLink to="/profile" className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}>
                <IoPersonOutline />
            </NavLink>
        </nav>
    );
};

export default MobileNav;

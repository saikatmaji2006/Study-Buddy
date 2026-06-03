const FeedTabs = ({ activeTab, onTabChange }) => {
    return (
        <div className="feed-tabs">
            <button
                className={`feed-tab ${activeTab === 'foryou' ? 'active' : ''}`}
                onClick={() => onTabChange('foryou')}
                id="tab-foryou"
            >
                For You
            </button>
            <button
                className={`feed-tab ${activeTab === 'global' ? 'active' : ''}`}
                onClick={() => onTabChange('global')}
                id="tab-global"
            >
                Global
            </button>
        </div>
    );
};

export default FeedTabs;

/**
 * TabNav.jsx — Tab Navigation Component
 * 
 * Horizontal tab bar with animated active indicator,
 * optional badge counts, and smooth transitions.
 */

import React from 'react';

export default function TabNav({ tabs, activeTab, onTabChange, badges = {} }) {
  return (
    <div className="flex items-center px-3 border-b border-white/[0.04]">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          className={`tab-button flex items-center gap-1.5 ${
            activeTab === tab.id ? 'active' : ''
          }`}
          onClick={() => onTabChange(tab.id)}
        >
          <span className="text-xs">{tab.icon}</span>
          <span>{tab.label}</span>

          {/* Badge count */}
          {badges[tab.id] && (
            <span className="ml-0.5 min-w-[16px] h-4 flex items-center justify-center px-1 rounded-full text-[10px] font-bold bg-cyan-500/20 text-cyan-300">
              {badges[tab.id]}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

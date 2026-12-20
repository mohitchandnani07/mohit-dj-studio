import React from 'react';
import { motion } from 'framer-motion';
import { Disc3, FolderKanban, Home, Sliders, User } from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import type { NavTab } from '../types/audio';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'studio', label: 'Studio', icon: Disc3 },
  { id: 'effects', label: 'Effects', icon: Sliders },
  { id: 'library', label: 'Library', icon: FolderKanban },
  { id: 'profile', label: 'Profile', icon: User },
];

export const BottomNav: React.FC = () => {
  const { activeTab, setActiveTab, unlockAudioEngine } = useStudio();

  return (
    <nav
      aria-label="Primary Bottom Navigation"
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-purple-500/25 bg-[#090612]/92 backdrop-blur-xl safe-bottom"
    >
      <div className="max-w-3xl mx-auto px-2 pt-1.5 flex items-center justify-around">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                unlockAudioEngine().catch(() => {});
                setActiveTab(item.id);
              }}
              className={`relative flex flex-col items-center justify-center min-w-[62px] py-1.5 px-2 rounded-2xl transition-colors ${
                active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {active && (
                <motion.div
                  layoutId="mohit-nav-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-2xl bg-gradient-to-b from-fuchsia-600/30 via-purple-600/25 to-cyan-500/20 border border-fuchsia-400/40"
                />
              )}
              <Icon
                className={`w-5 h-5 relative z-10 ${
                  active ? 'text-cyan-300 drop-shadow-[0_0_8px_rgba(0,212,255,0.8)]' : ''
                }`}
              />
              <span className="relative z-10 text-[11px] font-bold tracking-wide mt-0.5">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { StudioProvider, useStudio } from './context/StudioContext';
import { BottomNav } from './components/BottomNav';
import { ExportModal } from './components/ExportModal';
import { MiniPlayerBar } from './components/MiniPlayerBar';
import { SplashScreen } from './components/SplashScreen';
import { EffectsPage } from './pages/EffectsPage';
import { HomePage } from './pages/HomePage';
import { LibraryPage } from './pages/LibraryPage';
import { ProfilePage } from './pages/ProfilePage';
import { StudioPage } from './pages/StudioPage';
import { initPwaService } from './services/pwaService';

const AppShell: React.FC = () => {
  const { activeTab, toasts } = useStudio();
  const [showSplash, setShowSplash] = useState(true);

  useEffect(() => {
    initPwaService();
    const timer = window.setTimeout(() => setShowSplash(false), 950);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div className="min-h-screen text-white relative">
      <SplashScreen visible={showSplash} onDismiss={() => setShowSplash(false)} />

      {/* Toast Notifications */}
      <div className="fixed top-3 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-md space-y-1.5 pointer-events-none">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className={`px-3.5 py-2.5 rounded-2xl text-xs font-bold shadow-xl backdrop-blur-xl border ${
                t.tone === 'error'
                  ? 'bg-rose-950/90 border-rose-400/50 text-rose-100'
                  : t.tone === 'success'
                    ? 'bg-emerald-950/90 border-emerald-400/50 text-emerald-100'
                    : 'bg-purple-950/90 border-purple-400/50 text-purple-100'
              }`}
            >
              {t.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Main Content Container */}
      <main className="max-w-4xl mx-auto px-3.5 sm:px-6 pt-3 safe-top">
        {activeTab === 'home' && <HomePage />}
        {activeTab === 'studio' && <StudioPage />}
        {activeTab === 'effects' && <EffectsPage />}
        {activeTab === 'library' && <LibraryPage />}
        {activeTab === 'profile' && <ProfilePage />}
      </main>

      <MiniPlayerBar />
      <BottomNav />
      <ExportModal />
    </div>
  );
};

export function App() {
  return (
    <StudioProvider>
      <AppShell />
    </StudioProvider>
  );
}

export default App;

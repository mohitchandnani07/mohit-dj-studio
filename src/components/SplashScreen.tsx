import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { BrandLogo } from './BrandLogo';

export const SplashScreen: React.FC<{ visible: boolean; onDismiss: () => void }> = ({
  visible,
  onDismiss,
}) => {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.35 } }}
          onClick={onDismiss}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#06060b] px-6 cursor-pointer"
        >
          <motion.div
            initial={{ scale: 0.88, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.4 }}
            className="flex flex-col items-center text-center space-y-5"
          >
            <BrandLogo size="lg" showText={false} />
            <div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-wider bg-gradient-to-r from-rose-400 via-purple-300 to-cyan-300 bg-clip-text text-transparent">
                MOHIT DJ STUDIO
              </h1>
              <p className="text-xs uppercase tracking-[0.26em] text-slate-400 mt-1">
                Real-Time DSP Mixer • Bass Booster • Visualizer
              </p>
            </div>
            <div className="flex items-center gap-1.5 pt-2">
              {[0, 1, 2, 3, 4].map((i) => (
                <motion.span
                  key={i}
                  animate={{ height: [10, 28, 12] }}
                  transition={{ repeat: Infinity, duration: 0.75, delay: i * 0.1 }}
                  className="w-1.5 rounded-full bg-gradient-to-t from-rose-500 via-purple-500 to-cyan-400"
                />
              ))}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

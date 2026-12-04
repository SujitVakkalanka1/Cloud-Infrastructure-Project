import { motion, AnimatePresence } from 'motion/react';

interface CurtainTransitionProps {
  active: boolean;
  motionEnabled: boolean;
}

const BARS = [0, 1, 2, 3, 4];

export function CurtainTransition({ active, motionEnabled }: CurtainTransitionProps) {
  if (!motionEnabled) return null;

  return (
    <AnimatePresence>
      {active && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-50 grid grid-cols-5"
        >
          {BARS.map((idx) => (
            <motion.div
              key={idx}
              initial={{ scaleY: 0, originY: 1 }}
              animate={{ scaleY: 1, originY: 1 }}
              exit={{ scaleY: 0, originY: 0 }}
              transition={{
                duration: 0.28,
                delay: idx * 0.04,
                ease: [0.16, 1, 0.3, 1],
              }}
              className="h-full w-full bg-[#2563EB] dark:bg-[#3B82F6]"
            />
          ))}
        </div>
      )}
    </AnimatePresence>
  );
}

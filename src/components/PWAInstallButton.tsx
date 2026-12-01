import React, { useState } from 'react';
import { Check, Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { soundEngine } from '../audio/soundEngine';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, promptInstall } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  const isIOS =
    typeof window !== 'undefined' &&
    /iPad|iPhone|iPod/.test(window.navigator.userAgent) &&
    !(window as unknown as { MSStream?: unknown }).MSStream;

  if (isInstalled) {
    return (
      <span className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg border border-[#2a5c3d] bg-[#0a1f13]/90 text-xs font-medium text-[#65e58b] whitespace-nowrap">
        <Check className="w-3.5 h-3.5" />
        Installed
      </span>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          soundEngine.playClick();
          if (isInstallable) {
            void promptInstall();
          } else {
            setShowGuide(true);
          }
        }}
        className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-lg border border-[#f6d66a]/70 bg-[#123320]/95 hover:bg-[#1a492e] text-xs font-semibold text-[#f6d66a] transition-colors whitespace-nowrap shadow-md"
      >
        <img
          src="/pwa-192x192.png"
          alt="MRL Icon"
          className="w-5 h-5 rounded object-cover border border-[#f6d66a]/50"
        />
        <Download className="w-3.5 h-3.5" />
        Add App
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 bg-[#041008]/85 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-xl bg-[#0b2013] border border-[#2d6240] p-5 space-y-3.5 text-left shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="Malachi Rugby App Icon"
                  className="w-12 h-12 rounded-xl object-cover border-2 border-[#f6d66a]/70 shadow-lg"
                />
                <div>
                  <h3 className="font-display text-xl font-bold text-white leading-tight">
                    Malachi Rugby
                  </h3>
                  <p className="text-[11px] text-[#9be4b3]">Home Screen App · MRL Emblem</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install instructions"
                className="w-8 h-8 rounded-md bg-[#112e1d] text-[#9bc2a7] hover:text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
              <p className="text-xs text-[#cde4d4] leading-relaxed">
                Tap the Safari <Share className="inline w-3.5 h-3.5 text-[#f6d66a] mx-0.5" /> Share button and select{' '}
                <span className="font-semibold text-white">Add to Home Screen</span> so{' '}
                <span className="font-semibold text-[#f6d66a]">Malachi Rugby</span> appears with the MRL icon.
              </p>
            ) : (
              <p className="text-xs text-[#cde4d4] leading-relaxed">
                <Smartphone className="inline w-3.5 h-3.5 text-[#f6d66a] mr-1" />
                Open your browser menu (<span className="font-semibold text-white">⋮</span> or address bar install icon) and tap{' '}
                <span className="font-semibold text-white">Add to Home screen</span> /{' '}
                <span className="font-semibold text-white">Install app</span> to save{' '}
                <span className="font-semibold text-[#f6d66a]">Malachi Rugby</span> with the MRL shield icon.
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );
};

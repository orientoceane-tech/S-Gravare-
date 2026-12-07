import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, QrCode, Share2, Sparkles, X } from 'lucide-react';

interface ShareGameModalProps {
  onClose: () => void;
  shortUrl?: string;
}

export const OFFICIAL_SHORT_URL = 'https://s-gravare.vercel.app';

export const ShareGameModal: React.FC<ShareGameModalProps> = ({
  onClose,
  shortUrl = OFFICIAL_SHORT_URL,
}) => {
  const [qrSvg, setQrSvg] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const shareLink = shortUrl;

  useEffect(() => {
    let active = true;
    QRCode.toString(shareLink, {
      type: 'svg',
      margin: 1,
      width: 210,
      color: {
        dark: '#fbbf24',
        light: '#0b080d',
      },
    })
      .then((svg) => {
        if (active) setQrSvg(svg);
      })
      .catch(() => {
        // fallback empty
      });
    return () => {
      active = false;
    };
  }, [shareLink]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2400);
    } catch {
      // ignore
    }
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: "Couronne d'Obsidienne — S-Gravare",
          text: "Rejoins-moi sur Couronne d'Obsidienne (Humain, Démon ou Triad) :",
          url: shareLink,
        });
      } catch {
        // user cancelled
      }
    } else {
      handleCopy();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3">
      <div className="w-full max-w-md obsidian-panel rounded-2xl border border-amber-500/50 overflow-hidden shadow-2xl">
        <div className="px-4 py-3 bg-gradient-to-r from-amber-950/70 via-[#16101b] to-red-950/50 border-b border-amber-600/30 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <QrCode className="w-5 h-5 text-amber-400" />
            <h3 className="font-display font-bold text-sm sm:text-base text-amber-100">
              Inviter des Joueurs & Lien Court
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg bg-black/50 text-stone-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 text-center">
          <p className="text-xs text-stone-300 leading-relaxed">
            Partage ce <strong className="text-amber-300">lien court facile à retenir</strong> ou fais scanner le{' '}
            <strong className="text-amber-300">QR Code</strong> avec l’appareil photo d’un téléphone pour lancer le jeu instantanément :
          </p>

          {/* Scannable QR Code */}
          <div className="mx-auto w-52 h-52 rounded-xl bg-[#0b080d] border-2 border-amber-500/50 p-3 flex items-center justify-center shadow-[0_0_25px_rgba(245,158,11,0.2)]">
            {qrSvg ? (
              <div
                className="w-full h-full [&>svg]:w-full [&>svg]:h-full"
                dangerouslySetInnerHTML={{ __html: qrSvg }}
              />
            ) : (
              <span className="text-xs text-stone-500">Génération du QR...</span>
            )}
          </div>

          {/* Short URL Display + Copy */}
          <div className="bg-[#09070c] border border-amber-500/40 rounded-xl p-2.5 flex items-center justify-between gap-2">
            <span className="text-xs sm:text-sm font-mono font-bold text-amber-200 truncate pl-1">
              s-gravare.vercel.app
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="px-3 py-1.5 rounded-lg gold-btn text-xs font-bold text-amber-50 flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copié !' : 'Copier'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={handleNativeShare}
              className="py-2.5 px-4 rounded-xl crimson-btn text-xs font-bold text-amber-100 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Share2 className="w-4 h-4 text-amber-300" />
              Envoyer (WhatsApp / SMS)
            </button>
            <button
              type="button"
              onClick={onClose}
              className="py-2.5 px-4 rounded-xl obsidian-card text-xs font-semibold text-stone-200 hover:text-amber-200 cursor-pointer"
            >
              Fermer
            </button>
          </div>

          <div className="text-[11px] text-stone-400 flex items-center justify-center gap-1 pt-1">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            Compatible mobile (iOS / Android) et navigateur PC sans téléchargement.
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { getSupabaseClient } from '../lib/supabaseCloud';
import { BellRing, ChevronDown, Megaphone, Wrench, X } from 'lucide-react';

interface Announcement {
  id: string;
  title: string;
  message: string;
  level: 'info' | 'important' | 'maintenance';
  created_at: string;
}

const DISMISS_KEY = 'sgrav_dismissed_announcements_v1';

function getDismissed(): string[] {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function setDismissed(ids: string[]) {
  try {
    localStorage.setItem(DISMISS_KEY, JSON.stringify(ids.slice(0, 50)));
  } catch {
    // ignore
  }
}

const levelStyles: Record<Announcement['level'], { box: string; label: string; icon: React.ComponentType<{ className?: string }> }> = {
  info: {
    box: 'bg-amber-950/45 border-amber-500/45 text-amber-100',
    label: 'Information',
    icon: Megaphone,
  },
  important: {
    box: 'bg-red-950/50 border-red-500/55 text-red-100',
    label: 'Important',
    icon: BellRing,
  },
  maintenance: {
    box: 'bg-sky-950/50 border-sky-500/55 text-sky-100',
    label: 'Maintenance',
    icon: Wrench,
  },
};

/**
 * Bandeau des annonces officielles du royaume (Module B).
 * Publiques : lisibles par tous, y compris sans compte.
 * Chaque joueur peut masquer une annonce déjà lue (mémorisé sur son appareil).
 */
export const KingdomAnnouncements: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const [items, setItems] = useState<Announcement[]>([]);
  const [dismissed, setDismissedState] = useState<string[]>(() => getDismissed());
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    const sb = getSupabaseClient();
    if (!sb) return;

    let active = true;
    sb.from('announcements')
      .select('id, title, message, level, created_at')
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(3)
      .then(({ data }) => {
        if (active && data) setItems(data as Announcement[]);
      });

    return () => {
      active = false;
    };
  }, []);

  const visible = items.filter((a) => !dismissed.includes(a.id));
  if (visible.length === 0) return null;

  const handleDismiss = (id: string) => {
    const next = [...dismissed, id];
    setDismissedState(next);
    setDismissed(next);
  };

  return (
    <div className={`space-y-1.5 ${compact ? '' : 'mb-2'}`}>
      {visible.map((ann) => {
        const style = levelStyles[ann.level] || levelStyles.info;
        const Icon = style.icon;
        const isOpen = expanded === ann.id;

        return (
          <div key={ann.id} className={`rounded-lg border px-2.5 py-2 ${style.box}`}>
            <div className="flex items-start gap-2">
              <Icon className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] font-bold leading-tight">{ann.title}</span>
                  <span className="text-[9px] uppercase tracking-wider opacity-70">
                    {style.label}
                  </span>
                </div>
                <p
                  className={`text-[10px] leading-snug opacity-90 ${
                    isOpen ? 'whitespace-pre-line mt-1' : 'line-clamp-2'
                  }`}
                >
                  {ann.message}
                </p>
                {ann.message.length > 90 && (
                  <button
                    type="button"
                    onClick={() => setExpanded(isOpen ? null : ann.id)}
                    className="mt-0.5 text-[9px] underline decoration-dotted flex items-center gap-0.5 opacity-80 cursor-pointer"
                  >
                    <ChevronDown
                      className={`w-2.5 h-2.5 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                    />
                    {isOpen ? 'Réduire' : 'Lire la suite'}
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => handleDismiss(ann.id)}
                title="Masquer cette annonce"
                className="shrink-0 p-1 rounded opacity-60 hover:opacity-100 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
};

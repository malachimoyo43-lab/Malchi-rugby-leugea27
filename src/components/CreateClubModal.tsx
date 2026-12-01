import React, { useMemo, useState } from 'react';
import { Palette, PlusCircle, Save, Shield, Trash2, X } from 'lucide-react';
import {
  CLUB_TIER_INFO,
  CLUB_TIER_ORDER,
  ClubTier,
  KitPattern,
  Nation,
  SPONSORS
} from '../data/nations';
import { soundEngine } from '../audio/soundEngine';
import { TeamCrest } from './TeamCrest';

interface CreateClubModalProps {
  highestUnlockedClubTier: ClubTier;
  initialClub?: Nation | null;
  onSaveClub: (club: Nation, isEdit: boolean) => void;
  onDeleteClub?: (clubId: string) => void;
  onClose: () => void;
}

const CREST_EMBLEMS = ['🦁', '🦏', '🦅', '⚡', '🛡️', '🔥', '👑', '🇿🇼'];

const KIT_PATTERNS: { id: KitPattern; label: string }[] = [
  { id: 'hoops', label: 'Hoops' },
  { id: 'sash', label: 'Sash' },
  { id: 'chevron', label: 'Chevron' },
  { id: 'stripes', label: 'Stripes' },
  { id: 'yoke', label: 'Yoke' }
];

const COLOR_PRESETS = [
  '#15803d',
  '#dc2626',
  '#1d4ed8',
  '#ca8a04',
  '#0f766e',
  '#7c2130',
  '#18181b',
  '#f4f6f4',
  '#ea580c',
  '#4338ca'
];

const CITY_PRESETS = [
  'Harare',
  'Bulawayo',
  'Mutare',
  'Gweru',
  'Masvingo',
  'Victoria Falls',
  'Kwekwe',
  'Kadoma'
];

const TIER_BASE_RATING: Record<'club_d3' | 'club_d2' | 'club_d1' | 'club_premier', number> = {
  club_d3: 68,
  club_d2: 73,
  club_d1: 78,
  club_premier: 83
};

function autoCodeFromName(name: string): string {
  const words = name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, '')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 3) {
    return `${words[0][0]}${words[1][0]}${words[2][0]}`.slice(0, 4);
  }
  if (words.length === 2) {
    return `${words[0].slice(0, 2)}${words[1][0]}`.slice(0, 4);
  }
  if (words.length === 1) {
    return words[0].slice(0, 3).padEnd(2, 'X');
  }
  return 'CLB';
}

export const CreateClubModal: React.FC<CreateClubModalProps> = ({
  highestUnlockedClubTier,
  initialClub = null,
  onSaveClub,
  onDeleteClub,
  onClose
}) => {
  const isEdit = Boolean(initialClub);
  const unlockedDomesticTiers = useMemo(() => {
    const maxIdx = CLUB_TIER_ORDER.indexOf(highestUnlockedClubTier);
    return (['club_d3', 'club_d2', 'club_d1', 'club_premier'] as const).filter(
      t => CLUB_TIER_ORDER.indexOf(t) <= maxIdx
    );
  }, [highestUnlockedClubTier]);

  const [name, setName] = useState<string>(initialClub?.name || '');
  const [code, setCode] = useState<string>(initialClub?.code || '');
  const [codeTouched, setCodeTouched] = useState<boolean>(Boolean(initialClub));
  const [city, setCity] = useState<string>(initialClub?.city || 'Harare');
  const [nickname, setNickname] = useState<string>(initialClub?.nickname || 'Lions');
  const [flag, setFlag] = useState<string>(initialClub?.flag || '🦁');
  const [color, setColor] = useState<string>(initialClub?.color || '#15803d');
  const [trimColor, setTrimColor] = useState<string>(initialClub?.trimColor || '#facc15');
  const [shortsColor, setShortsColor] = useState<string>(initialClub?.shortsColor || '#14181f');
  const [kitPattern, setKitPattern] = useState<KitPattern>(initialClub?.kitPattern || 'hoops');
  const [sponsorId, setSponsorId] = useState<string>(initialClub?.sponsorId || 'malachi_foundation');
  const defaultTier =
    initialClub?.clubTier &&
    initialClub.clubTier !== 'club_world_cup' &&
    unlockedDomesticTiers.includes(initialClub.clubTier)
      ? initialClub.clubTier
      : 'club_d3';
  const [clubTier, setClubTier] = useState<'club_d3' | 'club_d2' | 'club_d1' | 'club_premier'>(
    defaultTier
  );
  const [error, setError] = useState<string | null>(null);

  const effectiveCode = (codeTouched ? code : autoCodeFromName(name || 'Club'))
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4);

  const previewClub: Nation = useMemo(
    () => ({
      id: initialClub?.id || 'preview_custom_club',
      code: effectiveCode || 'CLB',
      name: name.trim() || 'Your Rugby Club',
      flag,
      color,
      trimColor,
      shortsColor,
      kitPattern,
      rating: initialClub?.rating || TIER_BASE_RATING[clubTier],
      division: 'club',
      clubTier,
      city: city.trim() || 'Harare',
      nickname: nickname.trim() || 'XV',
      sponsorId,
      isCustom: true
    }),
    [initialClub, effectiveCode, name, flag, color, trimColor, shortsColor, kitPattern, clubTier, city, nickname, sponsorId]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (cleanName.length < 2) {
      setError('Enter a club name (at least 2 characters).');
      return;
    }
    const cleanCode = (effectiveCode || autoCodeFromName(cleanName)).slice(0, 4);
    if (cleanCode.length < 2) {
      setError('Enter a 2–4 letter club code.');
      return;
    }
    soundEngine.playClick();
    const idSlug = cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 24);
    const id =
      initialClub?.id || `custom_${idSlug || 'club'}_${Date.now().toString(36).slice(-5)}`;

    const saved: Nation = {
      id,
      code: cleanCode,
      name: cleanName.slice(0, 36),
      flag,
      color,
      trimColor,
      shortsColor,
      kitPattern,
      altColor: color.toLowerCase() === '#f4f6f4' ? '#14181f' : '#f4f6f4',
      altTrimColor: color,
      altShortsColor: shortsColor,
      rating: initialClub?.rating || TIER_BASE_RATING[clubTier],
      division: 'club',
      clubTier,
      city: city.trim().slice(0, 32) || 'Harare',
      nickname: nickname.trim().slice(0, 32) || 'XV',
      sponsorId,
      isCustom: true
    };
    onSaveClub(saved, isEdit);
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#030b06]/90 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-4xl rounded-2xl border border-[#2d6240] bg-[#091c11] text-[#f2f7f3] shadow-2xl overflow-hidden my-auto">
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-[#1d452c] bg-[#0b2315]">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-[#f6d66a]" />
            <div>
              <h2 className="font-display text-xl font-bold text-white leading-none">
                {isEdit ? 'Edit Custom Rugby Club' : 'Create Your Own Rugby Club'}
              </h2>
              <p className="text-[11px] text-[#9bc2a7] mt-0.5">
                Build your crest, jersey kit, home city &amp; sponsor — start in Division 3 and climb to the Premier League!
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onClose();
            }}
            aria-label="Close club builder"
            className="w-8 h-8 rounded-lg border border-[#2a5c3d] bg-[#0e2718] text-[#9bc2a7] hover:text-white flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
          {/* Left Form Fields */}
          <div className="sm:col-span-8 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-8">
                <label className="block text-[11px] font-medium text-[#9bc2a7] mb-1">
                  Club Name
                </label>
                <input
                  type="text"
                  maxLength={36}
                  value={name}
                  onChange={e => {
                    setName(e.target.value);
                    setError(null);
                  }}
                  placeholder="e.g. Harare Lions RFC"
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-[#102d1c] border border-[#2d6240] text-sm text-white focus:outline-none focus:border-[#65e58b]"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="block text-[11px] font-medium text-[#9bc2a7] mb-1">
                  Short Code (2–4)
                </label>
                <input
                  type="text"
                  maxLength={4}
                  value={effectiveCode}
                  onChange={e => {
                    setCodeTouched(true);
                    setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
                    setError(null);
                  }}
                  placeholder="HLR"
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-[#102d1c] border border-[#2d6240] text-sm font-mono-tabular font-bold text-[#f6d66a] uppercase focus:outline-none focus:border-[#65e58b]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-[#9bc2a7] mb-1">
                  Home City
                </label>
                <input
                  type="text"
                  list="zim-city-presets"
                  maxLength={32}
                  value={city}
                  onChange={e => setCity(e.target.value)}
                  className="w-full min-h-[36px] px-3 py-1 rounded-lg bg-[#102d1c] border border-[#2d6240] text-xs text-white focus:outline-none focus:border-[#65e58b]"
                />
                <datalist id="zim-city-presets">
                  {CITY_PRESETS.map(c => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#9bc2a7] mb-1">
                  Nickname
                </label>
                <input
                  type="text"
                  maxLength={32}
                  value={nickname}
                  onChange={e => setNickname(e.target.value)}
                  placeholder="e.g. Lions"
                  className="w-full min-h-[36px] px-3 py-1 rounded-lg bg-[#102d1c] border border-[#2d6240] text-xs text-white focus:outline-none focus:border-[#65e58b]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#9bc2a7] mb-1">
                  Starting Division
                </label>
                <select
                  value={clubTier}
                  onChange={e =>
                    setClubTier(
                      e.target.value as 'club_d3' | 'club_d2' | 'club_d1' | 'club_premier'
                    )
                  }
                  className="w-full min-h-[36px] px-2.5 py-1 rounded-lg bg-[#102d1c] border border-[#2d6240] text-xs text-white focus:outline-none focus:border-[#65e58b]"
                >
                  {unlockedDomesticTiers.map(t => (
                    <option key={t} value={t}>
                      {CLUB_TIER_INFO[t].name} (RTG {TIER_BASE_RATING[t]})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Emblem & Kit Pattern */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#9bc2a7] mb-1">
                  Crest Emblem
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {CREST_EMBLEMS.map(em => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        setFlag(em);
                      }}
                      className={`w-9 h-9 rounded-lg border text-base flex items-center justify-center transition-colors ${
                        flag === em
                          ? 'bg-[#1a5230] border-[#65e58b]'
                          : 'bg-[#0e2718] border-[#244e34] hover:border-[#4c9466]'
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#9bc2a7] mb-1">
                  Jersey Pattern
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {KIT_PATTERNS.map(kp => (
                    <button
                      key={kp.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        setKitPattern(kp.id);
                      }}
                      className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-semibold transition-colors ${
                        kitPattern === kp.id
                          ? 'bg-[#3dc46c] border-white text-[#041209]'
                          : 'bg-[#0e2718] border-[#244e34] text-[#d5e8da] hover:bg-[#163b25]'
                      }`}
                    >
                      {kp.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Jersey Colors */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
              <div>
                <label className="flex items-center justify-between text-[11px] font-medium text-[#9bc2a7] mb-1">
                  <span className="inline-flex items-center gap-1">
                    <Palette className="w-3 h-3" /> Jersey Primary
                  </span>
                  <input
                    type="color"
                    value={color}
                    onChange={e => setColor(e.target.value)}
                    className="w-6 h-5 rounded border border-[#2d6240] bg-transparent cursor-pointer"
                  />
                </label>
                <div className="flex flex-wrap gap-1">
                  {COLOR_PRESETS.slice(0, 8).map(c => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      aria-label={`Primary color ${c}`}
                      className={`w-5 h-5 rounded border ${
                        color.toLowerCase() === c.toLowerCase()
                          ? 'border-white scale-110'
                          : 'border-white/30'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="flex items-center justify-between text-[11px] font-medium text-[#9bc2a7] mb-1">
                  <span>Jersey Trim</span>
                  <input
                    type="color"
                    value={trimColor}
                    onChange={e => setTrimColor(e.target.value)}
                    className="w-6 h-5 rounded border border-[#2d6240] bg-transparent cursor-pointer"
                  />
                </label>
                <div className="flex flex-wrap gap-1">
                  {COLOR_PRESETS.slice(0, 8).map(c => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setTrimColor(c)}
                      aria-label={`Trim color ${c}`}
                      className={`w-5 h-5 rounded border ${
                        trimColor.toLowerCase() === c.toLowerCase()
                          ? 'border-white scale-110'
                          : 'border-white/30'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="flex items-center justify-between text-[11px] font-medium text-[#9bc2a7] mb-1">
                  <span>Shorts Color</span>
                  <input
                    type="color"
                    value={shortsColor}
                    onChange={e => setShortsColor(e.target.value)}
                    className="w-6 h-5 rounded border border-[#2d6240] bg-transparent cursor-pointer"
                  />
                </label>
                <div className="flex flex-wrap gap-1">
                  {['#14181f', '#f4f6f4', '#13241a', '#0f172a', '#7c2130', '#1d4ed8'].map(c => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setShortsColor(c)}
                      aria-label={`Shorts color ${c}`}
                      className={`w-5 h-5 rounded border ${
                        shortsColor.toLowerCase() === c.toLowerCase()
                          ? 'border-white scale-110'
                          : 'border-white/30'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#9bc2a7] mb-1">
                Official Club Sponsor
              </label>
              <select
                value={sponsorId}
                onChange={e => setSponsorId(e.target.value)}
                className="w-full min-h-[36px] px-2.5 py-1 rounded-lg bg-[#102d1c] border border-[#2d6240] text-xs text-white focus:outline-none focus:border-[#65e58b]"
              >
                {SPONSORS.map(sp => (
                  <option key={sp.id} value={sp.id}>
                    {sp.name} — {sp.tagline}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Right Live Preview & Save Controls */}
          <div className="sm:col-span-4 rounded-xl border border-[#245236] bg-[#0b2114] p-4 space-y-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#65e58b]">
              Live Club Card
            </div>

            <div className="flex items-center gap-3 pb-3 border-b border-[#1b3d28]">
              <TeamCrest nation={previewClub} size="lg" />
              <div className="min-w-0">
                <div className="font-display text-xl font-bold text-white truncate">
                  {previewClub.name}
                </div>
                <div className="text-xs text-[#9bc2a7] truncate">
                  {previewClub.nickname} · {previewClub.city}
                </div>
                <div className="text-[11px] font-mono-tabular text-[#f6d66a] mt-0.5">
                  {previewClub.code} · {CLUB_TIER_INFO[clubTier].shortName} · RTG {previewClub.rating}
                </div>
              </div>
            </div>

            {/* Mini Jersey & Shorts Preview */}
            <div className="flex items-center justify-center gap-4 py-2 rounded-lg bg-[#07160d] border border-[#1d432b]">
              <div className="flex flex-col items-center gap-1">
                <div
                  className="w-16 h-16 rounded-xl border-2 border-white/60 relative overflow-hidden flex items-center justify-center shadow"
                  style={{ backgroundColor: color }}
                >
                  {kitPattern === 'hoops' && (
                    <div
                      className="w-full h-4 border-y-2 border-white/25"
                      style={{ backgroundColor: trimColor }}
                    />
                  )}
                  {kitPattern === 'sash' && (
                    <div
                      className="w-24 h-4 rotate-[-38deg]"
                      style={{ backgroundColor: trimColor }}
                    />
                  )}
                  {kitPattern === 'chevron' && (
                    <div
                      className="w-10 h-10 rotate-45 translate-y-4"
                      style={{ backgroundColor: trimColor }}
                    />
                  )}
                  {kitPattern === 'stripes' && (
                    <div className="flex gap-2 h-full">
                      <div className="w-2.5 h-full" style={{ backgroundColor: trimColor }} />
                      <div className="w-2.5 h-full" style={{ backgroundColor: trimColor }} />
                    </div>
                  )}
                  {kitPattern === 'yoke' && (
                    <div
                      className="absolute top-0 inset-x-0 h-5"
                      style={{ backgroundColor: trimColor }}
                    />
                  )}
                  <span className="relative z-10 text-lg drop-shadow">{flag}</span>
                </div>
                <div
                  className="w-12 h-5 rounded-b-md border border-white/40"
                  style={{ backgroundColor: shortsColor }}
                />
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-[#ef4444]/60 bg-[#3a1215] px-3 py-2 text-xs text-[#fecaca]">
                {error}
              </div>
            )}

            <div className="space-y-2 pt-1">
              <button
                type="submit"
                className="w-full min-h-[44px] px-4 py-2 rounded-lg bg-[#3dc46c] hover:bg-[#4bd47a] text-[#041209] font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors"
              >
                {isEdit ? <Save className="w-4 h-4" /> : <PlusCircle className="w-4 h-4" />}
                {isEdit ? 'Save Club Changes' : 'Create Club & Play'}
              </button>

              {isEdit && initialClub && onDeleteClub && (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    onDeleteClub(initialClub.id);
                  }}
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[#ef4444]/50 bg-[#281014] hover:bg-[#3d171c] text-xs font-semibold text-[#fca5a5] inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Custom Club
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

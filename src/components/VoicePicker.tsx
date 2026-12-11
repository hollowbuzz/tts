import { useMemo, useState } from 'react';
import { Mic2, Search, Check } from 'lucide-react';
import { KOKORO_VOICES } from '../utils/voices';
import type { VoiceInfo } from '../types/tts';

interface VoicePickerProps {
  selectedVoiceId: string;
  onSelectVoice: (voiceId: string) => void;
  disabled?: boolean;
}

export function VoicePicker({
  selectedVoiceId,
  onSelectVoice,
  disabled = false,
}: VoicePickerProps) {
  const [accentFilter, setAccentFilter] = useState<'All' | 'American' | 'British'>('All');
  const [genderFilter, setGenderFilter] = useState<'All' | 'Female' | 'Male'>('All');
  const [query, setQuery] = useState('');

  const filteredVoices = useMemo(() => {
    const q = query.trim().toLowerCase();
    return KOKORO_VOICES.filter((v) => {
      if (accentFilter !== 'All' && v.accent !== accentFilter) return false;
      if (genderFilter !== 'All' && v.gender !== genderFilter) return false;
      if (
        q &&
        !v.name.toLowerCase().includes(q) &&
        !v.id.toLowerCase().includes(q) &&
        !(v.traits?.toLowerCase().includes(q) ?? false)
      ) {
        return false;
      }
      return true;
    });
  }, [accentFilter, genderFilter, query]);

  const gradeClass = (grade: string) => {
    if (grade.startsWith('A')) return 'grade-a';
    if (grade.startsWith('B')) return 'grade-b';
    if (grade.startsWith('C')) return 'grade-c';
    return 'grade-d';
  };

  return (
    <section className="panel voice-panel" aria-label="Voice Library">
      <div className="panel-header">
        <div className="panel-title-group">
          <Mic2 size={16} className="accent-icon" />
          <h2>Voice Library</h2>
        </div>
        <span className="count-pill">{KOKORO_VOICES.length} voices</span>
      </div>

      <div className="voice-filters">
        <div className="search-input-wrap">
          <Search size={14} className="search-icon" />
          <input
            type="search"
            className="search-input"
            placeholder="Filter voices (Heart, George, British…)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Filter voices"
          />
        </div>

        <div className="filter-pills-row">
          <div className="pill-group" role="group" aria-label="Accent filter">
            {(['All', 'American', 'British'] as const).map((accent) => (
              <button
                key={accent}
                type="button"
                className={`filter-pill ${accentFilter === accent ? 'active' : ''}`}
                onClick={() => setAccentFilter(accent)}
              >
                {accent === 'American' ? 'US' : accent === 'British' ? 'UK' : 'All'}
              </button>
            ))}
          </div>

          <div className="pill-group" role="group" aria-label="Gender filter">
            {(['All', 'Female', 'Male'] as const).map((gender) => (
              <button
                key={gender}
                type="button"
                className={`filter-pill ${genderFilter === gender ? 'active' : ''}`}
                onClick={() => setGenderFilter(gender)}
              >
                {gender}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="voice-grid" role="listbox" aria-label="Available Kokoro voices">
        {filteredVoices.length === 0 ? (
          <p className="empty-voices">No voices match your filter.</p>
        ) : (
          filteredVoices.map((voice: VoiceInfo) => {
            const isSelected = voice.id === selectedVoiceId;
            return (
              <button
                key={voice.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                disabled={disabled}
                className={`voice-card ${isSelected ? 'selected' : ''}`}
                onClick={() => onSelectVoice(voice.id)}
              >
                <div className="voice-card-top">
                  <div className="voice-name-wrap">
                    <span className="voice-name">{voice.name}</span>
                    <span className={`grade-badge ${gradeClass(voice.grade)}`}>
                      {voice.grade}
                    </span>
                  </div>
                  {isSelected && (
                    <span className="selected-check" aria-hidden="true">
                      <Check size={13} />
                    </span>
                  )}
                </div>
                <div className="voice-meta">
                  <span>{voice.accent === 'American' ? 'US' : 'UK'}</span>
                  <span>·</span>
                  <span>{voice.gender}</span>
                  <span>·</span>
                  <code className="voice-id">{voice.id}</code>
                </div>
                {voice.traits && <p className="voice-traits">{voice.traits}</p>}
              </button>
            );
          })
        )}
      </div>
    </section>
  );
}

import React, { useState } from 'react';
import { ChevronDown, Lock, Monitor, Users, Volume2, VolumeX, X } from 'lucide-react';
import type { Game, Lang, RoomSnapshot } from '../types';
import { copy, tError } from '../i18n';
import { ApiError, apiFetch } from '../lib/api';

const LETTERS_CATEGORIES = [
  'معلومات عامة',
  'التاريخ والحضارات',
  'الجغرافيا والدول والمدن',
  'العلوم والطبيعة',
  'الحيوانات',
  'الرياضة',
  'التقنية والاختراعات',
  'اللغة العربية',
  'المعلومات الدينية الموثوقة',
  'الشخصيات المشهورة',
  'الطعام والمطبخ',
  'الفضاء والفلك',
  'الألغاز والتفكير',
  'الثقافة والتراث',
  'أسئلة متنوعة',
];

interface CreateRoomModalProps {
  lang: Lang;
  game: Game;
  defaultHostName: string;
  onClose: () => void;
  onRoomCreated: (inviteCode: string, playerToken: string, snapshot: RoomSnapshot) => void;
}

export function CreateRoomModal({
  lang,
  game,
  defaultHostName,
  onClose,
  onRoomCreated,
}: CreateRoomModalProps) {
  const t = copy[lang];
  const gameTitle = lang === 'ar' ? game.title_ar : game.title_en;
  const isLetters = game.id === 'zamo-letters';
  const isScramble = game.id === 'scrambled-word';

  const [name, setName] = useState(
    isLetters
      ? lang === 'ar'
        ? `مسابقة ${defaultHostName}`
        : `${defaultHostName}'s ZAMO Letters`
      : isScramble
        ? lang === 'ar'
          ? `تحدي كلمة ملخبطة · ${defaultHostName}`
          : `${defaultHostName}'s Scramble`
        : lang === 'ar'
          ? `غرفة ${defaultHostName}`
          : `${defaultHostName}'s Room`
  );
  const [maxPlayers, setMaxPlayers] = useState(
    isLetters ? 12 : isScramble ? 10 : game.id === 'top-10' ? 8 : Math.min(8, game.max_players)
  );
  const [mode, setMode] = useState<'solo' | 'team'>('team');
  const [scrambleMode, setScrambleMode] = useState<'group' | 'solo'>('group');
  const [scrambleTotalWords, setScrambleTotalWords] = useState<number>(9);
  const [scrambleDurationSec, setScrambleDurationSec] = useState<number>(25);
  const [questionCount, setQuestionCount] = useState<number>(5);
  const [password, setPassword] = useState('');

  // ZAMO Letters settings
  const [lettersMode, setLettersMode] = useState<'host_mode' | 'player_mode'>('host_mode');
  const [teamAName, setTeamAName] = useState(lang === 'ar' ? 'الفريق الأول' : 'Team A');
  const [teamBName, setTeamBName] = useState(lang === 'ar' ? 'الفريق الثاني' : 'Team B');
  const [roundDurationSec, setRoundDurationSec] = useState<number>(30);
  const [difficulty, setDifficulty] = useState<'mixed' | 'easy' | 'medium' | 'hard'>('mixed');
  const [winCondition, setWinCondition] = useState<'path' | 'points' | 'both'>('both');
  const [totalRounds, setTotalRounds] = useState<number>(1);
  const [answerRule, setAnswerRule] = useState<'per_player' | 'per_team'>('per_player');
  const [soundsEnabled, setSoundsEnabled] = useState<boolean>(true);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [showCategories, setShowCategories] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const toggleCategory = (cat: string) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const effectiveMaxPlayers =
        isLetters
          ? Math.max(lettersMode === 'player_mode' ? 2 : 1, maxPlayers)
          : isScramble
            ? Math.max(scrambleMode === 'group' ? 2 : 1, maxPlayers)
            : game.id === 'top-10' && mode === 'solo'
              ? Math.max(1, maxPlayers)
              : maxPlayers;

      const res = await apiFetch<
        RoomSnapshot & {
          inviteCode: string;
          playerToken: string;
        }
      >('/api/rooms', {
        method: 'POST',
        body: JSON.stringify({
          gameId: game.id,
          name,
          maxPlayers: effectiveMaxPlayers,
          password,
          ...(game.id === 'top-10' ? { mode, questionCount } : {}),
          ...(isScramble
            ? {
                mode: scrambleMode,
                totalWords: scrambleTotalWords,
                roundDurationSec: scrambleDurationSec,
                teamAName: teamAName.trim() || (lang === 'ar' ? 'الفريق الأول' : 'Team A'),
                teamBName: teamBName.trim() || (lang === 'ar' ? 'الفريق الثاني' : 'Team B'),
                soundsEnabled,
              }
            : {}),
          ...(isLetters
            ? {
                gameMode: lettersMode,
                teamAName: teamAName.trim() || (lang === 'ar' ? 'الفريق الأول' : 'Team A'),
                teamBName: teamBName.trim() || (lang === 'ar' ? 'الفريق الثاني' : 'Team B'),
                roundDurationSec,
                difficulty,
                winCondition,
                totalRounds,
                answerRule,
                soundsEnabled,
                categories: selectedCategories,
              }
            : {}),
        }),
      });
      onRoomCreated(res.inviteCode, res.playerToken, res);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(tError(lang, err.code));
      } else {
        setError(tError(lang, undefined));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
      <div
        className={`w-full ${
          isLetters || isScramble ? 'max-w-xl max-h-[92vh] overflow-y-auto' : 'max-w-md'
        } rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5`}
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">{t.room.createTitle}</h2>
            <p className="text-xs text-sky-600 dark:text-sky-400 font-semibold mt-0.5">{gameTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              {isLetters ? (lang === 'ar' ? 'اسم المسابقة / الغرفة' : 'Contest / Room Name') : t.room.roomName}
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={48}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
            />
          </div>

          {isScramble && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  {lang === 'ar' ? 'اختر نمط اللعب' : 'Choose Game Mode'}
                </label>
                <div className="grid sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setScrambleMode('group');
                      if (maxPlayers < 2) setMaxPlayers(8);
                    }}
                    className={`p-3.5 rounded-xl border text-start cursor-pointer transition-colors space-y-1 ${
                      scrambleMode === 'group'
                        ? 'border-sky-500 bg-sky-500/12 text-slate-900 dark:text-white'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <div className="text-xs font-bold text-sky-600 dark:text-sky-400">
                      {lang === 'ar' ? 'جماعي (الأسرع يفوز)' : 'Group Speed Race'}
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                      {lang === 'ar'
                        ? 'الأسرع في قراءة الكلمة يكسب نقاطاً أعلى، وتتدرج من السهل (3 حروف) للصعب (5 حروف).'
                        : 'Fastest correct player wins each word; progresses from 3 to 5 letters.'}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setScrambleMode('solo')}
                    className={`p-3.5 rounded-xl border text-start cursor-pointer transition-colors space-y-1 ${
                      scrambleMode === 'solo'
                        ? 'border-violet-500 bg-violet-500/12 text-slate-900 dark:text-white'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <div className="text-xs font-bold text-violet-600 dark:text-violet-400">
                      {lang === 'ar' ? 'فردي / مقدّم (مؤقت + فرق)' : 'Solo / Host Mode'}
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                      {lang === 'ar'
                        ? 'تظهر الكلمة وفوقها مؤقت، ويقدر المقدّم يمنح النقاط لأي فريق يجيب.'
                        : 'Timer sits above the word and the Host chooses which team earns the points.'}
                    </p>
                  </button>
                </div>
              </div>

              {scrambleMode === 'solo' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-sky-600 dark:text-sky-400 mb-1">
                      {lang === 'ar' ? 'اسم الفريق الأول' : 'Team A Name'}
                    </label>
                    <input
                      type="text"
                      maxLength={28}
                      value={teamAName}
                      onChange={(e) => setTeamAName(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-violet-600 dark:text-violet-400 mb-1">
                      {lang === 'ar' ? 'اسم الفريق الثاني' : 'Team B Name'}
                    </label>
                    <input
                      type="text"
                      maxLength={28}
                      value={teamBName}
                      onChange={(e) => setTeamBName(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-bold"
                    />
                  </div>
                </div>
              )}

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {lang === 'ar' ? 'عدد الكلمات (سهل → صعب)' : 'Total Words (Easy → Hard)'}
                  </label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[6, 9, 12, 15].map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => setScrambleTotalWords(cnt)}
                        className={`py-2 rounded-xl border text-xs font-mono-tabular font-bold cursor-pointer ${
                          scrambleTotalWords === cnt
                            ? 'border-sky-500 bg-sky-500 text-white'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {cnt}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {lang === 'ar' ? 'مؤقت الكلمة (ثانية)' : 'Timer per Word (s)'}
                  </label>
                  <div className="grid grid-cols-5 gap-1">
                    {[15, 20, 25, 30, 45].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => setScrambleDurationSec(sec)}
                        className={`py-2 rounded-xl border text-xs font-mono-tabular font-bold cursor-pointer ${
                          scrambleDurationSec === sec
                            ? 'border-violet-500 bg-violet-600 text-white'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {sec}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {isLetters && (
            <div className="space-y-4">
              {/* Two Clear Mode Cards */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  {lang === 'ar' ? 'اختر نمط إدارة المسابقة' : 'Choose Contest Play Mode'}
                </label>
                <div className="grid sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setLettersMode('host_mode')}
                    className={`p-3.5 rounded-xl border text-start cursor-pointer transition-colors space-y-1 ${
                      lettersMode === 'host_mode'
                        ? 'border-sky-500 bg-sky-500/12 text-slate-900 dark:text-white'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-bold text-sky-600 dark:text-sky-400">
                      <Monitor className="w-4 h-4 shrink-0" />
                      <span>{lang === 'ar' ? 'نمط المقدّم (جماعي على شاشة)' : 'Host Mode (TV Contest)'}</span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                      {lang === 'ar'
                        ? 'المقدّم يدير كل شيء مع شاشة العرض، والإجابات صوتية مباشرة بين الفريقين.'
                        : 'Host controls everything on Presenter + TV Display; players answer verbally.'}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setLettersMode('player_mode');
                      if (maxPlayers < 2) setMaxPlayers(8);
                    }}
                    className={`p-3.5 rounded-xl border text-start cursor-pointer transition-colors space-y-1 ${
                      lettersMode === 'player_mode'
                        ? 'border-violet-500 bg-violet-500/12 text-slate-900 dark:text-white'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-bold text-violet-600 dark:text-violet-400">
                      <Users className="w-4 h-4 shrink-0" />
                      <span>{lang === 'ar' ? 'اللعب عبر الأجهزة (عن بُعد)' : 'Player Devices Mode'}</span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                      {lang === 'ar'
                        ? 'اللاعبون ينضمون من جوالاتهم ويرسلون إجاباتهم، والمقدّم يحكم ويمنح النقاط.'
                        : 'Players join on phones and submit answers; Host reviews and awards points.'}
                    </p>
                  </button>
                </div>
              </div>

              {/* Team Names */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-sky-600 dark:text-sky-400 mb-1">
                    {lang === 'ar' ? 'اسم الفريق الأول (يمين–يسار)' : 'Team A Name (Left–Right)'}
                  </label>
                  <input
                    type="text"
                    maxLength={28}
                    value={teamAName}
                    onChange={(e) => setTeamAName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-violet-600 dark:text-violet-400 mb-1">
                    {lang === 'ar' ? 'اسم الفريق الثاني (أعلى–أسفل)' : 'Team B Name (Top–Bottom)'}
                  </label>
                  <input
                    type="text"
                    maxLength={28}
                    value={teamBName}
                    onChange={(e) => setTeamBName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-bold"
                  />
                </div>
              </div>

              {/* Timer */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {lang === 'ar' ? 'مؤقت السؤال (بالثواني)' : 'Question Timer (Seconds)'}
                </label>
                <div className="grid grid-cols-6 gap-1.5">
                  {[10, 15, 20, 30, 45, 60].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setRoundDurationSec(sec)}
                      className={`py-2 rounded-xl border text-xs font-mono-tabular font-bold cursor-pointer ${
                        roundDurationSec === sec
                          ? 'border-sky-500 bg-sky-500 text-white'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>

              {/* Difficulty & Rounds & Win Condition */}
              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {lang === 'ar' ? 'مستوى الأسئلة' : 'Difficulty'}
                  </label>
                  <select
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value as 'mixed' | 'easy' | 'medium' | 'hard')}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold"
                  >
                    <option value="mixed">{lang === 'ar' ? 'متنوعة' : 'Mixed'}</option>
                    <option value="easy">{lang === 'ar' ? 'سهل' : 'Easy'}</option>
                    <option value="medium">{lang === 'ar' ? 'متوسط' : 'Medium'}</option>
                    <option value="hard">{lang === 'ar' ? 'صعب' : 'Hard'}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {lang === 'ar' ? 'شرط الفوز' : 'Win Rule'}
                  </label>
                  <select
                    value={winCondition}
                    onChange={(e) => setWinCondition(e.target.value as 'path' | 'points' | 'both')}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold"
                  >
                    <option value="both">{lang === 'ar' ? 'مسار متصل أو نقاط' : 'Path or Points'}</option>
                    <option value="path">{lang === 'ar' ? 'مسار متصل فقط' : 'Connected Path'}</option>
                    <option value="points">{lang === 'ar' ? 'أعلى نقاط' : 'Most Points'}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {lang === 'ar' ? 'عدد الجولات' : 'Rounds'}
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[1, 3, 5].map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setTotalRounds(r)}
                        className={`py-2 rounded-xl border text-xs font-mono-tabular font-bold cursor-pointer ${
                          totalRounds === r
                            ? 'border-violet-500 bg-violet-600 text-white'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Player Mode Answer Rule + Sounds */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                {lettersMode === 'player_mode' ? (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-500">
                      {lang === 'ar' ? 'نظام الإرسال:' : 'Submissions:'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setAnswerRule('per_player')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                        answerRule === 'per_player'
                          ? 'border-sky-500 bg-sky-500 text-white'
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {lang === 'ar' ? 'كل لاعب' : 'Per Player'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setAnswerRule('per_team')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                        answerRule === 'per_team'
                          ? 'border-violet-500 bg-violet-600 text-white'
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {lang === 'ar' ? 'إجابة لكل فريق' : 'Per Team'}
                    </button>
                  </div>
                ) : (
                  <span className="text-[11px] text-slate-500">
                    {lang === 'ar' ? 'إجابات شفهية عبر المقدّم' : 'Verbal answers judged by Host'}
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => setSoundsEnabled((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                    soundsEnabled
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-800 text-slate-500'
                  }`}
                >
                  {soundsEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                  <span>{lang === 'ar' ? (soundsEnabled ? 'المؤثرات مفعّلة' : 'صامت') : soundsEnabled ? 'Sounds On' : 'Muted'}</span>
                </button>
              </div>

              {/* Optional Category Picker */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowCategories((v) => !v)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  <span>
                    {lang === 'ar'
                      ? `تصنيفات الأسئلة (${selectedCategories.length === 0 ? 'جميع التصنيفات' : selectedCategories.length})`
                      : `Categories (${selectedCategories.length === 0 ? 'All 15' : selectedCategories.length})`}
                  </span>
                  <ChevronDown className={`w-4 h-4 transition-transform ${showCategories ? 'rotate-180' : ''}`} />
                </button>
                {showCategories && (
                  <div className="p-3 pt-0 flex flex-wrap gap-1.5">
                    {LETTERS_CATEGORIES.map((cat) => {
                      const active = selectedCategories.includes(cat);
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => toggleCategory(cat)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                            active
                              ? 'border-sky-500 bg-sky-500 text-white'
                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {game.id === 'top-10' && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {lang === 'ar' ? 'نمط اللعب' : 'Play Mode'}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setMode('team')}
                    className={`p-2.5 rounded-xl border text-xs font-bold text-center cursor-pointer transition-colors ${
                      mode === 'team'
                        ? 'border-sky-500 bg-sky-500/15 text-sky-600 dark:text-sky-300'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {lang === 'ar' ? 'جماعي (فريقين)' : 'Team Battle (2 Teams)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('solo');
                      setMaxPlayers(1);
                    }}
                    className={`p-2.5 rounded-xl border text-xs font-bold text-center cursor-pointer transition-colors ${
                      mode === 'solo'
                        ? 'border-violet-500 bg-violet-500/15 text-violet-600 dark:text-violet-300'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {lang === 'ar' ? 'فردي (تحدي شخصي)' : 'Solo Challenge'}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {lang === 'ar' ? 'عدد الأسئلة في الجولة' : 'Questions per Round'}
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {[3, 5, 7, 10].map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => setQuestionCount(cnt)}
                      className={`py-2 rounded-xl border text-xs font-mono-tabular font-bold cursor-pointer ${
                        questionCount === cnt
                          ? 'border-sky-500 bg-sky-500 text-white'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {cnt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              <span className="inline-flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" />
                {t.room.maxPlayers}
              </span>
              <span className="font-mono-tabular text-sky-600 dark:text-sky-400">
                {maxPlayers} ({isLetters && lettersMode === 'player_mode' ? 2 : game.min_players}–{game.max_players})
              </span>
            </div>
            <input
              type="range"
              min={isLetters && lettersMode === 'player_mode' ? 2 : game.min_players}
              max={game.max_players}
              value={maxPlayers}
              onChange={(e) => setMaxPlayers(Number(e.target.value))}
              className="w-full accent-sky-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              <span className="inline-flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" />
                {t.room.passwordOpt}
              </span>
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={lang === 'ar' ? 'اتركه فارغاً للدخول بالرابط فقط' : 'Leave blank for invite-link only'}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl text-sm font-bold text-white bg-sky-500 hover:bg-sky-600 disabled:opacity-60 cursor-pointer"
          >
            {loading ? '...' : t.room.createBtn}
          </button>
        </form>
      </div>
    </div>
  );
}

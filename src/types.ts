export type Lang = 'ar' | 'en';
export type Theme = 'dark' | 'light';
export type AppView = 'home' | 'game-details' | 'profile' | 'room' | 'support' | 'admin';

export interface User {
  id: string;
  email: string;
  display_name: string;
  avatar_id: string;
  avatar_url: string;
  email_verified: number;
  status: string;
  free_game_claimed: number;
  isAdmin: boolean;
  adminRole: string | null;
}

export interface Game {
  id: string;
  slug: string;
  title_ar: string;
  title_en: string;
  description_ar: string;
  description_en: string;
  rules_ar: string;
  rules_en: string;
  cover_image: string;
  thumb_image: string;
  price_sar: number;
  min_players: number;
  max_players: number;
  round_duration_sec: number;
  game_url: string;
  integration_type: 'native_builtin' | 'external_signed_iframe';
  integration_verified: number;
  is_published: number;
  is_archived?: number;
  is_free_default: number;
  is_developed: number;
  display_order: number;
  play_count: number;
  purchase_count: number;
  created_at: string;
  version_bump?: number;
  last_refreshed_at?: string;
  isOwned?: boolean;
  content_count?: number;
  contentCount?: number;
}

export interface OwnedGame {
  game_id: string;
  acquisition_type: 'free_signup' | 'purchased' | 'admin_grant';
  granted_at: string;
  title_ar: string;
  title_en: string;
  cover_image: string;
  price_sar: number;
  min_players: number;
  max_players: number;
}

export interface OrderRecord {
  id: string;
  game_id: string;
  amount_sar: number;
  currency: string;
  status: 'pending' | 'paid' | 'failed' | 'refunded' | 'cancelled';
  created_at: string;
  title_ar: string;
  title_en: string;
  provider_payment_id: string | null;
  payment_method: string | null;
  verified_at: string | null;
  bank_transfer_status?: 'submitted' | 'confirmed' | 'rejected' | null;
  bank_reference?: string | null;
  bank_sender_name?: string | null;
}

export interface AdsenseConfig {
  enabled: boolean;
  clientId: string;
  homeTopSlot: string;
  homeBottomSlot: string;
  roomSlot: string;
}

export interface WelcomeAdConfig {
  enabled: boolean;
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  imageUrl: string;
  ctaTextAr: string;
  ctaTextEn: string;
  ctaUrl: string;
  displayFrequency: 'once_per_session' | 'every_visit';
  version?: number;
}

export type SponsorPlacement = 'home_popup' | 'hero_top' | 'home_mid' | 'home_bottom' | 'room_lobby';

export interface SponsorAd {
  id: string;
  enabled: boolean;
  sponsorTagAr: string;
  sponsorTagEn: string;
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  imageUrl: string;
  ctaTextAr: string;
  ctaTextEn: string;
  ctaUrl: string;
  placements: SponsorPlacement[];
  displayFrequency: 'once_per_session' | 'every_visit';
  dealPriceSar?: number;
  updatedAt?: string;
}

export type SiteAccessMode = 'beta' | 'closed' | 'live';

export interface SiteAccessConfig {
  mode: SiteAccessMode;
  betaTitleAr: string;
  betaTitleEn: string;
  betaSubtitleAr: string;
  betaSubtitleEn: string;
  closedTitleAr: string;
  closedTitleEn: string;
  closedReasonAr: string;
  closedReasonEn: string;
  updatedAt?: string;
}

export interface InviteCodeRecord {
  id: string;
  code: string;
  label: string;
  notes: string;
  max_uses: number;
  used_count: number;
  is_active: number;
  expires_at: string;
  created_by: string;
  created_at: string;
}

export interface SuggestionQaItem {
  question: string;
  answer: string;
}

export interface SuggestionRecord {
  id: string;
  type: 'game' | 'questions' | 'other';
  game_id: string;
  game_name: string;
  title: string;
  details: string;
  qaItems: SuggestionQaItem[];
  sender_name: string;
  sender_contact: string;
  status: 'new' | 'reviewed' | 'accepted' | 'rejected';
  admin_note: string;
  created_at: string;
  updated_at: string;
}

export interface SupportLinkConfig {
  enabled: boolean;
  labelAr: string;
  labelEn: string;
  descriptionAr: string;
  descriptionEn: string;
  url: string;
  updatedAt?: string;
}

export type RevenueSource = 'sponsor_ad' | 'adsense' | 'support_link';

export interface RevenueEntry {
  id: string;
  source: RevenueSource;
  source_ref: string;
  title: string;
  notes: string;
  amount_sar: number;
  recorded_date: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface RevenueSummary {
  totalSar: number;
  sponsorAdsSar: number;
  adsenseSar: number;
  supportLinksSar: number;
  count: number;
}

export interface PublicConfig {
  customLogoUrl: string;
  defaultFreeGameId: string;
  freeGameIds?: string[];
  allGamesFree?: boolean;
  siteAccess?: SiteAccessConfig;
  betaAccessGranted?: boolean;
  supportLink?: SupportLinkConfig;
  adsense?: AdsenseConfig;
  welcomeAd?: WelcomeAdConfig;
  sponsorAds?: SponsorAd[];
  paymentGateway: {
    configured: boolean;
    provider: string;
    supportedMethods: Array<'mada' | 'visa' | 'mastercard' | 'applepay'>;
    publishableKey: string | null;
    webhookConfigured: boolean;
    missingSecrets: string[];
  };
  moyasarActivationStatus?: 'pending_activation' | 'in_review' | 'active';
  moyasarPendingInstructionsAr?: string;
  moyasarPendingInstructionsEn?: string;
  bankTransfer?: {
    enabled: boolean;
    bankName: string;
    accountHolder: string;
    iban: string;
    extraNote: string;
  };
  hasOwnerAccount: boolean;
  emailDeliveryConfigured: boolean;
}

export interface RoomPlayer {
  id: string;
  userId: string | null;
  displayName: string;
  avatarId: string;
  role: 'host' | 'player';
  team: 'A' | 'B' | null;
  score: number;
  isConnected: boolean;
}

export interface RoomInfo {
  id: string;
  gameId: string;
  hostUserId: string;
  name: string;
  inviteCode: string;
  maxPlayers: number;
  hasPassword: boolean;
  status: 'waiting' | 'playing' | 'round_ended' | 'closed';
  settings: {
    roundDurationSec?: number;
    mode?: 'solo' | 'team' | 'group';
    questionCount?: number;
    totalWords?: number;
    pairingCode?: string;
    gameMode?: 'host_mode' | 'player_mode';
    teamAName?: string;
    teamBName?: string;
    difficulty?: 'easy' | 'medium' | 'hard' | 'mixed';
    categories?: string[];
    totalRounds?: number;
    winCondition?: 'path' | 'points' | 'both';
    answerRule?: 'per_player' | 'per_team';
    soundsEnabled?: boolean;
  };
  createdAt: string;
  closedAt: string | null;
  game: {
    id: string;
    titleAr: string;
    titleEn: string;
    minPlayers: number;
    maxPlayers: number;
    roundDurationSec: number;
    integrationType: 'native_builtin' | 'external_signed_iframe';
    integrationVerified: boolean;
    gameUrl: string;
    coverImage: string;
    versionBump?: number;
    lastRefreshedAt?: string;
  };
}

export interface RoomSnapshot {
  playerId: string;
  room: RoomInfo;
  players: RoomPlayer[];
  session: {
    id: string;
    roundNumber: number;
    status: string;
    startedAt: string;
    endedAt: string | null;
  } | null;
  gameState: Record<string, unknown> | null;
}

export interface LettersHexCellClient {
  index: number;
  row: number;
  col: number;
  letter: string;
  owner: 'A' | 'B' | null;
}

export interface LettersQuestionPreview {
  id: string;
  letter: string;
  category: string;
  difficulty: 'easy' | 'medium' | 'hard';
  questionAr: string;
  answerAr?: string;
  altAnswers?: string[];
  explanationAr?: string;
}

export interface LettersSubmissionClient {
  id: string;
  playerId: string;
  playerName: string;
  team: 'A' | 'B';
  text: string;
  elapsedMs: number;
  submittedAt: number;
}

export interface ZamoLettersGameState {
  gameId: 'zamo-letters';
  roundNumber: number;
  currentRound: number;
  totalRounds: number;
  phase: 'board' | 'round_summary' | 'finished';
  gameMode: 'host_mode' | 'player_mode';
  teamAName: string;
  teamBName: string;
  durationSec: number;
  difficulty?: string;
  categories?: string[];
  soundsEnabled: boolean;
  winCondition: 'path' | 'points' | 'both';
  answerRule: 'per_player' | 'per_team';
  cells: LettersHexCellClient[];
  selectedCellIndex: number | null;
  selectedLetter: string | null;
  questionRevealed: boolean;
  displayedQuestion: {
    id: string;
    letter: string;
    category: string;
    difficulty: string;
    questionAr: string;
  } | null;
  previewQuestion?: LettersQuestionPreview | null;
  letterQuestionChoices?: LettersQuestionPreview[];
  timerStatus: 'idle' | 'running' | 'paused' | 'ended';
  timerEndsAt: number | null;
  timerRemainingMs: number;
  submissions?: LettersSubmissionClient[];
  submissionCount?: number;
  mySubmitted?: boolean;
  myTeamSubmitted?: boolean;
  canUndo?: boolean;
  teamAScore: number;
  teamBScore: number;
  teamACells: number;
  teamBCells: number;
  roundWinsA: number;
  roundWinsB: number;
  winningPathCellIds: number[];
  winnerTeam: 'A' | 'B' | 'tie' | null;
  lastOutcome: {
    cellIndex: number;
    letter: string;
    winnerTeam: 'A' | 'B' | 'none';
    questionAr: string;
    answerAr: string;
    explanationAr: string;
    decidedAt: number;
  } | null;
  stats: {
    questionsPlayed: number;
    teamACorrect: number;
    teamBCorrect: number;
    noAnswerCount: number;
  };
}

export interface ScrambledWordGameState {
  gameId: 'scrambled-word';
  roundNumber: number;
  mode: 'group' | 'solo';
  phase: 'playing' | 'word_result' | 'finished';
  currentIndex: number;
  totalWords: number;
  durationSec: number;
  teamAName: string;
  teamBName: string;
  soundsEnabled: boolean;
  currentWord: {
    id: string;
    letterCount: 3 | 4 | 5;
    difficulty: 'easy' | 'medium' | 'hard';
    points: number;
    scrambledLetters: string[];
    category: string | null;
    firstLetter: string | null;
    revealedWord: string | null;
  } | null;
  hostPreviewWord?: string | null;
  timerStatus: 'running' | 'paused' | 'ended';
  timerEndsAt: number | null;
  timerRemainingMs: number;
  hintRevealed: boolean;
  firstLetterRevealed: boolean;
  answerRevealed: boolean;
  teamAScore: number;
  teamBScore: number;
  teamAWins: number;
  teamBWins: number;
  fastestWinner: {
    playerId: string;
    playerName: string;
    elapsedMs: number;
    pointsAwarded: number;
  } | null;
  lastAward: {
    wordIndex: number;
    word: string;
    winnerType: 'player' | 'teamA' | 'teamB' | 'none';
    winnerName: string;
    pointsAwarded: number;
    elapsedMs?: number;
  } | null;
  myLastWrong: { guess: string; at: number } | null;
  history: Array<{
    wordIndex: number;
    word: string;
    difficulty: 'easy' | 'medium' | 'hard';
    letterCount: number;
    winnerName: string;
    winnerTeam: 'A' | 'B' | null;
    pointsAwarded: number;
    elapsedMs: number | null;
  }>;
  canUndo?: boolean;
}

export interface DisplaySnapshot {
  readOnly: true;
  room: Omit<RoomInfo, 'hostUserId' | 'hasPassword'>;
  players: Array<Omit<RoomPlayer, 'userId'>>;
  session: {
    id: string;
    roundNumber: number;
    status: string;
    startedAt: string;
    endedAt: string | null;
  } | null;
  gameState: ZamoLettersGameState | Record<string, unknown> | null;
}

export interface SupportTicket {
  id: string;
  user_id: string | null;
  email: string;
  category: 'payment' | 'room' | 'account' | 'game_bug' | 'other';
  subject: string;
  description: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  admin_reply: string;
  replied_by: string;
  created_at: string;
  updated_at: string;
}

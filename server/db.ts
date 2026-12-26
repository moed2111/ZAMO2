import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import {
  DRAW_WORDS,
  LIAR_TOPICS,
  ODD_ONE_OUT_PAIRS,
  TABOO_CARDS,
  TRIVIA_BANK,
  WORDS_BANK,
} from './gameBanks.ts';
import { TOP_10_BANK } from './top10Bank.ts';
import { ZAMO_LETTERS_BANK } from './lettersBank/index.ts';
import { SCRAMBLED_WORDS_BANK } from './scrambledWordsBank.ts';

const DB_PATH = process.env.ZAMO_DB_PATH
  ? path.resolve(process.env.ZAMO_DB_PATH)
  : path.resolve(process.cwd(), 'zamo.db');

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (!dbInstance) {
    dbInstance = new DatabaseSync(DB_PATH);
    dbInstance.exec('PRAGMA foreign_keys = ON;');
    dbInstance.exec('PRAGMA journal_mode = WAL;');
    dbInstance.exec('PRAGMA busy_timeout = 5000;');
    initSchema(dbInstance);
    seedInitialData(dbInstance);
  }
  return dbInstance;
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      normalized_email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL,
      avatar_id TEXT NOT NULL DEFAULT 'avatar-1',
      avatar_url TEXT DEFAULT '',
      email_verified INTEGER NOT NULL DEFAULT 0,
      verification_token_hash TEXT,
      verification_expires_at TEXT,
      reset_token_hash TEXT,
      reset_expires_at TEXT,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
      suspended_reason TEXT DEFAULT '',
      free_game_claimed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS free_game_claims (
      normalized_email TEXT PRIMARY KEY,
      fingerprint_hash TEXT,
      user_id TEXT NOT NULL,
      game_id TEXT NOT NULL,
      claimed_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_free_claims_fp ON free_game_claims(fingerprint_hash);

    CREATE TABLE IF NOT EXISTS admin_users (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'admin', 'moderator')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS platform_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS games (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      title_ar TEXT NOT NULL,
      title_en TEXT NOT NULL,
      description_ar TEXT NOT NULL,
      description_en TEXT NOT NULL,
      rules_ar TEXT NOT NULL DEFAULT '',
      rules_en TEXT NOT NULL DEFAULT '',
      cover_image TEXT NOT NULL,
      thumb_image TEXT NOT NULL,
      price_sar INTEGER NOT NULL DEFAULT 10,
      min_players INTEGER NOT NULL DEFAULT 2,
      max_players INTEGER NOT NULL DEFAULT 10,
      round_duration_sec INTEGER NOT NULL DEFAULT 60,
      game_url TEXT NOT NULL,
      integration_type TEXT NOT NULL DEFAULT 'native_builtin' CHECK (integration_type IN ('native_builtin', 'external_signed_iframe')),
      integration_verified INTEGER NOT NULL DEFAULT 1,
      is_published INTEGER NOT NULL DEFAULT 1,
      is_archived INTEGER NOT NULL DEFAULT 0,
      is_free_default INTEGER NOT NULL DEFAULT 0,
      is_developed INTEGER NOT NULL DEFAULT 1,
      display_order INTEGER NOT NULL DEFAULT 0,
      play_count INTEGER NOT NULL DEFAULT 0,
      purchase_count INTEGER NOT NULL DEFAULT 0,
      version_bump INTEGER NOT NULL DEFAULT 1,
      last_refreshed_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_games (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
      acquisition_type TEXT NOT NULL CHECK (acquisition_type IN ('free_signup', 'purchased', 'admin_grant')),
      order_id TEXT,
      granted_at TEXT NOT NULL,
      UNIQUE(user_id, game_id)
    );
    CREATE INDEX IF NOT EXISTS idx_user_games_user ON user_games(user_id);

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      game_id TEXT NOT NULL REFERENCES games(id) ON DELETE RESTRICT,
      amount_sar INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'SAR',
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'refunded', 'cancelled')),
      idempotency_key TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      provider TEXT NOT NULL DEFAULT 'moyasar',
      provider_payment_id TEXT NOT NULL UNIQUE,
      payment_method TEXT NOT NULL DEFAULT 'unconfigured',
      amount_halalas INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'SAR',
      status TEXT NOT NULL CHECK (status IN ('initiated', 'verified_paid', 'failed')),
      raw_webhook_payload TEXT DEFAULT '',
      verified_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(order_id);

    CREATE TABLE IF NOT EXISTS bank_transfers (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      sender_name TEXT NOT NULL,
      bank_name TEXT NOT NULL DEFAULT '',
      reference_number TEXT NOT NULL,
      notes TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'confirmed', 'rejected')),
      reviewed_by TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_bank_transfers_status ON bank_transfers(status);

    CREATE TABLE IF NOT EXISTS rooms (
      id TEXT PRIMARY KEY,
      game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
      host_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      invite_code TEXT NOT NULL UNIQUE,
      max_players INTEGER NOT NULL,
      password_hash TEXT DEFAULT '',
      has_password INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'playing', 'round_ended', 'closed')),
      settings_json TEXT NOT NULL DEFAULT '{}',
      failed_pw_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      created_at TEXT NOT NULL,
      closed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_rooms_code ON rooms(invite_code);
    CREATE INDEX IF NOT EXISTS idx_rooms_status ON rooms(status);

    CREATE TABLE IF NOT EXISTS room_players (
      id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      guest_token TEXT NOT NULL,
      display_name TEXT NOT NULL,
      avatar_id TEXT NOT NULL DEFAULT 'avatar-1',
      role TEXT NOT NULL DEFAULT 'player' CHECK (role IN ('host', 'player')),
      team TEXT DEFAULT NULL,
      score INTEGER NOT NULL DEFAULT 0,
      is_connected INTEGER NOT NULL DEFAULT 1,
      is_kicked INTEGER NOT NULL DEFAULT 0,
      joined_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_room_players_room ON room_players(room_id);

    CREATE TABLE IF NOT EXISTS game_sessions (
      id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
      round_number INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed')),
      server_state_json TEXT NOT NULL DEFAULT '{}',
      started_at TEXT NOT NULL,
      ended_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_room ON game_sessions(room_id);

    CREATE TABLE IF NOT EXISTS game_results (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      player_id TEXT NOT NULL REFERENCES room_players(id) ON DELETE CASCADE,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      display_name TEXT NOT NULL,
      score INTEGER NOT NULL,
      rank INTEGER NOT NULL,
      result_data_json TEXT NOT NULL DEFAULT '{}',
      recorded_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS support_tickets (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      email TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('payment', 'room', 'account', 'game_bug', 'other')),
      subject TEXT NOT NULL,
      description TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
      admin_reply TEXT DEFAULT '',
      replied_by TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_user_id TEXT,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS auth_rate_limits (
      key TEXT PRIMARY KEY,
      attempts INTEGER NOT NULL DEFAULT 0,
      first_attempt_at INTEGER NOT NULL,
      blocked_until INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS game_content_items (
      id TEXT PRIMARY KEY,
      game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
      item_type TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_game_content_game ON game_content_items(game_id, is_active);

    CREATE TABLE IF NOT EXISTS invite_codes (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      label TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      max_uses INTEGER NOT NULL DEFAULT 0,
      used_count INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      expires_at TEXT NOT NULL DEFAULT '',
      created_by TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_invite_codes_code ON invite_codes(code);

    CREATE TABLE IF NOT EXISTS suggestions (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL CHECK (type IN ('game', 'questions', 'other')),
      game_id TEXT NOT NULL DEFAULT '',
      game_name TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL DEFAULT '',
      details TEXT NOT NULL DEFAULT '',
      qa_items_json TEXT NOT NULL DEFAULT '[]',
      sender_name TEXT NOT NULL DEFAULT '',
      sender_contact TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewed', 'accepted', 'rejected')),
      admin_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_suggestions_status ON suggestions(status, created_at);

    CREATE TABLE IF NOT EXISTS revenue_entries (
      id TEXT PRIMARY KEY,
      source TEXT NOT NULL CHECK (source IN ('sponsor_ad', 'adsense', 'support_link')),
      source_ref TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      amount_sar REAL NOT NULL,
      recorded_date TEXT NOT NULL,
      created_by TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_revenue_source ON revenue_entries(source, recorded_date);
    CREATE INDEX IF NOT EXISTS idx_revenue_ref ON revenue_entries(source_ref);
  `);

  const gameColumns = db.prepare('PRAGMA table_info(games)').all() as Array<{ name: string }>;
  const gameColNames = new Set(gameColumns.map((c) => c.name));
  if (!gameColNames.has('version_bump')) {
    db.exec('ALTER TABLE games ADD COLUMN version_bump INTEGER NOT NULL DEFAULT 1;');
  }
  if (!gameColNames.has('last_refreshed_at')) {
    db.exec("ALTER TABLE games ADD COLUMN last_refreshed_at TEXT NOT NULL DEFAULT '';");
  }
}

function seedInitialData(db: DatabaseSync): void {
  const now = new Date().toISOString();

  const existingSettings = db
    .prepare('SELECT COUNT(*) as count FROM platform_settings')
    .get() as { count: number };

  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO platform_settings (key, value, updated_at) VALUES (?, ?, ?)'
  );
  if (existingSettings.count === 0) {
    insertSetting.run('default_free_game_id', 'zamo-words', now);
    insertSetting.run('custom_logo_url', '', now);
    insertSetting.run('payment_provider', 'moyasar', now);
    insertSetting.run('integration_api_key_hint', 'Configured via server env ZAMO_GAME_SIGNING_SECRET', now);
  }
  insertSetting.run('moyasar_activation_status', 'pending_activation', now);
  insertSetting.run('moyasar_merchant_ref', '', now);
  insertSetting.run(
    'moyasar_pending_instructions_ar',
    'بوابة ميسر للدفع الإلكتروني (مدى / Visa / Apple Pay) قيد التفعيل والمراجعة حالياً. يمكنك الاحتفاظ برقم الطلب والتواصل مع الدعم لتفعيل اللعبة بعد التحويل.',
    now
  );
  insertSetting.run(
    'moyasar_pending_instructions_en',
    'Moyasar payment gateway (Mada / Visa / Apple Pay) is currently under activation review. Save your Order ID and contact Support for manual confirmation.',
    now
  );
  insertSetting.run('bank_transfer_enabled', '1', now);
  insertSetting.run('bank_name', '', now);
  insertSetting.run('bank_account_holder', '', now);
  insertSetting.run('bank_iban', '', now);
  insertSetting.run('bank_extra_note', '', now);
  insertSetting.run('all_games_free', '1', now);
  insertSetting.run(
    'adsense_config',
    JSON.stringify({
      enabled: false,
      clientId: '',
      homeTopSlot: '',
      homeBottomSlot: '',
      roomSlot: '',
    }),
    now
  );
  insertSetting.run(
    'welcome_ad_config',
    JSON.stringify({
      enabled: false,
      titleAr: '',
      titleEn: '',
      bodyAr: '',
      bodyEn: '',
      imageUrl: '',
      ctaTextAr: '',
      ctaTextEn: '',
      ctaUrl: '',
      displayFrequency: 'once_per_session',
      version: 1,
    }),
    now
  );
  insertSetting.run(
    'site_access_config',
    JSON.stringify({
      mode: 'beta',
      betaTitleAr: 'انتظرونا',
      betaTitleEn: 'Coming Soon',
      betaSubtitleAr: 'فترة تجريبية علشان تظهر بأفضل حلة',
      betaSubtitleEn: 'We are in a private beta phase to launch at our very best',
      closedTitleAr: 'الموقع مغلق مؤقتاً',
      closedTitleEn: 'Temporarily Closed',
      closedReasonAr: 'نعمل حالياً على تحسينات وتجربة داخلية علشان تظهر المنصة بأفضل حلة. شكراً لصبركم!',
      closedReasonEn: 'We are currently running improvements and testing to launch at our best. Thank you for your patience!',
      updatedAt: now,
    }),
    now
  );
  insertSetting.run('sponsor_ads_config', '[]', now);
  insertSetting.run(
    'support_link_config',
    JSON.stringify({
      enabled: false,
      labelAr: 'ادعمنا علشان نستمر',
      labelEn: 'Support Us to Keep Going',
      descriptionAr: 'المنصة مجانية بالكامل للجميع، دعمكم يساعدنا نطوّر ألعاب أكثر ونستمر.',
      descriptionEn: 'The platform is 100% free for everyone. Your support helps us build more games.',
      url: '',
      updatedAt: now,
    }),
    now
  );

  const existingGames = db.prepare('SELECT COUNT(*) as count FROM games').get() as { count: number };
  if (existingGames.count === 0) {

  const initialGames = [
    {
      id: 'zamo-words',
      slug: 'zamo-words',
      title_ar: 'ZAMO Words',
      title_en: 'ZAMO Words',
      description_ar: 'لعبة جماعية لربط الكلمات والتخمين بنظام فريقين، تلميحات ذكية ومؤقت ونقاط حماسية.',
      description_en: 'Team-based word association and deduction game with clues, timers, and tactical scoring.',
      rules_ar: 'ينقسم اللاعبون إلى فريقين (السماوي والبنفسجي). قائد كل فريق يعطي تلميحاً من كلمة واحدة وعدد البطاقات المرتبطة بها، وعلى فريقه تخمينها قبل الفريق المنافس وتجنب البطاقة السوداء.',
      rules_en: 'Split into Sky and Violet teams. Each Spymaster gives a one-word clue plus a count. Operatives uncover their team cards while avoiding the Hazard card.',
      cover_image: '/src/assets/images/game_zamo_words_1797448379918.jpg',
      thumb_image: '/src/assets/images/game_zamo_words_1797448379918.jpg',
      price_sar: 0,
      min_players: 2,
      max_players: 12,
      round_duration_sec: 90,
      game_url: '/play/zamo-words',
      integration_type: 'native_builtin',
      integration_verified: 1,
      is_published: 1,
      is_archived: 0,
      is_free_default: 1,
      is_developed: 1,
      display_order: 1,
      play_count: 142,
      purchase_count: 0,
    },
    {
      id: 'odd-one-out',
      slug: 'odd-one-out',
      title_ar: 'مين المختلف',
      title_en: 'Odd One Out',
      description_ar: 'لعبة اجتماعية يحصل فيها اللاعبون على كلمات متقاربة، وعليكم اكتشاف اللاعب المختلف بذكاء.',
      description_en: 'Social deduction party game where players receive closely related words and must spot the odd one out.',
      rules_ar: 'يحصل جميع اللاعبين على نفس الكلمة السرية باستثناء لاعب واحد يحصل على كلمة قريبة ومختلفة. يكتب كل لاعب وصفاً مختصراً دون كشف الكلمة، ثم يصوت الجميع لاكتشاف المختلف.',
      rules_en: 'Everyone receives the same secret word except one player with a subtly different word. Give a subtle clue and vote out the odd one out.',
      cover_image: '/src/assets/images/game_odd_one_out_1797448381173.jpg',
      thumb_image: '/src/assets/images/game_odd_one_out_1797448381173.jpg',
      price_sar: 0,
      min_players: 3,
      max_players: 10,
      round_duration_sec: 75,
      game_url: '/play/odd-one-out',
      integration_type: 'native_builtin',
      integration_verified: 1,
      is_published: 1,
      is_archived: 0,
      is_free_default: 1,
      is_developed: 1,
      display_order: 2,
      play_count: 98,
      purchase_count: 18,
    },
    {
      id: 'draw-and-guess',
      slug: 'draw-and-guess',
      title_ar: 'ارسم وخمّن',
      title_en: 'Draw & Guess',
      description_ar: 'لاعب يرسم والبقية يخمنون في الوقت الحقيقي عبر لوحة رسم مشتركة ومؤقت ونقاط سرعة.',
      description_en: 'One player sketches live on a shared canvas while friends race to guess the secret word for speed points.',
      rules_ar: 'يتناوب اللاعبون على الرسم خلال وقت محدد. الرسام يوضح الكلمة السرية بالرسم فقط، ومن يخمن أولاً يحصل على نقاط أعلى.',
      rules_en: 'Take turns drawing the secret prompt on the shared real-time canvas. Faster correct guesses earn higher points for both drawer and guesser.',
      cover_image: '/src/assets/images/game_draw_guess_1797448379617.jpg',
      thumb_image: '/src/assets/images/game_draw_guess_1797448379617.jpg',
      price_sar: 0,
      min_players: 2,
      max_players: 10,
      round_duration_sec: 80,
      game_url: '/play/draw-and-guess',
      integration_type: 'native_builtin',
      integration_verified: 1,
      is_published: 1,
      is_archived: 0,
      is_free_default: 1,
      is_developed: 1,
      display_order: 3,
      play_count: 116,
      purchase_count: 24,
    },
    {
      id: 'quick-answer',
      slug: 'quick-answer',
      title_ar: 'جاوب بسرعة',
      title_en: 'Quick Answer',
      description_ar: 'تحدي أسئلة ثقافية وعامة سريع الإيقاع مع احتساب النقاط حسب الإجابة الصحيحة والسرعة.',
      description_en: 'Fast-paced cultural and general trivia battle awarding bonus points for split-second accuracy.',
      rules_ar: 'تُعرض الأسئلة للجميع في نفس اللحظة مع أربعة خيارات. الإجابة الصحيحة تمنح نقاطاً أساسية بالإضافة إلى مكافأة السرعة.',
      rules_en: 'Questions appear simultaneously for all players with four choices. Correct answers score base points plus a speed bonus.',
      cover_image: '/src/assets/images/game_quick_answer_1797448380854.jpg',
      thumb_image: '/src/assets/images/game_quick_answer_1797448380854.jpg',
      price_sar: 0,
      min_players: 2,
      max_players: 12,
      round_duration_sec: 20,
      game_url: '/play/quick-answer',
      integration_type: 'native_builtin',
      integration_verified: 1,
      is_published: 1,
      is_archived: 0,
      is_free_default: 1,
      is_developed: 1,
      display_order: 4,
      play_count: 164,
      purchase_count: 31,
    },
    {
      id: 'dont-say-it',
      slug: 'dont-say-it',
      title_ar: 'ممنوع تقولها',
      title_en: "Don't Say It",
      description_ar: 'يشرح اللاعب الكلمة لفريقه بسرعة وحماس دون استخدام أي من الكلمات المحظورة.',
      description_en: 'Explain the target word to your team under time pressure without slipping any forbidden words.',
      rules_ar: 'يشاهد الشارح الكلمة المطلوبة وأربع كلمات محظورة، بينما يراقبه الفريق المنافس بالصفارة. إذا خمن فريقك الكلمة قبل انتهاء الوقت تكسبون نقطة.',
      rules_en: 'The explainer describes the target word without using four forbidden terms while the opposing team watches the buzzer.',
      cover_image: '/src/assets/images/game_dont_say_it_1797448380054.jpg',
      thumb_image: '/src/assets/images/game_dont_say_it_1797448380054.jpg',
      price_sar: 0,
      min_players: 2,
      max_players: 12,
      round_duration_sec: 60,
      game_url: '/play/dont-say-it',
      integration_type: 'native_builtin',
      integration_verified: 1,
      is_published: 1,
      is_archived: 0,
      is_free_default: 1,
      is_developed: 1,
      display_order: 5,
      play_count: 74,
      purchase_count: 12,
    },
    {
      id: 'whos-the-liar',
      slug: 'whos-the-liar',
      title_ar: 'مين الكذاب',
      title_en: "Who's the Liar",
      description_ar: 'لعبة تخمين اجتماعية تعتمد على التمويه وكشف اللاعب الذي لا يعرف الكلمة السرية.',
      description_en: 'Social bluffing game where players must unmask the liar who does not know the secret word.',
      rules_ar: 'يعرف الجميع التصنيف والكلمة السرية ما عدا الكذاب الذي يعرف التصنيف فقط! بعد جولة التلميحات يصوت اللاعبون، وإذا انكشف الكذاب تبقى له فرصة أخيرة لتخمين الكلمة.',
      rules_en: 'All players know the category and secret word except the Liar who only sees the category. Bluff convincingly or catch the liar in the vote!',
      cover_image: 'svg:whos-the-liar',
      thumb_image: 'svg:whos-the-liar',
      price_sar: 0,
      min_players: 3,
      max_players: 10,
      round_duration_sec: 75,
      game_url: '/play/whos-the-liar',
      integration_type: 'native_builtin',
      integration_verified: 1,
      is_published: 1,
      is_archived: 0,
      is_free_default: 1,
      is_developed: 1,
      display_order: 6,
      play_count: 89,
      purchase_count: 19,
    },
  ];

  const insertGame = db.prepare(`
    INSERT INTO games (
      id, slug, title_ar, title_en, description_ar, description_en,
      rules_ar, rules_en, cover_image, thumb_image, price_sar,
      min_players, max_players, round_duration_sec, game_url,
      integration_type, integration_verified, is_published, is_archived,
      is_free_default, is_developed, display_order, play_count, purchase_count, created_at
    ) VALUES (
      @id, @slug, @title_ar, @title_en, @description_ar, @description_en,
      @rules_ar, @rules_en, @cover_image, @thumb_image, @price_sar,
      @min_players, @max_players, @round_duration_sec, @game_url,
      @integration_type, @integration_verified, @is_published, @is_archived,
      @is_free_default, @is_developed, @display_order, @play_count, @purchase_count, @created_at
    )
  `);

    for (const g of initialGames) {
      insertGame.run({ ...g, created_at: now });
    }
  }

  db.prepare(
    `INSERT OR IGNORE INTO games (
      id, slug, title_ar, title_en, description_ar, description_en,
      rules_ar, rules_en, cover_image, thumb_image, price_sar,
      min_players, max_players, round_duration_sec, game_url,
      integration_type, integration_verified, is_published, is_archived,
      is_free_default, is_developed, display_order, play_count, purchase_count, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    'top-10',
    'top-10',
    'توب 10',
    'Top 10',
    'خمّن أعلى 10 إجابات لأشهر الأسئلة! العب فردياً أو جماعياً بنظام فريقين (فاميلي فيود) مع تبديل المتسابقين و3 أخطاء وفرصة السرقة.',
    'Guess the Top 10 answers across 30+ survey topics! Play Solo or Team Battle (Family Feud) with rotating face-offs, 3 strikes, and steals.',
    'فردي: جاوب على أعلى 10 إجابات قبل 3 أخطاء. جماعي: يخرج لاعب مختلف من كل فريق في كل سؤال، ويتبادل الفريقان البداية. الإجابة رقم 1 تسيطر فوراً، والمراتب الأقل تفتح التحدي للخصم؛ وللفريق المسيطر 3 أخطاء قبل انتقال فرصة السرقة للفريق الثاني ليحصد الفائز جميع نقاط السؤال حسب الصعوبة.',
    'Solo: uncover Top 10 answers before 3 strikes. Teams: alternating starting teams & rotating face-off reps. Rank #1 wins control immediately; lower ranks let the opponent challenge. 3 strikes passes a Steal attempt to the other team for all accumulated points!',
    'svg:top-10',
    'svg:top-10',
    0,
    1,
    12,
    45,
    '/play/top-10',
    'native_builtin',
    1,
    0,
    0,
    1,
    1,
    7,
    0,
    0,
    now
  );

  db.prepare(
    `INSERT OR IGNORE INTO games (
      id, slug, title_ar, title_en, description_ar, description_en,
      rules_ar, rules_en, cover_image, thumb_image, price_sar,
      min_players, max_players, round_duration_sec, game_url,
      integration_type, integration_verified, is_published, is_archived,
      is_free_default, is_developed, display_order, play_count, purchase_count, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    'zamo-letters',
    'zamo-letters',
    'حروف ZAMO',
    'ZAMO Letters',
    'مسابقة الحروف السداسية بنظام الشاشتين والمقدّم — تحكّم كامل من جوال المقدّم وعرض تفاعلي فوري على الشاشة الكبيرة، مجانية بالكامل.',
    'Hexagonal Arabic letters quiz with Dual-Screen Presenter & TV Display — instant real-time sync in Host or Player mode, 100% free.',
    'لوحة سداسية من 28 حرفاً عربياً: الفريق السماوي يصل من اليمين إلى اليسار، والفريق البنفسجي يصل من الأعلى إلى الأسفل. يدير المقدّم الجولة عبر شاشته الخاصة (معاينة السؤال والإجابة قبل العرض، التحكم بالمؤقت، ومنح النقاط أو التراجع) بينما تعرض الشاشة الكبيرة اللوحة والأسئلة والمؤقت لحظياً.',
    '28-letter Arabic honeycomb board: Sky connects Left-to-Right and Violet connects Top-to-Bottom. The Host manages questions, timer, and scoring on the Presenter screen while the Display screen stays synchronized in real time.',
    'svg:zamo-letters',
    'svg:zamo-letters',
    0,
    1,
    20,
    30,
    '/play/zamo-letters',
    'native_builtin',
    1,
    1,
    0,
    1,
    1,
    0,
    0,
    0,
    now
  );

  db.prepare(
    `INSERT OR IGNORE INTO games (
      id, slug, title_ar, title_en, description_ar, description_en,
      rules_ar, rules_en, cover_image, thumb_image, price_sar,
      min_players, max_players, round_duration_sec, game_url,
      integration_type, integration_verified, is_published, is_archived,
      is_free_default, is_developed, display_order, play_count, purchase_count, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    'scrambled-word',
    'scrambled-word',
    'كلمة ملخبطة',
    'Scrambled Word',
    'تحدي ترتيب الحروف الملخبطة لكلمات عربية من 3 إلى 5 حروف تتدرج من السهل إلى الصعب — نمط جماعي للأسرع ونمط فردي/مقدّم بمؤقت فوق الكلمة، مجانية بالكامل.',
    'Arabic word unscrambling challenge (3–5 letters, easy to hard) — play Group Speed Race or Solo/Host mode with a timer above the word, 100% free.',
    'تظهر كلمة عربية من 3 إلى 5 حروف بأحرف ملخبطة تتدرج صعوبتها مع التقدم في الجولات. في النمط الجماعي يفوز أسرع لاعب يكتب الكلمة الصحيحة ويجمع نقاطاً أعلى، وأعلى مجموع نقاط في النهاية يفوز! في النمط الفردي/المقدّم تظهر الكلمة وفوقها مؤقت، ويستطيع المقدّم كشف الإجابة ومنح النقاط للفريق الذي أجاب.',
    'An Arabic word of 3–5 letters appears scrambled, progressing from easy (3 letters) to medium (4) to hard (5). In Group mode, the fastest correct player wins each round and the highest total score wins the match. In Solo/Host mode, a timer appears directly above the word and the Host can reveal the answer and award points to either team.',
    'svg:scrambled-word',
    'svg:scrambled-word',
    0,
    1,
    20,
    25,
    '/play/scrambled-word',
    'native_builtin',
    1,
    1,
    0,
    1,
    1,
    1,
    0,
    0,
    now
  );

  // One-time migration to make existing games free without resetting future owner pricing edits
  const freeMigrated = db
    .prepare("SELECT value FROM platform_settings WHERE key = 'all_games_free_migrated_v1'")
    .get() as { value: string } | undefined;
  if (!freeMigrated) {
    db.prepare('UPDATE games SET price_sar = 0, is_free_default = 1').run();
    insertSetting.run('all_games_free_migrated_v1', '1', now);
  }

  seedGameContentItems(db, now);
}

function seedGameContentItems(db: DatabaseSync, now: string): void {
  const seeds: Array<{ gameId: string; itemType: string; items: unknown[] }> = [
    { gameId: 'zamo-words', itemType: 'word', items: WORDS_BANK },
    { gameId: 'odd-one-out', itemType: 'pair', items: ODD_ONE_OUT_PAIRS },
    { gameId: 'draw-and-guess', itemType: 'draw_word', items: DRAW_WORDS },
    { gameId: 'quick-answer', itemType: 'trivia', items: TRIVIA_BANK },
    { gameId: 'dont-say-it', itemType: 'taboo', items: TABOO_CARDS },
    { gameId: 'whos-the-liar', itemType: 'liar_topic', items: LIAR_TOPICS },
    { gameId: 'top-10', itemType: 'top10', items: TOP_10_BANK },
    { gameId: 'zamo-letters', itemType: 'letters_q', items: ZAMO_LETTERS_BANK },
    { gameId: 'scrambled-word', itemType: 'scrambled_word', items: SCRAMBLED_WORDS_BANK },
  ];

  const checkGameStmt = db.prepare('SELECT 1 as ok FROM games WHERE id = ?');
  const countStmt = db.prepare('SELECT COUNT(*) as count FROM game_content_items WHERE game_id = ?');
  const insertStmt = db.prepare(
    `INSERT OR IGNORE INTO game_content_items (id, game_id, item_type, payload_json, is_active, created_at)
     VALUES (?, ?, ?, ?, 1, ?)`
  );

  for (const seed of seeds) {
    const gameRow = checkGameStmt.get(seed.gameId) as { ok: number } | undefined;
    if (!gameRow) continue;
    const countRow = countStmt.get(seed.gameId) as { count: number };
    if (countRow.count >= seed.items.length) continue;

    db.exec('BEGIN IMMEDIATE;');
    try {
      seed.items.forEach((item, idx) => {
        const customId =
          item && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'string'
            ? String((item as { id: string }).id)
            : `seed_${seed.gameId}_${idx + 1}`;
        insertStmt.run(
          customId,
          seed.gameId,
          seed.itemType,
          JSON.stringify(item),
          now
        );
      });
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
  }
}

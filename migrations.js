const crypto = require('node:crypto')

const FEATURE_REGISTRY = [
  ['online_queue', 'Online queue & shop QR', 'Accept online print orders with shop QR link', 'Customer'],
  ['walkin_tracking', 'Walk-in tracking', 'Record counter jobs and offline analytics', 'Operations'],
  ['coupons_tiers', 'Coupons & volume pricing', 'Configure bulk thresholds, duplex rates and coupons', 'Commerce'],
  ['analytics_reports', 'Profit & revenue reports', 'Download CSV reports and track margins', 'Analytics'],
  ['remote_management', 'Remote agent monitoring', 'Monitor agent heartbeats and allowlisted commands', 'Operations'],
  ['multi_device', 'Multi-agent routing', 'Route jobs across multiple Windows agents', 'Operations'],
  ['automation', 'Queue automation rules', 'Priority overrides and scheduled business hours', 'Operations'],
  ['team_staff', 'Shop employees', 'Additional staff access within one shop location', 'Team']
]

const INITIAL_PLANS = [
  {
    id: 'cyan',
    slug: 'cyan',
    legacyKey: 'Basic',
    displayOrder: 1,
    badge: 'Starter',
    name: { en: 'Cyan', hi: 'सियान', gu: 'સિયાન' },
    description: {
      en: 'For a single counter',
      hi: 'एक प्रिंटर वाली दुकान के लिए तय मासिक प्लान।',
      gu: 'એક પ્રિન્ટરવાળી દુકાન માટે નિશ્ચિત માસિક પ્લાન.'
    },
    highlights: {
      en: ['1 PC · 1 printer', 'Unlimited pages & orders', 'Zero print commission'],
      hi: ['1 विंडोज़ एजेंट', '1 सक्रिय प्रिंटर', 'असीमित पेज और ऑर्डर'],
      gu: ['1 વિન્ડોઝ એજન્ટ', '1 સક્રિય પ્રિન્ટર', 'અમર્યાદિત પેજ અને ઓર્ડર']
    },
    excluded: {
      en: ['Multi-agent routing', 'Shop employees'],
      hi: ['मल्टी-एजेंट रूटिंग', 'दुकान कर्मचारी'],
      gu: ['મલ્ટી-એજન્ટ રૂટિંગ', 'દુકાન કર્મચારી']
    },
    entitlements: {
      maxAgents: 1,
      maxPrinters: 1,
      maxEmployees: 1,
      unlimitedAgents: false,
      unlimitedPrinters: false,
      unlimitedEmployees: false,
      unlimitedPages: true,
      unlimitedOrders: true,
      features: ['online_queue', 'walkin_tracking', 'coupons_tiers', 'analytics_reports']
    },
    prices: [
      { cycle: 'monthly', amountPaise: 9900, visible: true },
      { cycle: 'yearly', amountPaise: 99000, visible: true },
      { cycle: 'lifetime', amountPaise: 198000, visible: true }
    ]
  },
  {
    id: 'magenta',
    slug: 'magenta',
    legacyKey: 'Plus',
    displayOrder: 2,
    badge: 'Popular',
    name: { en: 'Magenta', hi: 'मैजेंटा', gu: 'મજેન્ટા' },
    description: {
      en: 'For a shared shop with multiple counters',
      hi: 'एक साथ रंगीन और बीएंडडब्ल्यू प्रिंट कतार चलाएँ।',
      gu: 'એક સાથે કલર અને B&W પ્રિન્ટ કતાર ચલાવો.'
    },
    highlights: {
      en: ['2 PC · 4 printers', 'Unlimited pages & orders', 'Remote monitoring & reports'],
      hi: ['2 विंडोज़ एजेंट', '4 सक्रिय प्रिंटर', 'असीमित पेज और ऑर्डर'],
      gu: ['2 વિન્ડોઝ એજન્ટ', '4 સક્રિય પ્રિન્ટર', 'અમર્યાદિત પેજ અને ઓર્ડર']
    },
    excluded: {
      en: ['Unlimited shop devices'],
      hi: ['असीमित दुकान उपकरण'],
      gu: ['અમર્યાદિત દુકાન ઉપકરણો']
    },
    entitlements: {
      maxAgents: 2,
      maxPrinters: 4,
      maxEmployees: 5,
      unlimitedAgents: false,
      unlimitedPrinters: false,
      unlimitedEmployees: false,
      unlimitedPages: true,
      unlimitedOrders: true,
      features: FEATURE_REGISTRY.map(([k]) => k)
    },
    prices: [
      { cycle: 'monthly', amountPaise: 39900, visible: true },
      { cycle: 'yearly', amountPaise: 399000, visible: true },
      { cycle: 'lifetime', amountPaise: 798000, visible: true }
    ]
  },
  {
    id: 'yellow',
    slug: 'yellow',
    legacyKey: 'Yellow',
    displayOrder: 3,
    badge: 'Unlimited',
    name: { en: 'Yellow', hi: 'येलो', gu: 'યેલો' },
    description: {
      en: 'For high-volume printing at one location',
      hi: 'एक दुकान के लिए असीमित एजेंट, प्रिंटर, कर्मचारी और ऑर्डर।',
      gu: 'એક દુકાન માટે અમર્યાદિત એજન્ટ, પ્રિન્ટર, કર્મચારી અને ઓર્ડર.'
    },
    highlights: {
      en: ['Unlimited PCs, printers and employees', 'Unlimited pages & orders', 'No extra device fees'],
      hi: ['असीमित एजेंट और प्रिंटर', 'असीमित कर्मचारी', 'कोई अतिरिक्त डिवाइस शुल्क नहीं'],
      gu: ['અમર્યાદિત એજન્ટ અને પ્રિન્ટર', 'અમર્યાદિત કર્મચારી', 'વધારાનો ડિવાઇસ ચાર્જ નહીં']
    },
    excluded: { en: [], hi: [], gu: [] },
    entitlements: {
      maxAgents: 0,
      maxPrinters: 0,
      maxEmployees: 0,
      unlimitedAgents: true,
      unlimitedPrinters: true,
      unlimitedEmployees: true,
      unlimitedPages: true,
      unlimitedOrders: true,
      features: FEATURE_REGISTRY.map(([k]) => k)
    },
    prices: [
      { cycle: 'monthly', amountPaise: 99900, visible: true },
      { cycle: 'yearly', amountPaise: 999000, visible: true },
      { cycle: 'lifetime', amountPaise: 1998000, visible: true }
    ]
  },
  {
    id: 'daypass',
    slug: 'daypass',
    legacyKey: 'DayPass',
    displayOrder: 4,
    badge: '24h Pass',
    name: { en: 'Day Pass', hi: 'डे पास', gu: 'ડે પાસ' },
    description: {
      en: 'One-day pass with full features (device cap pending final decision).',
      hi: 'पूर्ण सुविधाओं वाला एक दिन का पास (डिवाइस सीमा विचाराधीन)।',
      gu: 'સંપૂર્ણ સુવિધાઓ સાથે એક દિવસનો પાસ (ડિવાઇસ મર્યાદા બાકી).'
    },
    highlights: {
      en: ['Full feature access', '24-hour validity', 'Zero partner commission'],
      hi: ['सभी सुविधाएँ', '24 घंटे वैधता', 'शून्य पार्टनर कमीशन'],
      gu: ['તમામ સુવિધાઓ', '24 કલાક માન્યતા', 'શૂન્ય પાર્ટનર કમિશન']
    },
    excluded: { en: [], hi: [], gu: [] },
    entitlements: {
      maxAgents: 1,
      maxPrinters: 2,
      maxEmployees: 2,
      unlimitedAgents: false,
      unlimitedPrinters: false,
      unlimitedEmployees: false,
      unlimitedPages: true,
      unlimitedOrders: true,
      deviceCapPending: true,
      features: FEATURE_REGISTRY.map(([k]) => k)
    },
    prices: [
      { cycle: 'day_pass', amountPaise: 2900, visible: true }
    ]
  }
]

const MIGRATIONS = [
  {
    version: 1,
    name: '001_sa_plan_catalog',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS plans (
          id TEXT PRIMARY KEY,
          slug TEXT UNIQUE NOT NULL,
          legacy_key TEXT,
          display_order INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'active',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS plan_versions (
          id TEXT PRIMARY KEY,
          plan_id TEXT NOT NULL,
          version_number INTEGER NOT NULL,
          status TEXT NOT NULL,
          badge TEXT NOT NULL DEFAULT '',
          name_json TEXT NOT NULL,
          description_json TEXT NOT NULL,
          highlights_json TEXT NOT NULL,
          excluded_json TEXT NOT NULL,
          trial_days INTEGER NOT NULL DEFAULT 30,
          grace_days INTEGER NOT NULL DEFAULT 3,
          effective_at INTEGER NOT NULL,
          published_at INTEGER,
          published_by TEXT,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          UNIQUE(plan_id, version_number)
        );
        CREATE TABLE IF NOT EXISTS plan_prices (
          id TEXT PRIMARY KEY,
          plan_version_id TEXT NOT NULL,
          cycle TEXT NOT NULL,
          amount_paise INTEGER NOT NULL,
          visible INTEGER NOT NULL DEFAULT 1,
          effective_at INTEGER NOT NULL,
          UNIQUE(plan_version_id, cycle)
        );
        CREATE TABLE IF NOT EXISTS feature_registry (
          key TEXT PRIMARY KEY,
          label TEXT NOT NULL,
          description TEXT NOT NULL,
          category TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS plan_entitlements (
          plan_version_id TEXT PRIMARY KEY,
          max_agents INTEGER NOT NULL DEFAULT 1,
          max_printers INTEGER NOT NULL DEFAULT 1,
          max_employees INTEGER NOT NULL DEFAULT 1,
          unlimited_agents INTEGER NOT NULL DEFAULT 0,
          unlimited_printers INTEGER NOT NULL DEFAULT 0,
          unlimited_employees INTEGER NOT NULL DEFAULT 0,
          unlimited_pages INTEGER NOT NULL DEFAULT 1,
          unlimited_orders INTEGER NOT NULL DEFAULT 1,
          device_cap_pending INTEGER NOT NULL DEFAULT 0,
          features_json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS addon_versions (
          id TEXT PRIMARY KEY,
          code TEXT NOT NULL,
          name TEXT NOT NULL,
          cycle TEXT NOT NULL,
          amount_paise INTEGER NOT NULL,
          exempt_plans_json TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'published',
          effective_at INTEGER NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS subscription_entitlement_snapshots (
          id TEXT PRIMARY KEY,
          shop_id TEXT NOT NULL,
          plan_id TEXT NOT NULL,
          plan_version_id TEXT NOT NULL,
          cycle TEXT NOT NULL,
          amount_paise INTEGER NOT NULL,
          extra_printers INTEGER NOT NULL DEFAULT 0,
          extra_agents INTEGER NOT NULL DEFAULT 0,
          entitlements_json TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'active',
          starts_at INTEGER NOT NULL,
          expires_at INTEGER NOT NULL,
          provider_ref TEXT,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS subscription_change_requests (
          id TEXT PRIMARY KEY,
          shop_id TEXT NOT NULL,
          action TEXT NOT NULL,
          target_plan_id TEXT,
          target_version_id TEXT,
          cycle TEXT,
          extra_printers INTEGER NOT NULL DEFAULT 0,
          extra_agents INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL,
          reason TEXT NOT NULL,
          impact_json TEXT NOT NULL,
          actor TEXT NOT NULL,
          actor_role TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          applied_at INTEGER
        );
        CREATE TABLE IF NOT EXISTS billing_quotes (
          id TEXT PRIMARY KEY,
          shop_id TEXT NOT NULL,
          plan_id TEXT NOT NULL,
          plan_version_id TEXT NOT NULL,
          cycle TEXT NOT NULL,
          extra_printers INTEGER NOT NULL DEFAULT 0,
          extra_agents INTEGER NOT NULL DEFAULT 0,
          amount_paise INTEGER NOT NULL,
          currency TEXT NOT NULL DEFAULT 'INR',
          status TEXT NOT NULL DEFAULT 'open',
          expires_at INTEGER NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS audit_events (
          id TEXT PRIMARY KEY,
          actor TEXT NOT NULL,
          actor_role TEXT NOT NULL,
          action TEXT NOT NULL,
          target_type TEXT NOT NULL,
          target_id TEXT NOT NULL,
          reason TEXT NOT NULL DEFAULT '',
          request_id TEXT NOT NULL,
          before_json TEXT,
          after_json TEXT,
          created_at INTEGER NOT NULL
        );
      `)
    }
  },
  {
    version: 2,
    name: '002_sa_ops_and_rbac',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS staff_members (
          id TEXT PRIMARY KEY,
          email TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL,
          role TEXT NOT NULL,
          permissions_json TEXT NOT NULL,
          access_hash TEXT NOT NULL,
          mfa_enabled INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'active',
          created_at INTEGER NOT NULL,
          revoked_at INTEGER
        );
        CREATE TABLE IF NOT EXISTS staff_sessions (
          id TEXT PRIMARY KEY,
          staff_id TEXT NOT NULL,
          role TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          reauth_at INTEGER NOT NULL DEFAULT 0,
          revoked_at INTEGER
        );
        CREATE TABLE IF NOT EXISTS ledger_entries (
          id TEXT PRIMARY KEY,
          kind TEXT NOT NULL,
          direction TEXT NOT NULL,
          shop_id TEXT,
          order_id TEXT,
          partner_id TEXT,
          amount_paise INTEGER NOT NULL,
          currency TEXT NOT NULL DEFAULT 'INR',
          source TEXT NOT NULL,
          external_ref TEXT,
          note TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL,
          UNIQUE(source, external_ref)
        );
        CREATE TABLE IF NOT EXISTS settlements (
          id TEXT PRIMARY KEY,
          shop_id TEXT,
          partner_id TEXT,
          amount_paise INTEGER NOT NULL,
          status TEXT NOT NULL,
          mode TEXT NOT NULL DEFAULT 'manual',
          hold_until INTEGER NOT NULL,
          approved_by TEXT,
          reason TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS refunds (
          id TEXT PRIMARY KEY,
          order_id TEXT UNIQUE NOT NULL,
          shop_id TEXT NOT NULL,
          amount_paise INTEGER NOT NULL,
          kind TEXT NOT NULL,
          reason TEXT NOT NULL,
          status TEXT NOT NULL,
          actor TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS commissions (
          id TEXT PRIMARY KEY,
          partner_id TEXT NOT NULL,
          shop_id TEXT NOT NULL,
          kind TEXT NOT NULL,
          rate_bps INTEGER NOT NULL DEFAULT 0,
          amount_paise INTEGER NOT NULL,
          hold_until INTEGER NOT NULL,
          status TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS support_tickets (
          id TEXT PRIMARY KEY,
          shop_id TEXT NOT NULL,
          order_id TEXT,
          category TEXT NOT NULL DEFAULT 'General',
          priority TEXT NOT NULL DEFAULT 'Normal',
          owner_staff TEXT,
          sla_at INTEGER,
          escalated INTEGER NOT NULL DEFAULT 0,
          notes_json TEXT NOT NULL DEFAULT '[]',
          status TEXT NOT NULL DEFAULT 'Open',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS device_commands (
          id TEXT PRIMARY KEY,
          shop_id TEXT NOT NULL,
          command TEXT NOT NULL,
          payload_json TEXT NOT NULL DEFAULT '{}',
          status TEXT NOT NULL,
          reason TEXT NOT NULL,
          actor TEXT NOT NULL,
          actor_role TEXT NOT NULL,
          ack_at INTEGER,
          result_text TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS webhook_events (
          event_id TEXT PRIMARY KEY,
          provider TEXT NOT NULL,
          event_type TEXT NOT NULL,
          payload_hash TEXT NOT NULL,
          status TEXT NOT NULL,
          processed_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS metrics_rollups (
          day_ist TEXT PRIMARY KEY,
          payload_json TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS platform_settings (
          id TEXT PRIMARY KEY,
          version_number INTEGER NOT NULL,
          status TEXT NOT NULL,
          data_json TEXT NOT NULL,
          reason TEXT NOT NULL DEFAULT '',
          published_by TEXT,
          published_at INTEGER,
          created_at INTEGER NOT NULL
        );
      `)
    }
  },
  {
    version: 3,
    name: '003_so_owner_dashboard',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS shop_memberships (
          id TEXT PRIMARY KEY,
          shop_id TEXT NOT NULL,
          email TEXT NOT NULL,
          name TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'employee',
          reports_view INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'active',
          created_at INTEGER NOT NULL,
          revoked_at INTEGER,
          UNIQUE(shop_id, email)
        );
        CREATE TABLE IF NOT EXISTS employee_invites (
          token_hash TEXT PRIMARY KEY,
          shop_id TEXT NOT NULL,
          email TEXT NOT NULL,
          name TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'employee',
          reports_view INTEGER NOT NULL DEFAULT 0,
          expires_at INTEGER NOT NULL,
          used_at INTEGER,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS shop_rate_versions (
          id TEXT PRIMARY KEY,
          shop_id TEXT NOT NULL,
          version INTEGER NOT NULL,
          rates_json TEXT NOT NULL,
          actor TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          UNIQUE(shop_id, version)
        );
        CREATE TABLE IF NOT EXISTS offline_events (
          id TEXT PRIMARY KEY,
          shop_id TEXT NOT NULL,
          event_id TEXT NOT NULL,
          device_id TEXT,
          printer_id TEXT,
          pages INTEGER NOT NULL,
          copies INTEGER NOT NULL DEFAULT 1,
          color INTEGER,
          confidence TEXT NOT NULL DEFAULT 'Estimated',
          proposed_paise INTEGER NOT NULL DEFAULT 0,
          paid_paise INTEGER,
          payment_method TEXT,
          status TEXT NOT NULL DEFAULT 'Detected',
          actor TEXT,
          marked_paid_at INTEGER,
          observed_at INTEGER NOT NULL,
          created_at INTEGER NOT NULL,
          UNIQUE(shop_id, event_id)
        );
        CREATE TABLE IF NOT EXISTS printer_test_events (
          id TEXT PRIMARY KEY,
          shop_id TEXT NOT NULL,
          printer_index INTEGER NOT NULL,
          printer_name TEXT NOT NULL,
          consent INTEGER NOT NULL,
          mode TEXT NOT NULL,
          status TEXT NOT NULL,
          message TEXT NOT NULL,
          actor TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS withdrawal_requests (
          id TEXT PRIMARY KEY,
          shop_id TEXT NOT NULL,
          amount_paise INTEGER NOT NULL,
          status TEXT NOT NULL,
          provider_ref TEXT,
          reason TEXT NOT NULL,
          actor TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
      `)
    }
  },
  {
    version: 4,
    name: '004_cw_guest_ordering',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS guest_sessions (
          id TEXT PRIMARY KEY,
          sid TEXT NOT NULL,
          display_name TEXT NOT NULL,
          mobile_unverified TEXT NOT NULL,
          consent_at INTEGER NOT NULL,
          forgotten_at INTEGER,
          expires_at INTEGER NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS upload_sessions (
          id TEXT PRIMARY KEY,
          sid TEXT NOT NULL,
          shop_id TEXT NOT NULL,
          asset_id TEXT,
          filename TEXT,
          mime TEXT,
          size_bytes INTEGER,
          sha256 TEXT,
          pages INTEGER,
          status TEXT NOT NULL,
          expires_at INTEGER NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS order_quotes (
          id TEXT PRIMARY KEY,
          sid TEXT NOT NULL,
          shop_id TEXT NOT NULL,
          rate_version INTEGER NOT NULL,
          payload_json TEXT NOT NULL,
          subtotal_paise INTEGER NOT NULL,
          fee_paise INTEGER NOT NULL,
          discount_paise INTEGER NOT NULL,
          amount_paise INTEGER NOT NULL,
          policy_version TEXT NOT NULL,
          status TEXT NOT NULL,
          expires_at INTEGER NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS payment_attempts (
          id TEXT PRIMARY KEY,
          order_id TEXT NOT NULL,
          idempotency_key TEXT UNIQUE NOT NULL,
          provider TEXT NOT NULL,
          amount_paise INTEGER NOT NULL,
          status TEXT NOT NULL,
          error_reason TEXT,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS order_issues (
          id TEXT PRIMARY KEY,
          order_id TEXT NOT NULL,
          shop_id TEXT NOT NULL,
          kind TEXT NOT NULL,
          description TEXT NOT NULL,
          status TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS policy_acceptances (
          id TEXT PRIMARY KEY,
          sid TEXT NOT NULL,
          order_id TEXT,
          policy_version TEXT NOT NULL,
          accepted_at INTEGER NOT NULL
        );
      `)
    }
  },
  {
    version: 5,
    name: '005_partner_program_wallet',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS partners (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          phone TEXT NOT NULL DEFAULT '',
          email TEXT UNIQUE NOT NULL,
          city TEXT NOT NULL,
          college TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'Pending',
          rejection_reason TEXT NOT NULL DEFAULT '',
          code TEXT UNIQUE,
          kyc_status TEXT NOT NULL DEFAULT 'Pending',
          payout_mode TEXT NOT NULL DEFAULT 'manual',
          access_hash TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS partner_applications (
          id TEXT PRIMARY KEY,
          partner_id TEXT NOT NULL,
          name TEXT NOT NULL,
          phone TEXT NOT NULL DEFAULT '',
          email TEXT NOT NULL,
          city TEXT NOT NULL,
          college TEXT NOT NULL DEFAULT '',
          terms_accepted INTEGER NOT NULL DEFAULT 1,
          status TEXT NOT NULL,
          reason TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS partner_kyc_refs (
          id TEXT PRIMARY KEY,
          partner_id TEXT NOT NULL,
          provider TEXT NOT NULL,
          ref_id TEXT NOT NULL,
          status TEXT NOT NULL,
          masked_pan TEXT NOT NULL DEFAULT '',
          verified_at INTEGER,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS referral_codes (
          code TEXT PRIMARY KEY,
          partner_id TEXT NOT NULL,
          active INTEGER NOT NULL DEFAULT 1,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS shop_referrals (
          shop_id TEXT PRIMARY KEY,
          partner_id TEXT NOT NULL,
          locked INTEGER NOT NULL DEFAULT 0,
          locked_at INTEGER,
          source TEXT NOT NULL DEFAULT 'registration',
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS commission_rule_versions (
          id TEXT PRIMARY KEY,
          version INTEGER NOT NULL,
          activation_cyan_paise INTEGER NOT NULL,
          activation_magenta_paise INTEGER NOT NULL,
          activation_yellow_paise INTEGER NOT NULL,
          tier1_bps INTEGER NOT NULL,
          tier2_bps INTEGER NOT NULL,
          tier2_min_shops INTEGER NOT NULL,
          hold_days INTEGER NOT NULL,
          min_withdraw_paise INTEGER NOT NULL,
          upgrade_bonus_paise INTEGER NOT NULL,
          effective_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS commission_events (
          id TEXT PRIMARY KEY,
          partner_id TEXT NOT NULL,
          shop_id TEXT NOT NULL,
          source_payment_id TEXT NOT NULL,
          event_type TEXT NOT NULL,
          rule_version INTEGER NOT NULL,
          tier_bps_snapshot INTEGER NOT NULL,
          amount_paise INTEGER NOT NULL,
          status TEXT NOT NULL,
          release_at INTEGER NOT NULL,
          created_at INTEGER NOT NULL,
          UNIQUE(source_payment_id, event_type)
        );
        CREATE TABLE IF NOT EXISTS wallet_entries (
          id TEXT PRIMARY KEY,
          partner_id TEXT NOT NULL,
          kind TEXT NOT NULL,
          direction TEXT NOT NULL,
          amount_paise INTEGER NOT NULL,
          commission_event_id TEXT,
          payout_request_id TEXT,
          note TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS payout_beneficiaries (
          id TEXT PRIMARY KEY,
          partner_id TEXT NOT NULL,
          kind TEXT NOT NULL,
          masked_account TEXT NOT NULL,
          provider_ref TEXT NOT NULL DEFAULT '',
          verified INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS payout_requests (
          id TEXT PRIMARY KEY,
          partner_id TEXT NOT NULL,
          beneficiary_id TEXT NOT NULL,
          amount_paise INTEGER NOT NULL,
          mode TEXT NOT NULL DEFAULT 'manual',
          status TEXT NOT NULL,
          reason TEXT NOT NULL DEFAULT '',
          approved_by TEXT,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS payout_attempts (
          id TEXT PRIMARY KEY,
          payout_request_id TEXT NOT NULL,
          idempotency_key TEXT UNIQUE NOT NULL,
          provider_ref TEXT,
          status TEXT NOT NULL,
          error_reason TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS partner_sessions (
          id TEXT PRIMARY KEY,
          partner_id TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          revoked_at INTEGER
        );
      `)
      const t = Date.now()
      db.prepare(`
        INSERT OR IGNORE INTO commission_rule_versions(
          id,version,activation_cyan_paise,activation_magenta_paise,activation_yellow_paise,
          tier1_bps,tier2_bps,tier2_min_shops,hold_days,min_withdraw_paise,upgrade_bonus_paise,effective_at
        ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
      `).run('rule_v1', 1, 5000, 20000, 40000, 1000, 1500, 11, 7, 50000, 20000, t)
    }
  },
  {
    version: 6,
    name: '006_auth_and_subscriptions',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS consent_records (
          id TEXT PRIMARY KEY,
          role TEXT NOT NULL,
          actor TEXT NOT NULL,
          shop_id TEXT,
          policy_version TEXT NOT NULL DEFAULT 'v1-2026-12-14',
          accepted INTEGER NOT NULL DEFAULT 1,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS subscription_addons (
          id TEXT PRIMARY KEY,
          shop_id TEXT NOT NULL,
          code TEXT NOT NULL,
          quantity INTEGER NOT NULL DEFAULT 1,
          apply_mode TEXT NOT NULL,
          status TEXT NOT NULL,
          amount_paise INTEGER NOT NULL DEFAULT 0,
          starts_at INTEGER NOT NULL,
          effective_at INTEGER NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS invoices (
          id TEXT PRIMARY KEY,
          shop_id TEXT NOT NULL,
          quote_id TEXT,
          plan_id TEXT NOT NULL,
          plan_version_id TEXT,
          cycle TEXT NOT NULL,
          amount_paise INTEGER NOT NULL,
          tax_note TEXT NOT NULL DEFAULT 'GST & gateway terms pending confirmation',
          status TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS payments (
          id TEXT PRIMARY KEY,
          shop_id TEXT NOT NULL,
          quote_id TEXT,
          provider TEXT NOT NULL,
          provider_payment_id TEXT UNIQUE,
          amount_paise INTEGER NOT NULL,
          currency TEXT NOT NULL DEFAULT 'INR',
          status TEXT NOT NULL,
          reason TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS subscription_events (
          id TEXT PRIMARY KEY,
          shop_id TEXT NOT NULL,
          event_type TEXT NOT NULL,
          idempotency_key TEXT UNIQUE NOT NULL,
          payload_json TEXT NOT NULL DEFAULT '{}',
          created_at INTEGER NOT NULL
        );
      `)
    }
  },
  {
    version: 7,
    name: '007_trd_jobs_agents_observability',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS print_attempts (
          id TEXT PRIMARY KEY,
          order_id TEXT NOT NULL,
          shop_id TEXT NOT NULL,
          group_index INTEGER NOT NULL DEFAULT 0,
          agent_device TEXT NOT NULL,
          fencing_token TEXT UNIQUE NOT NULL,
          stage TEXT NOT NULL,
          physical INTEGER NOT NULL DEFAULT 0,
          printer_index INTEGER NOT NULL DEFAULT 0,
          reason TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS heartbeats_latest (
          agent_id TEXT PRIMARY KEY,
          shop_id TEXT NOT NULL,
          version TEXT NOT NULL DEFAULT '0.4.0',
          kind TEXT NOT NULL DEFAULT 'Tray',
          paused INTEGER NOT NULL DEFAULT 0,
          physical INTEGER NOT NULL DEFAULT 0,
          last_seen INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_print_attempts_order ON print_attempts(order_id, group_index, created_at);
        CREATE INDEX IF NOT EXISTS idx_offline_events_shop_time ON offline_events(shop_id, observed_at);
        CREATE INDEX IF NOT EXISTS idx_device_commands_shop_status ON device_commands(shop_id, status, created_at);
        CREATE INDEX IF NOT EXISTS idx_payments_shop_status ON payments(shop_id, status, created_at);
        CREATE INDEX IF NOT EXISTS idx_invoices_shop ON invoices(shop_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_events(created_at);
        CREATE INDEX IF NOT EXISTS idx_commission_events_partner ON commission_events(partner_id, status, release_at);
      `)
    }
  },
  {
    version: 8,
    name: '008_payment_settlement_reconciliation',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS order_refunds (
          id TEXT PRIMARY KEY,
          order_id TEXT NOT NULL,
          shop_id TEXT NOT NULL,
          amount_paise INTEGER NOT NULL,
          fee_deduction_paise INTEGER NOT NULL DEFAULT 0,
          kind TEXT NOT NULL,
          provider_status TEXT NOT NULL,
          idempotency_key TEXT UNIQUE NOT NULL,
          reason TEXT NOT NULL,
          actor TEXT NOT NULL,
          actor_role TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS provider_reconciliations (
          id TEXT PRIMARY KEY,
          run_date_utc TEXT NOT NULL,
          source TEXT NOT NULL,
          captured_paise INTEGER NOT NULL DEFAULT 0,
          refunded_paise INTEGER NOT NULL DEFAULT 0,
          payout_paise INTEGER NOT NULL DEFAULT 0,
          discrepancy_paise INTEGER NOT NULL DEFAULT 0,
          discrepancies_json TEXT NOT NULL DEFAULT '[]',
          status TEXT NOT NULL,
          actor TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_order_refunds_order ON order_refunds(order_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_order_refunds_shop ON order_refunds(shop_id, created_at);
      `)
    }
  },
  {
    version: 9,
    name: '009_qr_designer_and_whatsapp',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS shop_qr_designs (
          shop_id TEXT PRIMARY KEY,
          template_key TEXT NOT NULL DEFAULT 'cmyk',
          custom_heading TEXT NOT NULL DEFAULT '',
          custom_subtitle TEXT NOT NULL DEFAULT 'Scan to print · Upload · Pay · Collect',
          cta_text TEXT NOT NULL DEFAULT 'Scan to Print',
          palette_json TEXT NOT NULL DEFAULT '{"bg":"#ffffff","accent":"#00bee8","accent2":"#ff4297","ink":"#12151b"}',
          layout_json TEXT NOT NULL DEFAULT '{"photoCropX":50,"photoCropY":50}',
          photo_data_url TEXT NOT NULL DEFAULT '',
          include_whatsapp INTEGER NOT NULL DEFAULT 0,
          version INTEGER NOT NULL DEFAULT 1,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS whatsapp_connections (
          shop_id TEXT PRIMARY KEY,
          waba_id TEXT NOT NULL DEFAULT '',
          phone_number_id TEXT UNIQUE,
          business_number TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'Disconnected',
          credential_ref TEXT NOT NULL DEFAULT '',
          last_verified_at INTEGER,
          error_reason TEXT NOT NULL DEFAULT '',
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS whatsapp_inbound_events (
          id TEXT PRIMARY KEY,
          provider_message_id TEXT UNIQUE NOT NULL,
          shop_id TEXT,
          upload_group_id TEXT,
          msg_type TEXT NOT NULL DEFAULT 'text',
          status TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS whatsapp_checkout_tokens (
          token_hash TEXT PRIMARY KEY,
          shop_id TEXT NOT NULL,
          upload_id TEXT,
          asset_ids_json TEXT NOT NULL,
          expires_at INTEGER NOT NULL,
          used_at INTEGER,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS whatsapp_outbound_audit (
          id TEXT PRIMARY KEY,
          shop_id TEXT NOT NULL,
          recipient_masked TEXT NOT NULL DEFAULT '',
          msg_type TEXT NOT NULL,
          status TEXT NOT NULL,
          error_reason TEXT NOT NULL DEFAULT '',
          cost_note TEXT NOT NULL DEFAULT 'Provider conversation fees per Meta tariff (not guaranteed free)',
          created_at INTEGER NOT NULL
        );
      `)
      try { db.exec('ALTER TABLE partners ADD COLUMN approved_at INTEGER') } catch {}
      try { db.exec('ALTER TABLE partners ADD COLUMN approved_by TEXT') } catch {}
    }
  }
]

function seedCatalog(db, nowFn = Date.now) {
  const t = nowFn()
  const insertFeature = db.prepare('INSERT OR IGNORE INTO feature_registry(key,label,description,category) VALUES(?,?,?,?)')
  for (const row of FEATURE_REGISTRY) insertFeature.run(...row)

  const count = db.prepare('SELECT COUNT(*) AS n FROM plans').get().n
  if (!count) {
    const insPlan = db.prepare('INSERT INTO plans(id,slug,legacy_key,display_order,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?)')
    const insVer = db.prepare('INSERT INTO plan_versions(id,plan_id,version_number,status,badge,name_json,description_json,highlights_json,excluded_json,trial_days,grace_days,effective_at,published_at,published_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    const insPrice = db.prepare('INSERT INTO plan_prices(id,plan_version_id,cycle,amount_paise,visible,effective_at) VALUES(?,?,?,?,?,?)')
    const insEnt = db.prepare('INSERT INTO plan_entitlements(plan_version_id,max_agents,max_printers,max_employees,unlimited_agents,unlimited_printers,unlimited_employees,unlimited_pages,unlimited_orders,device_cap_pending,features_json) VALUES(?,?,?,?,?,?,?,?,?,?,?)')

    for (const p of INITIAL_PLANS) {
      insPlan.run(p.id, p.slug, p.legacyKey, p.displayOrder, 'active', t, t)
      const vid = p.id + '_v1'
      insVer.run(
        vid, p.id, 1, 'published', p.badge,
        JSON.stringify(p.name), JSON.stringify(p.description),
        JSON.stringify(p.highlights), JSON.stringify(p.excluded),
        30, 3, t, t, 'system_seed', t, t
      )
      for (const pr of p.prices) {
        insPrice.run(vid + '_' + pr.cycle, vid, pr.cycle, pr.amountPaise, pr.visible ? 1 : 0, t)
      }
      const e = p.entitlements
      insEnt.run(
        vid, e.maxAgents, e.maxPrinters, e.maxEmployees,
        e.unlimitedAgents ? 1 : 0, e.unlimitedPrinters ? 1 : 0, e.unlimitedEmployees ? 1 : 0,
        e.unlimitedPages ? 1 : 0, e.unlimitedOrders ? 1 : 0, e.deviceCapPending ? 1 : 0,
        JSON.stringify(e.features)
      )
    }
  }

  const addonCount = db.prepare('SELECT COUNT(*) AS n FROM addon_versions').get().n
  if (!addonCount) {
    const insAddon = db.prepare('INSERT INTO addon_versions(id,code,name,cycle,amount_paise,exempt_plans_json,status,effective_at,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    insAddon.run('addon_extra_printer_v1', 'extra_printer', 'Extra active printer', 'monthly', 14900, JSON.stringify(['yellow']), 'published', t, t)
    insAddon.run('addon_extra_agent_v1', 'extra_agent', 'Extra Windows Agent', 'monthly', 9900, JSON.stringify(['yellow']), 'published', t, t)
  }

  const settingCount = db.prepare('SELECT COUNT(*) AS n FROM platform_settings').get().n
  if (!settingCount) {
    db.prepare('INSERT INTO platform_settings(id,version_number,status,data_json,reason,published_by,published_at,created_at) VALUES(?,?,?,?,?,?,?,?)').run(
      'settings_v1', 1, 'published',
      JSON.stringify({
        trialDays: 30,
        graceDays: 3,
        partnerHoldDays: 7,
        partnerMinWithdrawalPaise: 50000,
        partnerTier1RateBps: 1000,
        partnerTier2RateBps: 1500,
        partnerTier2Threshold: 11,
        gatewayBaselineNote: '2% + applicable GST (unverified estimate)',
        unpaidUploadExpiryMinutes: 30,
        noStartRefundMinutes: 15,
        supportContact: 'TBD (pending release gate)',
        legalEntity: 'TBD (pending release gate)'
      }),
      'Initial build handoff v0.1 baseline',
      'system_seed', t, t
    )
  }
}

function withTx(db, fn) {
  if (db.isTransaction) return fn()
  db.exec('BEGIN IMMEDIATE')
  try {
    const out = fn()
    db.exec('COMMIT')
    return out
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

function runMigrations(db, nowFn = Date.now) {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at INTEGER NOT NULL)')
  const applied = new Set(db.prepare('SELECT version FROM schema_migrations').all().map(r => r.version))
  for (const m of MIGRATIONS) {
    if (applied.has(m.version)) continue
    db.exec('BEGIN IMMEDIATE')
    try {
      m.up(db)
      db.prepare('INSERT INTO schema_migrations(version,name,applied_at) VALUES(?,?,?)').run(m.version, m.name, nowFn())
      db.exec('COMMIT')
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
  }
  seedCatalog(db, nowFn)
}

function recordAudit(db, entry) {
  const id = crypto.randomBytes(12).toString('hex')
  db.prepare(`
    INSERT INTO audit_events(id,actor,actor_role,action,target_type,target_id,reason,request_id,before_json,after_json,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    id,
    String(entry.actor || 'system'),
    String(entry.actorRole || 'system'),
    String(entry.action),
    String(entry.targetType || 'system'),
    String(entry.targetId || ''),
    String(entry.reason || '').slice(0, 500),
    String(entry.requestId || crypto.randomBytes(8).toString('hex')),
    entry.before !== undefined ? JSON.stringify(entry.before) : null,
    entry.after !== undefined ? JSON.stringify(entry.after) : null,
    entry.createdAt || Date.now()
  )
  return id
}

function recordConsent(db, entry) {
  const id = 'cns_' + crypto.randomBytes(10).toString('hex')
  db.prepare(`
    INSERT INTO consent_records(id,role,actor,shop_id,policy_version,accepted,created_at)
    VALUES(?,?,?,?,?,?,?)
  `).run(
    id,
    String(entry.role || 'guest'),
    String(entry.actor || 'anonymous'),
    entry.shopId || null,
    String(entry.policyVersion || 'v1-2026-12-14'),
    entry.accepted === false ? 0 : 1,
    entry.createdAt || Date.now()
  )
  return id
}

module.exports = { runMigrations, recordAudit, recordConsent, withTx, FEATURE_REGISTRY, INITIAL_PLANS }

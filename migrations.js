const crypto = require('node:crypto')

const FEATURE_REGISTRY = [
  ['online_queue', 'Online queue & shop QR', 'Accept online print orders with shop QR link', 'Customer'],
  ['walkin_tracking', 'Walk-in tracking', 'Record counter jobs and offline analytics', 'Operations'],
  ['coupons_tiers', 'Coupons & volume pricing', 'Configure bulk thresholds, duplex rates and coupons', 'Commerce'],
  ['analytics_reports', 'Profit & revenue reports', 'Download CSV reports and track margins', 'Analytics'],
  ['remote_management', 'Remote agent monitoring', 'Monitor agent heartbeats and allowlisted commands', 'Operations'],
  ['multi_device', 'Multi-agent routing', 'Route jobs across multiple Windows agents', 'Operations'],
  ['smart_multi_printer', 'Smart multi-printer allocation', 'Route compatible print groups automatically across printers', 'Operations'],
  ['push_notifications', 'Web push notifications', 'Notify dashboard on new paid jobs and printer faults', 'Operations'],
  ['automation', 'Queue automation rules', 'Priority overrides and scheduled business hours', 'Operations'],
  ['team_staff', 'Shop employees', 'Additional staff access within one shop location', 'Team'],
  ['whatsapp_ordering', 'Official WhatsApp chat-to-print', 'Direct WhatsApp ordering with monthly outgoing quota', 'WhatsApp'],
  ['whatsapp_analytics', 'WhatsApp analytics & rush controls', 'Per-channel analytics and exam rush queue controls', 'WhatsApp'],
  ['priority_support', 'Priority support routing', 'Dedicated priority queue for urgent print shop issues', 'Support']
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
      en: ['1 PC · 1 printer · 1 employee', 'Unlimited pages & orders', 'Dedicated /s/ link, QR poster & pickup queue', 'Basic offline tracking & reports'],
      hi: ['1 विंडोज़ एजेंट · 1 प्रिंटर · 1 कर्मचारी', 'असीमित पेज और ऑर्डर', 'दुकान QR पोस्टर और पिकअप कतार', 'बेसिक ऑफ़लाइन व लाभ रिपोर्ट'],
      gu: ['1 વિન્ડોઝ એજન્ટ · 1 પ્રિન્ટર · 1 કર્મચારી', 'અમર્યાદિત પેજ અને ઓર્ડર', 'દુકાન QR પોસ્ટર અને પિકઅપ કતાર', 'બેઝિક ઓફલાઇન અને નફાનો અહેવાલ']
    },
    excluded: {
      en: ['Smart multi-printer allocation & remote monitoring', 'Web push notifications', 'Official WhatsApp chat-to-print (0 msgs/mo)', 'Exam rush controls & priority support'],
      hi: ['स्मार्ट मल्टी-प्रिंटर आवंटन व रिमोट निगरानी', 'वेब पुश नोटिफ़िकेशन', 'आधिकारिक व्हाट्सएप ऑर्डरिंग (0 संदेश/माह)', 'प्राथमिकता सहायता'],
      gu: ['સ્માર્ટ મલ્ટી-પ્રિન્ટર રૂટિંગ અને રિમોટ મોનિટરિંગ', 'વેબ પુશ નોટિફિકેશન', 'અધિકૃત વોટ્સએપ ઓર્ડરિંગ (0 મેસેજ/માસ)', 'પ્રાથમિક સપોર્ટ']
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
      waMonthlyQuota: 0,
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
      en: ['2 PCs · 4 printers · 5 employees', 'Unlimited pages & orders', 'Smart multi-printer allocation & remote monitoring', 'Advanced analytics & web push notifications'],
      hi: ['2 एजेंट · 4 प्रिंटर · 5 कर्मचारी', 'असीमित पेज और ऑर्डर', 'स्मार्ट मल्टी-प्रिंटर और रिमोट निगरानी', 'उन्नत विश्लेषण व वेब पुश नोटिफ़िकेशन'],
      gu: ['2 એજન્ટ · 4 પ્રિન્ટર · 5 કર્મચારી', 'અમર્યાદિત પેજ અને ઓર્ડર', 'સ્માર્ટ મલ્ટી-પ્રિન્ટર અને રિમોટ મોનિટરિંગ', 'એડવાન્સ રિપોર્ટ અને વેબ પુશ નોટિફિકેશન']
    },
    excluded: {
      en: ['Unlimited shop devices & staff', 'Official WhatsApp chat-to-print (0 msgs/mo)', 'Exam rush controls & priority support'],
      hi: ['असीमित उपकरण व कर्मचारी', 'आधिकारिक व्हाट्सएप ऑर्डरिंग (0 संदेश/माह)', 'परीक्षा भीड़ नियंत्रण व प्राथमिकता सहायता'],
      gu: ['અમર્યાદિત ઉપકરણો અને કર્મચારીઓ', 'અધિકૃત વોટ્સએપ ઓર્ડરિંગ (0 મેસેજ/માસ)', 'પરીક્ષા ભીડ નિયંત્રણ અને પ્રાથમિક સપોર્ટ']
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
      waMonthlyQuota: 0,
      features: ['online_queue', 'walkin_tracking', 'coupons_tiers', 'analytics_reports', 'remote_management', 'multi_device', 'smart_multi_printer', 'push_notifications', 'automation', 'team_staff']
    },
    prices: [
      { cycle: 'monthly', amountPaise: 49900, visible: true },
      { cycle: 'yearly', amountPaise: 499000, visible: true },
      { cycle: 'lifetime', amountPaise: 998000, visible: true }
    ]
  },
  {
    id: 'yellow',
    slug: 'yellow',
    legacyKey: 'Yellow',
    displayOrder: 3,
    badge: 'WhatsApp 1,500',
    name: { en: 'Yellow', hi: 'येलो', gu: 'યેલો' },
    description: {
      en: 'High-volume print shop with official WhatsApp ordering',
      hi: 'एक दुकान के लिए असीमित एजेंट, प्रिंटर और 1,500 व्हाट्सएप संदेश।',
      gu: 'એક દુકાન માટે અમર્યાદિત એજન્ટ, પ્રિન્ટર અને 1,500 વોટ્સએપ મેસેજ.'
    },
    highlights: {
      en: ['Unlimited PCs, printers & employees', 'Official WhatsApp chat-to-print (1,500 outgoing msgs/mo)', 'No extra PC/printer fees at one location', 'Smart routing, analytics & push alerts'],
      hi: ['असीमित एजेंट, प्रिंटर और कर्मचारी', 'आधिकारिक व्हाट्सएप ऑर्डर (1,500 संदेश/माह)', 'कोई अतिरिक्त डिवाइस शुल्क नहीं', 'स्मार्ट रूटिंग, रिपोर्ट व पुश अलर्ट'],
      gu: ['અમર્યાદિત એજન્ટ, પ્રિન્ટર અને કર્મચારી', 'અધિકૃત વોટ્સએપ ઓર્ડર (1,500 મેસેજ/માસ)', 'વધારાનો ડિવાઇસ ચાર્જ નહીં', 'સ્માર્ટ રૂટિંગ, રિપોર્ટ અને પુશ એલર્ટ']
    },
    excluded: {
      en: ['6,000/mo WhatsApp allowance', 'Exam rush controls & priority support'],
      hi: ['6,000/माह व्हाट्सएप कोटा', 'परीक्षा भीड़ नियंत्रण व प्राथमिकता सहायता'],
      gu: ['6,000/માસ વોટ્સએપ ક્વોટા', 'પરીક્ષા ભીડ નિયંત્રણ અને પ્રાથમિક સપોર્ટ']
    },
    entitlements: {
      maxAgents: 0,
      maxPrinters: 0,
      maxEmployees: 0,
      unlimitedAgents: true,
      unlimitedPrinters: true,
      unlimitedEmployees: true,
      unlimitedPages: true,
      unlimitedOrders: true,
      waMonthlyQuota: 1500,
      features: ['online_queue', 'walkin_tracking', 'coupons_tiers', 'analytics_reports', 'remote_management', 'multi_device', 'smart_multi_printer', 'push_notifications', 'automation', 'team_staff', 'whatsapp_ordering']
    },
    prices: [
      { cycle: 'monthly', amountPaise: 119900, visible: true },
      { cycle: 'yearly', amountPaise: 1199000, visible: true },
      { cycle: 'lifetime', amountPaise: 2398000, visible: true }
    ]
  },
  {
    id: 'key',
    slug: 'key',
    legacyKey: 'Key',
    displayOrder: 4,
    badge: 'Flagship · 6,000 WA',
    name: { en: 'Key (Black)', hi: 'की (ब्लैक)', gu: 'કી (બ્લેક)' },
    description: {
      en: 'Campus rush flagship with 6,000 WhatsApp messages & priority controls',
      hi: '6,000 व्हाट्सएप संदेश, परीक्षा भीड़ नियंत्रण व प्राथमिकता सहायता।',
      gu: '6,000 વોટ્સએપ મેસેજ, પરીક્ષા ભીડ નિયંત્રણ અને પ્રાથમિક સપોર્ટ.'
    },
    highlights: {
      en: ['Unlimited PCs, printers & employees', 'Official WhatsApp chat-to-print (6,000 outgoing msgs/mo)', 'Advanced WhatsApp analytics & exam rush controls', 'Priority support routing'],
      hi: ['असीमित एजेंट, प्रिंटर और कर्मचारी', 'आधिकारिक व्हाट्सएप ऑर्डर (6,000 संदेश/माह)', 'व्हाट्सएप विश्लेषण व परीक्षा भीड़ नियंत्रण', 'प्राथमिकता सहायता रूटिंग'],
      gu: ['અમર્યાદિત એજન્ટ, પ્રિન્ટર અને કર્મચારી', 'અધિકૃત વોટ્સએપ ઓર્ડર (6,000 મેસેજ/માસ)', 'વોટ્સએપ એનાલિટિક્સ અને પરીક્ષા ભીડ નિયંત્રણ', 'પ્રાથમિક સપોર્ટ રૂટિંગ']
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
      waMonthlyQuota: 6000,
      features: FEATURE_REGISTRY.map(([k]) => k)
    },
    prices: [
      { cycle: 'monthly', amountPaise: 199900, visible: true },
      { cycle: 'yearly', amountPaise: 1999000, visible: true },
      { cycle: 'lifetime', amountPaise: 3998000, visible: true }
    ]
  },
  {
    id: 'daypass',
    slug: 'daypass',
    legacyKey: 'DayPass',
    displayOrder: 5,
    badge: '24h Pass',
    name: { en: 'Day Pass', hi: 'डे पास', gu: 'ડે પાસ' },
    description: {
      en: '24-hour full print & queue access (excludes recurring WhatsApp allowance & partner commission).',
      hi: '24 घंटे की पूर्ण प्रिंट और कतार सुविधा (आवर्ती व्हाट्सएप कोटा व पार्टनर कमीशन शामिल नहीं)।',
      gu: '24 કલાકની સંપૂર્ણ પ્રિન્ટ અને કતાર સુવિધા (વોટ્સએપ ક્વોટા અને પાર્ટનર કમિશન સામેલ નથી).'
    },
    highlights: {
      en: ['24-hour active window', 'Unlimited pages & orders', '1 PC · 2 printers (device cap pending)', 'Zero partner commission'],
      hi: ['24 घंटे वैधता', 'असीमित पेज और ऑर्डर', '1 PC · 2 प्रिंटर', 'शून्य पार्टनर कमीशन'],
      gu: ['24 કલાક માન્યતા', 'અમર્યાદિત પેજ અને ઓર્ડર', '1 PC · 2 પ્રિન્ટર', 'શૂન્ય પાર્ટનર કમિશન']
    },
    excluded: {
      en: ['Recurring WhatsApp outgoing quota (0 msgs)'],
      hi: ['आवर्ती व्हाट्सएप कोटा (0 संदेश)'],
      gu: ['વોટ્સએપ મેસેજ ક્વોટા (0 મેસેજ)']
    },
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
      waMonthlyQuota: 0,
      features: FEATURE_REGISTRY.map(([k]) => k).filter(k => !['whatsapp_ordering', 'whatsapp_analytics'].includes(k))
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
  },
  {
    version: 10,
    name: '010_v1_1_foundation_cmyk_kyc_wa_ledger',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS domain_events (
          seq INTEGER PRIMARY KEY AUTOINCREMENT,
          event_id TEXT UNIQUE NOT NULL,
          aggregate_type TEXT NOT NULL,
          aggregate_id TEXT NOT NULL,
          version INTEGER NOT NULL DEFAULT 1,
          event_type TEXT NOT NULL,
          shop_id TEXT,
          payload_json TEXT NOT NULL,
          occurred_at TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_domain_events_shop ON domain_events(shop_id, seq);

        CREATE TABLE IF NOT EXISTS otp_challenges (
          sid TEXT PRIMARY KEY,
          login_norm TEXT NOT NULL,
          code_hash TEXT NOT NULL,
          attempts INTEGER NOT NULL DEFAULT 0,
          expires_at INTEGER NOT NULL,
          cooldown_until INTEGER NOT NULL,
          created_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS merchant_kyc_profiles (
          shop_id TEXT PRIMARY KEY,
          entity_type TEXT NOT NULL DEFAULT 'proprietorship',
          legal_name TEXT NOT NULL DEFAULT '',
          contact_name TEXT NOT NULL DEFAULT '',
          pan_masked TEXT NOT NULL DEFAULT '',
          gstin_masked TEXT NOT NULL DEFAULT '',
          bank_masked TEXT NOT NULL DEFAULT '',
          ifsc_masked TEXT NOT NULL DEFAULT '',
          beneficiary_name TEXT NOT NULL DEFAULT '',
          provider_account_id TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'NotStarted',
          required_actions_json TEXT NOT NULL DEFAULT '[]',
          settlement_ready INTEGER NOT NULL DEFAULT 0,
          online_payments_ready INTEGER NOT NULL DEFAULT 0,
          last_checked_at INTEGER,
          revision INTEGER NOT NULL DEFAULT 1,
          updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS partner_ledger_entries (
          id TEXT PRIMARY KEY,
          partner_id TEXT NOT NULL,
          shop_id TEXT,
          commission_policy_version INTEGER NOT NULL DEFAULT 1,
          source_payment_id TEXT,
          entry_type TEXT NOT NULL,
          bucket TEXT NOT NULL,
          amount_paise INTEGER NOT NULL,
          release_at INTEGER,
          withdrawal_id TEXT,
          note TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL
        );
        CREATE UNIQUE INDEX IF NOT EXISTS idx_ple_source_uniq ON partner_ledger_entries(partner_id, source_payment_id, entry_type) WHERE source_payment_id IS NOT NULL;

        CREATE TABLE IF NOT EXISTS whatsapp_conversations (
          id TEXT PRIMARY KEY,
          shop_id TEXT NOT NULL,
          contact_hash TEXT NOT NULL,
          contact_masked TEXT NOT NULL DEFAULT '',
          state TEXT NOT NULL DEFAULT 'AwaitingMedia',
          pending_media_json TEXT NOT NULL DEFAULT '[]',
          parsed_settings_json TEXT NOT NULL DEFAULT '{}',
          quote_id TEXT,
          order_id TEXT,
          version INTEGER NOT NULL DEFAULT 1,
          expires_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          UNIQUE(shop_id, contact_hash)
        );

        CREATE TABLE IF NOT EXISTS whatsapp_monthly_quota (
          shop_id TEXT NOT NULL,
          month_key TEXT NOT NULL,
          plan_id TEXT NOT NULL,
          allowance_limit INTEGER NOT NULL DEFAULT 0,
          sent_count INTEGER NOT NULL DEFAULT 0,
          reserved_count INTEGER NOT NULL DEFAULT 0,
          failed_count INTEGER NOT NULL DEFAULT 0,
          billable_count INTEGER NOT NULL DEFAULT 0,
          free_count INTEGER NOT NULL DEFAULT 0,
          alert_80_sent INTEGER NOT NULL DEFAULT 0,
          alert_100_sent INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL,
          PRIMARY KEY(shop_id, month_key)
        );
      `)
      const addCol = sql => { try { db.exec(sql) } catch {} }
      addCol('ALTER TABLE plan_entitlements ADD COLUMN wa_monthly_quota INTEGER NOT NULL DEFAULT 0')
      addCol('ALTER TABLE subscription_entitlement_snapshots ADD COLUMN mandate_status TEXT NOT NULL DEFAULT \'none\'')
      addCol('ALTER TABLE subscription_entitlement_snapshots ADD COLUMN mandate_id TEXT')
      addCol('ALTER TABLE subscription_entitlement_snapshots ADD COLUMN next_charge_at INTEGER')
      addCol('ALTER TABLE subscription_entitlement_snapshots ADD COLUMN is_grandfathered INTEGER NOT NULL DEFAULT 0')
      addCol('ALTER TABLE subscription_entitlement_snapshots ADD COLUMN wa_monthly_quota INTEGER NOT NULL DEFAULT 0')
      addCol('ALTER TABLE order_quotes ADD COLUMN merchant_fee_paise INTEGER NOT NULL DEFAULT 0')
      addCol('ALTER TABLE order_quotes ADD COLUMN fee_policy_version TEXT NOT NULL DEFAULT \'v1.1-fee-4pct-pending\'')
      addCol('ALTER TABLE payment_attempts ADD COLUMN merchant_fee_paise INTEGER NOT NULL DEFAULT 0')
      addCol('ALTER TABLE payment_attempts ADD COLUMN merchant_payable_paise INTEGER NOT NULL DEFAULT 0')
      addCol('ALTER TABLE payment_attempts ADD COLUMN gateway_est_paise INTEGER NOT NULL DEFAULT 0')
      addCol('ALTER TABLE payment_attempts ADD COLUMN route_est_paise INTEGER NOT NULL DEFAULT 0')
      addCol('ALTER TABLE payment_attempts ADD COLUMN provider_payment_id TEXT')
      addCol('ALTER TABLE payment_attempts ADD COLUMN transfer_id TEXT')
      addCol('ALTER TABLE commission_rule_versions ADD COLUMN activation_key_paise INTEGER NOT NULL DEFAULT 0')
      addCol('ALTER TABLE commission_rule_versions ADD COLUMN online_fee_bps INTEGER NOT NULL DEFAULT 400')
      addCol('ALTER TABLE commission_rule_versions ADD COLUMN offline_fee_bps INTEGER NOT NULL DEFAULT 0')
      addCol('ALTER TABLE whatsapp_outbound_audit ADD COLUMN billable INTEGER NOT NULL DEFAULT 0')
      addCol('ALTER TABLE whatsapp_outbound_audit ADD COLUMN category TEXT NOT NULL DEFAULT \'service\'')
      addCol('ALTER TABLE whatsapp_outbound_audit ADD COLUMN month_key TEXT')

      const t = Date.now()
      const existingPlans = db.prepare('SELECT COUNT(*) AS n FROM plans').get().n
      if (existingPlans > 0) {
        // Grandfather existing pre-v1.1 active snapshots
        db.prepare("UPDATE subscription_entitlement_snapshots SET is_grandfathered=1 WHERE status='active'").run()
        // Move daypass display order to 5 so Key fits at position 4
        db.prepare("UPDATE plans SET display_order=5, updated_at=? WHERE id='daypass'").run(t)
        // Upgrade/insert published catalog to v1.1 4-plan CMYK while keeping historical v1 versions intact
        for (const row of FEATURE_REGISTRY) {
          db.prepare('INSERT OR IGNORE INTO feature_registry(key,label,description,category) VALUES(?,?,?,?)').run(...row)
        }
        const upsertPlan = db.prepare('INSERT OR IGNORE INTO plans(id,slug,legacy_key,display_order,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?)')
        const insVer = db.prepare('INSERT OR IGNORE INTO plan_versions(id,plan_id,version_number,status,badge,name_json,description_json,highlights_json,excluded_json,trial_days,grace_days,effective_at,published_at,published_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        const insPrice = db.prepare('INSERT OR IGNORE INTO plan_prices(id,plan_version_id,cycle,amount_paise,visible,effective_at) VALUES(?,?,?,?,?,?)')
        const insEnt = db.prepare('INSERT OR IGNORE INTO plan_entitlements(plan_version_id,max_agents,max_printers,max_employees,unlimited_agents,unlimited_printers,unlimited_employees,unlimited_pages,unlimited_orders,device_cap_pending,wa_monthly_quota,features_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
        for (const p of INITIAL_PLANS) {
          if (p.id === 'cyan' || p.id === 'daypass') {
            const pv = db.prepare("SELECT id FROM plan_versions WHERE plan_id=? ORDER BY version_number DESC LIMIT 1").get(p.id)
            if (pv) db.prepare('UPDATE plan_entitlements SET wa_monthly_quota=? WHERE plan_version_id=?').run(p.entitlements.waMonthlyQuota || 0, pv.id)
            continue
          }
          upsertPlan.run(p.id, p.slug, p.legacyKey, p.displayOrder, 'active', t, t)
          const hasV2 = db.prepare("SELECT version_number FROM plan_versions WHERE plan_id=? ORDER BY version_number DESC LIMIT 1").get(p.id)
          const nextNum = p.id === 'key' ? 1 : (hasV2 ? hasV2.version_number + 1 : 2)
          const vid = `${p.id}_v${nextNum}`
          insVer.run(vid, p.id, nextNum, 'published', p.badge, JSON.stringify(p.name), JSON.stringify(p.description), JSON.stringify(p.highlights), JSON.stringify(p.excluded), 30, 3, t, t, 'v1_1_migration', t, t)
          for (const pr of p.prices) insPrice.run(vid + '_' + pr.cycle, vid, pr.cycle, pr.amountPaise, pr.visible ? 1 : 0, t)
          const e = p.entitlements
          insEnt.run(vid, e.maxAgents, e.maxPrinters, e.maxEmployees, e.unlimitedAgents ? 1 : 0, e.unlimitedPrinters ? 1 : 0, e.unlimitedEmployees ? 1 : 0, e.unlimitedPages ? 1 : 0, e.unlimitedOrders ? 1 : 0, e.deviceCapPending ? 1 : 0, e.waMonthlyQuota || 0, JSON.stringify(e.features))
        }
        db.prepare("UPDATE addon_versions SET exempt_plans_json=? WHERE code IN ('extra_printer','extra_agent')").run(JSON.stringify(['yellow', 'key']))
      }
    }
  },
  {
    version: 11,
    name: '011_refresh_cyan_cmyk_highlights',
    up(db) {
      const cyanPlan = INITIAL_PLANS.find(p => p.id === 'cyan')
      if (!cyanPlan) return
      const t = Date.now()
      const pv = db.prepare("SELECT id FROM plan_versions WHERE plan_id='cyan' ORDER BY version_number DESC LIMIT 1").get()
      if (pv) {
        db.prepare('UPDATE plan_versions SET badge=?, description_json=?, highlights_json=?, excluded_json=?, updated_at=? WHERE id=?')
          .run(cyanPlan.badge, JSON.stringify(cyanPlan.description), JSON.stringify(cyanPlan.highlights), JSON.stringify(cyanPlan.excluded), t, pv.id)
      }
    }
  },
  {
    version: 12,
    name: '012_prd_v1_rev1_full',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS shop_accounts (
          shop_id TEXT PRIMARY KEY,
          email TEXT UNIQUE NOT NULL,
          owner_name TEXT NOT NULL DEFAULT '',
          owner_phone TEXT NOT NULL DEFAULT '',
          city TEXT NOT NULL DEFAULT '',
          state_name TEXT NOT NULL DEFAULT '',
          password_hash TEXT NOT NULL DEFAULT '',
          email_verified INTEGER NOT NULL DEFAULT 0,
          mobile_verified INTEGER NOT NULL DEFAULT 0,
          terms_version TEXT NOT NULL DEFAULT 'v2.0-2026-12-15',
          terms_accepted_at INTEGER NOT NULL,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS partner_shop_slabs (
          id TEXT PRIMARY KEY,
          partner_id TEXT NOT NULL,
          shop_id TEXT NOT NULL,
          ordinal_number INTEGER NOT NULL,
          slab_bps INTEGER NOT NULL,
          base_approved INTEGER NOT NULL DEFAULT 0,
          assigned_at INTEGER NOT NULL,
          UNIQUE(partner_id, shop_id),
          UNIQUE(partner_id, ordinal_number)
        );

        CREATE TABLE IF NOT EXISTS partner_service_tasks (
          id TEXT PRIMARY KEY,
          partner_id TEXT NOT NULL,
          shop_id TEXT NOT NULL,
          title TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          priority TEXT NOT NULL DEFAULT 'normal',
          status TEXT NOT NULL DEFAULT 'Assigned',
          resolution_note TEXT NOT NULL DEFAULT '',
          escalation_reason TEXT NOT NULL DEFAULT '',
          assigned_by TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          resolved_at INTEGER
        );
        CREATE INDEX IF NOT EXISTS idx_pst_partner_status ON partner_service_tasks(partner_id, status);

        CREATE TABLE IF NOT EXISTS partner_task_events (
          id TEXT PRIMARY KEY,
          task_id TEXT NOT NULL,
          actor TEXT NOT NULL,
          actor_role TEXT NOT NULL,
          from_status TEXT NOT NULL DEFAULT '',
          to_status TEXT NOT NULL,
          note TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS kyc_evidence_files (
          id TEXT PRIMARY KEY,
          owner_type TEXT NOT NULL,
          owner_id TEXT NOT NULL,
          doc_type TEXT NOT NULL,
          mime TEXT NOT NULL,
          size_bytes INTEGER NOT NULL,
          sha256 TEXT NOT NULL,
          vault_key TEXT NOT NULL,
          masked_summary TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS kyc_submissions (
          id TEXT PRIMARY KEY,
          owner_type TEXT NOT NULL,
          owner_id TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'Pending',
          id_type TEXT NOT NULL DEFAULT 'AadhaarConsent',
          id_last4 TEXT NOT NULL DEFAULT '',
          pan_masked TEXT NOT NULL DEFAULT '',
          bank_masked TEXT NOT NULL DEFAULT '',
          ifsc TEXT NOT NULL DEFAULT '',
          upi_masked TEXT NOT NULL DEFAULT '',
          legal_name TEXT NOT NULL DEFAULT '',
          business_name TEXT NOT NULL DEFAULT '',
          pan_file_id TEXT NOT NULL DEFAULT '',
          id_front_file_id TEXT NOT NULL DEFAULT '',
          id_back_file_id TEXT NOT NULL DEFAULT '',
          selfie_file_id TEXT NOT NULL DEFAULT '',
          consent_accepted INTEGER NOT NULL DEFAULT 0,
          mobile_verified INTEGER NOT NULL DEFAULT 0,
          email_verified INTEGER NOT NULL DEFAULT 0,
          rejection_reason TEXT NOT NULL DEFAULT '',
          internal_notes TEXT NOT NULL DEFAULT '',
          provider_status TEXT NOT NULL DEFAULT 'Pending',
          reviewer TEXT NOT NULL DEFAULT '',
          reviewed_at INTEGER,
          revision INTEGER NOT NULL DEFAULT 1,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          UNIQUE(owner_type, owner_id)
        );

        CREATE TABLE IF NOT EXISTS kyc_review_events (
          id TEXT PRIMARY KEY,
          submission_id TEXT NOT NULL,
          actor TEXT NOT NULL,
          actor_role TEXT NOT NULL,
          action TEXT NOT NULL,
          user_reason TEXT NOT NULL DEFAULT '',
          internal_note TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS agent_telemetry_events (
          event_id TEXT PRIMARY KEY,
          shop_id TEXT NOT NULL,
          pc_name TEXT NOT NULL DEFAULT '',
          source TEXT NOT NULL DEFAULT 'online',
          category TEXT NOT NULL DEFAULT 'job_completed',
          printer_name TEXT NOT NULL DEFAULT '',
          order_id TEXT NOT NULL DEFAULT '',
          pages INTEGER NOT NULL DEFAULT 0,
          physical_sheets INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT '',
          observed_at INTEGER NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_ate_shop_obs ON agent_telemetry_events(shop_id, observed_at);

        CREATE TABLE IF NOT EXISTS agent_counters (
          shop_id TEXT PRIMARY KEY,
          orders_received INTEGER NOT NULL DEFAULT 0,
          pending_jobs INTEGER NOT NULL DEFAULT 0,
          printing_jobs INTEGER NOT NULL DEFAULT 0,
          completed_jobs INTEGER NOT NULL DEFAULT 0,
          failed_jobs INTEGER NOT NULL DEFAULT 0,
          total_pages_printed INTEGER NOT NULL DEFAULT 0,
          physical_sheets_printed INTEGER NOT NULL DEFAULT 0,
          offline_observed_pages INTEGER NOT NULL DEFAULT 0,
          last_sync_at INTEGER,
          updated_at INTEGER NOT NULL
        );
      `)
      const addCol = sql => { try { db.exec(sql) } catch {} }
      addCol('ALTER TABLE commission_rule_versions ADD COLUMN yearly_cyan_paise INTEGER NOT NULL DEFAULT 50000')
      addCol('ALTER TABLE commission_rule_versions ADD COLUMN yearly_magenta_paise INTEGER NOT NULL DEFAULT 200000')
      addCol('ALTER TABLE commission_rule_versions ADD COLUMN yearly_yellow_paise INTEGER NOT NULL DEFAULT 400000')
      addCol('ALTER TABLE commission_rule_versions ADD COLUMN yearly_key_paise INTEGER NOT NULL DEFAULT 900000')
      addCol('ALTER TABLE commission_rule_versions ADD COLUMN pct_base_approved INTEGER NOT NULL DEFAULT 0')
      addCol('ALTER TABLE shop_referrals ADD COLUMN ordinal_number INTEGER')
      addCol('ALTER TABLE shop_referrals ADD COLUMN slab_bps INTEGER')
      addCol('ALTER TABLE shop_referrals ADD COLUMN reconciled_at INTEGER')
      addCol('ALTER TABLE withdrawal_requests ADD COLUMN gross_paise INTEGER NOT NULL DEFAULT 0')
      addCol('ALTER TABLE withdrawal_requests ADD COLUMN fee_paise INTEGER NOT NULL DEFAULT 0')
      addCol('ALTER TABLE withdrawal_requests ADD COLUMN tax_paise INTEGER NOT NULL DEFAULT 0')
      addCol('ALTER TABLE withdrawal_requests ADD COLUMN net_paise INTEGER NOT NULL DEFAULT 0')
      addCol('ALTER TABLE withdrawal_requests ADD COLUMN settled_at INTEGER')
      addCol('ALTER TABLE payout_requests ADD COLUMN gross_paise INTEGER NOT NULL DEFAULT 0')
      addCol('ALTER TABLE payout_requests ADD COLUMN fee_paise INTEGER NOT NULL DEFAULT 0')
      addCol('ALTER TABLE payout_requests ADD COLUMN tax_paise INTEGER NOT NULL DEFAULT 0')
      addCol('ALTER TABLE payout_requests ADD COLUMN net_paise INTEGER NOT NULL DEFAULT 0')
      addCol('ALTER TABLE payout_requests ADD COLUMN settled_at INTEGER')
      addCol('ALTER TABLE partner_kyc_refs ADD COLUMN submission_id TEXT')

      db.prepare(`
        UPDATE commission_rule_versions
        SET activation_key_paise=90000,
            yearly_cyan_paise=50000,
            yearly_magenta_paise=200000,
            yearly_yellow_paise=400000,
            yearly_key_paise=900000
        WHERE version=1
      `).run()
    }
  },
  {
    version: 13,
    name: '013_prd_v3_settings_layout_telemetry_notifications',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS shop_settings (
          shop_id TEXT PRIMARY KEY,
          version INTEGER NOT NULL DEFAULT 1,
          automation_mode TEXT NOT NULL DEFAULT 'AUTO',
          accepting_orders INTEGER NOT NULL DEFAULT 1,
          hours_json TEXT NOT NULL DEFAULT '',
          print_defaults_json TEXT NOT NULL DEFAULT '{}',
          notification_prefs_json TEXT NOT NULL DEFAULT '{}',
          updated_by TEXT NOT NULL DEFAULT '',
          updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS printer_settings (
          id TEXT PRIMARY KEY,
          shop_id TEXT NOT NULL,
          printer_index INTEGER NOT NULL,
          display_name TEXT NOT NULL DEFAULT '',
          enabled INTEGER NOT NULL DEFAULT 1,
          role TEXT NOT NULL DEFAULT 'Both',
          allow_color INTEGER NOT NULL DEFAULT 1,
          allow_duplex INTEGER NOT NULL DEFAULT 0,
          paper_sizes_json TEXT NOT NULL DEFAULT '["A4"]',
          default_paper TEXT NOT NULL DEFAULT 'A4',
          allowed_nup_json TEXT NOT NULL DEFAULT '[1,2,4,8]',
          setup_seconds INTEGER NOT NULL DEFAULT 5,
          post_job_delay_seconds INTEGER NOT NULL DEFAULT 10,
          bw_sides_per_min INTEGER NOT NULL DEFAULT 12,
          color_sides_per_min INTEGER NOT NULL DEFAULT 6,
          capabilities_json TEXT NOT NULL DEFAULT '{}',
          next_eligible_at INTEGER NOT NULL DEFAULT 0,
          version INTEGER NOT NULL DEFAULT 1,
          updated_at INTEGER NOT NULL,
          UNIQUE(shop_id, printer_index)
        );
        CREATE INDEX IF NOT EXISTS idx_prn_shop_idx ON printer_settings(shop_id, printer_index);

        CREATE TABLE IF NOT EXISTS shop_notifications (
          event_id TEXT PRIMARY KEY,
          shop_id TEXT NOT NULL,
          seq INTEGER NOT NULL,
          type TEXT NOT NULL,
          aggregate_id TEXT NOT NULL DEFAULT '',
          payload_json TEXT NOT NULL DEFAULT '{}',
          read_at INTEGER,
          read_by TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_sn_shop_seq ON shop_notifications(shop_id, seq);

        CREATE TABLE IF NOT EXISTS push_subscriptions (
          id TEXT PRIMARY KEY,
          shop_id TEXT NOT NULL,
          actor TEXT NOT NULL,
          endpoint TEXT NOT NULL,
          keys_json TEXT NOT NULL DEFAULT '{}',
          user_agent TEXT NOT NULL DEFAULT '',
          active INTEGER NOT NULL DEFAULT 1,
          created_at INTEGER NOT NULL,
          revoked_at INTEGER
        );
        CREATE INDEX IF NOT EXISTS idx_psub_shop_act ON push_subscriptions(shop_id, active);
      `)
      const addCol = sql => { try { db.exec(sql) } catch {} }
      addCol("ALTER TABLE agent_telemetry_events ADD COLUMN source_epoch TEXT NOT NULL DEFAULT ''")
      addCol("ALTER TABLE agent_telemetry_events ADD COLUMN confidence TEXT NOT NULL DEFAULT 'ESTIMATED'")
      addCol('ALTER TABLE agent_telemetry_events ADD COLUMN revision INTEGER NOT NULL DEFAULT 1')
      addCol("ALTER TABLE agent_telemetry_events ADD COLUMN channel TEXT NOT NULL DEFAULT 'ONLINE_INKORA'")
      addCol('ALTER TABLE agent_telemetry_events ADD COLUMN bw_sides INTEGER NOT NULL DEFAULT 0')
      addCol('ALTER TABLE agent_telemetry_events ADD COLUMN color_sides INTEGER NOT NULL DEFAULT 0')
    }
  },
  {
    version: 14,
    name: 'v33_smartmark_catalog_stock_reservations_map',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS shop_display_sequences (
          shop_id TEXT PRIMARY KEY,
          next_number INTEGER NOT NULL DEFAULT 1 CHECK(next_number>=1),
          updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS order_bundles (
          bundle_id TEXT PRIMARY KEY,
          shop_id TEXT NOT NULL,
          order_id TEXT NOT NULL,
          group_index INTEGER NOT NULL,
          group_ref TEXT NOT NULL,
          attempt_no INTEGER NOT NULL DEFAULT 1,
          printer_index INTEGER,
          expected_sides INTEGER NOT NULL DEFAULT 0,
          expected_sheets INTEGER NOT NULL DEFAULT 0,
          observed_sides INTEGER,
          observed_sheets INTEGER,
          mark_status TEXT NOT NULL DEFAULT 'SKIPPED_CLEAN',
          mark_reason TEXT NOT NULL DEFAULT '',
          sort_status TEXT NOT NULL DEFAULT 'AWAITING_SORT',
          bin_id TEXT NOT NULL DEFAULT '',
          version INTEGER NOT NULL DEFAULT 1,
          confirmed_by TEXT NOT NULL DEFAULT '',
          confirmed_at INTEGER,
          created_at INTEGER NOT NULL,
          UNIQUE(shop_id, group_ref)
        );
        CREATE INDEX IF NOT EXISTS idx_ob_order ON order_bundles(shop_id, order_id, group_index);

        CREATE TABLE IF NOT EXISTS shop_sorting_settings (
          shop_id TEXT PRIMARY KEY,
          smartmark_enabled INTEGER NOT NULL DEFAULT 1,
          smartmark_style_version INTEGER NOT NULL DEFAULT 1,
          sort_confirm_required INTEGER NOT NULL DEFAULT 0,
          bins_json TEXT NOT NULL DEFAULT '[]',
          updated_at INTEGER NOT NULL,
          version INTEGER NOT NULL DEFAULT 1
        );

        CREATE TABLE IF NOT EXISTS shop_merchandise_config (
          shop_id TEXT PRIMARY KEY,
          suggestions_enabled INTEGER NOT NULL DEFAULT 1,
          catalog_revision INTEGER NOT NULL DEFAULT 1,
          updated_by TEXT NOT NULL DEFAULT '',
          updated_at INTEGER NOT NULL,
          version INTEGER NOT NULL DEFAULT 1
        );

        CREATE TABLE IF NOT EXISTS shop_products (
          id TEXT PRIMARY KEY,
          shop_id TEXT NOT NULL,
          sku TEXT NOT NULL DEFAULT '',
          name TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          category TEXT NOT NULL DEFAULT 'other',
          unit_label TEXT NOT NULL DEFAULT 'per piece',
          image_asset_id TEXT NOT NULL DEFAULT '',
          price_paise INTEGER NOT NULL CHECK(price_paise>=1),
          cost_paise INTEGER,
          status TEXT NOT NULL DEFAULT 'Draft',
          suggestion_enabled INTEGER NOT NULL DEFAULT 1,
          display_rank INTEGER NOT NULL DEFAULT 0,
          product_revision INTEGER NOT NULL DEFAULT 1,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          archived_at INTEGER
        );
        CREATE INDEX IF NOT EXISTS idx_sp_shop_status ON shop_products(shop_id, status, display_rank);

        CREATE TABLE IF NOT EXISTS shop_product_stock (
          shop_id TEXT NOT NULL,
          product_id TEXT PRIMARY KEY,
          on_hand INTEGER NOT NULL DEFAULT 0 CHECK(on_hand>=0),
          reserved INTEGER NOT NULL DEFAULT 0 CHECK(reserved>=0),
          allocated INTEGER NOT NULL DEFAULT 0 CHECK(allocated>=0),
          version INTEGER NOT NULL DEFAULT 1,
          updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS stock_movements (
          id TEXT PRIMARY KEY,
          shop_id TEXT NOT NULL,
          product_id TEXT NOT NULL,
          kind TEXT NOT NULL,
          delta_on_hand INTEGER NOT NULL DEFAULT 0,
          delta_reserved INTEGER NOT NULL DEFAULT 0,
          delta_allocated INTEGER NOT NULL DEFAULT 0,
          ref_type TEXT NOT NULL DEFAULT '',
          ref_id TEXT NOT NULL DEFAULT '',
          actor TEXT NOT NULL DEFAULT '',
          reason TEXT NOT NULL DEFAULT '',
          idempotency_key TEXT NOT NULL UNIQUE,
          prior_version INTEGER NOT NULL DEFAULT 1,
          new_version INTEGER NOT NULL DEFAULT 1,
          created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_sm_shop_prod ON stock_movements(shop_id, product_id, created_at);

        CREATE TABLE IF NOT EXISTS merchandise_reservations (
          id TEXT PRIMARY KEY,
          shop_id TEXT NOT NULL,
          order_id TEXT,
          checkout_attempt_id TEXT NOT NULL,
          product_id TEXT NOT NULL,
          quantity INTEGER NOT NULL CHECK(quantity>0),
          state TEXT NOT NULL DEFAULT 'HELD',
          expires_at INTEGER NOT NULL,
          fencing_version INTEGER NOT NULL DEFAULT 1,
          created_at INTEGER NOT NULL,
          released_at INTEGER,
          converted_at INTEGER,
          UNIQUE(checkout_attempt_id, product_id)
        );
        CREATE INDEX IF NOT EXISTS idx_mr_exp ON merchandise_reservations(state, expires_at);

        CREATE TABLE IF NOT EXISTS order_merchandise_lines (
          id TEXT PRIMARY KEY,
          shop_id TEXT NOT NULL,
          order_id TEXT NOT NULL,
          product_id TEXT NOT NULL,
          sku_snapshot TEXT NOT NULL DEFAULT '',
          name_snapshot TEXT NOT NULL,
          unit_snapshot TEXT NOT NULL DEFAULT '',
          unit_price_paise INTEGER NOT NULL,
          quantity INTEGER NOT NULL CHECK(quantity>0),
          line_total_paise INTEGER NOT NULL,
          allocated_qty INTEGER NOT NULL DEFAULT 0,
          packed_qty INTEGER NOT NULL DEFAULT 0,
          collected_qty INTEGER NOT NULL DEFAULT 0,
          refunded_qty INTEGER NOT NULL DEFAULT 0,
          refunded_paise INTEGER NOT NULL DEFAULT 0,
          fulfillment_state TEXT NOT NULL DEFAULT 'PENDING_PACK',
          shortage_reason TEXT NOT NULL DEFAULT '',
          version INTEGER NOT NULL DEFAULT 1,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_oml_order ON order_merchandise_lines(shop_id, order_id);

        CREATE TABLE IF NOT EXISTS order_charge_lines (
          id TEXT PRIMARY KEY,
          order_id TEXT NOT NULL,
          kind TEXT NOT NULL,
          label TEXT NOT NULL,
          amount_paise INTEGER NOT NULL,
          refunded_paise INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS product_media (
          id TEXT PRIMARY KEY,
          shop_id TEXT NOT NULL,
          storage_key TEXT NOT NULL,
          mime TEXT NOT NULL,
          width INTEGER NOT NULL DEFAULT 0,
          height INTEGER NOT NULL DEFAULT 0,
          size_bytes INTEGER NOT NULL DEFAULT 0,
          sha256 TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'ACTIVE',
          created_at INTEGER NOT NULL,
          deleted_at INTEGER
        );
      `)
    }
  },
  {
    version:15,
    name:'pilot_upload_groups_and_reservations',
    up(db) {
      db.exec(`
        ALTER TABLE upload_sessions ADD COLUMN print_group TEXT NOT NULL DEFAULT 'default';
        CREATE INDEX IF NOT EXISTS idx_pending_uploads ON upload_sessions(expires_at,shop_id,sid,print_group) WHERE status='Initiated';
        CREATE INDEX IF NOT EXISTS idx_attempt_mode ON print_attempts(shop_id,order_id,physical) WHERE stage='completed';
      `)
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
    const insEnt = db.prepare('INSERT INTO plan_entitlements(plan_version_id,max_agents,max_printers,max_employees,unlimited_agents,unlimited_printers,unlimited_employees,unlimited_pages,unlimited_orders,device_cap_pending,wa_monthly_quota,features_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')

    for (const p of require('./ops/plan-catalog.cjs').publishedCatalog.plans) {
      insPlan.run(p.id, p.slug, p.legacyKey, p.displayOrder, 'active', t, t)
      const vid = p.id + '_v1'
      insVer.run(
        vid, p.id, 1, 'published', p.badge,
        JSON.stringify(p.name), JSON.stringify(p.description),
        JSON.stringify(p.highlights), JSON.stringify(p.excluded),
        30, 3, t, t, 'system_seed_A1', t, t
      )
      for (const pr of p.prices) {
        insPrice.run(vid + '_' + pr.cycle, vid, pr.cycle, pr.amountPaise, pr.visible ? 1 : 0, t)
      }
      const e = p.entitlements
      insEnt.run(
        vid, e.maxAgents, e.maxPrinters, e.maxEmployees,
        e.unlimitedAgents ? 1 : 0, e.unlimitedPrinters ? 1 : 0, e.unlimitedEmployees ? 1 : 0,
        e.unlimitedPages ? 1 : 0, e.unlimitedOrders ? 1 : 0, e.deviceCapPending ? 1 : 0,
        e.waMonthlyQuota || 0,
        JSON.stringify(e.features)
      )
    }
  }

  const addonCount = db.prepare('SELECT COUNT(*) AS n FROM addon_versions').get().n
  if (!addonCount) {
    const insAddon = db.prepare('INSERT INTO addon_versions(id,code,name,cycle,amount_paise,exempt_plans_json,status,effective_at,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    insAddon.run('addon_extra_printer_v1', 'extra_printer', 'Extra active printer', 'monthly', 14900, JSON.stringify(['yellow', 'key']), 'published', t, t)
    insAddon.run('addon_extra_agent_v1', 'extra_agent', 'Extra Windows Agent', 'monthly', 9900, JSON.stringify(['yellow', 'key']), 'published', t, t)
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
    String(entry.policyVersion || 'v2.0-2026-12-15'),
    entry.accepted === false ? 0 : 1,
    entry.createdAt || Date.now()
  )
  return id
}

function emitEvent(db, ev) {
  if (!db) return null
  const t = ev.createdAt || Date.now()
  const eventId = ev.eventId || ('evt_' + crypto.randomBytes(10).toString('hex'))
  db.prepare(`
    INSERT OR IGNORE INTO domain_events(event_id,aggregate_type,aggregate_id,version,event_type,shop_id,payload_json,occurred_at,created_at)
    VALUES(?,?,?,?,?,?,?,?,?)
  `).run(
    eventId,
    String(ev.aggregateType || 'system'),
    String(ev.aggregateId || ''),
    Number(ev.version || 1),
    String(ev.eventType || 'system.event'),
    ev.shopId || null,
    JSON.stringify(ev.payload || {}),
    new Date(t).toISOString(),
    t
  )
  return eventId
}

function listDomainEvents(db, { shopId = null, since = 0, limit = 50 } = {}) {
  const safeSince = Math.max(0, Number(since) || 0)
  const safeLimit = Math.max(1, Math.min(200, Number(limit) || 50))
  const rows = shopId
    ? db.prepare('SELECT * FROM domain_events WHERE shop_id=? AND seq>? ORDER BY seq ASC LIMIT ?').all(shopId, safeSince, safeLimit)
    : db.prepare('SELECT * FROM domain_events WHERE seq>? ORDER BY seq ASC LIMIT ?').all(safeSince, safeLimit)
  return rows.map(r => ({
    seq: r.seq,
    eventId: r.event_id,
    aggregateType: r.aggregate_type,
    aggregateId: r.aggregate_id,
    version: r.version,
    type: r.event_type,
    shopId: r.shop_id,
    payload: (() => { try { return JSON.parse(r.payload_json) } catch { return {} } })(),
    occurredAt: r.occurred_at
  }))
}

module.exports = { runMigrations, recordAudit, recordConsent, emitEvent, listDomainEvents, withTx, FEATURE_REGISTRY, INITIAL_PLANS }

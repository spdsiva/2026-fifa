// ============================================
// CONFIGURATION
// ============================================
const CONFIG = {
    // Base URL for the Node.js backend API.
    // In production set to your Render URL, e.g. 'https://my-app.onrender.com'
    // In local dev leave as empty string '' (same origin).
    API_BASE: '',

    // Fallback cutoff time — used only when match has no kickoff time set
    // When kickoff time IS set, cutoff = kickoff - 30 minutes automatically
    CUTOFF_HOUR_IST: 18,
    CUTOFF_MINUTE_IST: 0,

    // Flag API - using flagcdn.com (free, no API key needed)
    FLAG_API: 'https://flagcdn.com/w160/',

    // Country code mapping (ISO 3166-1 alpha-2 lowercase)
    COUNTRY_CODES: {
        'India': 'in',
        'Australia': 'au',
        'England': 'gb-eng',
        'Brazil': 'br',
        'Argentina': 'ar',
        'Germany': 'de',
        'France': 'fr',
        'Spain': 'es',
        'Portugal': 'pt',
        'Netherlands': 'nl',
        'Italy': 'it',
        'Belgium': 'be',
        'Croatia': 'hr',
        'Morocco': 'ma',
        'Japan': 'jp',
        'South Korea': 'kr',
        'United States': 'us',
        'Mexico': 'mx',
        'Canada': 'ca',
        'South Africa': 'za',
        'Haiti': 'ht',
        'Curaçao': 'cw',
        'Ivory Coast': 'ci',
        'Cape Verde': 'cv',
        'DR Congo': 'cd',
        'Uruguay': 'uy',
        'Colombia': 'co',
        'Chile': 'cl',
        'Peru': 'pe',
        'Ecuador': 'ec',
        'Senegal': 'sn',
        'Ghana': 'gh',
        'Nigeria': 'ng',
        'Cameroon': 'cm',
        'Egypt': 'eg',
        'Tunisia': 'tn',
        'Algeria': 'dz',
        'Saudi Arabia': 'sa',
        'Iran': 'ir',
        'Qatar': 'qa',
        'Poland': 'pl',
        'Denmark': 'dk',
        'Sweden': 'se',
        'Norway': 'no',
        'Switzerland': 'ch',
        'Austria': 'at',
        'Serbia': 'rs',
        'Wales': 'gb-wls',
        'Scotland': 'gb-sct',
        'Ireland': 'ie',
        'Costa Rica': 'cr',
        'Panama': 'pa',
        'Honduras': 'hn',
        'Jamaica': 'jm',
        'Paraguay': 'py',
        'Bolivia': 'bo',
        'Venezuela': 've',
        'China': 'cn',
        'Indonesia': 'id',
        'Thailand': 'th',
        'Vietnam': 'vn',
        'Philippines': 'ph',
        'New Zealand': 'nz',
        'Czech Republic': 'cz',
        'Romania': 'ro',
        'Greece': 'gr',
        'Turkey': 'tr',
        'Ukraine': 'ua',
        'Russia': 'ru',
        'Iceland': 'is',
        'Slovenia': 'si',
        'Slovakia': 'sk',
        'Bosnia': 'ba',
        'Albania': 'al',
        'North Macedonia': 'mk',
        'Montenegro': 'me',
        'Georgia': 'ge',
        'Israel': 'il',
        'Uzbekistan': 'uz',
        'Iraq': 'iq',
        'Jordan': 'jo',
        'Palestine': 'ps',
        'Bahrain': 'bh',
        'Oman': 'om',
        'Kuwait': 'kw',
        'UAE': 'ae',
        'Syria': 'sy',
        'Lebanon': 'lb',
        'Mali': 'ml',
        'Ivory Coast': 'ci',
        'DR Congo': 'cd',
        'South Africa': 'za',
        'Zimbabwe': 'zw',
        'Zambia': 'zm',
        'Angola': 'ao',
        'Mozambique': 'mz',
        'Tanzania': 'tz',
        'Kenya': 'ke',
        'Uganda': 'ug',
        'Ethiopia': 'et',
        'Cuba': 'cu',
        'Trinidad and Tobago': 'tt',
        'Haiti': 'ht',
        'El Salvador': 'sv',
        'Guatemala': 'gt',
        'Dominican Republic': 'do'
    },

    // Tournament definitions
    TOURNAMENTS: [
        {
            id: 'worldcup-2026',
            name: 'FIFA World Cup 2026',
            description: 'FIFA World Cup 2026 - USA, Mexico & Canada'
        }
    ],

    // =============================================
    // ANNOUNCEMENTS - Edit these freely!
    // Types: 'announce' | 'fun' | 'tip' | 'hot'
    // =============================================
    ANNOUNCEMENTS: [
        {
            type: 'announce',
            title: '📢 Advertise Here!',
            text: 'Want your brand on this ticker? For sponsorship & ads, contact Siva or Safvan! 🤝'
        },
        {
            type: 'hot',
            title: '🔥 ബ്രേക്കിംഗ് ന്യൂസ്!',
            text: 'യൂനസ് ഈ ആഴ്ച 5 ദിവസവും ഓഫീസിൽ വന്നു! ചരിത്രം സൃഷ്ടിച്ചു! 🎉'
        },
        {
            type: 'hot',
            title: '🚨 BREAKING',
            text: 'Local man predicts all 48 World Cup matches correctly using astrology. Scientists baffled. 🔮⚽'
        },
        {
            type: 'fun',
            title: '😂 Fun Fact',
            text: 'VAR was invented to make everyone angry at the same time, regardless of which team they support. 📺😡'
        }
    ]
};

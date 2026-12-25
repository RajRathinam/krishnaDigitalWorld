/**
 * Festival themes for the mobile app (admin > Festival Themes).
 * Every preset becomes one row of festival_themes the first time the admin page is opened (disabled, no dates);
 * the admin then switches a festival on, sets its dates and edits the texts / colours / animations.
 *
 * Animations are bundled in the app (mobile-app/assets/animations/festival, built by scripts/festival-lottie/generate.mjs).
 * FESTIVAL_ANIMATIONS must list the same names as mobile-app/constants/festivalAnimations.ts; an app that does not know a name
 * (older build) falls back to 'sparkles'. The admin can also upload a Lottie JSON per screen (custom_lottie), which wins over the bundled one.
 */

export const FESTIVAL_ANIMATIONS = [
  { key: 'none', label: 'No animation', emoji: '⛔' },
  { key: 'pongal_pot', label: 'Pongal pot (boiling over)', emoji: '🍲' },
  { key: 'sun_rise', label: 'Rising sun', emoji: '☀️' },
  { key: 'diya', label: 'Agal vilakku (diya)', emoji: '🪔' },
  { key: 'diya_row', label: 'Row of diyas', emoji: '🪔' },
  { key: 'fireworks', label: 'Fireworks', emoji: '🎆' },
  { key: 'sparkles', label: 'Sparkles', emoji: '✨' },
  { key: 'petals', label: 'Falling flower petals', emoji: '🌸' },
  { key: 'kolam', label: 'Kolam drawing', emoji: '💠' },
  { key: 'thoranam', label: 'Mango-leaf thoranam', emoji: '🌿' },
  { key: 'string_lights', label: 'String lights', emoji: '💡' },
  { key: 'lanterns', label: 'Rising sky lanterns', emoji: '🏮' },
  { key: 'peacock_feather', label: 'Peacock feather & flute', emoji: '🦚' },
  { key: 'footprints', label: 'Baby Krishna footprints', emoji: '👣' },
  { key: 'gift_box', label: 'Gift box opening', emoji: '🎁' },
  { key: 'confetti', label: 'Confetti', emoji: '🎊' },
  { key: 'xmas_star', label: 'Christmas star', emoji: '⭐' },
  { key: 'snow', label: 'Snowfall', emoji: '❄️' },
  { key: 'crescent', label: 'Crescent moon & lantern', emoji: '🌙' },
  { key: 'temple_bell', label: 'Temple bell', emoji: '🔔' },
  { key: 'vel', label: 'Vel', emoji: '🔱' },
  { key: 'sale_tag', label: 'Swinging sale tag', emoji: '🏷️' },
  { key: 'waves', label: 'River waves & lotus', emoji: '🌊' },
  { key: 'modak', label: 'Kozhukattai (modak)', emoji: '🥟' },
];
export const ANIMATION_KEYS = FESTIVAL_ANIMATIONS.map((a) => a.key);

/** where each animation is shown in the app */
export const ANIMATION_SLOTS = [
  { key: 'home', label: 'Home banner (main)' },
  { key: 'ambient', label: 'Home & account background' },
  { key: 'shop', label: 'Shop ribbon' },
  { key: 'garland', label: 'Shop top garland' },
  { key: 'cart', label: 'Cart offer card' },
  { key: 'account', label: 'Account greeting card' },
  { key: 'intro', label: 'Welcome pop-up' },
];
export const SLOT_KEYS = ANIMATION_SLOTS.map((s) => s.key);

/** screens of the app that can show the theme */
export const SCREEN_KEYS = ['home', 'shop', 'cart', 'account', 'intro'];
export const DEFAULT_SCREENS = { home: true, shop: true, cart: true, account: true, intro: true };

export const COLOR_KEYS = ['primary', 'secondary', 'accent', 'background', 'text'];

const anims = (home, ambient, shop, garland, cart, account, intro) => ({ home, ambient, shop, garland, cart, account, intro });
const colors = (primary, secondary, accent, background, text) => ({ primary, secondary, accent, background, text });

export const FESTIVAL_PRESETS = [
  {
    key: 'pongal', name: 'Pongal', tamilName: 'பொங்கல்', sortOrder: 10, emoji: '🌾', month: 'Thai (Jan)',
    greeting: 'இனிய பொங்கல் நல்வாழ்த்துக்கள்', headline: 'Pongal Special Offers', subtitle: 'Bring home happiness this harvest season',
    offerText: 'Up to 40% OFF', ctaText: 'Shop Now', ctaLink: '/deals',
    cartMessage: 'Thank you for celebrating Pongal with us. Happy shopping!',
    colors: colors('#E65100', '#FFB300', '#2E7D32', '#FFF8E1', '#3E2723'),
    animations: anims('pongal_pot', 'sparkles', 'sun_rise', 'thoranam', 'gift_box', 'kolam', 'pongal_pot'),
  },
  {
    key: 'thaipusam', name: 'Thaipusam', tamilName: 'தைப்பூசம்', sortOrder: 20, emoji: '🔱', month: 'Thai (Jan/Feb)',
    greeting: 'தைப்பூச நல்வாழ்த்துக்கள்', headline: 'Thaipusam Blessings', subtitle: 'Vetrivel Muruganukku Arogara!',
    offerText: 'Festive Prices', ctaText: 'Shop Now', ctaLink: '/deals',
    cartMessage: 'Thank you for celebrating Thaipusam with us. Happy shopping!',
    colors: colors('#C62828', '#FF8F00', '#FFD54F', '#FFF3E0', '#4E1A0A'),
    animations: anims('vel', 'sparkles', 'vel', 'thoranam', 'gift_box', 'diya', 'vel'),
  },
  {
    key: 'maha_shivaratri', name: 'Maha Shivaratri', tamilName: 'மகா சிவராத்திரி', sortOrder: 30, emoji: '🔔', month: 'Maasi (Feb/Mar)',
    greeting: 'மகா சிவராத்திரி நல்வாழ்த்துக்கள்', headline: 'Maha Shivaratri', subtitle: 'A night of devotion and light',
    offerText: 'Festive Deals', ctaText: 'Shop Now', ctaLink: '/deals',
    cartMessage: 'Thank you for celebrating Maha Shivaratri with us. Happy shopping!',
    colors: colors('#1A237E', '#3949AB', '#FFD54F', '#E8EAF6', '#0D1240'),
    animations: anims('temple_bell', 'sparkles', 'diya', 'thoranam', 'gift_box', 'diya', 'temple_bell'),
  },
  {
    key: 'panguni_uthiram', name: 'Panguni Uthiram', tamilName: 'பங்குனி உத்திரம்', sortOrder: 40, emoji: '🌸', month: 'Panguni (Mar/Apr)',
    greeting: 'பங்குனி உத்திர நல்வாழ்த்துக்கள்', headline: 'Panguni Uthiram', subtitle: 'Celebrate the divine wedding festival',
    offerText: 'Festive Prices', ctaText: 'Shop Now', ctaLink: '/deals',
    cartMessage: 'Thank you for celebrating Panguni Uthiram with us. Happy shopping!',
    colors: colors('#AD1457', '#EC407A', '#FFD54F', '#FCE4EC', '#4A0E2B'),
    animations: anims('vel', 'petals', 'vel', 'thoranam', 'gift_box', 'kolam', 'vel'),
  },
  {
    key: 'tamil_puthandu', name: 'Tamil New Year', tamilName: 'தமிழ் புத்தாண்டு', sortOrder: 50, emoji: '🥭', month: 'Chithirai 1 (Apr 14)',
    greeting: 'இனிய தமிழ் புத்தாண்டு நல்வாழ்த்துக்கள்', headline: 'Tamil New Year Sale', subtitle: 'New year, new home upgrades',
    offerText: 'Up to 50% OFF', ctaText: 'Shop Now', ctaLink: '/deals',
    cartMessage: 'Thank you for celebrating Tamil New Year with us. Happy shopping!',
    colors: colors('#2E7D32', '#F9A825', '#FF7043', '#F1F8E9', '#1B3A1D'),
    animations: anims('sun_rise', 'petals', 'kolam', 'thoranam', 'gift_box', 'kolam', 'sun_rise'),
  },
  {
    key: 'chithirai_thiruvizha', name: 'Chithirai Thiruvizha', tamilName: 'சித்திரைத் திருவிழா', sortOrder: 60, emoji: '🛕', month: 'Chithirai (Apr/May)',
    greeting: 'சித்திரைத் திருவிழா நல்வாழ்த்துக்கள்', headline: 'Chithirai Thiruvizha', subtitle: 'Celebrate the grand festival of Madurai',
    offerText: 'Festive Deals', ctaText: 'Shop Now', ctaLink: '/deals',
    cartMessage: 'Thank you for celebrating Chithirai Thiruvizha with us. Happy shopping!',
    colors: colors('#880E4F', '#C2185B', '#FFD54F', '#FFF8E1', '#3D0A24'),
    animations: anims('temple_bell', 'petals', 'temple_bell', 'thoranam', 'gift_box', 'kolam', 'temple_bell'),
  },
  {
    key: 'vaikasi_visakam', name: 'Vaikasi Visakam', tamilName: 'வைகாசி விசாகம்', sortOrder: 70, emoji: '🔱', month: 'Vaikasi (May/Jun)',
    greeting: 'வைகாசி விசாக நல்வாழ்த்துக்கள்', headline: 'Vaikasi Visakam', subtitle: 'Blessings of Lord Murugan',
    offerText: 'Festive Prices', ctaText: 'Shop Now', ctaLink: '/deals',
    cartMessage: 'Thank you for celebrating Vaikasi Visakam with us. Happy shopping!',
    colors: colors('#BF360C', '#F57C00', '#FFD54F', '#FFF3E0', '#3E1F00'),
    animations: anims('vel', 'sparkles', 'vel', 'thoranam', 'gift_box', 'diya', 'vel'),
  },
  {
    key: 'aadi_perukku', name: 'Aadi Sale', tamilName: 'ஆடிப்பெருக்கு / ஆடி தள்ளுபடி', sortOrder: 80, emoji: '🌊', month: 'Aadi (Jul/Aug)',
    greeting: 'ஆடிப்பெருக்கு நல்வாழ்த்துக்கள்', headline: 'Aadi Mega Sale', subtitle: 'Biggest Aadi discounts on top brands',
    offerText: 'Up to 60% OFF', ctaText: 'Grab Deals', ctaLink: '/deals',
    cartMessage: 'Thank you for celebrating Aadi Perukku with us. Happy shopping!',
    colors: colors('#00838F', '#00ACC1', '#FFCA28', '#E0F7FA', '#003D44'),
    animations: anims('sale_tag', 'waves', 'sale_tag', 'thoranam', 'gift_box', 'sale_tag', 'sale_tag'),
  },
  {
    key: 'krishna_jayanthi', name: 'Krishna Jayanthi', tamilName: 'கிருஷ்ண ஜெயந்தி', sortOrder: 90, emoji: '🦚', month: 'Aavani (Aug/Sep)',
    greeting: 'கிருஷ்ண ஜெயந்தி நல்வாழ்த்துக்கள்', headline: 'Krishna Jayanthi Offers', subtitle: 'Celebrate with Sri Krishna Digital World',
    offerText: 'Festive Offers', ctaText: 'Shop Now', ctaLink: '/deals',
    cartMessage: 'Thank you for celebrating Krishna Jayanthi with us. Happy shopping!',
    colors: colors('#0D47A1', '#00897B', '#FFC107', '#E3F2FD', '#0A2350'),
    animations: anims('peacock_feather', 'sparkles', 'peacock_feather', 'thoranam', 'gift_box', 'footprints', 'peacock_feather'),
  },
  {
    key: 'vinayagar_chathurthi', name: 'Vinayagar Chathurthi', tamilName: 'விநாயகர் சதுர்த்தி', sortOrder: 100, emoji: '🥟', month: 'Aavani (Aug/Sep)',
    greeting: 'விநாயகர் சதுர்த்தி நல்வாழ்த்துக்கள்', headline: 'Vinayagar Chathurthi', subtitle: "Begin every good thing with Pillaiyar's blessings",
    offerText: 'Festive Deals', ctaText: 'Shop Now', ctaLink: '/deals',
    cartMessage: 'Thank you for celebrating Vinayagar Chathurthi with us. Happy shopping!',
    colors: colors('#D84315', '#FF8F00', '#FFEB3B', '#FFF3E0', '#3E1600'),
    animations: anims('modak', 'petals', 'temple_bell', 'thoranam', 'gift_box', 'kolam', 'modak'),
  },
  {
    key: 'ayudha_pooja', name: 'Ayudha Pooja & Navarathri', tamilName: 'ஆயுத பூஜை & நவராத்திரி', sortOrder: 110, emoji: '🪔', month: 'Purattasi (Sep/Oct)',
    greeting: 'ஆயுத பூஜை & விஜயதசமி நல்வாழ்த்துக்கள்', headline: 'Ayudha Pooja Offers', subtitle: 'Bless your machines, upgrade your home',
    offerText: 'Up to 45% OFF', ctaText: 'Shop Now', ctaLink: '/deals',
    cartMessage: 'Thank you for celebrating Ayudha Pooja with us. Happy shopping!',
    colors: colors('#6A1B9A', '#8E24AA', '#F9A825', '#F3E5F5', '#2A0A3D'),
    animations: anims('diya', 'sparkles', 'kolam', 'thoranam', 'gift_box', 'kolam', 'diya_row'),
  },
  {
    key: 'deepavali', name: 'Deepavali', tamilName: 'தீபாவளி', sortOrder: 120, emoji: '🎆', month: 'Aippasi (Oct/Nov)',
    greeting: 'இனிய தீபாவளி நல்வாழ்த்துக்கள்', headline: 'Deepavali Mega Sale', subtitle: 'Light up your home with the best deals',
    offerText: 'Up to 70% OFF', ctaText: 'Shop Deals', ctaLink: '/deals',
    cartMessage: 'Thank you for celebrating Deepavali with us. Happy shopping!',
    colors: colors('#4A148C', '#7B1FA2', '#FFC107', '#F3E5F5', '#1F0638'),
    animations: anims('diya', 'sparkles', 'diya', 'string_lights', 'gift_box', 'diya', 'fireworks'),
  },
  {
    key: 'karthigai_deepam', name: 'Karthigai Deepam', tamilName: 'கார்த்திகை தீபம்', sortOrder: 130, emoji: '🪔', month: 'Karthigai (Nov/Dec)',
    greeting: 'கார்த்திகை தீப நல்வாழ்த்துக்கள்', headline: 'Karthigai Deepam', subtitle: 'Let a thousand lamps glow in your home',
    offerText: 'Festive Offers', ctaText: 'Shop Now', ctaLink: '/deals',
    cartMessage: 'Thank you for celebrating Karthigai Deepam with us. Happy shopping!',
    colors: colors('#BF360C', '#4E2A1E', '#FFD54F', '#FBE9E7', '#2B0E05'),
    animations: anims('diya', 'lanterns', 'diya', 'thoranam', 'gift_box', 'diya', 'diya_row'),
  },
  {
    key: 'vaikunta_ekadasi', name: 'Margazhi / Vaikunta Ekadasi', tamilName: 'மார்கழி / வைகுண்ட ஏகாதசி', sortOrder: 140, emoji: '💠', month: 'Margazhi (Dec/Jan)',
    greeting: 'வைகுண்ட ஏகாதசி நல்வாழ்த்துக்கள்', headline: 'Margazhi Specials', subtitle: 'Celebrate Margazhi with special offers',
    offerText: 'Festive Prices', ctaText: 'Shop Now', ctaLink: '/deals',
    cartMessage: 'Thank you for celebrating Margazhi / Vaikunta Ekadasi with us. Happy shopping!',
    colors: colors('#1565C0', '#1E88E5', '#FFCA28', '#E3F2FD', '#0B2545'),
    animations: anims('kolam', 'sparkles', 'kolam', 'thoranam', 'gift_box', 'temple_bell', 'kolam'),
  },
  {
    key: 'christmas', name: 'Christmas', tamilName: 'கிறிஸ்துமஸ்', sortOrder: 150, emoji: '🎄', month: 'Dec 25',
    greeting: 'இனிய கிறிஸ்துமஸ் நல்வாழ்த்துக்கள்', headline: 'Christmas Sale', subtitle: 'Gifts for everyone you love',
    offerText: 'Up to 40% OFF', ctaText: 'Shop Gifts', ctaLink: '/deals',
    cartMessage: 'Thank you for celebrating Christmas with us. Happy shopping!',
    colors: colors('#C62828', '#2E7D32', '#FFD54F', '#FFEBEE', '#3B0A0A'),
    animations: anims('xmas_star', 'snow', 'xmas_star', 'string_lights', 'gift_box', 'xmas_star', 'xmas_star'),
  },
  {
    key: 'new_year', name: 'New Year', tamilName: 'ஆங்கிலப் புத்தாண்டு', sortOrder: 160, emoji: '🎉', month: 'Jan 1',
    greeting: 'இனிய புத்தாண்டு நல்வாழ்த்துக்கள்', headline: 'New Year Sale', subtitle: 'Start the year with something new',
    offerText: 'Up to 50% OFF', ctaText: 'Shop Now', ctaLink: '/deals',
    cartMessage: 'Thank you for celebrating New Year with us. Happy shopping!',
    colors: colors('#212121', '#4527A0', '#FFD700', '#FAFAFA', '#111111'),
    animations: anims('fireworks', 'confetti', 'sparkles', 'string_lights', 'gift_box', 'confetti', 'fireworks'),
  },
  {
    key: 'ramzan', name: 'Ramzan', tamilName: 'ரம்ஜான்', sortOrder: 170, emoji: '🌙', month: 'Varies',
    greeting: 'இனிய ரம்ஜான் நல்வாழ்த்துக்கள்', headline: 'Ramzan Offers', subtitle: 'Eid Mubarak! Celebrate with your family',
    offerText: 'Festive Prices', ctaText: 'Shop Now', ctaLink: '/deals',
    cartMessage: 'Thank you for celebrating Ramzan with us. Happy shopping!',
    colors: colors('#1B5E20', '#00695C', '#FFD54F', '#E8F5E9', '#0B2E0D'),
    animations: anims('crescent', 'sparkles', 'crescent', 'string_lights', 'gift_box', 'crescent', 'crescent'),
  },
  {
    key: 'bakrid', name: 'Bakrid', tamilName: 'பக்ரீத்', sortOrder: 180, emoji: '🌙', month: 'Varies',
    greeting: 'இனிய பக்ரீத் நல்வாழ்த்துக்கள்', headline: 'Bakrid Offers', subtitle: 'Eid al-Adha Mubarak',
    offerText: 'Festive Prices', ctaText: 'Shop Now', ctaLink: '/deals',
    cartMessage: 'Thank you for celebrating Bakrid with us. Happy shopping!',
    colors: colors('#004D40', '#00796B', '#FFC107', '#E0F2F1', '#002420'),
    animations: anims('crescent', 'lanterns', 'crescent', 'string_lights', 'gift_box', 'crescent', 'crescent'),
  },
  {
    key: 'mega_sale', name: 'Mega Sale (any time)', tamilName: 'மெகா தள்ளுபடி', sortOrder: 190, emoji: '🏷️', month: 'Any time',
    greeting: 'சிறப்பு தள்ளுபடி விற்பனை', headline: 'Mega Sale', subtitle: 'Limited time offers on top brands',
    offerText: 'Up to 60% OFF', ctaText: 'Shop Deals', ctaLink: '/deals',
    cartMessage: 'Thank you for shopping with us. Enjoy the Mega Sale!',
    colors: colors('#D81B60', '#8E24AA', '#FFEB3B', '#FCE4EC', '#3A0A1F'),
    animations: anims('sale_tag', 'confetti', 'sale_tag', 'string_lights', 'gift_box', 'sale_tag', 'confetti'),
  },
];

export const PRESET_BY_KEY = Object.fromEntries(FESTIVAL_PRESETS.map((p) => [p.key, p]));

/** the editable fields of a preset, as stored in a festival_themes row (model attribute names) */
export const presetToRow = (p) => ({
  festivalKey: p.key,
  name: p.name,
  tamilName: p.tamilName,
  sortOrder: p.sortOrder,
  isEnabled: false,
  startDate: null,
  endDate: null,
  priority: 0,
  greeting: p.greeting,
  headline: p.headline,
  subtitle: p.subtitle,
  offerText: p.offerText,
  ctaText: p.ctaText,
  ctaLink: p.ctaLink,
  cartMessage: p.cartMessage,
  cartGoalAmount: null,
  screens: { ...DEFAULT_SCREENS },
  colors: { ...p.colors },
  animations: { ...p.animations },
  customLottie: {},
  giftSound: null,
});

/** the content fields that "Reset to default" restores (switch, dates and priority stay) */
export const RESETTABLE_FIELDS = ['greeting', 'headline', 'subtitle', 'offerText', 'ctaText', 'ctaLink', 'cartMessage', 'cartGoalAmount', 'screens', 'colors', 'animations', 'customLottie', 'giftSound'];

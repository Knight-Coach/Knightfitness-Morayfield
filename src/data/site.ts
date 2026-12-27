// Every fact, quote and number on the site lives here, copied verbatim from the
// previous production site (Knight-Coach/Knightfitness-Morayfield main @ adec1c6:
// index.html, thank-you.html, message-received.html). Do not paraphrase or
// invent: these are real members, real reviews and real session times.
import REVIEWS_JSON from './reviews.json';

export const SITE_URL = 'https://knightfitness-morayfield.com.au';

export const PHONE_DISPLAY = '0482 075 085';
export const PHONE_HREF = 'tel:0482075085';
export const PHONE_HREF_INTL = 'tel:+61482075085';
export const EMAIL = 'info@knightfitness.com.au';
export const ADDRESS = 'Knight Fitness Morayfield, 125 Morayfield Road, Caboolture South QLD 4510';
export const STREET = '125 Morayfield Road, Caboolture South QLD 4510';
export const GOOGLE_PROFILE = 'https://www.google.com/maps?q=125+Morayfield+Road,+Caboolture+South+QLD+4510';
export const DIRECTIONS =
  'https://www.google.com/maps/dir/?api=1&destination=125+Morayfield+Road,+Caboolture+South+QLD+4510';
export const MAP_EMBED = 'https://www.google.com/maps?q=125+Morayfield+Road,+Caboolture+South+QLD+4510&output=embed';
export const FACEBOOK = 'https://facebook.com/p/Knight-Fitness-Morayfield-100090367359324/';
export const INSTAGRAM = 'https://www.instagram.com/knightfitnessmorayfield/';

/** Knight Admin, which posts every enquiry to Slack, HighLevel and the staff boards. */
export const FORM_ORIGIN = 'https://knight-agent.vercel.app';
const form = (src: string) =>
  `${FORM_ORIGIN}/form/enquiry?embed=1&site=morayfield&program=not-sure-yet&fix=program&src=${src}`;
export const FORMS = {
  home: { src: form('morayfield-home-3-day-pass'), thanks: '/thank-you', title: 'Claim your 3 day pass' },
  getStarted: { src: form('morayfield-get-started-3-day-pass'), thanks: '/thank-you', title: 'Claim your 3 day pass' },
  contact: { src: form('morayfield-contact'), thanks: '/message-received', title: 'Contact Knight Fitness Morayfield' },
  reviews: { src: form('morayfield-reviews'), thanks: '/message-received', title: 'Message Knight Fitness Morayfield' },
} as const;

export const REASSURE = 'Takes 30 seconds · No card details · No lock-in';

export const PAGES = {
  home: {
    title: 'Knight Fitness Morayfield — Gym in Morayfield',
    description:
      'Coach-led gym in Morayfield for men and women, also serving Caboolture and Burpengary. Rated 5.0 on Google. Three free sessions, no lock-in.',
  },
  about: {
    title: 'About & Team Training — Knight Fitness Morayfield',
    description:
      'Meet the coaches and see how team training works at Knight Fitness Morayfield. Coach-led sessions scaled to every fitness level.',
  },
  schedule: {
    title: 'Timetable — Knight Fitness Morayfield',
    description:
      'Session times at Knight Fitness Morayfield. Coach-led team training mornings, afternoons and Saturdays.',
  },
  reviews: {
    title: 'Reviews — Knight Fitness Morayfield',
    description: 'Read what Morayfield locals say about training at Knight Fitness. Rated 5.0 on Google.',
  },
  first: {
    title: 'Your First Visit — Knight Fitness Morayfield',
    description:
      'Exactly what happens on your first visit to Knight Fitness Morayfield, so nothing about walking in is a surprise.',
  },
  start: {
    title: 'Claim Your 3-Day Pass — Knight Fitness Morayfield',
    description: 'Three free coach-led sessions at Knight Fitness Morayfield. No lock-in, no gym experience needed.',
  },
  contact: {
    title: 'Contact — Knight Fitness Morayfield',
    description:
      'Knight Fitness Morayfield, 125 Morayfield Road, Caboolture South QLD 4510. Call 0482 075 085 or send a message.',
  },
  thankYou: {
    title: "You're booked in — Knight Fitness Morayfield",
    description:
      'Your 3 free sessions are reserved. A coach will call you shortly to lock in your first session time.',
  },
  messageReceived: {
    title: 'Message received — Knight Fitness Morayfield',
    description: 'Thanks for getting in touch. A coach will reply shortly.',
  },
  privacy: {
    title: 'Privacy Policy — Knight Fitness Morayfield',
    description:
      'How Knight Fitness Pty Ltd handles the details you send through the Knight Fitness Morayfield website, and the analytics it uses.',
  },
  notFound: {
    title: 'Page not found — Knight Fitness Morayfield',
    description:
      'That page does not exist. Head back to Knight Fitness Morayfield or claim three free coach-led sessions.',
  },
} as const;

export const NAV_ITEMS = [
  { label: 'Home', href: '/' },
  { label: 'About', href: '/about' },
  { label: 'Schedule', href: '/schedule' },
  { label: 'Reviews', href: '/reviews' },
  { label: 'Contact', href: '/contact' },
];

export const FOOTER_LINKS = [
  { label: 'Home', href: '/' },
  { label: 'About', href: '/about' },
  { label: 'Your first visit', href: '/your-first-visit' },
  { label: 'Schedule', href: '/schedule' },
  { label: 'Reviews', href: '/reviews' },
  { label: 'Contact', href: '/contact' },
];

export const HERO_CHECKS = [
  'No intimidating gym culture',
  'No guesswork on what to do',
  'No getting left on your own',
  'Support, structure and real coaching',
];

export const HERO_STATS = [
  { value: '5.0', label: 'Rated on Google' },
  { value: '45 min', label: 'Coach-led sessions' },
  { value: '3 day', label: 'Free trial pass' },
];

export const COUNTERS = [
  { value: '5.0', label: 'Rated on Google' },
  { value: '100%', label: 'Sessions led by a coach' },
  { value: '4 yrs', label: 'Coaching Morayfield locals' },
  { value: 'Zero', label: 'Lock-in contracts' },
];

export const SYSTEM_POINTS = [
  { num: '01', title: 'Real coaching', body: "So you're never guessing what to do when you walk in." },
  { num: '02', title: 'Clear structure', body: 'So fitness fits your life instead of falling apart when life gets busy.' },
  { num: '03', title: 'Accountability', body: 'Motivation comes and goes. Systems keep you moving.' },
  { num: '04', title: 'The right room', body: 'A place where you feel supported, not judged or left behind.' },
];

export const PILLARS = [
  { label: 'Coach-led', body: 'Every single session is guided.' },
  { label: 'Beginner friendly', body: 'No gym confidence needed.' },
  { label: 'Built for real life', body: 'Designed for consistency, not heroics.' },
];

export const COMPARE_COLUMNS = ['Knight Fitness', '24hr gym', '1-on-1 PT', 'Big classes'];
export const COMPARE_ROWS: { label: string; cells: string[] }[] = [
  { label: 'Coach-led sessions', cells: ['Yes', 'No', 'Yes', 'Sometimes'] },
  { label: 'Clear plan & structure', cells: ['Yes', 'No', 'Yes', 'Partial'] },
  { label: 'Built for beginners', cells: ['Yes', 'No', 'Depends', 'Rarely'] },
  { label: 'Accountability', cells: ['Yes', 'No', 'Some', 'No'] },
  { label: 'Supportive environment', cells: ['Yes', 'Rarely', 'Partial', 'Some'] },
  { label: 'Affordable long term', cells: ['Yes', 'Yes', 'No', 'Yes'] },
  { label: 'Consistency over years', cells: ['Yes', 'No', 'If it lasts', 'Rarely'] },
];

export const HOME_FAQS = [
  {
    q: 'I haven’t trained in years — am I too unfit to start?',
    a: 'That describes most people who walk in. Every movement is scaled to what you can do today, and a coach is beside you the whole session. Several of our members had never set foot in a gym before joining.',
  },
  {
    q: 'Am I too old for this?',
    a: 'No. Plenty of members are in their 50s and 60s. Sessions are scaled per person, so a first-timer and a five-year member train in the same room.',
  },
  {
    q: 'Is there a lock-in contract?',
    a: 'No. Memberships are week to week, and you start with three free coach-led sessions before deciding anything.',
  },
  {
    q: 'What if I have an injury?',
    a: 'Tell your coach before the session and they will modify around it. Working around backs, knees and shoulders is routine here, not an exception.',
  },
  {
    q: 'What do I need to bring?',
    a: 'Training clothes, runners, a water bottle and a towel. That is genuinely it — no special gear and no gym experience.',
  },
  {
    q: 'How long is a session?',
    a: 'About 45 minutes, coach-led from warm-up to cool-down, so it fits either side of work.',
  },
];

export const STEPS = [
  {
    num: '01',
    title: 'Reach out',
    body: 'Send a message or claim your pass. We talk through where you are, what you want, and answer your questions before you walk in.',
    img: '/assets/img/coaches-team.jpg',
    alt: 'The Knight Fitness Morayfield coaching team',
  },
  {
    num: '02',
    title: 'Your first session',
    body: "A coach guides you through everything, step by step. You're never thrown into a random class or left wondering what to do.",
    img: '/assets/img/session-group.jpg',
    alt: 'A coach-led team training session in progress',
  },
  {
    num: '03',
    title: 'Build momentum',
    body: 'Coaching, structure and community make it easier to keep showing up. Most members say the hardest part was walking in the first time.',
    img: '/assets/img/community.jpg',
    alt: 'Knight Fitness members together after a session',
  },
];

export const WB_RESULTS = [
  { src: '/assets/img/wb-grant.jpg', name: 'Grant Piper', result: '−7 kg', period: 'in 6 weeks', alt: 'Grant Piper holding a sign reading I lost 7 kgs in 6 weeks' },
  { src: '/assets/img/wb-renee.jpg', name: 'Renee Price', result: '−6 kg', period: 'in 6 weeks', alt: 'Renee Price holding a sign reading I lost 6 kgs in 6 weeks' },
  { src: '/assets/img/wb-jan.jpg', name: 'Jan Thaggard', result: '−6 kg', period: 'in 6 weeks', alt: 'Jan Thaggard holding a sign reading I lost 6 kgs in 6 weeks' },
  { src: '/assets/img/wb-leah.jpg', name: 'Leah Henshaw', result: '−6 kg', period: 'in 6 weeks', alt: 'Leah Henshaw holding a sign reading I lost 6 kgs in 6 weeks' },
  { src: '/assets/img/member-sandra.jpg', name: 'Sandra Miller', result: '−12 kg', period: 'in 6 weeks', alt: 'Sandra Miller holding a sign reading I lost 12 kgs in 6 weeks' },
  { src: '/assets/img/member-mick.jpg', name: 'Mick Taylor', result: '−8 kg', period: 'in 6 weeks', alt: 'Mick Taylor holding a sign reading I lost 8 kgs in 6 weeks' },
  { src: '/assets/img/member-daniel.jpg', name: 'Daniel Smith', result: '−10 kg', period: 'in 6 weeks', alt: 'Daniel Smith holding a sign reading I lost 10 kgs in 6 weeks' },
  { src: '/assets/img/member-ben.jpg', name: 'Ben Cooper', result: '−10 kg', period: 'in 6 weeks', alt: 'Ben Cooper holding a sign reading I lost 10 kgs in 6 weeks' },
  { src: '/assets/img/member-sarah.jpg', name: 'Sarah Thompson', result: '−9 kg', period: 'in 6 weeks', alt: 'Sarah Thompson holding a sign reading I lost 9 kgs in 6 weeks' },
  { src: '/assets/img/member-kylie.jpg', name: 'Kylie Thompson', result: '−8 kg', period: 'in 6 weeks', alt: 'Kylie Thompson holding a sign reading I lost 8 kgs in 6 weeks' },
];

/** Before & after photos. */
export const TRANSFORMS = ['/assets/img/tf-1.jpg', '/assets/img/tf-2.jpg', '/assets/img/tf-3.jpg', '/assets/img/tf-4.jpg'];

export const HERO_VIDEO = '/assets/video/hero-540.mp4';
export const HERO_VIDEO_POSTER = '/assets/img/hero-video-poster.webp';

/** H.264 + AAC, faststart, served locally so phones and Chromium can play them. */
export const STORIES = [
  { quote: '“I finally stuck to training”', body: 'Real accountability and coaching made training finally stick.', name: 'Consistency that finally clicked', poster: '/assets/img/story-winter-warrior.webp', video: '/assets/video/story-winter-warrior.mp4' },
  { quote: '“I got my energy back”', body: 'For many members, the biggest win is feeling better every day.', name: 'More energy day to day', poster: '/assets/img/story-bike-woman.webp', video: '/assets/video/story-bike-woman.mp4' },
  { quote: '“A couple who work out together stay strong together”', body: 'Training together built strength, consistency and momentum.', name: 'Harvey & Linda', poster: '/assets/img/story-noticeboard.webp', video: '/assets/video/story-noticeboard.mp4' },
  { quote: '“It feels like medicine”', body: 'Ruby started for her mental health and found something that truly helped.', name: 'Ruby', poster: '/assets/img/story-coach.webp', video: '/assets/video/story-coach.mp4' },
  { quote: '“Group fitness isn’t what I thought it would be”', body: 'Group coaching turned out better than he expected.', name: 'Steve Pretsel', poster: '/assets/img/story-bikes.webp', video: '/assets/video/story-bikes.mp4' },
  { quote: '“The hardest part was picking up the phone”', body: 'For anyone still on the fence, this is the story to hear.', name: 'Jo', poster: '/assets/img/story-hyped.webp', video: '/assets/video/story-hyped.mp4' },
  { quote: '“I’m feeling like myself 10 years back”', body: 'Getting energy and confidence back, in his own words.', name: 'Vinay Gosain', poster: '/assets/img/story-floor.webp', video: '/assets/video/story-floor.mp4' },
  { quote: '“Best decision I made”', body: 'A reminder of what can happen when you finally commit.', name: 'Best decision I made', poster: '/assets/img/story-kettlebells.webp', video: '/assets/video/story-kettlebells.mp4' },
];

export const FIRST_VISIT_STEPS = [
  { num: '01', title: 'Before you arrive', body: 'Claim your pass or call the studio. We confirm a session time that suits you and answer anything you want to ask first — so nothing is a surprise.' },
  { num: '02', title: 'What to bring', body: 'Comfortable training clothes, runners, a water bottle and a towel. That is genuinely it. No special gear, no gym experience.' },
  { num: '03', title: 'Getting here', body: 'Knight Fitness Morayfield, 125 Morayfield Road, Caboolture South QLD 4510, with plenty of free on-site car parking at the door. Come 10 minutes early and a coach will meet you at the front.' },
  { num: '04', title: 'Your first session', body: 'Forty-five minutes, coach-led start to finish. The coach walks you through every movement and scales anything that needs scaling.' },
  { num: '05', title: 'Afterwards', body: 'A quick chat about how it felt, what you want to work toward, and which times suit your week. No pressure to sign anything.' },
];

export const TRAINING_FACTS = [
  { label: 'Session length', value: '45 minutes' },
  { label: 'Format', value: 'Coach-led small group' },
  { label: 'Scaling', value: 'Every movement, every session' },
  { label: 'Progress', value: 'Measured and re-tested' },
];

export const VISIT_FACTS = [
  { label: 'Address', value: ADDRESS, href: '' },
  { label: 'Phone', value: PHONE_DISPLAY, href: PHONE_HREF_INTL },
  { label: 'Email', value: EMAIL, href: `mailto:${EMAIL}` },
  { label: 'Parking', value: 'Plenty of free on-site car parking, right at the door', href: '' },
];

export const ABOUT_IMAGES = [
  { src: '/assets/img/challenge-group.jpg', alt: 'A Knight Fitness challenge group after a session' },
  { src: '/assets/img/community.jpg', alt: 'Knight Fitness members together after a session' },
  { src: '/assets/img/bikes.jpg', alt: 'The conditioning bikes at Knight Fitness Morayfield' },
];

export const VALUES = [
  { title: 'Coaching, not supervision', body: 'A coach sets the plan, watches your form and scales the session to you — every time you train.' },
  { title: 'Nobody gets left behind', body: 'Sessions are scaled for the person, so a first-timer and a five-year member train in the same room.' },
  { title: 'Consistency beats intensity', body: 'We build routines that survive busy weeks, sore knees and school holidays.' },
  { title: 'You should feel welcome', body: 'No ego, no mirrors-and-grunting culture. Just locals who show up for each other.' },
];

export const COACHES = [
  { photo: '/assets/img/coach-keri.jpg', name: 'Coach Keri', role: 'Head coach — programming, technique and member support' },
];

export const SCHEDULE_FACTS = [
  { label: 'Session length', value: '45 minutes' },
  { label: 'Training style', value: 'Coach-led small group' },
  { label: 'Designed for', value: 'Getting back into training' },
];

export const OPENING_HOURS = [
  { day: 'Mon & Wed', times: '5:00am, 6:00am, 9:30am, 4:30pm, 5:20pm, 6:10pm' },
  { day: 'Tue & Thu', times: '5:00am, 6:00am, 5:20pm, 6:10pm' },
  { day: 'Friday', times: '5:00am, 6:00am, 9:30am, 4:30pm' },
  { day: 'Saturday', times: '6:00am, 7:00am' },
];

export const SCHEDULE_DAYS = [
  { name: 'Monday', count: '6 sessions', slots: ['5:00am', '6:00am', '9:30am', '4:30pm', '5:20pm', '6:10pm'] },
  { name: 'Tuesday', count: '4 sessions', slots: ['5:00am', '6:00am', '5:20pm', '6:10pm'] },
  { name: 'Wednesday', count: '6 sessions', slots: ['5:00am', '6:00am', '9:30am', '4:30pm', '5:20pm', '6:10pm'] },
  { name: 'Thursday', count: '4 sessions', slots: ['5:00am', '6:00am', '5:20pm', '6:10pm'] },
  { name: 'Friday', count: '4 sessions', slots: ['5:00am', '6:00am', '9:30am', '4:30pm'] },
  { name: 'Saturday', count: '2 sessions', slots: ['6:00am', '7:00am'] },
];

export const SESSION_TYPES = [
  { name: 'Strength & Conditioning', body: 'Structured strength work paired with conditioning to help you build strength, improve fitness and move better over time.' },
  { name: 'Fusion', body: 'A balanced blend of resistance training, cardio and full-body work designed to keep sessions varied, effective and enjoyable.' },
  { name: "Coach's Choice", body: 'Sessions programmed by the coach to focus on what the group needs most, while still fitting the bigger training plan.' },
  { name: 'Tough Enough', body: 'A tougher session for people who want an extra challenge. Still fully coached and still scalable to your level.' },
];

export const START_POINTS = [
  'Three coach-led sessions, completely free',
  'A chat about your goals before you train',
  'Everything scaled to your body and history',
  'No lock-in contract and no pressure to join',
];

export const REVIEW_STATS = [
  { value: '5.0', label: 'Rated on Google' },
  { value: '45 min', label: 'Every coached session' },
  { value: '4 yrs', label: 'Coaching Morayfield locals' },
  { value: '100%', label: 'Sessions led by a coach' },
];

export const REVIEW_ASSURANCES = [
  'No lock-in contracts',
  'No gym experience needed',
  'Coach-led every single session',
  'We reply within 1 business day',
];

export interface Review {
  name: string;
  initials: string;
  reviewCount: number;
  photoCount: number;
  localGuide: boolean;
  months: number;
  ago: string;
  text: string;
}

/** All 75 Google reviews, verbatim. */
export const REVIEWS = REVIEWS_JSON as Review[];

export const reviewCredit = (r: Review) =>
  (r.localGuide ? 'Local Guide · ' : '') +
  r.reviewCount +
  (r.reviewCount === 1 ? ' review' : ' reviews') +
  (r.photoCount ? ' · ' + r.photoCount + ' photos' : '');

/**
 * The three homepage review rows, shaped exactly as the old site did: reviews over 60
 * characters, dealt round-robin into three rows of ten, each quote cut at 150 characters.
 */
export const reviewRows = (): (Review & { quote: string })[][] => {
  const CAP = 150;
  const pool = REVIEWS.filter((r) => r.text.length > 60);
  const rows: Review[][] = [[], [], []];
  pool.forEach((r, i) => rows[i % 3].push(r));
  return rows.map((row) =>
    row.slice(0, 10).map((r) => {
      const flat = r.text.replace(/\s*\n+\s*/g, ' ').trim();
      const cut = flat.length > CAP ? flat.slice(0, CAP).replace(/\s+\S*$/, '') + '…' : flat;
      return { ...r, quote: '“' + cut + '”' };
    })
  );
};

// Confirmation pages (thank-you.html / message-received.html).
export const THANK_YOU_STEPS = [
  { n: '1', when: 'Within one business day', title: 'A coach calls you', body: "Usually Keri or Hannah. They'll ask what you're after, answer anything you're unsure about, and pick a start time with you." },
  { n: '2', when: 'Your first session', title: 'You turn up and train', body: 'Arrive ten minutes early so a coach can show you around. Wear whatever you train in and bring a water bottle — that’s it.' },
  { n: '3', when: 'Sessions two and three', title: 'You decide from there', body: 'Three sessions is enough to know whether the room feels right. No contract, no pressure to sign anything on day one.' },
];

export const THANK_YOU_QUOTES = [
  { text: 'I am 55yrs young and was terrified returning to a gym. The coaches made me feel comfortable and supported throughout the whole experience.', name: 'Teresa Sowter', ago: 'a year ago' },
  { text: "I didn't know what to expect when I started but I've found that everyone is friendly and supportive. It feels like a second home.", name: 'Alycia Noble', ago: '3 months ago' },
];

export const MESSAGE_ANSWERS = [
  { q: 'Do I need to be fit to start?', a: "No. Most people who walk in are starting again after a long break. Every session is scaled to whoever is in the room that day — you work at your level, not somebody else's." },
  { q: 'What does it cost to try?', a: 'Nothing. Everyone starts with three free sessions so you can see how the room feels before you decide anything. No card details, no contract.' },
  { q: 'What do I need to bring?', a: 'Whatever you train in, a water bottle and a towel. Arrive ten minutes early on your first day so a coach can walk you around and ask about any injuries.' },
  { q: 'How big are the sessions?', a: "Small enough that a coach knows your name and watches your technique. You're never left to work it out on your own." },
];

export const MESSAGE_QUOTES = [
  { text: 'I am 55yrs young and was terrified returning to a gym. The coaches made me feel comfortable and supported throughout the whole experience.', name: 'Teresa Sowter', ago: 'a year ago' },
  { text: 'No judgment or discrimination and honestly everyone feels comfortable to work on themselves at their own pace.', name: 'Pawel Piotrowicz', ago: '4 months ago' },
];

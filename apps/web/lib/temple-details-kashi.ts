/**
 * Kashi (Varanasi) temples onboarded by the Darshya temple & pandit
 * onboarding team in November 2026. Sourced from the team's on-ground notes
 * (Hindi), cross-checked against public references, and written in the same
 * English-with-Sanskrit-terms voice as the rest of lib/temple-details.ts.
 *
 * Honesty rules applied here (see docs/kashi-temples-2026-12.md):
 *   - Darshya is NOT the official booking office of any of these temples, so
 *     no entry carries officialBookingUrl and no puja is marked bookExternal.
 *     Pujas are performed by Darshya-onboarded Kashi pandits; where the temple
 *     itself must allow a step (abhishek, joint puja) the copy says so.
 *   - No testimonials: there are no real reviews yet (TC-05).
 *   - Opening hours are approximate and say so; they change with season.
 *   - Lolarkeshwar: Santan Gopal jaap is a separate Vaishnava jaap, not the
 *     temple's own tradition (onboarding note), and is labelled that way.
 *   - Kaal Bhairav: the symbolic madira offering some traditions make is not
 *     sold or arranged through the platform.
 *
 * Puja names here must equal (or start with) the puja_types.name rows that
 * ops/sql/seed-kashi-temples-2026-12.sql inserts, because the temple page
 * turns a curated card into a Book button only when matchTempleOffering finds
 * a live offering with that name (lib/temple-booking.ts).
 */
import type { TempleDetailRich } from './temple-details';

/** Shown first on /temples, in this order (owner ask, 2026-12-05). */
export const FEATURED_TEMPLE_SLUGS: readonly string[] = [
 'durga-kund-mandir',
 'adi-keshav',
 'kaal-bhairav',
 'kamakhya-devi-kamachha',
 'chintamani-ganesh',
 'mahamrityunjay-mahadev',
 'lolarkeshwar-mahadev',
];

const VARANASI_AIRPORT = 'Lal Bahadur Shastri International Airport, Babatpur';

const KASHI_NOTE =
 'Pujas here are performed by pandits onboarded by Darshya in Kashi, in your name and gotra, with video proof. Darshya is not the temple\'s official booking office, and steps such as abhishek inside the sanctum are done only as the temple permits. Temple timings change with season and festival days, so our team confirms your slot before the puja.';

const KASHI_RULES = [
 'Remove footwear and leather items before entering',
 'Photography inside the sanctum is usually not allowed; the pandit records the sankalp and puja where the temple permits',
 'Lanes around the old city temples are narrow and crowded; keep valuables close',
 'Festival days and Navratri see long queues; arrive early',
];

const KASHI_DRESS =
 'Traditional, modest clothing. Men: kurta-pyjama, dhoti or shirt with trousers. Women: saree or salwar-kameez. Shoulders and knees covered.';

export const KASHI_TEMPLE_DETAILS: Record<string, TempleDetailRich> = {
 'durga-kund-mandir': {
 slug: 'durga-kund-mandir',
 name: 'Shri Durga Mandir (Durga Kund), Kashi',
 deity: 'Maa Durga',
 deityType: 'Shakti',
 location: 'Varanasi',
 state: 'Uttar Pradesh',
 history:
 'The Durga Mandir beside Durga Kund in south Varanasi is one of the best-known Shakti temples of Kashi. Its present form is dated to the 18th century and is credited to Rani Bhavani of Bengal, who built it in the Nagara style with layered shikharas and the deep red-ochre colour the temple is known for. The tank beside it, Durga Kund, gives the whole neighbourhood its name.\n\nA Puranic tradition holds that Maa Durga rested near Durga Kund after slaying a demon, and that she has guarded Kashi from this spot ever since.',
 significance:
 'Maa Durga is worshipped here as the guardian goddess of the southern side of Kashi. Devotees come for courage, protection of the family and relief from troubles, and the temple is at its busiest during Chaitra and Sharad Navratri and on Tuesdays and Saturdays.',
 deityDescription:
 'Temple tradition holds that the murti of Maa Durga in the sanctum was not carved by any sculptor but manifested on its own (swayambhu). She is offered red chunri, kumkum, red flowers and coconut.',
 mainFestivals: [
 { name: 'Sharad Navratri', when: 'September / October' },
 { name: 'Chaitra Navratri', when: 'March / April' },
 { name: 'Durga Ashtami', when: 'During both Navratris' },
 { name: 'Shravan month fair at Durga Kund', when: 'July / August' },
 ],
 openingHours: {
 morning: 'Opens early morning with mangala aarti (around 5:00 AM)',
 afternoon: 'Darshan through the day; short closure for bhog around midday',
 evening: 'Evening aarti at sunset; closes around 9:30 to 10:00 PM',
 },
 dressCode: KASHI_DRESS,
 howToReach: {
 nearestAirport: `${VARANASI_AIRPORT} (about 28 km)`,
 nearestRailway: 'Banaras station (BSBS), about 4 km; Varanasi Junction (BSB), about 7 km',
 roadDirections: 'On Durgakund Road between Assi and BHU. Auto-rickshaws and e-rickshaws stop at the temple gate; Sankat Mochan is a short ride away.',
 },
 accommodation: [
 'Hotels and guest houses around Assi Ghat (1.5 km)',
 'Lodges near BHU and Lanka',
 'Dharamshalas in the Durgakund area',
 ],
 pujasOffered: [
 { name: 'Maa Durga Shakti Sankalp Puja', price: 751, duration: '45 min', description: 'Sankalp in your name and gotra before Maa Durga, with flowers, kumkum and chunri.', spiritualBenefit: 'Courage, inner strength, prosperity and positivity in life.' },
 { name: 'Maa Durga Raksha Sankalp Puja', price: 751, duration: '45 min', description: 'A protection sankalp for the whole family, offered at the guardian goddess of south Kashi.', spiritualBenefit: 'Well-being of the family and protection from troubles.' },
 { name: 'Maa Durga Vishesh Kumkum Archana', price: 501, duration: '30 min', description: 'Kumkum, flowers and chunri offered at Maa\'s feet with your personal sankalp.', spiritualBenefit: 'Fulfilment of a personal wish made with devotion.' },
 { name: 'Durga Saptashati Path', price: 2100, duration: '3 hours', description: 'Full recitation of the 700 verses of the Durga Saptashati with sankalp in your name.', spiritualBenefit: 'Worship of Maa Durga, spiritual peace and auspiciousness.' },
 { name: 'Maa Durga Vishesh Havan', price: 2100, duration: '90 min', description: 'Havan with ahutis to Maa Durga for your family, performed by our Kashi pandit.', spiritualBenefit: 'Peace, happiness and welfare of the family.' },
 ],
 photoCount: 4,
 rules: KASHI_RULES,
 nearbyAttractions: [
 'Sankat Mochan Hanuman Temple (1 km)',
 'Tulsi Manas Mandir (next door)',
 'Assi Ghat (1.5 km)',
 'Banaras Hindu University and New Vishwanath Temple (2 km)',
 'Lolark Kund (1.5 km)',
 ],
 specialNote: KASHI_NOTE,
 faqs: [
 { q: 'Who performs the puja I book at Durga Mandir?', a: 'A pandit onboarded by Darshya in Kashi performs it in your name and gotra and records it as video proof. Darshya is not the temple\'s official booking office.' },
 { q: 'Can I book during Navratri?', a: 'Yes. Navratri slots fill fast, so book a few days ahead; our team confirms the exact time with the pandit.' },
 ],
 },

 'adi-keshav': {
 slug: 'adi-keshav',
 name: 'Shri Adi Keshav Temple, Kashi',
 deity: 'Lord Vishnu (Adi Keshav)',
 deityType: 'Vishnu',
 location: 'Varanasi',
 state: 'Uttar Pradesh',
 history:
 'Adi Keshav stands at the northern edge of Kashi, where the Varuna river meets the Ganga near Raj Ghat. It is counted among the oldest Vishnu shrines of the city and is mentioned in the Kashi Khand of the Skanda Purana.\n\nAccording to the Kashi Khand, Lord Vishnu came to Kashi with Mata Lakshmi and Garuda at the invitation of Lord Shiva, and first washed his feet at the Ganga-Varuna sangam. The spot became famous as Padodak Tirth, and Vishnu stayed on here as Adi Keshav, protecting the sanctity of Kashi.',
 significance:
 'For pilgrims Adi Keshav marks where the sacred geography of Kashi begins. Devotees seek Vishnu\'s blessings for family peace and well-being, and the Sangameshwar Mahadev shrine in the same complex lets them worship Hari and Har together at the confluence.',
 deityDescription:
 'Lord Vishnu is worshipped as Adi Keshav, with Mata Lakshmi and Garuda. He is offered tulsi, yellow flowers and marigold garlands, yellow cloth, chandan and kesar, panchamrit, fruit, coconut, laddu and peda, and a ghee diya.',
 mainFestivals: [
 { name: 'Kartik Purnima / Dev Deepavali', when: 'October / November' },
 { name: 'Ekadashi (every fortnight)', when: 'Twice a month' },
 { name: 'Janmashtami', when: 'August / September' },
 { name: 'Vaikuntha Ekadashi', when: 'December / January' },
 ],
 openingHours: {
 morning: 'Opens early morning (around 5:00 AM)',
 afternoon: 'Closes for a few hours after the midday bhog',
 evening: 'Reopens late afternoon; evening aarti at sunset; closes around 9:00 PM',
 },
 dressCode: KASHI_DRESS,
 howToReach: {
 nearestAirport: `${VARANASI_AIRPORT} (about 27 km)`,
 nearestRailway: 'Kashi station (KEI), about 2 km; Varanasi Junction (BSB), about 6 km',
 roadDirections: 'Near Raj Ghat and the Malviya (Rajghat) bridge in the north of the city. Autos reach the ghat road; the temple is a short walk from there.',
 },
 accommodation: [
 'Hotels near Varanasi Junction and Cantonment (6 km)',
 'Guest houses on the old-city ghats',
 ],
 pujasOffered: [
 { name: 'Shri Hari Vishnu Sankalp Puja', price: 751, duration: '45 min', description: 'Puja of Lord Vishnu with sankalp in your name and gotra, with tulsi and yellow flowers.', spiritualBenefit: 'Peace and well-being for you and your family.' },
 { name: 'Vishnu Sahasranama Path', price: 1100, duration: '1 hour', description: 'Recitation of the thousand names of Lord Vishnu at Adi Keshav.', spiritualBenefit: 'Devotion, calm mind and protection.' },
 { name: 'Shri Hari Vishnu Abhishek', price: 1100, duration: '45 min', description: 'Abhishek with panchamrit and water, done as the temple permits.', spiritualBenefit: 'Purification and Vishnu\'s grace.' },
 { name: 'Satyanarayan Katha', price: 1100, duration: '90 min', description: 'Satyanarayan Bhagwan puja and katha for the happiness of the family.', spiritualBenefit: 'Family happiness, peace and auspiciousness.' },
 { name: 'Tulsi Archana', price: 501, duration: '30 min', description: 'Archana of Lord Vishnu with tulsi leaves and flowers.', spiritualBenefit: 'Tulsi is dearest to Vishnu; brings his blessings to the home.' },
 { name: 'Rudrabhishek at Sangameshwar Mahadev', price: 1100, duration: '60 min', description: 'Jalabhishek and Rudra mantra puja for Sangameshwar Mahadev in the temple complex, as the temple permits.', spiritualBenefit: 'Worship of Hari and Har together at the sangam.' },
 ],
 photoCount: 4,
 rules: KASHI_RULES,
 nearbyAttractions: [
 'Raj Ghat and the Ganga-Varuna sangam',
 'Sarnath (8 km)',
 'Kaal Bhairav Temple (5 km)',
 'Kashi Vishwanath Temple (5 km)',
 ],
 specialNote: KASHI_NOTE,
 faqs: [
 { q: 'Why is Adi Keshav important in Kashi?', a: 'The Kashi Khand says Lord Vishnu first washed his feet at the Ganga-Varuna sangam here (Padodak Tirth) and stayed on as Adi Keshav.' },
 ],
 },

 'kaal-bhairav': {
 slug: 'kaal-bhairav',
 name: 'Shri Kaal Bhairav Temple, Kashi',
 deity: 'Baba Kaal Bhairav',
 deityType: 'Shiva',
 location: 'Varanasi',
 state: 'Uttar Pradesh',
 history:
 'Baba Kaal Bhairav is revered as the Kotwal, the guardian, of Kashi. The temple stands in the Bhaironath area of the old city and is one of the most visited shrines of Varanasi.\n\nAccording to the Shiva Purana, when the fifth head of Brahma insulted Lord Shiva out of pride, Kaal Bhairav appeared from Shiva and cut that head off. To be freed of the sin of brahmahatya he wandered from tirth to tirth, and only when he reached Kashi did Brahma\'s skull fall from his hand. That place is honoured as Kapal Mochan Tirth, and it is why Kaal Bhairav is linked with freedom from sin, with justice and with the protection of Kashi.',
 significance:
 'Devotees pray to Baba for protection from fear, obstacles and negativity. Wearing a black thread or Bhairav raksha sutra blessed here is an old tradition. Tuesdays and Sundays are especially crowded, and Kaal Bhairav Ashtami is the main festival.',
 deityDescription:
 'Baba Kaal Bhairav is worshipped with a silver face, seated on his vahana, the dog. Offerings include a mustard-oil diya, black til, flowers and the raksha sutra.',
 mainFestivals: [
 { name: 'Kaal Bhairav Ashtami', when: 'November / December (Margashirsha Krishna Ashtami)' },
 { name: 'Every Tuesday and Sunday', when: 'Weekly' },
 { name: 'Maha Shivaratri', when: 'February / March' },
 ],
 openingHours: {
 morning: 'Opens early morning (around 5:00 AM)',
 afternoon: 'Closes for a few hours after midday',
 evening: 'Reopens late afternoon; closes around 9:30 PM',
 },
 dressCode: KASHI_DRESS,
 howToReach: {
 nearestAirport: `${VARANASI_AIRPORT} (about 24 km)`,
 nearestRailway: 'Varanasi Junction (BSB), about 3 km',
 roadDirections: 'In the Bhaironath / Visheshwarganj lanes near Maidagin. Vehicles stop at Maidagin; the temple is a short walk through the lanes.',
 },
 accommodation: [
 'Hotels around Maidagin and Chowk (1 km)',
 'Guest houses near Dashashwamedh Ghat (2 km)',
 ],
 pujasOffered: [
 { name: 'Kaal Bhairav Raksha Sankalp Puja', price: 751, duration: '45 min', description: 'Sankalp in your name and gotra, flower offering and a prayer for protection before Baba.', spiritualBenefit: 'Protection from fear, obstacles and negativity.' },
 { name: 'Bhairav Raksha Sutra Puja', price: 501, duration: '30 min', description: 'A black raksha sutra is offered before Baba and blessed with mantras, as the temple permits. Add prasad delivery to receive the sutra at home.', spiritualBenefit: 'Baba\'s protection carried with you.' },
 { name: 'Sarson Tel Deepdan', price: 251, duration: '15 min', description: 'A mustard-oil diya lit before Baba in your name.', spiritualBenefit: 'Removal of negativity and good wishes for the family.' },
 { name: 'Kaal Bhairav Ashtak Path', price: 501, duration: '30 min', description: 'Recitation of the Kaal Bhairav Ashtakam with a special sankalp.', spiritualBenefit: 'Courage and freedom from fear.' },
 { name: 'Kaal Bhairav Mantra Jaap & Havan', price: 2100, duration: '2 hours', description: 'Special mantra jaap and havan following the pandit\'s vidhi and the temple\'s permission.', spiritualBenefit: 'Protection and removal of obstacles.' },
 { name: 'Vishesh Bhairav Archana', price: 751, duration: '30 min', description: 'Archana with flowers, black til, oil and other approved puja items.', spiritualBenefit: 'Baba\'s blessings for justice and protection.' },
 ],
 photoCount: 4,
 rules: [
 ...KASHI_RULES,
 'Darshan of Kaal Bhairav is traditionally taken before or after Kashi Vishwanath, as the Kotwal\'s permission to stay in Kashi',
 ],
 nearbyAttractions: [
 'Mahamrityunjay Mahadev Temple, Daranagar (1 km)',
 'Kashi Vishwanath Temple (2 km)',
 'Kapal Mochan Tirth',
 'Dashashwamedh Ghat (2 km)',
 ],
 specialNote: `${KASHI_NOTE} Some traditions make a symbolic madira offering to Baba; Darshya does not sell or arrange it.`,
 faqs: [
 { q: 'Why is Kaal Bhairav called the Kotwal of Kashi?', a: 'Tradition holds that Baba Kaal Bhairav guards the city and that pilgrims need his permission to stay in Kashi, so darshan here is taken along with Kashi Vishwanath.' },
 { q: 'Which day is best for Kaal Bhairav puja?', a: 'Tuesday and Sunday, and above all Kaal Bhairav Ashtami.' },
 ],
 },

 'kamakhya-devi-kamachha': {
 slug: 'kamakhya-devi-kamachha',
 name: 'Maa Kamakhya Temple (Kamachha), Kashi',
 deity: 'Maa Kamakhya Devi',
 deityType: 'Shakti',
 location: 'Varanasi',
 state: 'Uttar Pradesh',
 history:
 'The Kamachha neighbourhood of Varanasi takes its name from Maa Kamakhya, whose temple here is small but deeply loved by the people of Kashi. Local tradition links it to the 64 Yogini tradition and to the ancient Shakti worship of the city. The Batuk Bhairav temple stands close by.',
 significance:
 'Maa Kamakhya is worshipped here as a form of Shakti. Devotees offer red chunri, red hibiscus (gudhal) flowers, sindoor and kumkum for the fulfilment of wishes and the welfare of the family.',
 deityDescription:
 'The goddess is offered red chunri and red cloth, gudhal flowers and red garlands, sindoor and kumkum, coconut, betel nut and paan, fruit and sweets, a ghee diya and dhoop.',
 mainFestivals: [
 { name: 'Sharad Navratri', when: 'September / October' },
 { name: 'Chaitra Navratri', when: 'March / April' },
 { name: 'Ambubachi period', when: 'June' },
 ],
 openingHours: {
 morning: 'Opens early morning (around 5:00 AM)',
 afternoon: 'Short closure around midday',
 evening: 'Evening aarti at sunset; closes around 9:00 PM',
 },
 dressCode: KASHI_DRESS,
 howToReach: {
 nearestAirport: `${VARANASI_AIRPORT} (about 26 km)`,
 nearestRailway: 'Banaras station (BSBS), about 3 km; Varanasi Junction (BSB), about 4 km',
 roadDirections: 'In the Kamachha locality, near the Batuk Bhairav temple. Autos and e-rickshaws reach Kamachha crossing.',
 },
 accommodation: [
 'Hotels around Sigra and Lahurabir (2 km)',
 'Guest houses near Dashashwamedh Ghat (3 km)',
 ],
 pujasOffered: [
 { name: 'Maa Kamakhya Shakti Sankalp Puja', price: 751, duration: '45 min', description: 'Sankalp in your name and gotra with flowers, sindoor and chunri offered to Maa.', spiritualBenefit: 'Strength, fulfilment of wishes and Maa\'s protection.' },
 { name: 'Maa Kamakhya Vishesh Kumkum Archana', price: 501, duration: '30 min', description: 'Kumkum, red flowers and a garland offered at Maa\'s feet.', spiritualBenefit: 'A personal wish placed at the goddess\'s feet.' },
 { name: 'Kamakhya Devi Mantra Jaap', price: 1100, duration: '1 hour', description: 'Mantra jaap by the pandit as per tradition, with your personal sankalp.', spiritualBenefit: 'Devotion and inner strength.' },
 { name: 'Maa Kamakhya Vishesh Havan', price: 2100, duration: '90 min', description: 'Havan in worship of the goddess for the welfare of your family.', spiritualBenefit: 'Welfare and peace of the family.' },
 { name: 'Maa Kamakhya Shringar Puja', price: 1100, duration: '45 min', description: 'Red chunri, garland, sindoor and other approved shringar items offered to Maa.', spiritualBenefit: 'Saubhagya and happiness in married life.' },
 { name: 'Maa Kamakhya & Batuk Bhairav Joint Puja', price: 1500, duration: '90 min', description: 'Worship of Maa Kamakhya together with a sankalp puja at the nearby Batuk Bhairav temple, with the permission of both temples.', spiritualBenefit: 'Blessings of Shakti and Bhairav together.' },
 ],
 photoCount: 4,
 rules: KASHI_RULES,
 nearbyAttractions: [
 'Batuk Bhairav Temple (next door)',
 'Durga Mandir, Durga Kund (2 km)',
 'Sankat Mochan Hanuman Temple (2.5 km)',
 ],
 specialNote: `${KASHI_NOTE} This is the Kamakhya temple of Kashi, not the Kamakhya Shakti Peetha in Guwahati.`,
 faqs: [
 { q: 'Is this the Kamakhya temple of Guwahati?', a: 'No. This is Maa Kamakhya\'s temple in the Kamachha area of Varanasi, a separate and much-loved local shrine.' },
 ],
 },

 'chintamani-ganesh': {
 slug: 'chintamani-ganesh',
 name: 'Shri Chintamani Ganesh Temple, Kashi',
 deity: 'Lord Ganesha (Chintamani Vinayak)',
 deityType: 'Ganesha',
 location: 'Varanasi',
 state: 'Uttar Pradesh',
 history:
 'Chintamani means the divine jewel that fulfils wishes. This form of Ganesha is named in the 56 Vinayak tradition of the Kashi Khand, and local tradition also links the temple near Kedar Ghat with Lambodar Vinayak. The temple is believed to carry a Ganapati worship tradition about 1,500 years old, a belief also noted in a 2021 local news report.',
 significance:
 'Devotees come to Chintamani Ganesh with their wishes and before new beginnings. Many regular devotees bathe at Kedar Ghat and then recite the Ganesh Sahasranama here, and students come for focus and success in studies.',
 deityDescription:
 'Ganesha is believed to face south (dakshinmukhi) here, and is worshipped with Riddhi-Siddhi, Shubh-Labh and Ashtabhuja Devi. He is offered 21 durva blades, modak and laddu, coconut, red flowers, sindoor and haldi, and honey and mishri.',
 mainFestivals: [
 { name: 'Ganesh Chaturthi', when: 'August / September' },
 { name: 'Sankashti Chaturthi', when: 'Every month' },
 { name: 'Every Wednesday', when: 'Weekly' },
 ],
 openingHours: {
 morning: 'Opens early morning (around 5:30 AM)',
 afternoon: 'Short closure around midday',
 evening: 'Evening aarti at sunset; closes around 9:00 PM',
 },
 dressCode: KASHI_DRESS,
 howToReach: {
 nearestAirport: `${VARANASI_AIRPORT} (about 27 km)`,
 nearestRailway: 'Varanasi Junction (BSB), about 5 km; Banaras station (BSBS), about 4 km',
 roadDirections: 'On Kedar Ghat Road (Sonarpura side). E-rickshaws reach Sonarpura; the temple is a short walk towards Kedar Ghat.',
 },
 accommodation: [
 'Guest houses around Kedar Ghat and Harishchandra Ghat',
 'Hotels near Godowlia (1.5 km)',
 ],
 pujasOffered: [
 { name: 'Chintamani Ganesh Manokamna Sankalp Puja', price: 751, duration: '45 min', description: 'Sankalp in your name and gotra, durva offering and modak bhog.', spiritualBenefit: 'Fulfilment of a heartfelt wish.' },
 { name: 'Ganesh Sahasranama Archana', price: 1100, duration: '1 hour', description: 'Special archana with the 1,000 names of Lord Ganesha.', spiritualBenefit: 'Removal of obstacles and Ganesha\'s grace.' },
 { name: 'Ganapati Atharvashirsha Path', price: 751, duration: '45 min', description: 'Recitation of the Ganapati Atharvashirsha.', spiritualBenefit: 'Removal of obstacles, wisdom and spiritual growth.' },
 { name: 'Ganesh Mantra Jaap & Havan', price: 2100, duration: '2 hours', description: 'Ganesh mantra jaap and havan with a special sankalp.', spiritualBenefit: 'Success in new ventures.' },
 { name: 'Vidyarthi Buddhi & Vidya Safalta Puja', price: 1100, duration: '45 min', description: 'Puja for a student\'s education, focus and success in exams.', spiritualBenefit: 'Concentration, memory and success in studies.' },
 ],
 photoCount: 4,
 rules: KASHI_RULES,
 nearbyAttractions: [
 'Kedar Ghat and Kedareshwar Temple',
 'Harishchandra Ghat (0.5 km)',
 'Dashashwamedh Ghat (1.5 km)',
 ],
 specialNote: `${KASHI_NOTE} Not to be confused with the Chintamani temple at Theur (Ashtavinayak) in Maharashtra.`,
 },

 'mahamrityunjay-mahadev': {
 slug: 'mahamrityunjay-mahadev',
 name: 'Shri Mahamrityunjay Mahadev Temple, Kashi',
 deity: 'Lord Shiva (Mahamrityunjay)',
 deityType: 'Shiva',
 location: 'Varanasi',
 state: 'Uttar Pradesh',
 history:
 'Shri Mahamrityunjay Mahadev Temple in the Daranagar area of Kashi is an important temple of Lord Shiva, on the way from Daranagar to Kaal Bhairav. Here Shiva is worshipped in his Mahamrityunjay form, the conqueror of death, who protects devotees from untimely death.\n\nIn the temple grounds is the Dhanvantari Koop, a well also linked with the name Kalodak Koop. Tradition holds that Bhagwan Dhanvantari, the god of Ayurveda, placed the power of his medicines in this well. Devotees drink its water praying for health, and some carry it home for their families.',
 significance:
 'This is the natural home in Kashi for the Mahamrityunjay mantra: devotees come for health, long life and recovery from illness, and for large jaap anushthans such as 51,000 and 1,25,000 (sawa lakh) mantras.',
 deityDescription:
 'Lord Shiva as Mahamrityunjay is offered Gangajal and pure water, milk, panchamrit (curd, ghee, honey), bel patra, dhatura and aak flowers, white flowers and garlands, chandan and bhasma, black til, rudraksha, fruit, sweets and a ghee diya.',
 mainFestivals: [
 { name: 'Maha Shivaratri', when: 'February / March' },
 { name: 'Shravan Somvar', when: 'July / August (every Monday)' },
 { name: 'Dhanteras (Dhanvantari Jayanti)', when: 'October / November' },
 { name: 'Pradosh Vrat', when: 'Twice a month' },
 ],
 openingHours: {
 morning: 'Opens around 4:00 to 4:30 AM; aarti around 5:30 AM',
 afternoon: 'May close for a few hours after midday',
 evening: 'Evening aarti around 6:30 PM; night aarti late in the evening',
 },
 dressCode: KASHI_DRESS,
 howToReach: {
 nearestAirport: `${VARANASI_AIRPORT} (about 24 km)`,
 nearestRailway: 'Varanasi Junction (BSB), about 3 km',
 roadDirections: 'At Daranagar near Maidagin, on the route to Kaal Bhairav. Vehicles stop at Maidagin; walk the last few minutes.',
 },
 accommodation: [
 'Hotels around Maidagin and Chowk (1 km)',
 'Guest houses near Dashashwamedh Ghat (2 km)',
 ],
 pujasOffered: [
 { name: 'Maha Mrityunjay Jaap', price: 2100, duration: '2 hours', description: 'Mahamrityunjay mantra jaap of a fixed count with sankalp in your name and gotra.', spiritualBenefit: 'Health, long life and protection from untimely death.' },
 { name: 'Rudrabhishek at Mahamrityunjay Mahadev', price: 1100, duration: '90 min', description: 'Abhishek with water, milk, panchamrit and bel patra with Vedic chanting.', spiritualBenefit: 'Shiva\'s grace for health and peace.' },
 { name: 'Mahamrityunjay Havan', price: 2100, duration: '90 min', description: 'Ahutis with the Mahamrityunjay mantra and purnahuti.', spiritualBenefit: 'Recovery, strength and long life.' },
 { name: 'Sawa Lakh Mahamrityunjay Jaap', price: 31000, duration: 'Several days (team of pandits)', description: 'Special anushthan of 1,25,000 mantra jaap by an assigned team of pandits, with daily progress updates.', spiritualBenefit: 'The traditional full anushthan for serious illness and long life.' },
 { name: '51,000 Mahamrityunjay Jaap', price: 15000, duration: '2 to 3 days (team of pandits)', description: 'Jaap with a special sankalp in your name or your family\'s.', spiritualBenefit: 'Health and protection for the person named in the sankalp.' },
 ],
 photoCount: 4,
 rules: KASHI_RULES,
 nearbyAttractions: [
 'Dhanvantari Koop (in the temple grounds)',
 'Kaal Bhairav Temple (1 km)',
 'Kashi Vishwanath Temple (2 km)',
 ],
 specialNote: KASHI_NOTE,
 faqs: [
 { q: 'What is the Dhanvantari Koop?', a: 'A well in the temple grounds, also linked with the name Kalodak Koop. Tradition holds that Bhagwan Dhanvantari placed the power of his medicines in it, and devotees take its water praying for health.' },
 { q: 'How long does a sawa lakh jaap take?', a: 'A team of pandits completes 1,25,000 mantras over several days. Our team confirms the start date and the size of the team after booking.' },
 ],
 },

 'lolarkeshwar-mahadev': {
 slug: 'lolarkeshwar-mahadev',
 name: 'Shri Lolarkeshwar Mahadev Temple & Lolark Kund, Kashi',
 deity: 'Lord Shiva (Lolarkeshwar) and Surya (Lolark Aditya)',
 deityType: 'Shiva',
 location: 'Varanasi',
 state: 'Uttar Pradesh',
 history:
 'Shri Lolarkeshwar Mahadev is an ancient Shiva temple in the Shivala-Bhadaini area of Varanasi, beside the famous Lolark Kund. Lolark is said to mean the trembling sun: the reflection of the sun\'s rays on the water of the kund is its mark. The kund is held to be an ancient site from around 1000 CE, and studies of the temple\'s architecture date the Lolarkeshwar shrine to the 18th century.\n\nWhat makes this place special is that the worship of Shiva here is joined with an ancient worship of Surya, as both the Lolark Aditya sun temple and the Lolarkeshwar Mahadev temple stand here.',
 significance:
 'Couples praying for a child come here, and it is believed that bathing in the kund and worshipping here brings the blessing of children. Families also return after a child is born to pray for the baby\'s well-being. On Lolark Shashthi large crowds bathe in the kund.',
 deityDescription:
 'Lolarkeshwar Mahadev is offered Gangajal, milk and panchamrit, bel patra and white flowers. Suryadev is offered arghya from a copper lota, red flowers and lotus, red cloth, and wheat with jaggery.',
 mainFestivals: [
 { name: 'Lolark Shashthi', when: 'August / September (Bhadrapada Shukla Shashthi)' },
 { name: 'Makar Sankranti', when: 'January' },
 { name: 'Chhath', when: 'October / November' },
 { name: 'Shravan Somvar', when: 'July / August' },
 ],
 openingHours: {
 morning: 'Opens early morning (around 5:00 AM)',
 afternoon: 'Short closure around midday',
 evening: 'Evening aarti at sunset; closes around 9:00 PM',
 },
 dressCode: KASHI_DRESS,
 howToReach: {
 nearestAirport: `${VARANASI_AIRPORT} (about 29 km)`,
 nearestRailway: 'Banaras station (BSBS), about 4 km; Varanasi Junction (BSB), about 7 km',
 roadDirections: 'In Bhadaini near Tulsi Ghat, a short walk from Assi Ghat.',
 },
 accommodation: [
 'Hotels and guest houses around Assi Ghat (0.5 km)',
 'Heritage stays on Tulsi and Shivala ghats',
 ],
 pujasOffered: [
 { name: 'Santan Sukh Sankalp Puja', price: 1100, duration: '60 min', description: 'Sankalp in the couple\'s names and gotra, puja of Lolarkeshwar Mahadev and prayers for the blessing of a child.', spiritualBenefit: 'The blessing of children.' },
 { name: 'Rudrabhishek at Lolarkeshwar Mahadev', price: 1100, duration: '90 min', description: 'Shiva abhishek with water, milk, panchamrit and bel patra.', spiritualBenefit: 'Shiva\'s grace and peace in the family.' },
 { name: 'Lolark Aditya Surya Puja', price: 751, duration: '45 min', description: 'Arghya to Suryadev, red flower offering and a sankalp for the family\'s welfare.', spiritualBenefit: 'Health, energy and the family\'s welfare.' },
 { name: 'Santan Gopal Mantra Jaap', price: 2100, duration: '2 hours', description: 'Worship of Shri Krishna as Santan Gopal for the blessing of children. This is a separate Vaishnava jaap performed by our pandit, not a traditional puja of the Lolarkeshwar temple.', spiritualBenefit: 'The blessing of children.' },
 { name: 'Navjat Shishu Mangal Sankalp', price: 1100, duration: '45 min', description: 'Puja for a newborn\'s health, long life and well-being.', spiritualBenefit: 'Health and long life for the child.' },
 { name: 'Lolark Shashthi Vishesh Puja', price: 1500, duration: 'On Lolark Shashthi', description: 'Kund darshan, sankalp, snan and vastra daan on Lolark Shashthi. Opens for booking ahead of the festival.', spiritualBenefit: 'The festival\'s traditional blessing for children.' },
 ],
 photoCount: 4,
 rules: KASHI_RULES,
 nearbyAttractions: [
 'Tulsi Ghat (0.2 km)',
 'Assi Ghat (0.5 km)',
 'Durga Mandir, Durga Kund (1.5 km)',
 'Sankat Mochan Hanuman Temple (1.5 km)',
 ],
 specialNote: KASHI_NOTE,
 faqs: [
 { q: 'When is Lolark Shashthi?', a: 'On Bhadrapada Shukla Shashthi, usually in August or September. The festival puja opens for booking ahead of the date.' },
 ],
 },
};

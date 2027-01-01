/**
 * Every word on the site lives in this file.
 *
 * All claims trace to the team's own sources — nothing here is invented:
 *   [brief] kickoff message, 2026-11-30: newly formed Bay Area student team,
 *           FRC background, competing in the MATE ROV Competition
 *   [org]   github.com/maelstrom-robotics organization profile
 *   [old]   the previous Astro site in this repo's git history
 *           (src/data/site.ts and its pages, Nov 2026)
 *   [rules] ../float/docs/rules.md — the team's summary of MATE's
 *           2027 Floats! Preview Mission (RANGER), with page numbers
 *   [cad]   assets/Float.obj (Onshape export, sent by the team 2026-12-22;
 *           559 mm tall, 76 mm wide); unnamed parts identified by the team
 *           on 2026-11-30
 *   [rov]   assets/Main Assembly (2).glb — the team's ROV CAD (added
 *           2026-11-30); shown as-is, no part labels (parts not yet
 *           identified by the team)
 *   [sponsor] StepperOnline's sponsorship email and the team, 2026-12-01:
 *           StepperOnline gives the team a 10% discount on its products
 *           (a discount, not donated parts). Kept general for now.
 *   [nepi]  the team, 2026-12-22: NEPI by Numurus is a sponsor. What they
 *           are giving isn't confirmed yet, so the site doesn't say; it only
 *           says what the company does, from nepi.com (read the same day).
 *   [tiers] the team's sponsor tier table, 2027-01-01 (names, amounts and what
 *           each one gets). It replaces the old "What you get" list.
 *   [team]  team email address, given by the team 2026-12-01
 *
 * Decisions from the 2026-11-30 interview: no simulator data, no member
 * names, sponsors first. 2026-12-01: sponsors shown high on the page
 * (hero + right after "Who we are"), not at the bottom. 2026-12-04: the
 * ROV gets its own section again (with a nav link), right after Sponsors.
 * 2026-12-22: the main buttons say "Contact us" (were "Become a sponsor")
 * and go straight to the form. Later that day: design refresh. The words
 * are the same facts; the strongest line of each section now stands on its
 * own (`statement`) with the rest under it. NEPI by Numurus added.
 * If a fact changes, change it here — the page has no other copy.
 */

export const site = {
  name: 'Maelstrom Robotics',
  school: 'The Quarry Lane School', // [old] [org]
  /**
   * Team inbox for the contact form and the footer. If it's ever emptied,
   * the form switches off and the Sponsors section points people to GitHub.
   */
  contactEmail: 'maelstromrobotics03@gmail.com', // [team]
  github: 'https://github.com/maelstrom-robotics', // [org]
  mateUrl: 'https://materovcompetition.org/2027', // [old]
  year: 2026,
}

export const nav = {
  links: [
    { label: 'Sponsors', href: '#support' },
    { label: 'The ROV', href: '#rov' },
    { label: 'The float', href: '#float' },
    { label: 'Mission', href: '#mission' },
    { label: 'Season', href: '#season' },
    { label: 'Crews', href: '#crews' },
  ],
  cta: { label: 'Contact us', href: '#contact' },
}

/**
 * The page is a dive: each section sits at a depth on the gauge.
 * Depths are MATE's float-mission numbers [rules]: hold at 2.0 m
 * (1.67–2.33 m band), bottom at 4.0 m, readings every 0.5 m.
 */
export const depths = {
  max: 4.0,
  hold: 2.0,
  holdBand: [1.67, 2.33] as const,
  step: 0.5,
}

export const sections = [
  { id: 'top', label: 'Surface', depth: [0, 0.5] },
  { id: 'origin', label: 'Who we are', depth: [0.5, 1.1] },
  { id: 'support', label: 'Sponsors', depth: [1.1, 1.4] },
  { id: 'rov', label: 'The ROV', depth: [1.4, 1.67] },
  { id: 'float', label: 'The float', depth: [1.67, 2.33] },
  { id: 'mission', label: 'Mission', depth: [2.33, 3.0] },
  { id: 'season', label: 'Season', depth: [3.0, 3.5] },
  { id: 'crews', label: 'Crews', depth: [3.5, 4.0] },
] as const

export const hero = {
  title: ['Maelstrom', 'Robotics'],
  lead: 'A rookie underwater robotics team at The Quarry Lane School in the Bay Area.', // [org] [brief]
  body: 'This season we’re building our first ROV and a float that dives on its own, for the 2027 MATE ROV Competition.', // [org] [old]
  primary: { label: 'Contact us', href: '#contact' },
  secondary: { label: 'Join the team', href: '#crews' },
  caption: 'Our ROV and float, straight from the CAD. Shown to scale.', // [cad] [rov]: both drawn in millimetres
  sponsorLabel: 'Sponsored by',
}

/**
 * Sponsor tiers, smallest first. `adds` is what's new in each one; the page
 * puts "Everything in …, plus" in front. Each has a drawing of the same name
 * in scripts/lineart.ts.
 */
export const tiers = [
  { id: 'ripple', name: 'Ripple', amount: '$50 to $249', adds: 'Your name on our website’s sponsor page.' },
  { id: 'wave', name: 'Wave', amount: '$250+', adds: 'your name in our technical report and an Instagram thank-you.' },
  { id: 'typhoon', name: 'Typhoon', amount: '$750+', adds: 'your logo on the ROV and float, our team shirts and our pit banner.' },
  { id: 'hurricane', name: 'Hurricane', amount: '$2,000+', adds: 'large logo placement, a mention in our competition presentation and build-season updates.' },
  {
    id: 'maelstrom',
    name: 'Maelstrom',
    amount: '$5,000+',
    adds: 'title-sponsor placement, a team demo at your office or event, and co-branding on our Currents outreach program.',
  },
] as const // [tiers]

type Sponsor = {
  name: string
  /** One of the tiers; 'pending' until it's settled; left out if no tier fits (a discount, say). */
  tier?: (typeof tiers)[number]['id'] | 'pending'
  url?: string
  domain?: string
  /** Left out: their name is shown instead. `ground`: the logo's own background colour, for logos that only work on dark. */
  logo?: { src: string; width: number; height: number; ground?: string }
  /** What they give us or, until that's confirmed, what they do. */
  support?: string
  /** More about it, if it needs explaining. */
  more?: string
}
/** Sponsors: grouped by tier at the top of the Sponsors section; the ones with logos are on the first screen too.
 *  Logos: drop the file in assets/sponsors/, run npm run sponsors. */
export const sponsors: Sponsor[] = [
  {
    name: 'StepperOnline',
    url: 'https://www.omc-stepperonline.com/',
    domain: 'omc-stepperonline.com',
    logo: { src: '/sponsors/stepperonline.webp', width: 1152, height: 199 },
    support: 'StepperOnline gives our team a 10% discount on its products.', // [sponsor]
  },
  {
    name: 'NEPI by Numurus',
    tier: 'pending',
    url: 'https://nepi.com/',
    domain: 'nepi.com',
    logo: { src: '/sponsors/nepi-by-numurus.webp', width: 1010, height: 378, ground: '#0e120b' },
    support: 'Numurus makes NEPI, a software platform for robots, drones and other smart machines.', // [nepi]
    more: 'It connects their sensors, runs AI on the data and triggers what they do next. It’s already at work underwater, at sea and on working vessels.', // [nepi]
  },
]

export const origin = {
  title: ['From', 'scratch'],
  statement:
    'We started this fall with a goal and not much else: design, build and pilot an underwater robot from scratch, and take it to the MATE ROV Competition.', // [old]
  body: 'We come from FRC, and underwater is new for all of us. No robot yet. Big plans.', // [brief] [old]
}

export const rov = {
  title: ['The ROV'], // [old] robot page
  statement: 'It has to see, grab, turn, plug in and carry, all underwater.', // [old] robot page
  lead: 'Our main robot, flown from the pool deck through a tether. We’re aiming small and light, because MATE rewards it.', // [old] robot page
  jobsLabel: 'This season', // [old] home page
  jobs: 'Our ROV has to replant seagrass, catch a tool before it hits the bottom, and dock cargo in the pool.', // [old] home page
  note: 'Straight from our CAD. Still in design.', // [rov]; [old] roadmap: Design is the current stage
  viewer: {
    label: 'The ROV in 3D. Use the arrow keys to turn it, plus and minus to zoom.',
    hint: 'Drag to turn',
    failed: 'The 3D view couldn’t load.',
    /** Ids match VIEWS in src/islands/RovViewer.tsx. Directions only: the parts aren’t named yet. */
    views: {
      label: 'View',
      options: [
        { value: 'corner', label: 'Corner' },
        { value: 'side', label: 'Side' },
        { value: 'top', label: 'Top' },
        { value: 'below', label: 'Below' },
      ],
    },
  },
}

export const float = {
  title: ['The float'],
  statement: 'No tether. No propellers.', // [old]
  lead: 'Our second robot changes its own buoyancy to dive, holds depth, and sends its readings back when it surfaces.', // [old]
  note: 'From our CAD, December 2026. Still in design.', // [cad]
  specs: [
    { label: 'Height', value: 559, unit: 'mm', note: 'MATE allows under 600' }, // [cad] [rules p.9–14]
    { label: 'Width', value: 76, unit: 'mm', note: 'MATE allows under 180' }, // [cad] [rules]
    { label: 'Syringes', value: 2, unit: '', note: 'the buoyancy engine' }, // [cad]
    { label: 'Tether', text: 'None', note: 'no thrusters or cameras either' }, // [rules]
  ],
  /** Hotspots, top of the float to the bottom. Ids match src/three/floatRig.ts. */
  parts: [
    {
      id: 'sensor',
      name: 'Depth sensor',
      body: 'A pressure sensor in the top cap. MATE measures depth at the top of the float.', // [cad] [rules p.4–5]
    },
    {
      id: 'penetrator',
      name: 'Bulkhead penetrator',
      body: 'A sealed pass-through for a cable in the top cap.', // [cad]
    },
    {
      id: 'light',
      name: 'Light sensor',
      body: 'Light is one of the readings MATE asks for on the way up.', // [cad] [rules p.5–6]
    },
    {
      id: 'battery',
      name: 'Battery pack',
      body: 'Onboard power only. MATE caps it at 12\u00a0V and 5\u00a0A, NiMH or AGM.', // team-confirmed [rules p.11]
    },
    {
      id: 'motor',
      name: 'Motor',
      body: 'Drives the syringe plungers in and out.', // team-confirmed
    },
    {
      id: 'syringes',
      name: 'Two syringes',
      body: 'The buoyancy engine. Taking in water makes the float heavier so it sinks; pushing it out lets it rise.', // [cad] [old]
    },
    {
      id: 'frame',
      name: 'Internal frame',
      body: 'Holds the stack together inside the tube.', // team-confirmed
    },
    {
      id: 'caps',
      name: 'End caps',
      body: 'Seal both ends of the 76 mm tube.', // [cad]
    },
    {
      id: 'ballast',
      name: 'Ballast',
      body: 'The weight at the very bottom of the float.', // [cad] named and placed there in the CAD
    },
  ],
  partsLabel: 'Parts of the float, top to bottom',
  indexLabel: 'Jump to a part',
  viewer: {
    label: 'The float in 3D. Use the left and right arrow keys to turn it.',
    hint: 'Drag to turn',
    failed: 'The 3D view couldn’t load. The parts are listed here.',
  },
}

export const mission = {
  title: ['The mission'],
  statement: 'This season MATE is sending teams from the deep sea to outer space.', // [old]
  dive: {
    title: 'What our float has to do, twice', // [rules p.4]
    caption: 'Drawn from MATE’s 2027 Floats! rules for RANGER teams. Depth to scale, time not.', // [rules]
    phases: [
      { id: 'packet', label: 'Send a packet first', note: 'From the water, before diving' }, // [rules p.4]
      { id: 'sink', label: 'Sink', note: 'No thrusters allowed' }, // [rules p.9–14]
      { id: 'hold', label: 'Hold 2.0\u00a0m for 30\u00a0s', note: '7 packets, 5\u00a0s apart, between 1.67 and 2.33\u00a0m' }, // [rules p.5]
      { id: 'deep', label: 'Down to 4.0\u00a0m', note: 'Touching the floor costs points' }, // [rules p.5]
      { id: 'rise', label: 'Rise, reading every 0.5\u00a0m', note: 'Depth, temperature and light' }, // [rules p.5–6]
      { id: 'surface', label: 'Break the surface', note: 'Then do it all again' }, // [rules p.4–5]
    ],
    packetLabel: 'MATE’s example data packet',
    packet: 'EX01 1:51:42 UTC 9.8 kpa 1.00 meters 23.6oC 0.546 V', // [rules p.4]
  },
  tasks: [
    {
      tag: 'Task 1',
      name: 'Zone Defense',
      pitch: 'Defend the Pacific coast.',
      body: 'Restore a seagrass bed, trap invasive green crabs, and reconnect a seafloor observatory, all by remote control.',
    }, // [old]
    {
      tag: 'Task 2',
      name: 'Zero-G Training Camp',
      pitch: 'The pool becomes orbit.',
      body: 'Swap a damaged solar panel, catch a dropped tool mid-fall, plot a hurricane, and dock a cargo payload, ideally on autopilot.',
    }, // [old]
    {
      tag: 'Task 3',
      name: 'MATE Floats!',
      pitch: 'A second robot, no tether.',
      body: 'Our float dives by itself, holds 2 meters, goes down to 4, and reports temperature and light all the way back up.',
    }, // [old], depths per [rules]
  ],
}

export const season = {
  title: ['Road to', 'Worlds'], // [old]
  stops: [
    { name: 'Design', when: 'Fall 2026', now: true },
    { name: 'Build', when: 'Winter 2026–27' },
    { name: 'Test', when: 'Early 2027' },
    { name: 'Regional', when: 'Spring 2027' },
    { name: 'Worlds', when: 'June 24–26, 2027', where: 'Federal Way, WA' },
  ], // [old]
  here: 'We are here', // [old]
  link: { label: 'About the MATE ROV Competition', href: site.mateUrl }, // [old]
}

export const crews = {
  title: ['The crews'], // [old]
  statement: 'Four crews, one goal.', // [old]
  lead: `Students at ${site.school} who decided to build an underwater robot.`, // [old]
  list: [
    {
      name: 'Software',
      line: 'Pilot controls, cameras, and the code that lets our robots see and act on their own.',
      does: ['Topside control and camera views', 'Vision for species ID and docking', 'Float firmware and live data graphs'],
    },
    {
      name: 'Electrical',
      line: 'Power, wiring, and keeping everything dry at depth.',
      does: ['12 V power system and fusing', 'Tether and connectors', 'The float’s battery pack'],
    },
    {
      name: 'Hardware & Design',
      line: 'CAD, frame, thrusters, and the tools that grab, turn, and plug in underwater.',
      does: ['Frame and thruster layout in CAD', 'Gripper and mission tools', 'Waterproof enclosures'],
    },
    {
      name: 'Outreach',
      line: 'Sponsors, grants, our competition display, and getting the word out.',
      does: ['Sponsor and grant applications', 'Marketing display and spec sheet', 'Community events'],
    },
  ], // [old]
  how: 'Each crew owns its part of the robot. The big calls, like frame size and how the float dives, we make together. Then we write down why, because the judges ask.', // [old]
  join: {
    title: 'Join the crew', // [old]
    lead: `Open to every student at ${site.school}. No experience needed: it’s our first season too.`, // [old]
    steps: [
      { title: 'Talk to us.', body: 'Find any Maelstrom member at school and say you want in.' },
      { title: 'Come to a meeting.', body: 'We’ll get you into the team chat and the next session.' },
      { title: 'Pick a crew.', body: 'Try a couple, then stick with the one you like. Crossing over is normal.' },
    ], // [old]
    /** Goes to the contact form with "Joining" already chosen. */
    cta: { label: 'Ask about joining', href: '#contact', topic: 'join' },
  },
}

export const support = {
  title: ['Our sponsors'],
  confirmed: 'Confirmed', // sponsors with no tier
  pending: 'Pending', // also used on the first screen
  thanks: 'Thank you for backing our first season.',
  tiers: {
    title: ['Sponsor tiers'],
    lead: 'Companies, families and local businesses are all welcome, and every amount helps.', // [old]
    plus: (tier: string) => `Everything in ${tier}, plus`, // [tiers]
  },
  pitch: {
    title: ['Help us get', 'in the water'], // [old]
    lead: 'We’re a first-year team building our first underwater robot from scratch. Your support goes straight into the water.', // [old]
  },
  funding: {
    title: 'Where it goes',
    items: [
      'Thrusters, enclosures, and cameras for our first ROV',
      'Sensors, batteries, and a radio for the float',
      'Materials for practice mission props',
      'Competition entry, and travel if we qualify for Worlds',
    ],
  }, // [old]
  contact: {
    title: 'Contact us', // where every "Contact us" button lands
    offline: `Talk to any Maelstrom member at ${site.school} and we’ll get back to you fast.`, // [old]
    githubLabel: 'See our code on GitHub',
    form: {
      intro: 'Tell us a little about yourself and your email app will open with the message ready to send.',
      name: 'Your name',
      email: 'Your email',
      org: 'Company or organization (optional)',
      topic: 'I’m interested in',
      /** `label` is on the button, `subject` starts the email's subject line. */
      topics: [
        { value: 'sponsor', label: 'Sponsoring', subject: 'Sponsoring the team' },
        { value: 'join', label: 'Joining', subject: 'Joining the team' },
        { value: 'other', label: 'Something else', subject: 'Something else' },
      ],
      message: 'Message',
      submit: 'Open it in my email app',
      sentTitle: 'Your email is ready.',
      sentBody: 'Your email app should have opened with the message filled in. If it didn’t, write to us at',
      again: 'Write another',
      errors: {
        name: 'Add your name so we know who’s writing.',
        email: 'Add an email address so we can reply.',
        emailFormat: 'That email address is missing something, like the @ or the domain.',
        message: 'Add a short message.',
      },
    },
  },
}

export const footer = {
  links: [
    { label: 'MATE ROV Competition', href: site.mateUrl },
    { label: 'GitHub', href: site.github },
  ],
  surface: 'Back to the surface',
  copyright: `© ${site.year} ${site.name}`,
}

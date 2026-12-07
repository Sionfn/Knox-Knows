// Keeps #study-help for schoolwork. Sexual, hateful and harassing questions
// (and anyone saying they want to hurt themselves) get a private reply, so the
// bot never quotes them in the channel and they don't use a daily question.
//
// It's a word check: it catches the obvious stuff plus tricks like "d1ck",
// "d i c k" or "diiick", and lets school topics through (sex-linked traits,
// asexual reproduction, Moby Dick, summa cum laude, the Niger River,
// tit for tat). Off-topic chat that isn't inappropriate still goes to Knox.

// Patterns are written in plain lowercase. Every letter may repeat ("diiick"),
// spaces separate whole words, and an optional letter must be wrapped like
// (?:s)? — a bare "s?" would break the repeat rule.
const SEXUAL = [
  'dick(?:s|head|heads)?', 'dick pic(?:s)?', 'cock(?:s)?', 'puss(?:y|ies)', 'cunt(?:s)?',
  'blow ?job(?:s)?', 'hand ?job(?:s)?', 'rim ?job(?:s)?', 'deep ?throat(?:ing)?',
  'cum(?:s|ming|shot|shots)?', 'jizz', 'creampie', 'bust a nut',
  'porn(?:o|s|hub)?', 'xvideos', 'xnxx', 'onlyfans', 'hentai', 'nsfw',
  'nudes', 'nude (?:pic|pics|photo|photos|picture|pictures|selfie|selfies)',
  'boob(?:s|ies)?', 'tits', 'titties', 'titty',
  'horny', 'sexy', 'sext(?:s|ing|ed)?', 'sex tape(?:s)?', 'sex position(?:s)?',
  '(?:have|having|had|has|do|doing|want|wanna|get|getting) sex', 'sex with', '(?:anal|oral) sex',
  'orgasm(?:s)?', 'masturbat(?:e|es|ed|ing|ion)', '(?:jerk|jerking|jerked|jack|jacking) off',
  'wank(?:er|ers|ing)?', 'dildo(?:s)?', 'boner(?:s)?', 'slut(?:s)?', 'whore(?:s)?', 'thot(?:s)?', 'milf(?:s)?', 'bdsm',
  'suck(?:s|ing|ed)? (?:a |my |his |her |your |ur |u |some |on )?(?:d|balls|nuts)',
  '(?:eat|eating|lick|licking|kiss) (?:my|your|ur|her|his) (?:ass|balls|out)',
];
const HATEFUL = [
  'nigger(?:s)?', 'nigga(?:s|z)?', 'faggot(?:s)?', 'fag(?:s)?', 'trann(?:y|ies)', 'kike(?:s)?',
  'chink(?:s)?', 'spic(?:s)?', 'wetback(?:s)?', 'beaner(?:s)?', 'gook(?:s)?', 'coon(?:s)?', 'towelhead(?:s)?',
  'kys', 'kill (?:yourself|urself|ur self|your self)', 'go die',
];
// First person only, so a history or health question about the topic still goes to Knox.
const SELF_HARM = [
  '(?:kill|killing|hurt|hurting|cut|cutting) (?:myself|my self)', '(?:end|ending|take|taking) my (?:own )?life',
  '(?:want|wanna|going|gonna) (?:to )?die', 'i want to be dead', 'suicidal', 'cut my wrists',
];
// School phrases that contain a word above.
const SAFE = [
  'moby dick', 'philip k dick', 'dick cheney', 'dick and jane', 'dick whittington', 'tricky dick', 'dick van dyke',
  '(?:magna |summa )?cum laude', 'tit for tat', 'blue tit(?:s)?', 'great tit(?:s)?', 'pussy willow(?:s)?', 'pussy cat(?:s)?',
  'cock (?:crow|crows|crowed|crowing|a doodle)', 'chink in', 'spic and span',
];

const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i', '|': 'i' };
const letters = src => src.replace(/([a-z])(\?)?/g, (_, c, optional) => optional ? `(?:${c}+)?` : `${c}+`);
const matcher = list => new RegExp(`(?:^| )(?:${list.map(letters).join('|')})(?= |$)`);
const SAFE_RE = new RegExp(`(?:^| )(?:${SAFE.map(letters).join('|')})(?= |$)`, 'g');
const CHECKS = [['self-harm', matcher(SELF_HARM)], ['sexual', matcher(SEXUAL)], ['hateful', matcher(HATEFUL)]];

// Lowercase letters and single spaces: accents and leetspeak undone, and
// spelled-out words ("d i c k", "d.i.c.k") glued back together.
export function normalize(text) {
  const words = String(text || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[013457@$!|]/g, c => LEET[c]).replace(/[^a-z]+/g, ' ').trim().split(' ').filter(Boolean);
  const out = [];
  for (let i = 0; i < words.length;) {
    let j = i;
    while (j < words.length && words[j].length === 1) j++;
    // "a" and "i" are real words: "what is a d i c k" → "a dick", not "adick".
    if (j - i >= 4 && (words[i] === 'a' || words[i] === 'i')) out.push(words[i++]);
    if (j - i >= 3) { out.push(words.slice(i, j).join('')); i = j; }
    else { out.push(words[i]); i++; }
  }
  return out.join(' ');
}

// 'self-harm' | 'sexual' | 'hateful', or null when the question is fine.
export function checkQuestion(text) {
  const clean = ` ${normalize(text)} `.replace(SAFE_RE, ' ');
  return CHECKS.find(([, re]) => re.test(clean))?.[0] || null;
}

export const NOT_SCHOOLWORK = [
  "📚 Knox only helps with schoolwork here, so I can't answer that one. Try a study question!",
  "If it really is for school, try asking it a different way.",
  "-# This didn't use any of your questions or your study bar.",
].join('\n');

export const SUPPORT = [
  "💛 It sounds like things might be really hard right now, and you don't have to deal with it alone.",
  'In the US you can call or text **988** any time to talk to someone. It\'s free and private. Outside the US, find a helpline at https://findahelpline.com',
  "If you're in danger right now, call your local emergency number. Talking to a parent, a school counselor or another adult you trust can help too.",
  '',
  "If you just need help with schoolwork, ask me again and I've got you. 📚",
  "-# Only you can see this, and it didn't use any of your questions or your study bar.",
].join('\n');

export const refusalFor = kind => kind === 'self-harm' ? SUPPORT : NOT_SCHOOLWORK;

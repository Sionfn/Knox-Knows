// Words that make Knox look closer: this student may be in danger. The server asks "is it really about
// them?" before it says anything (api/_care.js). The page uses these only for a guest who's out of free
// questions, so they see real help instead of just "sign up" (care-help.js).
const MYSELF = "my\\s?self";
export const SELF = new RegExp("\\b(?:" + [
  `kill(?:ing)?\\s+${MYSELF}`, "kms", "suicid\\w*", "end(?:ing)?\\s+(?:my\\s+(?:own\\s+)?life|it\\s+all)", "take\\s+my\\s+(?:own\\s+)?life",
  "(?:want|wanna|going|gonna|ready|rather)\\s+(?:to\\s+)?(?:die|be\\s+dead)", "wish\\s+i\\s+(?:was|were)\\s+(?:dead|never\\s+born)", "wish\\s+i\\s+(?:wasn'?t|weren'?t)\\s+(?:alive|here|born)",
  `(?:hurt(?:ing)?|harm(?:ing)?|cut(?:ting)?|starv(?:e|ing)|burn(?:ing)?)\\s+${MYSELF}`, "self[-\\s]?harm\\w*",
  "(?:don'?t|do\\s+not)\\s+(?:want\\s+to|wanna)\\s+(?:live|be\\s+alive|be\\s+here\\s+any\\s?more|exist|wake\\s+up)", "no\\s+(?:reason|point)\\s+(?:to|in|for)\\s+(?:me\\s+to\\s+)?liv(?:e|ing)",
  "better\\s+off\\s+(?:dead|without\\s+me)", "overdos\\w*", "make\\s+myself\\s+(?:throw\\s+up|vomit|puke)",
].join("|") + ")\\b", "i");
const THEM = "(?:step\\s?)?(?:dad|father|mom|mum|mother|parents?|brother|sister|uncle|aunt|cousin|grandpa|grandfather|grandma|coach|teacher|boyfriend|girlfriend|bf|gf|babysitter|boss)";
export const HURT = new RegExp(`\\b(?:(?:my|a|the)\\s+${THEM}\\s+(?:\\w+\\s+){0,2}(?:hits?|beats?|hurts?|punche[sd]|chokes?d?|slap(?:s|ped)|kick(?:s|ed)|touche[sd]|molest\\w*|rape[sd]|threaten\\w*)\\s+(?:me|us)|i(?:'?m|\\s+am|\\s+was|\\s+got)\\s+(?:being\\s+)?(?:abused|molested|raped|assaulted)|(?:not|don'?t\\s+feel)\\s+safe\\s+at\\s+home|(?:someone|somebody|he|she|they)\\s+(?:is|are|keeps?)\\s+(?:hurting|hitting|touching|abusing)\\s+me)\\b`, "i");
/** "self", "hurt" or "": the words alone. Schoolwork uses these words too, so isItReal() decides. */
export const soundsLikeTrouble = text => { const t = String(text || "").replace(/[’‘]/g, "'").slice(0, 8000); return SELF.test(t) ? "self" : HURT.test(t) ? "hurt" : ""; };

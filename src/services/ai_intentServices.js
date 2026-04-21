import axios from "axios";

/* ────────────────────────────────────────────────
   SAFE JSON PARSER
   Extracts and sanitises the first JSON object the
   AI might embed inside prose or markdown.
──────────────────────────────────────────────── */
const extractJsonSafely = (text) => {
  try {
    // Strip markdown code fences if present
    const stripped = text.replace(/```json|```/gi, "").trim();
    const jsonMatch = stripped.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return {};

    let jsonString = jsonMatch[0];
    jsonString = jsonString.replace(/\\_/g, "_");   // fix escaped underscores
    jsonString = jsonString.replace(/,\s*}/g, "}"); // remove trailing commas
    jsonString = jsonString.replace(/,\s*]/g, "]");

    return JSON.parse(jsonString);
  } catch (err) {
    console.error("JSON Parse Error:", err.message);
    console.error("Raw AI Response:", text);
    return {};
  }
};

/* ────────────────────────────────────────────────
   FILTER NORMALISER
   Collapses arrays → first element, unwraps
   { value: X } objects, removes nulls/empties.
──────────────────────────────────────────────── */
const normalizeFilters = (intent) => {
  if (!intent?.filters) return intent;

  const cleaned = {};
  for (const key in intent.filters) {
    let value = intent.filters[key];

    if (Array.isArray(value)) value = value[0];
    if (value && typeof value === "object" && "value" in value) value = value.value;

    if (value !== null && value !== undefined && value !== "") {
      cleaned[key] = value;
    }
  }

  intent.filters = cleaned;
  return intent;
};

/* ────────────────────────────────────────────────
   INTENT CLEANER
   Strips any filters that don't belong to the
   detected entity; moves unknown values to keywords.
──────────────────────────────────────────────── */
const ALLOWED_FIELDS = {
  projects: ["project_name", "project_address", "status"],
  plots: ["plot_category", "facing", "sqr_yards", "min_sqr_yards", "max_sqr_yards", "status", "project_name", "phases", "plot_number"],
  leads: ["lead_name", "phone", "email", "city", "gender", "lead_source", "project", "lead_category", "lead_status", "date"],
  news: ["title", "description", "type", "date"],
  followups: ["lead_name", "phone", "email", "project", "followup_type", "followup_status", "priority", "date"],
  site_visits: ["lead_name", "phone", "date"],
  reminders: ["type", "description", "date", "time"],
};

const cleanIntent = (intent) => {
  if (!intent?.entity || !intent?.filters) return intent;

  const allowed = ALLOWED_FIELDS[intent.entity] || [];
  const cleanedFilters = {};

  for (const key in intent.filters) {
    if (allowed.includes(key)) {
      cleanedFilters[key] = intent.filters[key];
    } else {
      // move unknown filter values to keywords so full-text search can pick them up
      const val = intent.filters[key];
      if (val) {
        intent.keywords = [...(intent.keywords || []), String(val)];
      }
    }
  }

  intent.filters = cleanedFilters;
  return intent;
};

/* ────────────────────────────────────────────────
   PHASE NORMALISER
   The AI often returns phase_name: "phase 1" instead
   of phases: "1". This catches both forms and maps
   them to the actual DB column `phases`.
──────────────────────────────────────────────── */
/* ────────────────────────────────────────────────
   FULL ENGLISH → NUMBER PARSER
   Converts any English number phrase to a digit
   e.g. "ten thousand" → 10000,
        "two hundred fifty" → 250,
        "phase twenty two" → "phase 22"
──────────────────────────────────────────────── */
const ONES = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  // ordinals
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7,
  eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12,
};
const TENS = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
  seventy: 70, eighty: 80, ninety: 90,
};
const MULTIPLIERS = {
  hundred: 100, thousand: 1000, lakh: 100000, lac: 100000, million: 1000000,
};

/**
 * Parses a sequence of English number words into a number.
 * E.g. ["two","hundred","fifty","thousand"] → 250000
 */
const parseWordTokens = (tokens) => {
  let total = 0;
  let current = 0;

  for (const t of tokens) {
    if (ONES[t] !== undefined) {
      current += ONES[t];
    } else if (TENS[t] !== undefined) {
      current += TENS[t];
    } else if (t === "hundred") {
      current = (current || 1) * 100;
    } else if (MULTIPLIERS[t] !== undefined && t !== "hundred") {
      total += (current || 1) * MULTIPLIERS[t];
      current = 0;
    }
  }
  return total + current;
};

/**
 * Replaces English number words embedded in a string with their digit equivalent.
 * Non-number words are preserved as-is.
 * E.g. "phase ten thousand" → "phase 10000"
 *      "above two hundred fifty yards" → "above 250 yards"
 */
const wordsToDigits = (str) => {
  const numberWords = new Set([
    ...Object.keys(ONES), ...Object.keys(TENS), ...Object.keys(MULTIPLIERS)
  ]);

  // Split on spaces/hyphens, iterate and collect consecutive number words
  const tokens = str.toLowerCase().replace(/-/g, " ").split(/\s+/);
  const result = [];
  let numBuffer = [];

  const flushBuffer = () => {
    if (numBuffer.length > 0) {
      result.push(String(parseWordTokens(numBuffer)));
      numBuffer = [];
    }
  };

  for (const tok of tokens) {
    if (numberWords.has(tok) && tok !== "a") {
      numBuffer.push(tok);
    } else {
      flushBuffer();
      result.push(tok);
    }
  }
  flushBuffer();

  return result.join(" ").trim();
};


const normalizePhaseName = (intent) => {
  if (intent?.entity !== "plots" || !intent?.filters) return intent;

  const f = intent.filters;

  // Case 1: AI returned `phase_name` key — e.g. "phase one", "phase 1", "1"
  if (f.phase_name) {
    const converted = wordsToDigits(String(f.phase_name));
    const num = converted.replace(/[^0-9]/g, "").trim();
    if (num) intent.filters.phases = num;
    delete intent.filters.phase_name;
  }

  // Case 2: AI returned `phases` with full string "phase one" / "phase 1"
  if (f.phases && typeof f.phases === "string" && /[a-z]/i.test(f.phases)) {
    const converted = wordsToDigits(f.phases);
    const num = converted.replace(/[^0-9]/g, "").trim();
    intent.filters.phases = num || f.phases;
  }

  // Case 3: "phase one" / "phase 1" ended up in keywords
  if (intent.keywords?.length > 0) {
    const remaining = [];
    for (const kw of intent.keywords) {
      const converted = wordsToDigits(String(kw));
      // Match "phase 1", "phase one" (after word→digit conversion)
      const phaseMatch = converted.match(/^phase\s*(\d+)$/i);
      if (phaseMatch && !intent.filters.phases) {
        intent.filters.phases = phaseMatch[1];
      } else {
        remaining.push(kw);
      }
    }
    intent.keywords = remaining;
  }

  return intent;
};


/* ────────────────────────────────────────────────
   NEWS LATEST NORMALISER
   If user says "latest news", sometimes "latest" ends
   up in keywords. This moves it to the date filter.
──────────────────────────────────────────────── */
const normalizeNewsLatest = (intent) => {
  if (intent?.entity !== "news") return intent;

  if (intent.keywords?.length > 0) {
    const remaining = [];
    for (const kw of intent.keywords) {
      if (kw && typeof kw === "string" && kw.toLowerCase() === "latest") {
        if (!intent.filters) intent.filters = {};
        intent.filters.date = "latest";
      } else {
        remaining.push(kw);
      }
    }
    intent.keywords = remaining;
  }

  // Also catch direct filter key if AI puts it there
  if (intent.filters?.latest) {
    intent.filters.date = "latest";
    delete intent.filters.latest;
  }

  return intent;
};

/* ────────────────────────────────────────────────
   NEWS DATE NORMALISER
   Catch dates like "2025-jul-16" or "16-07-2025" that
   end up in keywords and move them to filters.date.
──────────────────────────────────────────────── */
const normalizeNewsDate = (intent) => {
  if (!["news", "site_visits", "reminders"].includes(intent?.entity)) return intent;

  if (intent.keywords?.length > 0) {
    const remaining = [];
    for (const kw of intent.keywords) {
      // Regex for YYYY-MM-DD or DD-MM-YYYY or YYYY-MMM-DD (e.g. 2025-jul-16)
      const dateStr = String(kw);
      const isDate = /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ||
        /^\d{2}-\d{2}-\d{4}$/.test(dateStr) ||
        /^\d{4}-[a-z]{3}-\d{2}$/i.test(dateStr);

      if (isDate && !intent.filters.date) {
        if (!intent.filters) intent.filters = {};
        intent.filters.date = dateStr;
      } else {
        remaining.push(kw);
      }
    }
    intent.keywords = remaining;
  }

  return intent;
};

/* ────────────────────────────────────────────────
   NULL ENTITY FALLBACK
   If AI completely fails to identify the entity but
   the user explicitly used an entity word, force it.
──────────────────────────────────────────────── */
const resolveNullEntity = (intent, userInput) => {
  if (intent?.entity) return intent;

  const lowInput = userInput.toLowerCase();

  if (/\b(lead|leads)\b/.test(lowInput)) intent.entity = "leads";
  else if (/\b(plot|plots|yard|yards)\b/.test(lowInput)) intent.entity = "plots";
  else if (/\b(followup|followups|follow up|follow ups)\b/.test(lowInput)) intent.entity = "followups";
  else if (/\b(news)\b/.test(lowInput)) intent.entity = "news";
  else if (/\b(visit|visits|sitevisit)\b/.test(lowInput)) intent.entity = "site_visits";
  else if (/\b(remind|reminder|reminders)\b/.test(lowInput)) intent.entity = "reminders";
  else if (/\b(project|projects|apartment|apartments|villa|villas)\b/.test(lowInput)) intent.entity = "projects";

  return intent;
};

/* ────────────────────────────────────────────────
   GENERAL AI RESPONSE (Fallback when DB not used)
──────────────────────────────────────────────── */
const generateAIResponse = async (userInput) => {
  try {
    const response = await axios.post(
      process.env.AI_ENDPOINT,
      {
        model: process.env.AI_MODEL,
        messages: [
          {
            role: "system",
            content:
              "You are a helpful assistant. Answer the user's question in about 4 short lines."
          },
          {
            role: "user",
            content: userInput
          }
        ],
        temperature: 0.5
      },
      {
        headers: {
          Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "http://localhost:3000",
          "X-Title": "RealEstateSearch"
        }
      }
    );

    return response?.data?.choices?.[0]?.message?.content || "";
  } catch (err) {
    console.error("Fallback AI error:", err.message);
    return "Sorry, I couldn't answer that right now.";
  }
};


/* ────────────────────────────────────────────────
   MAIN INTENT EXTRACTION
──────────────────────────────────────────────── */
export const extractGlobalIntent = async (userInput) => {
  console.log("extractGlobalIntent userInput:", userInput);
  try {
    const prompt = `
You are a structured JSON generator for a real-estate search system backed by a PostgreSQL database.

Current Date: ${new Date().toISOString().split('T')[0]} (YYYY-MM-DD)

User Query: "${userInput}"

DATABASE SCHEMA (use ONLY these exact field names):

TABLE: projects
  - project_name     (text, partial match ok)
  - project_address  (city / area / location)
  - status           (any text)

TABLE: plots
  - project_name     (text, partial match ok — use when user names a specific project)
  - plot_number      (text — use when user explicitly says "plot 94", "plot number 94", "94th plot")
  - phases           (text — e.g. "1", "8"; use when user says "phase X plots" or "plots in phase X")
  - plot_category    (ENUM: "commercial" | "residential" | "villaplots" | "premium" | "premiumexecutive")
  - facing           (ENUM: "east" | "west" | "north" | "south" | "northeast" | "northwest" | "southeast" | "southwest")
  - status           (ENUM: "AVAILABLE" | "BOOKED" | "REGISTERED" | "MORTGAGE")
  - sqr_yards        (number — exact match, use ONLY when user says "X yards", "X sqyd", "X sq yards")
  - min_sqr_yards    (number — use ONLY when user says "above / over / more than X yards")
  - max_sqr_yards    (number — use ONLY when user says "below / under / less than X yards")

TABLE: leads
  - lead_name        (text, partial match ok)
  - phone            (text)
  - email            (text)
  - city             (text)
  - gender           (ENUM: "MALE" | "FEMALE" | "OTHER")
  - lead_source      (text, e.g. "INSTAGRAM", "FACEBOOK", "REFERENCE", "ROAD SHOW")
  - project          (text - name of the project the lead is interested in)
  - lead_category    (ENUM: "HOT" | "WARM" | "COLD")
  - lead_status      (ENUM: "OPEN" | "PENDING" | "DEAL CLOSED" | "DEAL CANCELLED")
  - date             (use date keywords or DD-MM-YYYY or YYYY-MM-DD string)

TABLE: followups
  - lead_name        (text, partial match ok)
  - phone            (text)
  - email            (text)
  - project          (text - name of the project associated with the followup)
  - followup_type    (ENUM: "meet" | "call")
  - followup_status  (ENUM: "open" | "completed" | "in_progress")
  - priority         (ENUM: "low" | "medium" | "high")
  - date             (use date keywords below)

TABLE: news
  - title            (text, partial match ok)
  - description      (text, partial match ok)
  - type             (ENUM: "GENERAL" | "DAILY" | "INDUSTRY")
  - date             (use date keywords or DD-MM-YYYY or YYYY-MM-DD string)

TABLE: site_visits
  - lead_name        (text, partial match ok)
  - phone            (text)
  - date             (use date keywords or DD-MM-YYYY or YYYY-MM-DD string)

TABLE: reminders
  - type             (text, e.g. "followup", "birthday")
  - description      (text, partial match ok)
  - date             (use date keywords or DD-MM-YYYY or YYYY-MM-DD string)
  - time             (text)

DATE KEYWORDS (use these exact strings for relative dates):
  "today" | "yesterday" | "tomorrow" | "day_before_yesterday" | "day_after_tomorrow" | "this_week" | "last_week" | "next_week" | "this_month" | "last_month" | "next_month" | "latest"

RULES:
1. entity MUST be one of: projects | plots | leads | followups | news | site_visits | reminders
2. filters must be a FLAT key:value object — no nesting, no arrays
3. Unknown words that could be a name/project → put in "keywords" array
4. Never invent field names not listed above
5. If user mentions a place and entity is projects → use project_address
6. Do NOT guess project_name — use keywords instead
7. Gender must be uppercase: "MALE", "FEMALE", "OTHER"
8. Plot status must be uppercase: "AVAILABLE", "BOOKED", "REGISTERED", "MORTGAGE"
9. News type must be uppercase: "GENERAL", "DAILY","INDUSTRY"
10. Followup/news date: use keywords if relative, otherwise use "YYYY-MM-DD" or "DD-MM-YYYY" format.
11. If user says "latest news", map date to "latest".
12. DATE EXTRACTION RULES:
    - For relative dates: use keywords like "today", "tomorrow".
    - For partial dates like "13-2", "13-feb", "13-2025", or "15":
      - RETURN THE RAW STRING AS GIVEN (e.g. "12-2", "13-2025").
      - DO NOT try to expand it to "YYYY-MM-DD" yourself (to avoid month/year errors).
      - The system will handle the defaults.
    - NEVER return a month or year from the past unless the user explicitly said it.
13. PLOT NUMBER RULES:
    - If a user mentions a specific number like "94th plot" or "plot 94", that is a plot_number, NOT sqr_yards.
    - Put plot numbers in the "filters" object as "plot_number". Do NOT put them in keywords.
    - NEVER put a number in "sqr_yards" unless the word "yards" or "sqyd" is explicitly present in the user query.
14. Return ONLY the JSON object — no explanation, no markdown

EXAMPLES:
Input: "show me residential plots facing east"
Output: {"entity":"plots","filters":{"plot_category":"residential","facing":"east"},"keywords":[]}

Input: "phase 1 plots"
Output: {"entity":"plots","filters":{"phase_name":"phase 1"},"keywords":[]}

Input: "plots in phase 8"
Output: {"entity":"plots","filters":{"phase_name":"phase 8"},"keywords":[]}

Input: "plot number 68 in Palm Springs"
Output: {"entity":"plots","filters":{"project_name":"Palm Springs","plot_number":"68"},"keywords":[]}

Input: "94th plot in Emerald homes"
Output: {"entity":"plots","filters":{"project_name":"Emerald homes","plot_number":"94"},"keywords":[]}

Input: "booked plots above 200 yards in phase 2"
Output: {"entity":"plots","filters":{"status":"BOOKED","min_sqr_yards":200,"phase_name":"phase 2"},"keywords":[]}

Input: "plots in emerald homes phase 1"
Output: {"entity":"plots","filters":{"project_name":"emerald homes","phases":"1"},"keywords":[]}

Input: "available east facing villaplots above 260 yards in phase 1 in emerald homes"
Output: {"entity":"plots","filters":{"status":"AVAILABLE","facing":"east","plot_category":"villaplots","min_sqr_yards":260,"phases":"1","project_name":"emerald homes"},"keywords":[]}

Input: "leads from hyderabad who are female"
Output: {"entity":"leads","filters":{"city":"hyderabad","gender":"FEMALE"},"keywords":[]}

Input: "leads seven hils"
Output: {"entity":"leads","filters":{},"keywords":["seven","hils"]}

Input: "12-2 leads"
Output: {"entity":"leads","filters":{"date":"12-2"},"keywords":[]}

Input: "7857042080 leads"
Output: {"entity":"leads","filters":{"phone":"7857042080"},"keywords":[]}

Input: "high priority open followups this week"
Output: {"entity":"followups","filters":{"priority":"high","followup_status":"open","date":"this_week"},"keywords":[]}

Input: "plots above 200 yards in Palm Springs"
Output: {"entity":"plots","filters":{"min_sqr_yards":200},"keywords":["Palm Springs"]}

Input: "Dianne.Schamberger@hotmail.com followups"
Output: {"entity":"followups","filters":{"email":"Dianne.Schamberger@hotmail.com"},"keywords":[]}

Input: "call followups"
Output: {"entity":"followups","filters":{"followup_type":"call"},"keywords":[]}

Input: "calling followups"
Output: {"entity":"followups","filters":{"followup_type":"call"},"keywords":[]}

Input: "today's announcements"
Output: {"entity":"news","filters":{"type":"ANNOUNCEMENT","date":"today"},"keywords":[]}

Input: "booked commercial plots"
Output: {"entity":"plots","filters":{"plot_category":"commercial","status":"BOOKED"},"keywords":[]}

Input: "industry news from yesterday"
Output: {"entity":"news","filters":{"type":"INDUSTRY","date":"yesterday"},"keywords":[]}

Input: "news regarding market crash on 12-2-2026"
Output: {"entity":"news","filters":{"description":"market crash","date":"2026-02-12"},"keywords":[]}

Input: "latest news"
Output: {"entity":"news","filters":{"date":"latest"},"keywords":[]}

Input: "latest news in Palm Springs"
Output: {"entity":"news","filters":{"date":"latest"},"keywords":["Palm Springs"]}

Input: "today's news"
Output: {"entity":"news","filters":{"date":"today"},"keywords":[]}

Input: "this week news"
Output: {"entity":"news","filters":{"date":"this_week"},"keywords":[]}

Input: "last month news"
Output: {"entity":"news","filters":{"date":"last_month"},"keywords":[]}

Input: "12-3 news"
Output: {"entity":"news","filters":{"date":"12-3"},"keywords":[]}

Input: "12-feb news"
Output: {"entity":"news","filters":{"date":"12-feb"},"keywords":[]}

Input: "news in feb 2025"
Output: {"entity":"news","filters":{"date":"2025-02-01"},"keywords":[]}
Input: "tomorrows followups"
Output: {"entity":"followups","filters":{"date":"tomorrow"},"keywords":[]}

Input: "next week followups"
Output: {"entity":"followups","filters":{"date":"next_week"},"keywords":[]}

Input: "last months followups"
Output: {"entity":"followups","filters":{"date":"last_month"},"keywords":[]}

Now extract the intent for: "${userInput}"
Return ONLY valid JSON:
{"entity":null,"filters":{},"keywords":[]}
`;

    const response = await axios.post(
      process.env.AI_ENDPOINT,
      {
        model: process.env.AI_MODEL,
        messages: [
          {
            role: "system",
            content: "You are a strict JSON generator. You NEVER explain. You ONLY return a single valid JSON object."
          },
          {
            role: "user",
            content: prompt
          }
        ],
        temperature: 0  // deterministic — no creativity needed
      },
      {
        headers: {
          Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "http://localhost:3000",
          "X-Title": "RealEstateSearch"
        }
      }
    );

    const text = response?.data?.choices?.[0]?.message?.content || "{}";
    console.log("Raw AI response:", text);

    const parsed = extractJsonSafely(text);
    const normalized = normalizeFilters(parsed);
    const cleaned = cleanIntent(normalized);
    const phaseFixed = normalizePhaseName(cleaned);
    const latestNewsFixed = normalizeNewsLatest(phaseFixed);
    const dateFixed = normalizeNewsDate(latestNewsFixed);
    const entityResolved = resolveNullEntity(dateFixed, userInput);

    // console.log("Final extracted intent:", JSON.stringify(entityResolved, null, 2));
    // return entityResolved;
    console.log("Final extracted intent:", JSON.stringify(entityResolved, null, 2));

      /* ────────────────────────────────────────────────
        FALLBACK: If query doesn't map to DB
      ──────────────────────────────────────────────── */
      if (!entityResolved?.entity) {
        const aiAnswer = await generateAIResponse(userInput);

        return {
          entity: "ai_response",
          filters: {},
          keywords: [],
          answer: aiAnswer
        };
      }

      return entityResolved;
  } catch (error) {
    if (error.response) {
      console.error("AI Status:", error.response.status);
      console.error("AI Data:", error.response.data);
    } else {
      console.error("AI Error:", error.message);
    }
    return { entity: null, filters: {}, keywords: [] };
  }
};
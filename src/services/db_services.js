import pool from "../db_config/index.js";

/* ────────────────────────────────────────────────
   CONSTANTS
──────────────────────────────────────────────── */
const VALID_FACING = ["east", "west", "north", "south", "northeast", "northwest", "southeast", "southwest"];
const VALID_STATUS = ["AVAILABLE", "BOOKED", "REGISTERED", "MORTGAGE"];
const VALID_CATEGORY = ["commercial", "residential", "villaplots", "premium", "premiumexecutive"];

/* ────────────────────────────────────────────────
   DATE RANGE HELPER
   Converts a keyword like "this_week" to a
   { start, end } pair in local time.
──────────────────────────────────────────────── */
const getDateRange = (dateKeyword) => {
  const now = new Date();

  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  switch (dateKeyword) {
    case "today":
      break; // start/end already set to today

    case "yesterday":
      start.setDate(start.getDate() - 1);
      end.setDate(end.getDate() - 1);
      break;

    case "day_before_yesterday":
      start.setDate(start.getDate() - 2);
      end.setDate(end.getDate() - 2);
      break;

    case "tomorrow":
      start.setDate(start.getDate() + 1);
      end.setDate(end.getDate() + 1);
      break;

    case "day_after_tomorrow":
      start.setDate(start.getDate() + 2);
      end.setDate(end.getDate() + 2);
      break;

    case "this_week": {
      const dayOfWeek = now.getDay(); // 0=Sun
      start.setDate(now.getDate() - dayOfWeek);
      start.setHours(0, 0, 0, 0);
      end.setDate(now.getDate() + (6 - dayOfWeek)); // end of current week (Saturday)
      end.setHours(23, 59, 59, 999);
      break;
    }

    case "last_week": {
      const dow = now.getDay();
      start.setDate(now.getDate() - dow - 7);
      start.setHours(0, 0, 0, 0);
      end.setDate(now.getDate() - dow - 1);
      end.setHours(23, 59, 59, 999);
      break;
    }

    case "next_week": {
      const dow = now.getDay();
      start.setDate(now.getDate() - dow + 7);
      start.setHours(0, 0, 0, 0);
      end.setDate(now.getDate() - dow + 13);
      end.setHours(23, 59, 59, 999);
      break;
    }

    case "this_month":
      start.setDate(1);
      start.setHours(0, 0, 0, 0);
      // end is end of current month
      end.setMonth(now.getMonth() + 1);
      end.setDate(0);
      break;

    case "last_month":
      start.setMonth(now.getMonth() - 1);
      start.setDate(1);
      start.setHours(0, 0, 0, 0);
      end.setDate(0); // last day of previous month
      end.setHours(23, 59, 59, 999);
      break;

    case "next_month":
      start.setMonth(now.getMonth() + 1);
      start.setDate(1);
      start.setHours(0, 0, 0, 0);
      end.setMonth(now.getMonth() + 2);
      end.setDate(0);
      end.setHours(23, 59, 59, 999);
      break;

    default:
      return null;
  }

  return { start, end };
};

/* ────────────────────────────────────────────────
   QUERY BUILDER HELPERS
──────────────────────────────────────────────── */

/**
 * Append a date-range WHERE clause for a given column.
 * Mutates `params` and returns the next param index.
 */
const addDateRange = (where, params, i, column, dateKeyword) => {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  let year = currentYear;
  let month = currentMonth;
  let day = null;

  const monthsMap = {
    jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
    jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12"
  };

  const pad = (n) => String(n).padStart(2, '0');

  // DD-MM-YYYY or DD/MM/YYYY
  const dmyMatch = dateKeyword.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    day = pad(dmyMatch[1]);
    month = pad(dmyMatch[2]);
    year = dmyMatch[3];
  }
  // YYYY-MM-DD or YYYY/MM/DD
  else if (/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.test(dateKeyword)) {
    const ymdMatch = dateKeyword.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
    year = ymdMatch[1];
    month = pad(ymdMatch[2]);
    day = pad(ymdMatch[3]);
  }
  // DD-MMM-YYYY (e.g. 12-feb-2026)
  else if (/^(\d{1,2})[-/]([a-z]{3})[-/](\d{4})$/i.test(dateKeyword)) {
    const dmmmYMatch = dateKeyword.match(/^(\d{1,2})[-/]([a-z]{3})[-/](\d{4})$/i);
    day = pad(dmmmYMatch[1]);
    const mStr = dmmmYMatch[2].toLowerCase();
    month = monthsMap[mStr] || pad(currentMonth);
    year = dmmmYMatch[3];
  }
  // DD-MMM (e.g. 12-feb) -> Use current year
  else if (/^(\d{1,2})[-/]([a-z]{3})$/i.test(dateKeyword)) {
    const dmmmMatch = dateKeyword.match(/^(\d{1,2})[-/]([a-z]{3})$/i);
    day = pad(dmmmMatch[1]);
    const mStr = dmmmMatch[2].toLowerCase();
    month = monthsMap[mStr] || pad(currentMonth);
    year = currentYear;
  }
  // DD-MM (e.g. 12-2) -> Use current year
  else if (/^(\d{1,2})[-/](\d{1,2})$/.test(dateKeyword)) {
    const dmMatch = dateKeyword.match(/^(\d{1,2})[-/](\d{1,2})$/);
    day = pad(dmMatch[1]);
    month = pad(dmMatch[2]);
    year = currentYear;
  }
  // Pattern 6: DD only -> Use current month and year
  else if (/^(\d{1,2})$/.test(dateKeyword)) {
    day = pad(dateKeyword);
    month = pad(currentMonth);
    year = currentYear;
  }
  // Pattern 7: DD-YYYY or DD/YYYY (e.g. 13-2025)
  else if (/^(\d{1,2})[-/](\d{4})$/.test(dateKeyword)) {
    const dyMatch = dateKeyword.match(/^(\d{1,2})[-/](\d{4})$/);
    day = pad(dyMatch[1]);
    month = pad(currentMonth);
    year = dyMatch[2];
  }

  if (day) {
    const formattedDate = `${year}-${month}-${day}`;
    const startIST = new Date(`${formattedDate}T00:00:00+05:30`);
    const endIST = new Date(`${formattedDate}T23:59:59+05:30`);

    if (!isNaN(startIST.getTime())) {
      where += ` AND ${column} BETWEEN $${i++} AND $${i++}`;
      params.push(startIST.toISOString(), endIST.toISOString());
      return { where, i };
    }
  }

  const range = getDateRange(dateKeyword);
  if (!range) return { where, i };

  where += ` AND ${column} BETWEEN $${i++} AND $${i++}`;
  params.push(range.start.toISOString(), range.end.toISOString());
  return { where, i };
};

/* ────────────────────────────────────────────────
   PROJECTS
──────────────────────────────────────────────── */
export const searchProjects = async (intent) => {
  console.log("DB searchProjects intent:", intent);
  const f = intent.filters || {};
  const hasKeywords = intent.keywords?.length > 0;

  const params = [];
  let i = 1;
  let baseWhere = " WHERE 1=1 ";

  if (f.project_name) {
    baseWhere += ` AND (project_name ILIKE $${i} OR $${i} <% project_name)`;
    params.push(`%${f.project_name}%`);
    i++;
  }

  if (f.project_address) {
    baseWhere += ` AND (project_address ILIKE $${i} OR $${i} <% project_address)`;
    params.push(`%${f.project_address}%`);
    i++;
  }

  if (f.status) {
    // cast to text, then check ILIKE (substring) OR trigram similarity for typos
    baseWhere += ` AND (status::text ILIKE $${i} OR $${i} <% status::text)`;
    params.push(`%${f.status}%`);
    i++;
  }

  let query;

  if (hasKeywords) {
    const kIdx = i++;
    const kw = intent.keywords.join(" ");
    params.push(kw);
    const kwPattern = `%${kw}%`;
    const kwIdx = i++;
    params.push(kwPattern);

    query = `
      SELECT *,
        CASE WHEN search_vector IS NOT NULL
          THEN ts_rank(search_vector, plainto_tsquery('english', $${kIdx}))
          ELSE 0
        END AS rank,
        word_similarity($${kIdx}, project_name) AS name_sim,
        word_similarity($${kIdx}, project_address) AS addr_sim,
        word_similarity($${kIdx}, status::text) AS status_sim
      FROM projects
      ${baseWhere}
        AND (
          (search_vector IS NOT NULL AND search_vector @@ plainto_tsquery('english', $${kIdx}))
          OR project_name ILIKE $${kwIdx}
          OR project_address ILIKE $${kwIdx}
          OR status::text ILIKE $${kwIdx}
          OR $${kIdx} <% project_name
          OR $${kIdx} <% project_address
          OR $${kIdx} <% status::text
        )
      ORDER BY rank DESC, name_sim DESC, addr_sim DESC, status_sim DESC
    `;
  } else {
    query = `SELECT * FROM projects ${baseWhere}`;
  }

  console.log("searchProjects query:", query, "params:", params);
  const result = await pool.query(query, params);
  return result.rows;
};

/* ────────────────────────────────────────────────
   PLOTS
──────────────────────────────────────────────── */
export const searchPlots = async (intent) => {
  console.log("DB searchPlots intent:", intent);
  const f = intent.filters || {};
  const hasKeywords = intent.keywords?.length > 0;

  const params = [];
  let i = 1;
  let baseWhere = " WHERE 1=1 ";

  // ── phases (direct varchar column: "1", "2", "8" …) ──
  if (f.phases) {
    baseWhere += ` AND phases ILIKE $${i++}`;
    params.push(`%${f.phases}%`);
  }

  // ── plot_category ──
  if (f.plot_category && VALID_CATEGORY.includes(f.plot_category.toLowerCase())) {
    baseWhere += ` AND plot_category ILIKE $${i++}`;
    params.push(`%${f.plot_category}%`);
  }

  // ── facing ──
  if (f.facing) {
    const norm = f.facing.toLowerCase();
    if (VALID_FACING.includes(norm)) {
      baseWhere += ` AND facing ILIKE $${i++}`;
      params.push(norm);
    } else {
      intent.keywords = [...(intent.keywords || []), f.facing];
    }
  }

  // ── plot_number ──
  if (f.plot_number) {
    baseWhere += ` AND plot_number ILIKE $${i++}`;
    params.push(`${f.plot_number}`);
  }

  // ── status (enum_plots_status — cast to text) ──
  if (f.status) {
    const norm = f.status.toUpperCase();
    if (VALID_STATUS.includes(norm)) {
      baseWhere += ` AND status::text ILIKE $${i++}`;
      params.push(`%${norm}%`);
    }
  }

  // ── sqr_yards (varchar in DB — cast to numeric) ──
  if (f.sqr_yards !== undefined) {
    baseWhere += ` AND CAST(sqr_yards AS NUMERIC) = $${i++}`;
    params.push(Number(f.sqr_yards));
  }
  if (f.min_sqr_yards !== undefined) {
    baseWhere += ` AND CAST(sqr_yards AS NUMERIC) >= $${i++}`;
    params.push(Number(f.min_sqr_yards));
  }
  if (f.max_sqr_yards !== undefined) {
    baseWhere += ` AND CAST(sqr_yards AS NUMERIC) <= $${i++}`;
    params.push(Number(f.max_sqr_yards));
  }

  // ── project_name ──
  if (f.project_name) {
    baseWhere += ` AND (project_name ILIKE $${i} OR $${i} <% project_name)`;
    params.push(`%${f.project_name}%`);
    i++;
  }

  let query;

  if (hasKeywords) {
    const kIdx = i++;
    const kw = intent.keywords.join(" ");
    params.push(kw);
    const kwPattern = `%${kw}%`;
    const kwIdx = i++;
    params.push(kwPattern);

    query = `
      SELECT *,
        CASE WHEN search_vector IS NOT NULL
          THEN ts_rank(search_vector, plainto_tsquery('english', $${kIdx}))
          ELSE 0
        END AS rank,
        word_similarity($${kIdx}, project_name) AS name_sim
      FROM plots
      ${baseWhere}
        AND (
          (search_vector IS NOT NULL AND search_vector @@ plainto_tsquery('english', $${kIdx}))
          OR project_name ILIKE $${kwIdx}
          OR plot_category::text ILIKE $${kwIdx}
          OR facing::text ILIKE $${kwIdx}
          OR status::text ILIKE $${kwIdx}
          OR $${kIdx} <% project_name
        )
      ORDER BY rank DESC, name_sim DESC
    `;
  } else {
    query = `SELECT * FROM plots ${baseWhere}`;
  }

  console.log("searchPlots query:", query, "params:", params);
  const result = await pool.query(query, params);
  return result.rows;
};



/* ────────────────────────────────────────────────
   LEADS
──────────────────────────────────────────────── */
export const searchLeads = async (intent) => {
  console.log("DB searchLeads intent:", intent);
  const f = intent.filters || {};
  const hasKeywords = intent.keywords?.length > 0;

  const params = [];
  let i = 1;
  let baseWhere = " WHERE 1=1 ";

  if (f.lead_name) {
    baseWhere += ` AND lead_name ILIKE $${i++}`;
    params.push(`%${f.lead_name}%`);
  }

  if (f.phone) {
    baseWhere += ` AND phone ILIKE $${i++}`;
    params.push(`%${f.phone}%`);
  }

  if (f.email) {
    baseWhere += ` AND email ILIKE $${i++}`;
    params.push(`%${f.email}%`);
  }

  if (f.city) {
    baseWhere += ` AND city ILIKE $${i++}`;
    params.push(`%${f.city}%`);
  }

  if (f.gender) {
    const norm = f.gender.toUpperCase();
    if (["MALE", "FEMALE", "OTHER"].includes(norm)) {
      baseWhere += ` AND gender::text ILIKE $${i++}`;
      params.push(`%${norm}%`);
    }
  }

  if (f.lead_source) {
    baseWhere += ` AND lead_source ILIKE $${i++}`;
    params.push(`%${f.lead_source}%`);
  }

  if (f.project) {
    baseWhere += ` AND project ILIKE $${i++}`;
    params.push(`%${f.project}%`);
  }

  if (f.lead_category) {
    baseWhere += ` AND lead_category ILIKE $${i++}`;
    params.push(`%${f.lead_category}%`);
  }

  if (f.lead_status) {
    baseWhere += ` AND lead_status ILIKE $${i++}`;
    params.push(`%${f.lead_status}%`);
  }

  // Date filter on leads
  if (f.date) {
    const res = addDateRange(baseWhere, params, i, "date", f.date);
    baseWhere = res.where;
    i = res.i;
  }

  let query;

  if (hasKeywords) {
    const kIdx = i++;
    const kw = intent.keywords.join(" ");
    params.push(kw);
    const kwPattern = `%${kw}%`;
    const kwIdx = i++;
    params.push(kwPattern);

    query = `
      SELECT *, 
        CASE WHEN search_vector IS NOT NULL 
          THEN ts_rank(search_vector, plainto_tsquery('english', $${kIdx})) 
          ELSE 0 
        END AS rank,
        word_similarity($${kIdx}, lead_name) AS name_sim,
        word_similarity($${kIdx}, project) AS project_sim
      FROM leads
      ${baseWhere}
        AND (
          (search_vector IS NOT NULL AND search_vector @@ plainto_tsquery('english', $${kIdx}))
          OR lead_name ILIKE $${kwIdx}
          OR phone ILIKE $${kwIdx}
          OR email ILIKE $${kwIdx}
          OR city ILIKE $${kwIdx}
          OR project ILIKE $${kwIdx}
          OR lead_source ILIKE $${kwIdx}
          OR lead_category ILIKE $${kwIdx}
          OR lead_status ILIKE $${kwIdx}
          OR $${kIdx} <% lead_name
          OR $${kIdx} <% project
        )
      ORDER BY rank DESC, name_sim DESC, project_sim DESC
    `;
  } else {
    query = `SELECT * FROM leads ${baseWhere} ORDER BY date DESC, "createdAt" DESC`;
  }

  console.log("searchLeads query:", query, "params:", params);
  const result = await pool.query(query, params);
  return result.rows;
};

/* ────────────────────────────────────────────────
   FOLLOWUPS
──────────────────────────────────────────────── */
export const searchFollowups = async (intent) => {
  console.log("DB searchFollowups intent:", intent);
  const f = intent.filters || {};
  const hasKeywords = intent.keywords?.length > 0;

  const params = [];
  let i = 1;
  let baseWhere = " WHERE 1=1 ";

  if (f.lead_name) {
    baseWhere += ` AND lead_name ILIKE $${i++}`;
    params.push(`%${f.lead_name}%`);
  }

  if (f.phone) {
    baseWhere += ` AND phone ILIKE $${i++}`;
    params.push(`%${f.phone}%`);
  }

  if (f.email) {
    baseWhere += ` AND email ILIKE $${i++}`;
    params.push(`%${f.email}%`);
  }

  if (f.project) {
    baseWhere += ` AND project ILIKE $${i++}`;
    params.push(`%${f.project}%`);
  }

  if (f.followup_type) {
    // followup_type is a PostgreSQL enum — cast to text
    baseWhere += ` AND followup_type::text ILIKE $${i++}`;
    params.push(`%${f.followup_type}%`);
  }

  if (f.followup_status) {
    // followup_status is a PostgreSQL enum — cast to text
    baseWhere += ` AND followup_status::text ILIKE $${i++}`;
    params.push(`%${f.followup_status}%`);
  }

  if (f.priority) {
    // priority is a PostgreSQL enum — cast to text
    baseWhere += ` AND priority::text ILIKE $${i++}`;
    params.push(`%${f.priority}%`);
  }

  // Date filter on followups
  if (f.date) {
    const res = addDateRange(baseWhere, params, i, "date", f.date);
    baseWhere = res.where;
    i = res.i;
  }

  let query;

  if (hasKeywords) {
    const kIdx = i++;
    const kw = intent.keywords.join(" ");
    params.push(kw);
    const kwPattern = `%${kw}%`;
    const kwIdx = i++;
    params.push(kwPattern);

    query = `
      SELECT *, 
        CASE WHEN search_vector IS NOT NULL 
          THEN ts_rank(search_vector, plainto_tsquery('english', $${kIdx})) 
          ELSE 0 
        END AS rank,
        word_similarity($${kIdx}, lead_name) as name_sim
      FROM followups
      ${baseWhere}
        AND (
          (search_vector IS NOT NULL AND search_vector @@ plainto_tsquery('english', $${kIdx}))
          OR lead_name ILIKE $${kwIdx}
          OR phone ILIKE $${kwIdx}
          OR email ILIKE $${kwIdx}
          OR project ILIKE $${kwIdx}
          OR $${kIdx} <% lead_name
        )
      ORDER BY rank DESC, name_sim DESC, date DESC, "createdAt" DESC
    `;
  } else {
    query = `SELECT * FROM followups ${baseWhere} ORDER BY date DESC, "createdAt" DESC`;
  }

  console.log("searchFollowups query:", query, "params:", params);
  const result = await pool.query(query, params);
  return result.rows;
};

/* ────────────────────────────────────────────────
  NEWS
──────────────────────────────────────────────── */
export const searchNews = async (intent) => {
  console.log("DB searchNews intent:", intent);
  const f = intent.filters || {};
  const hasKeywords = intent.keywords?.length > 0;

  const params = [];
  let i = 1;
  let baseWhere = " WHERE 1=1 ";

  if (f.type) {
    const norm = f.type.toUpperCase();
    if (["GENERAL", "DAILY", "INDUSTRY"].includes(norm)) {
      // type is a PostgreSQL enum — cast to text for comparison
      baseWhere += ` AND type::text = $${i++}`;
      params.push(norm);
    }
  }

  if (f.title) {
    baseWhere += ` AND title ILIKE $${i++}`;
    params.push(`%${f.title}%`);
  }

  if (f.description) {
    baseWhere += ` AND description ILIKE $${i++}`;
    params.push(`%${f.description}%`);
  }

  if (f.date && f.date !== "latest") {
    const res = addDateRange(baseWhere, params, i, "date", f.date);
    baseWhere = res.where;
    i = res.i;
  }

  let query;
  let suffix = ' ORDER BY date DESC, "createdAt" DESC';
  if (f.date === "latest") {
    suffix += " LIMIT 15";
  }

  if (hasKeywords) {
    const kIdx = i++;
    const kw = intent.keywords.join(" ");
    params.push(kw);
    const kwPattern = `%${kw}%`;
    const kwIdx = i++;
    params.push(kwPattern);

    // We combine FTS ranking with word_similarity check as a fallback for typos
    query = `
      SELECT *, 
        CASE WHEN search_vector IS NOT NULL 
          THEN ts_rank(search_vector, plainto_tsquery('english', $${kIdx})) 
          ELSE 0 
        END AS rank,
        word_similarity($${kIdx}, title) as title_sim,
        word_similarity($${kIdx}, description) as desc_sim
      FROM news
      ${baseWhere}
        AND (
          (search_vector IS NOT NULL AND search_vector @@ plainto_tsquery('english', $${kIdx}))
          OR title ILIKE $${kwIdx}
          OR description ILIKE $${kwIdx}
          OR $${kIdx} <% title
          OR $${kIdx} <% description
        )
      ORDER BY rank DESC, title_sim DESC, desc_sim DESC, date DESC, "createdAt" DESC
    `;
  } else {
    query = `SELECT * FROM news ${baseWhere} ${suffix}`;
  }

  console.log("searchNews query:", query, "params:", params);
  const result = await pool.query(query, params);
  return result.rows;
};

/* ────────────────────────────────────────────────
   SITE VISITS
──────────────────────────────────────────────── */
export const searchSiteVisits = async (intent) => {
  console.log("DB searchSiteVisits intent:", intent);
  const f = intent.filters || {};
  const hasKeywords = intent.keywords?.length > 0;

  const params = [];
  let i = 1;
  let baseWhere = " WHERE 1=1 ";

  if (f.lead_name) {
    baseWhere += ` AND lead_name ILIKE $${i++}`;
    params.push(`%${f.lead_name}%`);
  }

  if (f.phone) {
    baseWhere += ` AND phone ILIKE $${i++}`;
    params.push(`%${f.phone}%`);
  }

  if (f.date) {
    const res = addDateRange(baseWhere, params, i, "date", f.date);
    baseWhere = res.where;
    i = res.i;
  }

  let query;
  if (hasKeywords) {
    const kIdx = i++;
    const kw = intent.keywords.join(" ");
    params.push(kw);
    const kwPattern = `%${kw}%`;
    const kwIdx = i++;
    params.push(kwPattern);

    query = `
      SELECT *, 
        CASE WHEN search_vector IS NOT NULL 
          THEN ts_rank(search_vector, plainto_tsquery('english', $${kIdx})) 
          ELSE 0 
        END AS rank,
        word_similarity($${kIdx}, lead_name) as name_sim
      FROM site_visits
      ${baseWhere}
        AND (
          (search_vector IS NOT NULL AND search_vector @@ plainto_tsquery('english', $${kIdx}))
          OR lead_name ILIKE $${kwIdx}
          OR phone ILIKE $${kwIdx}
          OR $${kIdx} <% lead_name
        )
      ORDER BY rank DESC, name_sim DESC, date DESC, "createdAt" DESC
    `;
  } else {
    query = `SELECT * FROM site_visits ${baseWhere} ORDER BY date DESC, "createdAt" DESC`;
  }

  console.log("searchSiteVisits query:", query, "params:", params);
  const result = await pool.query(query, params);
  return result.rows;
};

/* ────────────────────────────────────────────────
   REMINDERS
──────────────────────────────────────────────── */
export const searchReminders = async (intent) => {
  console.log("DB searchReminders intent:", intent);
  const f = intent.filters || {};
  const hasKeywords = intent.keywords?.length > 0;

  const params = [];
  let i = 1;
  let baseWhere = " WHERE 1=1 ";

  if (f.type) {
    baseWhere += ` AND type ILIKE $${i++}`;
    params.push(`%${f.type}%`);
  }

  if (f.description) {
    baseWhere += ` AND description ILIKE $${i++}`;
    params.push(`%${f.description}%`);
  }

  if (f.date) {
    const res = addDateRange(baseWhere, params, i, "date", f.date);
    baseWhere = res.where;
    i = res.i;
  }

  let query;
  if (hasKeywords) {
    const kIdx = i++;
    const kw = intent.keywords.join(" ");
    params.push(kw);
    const kwPattern = `%${kw}%`;
    const kwIdx = i++;
    params.push(kwPattern);

    query = `
      SELECT *, 
        CASE WHEN search_vector IS NOT NULL 
          THEN ts_rank(search_vector, plainto_tsquery('english', $${kIdx})) 
          ELSE 0 
        END AS rank,
        word_similarity($${kIdx}, type) as type_sim,
        word_similarity($${kIdx}, description) as desc_sim
      FROM reminders
      ${baseWhere}
        AND (
          (search_vector IS NOT NULL AND search_vector @@ plainto_tsquery('english', $${kIdx}))
          OR type ILIKE $${kwIdx}
          OR description ILIKE $${kwIdx}
          OR $${kIdx} <% type
          OR $${kIdx} <% description
        )
      ORDER BY rank DESC, type_sim DESC, desc_sim DESC, date DESC, "createdAt" DESC
    `;
  } else {
    query = `SELECT * FROM reminders ${baseWhere} ORDER BY date DESC, "createdAt" DESC`;
  }

  console.log("searchReminders query:", query, "params:", params);
  const result = await pool.query(query, params);
  return result.rows;
};

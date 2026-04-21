// import { extractGlobalIntent } from "./ai_intentServices.js";
// import {
//   searchFollowups,
//   searchLeads,
//   searchNews,
//   searchPlots,
//   searchProjects,
//   searchReminders,
//   searchSiteVisits
// } from "./db_services.js";

// export const smartSearchServices = async (userInput) => {
//   console.log("smartSearchServices userInput:", userInput);
//   try {
//     const intent = await extractGlobalIntent(userInput);
//     console.log("EXTRACTED INTENT:", JSON.stringify(intent, null, 2));

//     if (!intent?.entity) {
//       console.warn("smartSearchServices: no entity detected for input:", userInput);
//       return { entity: null, data: [], message: "Could not understand the query. Please try rephrasing." };
//     }

//     let data;

//     switch (intent.entity) {
//       case "projects":
//         data = await searchProjects(intent);
//         break;
//       case "plots":
//         data = await searchPlots(intent);
//         break;
//       case "leads":
//         data = await searchLeads(intent);
//         break;
//       case "followups":
//         data = await searchFollowups(intent);
//         break;
//       case "news":
//         data = await searchNews(intent);
//         break;
//       case "site_visits":
//         data = await searchSiteVisits(intent);
//         break;
//       case "reminders":
//         data = await searchReminders(intent);
//         break;
//       default:
//         data = [];
//     }

//     return { entity: intent.entity, filters: intent.filters, keywords: intent.keywords, data };

//   } catch (error) {
//     console.error("smartSearchServices error:", error.message);
//     throw error; // re-throw so controller can return 500
//   }
// };





























import { extractGlobalIntent } from "./ai_intentServices.js";
import {
  searchFollowups,
  searchLeads,
  searchNews,
  searchPlots,
  searchProjects,
  searchReminders,
  searchSiteVisits
} from "./db_services.js";

export const smartSearchServices = async (userInput) => {
  console.log("smartSearchServices userInput:", userInput);

  try {
    const intent = await extractGlobalIntent(userInput);
    console.log("EXTRACTED INTENT:", JSON.stringify(intent, null, 2));

    /* ─────────────────────────────────────────────
       HANDLE AI FALLBACK RESPONSE
       If AI decided this is not a DB query
    ───────────────────────────────────────────── */
    if (intent?.entity === "ai_response") {
      return {
        entity: "ai_response",
        filters: {},
        keywords: [],
        answer: intent.answer || "",
        data: []
      };
    }

    if (!intent?.entity) {
      console.warn("smartSearchServices: no entity detected for input:", userInput);
      return {
        entity: null,
        data: [],
        message: "Could not understand the query. Please try rephrasing."
      };
    }

    let data;

    switch (intent.entity) {
      case "projects":
        data = await searchProjects(intent);
        break;

      case "plots":
        data = await searchPlots(intent);
        break;

      case "leads":
        data = await searchLeads(intent);
        break;

      case "followups":
        data = await searchFollowups(intent);
        break;

      case "news":
        data = await searchNews(intent);
        break;

      case "site_visits":
        data = await searchSiteVisits(intent);
        break;

      case "reminders":
        data = await searchReminders(intent);
        break;

      default:
        data = [];
    }

    return {
      entity: intent.entity,
      filters: intent.filters,
      keywords: intent.keywords,
      data
    };

  } catch (error) {
    console.error("smartSearchServices error:", error.message);
    throw error;
  }
};
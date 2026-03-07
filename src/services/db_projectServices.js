// import pool from "../db_config/index.js";

// // SEARCHING SPECIFIC PROJECT by project_name 
// export const getProjectDetails= async(userInput)=>{

//     console.log('db_projectservices/getProjectDetails received userInput :',userInput)
//     try{

//         console.log('db_services/getProjectDetails try-block started')

//         const cleanedInput = userInput.toLowerCase().trim();
//         const LOCATION_KEYWORDS = ["near", "in", "at", "around", "located"];
//         let searchValue = cleanedInput;
//         const isLocationSearch = LOCATION_KEYWORDS.some(keyword =>
//             new RegExp(`\\b${keyword}\\b`, "i").test(cleanedInput)
//         );

//         //SEARCHING PROJECTS BASED ON LOCATION 
//         if(isLocationSearch){

//             // Remove location keywords
//             LOCATION_KEYWORDS.forEach(keyword => {
//                 const regex = new RegExp(`\\b${keyword}\\b`, "gi");
//                 searchValue = searchValue.replace(regex, "");
//             });

//             // Remove extra words like "projects"
//             searchValue = searchValue.replace(/\bprojects?\b/gi, "").trim();

//             console.log("Searching by address:", searchValue);

//             let query =`
//             select project_name, project_address
//             FROM projects
//             WHERE project_address ILIKE $1
//             `;
//             const result = await pool.query(query, [`%${searchValue}%`]);
//             return result.rows
//         }


//         //SEARCHING PROJECTS BASED ON PROJECT NAME
//         console.log('db_services/getProjectDetails try-block started')

//         searchValue = searchValue.replace(/\bprojects\b/gi, "").trim();
//         console.log("Searching by name:", searchValue);

//         let query =`
//         select project_name, project_address
//         FROM projects
//         WHERE project_name ILIKE $1
//         `;
//         const result = await pool.query(query,[`%${searchValue}%`])

//         return result.rows
//     }
//     catch(error){
//         console.log('db_services/getProjectDetails DB failed :',error)
//         return ('db_services/getProjectDetails DB failed :',error)
//     }
// }

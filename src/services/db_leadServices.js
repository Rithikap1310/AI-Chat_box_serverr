// import pool from "../db_config/index.js";


// // SEARCHING LEADS BASED ON PROJECT

// export const getLeadsDetails = async(userInput) => {
//     console.log('db_services/getLeadsDetails received userInput :',userInput)
//     try{
//         console.log('db_services/getLeadsDetails try-block started')
//         const cleanedInput = userInput.toLowerCase().trim();
//         let searchValue = cleanedInput;
//         searchValue = searchValue.replace(/\bleads?\b/gi, "").trim();
//         console.log("Searching Leads by project:", searchValue);
        
//         let query =`
//         select lead_name,phone,email,city,age,gender
//         FROM leads
//         WHERE project ILIKE $1
//         `;
//         const params = [`${userInput}`];

//         const result = await pool.query(query, [`%${searchValue}%`]);

//         return result.rows
//     }catch(error){
//         console.log('db_services/LeadsDetails DB failed :',error)
//     }
// }
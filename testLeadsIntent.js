import { extractGlobalIntent } from './src/services/ai_intentServices.js';
import dotenv from 'dotenv';
dotenv.config();

const queries = [
    "show me leads from today",
    "hot leads in hyderabad",
    "leads for project Palm Springs",
    "female leads with email example@test.com",
    "leads from instagram last week",
    "open leads from yesterday",
    "leads with phone 9876543210",
    "road show leads from this month"
];

async function runTests() {
    for (const q of queries) {
        console.log(`\nTesting: "${q}"`);
        const intent = await extractGlobalIntent(q);
        console.log(JSON.stringify(intent, null, 2));
    }
}

runTests();
